// The route module of the fleet waves: GET /api/fleet, POST /api/fleet and the fleet step of a watcher tick.
// The server gives its functions and paths in through the context (`server.mjs`, `CTX`).
// Guide: docs/plans-dashboard.md, "Fleet waves". Pure helpers: ./fleet.mjs
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { redact } from '../../core/watch.mjs';
import { templatesHash, baseBranch } from '../../../../skills/bootstrap-project/scripts/render.mjs';
import { WAVES_KEPT, memberState, newWave, stepWave, fleetRows } from './fleet.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const FLEET_NEEDS = ['json', 'allProjects', 'CENTRAL', 'WAVE_TEMPLATES', 'ownsWatcher', 'holdsLock', 'fence', 'bootstrapStatus', 'bootstrapStatusFresh', 'bootstrapRunOf', 'bootstrapUpgrade', 'bootstrapCache', 'startBootstrapCollect', 'prLists', 'addEvents', 'notifyMac', 'launchNow'];

/**
 * Tells if a fleet wave must not start new work now: the templates `t` are not ready, they are not the wave's templates,
 * or the Claude usage hold `quota` is set. The hold also stops the collector, because the collector starts a Claude run too.
 */
export const waveHeld = (t, wave, quota) => !t.ready || t.hash !== wave.hash || !!quota;

/**
 * Makes the fleet area of one server from the server context `ctx` (the keys of FLEET_NEEDS).
 * Gives `{ routes, tick, action, view, templatesState }`: `routes` holds the two rows of /api/fleet for `ROUTES`,
 * `tick` is the fleet step of a watcher tick. The last templates state and the memos live in this call.
 */
export function fleetRoutes(ctx) {
  // ---------- fleet waves ----------
  // A new templates hash in this checkout upgrades every outdated GitHub project: one canary first, the others after
  // its PR merged, then the template updates collector. The state is one file, written by the dashboard that holds the
  // watcher lock.
  const FLEET_FILE = path.join(ctx.CENTRAL, 'bootstrap-fleet.json');
  // the "project" of a notice about the whole wave: the parentheses cannot occur in a registry name, so it is never muted
  const FLEET_PROJ = { name: '(fleet)' };
  const FLEET_BAD = 'bootstrap-fleet.json cannot be read: fix it or delete it';
  const FLEET_OTHER = 'The fleet runs in the dashboard that runs the watcher.';
  const FLEET_ACTIONS = ['start', 'pause', 'resume', 'retry', 'next', 'exclude', 'include'];
  // the wave stages in which an included member can still get its run
  const OPEN_STAGES = ['canary', 'followers', 'blocked'];
  let lastTemplates = null;   // the templatesState() of the last tick, for GET /api/fleet
  let fleetBadLogged = false;
  const isoNow = (now) => new Date(now).toISOString();
  const blankFleet = (hash) => ({ v: 1, baseline: hash, paused: false, excluded: [], seen: null, force: null, waves: [] });
  /** Gives the names of the projects that the owner took out of the fleet (`excluded` of the fleet file). */
  const excludedOf = (f) => (f && Array.isArray(f.excluded) ? f.excluded.filter((n) => typeof n === 'string') : []);

  /** Reads the fleet file: null when there is none, `{ bad: true }` when it cannot be read or is not a fleet object. */
  const loadFleet = () => {
    let raw;
    try { raw = readFileSync(FLEET_FILE, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? null : { bad: true }; }
    try {
      const f = JSON.parse(raw);
      if (f && typeof f === 'object' && !Array.isArray(f) && Array.isArray(f.waves)) return f;
    } catch {}
    return { bad: true };
  };
  /** Writes the fleet file (the newest WAVES_KEPT waves) through a temporary file named after this process. No lock check. */
  const writeFleet = (f) => {
    f.waves = f.waves.slice(-WAVES_KEPT);
    mkdirSync(ctx.CENTRAL, { recursive: true });
    const tmp = FLEET_FILE + '.tmp.' + process.pid;
    writeFileSync(tmp, JSON.stringify(f, null, 2) + '\n');
    renameSync(tmp, FLEET_FILE);
  };
  /** Writes the fleet file only while this server holds the watcher lock (fence). */
  const saveFleet = (f) => { ctx.fence(); writeFleet(f); };

  /**
   * Gives `{ hash, ready, why }` of the wave templates (WAVE_TEMPLATES): the hash on each call (no cache), and ready
   * only when the checkout is on its base branch, the folder has no uncommitted, untracked or ignored file, and HEAD is
   * on origin/<base> (the local ref, no fetch). Keeps the result for GET /api/fleet.
   */
  const templatesState = () => {
    let hash = null, why = null;
    try { hash = templatesHash(ctx.WAVE_TEMPLATES); } catch (e) { why = 'cannot hash the templates: ' + redact(String(e.message || e)); }
    // --no-optional-locks: `git status` of a background check takes no index.lock, so it never makes a git command of
    // the owner in the same checkout fail with "index.lock: File exists"
    const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', ctx.WAVE_TEMPLATES, ...args],
      { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    if (!why) {
      try {
        const top = git('rev-parse', '--show-toplevel');
        let params = {};
        try { params = JSON.parse(readFileSync(path.join(top, '.claude', 'bootstrap.json'), 'utf8')); } catch {}
        const base = baseBranch(params && typeof params === 'object' ? params : {});
        if (git('rev-parse', '--abbrev-ref', 'HEAD') !== base) why = `the checkout is not on ${base}`;
        else if (git('status', '--porcelain', '--ignored', '--', '.')) why = 'the templates have uncommitted, untracked or ignored files';
        else {
          try { git('merge-base', '--is-ancestor', 'HEAD', 'origin/' + base); }
          catch (e) { if (e.status === 1) why = `the templates are not pushed to origin/${base}`; else throw e; }
        }
      } catch (e) { why = 'the git check failed: ' + redact(String(e.stderr || e.message || e).trim().split('\n')[0]); }
    }
    lastTemplates = { hash, ready: !why, why, at: Date.now() };
    return lastTemplates;
  };

  /**
   * One fleet step of a watcher tick (synchronous: no request handler of this process writes the fleet file in
   * between). It records the baseline on the first tick, makes a new wave when a new ready hash appears (after every
   * candidate's bootstrap status was checked again), moves the newest wave (fleet.mjs), starts its upgrade runs and its
   * collector, and sends its notices. A start is saved before it runs, so a crash can lose a start, never repeat one.
   */
  const fleetTick = (projects) => {
    const t = templatesState();
    const f = loadFleet();
    if (f && f.bad) {
      if (!fleetBadLogged) console.log('watcher: fleet: bootstrap-fleet.json cannot be read');
      fleetBadLogged = true;
      return;
    }
    fleetBadLogged = false;
    const now = Date.now();
    // the baseline is a real hash: a tick whose hash failed records nothing, so a later tick cannot take it as a change
    if (!f) { if (t.hash) saveFleet(blankFleet(t.hash)); return; }
    if (f.baseline == null && !f.waves.length && !f.force) { if (t.hash) { f.baseline = t.hash; saveFleet(f); } return; }
    const byName = (name) => projects.find((p) => p.name === name) || null;
    const newest = f.waves.at(-1);
    const last = newest ? newest.hash : f.baseline;
    if (t.ready && (t.hash !== last || f.force === t.hash)) {
      if (f.seen?.hash !== t.hash) { f.seen = { hash: t.hash, at: isoNow(now) }; saveFleet(f); }
      const since = Date.parse(f.seen.at);
      const checked = projects.filter((p) => p.issuesUrl)
        .map((p) => [p, ctx.bootstrapStatusFresh(p.root, since)]);
      if (checked.some(([, s]) => s === undefined)) return;   // a check runs: the next tick tries again
      const members = checked.filter(([, s]) => s?.state === 'outdated')
        .map(([p, s]) => ({ name: p.name, root: p.root, differ: s.differ, renderHash: s.hash }));
      for (const w of f.waves) if (w.stage !== 'done' && w.stage !== 'superseded') { w.stage = 'superseded'; w.endedAt ||= isoNow(now); }
      f.waves.push(newWave(t.hash, members, now, excludedOf(f)));
      f.seen = null;
      f.force = null;
      saveFleet(f);
    }
    const wave = f.waves.at(-1);
    if (!wave || !['canary', 'followers', 'collect'].includes(wave.stage)) return;
    const failedNow = [];
    for (const [name, m] of Object.entries(wave.members)) {
      const run = ctx.bootstrapRunOf(m.root);
      // a failed PR list read keeps the last good list, whose PR state can be old: the member waits for a good read
      if (run?.state === 'pr' && ctx.prLists[m.root]?.error) continue;
      const next = memberState(m, run, wave, now, name);
      next.error = next.error && redact(String(next.error));
      if (m.state === 'starting' && next.state === 'failed') failedNow.push(name);
      wave.members[name] = next;
    }
    const live = Object.values(wave.members).filter((m) => m.state === 'starting' || m.state === 'running').length;
    // an upgrade run renders the live templates: while they are not ready, or are not the wave's templates (an edit in
    // progress), nothing new starts, as with Pause; the next tick goes on when they are back, or a new wave replaces this one.
    // A Claude usage hold of the launch gate holds the wave the same way (docs/plans-dashboard.md, "Fleet waves").
    const held = waveHeld(t, wave, ctx.launchNow()?.quotaHoldNow?.() ?? null);
    const r = stepWave(wave, { paused: !!f.paused || held, live, now });
    const w = r.wave;
    f.waves[f.waves.length - 1] = w;
    saveFleet(f);
    for (const name of failedNow) {
      const proj = byName(name);
      if (proj) ctx.addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: w.members[name].error }]);
    }
    if (r.start.length) {
      for (const s of r.start) {
        const m = w.members[s.name], proj = byName(s.name);
        if (!proj) { Object.assign(m, { state: 'skipped', error: 'not registered any more', endedAt: isoNow(now) }); continue; }
        const res = ctx.bootstrapUpgrade(proj);
        const output = String(res.output || '');
        if (res.ok) ctx.addEvents(proj, [{ type: 'wave-launch', hash: w.hash, role: s.role }]);
        else if (/^upgrade PR #\S* is open$/.test(output)) {}   // the next tick adopts the open PR (memberState rule a)
        else if (/already live/.test(output)) {
          // a run of the wave's templates (or a spawn with no status yet) is adopted or timed out later;
          // a run of older templates puts the member back in line until it ends
          const run = ctx.bootstrapRunOf(m.root);
          if (run && run.templatesHash !== w.hash) {
            Object.assign(m, { state: 'waiting', launchedAt: null, tried: false });
            if (w.canary === s.name) w.canary = null;
          } else if (run && run.state === 'running' && Date.parse(run.startedAt) < Date.parse(m.launchedAt)) {
            // a live run of the wave's templates that started before this start (a chip run before the wave): it counts
            m.launchedAt = run.startedAt;
          }
        } else if (output === 'nothing to upgrade') {
          // a status that is not known yet (no first check, or a refresh that runs) is no answer: back in line
          // a status error is no "nothing to change": the member fails with the error, so the wave does not hide it
          const c = ctx.bootstrapCache.get(m.root);
          if (c && !c.busy && c.result?.state === 'error') {
            Object.assign(m, { state: 'failed', error: redact('bootstrap status: ' + String(c.result.error || 'unknown error')), endedAt: isoNow(now) });
            ctx.addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: m.error }]);
          } else if (ctx.bootstrapStatus(m.root)?.state === 'missing' || (c && !c.busy && c.result)) Object.assign(m, { state: 'skipped', endedAt: isoNow(now) });
          else {
            Object.assign(m, { state: 'waiting', launchedAt: null, tried: false });
            if (w.canary === s.name) w.canary = null;
          }
        } else {
          Object.assign(m, { state: 'failed', error: redact(output), endedAt: isoNow(now) });
          ctx.addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: m.error }]);
        }
      }
      saveFleet(f);
    }
    if (r.collect) {
      const res = ctx.startBootstrapCollect(w.hash);
      w.collect = { ...w.collect, ok: res.ok === true, output: redact(String(res.output || 'started')) };
      saveFleet(f);
    }
    for (const n of r.notices) {
      const proj = n.project ? byName(n.project) || FLEET_PROJ : FLEET_PROJ;
      ctx.notifyMac(proj, { title: 'Fleet · ' + n.key.split(':')[0], subtitle: w.hash, message: n.text },
        '?fleet=1&n=' + encodeURIComponent(n.key));
    }
  };

  /**
   * Runs one fleet action of the drawer: `pause`, `resume`, `start` (a wave for the current hash at the next tick),
   * `retry` (the failed canary again), `next` (the next canary), `exclude` or `include` (take the registered project
   * `project` out of the fleet, or put it back). Gives `{ ok, output }`. Only the dashboard that owns the watcher acts.
   * A missing fleet file gets its baseline first, in the same write.
   */
  const fleetAction = (action, project) => {
    if (!ctx.ownsWatcher()) return { ok: false, output: FLEET_OTHER };
    let f = loadFleet();
    if (f && f.bad) return { ok: false, output: FLEET_BAD };
    const fresh = !f;
    if (!f) f = blankFleet(templatesState().hash);
    // with the watcher off no process holds the lock, and fence() would refuse every write
    const write = () => (ctx.holdsLock() ? saveFleet(f) : writeFleet(f));
    const refuse = (output) => { if (fresh) write(); return { ok: false, output }; };
    const now = Date.now(), wave = f.waves.at(-1) || null;
    if (action === 'pause' || action === 'resume') {
      f.paused = action === 'pause';
      write();
      return { ok: true };
    }
    if (action === 'exclude' || action === 'include') {
      if (typeof project !== 'string' || !ctx.allProjects().some((p) => p.name === project)) return refuse('unknown project');
      const names = new Set(excludedOf(f));
      if (action === 'exclude') names.add(project); else names.delete(project);
      f.excluded = [...names].sort((a, b) => a.localeCompare(b));
      // the newest wave: a member that waits leaves it now, and an excluded member waits again while the wave can start it;
      // a live run, a PR or an ended run stays as it is
      const m = wave?.members?.[project];
      if (m && action === 'exclude' && m.state === 'waiting') Object.assign(m, { state: 'excluded', endedAt: isoNow(now) });
      if (m && action === 'include' && m.state === 'excluded' && OPEN_STAGES.includes(wave.stage))
        Object.assign(m, { state: 'waiting', tried: false, launchedAt: null, endedAt: null, error: null });
      write();
      return { ok: true };
    }
    if (action === 'start') {
      const t = templatesState();
      if (!t.ready) return refuse(t.why);
      if (wave && wave.hash === t.hash && wave.stage !== 'superseded') return refuse('a wave for this hash exists');
      f.force = t.hash;
      write();   // the wave starts at the next watcher tick
      return { ok: true };
    }
    if (action === 'retry') {
      const c = wave && wave.stage === 'blocked' && wave.canary ? wave.members[wave.canary] : null;
      if (!c || c.state !== 'failed') return refuse('Retry canary works only when a failed canary blocks the wave');
      const run = ctx.bootstrapRunOf(c.root);
      Object.assign(c, { state: 'waiting', tried: false, launchedAt: isoNow(now), endedAt: null, error: null,
        skipRun: run && run.runId != null ? run.runId : null });
      // retry: stepWave() starts this member next, not the member with the fewest changed files
      Object.assign(wave, { stage: 'canary', retry: wave.canary, canary: null, why: null });
      write();
      return { ok: true };
    }
    if (action === 'next') {
      if (!wave || wave.stage !== 'blocked') return refuse('Next canary works only when the wave is blocked');
      Object.assign(wave, { stage: 'canary', canary: null, why: null });
      write();
      return { ok: true };
    }
    return refuse('bad action');
  };

  /** Gives the body of GET /api/fleet: the templates state, the pause switch, the newest wave and one row per project. */
  const fleetView = () => {
    const f = loadFleet(), projects = ctx.allProjects();
    // a result older than 30 s is checked again: a dashboard with no fleet tick (watcher off, or another dashboard has it)
    // would show the first result for ever
    const t = lastTemplates && Date.now() - lastTemplates.at < 30000 ? lastTemplates : templatesState();
    const bad = !!(f && f.bad);
    const wave = bad ? null : f?.waves?.at(-1) || null;
    // the error of render.mjs --status is command output: redacted before it leaves the server
    const statusOf = (name) => {
      const p = projects.find((x) => x.name === name), s = p ? ctx.bootstrapStatus(p.root) : null;
      return s && s.error ? { ...s, error: redact(String(s.error)) } : s;
    };
    return { templatesHash: t.hash, ready: bad ? false : t.ready, why: bad ? FLEET_BAD : t.why,
      paused: !bad && !!f?.paused, baseline: bad ? null : f?.baseline ?? null, wave,
      excluded: bad ? [] : excludedOf(f),
      quota: ctx.launchNow()?.quotaHoldNow?.()?.reason ?? null,
      projects: fleetRows(projects, wave, statusOf, bad ? [] : excludedOf(f)) };
  };

  const routes = [
    { method: 'GET', path: '/api/fleet', handler: async ({ res }) => ctx.json(res, 200, fleetView()) },
    { method: 'POST', path: '/api/fleet', handler: async ({ res, b }) => {
      if (!FLEET_ACTIONS.includes(b.action)) return ctx.json(res, 400, { error: 'bad action' });
      return ctx.json(res, 200, fleetAction(b.action, b.project));
    } },
  ];
  return { routes, tick: fleetTick, action: fleetAction, view: fleetView, templatesState };
}
