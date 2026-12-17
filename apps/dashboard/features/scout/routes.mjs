// The route module of the 🔭 Scout drawer and of the scout proposals: GET /api/scout, POST /api/scout/run,
// POST /api/scout/unmute, POST /api/scout/confirm and POST /api/scout/dismiss.
// The server gives its functions and paths in through the context (`server.mjs`, `CTX`).
// Guide: docs/scout.md
import { readFileSync, writeFileSync, existsSync, mkdirSync, openSync, closeSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { plistScript } from '../../core/launchd.mjs';
import { NOTIFIERS } from '../../../scout/scout.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const SCOUT_NEEDS = ['json', 'planPost', 'safeName', 'projByName', 'loadJson', 'tilde', 'HOME', 'CLAUDE_DIR', 'CENTRAL', 'DASH_REPO', 'ENV', 'loadMeta', 'saveMeta', 'loadChat', 'saveChat', 'chatMessage', 'archivePlan'];

/**
 * Makes the Scout area of one server from the server context `ctx` (the keys of SCOUT_NEEDS).
 * Gives `{ routes, status, unmute, run, confirm, dismiss }`: `routes` holds the five rows of the area for `ROUTES`,
 * and the functions are the ones that the rows call. The state of a scout run started here lives in this call.
 */
export function scoutRoutes(ctx) {
  // --- the 🔭 Scout drawer: what is set up on this Mac, each project's last run, the log, Run now ---
  const SCOUT_CFG = path.join(ctx.CLAUDE_DIR, 'scout.json');
  const SCOUT_LOG = path.join(ctx.CENTRAL, 'logs', 'scout.log');
  const SCOUT_SCRIPT = path.join(ctx.DASH_REPO, 'apps', 'scout', 'scout.mjs');
  const SCOUT_PLIST = path.join(ctx.HOME, 'Library', 'LaunchAgents', 'com.plans-dashboard.scout.plist');
  const SCOUT_LOCK = path.join(ctx.CENTRAL, 'scout.lock');
  let scoutChild = null;
  // a run in progress, started here or by launchd: the scout writes its pid to scout.lock
  const scoutRunning = () => {
    const l = ctx.loadJson(SCOUT_LOCK, null);
    if (!l || !l.pid) return scoutChild ? { startedAt: null } : null;
    try { process.kill(l.pid, 0); return { startedAt: l.startedAt || null }; } catch { return scoutChild ? { startedAt: null } : null; }
  };
  // the profile names in ~/.aws/config and ~/.aws/credentials, without reading any key
  const awsProfiles = () => {
    const names = new Set();
    for (const f of ['config', 'credentials']) {
      let t = '';
      try { t = readFileSync(path.join(ctx.HOME, '.aws', f), 'utf8'); } catch {}
      for (const m of t.matchAll(/^\[(?:profile\s+)?([^\]\s]+)\s*\]/gm)) names.add(m[1]);
    }
    return names;
  };
  // the daily job counts as installed only while the script its plist starts exists: a plist from
  // before the scout moved to apps/scout/ fails every day, so the drawer shows the --install step again
  const scoutInstalled = () => {
    let xml;
    try { xml = readFileSync(SCOUT_PLIST, 'utf8'); } catch { return false; }
    const script = plistScript(xml);
    return !script || existsSync(script);
  };
  const logTail = (f, lines) => {
    try {
      const st = statSync(f), n = Math.min(st.size, 64 * 1024), buf = Buffer.alloc(n), fd = openSync(f, 'r');
      try { readSync(fd, buf, 0, n, st.size - n); } finally { closeSync(fd); }
      return buf.toString('utf8').split('\n').slice(-lines).join('\n').trim();
    } catch { return ''; }
  };
  /** Gives the body of GET /api/scout: the setup steps, the run in progress, each project's last run and the log tail. */
  const scoutStatus = () => {
    const cfg = ctx.loadJson(SCOUT_CFG, null), profiles = awsProfiles();
    const projects = Object.entries((cfg && cfg.projects) || {}).map(([name, c]) => ({
      name, registered: !!ctx.projByName(name), checks: c.checks || null,
      aws: c.aws && c.aws.profile ? { profile: c.aws.profile, ok: profiles.has(c.aws.profile) } : null,
      ...(({ lastRun, learn, checkRuns }) => ({ lastRun: lastRun || null, learn: learn || null, checkRuns: checkRuns || {} }))(ctx.loadJson(path.join(ctx.CENTRAL, 'state', name, 'scout.json'))),
      checksOn: c.checks || null,
      runs: ctx.loadJson(path.join(ctx.CENTRAL, 'state', name, 'scout-runs.json'), []),
    }));
    const running = scoutRunning();
    return {
      config: !!cfg, configPath: ctx.tilde(SCOUT_CFG), example: ctx.tilde(path.join(ctx.DASH_REPO, 'scripts', 'scout.example.json')),
      script: ctx.tilde(SCOUT_SCRIPT), docs: ctx.tilde(path.join(ctx.DASH_REPO, 'docs', 'scout.md')),
      installed: scoutInstalled(), mac: process.platform === 'darwin',
      notifier: NOTIFIERS.some((f) => existsSync(f)),
      running: !!running, startedAt: (running || {}).startedAt || null,
      current: running ? ctx.loadJson(path.join(ctx.CENTRAL, 'scout-current.json'), null) : null,
      projects, logPath: ctx.tilde(SCOUT_LOG), log: logTail(SCOUT_LOG, 200),
    };
  };
  /**
   * Unmutes a check (`b.check`) or one finding (`b.key`) of project `b.project`: the scout counts only what happens
   * after this moment. Gives `{ ok: true }` or `{ ok: false, output }`.
   */
  const scoutUnmute = (b) => {
    if (!ctx.safeName(b.project) || !ctx.projByName(b.project)) return { ok: false, output: 'Unknown project.' };
    const what = b.check ? 'check:' + String(b.check) : b.key ? 'key:' + String(b.key) : '';
    if (!what || what.length > 300) return { ok: false, output: 'Say which check or finding to unmute.' };
    const f = path.join(ctx.CENTRAL, 'state', b.project, 'scout.json'), st = ctx.loadJson(f, null);
    if (!st) return { ok: false, output: 'The scout has not run for this project yet.' };
    st.unmuted = { ...(st.unmuted || {}), [what]: new Date().toISOString() };
    if (st.learn) {
      if (b.check) delete (st.learn.mutedChecks || {})[b.check];
      if (b.key) delete (st.learn.mutedKeys || {})[b.key];
    }
    writeFileSync(f, JSON.stringify(st, null, 2) + '\n');
    return { ok: true };
  };
  /**
   * ▶ Run now: starts the same run as the 07:00 job, into the same log. Gives `{ ok: true }`, or `{ ok: false, output }`
   * when a run is in progress or the scout is not set up.
   */
  const scoutRun = () => {
    if (scoutRunning()) return { ok: false, output: 'The scout is already running.' };
    if (!existsSync(SCOUT_CFG)) return { ok: false, output: 'Set up ' + ctx.tilde(SCOUT_CFG) + ' first.' };
    mkdirSync(path.dirname(SCOUT_LOG), { recursive: true });
    const fd = openSync(SCOUT_LOG, 'a');
    // its own process group: a dashboard restart does not stop the run, and scout.lock shows it again
    const child = spawn(process.execPath, [SCOUT_SCRIPT], { env: ctx.ENV, stdio: ['ignore', fd, fd], detached: true });
    child.unref();
    closeSync(fd);
    scoutChild = child;
    const done = () => { if (scoutChild === child) scoutChild = null; };
    child.on('exit', done);
    child.on('error', done);
    return { ok: true };
  };

  // --- scout proposals (apps/scout/scout.mjs writes them with status "proposed") ---
  // Confirm: a new chat in the repo root runs /skill-1-plan, which writes the plan over the proposal,
  // so the plan keeps its card. Dismiss: archived with status "dismissed"; the scout reads that and
  // proposes the finding again only when it gets worse.
  const scoutConfirmPrompt = (rel) => `/skill-1-plan Turn the scout proposal in ${rel} into a plan.

Read that file first: it says what the scout found, with the evidence. Save the finished plan to that same file and replace the proposal, so the plan keeps its place on the dashboard. Keep the evidence in the plan's Context section.`;
  const scoutProposal = (proj, slug) => {
    if (ctx.loadMeta(proj)[slug]?.status !== 'proposed') return 'This plan is not a scout proposal that waits for you.';
    if (!existsSync(path.join(proj.plansDir, slug + '.md'))) return 'Plan file not found.';
    return '';
  };
  /** Confirms the scout proposal `slug` of `proj`: a chat in the repo root turns it into a plan. Gives `{ ok, output? }`. */
  const scoutConfirm = async (proj, slug) => {
    const why = scoutProposal(proj, slug);
    if (why) return { ok: false, output: why };
    const before = ctx.loadChat(proj, slug);
    // the scout's own session (its summary of the finding) goes on; otherwise a new one
    ctx.saveChat(proj, slug, { ...before, root: true, current: before.root ? before.current || null : null, fork: false });
    const rel = path.relative(proj.root, path.join(proj.plansDir, slug + '.md'));
    const r = await ctx.chatMessage(proj, slug, { text: scoutConfirmPrompt(rel), mode: 'default', model: 'default' });
    if (!r.ok) { ctx.saveChat(proj, slug, before); return r; }
    const m = ctx.loadMeta(proj);
    m[slug] = { ...m[slug], status: null };
    ctx.saveMeta(proj, m);
    return { ok: true };
  };
  /** Dismisses the scout proposal `slug` of `proj`: archives it with status "dismissed". Gives `{ ok, output? }`. */
  const scoutDismiss = async (proj, slug) => {
    const why = scoutProposal(proj, slug);
    if (why) return { ok: false, output: why };
    const r = await ctx.archivePlan(proj, slug);
    if (!r.ok) return r;
    const m = ctx.loadMeta(proj);
    m[slug] = { ...m[slug], status: 'dismissed' };
    ctx.saveMeta(proj, m);
    return { ok: true };
  };

  const routes = [
    { method: 'GET', path: '/api/scout', handler: async ({ res }) => ctx.json(res, 200, scoutStatus()) },
    { method: 'POST', path: '/api/scout/run', handler: async ({ res }) => ctx.json(res, 200, scoutRun()) },
    { method: 'POST', path: '/api/scout/unmute', handler: async ({ res, b }) => ctx.json(res, 200, scoutUnmute(b)) },
    { method: 'POST', path: '/api/scout/confirm', handler: ctx.planPost(async ({ res, b, proj }) => ctx.json(res, 200, await scoutConfirm(proj, b.slug))) },
    { method: 'POST', path: '/api/scout/dismiss', handler: ctx.planPost(async ({ res, b, proj }) => ctx.json(res, 200, await scoutDismiss(proj, b.slug))) },
  ];
  return { routes, status: scoutStatus, unmute: scoutUnmute, run: scoutRun, confirm: scoutConfirm, dismiss: scoutDismiss };
}
