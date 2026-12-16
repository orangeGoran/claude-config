// Pure helpers of the fleet waves (features/fleet/routes.mjs): a template change starts the
// bootstrap upgrade run in one canary project, then in the other projects, then the collector.
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Fleet waves".

/** The most upgrade runs of one wave that run at the same time. */
export const WAVE_PARALLEL = 2;
/** A start that shows no matching run status after this time is failed ("no run started"). */
export const START_TIMEOUT_MS = 10 * 60 * 1000;
/** The fleet file keeps this many waves, the newest ones. */
export const WAVES_KEPT = 20;

const SLACK_MS = 5000;
const iso = (now) => new Date(now).toISOString();
const LIVE = new Set(['starting', 'running']);
/** Member states that need no run: nothing to change, skipped by the server, or excluded by the owner. */
const SETTLED = new Set(['same', 'skipped', 'excluded']);

/**
 * Tells if the upgrade run status `run` counts for the member: it is a run of the wave's templates.
 * A run whose `runId` is the member's `skipRun` never counts. An open PR of the same rendered files counts with no
 * time bound (rule a), and so does its later merge or close once the member shows that PR. Else the run must have the wave's `templatesHash` or the member's `renderHash`, and must not
 * start more than 5 s before `launchedAt` (or the wave start) (rule b).
 */
function runCounts(member, run, wave) {
  if (!run || typeof run !== 'object') return false;
  if (member.skipRun != null && run.runId === member.skipRun) return false;
  if (run.state === 'pr' && run.hash === member.renderHash) {
    if (run.prState !== 'MERGED' && run.prState !== 'CLOSED') return true;
    // the PR that the member adopted already: its merge or close still counts
    if (member.state === 'pr' && member.pr && run.pr && member.pr.number === run.pr.number) return true;
  }
  if (run.templatesHash !== wave.hash && run.hash !== member.renderHash) return false;
  return Date.parse(run.startedAt) >= Date.parse(member.launchedAt || wave.startedAt) - SLACK_MS;
}

/**
 * Gives a new member object from the upgrade run status `run` of its project (`bootstrapRunOf()` output, or null).
 * A counted run sets the state: `running`, `pr`, `merged` (PR MERGED), `closed` (PR CLOSED), `same`, or `failed`
 * (also for `committed`). With no counted run, a `starting` member that is older than START_TIMEOUT_MS is `failed`
 * ("no run started"), and every other member stays as it is. A rejected canary (`tried`, not the wave's canary,
 * in `closed` or `failed`) never changes, and an `excluded` member never changes. `name` is the member's name in
 * `wave.members`. `now` is ms since 1970.
 */
export function memberState(member, run, wave, now, name) {
  const m = { ...member };
  if (m.state === 'excluded') return m;
  if (m.tried && name !== wave.canary && (m.state === 'closed' || m.state === 'failed')) return m;
  if (!runCounts(m, run, wave)) {
    if (m.state === 'starting' && now - Date.parse(m.launchedAt) > START_TIMEOUT_MS)
      return { ...m, state: 'failed', error: 'no run started', endedAt: iso(now) };
    return m;
  }
  let state, error = null;
  if (run.state === 'running') state = 'running';
  else if (run.state === 'pr') state = run.prState === 'MERGED' ? 'merged' : run.prState === 'CLOSED' ? 'closed' : 'pr';
  else if (run.state === 'same') state = 'same';
  else if (run.state === 'failed') { state = 'failed'; error = run.error ? String(run.error) : 'the upgrade run failed'; }
  else if (run.state === 'committed') { state = 'failed'; error = 'committed, not pushed'; }
  else return m;
  m.state = state;
  m.error = error;
  if (run.pr && typeof run.pr === 'object' && run.pr.number != null) m.pr = { number: run.pr.number, url: run.pr.url || null };
  m.endedAt = state === 'running' ? null : m.endedAt || iso(now);
  return m;
}

/** Gives the name of the next canary: the `waiting` member that was never tried with the fewest changed files (`differ`), ties by name; or null. */
export function pickCanary(members) {
  const list = Object.entries(members || {}).filter(([, m]) => m.state === 'waiting' && !m.tried);
  list.sort(([a, x], [b, y]) => (x.differ || 0) - (y.differ || 0) || a.localeCompare(b));
  return list.length ? list[0][0] : null;
}

/**
 * Gives a new wave of the templates hash `hash`. `candidates` are `[{ name, root, differ, renderHash }]`, the outdated
 * projects; each one becomes a `waiting` member, or an `excluded` member when its name is in `excluded` (the owner
 * took it out of the fleet). With no candidate the wave is `done` at once.
 */
export function newWave(hash, candidates, now, excluded = []) {
  const members = {};
  for (const c of candidates || []) {
    members[c.name] = { root: c.root, differ: c.differ, renderHash: c.renderHash, tried: false,
      state: excluded.includes(c.name) ? 'excluded' : 'waiting', launchedAt: null, endedAt: null, pr: null, error: null, skipRun: null };
  }
  const none = !Object.keys(members).length;
  return { hash, startedAt: iso(now), endedAt: none ? iso(now) : null, stage: none ? 'done' : 'canary', canary: null,
    retry: null, why: null, collect: null, notified: [], members };
}

/**
 * Moves the wave one step. `live` is the number of members in `starting` or `running`. Gives
 * `{ wave, start: [{ name, role }], collect, notices: [{ key, project, text }] }`, with a copy of `wave` (the input
 * object does not change). Each notice key goes out once (`wave.notified`). With `paused`, nothing starts.
 */
export function stepWave(input, { paused = false, live = 0, now }) {
  const wave = JSON.parse(JSON.stringify(input));
  const out = { wave, start: [], collect: false, notices: [] };
  if (!['canary', 'followers', 'collect'].includes(wave.stage)) return out;
  wave.notified = Array.isArray(wave.notified) ? wave.notified : [];
  const notice = (key, project, text) => {
    if (wave.notified.includes(key)) return;
    wave.notified.push(key);
    out.notices.push({ key, project, text });
  };
  const names = Object.keys(wave.members).sort((a, b) => a.localeCompare(b));
  const block = (why) => {
    wave.stage = 'blocked';
    wave.why = why;
    const n = wave.notified.filter((k) => k.startsWith('blocked:')).length + 1;
    notice('blocked:' + n, wave.canary, why);
  };
  const finish = () => {
    wave.stage = 'done';
    wave.endedAt = iso(now);
    const prs = names.filter((n) => ['pr', 'merged'].includes(wave.members[n].state)).length;
    const failed = names.filter((n) => wave.members[n].state === 'failed').length;
    notice('done', null, `wave done: ${prs} PR${prs === 1 ? '' : 's'}, ${failed} failed`);
  };

  // the collector start was saved before this step: its answer is there, or the server stopped before it wrote it
  if (wave.stage === 'collect' && wave.collect) {
    if (wave.collect.ok === null || wave.collect.ok === undefined) {
      wave.collect.ok = false;
      wave.collect.output = 'the collector start was not recorded: use Collect template updates';
    }
    finish();
    return out;
  }

  if (wave.stage === 'canary') {
    // the canary's state decides the stage; `same`, `skipped` or `excluded` frees the place for the next canary
    const judge = () => {
      const c = wave.canary ? wave.members[wave.canary] : null;
      if (!c) { wave.canary = null; return; }
      const others = names.filter((n) => n !== wave.canary && wave.members[n].state === 'waiting').length;
      if (c.state === 'merged') wave.stage = 'followers';
      else if (SETTLED.has(c.state)) wave.canary = null;
      else if (c.state === 'failed') block(`canary ${wave.canary} failed: ${c.error || 'unknown error'}`);
      else if (c.state === 'closed') block(`canary PR #${c.pr?.number ?? '?'} was closed`);
      else if (c.state === 'pr') notice('canary-pr:' + wave.canary, wave.canary,
        `merge PR #${c.pr?.number ?? '?'} to start the other ${others} project${others === 1 ? '' : 's'}`);
    };
    judge();
    // a member whose run of these templates is already live or has a PR (a chip run, an open PR of the same files) is
    // the canary before any new start: it needs no run, and its PR proves the templates as well
    if (wave.stage === 'canary' && wave.canary === null) {
      const adopted = names.filter((n) => !wave.members[n].tried && ['running', 'pr', 'merged'].includes(wave.members[n].state))
        .sort((a, b) => (wave.members[a].differ || 0) - (wave.members[b].differ || 0) || a.localeCompare(b))[0];
      if (adopted) { wave.canary = adopted; wave.members[adopted].tried = true; judge(); }
    }
    if (wave.stage === 'canary' && wave.canary === null && !paused) {
      // Retry canary (`wave.retry`) starts the same project again, also when it was adopted and has more changed files
      const again = wave.retry && wave.members[wave.retry];
      const pick = again && again.state === 'waiting' && !again.tried ? wave.retry : pickCanary(wave.members);
      wave.retry = null;
      if (pick) {
        wave.canary = pick;
        Object.assign(wave.members[pick], { tried: true, state: 'starting', launchedAt: iso(now), endedAt: null, error: null });
        out.start.push({ name: pick, role: 'canary' });
      } else if (names.every((n) => SETTLED.has(wave.members[n].state))) {
        wave.stage = 'followers';
      } else block('no project left to try as canary');
    }
  }

  if (wave.stage === 'followers') {
    let running = live;
    if (!paused) {
      for (const n of names) {
        if (running >= WAVE_PARALLEL) break;
        const m = wave.members[n];
        if (m.state !== 'waiting') continue;
        Object.assign(m, { state: 'starting', launchedAt: iso(now), endedAt: null, error: null });
        out.start.push({ name: n, role: 'follower' });
        running++;
      }
    }
    if (!names.some((n) => wave.members[n].state === 'waiting' || LIVE.has(wave.members[n].state))) wave.stage = 'collect';
  }

  if (wave.stage === 'collect' && wave.collect === null && !paused) {
    wave.collect = { at: iso(now), ok: null, output: null };
    out.collect = true;
    notice('collect', null, 'every upgrade run of the wave ended: the template updates collector starts');
  }
  return out;
}

/**
 * Gives the project rows of GET /api/fleet: `{ name, role, state, pr, differ, error, excluded }` per project. A member row has
 * its role (`canary` once it was tried, else `follower`) and member state. A project that is not a member has role
 * null and the state `no-github` (no `issuesUrl`), `no-bootstrap`, `status-error`, `up-to-date` or
 * `not-in-wave`, in this order. `statusOf(name)` gives `{ state, differ, error }` of the bootstrap status, or null.
 * `excluded` is true when the project's name is in `excluded` (the owner took it out of the fleet).
 */
export function fleetRows(projects, wave, statusOf, excluded = []) {
  return (projects || []).map((p) => ({ ...fleetRow(p, wave, statusOf), excluded: excluded.includes(p.name) }));
}

/** Gives the row of one project for fleetRows(), with no `excluded` key. */
function fleetRow(p, wave, statusOf) {
  const m = wave && wave.members ? wave.members[p.name] : null;
  if (m) {
    return { name: p.name, role: m.tried || wave.canary === p.name ? 'canary' : 'follower', state: m.state,
      pr: m.pr || null, differ: m.differ ?? null, error: m.error || null };
  }
  const row = (state, s = null) => ({ name: p.name, role: null, state, pr: null, differ: s?.differ ?? null,
    error: state === 'status-error' ? s?.error || null : null });
  if (!p.issuesUrl) return row('no-github');
  const s = statusOf(p.name);
  if (s?.state === 'missing') return row('no-bootstrap', s);
  if (s?.state === 'error') return row('status-error', s);
  if (s?.state === 'ok') return row('up-to-date', s);
  return row('not-in-wave', s);
}
