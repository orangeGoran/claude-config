// The route module of the launch line and the run actions: the launch line of the whole computer (the queue files, the
// gate, the start lock and the queue check); ▶ Launch, Resume, Clean up, the generic launcher and its run record; the
// lanes, the run log and the run report rows.
// The server gives its functions and paths in through the context (`server.mjs`, `CTX`); the watcher and `/api/state`
// call the module object `launch`.
// Pure helpers: ../../core/launch-gate.mjs, ../../core/watch.mjs, ../../core/start-order.mjs, ../../core/env.mjs, ../fast-lane/fast-lane.mjs;
// Guide: docs/plans-dashboard.md, "Launch queue".
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { runningCount, redact } from '../../core/watch.mjs';
import { envMs } from '../../core/env.mjs';
import { localRepos } from '../../core/run-rules.mjs';
import { gateCheck, queueOrder, itemAction, dropReason } from '../../core/launch-gate.mjs';
import { byOrder, firstBlocker } from '../../core/start-order.mjs';
import { fastLaunchArg, fastLaunchOf } from '../fast-lane/fast-lane.mjs';
import { quotaGuard, QUOTA_EVENT_AGE_MS } from './quota-guard.mjs';
import { pauseStore } from './pause-store.mjs';
import { lineHolds } from './line-holds.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const LAUNCH_NEEDS = ['json', 'planPost', 'safeName', 'allProjects', 'loadJson', 'tilde', 'CENTRAL', 'ENV', 'loadMeta', 'holdsLock', 'fence', 'STALE_RUN_MS', 'chats', 'pipelineLive', 'prUpdateHeld', 'worktreeOf', 'parkedWorking', 'text', 'chatEnd', 'relatedEnv', 'pipelineModes', 'pipelineRunInfo', 'genericRunInfo', 'loadRuns', 'saveRuns', 'runExitFile', 'runReportFile', 'loadSummaries', 'saveSummaries', 'listPlans', 'invalidateState', 'takeLock', 'LOST_LOCK', 'queueOn', 'TEST_TICK', 'GAP_MS', 'PENDING_MS', 'PR_UPDATE_BUSY', 'logHistory', 'writeJsonFile', 'loadOrder', 'startReadyNow', 'enginesEnv', 'usageNow', 'enginesNow', 'addEvents', 'notifyMac', 'poQuestions', 'pipelineBase', 'gitRaw', 'conductorNow', 'sprintsNow', 'GATE_FRESH_MS'];

/**
 * Makes the launch area of one server from the server context `ctx` (the keys of LAUNCH_NEEDS). The module keeps the
 * state of the launch line: the `launches` map, the start lock, the last gate result and the queue check flags.
 * Gives an object with these keys:
 * - `routes`: the twelve rows of the launch line, the run actions, the lanes, the run log and the run report for `ROUTES`.
 * - `launches`: the Map `<project>/<slug>` -> `{ state, at, output }` of the launches that start or failed.
 * - `launchPipeline(proj, items)`: starts the pipeline runs of `items` (`[{ slug, mode, stackOn }]`).
 * - `noteStart()`: writes "now" as the last start; `loadLast()`: reads the time of the last start.
 * - `gateNow(projects)`: checks the gate now; `lastGate()`: the result of the last gate check, or null.
 * - `withStartLock(fn)`: runs `fn` after every earlier start check ended.
 * - `testGateDelay()`: the test wait after an open gate (DASH_TEST_TICK only).
 * - `itemFile(project, slug)`, `readQueue()`: the queue file of a plan, and every plan in line in start order.
 * - `queuedLaunch(queue, key)`: the `launch` field of a plan in line, for /api/state.
 * - `lineHeld(item)`: why the last check held a plan in line (line-holds.mjs), or null.
 * - `queueTick()`: one check of the launch line; `busy()`: true while a check runs or is scheduled.
 * - `quotaHoldNow()`, `codexHoldNow()`: the Claude and the Codex usage hold now, or null; `loadQuotaPct()`: the limit (%).
 * - `pause`: the store of ⏸ Pause all (pause-store.mjs): the switch that closes the gate, and the stopped runs.
 * - `quotaWatch(projects)`: the watcher step of the quota events (quota-guard.mjs).
 */
export function launchRoutes(ctx) {
  // the launch queue (docs/plans-dashboard.md, "Launch queue"): one file per plan in line, the cap, the last start
  const QUEUE_DIR = path.join(ctx.CENTRAL, 'launch-queue');
  const GATE_FILE = path.join(ctx.CENTRAL, 'launch-gate.json');
  const LAST_FILE = path.join(ctx.CENTRAL, 'launch-last.json');
  const quota = quotaGuard(ctx, GATE_FILE);  // the usage hold of the gate and the quota events (quota-guard.mjs)
  const pause = pauseStore(ctx);             // ⏸ Pause all: closes the gate, and the runs to resume (pause-store.mjs)
  const holds = lineHolds(ctx);              // the holds that can come after ▶ Launch (line-holds.mjs)
  const DEFAULT_MAX_RUNS = 6;                // runs at the same time on the computer, all projects (⚙ Settings)
  const CRASH_FREE_MS = 60 * 1000;           // the launch gate: a "running" report with no process stops counting after this

  // ---------- actions ----------

  // pipeline flavor: delegate to the repo's auto-pipeline.sh
  const dashLog = (proj) => {
    mkdirSync(proj.autoRunsDir, { recursive: true });
    return openSync(path.join(proj.autoRunsDir, '_dashboard.log'), 'a');
  };
  // "<project>/<slug>" -> { state: 'starting' | 'failed', at, output }. The launcher sets up
  // a worktree and runs pnpm install for each plan in turn before the run appears, so this
  // is what the list shows in between. In memory only: a restart forgets it, which is fine.
  const launches = new Map();
  // `env`: the engine env of these plans (ctx.enginesEnv(proj, planText)), read at each start and resume
  const runLauncher = (proj, args, slugs, env) => {
    const logFile = path.join(proj.autoRunsDir, '_dashboard.log');
    const fd = dashLog(proj);
    const from = statSync(logFile).size;
    const keys = slugs.map((s) => proj.name + '/' + s);
    for (const s of slugs) ctx.chatEnd(proj, s);
    for (const k of keys) { launches.set(k, { state: 'starting', at: Date.now() }); }
    // the other repos of the project's group, for the run's tickets (docs/plans-dashboard.md, "Groups and the checklist"),
    // and their roots, for the run's read-only git -C rules; the engine of each pipeline step (the plan's sprint first, then
    // engines.json), read again at each start and resume (docs/plans-dashboard.md, "Engine per pipeline step")
    const child = spawn('bash', [proj.launcherScript, ...args], {
      cwd: proj.root, env: { ...ctx.ENV, DASH_RELATED_REPOS: ctx.relatedEnv(proj), DASH_LOCAL_REPOS: localRepos(proj, ctx.allProjects()).join('\n'), ...env }, detached: true, stdio: ['ignore', fd, fd],
    });
    closeSync(fd); // the child holds its own copy
    child.on('exit', (code) => {
      // `from` counts bytes, so cut the bytes: the log holds multi-byte characters
      let lines = [];
      try { lines = readFileSync(logFile).subarray(from).toString('utf8').trim().split('\n'); } catch {}
      for (const slug of slugs) {
        const key = proj.name + '/' + slug;
        // a launcher exits 0 even when it skipped a plan, and names the plan on the SKIP line
        const skip = lines.find((l) => l.startsWith('SKIP:') && skipNames(l, slug));
        if (skip) launches.set(key, { state: 'failed', at: Date.now(), output: skip });
        else if (code === 0) launches.delete(key);
        // the launcher stopped early: keep what it printed, so the list can say why
        else launches.set(key, { state: 'failed', at: Date.now(),
          output: lines.slice(-20).join('\n') || 'launcher exited with code ' + code });
      }
    });
    child.unref();
  };
  // whole words only: a skip of plan "foo-2" says nothing about plan "foo"
  const skipNames = (line, slug) => line.split(/[\s/]+/).some((w) => w === slug || w === slug + '.md');
  // an unknown or missing mode id falls back to the project's default mode
  const modeFlag = (proj, id) => {
    const modes = ctx.pipelineModes(proj);
    return (modes.find((m) => m.id === id) || modes.find((m) => m.default) || modes[0]).flag;
  };
  /**
   * Starts the pipeline runs of `items` (`[{ slug, mode, stackOn }]`). An item with `stackOn` (`auto/<parent-slug>`, the
   * watcher's stacked start of a go plan with a parent) gets `--stack-on=<stackOn>` and its own launcher call. A fast plan (lane line `fast`, no `lane: "full"` pick in
   * plan-meta.json, a launcher with `--fast`) gets `--fast` after the mode flag. Each plan gets the engine env of its
   * sprint (ctx.enginesEnv(proj, planText)); one launcher call per mode, lane and engine env, so plans of different
   * sprints never share an env. The pick and the sprint file are read now, so a plan in the launch line uses them as
   * they are at the moment it starts.
   * Example: a.md of sprint s1 (Engines `test codex`) and b.md with no sprint, same mode → two launcher calls.
   */
  const launchPipeline = (proj, items) => {
    const supports = fastLaunchOf(proj.launcherScript);
    const meta = supports ? ctx.loadMeta(proj) : {};
    const groups = new Map(); // "<flag>|<fast or ''>|<env JSON>|<stack>" -> { flag, fast, env, stack, slugs }
    for (const it of items) {
      const flag = modeFlag(proj, it.mode);
      let planText = '';
      try { planText = readFileSync(path.join(proj.plansDir, it.slug + '.md'), 'utf8'); } catch {}
      const fast = fastLaunchArg({ supports, planText, pick: meta[it.slug]?.lane });
      const env = ctx.enginesEnv(proj, planText);
      // engineEnv() writes its keys always in the same order, so the same env gives the same key
      // the launcher takes one plan per --stack-on: a stacked item never shares its call
      const stack = typeof it.stackOn === 'string' && it.stackOn ? '--stack-on=' + it.stackOn : '';
      const k = flag + '|' + (fast || '') + '|' + JSON.stringify(env) + '|' + (stack ? stack + '|' + it.slug : '');
      (groups.get(k) || groups.set(k, { flag, fast, env, stack, slugs: [] }).get(k)).slugs.push(it.slug);
    }
    for (const g of groups.values())
      runLauncher(proj, [g.flag, ...(g.fast ? [g.fast] : []), ...(g.stack ? [g.stack] : []), ...g.slugs.map((s) => s + '.md')], g.slugs, g.env);
  };
  // The plan text of a resumed run: the worktree copy first (the resume continues that worktree, so its plan names the
  // run's sprint; the run moves its plan to done/ before the commit), then the main copy (a merged plan whose worktree
  // is gone). None → '' (the global engines).
  const resumePlanText = (proj, slug) => {
    const wt = path.join(ctx.worktreeOf(proj, slug), '.plans');
    for (const f of [path.join(wt, slug + '.md'), path.join(wt, 'done', slug + '.md'),
      path.join(proj.plansDir, slug + '.md'), path.join(proj.plansDir, 'done', slug + '.md')]) {
      try { return readFileSync(f, 'utf8'); } catch {}
    }
    return '';
  };
  // The plan view preselects the mode the run was launched with (the report's `**Mode**:`
  // line), so `picked` is that mode unless the user changed it. Without a pick, the line.
  const resumeFlag = (proj, slug, picked) =>
    modeFlag(proj, ctx.pipelineModes(proj).some((m) => m.id === picked)
      ? picked : (ctx.pipelineRunInfo(proj, slug) || {}).mode);
  // "<project>/<slug>" of the resumes that check now: the owner's ▶ Resume and `dash resume` never start two launchers
  const resuming = new Set();
  /**
   * Resumes the stopped pipeline run of `slug` (`auto-pipeline.sh --resume <slug> <mode flag>`). One path for
   * `POST /api/resume` and `dash resume`. It refuses when a resume of the plan checks now or starts
   * (`{ busy: 'resume' }`), when the run is live (`{ busy: 'live' }`) and when a PR update holds the plan
   * (`{ busy: 'pr-update' }`). Then it calls the sync `before()` when given, with no await after the live check:
   * a returned text stops the resume (`{ busy: 'stop', output }`), a throw gives `{ busy: 'write', output }`.
   * Example: two calls at the same time → the first gives `{ ok: true }` and one launcher, the second `{ busy: 'resume' }`.
   */
  const resumeRun = async (proj, slug, mode, before) => {
    const key = proj.name + '/' + slug;
    if (resuming.has(key)) return { busy: 'resume' };
    resuming.add(key);
    try {
      if (launches.get(key)?.state === 'starting') return { busy: 'resume' };
      if (await ctx.pipelineLive(proj, slug)) return { busy: 'live' };
      if (ctx.prUpdateHeld(proj, slug)) return { busy: 'pr-update' };
      if (before) {
        let stop;
        try { stop = before(); } catch { return { busy: 'write', output: 'the plan in the worktree could not be written' }; }
        if (stop) return { busy: 'stop', output: stop };
      }
      // a resume starts at once (not in line) but counts as a start: the next start from the line waits the gap (D3)
      noteStart();
      runLauncher(proj, ['--resume', slug, resumeFlag(proj, slug, mode)], [slug], ctx.enginesEnv(proj, resumePlanText(proj, slug)));
      pause.forget(proj.name, slug);   // it runs again: ▶ Resume all must not resume it a second time
      return { ok: true };
    } finally { resuming.delete(key); }
  };
  // the refusal texts of resumeRun(), for its callers
  const RESUME_BUSY = { resume: 'a resume of this plan runs now', live: 'the run is live' };

  // generic flavor: spawn the configured launcher command, capture log, track pid
  const launchGeneric = (proj, slug, launcherIdx) => {
    const l = proj.launchers[launcherIdx];
    if (!l || !l.cmd) return { ok: false, output: 'No launcher configured for this project yet.' };
    const existing = ctx.genericRunInfo(proj, slug);
    if (existing.live) return { ok: false, output: 'A run for this plan is already live.' };
    ctx.chatEnd(proj, slug);
    const planPath = path.join(proj.plansDir, slug + '.md');
    const cmd = l.cmd
      .replaceAll('{plan}', planPath)
      .replaceAll('{root}', proj.root)
      .replaceAll('{slug}', slug);
    mkdirSync(proj.logsDir, { recursive: true });
    mkdirSync(proj.stateDir, { recursive: true });
    const exitFile = ctx.runExitFile(proj, slug);
    try { unlinkSync(exitFile); } catch {}   // a stale code would read as "already finished"
    const reportFile = ctx.runReportFile(proj, slug);
    try { unlinkSync(reportFile); } catch {} // and a stale report as the last run's outcome
    // an EXIT trap (not a trailing line) so the code is recorded even when the launcher
    // calls exit itself; the path travels via the environment to dodge shell quoting
    const script = `trap 'printf %s $? > "$DASH_EXIT_FILE"' EXIT\n` + cmd + '\n';
    const env = { ...ctx.ENV, DASH_EXIT_FILE: exitFile, PLAN_REPORT: reportFile };
    const fd = openSync(path.join(proj.logsDir, slug + '.log'), 'a');
    const argv = process.platform === 'darwin'
      ? ['caffeinate', ['-i', 'bash', '-lc', script]]   // keep the mac awake overnight
      : ['bash', ['-lc', script]];
    noteStart();   // starts at once, but the next start from the launch line waits the gap (D3)
    const child = spawn(argv[0], argv[1], {
      cwd: proj.root, env, detached: true, stdio: ['ignore', fd, fd],
    });
    child.unref();
    const runs = ctx.loadRuns(proj);
    runs[slug] = { pid: child.pid, label: l.label || 'launcher', cmd,
      startedAt: new Date().toISOString(), exitCode: null };
    ctx.saveRuns(proj, runs);
    child.on('exit', (code) => {
      const r = ctx.loadRuns(proj);
      if (r[slug] && r[slug].pid === child.pid) {
        r[slug].exitCode = code == null ? -1 : code;
        r[slug].finishedAt = new Date().toISOString();
        ctx.saveRuns(proj, r);
      }
    });
    return { ok: true };
  };
  const clearGenericRun = (proj, slug) => {
    const info = ctx.genericRunInfo(proj, slug);
    if (info.live) return { ok: false, output: 'Run is still live — not clearing.' };
    const runs = ctx.loadRuns(proj);
    delete runs[slug];
    ctx.saveRuns(proj, runs);
    try { unlinkSync(path.join(proj.logsDir, slug + '.log')); } catch {}
    try { unlinkSync(ctx.runExitFile(proj, slug)); } catch {}
    try { unlinkSync(ctx.runReportFile(proj, slug)); } catch {}
    return { ok: true, output: 'Run record and log cleared.' };
  };

  const cleanup = (proj, slug, artifacts) =>
    new Promise((resolve) => {
      execFile('bash', [proj.launcherScript, '--cleanup', slug], { cwd: proj.root, env: ctx.ENV, timeout: 60000 },
        (err, stdout, stderr) => {
          const output = ((stdout || '') + (stderr || '')).trim();
          if (err) return resolve({ ok: false, output });
          if (artifacts) {
            for (const ext of ['.md', '.log', '-settings.json', '-pr-body.md', '-related.json', '-pr-body-live.md'])
              try { unlinkSync(path.join(proj.autoRunsDir, slug + ext)); } catch {}
            const s = ctx.loadSummaries(proj); delete s[slug]; ctx.saveSummaries(proj, s);
          }
          resolve({ ok: true, output });
        });
    });

  // the project's own .claude/scripts/plan-lanes.mjs: which plans can run in parallel
  const runLanes = (proj) => new Promise((resolve) =>
    execFile(process.execPath, [path.join(proj.root, '.claude/scripts/plan-lanes.mjs'), '--json'],
      { cwd: proj.root, env: ctx.ENV, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        if (err) return resolve({ error: String(err) });
        try { resolve(JSON.parse(stdout)); } catch { resolve({ error: 'analyzer returned invalid JSON' }); }
      }));
  // a prompt for Claude Code that adds the missing lane checkers; the dashboard reads the fields listed in it
  const lanesFixPrompt = (missing, model) => [
    'Add a plan lane checker to ' + (missing.length === 1 ? 'this repo' : 'these repos') +
      ', so the plans dashboard can suggest which plans can run in parallel across all projects:',
    '',
    ...missing.map((p) => '- ' + p.name + ': ' + ctx.tilde(p.root) + ' (plans in ' + ctx.tilde(p.plansDir) + ')'),
    '',
    'In each repo, create .claude/scripts/plan-lanes.mjs. It reads every plan in the plans folder, finds the repo files each plan says it will touch, and puts plans that share files into one "lane" (they must run one after another). Plans in different lanes can run at the same time in separate worktrees.',
    model
      ? 'Read ' + ctx.tilde(path.join(model.root, '.claude/scripts/plan-lanes.mjs')) + ' first and follow it. Adapt it to each repo: its plans folder, its source layout, and its own list of shared files that many plans only append to (registrations, enums, translation files). Those files must not force plans into one lane.'
      : 'Treat shared files that many plans only append to (registrations, enums, translation files) as soft conflicts: they must not force plans into one lane.',
    '',
    '`node .claude/scripts/plan-lanes.mjs --json` must print one JSON object with:',
    '- schedulableCount, laneCount, maxParallel: numbers',
    '- recommendedBatch: [{ slug, file, areas: [string], validation: { claude, codex, rounds } }], the plans to start now, at most one per lane',
    '- lanes: [{ lane, label, members: [slug] }]',
    '- inFlight: [{ slug, autoRunStatus }], plans already running or waiting for review',
    '',
    'Run it in each repo and check the lanes against the real plans. Do not commit.',
  ].join('\n');

  // ---------- launch queue ----------
  // ▶ Launch puts plans in one line for the whole computer; the server that holds watcher.lock starts the
  // next one only when the gate is open (launch-gate.mjs). Guide: docs/plans-dashboard.md, "Launch queue".
  // Files (each server writes them without the lock, so none is read-modify-write, except launch-gate.json):
  //   launch-queue/<project>/<slug>.json  { id, project, slug, mode, at, startedAt?, holds? }, one per plan in line;
  //                                       holds: { sprint, po }, the holds that were there at ▶ Launch
  //   launch-gate.json                    { maxRuns, quotaPct }, written only by POST /api/launch-gate; a POST with one key
  //                                       reads the other key first (two saves at the same time: the last one wins)
  //   quota-guard.json                    { claude, codex }, the held windows, written by the watcher lock holder
  //   launch-last.json                    { at }, the time of the last start in any server

  const itemFile = (project, slug) => path.join(QUEUE_DIR, project, slug + '.json');
  const badQueueFiles = new Set();
  const noteBadItem = (f) => {
    if (badQueueFiles.has(f)) return;
    badQueueFiles.add(f);
    console.log('launch queue: skipped a bad file: ' + redact(f));
  };
  // a parsed item with a valid shape whose project and slug equal its folder and file name, else null
  const checkItem = (o, project, slug) =>
    queueOrder([o]).length === 1 && o.project === project && o.slug === slug ? o : null;
  /** Reads the item of one plan in line. Returns null when there is no file or the file is bad. */
  const readItem = (project, slug) => {
    let raw;
    try { raw = readFileSync(itemFile(project, slug), 'utf8'); } catch { return null; }
    try { return checkItem(JSON.parse(raw), project, slug); } catch { return null; }
  };
  const QUEUE_MODE = /^[A-Za-z0-9._-]+$/;
  /**
   * Puts one plan in line. A plan already in line keeps its id, place (`at`) and mark (`startedAt`) and takes the new mode
   * and the new `holds` (a new ▶ Launch is a new decision of the owner).
   * A mode that is not a string of at most 40 letters, digits, `.`, `_` or `-` is stored as null (the default mode).
   */
  const writeItem = ({ project, slug, mode, holds }, at) => {
    const m = typeof mode === 'string' && mode.length <= 40 && QUEUE_MODE.test(mode) ? mode : null;
    const cur = readItem(project, slug);
    const o = cur ? { ...cur, mode: m, holds } : { id: randomBytes(8).toString('hex'), project, slug, mode: m, at, holds };
    ctx.writeJsonFile(itemFile(project, slug), o);
    return o;
  };
  /** Removes a plan from the line. With `id`, only when the file still has that id. True when a file was deleted. */
  const removeItem = (project, slug, id) => {
    if (id != null) {
      const cur = readItem(project, slug);
      if (!cur || cur.id !== id) return false;
    }
    try { unlinkSync(itemFile(project, slug)); return true; } catch { return false; }
  };
  /** Reads every plan in line, of all projects, in start order. A bad file is logged once and left on disk. */
  const readQueue = () => {
    let dirs;
    try { dirs = readdirSync(QUEUE_DIR, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    const items = [];
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const dir = path.join(QUEUE_DIR, d.name);
      for (const f of readdirSync(dir)) {
        if (!f.endsWith('.json')) continue;
        const slug = f.slice(0, -5);
        let o = null;
        try { o = checkItem(JSON.parse(readFileSync(path.join(dir, f), 'utf8')), d.name, slug); } catch {}
        if (o) items.push(o); else noteBadItem(path.join(dir, f));
      }
    }
    // the owner's start order first, then the order of the launches
    return byOrder(queueOrder(items), (q) => q.project + '/' + q.slug, ctx.loadOrder());
  };
  /** The cap of runs at the same time on the computer: an integer 1–50 from launch-gate.json, else 6. */
  const loadGate = () => {
    const n = (ctx.loadJson(GATE_FILE, null) || {}).maxRuns;
    return Number.isInteger(n) && n >= 1 && n <= 50 ? n : DEFAULT_MAX_RUNS;
  };
  /** Writes launch-gate.json; a key that is not given keeps its current value. */
  const saveGate = ({ maxRuns, quotaPct }) =>
    ctx.writeJsonFile(GATE_FILE, { maxRuns: maxRuns ?? loadGate(), quotaPct: quotaPct ?? quota.loadQuotaPct() });
  /** The time (ms) of the last start in any server, from launch-last.json; 0 when none. */
  const loadLast = () => {
    const v = (ctx.loadJson(LAST_FILE, null) || {}).at;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  /** Writes "now" as the last start. Every start calls it: the line, the watcher, a resume, a generic launcher (D3). */
  const noteStart = () => {
    try { ctx.writeJsonFile(LAST_FILE, { at: Date.now() }); }
    catch (e) { console.log('launch queue: cannot write the last start: ' + redact(e.message || e)); }
  };

  /**
   * Reads the test hold of the DASH_GATE_HOLD_FILE test hook: the `hold` text of that JSON file, or null.
   * With no hook, no file or no `hold` text, the result is null and the hook does not close the gate.
   */
  const testHoldNow = () => {
    const f = process.env.DASH_GATE_HOLD_FILE;
    if (!f) return null;
    try { const h = JSON.parse(readFileSync(f, 'utf8')).hold; return typeof h === 'string' && h ? h : null; }
    catch { return null; }
  };
  /**
   * Counts the runs of all `projects`: the running plans, the live runs of plans already moved to done/,
   * and the starts marked in the launch line in the last PENDING_MS that no plan row shows yet.
   * Puts the rows of each project in `rowsBy` (project name -> rows of listPlans()), and adds one
   * `{ name, plansMs, liveMs }` per project to `times` (the time of its listPlans() call, and of its archived live checks).
   * Cost: one listPlans() per project (one pgrep per plan). It runs only while the line is not empty,
   * at a watcher start, and on GET /api/launch-gate?check=1. A slow check writes the `launch gate: slow check` log line (gateNow()).
   */
  const globalRunning = async (projects, rowsBy, times = []) => {
    let n = 0;
    for (const p of projects) {
      const t0 = performance.now();
      const rows = await ctx.listPlans(p);
      const t1 = performance.now();
      rowsBy.set(p.name, rows);
      // a live process counts for as long as it runs; a "running" report with no process (a run that died with
      // its launcher, for example in a reboot) holds its place only CRASH_FREE_MS after its last write, not STALE_RUN_MS
      n += runningCount(rows.filter((x) => !x.archived), Date.now(), CRASH_FREE_MS);
      for (const r of rows) {
        if (!r.archived) continue;
        if (p.hasPipeline ? r.worktree && await ctx.pipelineLive(p, r.slug) : ctx.genericRunInfo(p, r.slug).live) n++;
      }
      times.push({ name: p.name, plansMs: Math.round(t1 - t0), liveMs: Math.round(performance.now() - t1) });
    }
    // a start marked in the line (D9) that its plan does not show yet: a launcher still in its preflight after a
    // server stop. It counts for PENDING_MS only, so a mark of a launch that died cannot hold the gate for ever.
    let line = [];
    try { line = readQueue(); } catch {}
    for (const it of line) {
      if (it.startedAt == null || Date.now() - it.startedAt >= ctx.PENDING_MS) continue;
      const row = (rowsBy.get(it.project) || []).find((r) => r.slug === it.slug && !r.archived);
      if (!row || (runningCount([row], Date.now(), ctx.STALE_RUN_MS) === 0 && !row.worktree)) n++;
    }
    return n;
  };
  // the result of the last gate check in this server, for the reason in a queued row
  let lastGate = null;
  // the number of the newest gate check that started, and of the check that wrote lastGate
  let gateSeq = 0, lastGateSeq = 0;
  /**
   * Checks the gate now: `{ open, reason, running, maxRuns, lastStartAt, quota, rowsBy }`.
   * It reads the Claude usage again first (the usage API at most once a minute), so `quota` is the Claude usage hold
   * (`quotaHold()`) or null; a hold closes the gate before every other check. `usageMs` is the time of the usage read.
   * `lastStartAt` is read first, so a start in any server during the awaits shows
   * as a changed value later.
   * The result goes into lastGate only when no check that started later wrote lastGate first,
   * so a slow old check never replaces a newer result.
   */
  const gateNow = async (projects) => {
    const seq = ++gateSeq;
    const start = performance.now();
    const lastStartAt = loadLast();
    const rowsBy = new Map();
    const times = [];
    const running = await globalRunning(projects, rowsBy, times);
    const tm = performance.now();
    await ctx.usageNow().usageClaudeRefresh();
    const usageMs = Math.round(performance.now() - tm);
    const maxRuns = loadGate();
    const q = quota.quotaHoldNow();
    const paused = pause.reason();
    const g = gateCheck({ paused, running, maxRuns, testHold: testHoldNow(), lastStartAt, gapMs: ctx.GAP_MS, now: Date.now(), quota: q });
    const result = { ...g, running, maxRuns, lastStartAt, quota: q, paused, at: Date.now() };
    if (seq > lastGateSeq) { lastGate = result; lastGateSeq = seq; }
    const total = Math.round(performance.now() - start);
    if (total >= envMs('DASH_GATE_SLOW_MS', 5000, 600000)) console.log(slowGateLine(total, usageMs, times));
    return { ...result, rowsBy };
  };
  /**
   * Gives the log line of a slow gate check: the total time, the time of the usage read, and the 3 slowest projects
   * (by plansMs + liveMs). The short parts come first, so the 500-character cut of redact() never removes them.
   */
  const slowGateLine = (total, usageMs, times) => {
    const slowest = [...times].sort((a, b) => (b.plansMs + b.liveMs) - (a.plansMs + a.liveMs)).slice(0, 3)
      .map((t) => `${t.name} plans ${t.plansMs} ms live ${t.liveMs} ms`);
    return redact(`launch gate: slow check ${total} ms (usage ${usageMs} ms; slowest: ${slowest.join(', ') || 'none'})`);
  };
  /**
   * Test hook (only with DASH_TEST_TICK=1): waits DASH_TEST_GATE_DELAY_MS after a gate check that found the gate open,
   * before the start. A test can then change the plan (for example ⏸ Hold) between the gate check and the start.
   */
  const testGateDelay = async () => {
    const delay = ctx.TEST_TICK ? +process.env.DASH_TEST_GATE_DELAY_MS : 0;
    if (delay > 0) { console.log('launch gate: test delay'); await new Promise((r) => setTimeout(r, delay)); }
  };
  // One start at a time in this server: the queue timer and the watcher's step 6 run their checks and their start in it (D8).
  let startChain = Promise.resolve();
  /** Runs `fn` after every earlier `fn` ended, and returns its result. */
  const withStartLock = (fn) => {
    const r = startChain.then(() => fn());
    startChain = r.catch(() => {});
    return r;
  };
  // a launcher (auto-pipeline.sh) for the plan still runs, for example in its preflight after a server stop
  const launcherAlive = (slug) => new Promise((resolve) =>
    execFile('pgrep', ['-f', `[a]uto-pipeline\\.sh .*${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.md`], (err) => resolve(!err)));
  const queueDrop = (item, reason, trace) => {
    if (!removeItem(item.project, item.slug, item.id)) return;
    holds.note(item, null);
    console.log(`launch queue: removed ${item.project}/${item.slug}: ${reason}`);
    // a marked item that has a run or a worktree now did start: no "didn't start" for it (D9)
    // a launch that is starting now (a resume) keeps its own state
    if (trace && item.startedAt == null && launches.get(item.project + '/' + item.slug)?.state !== 'starting')
      launches.set(item.project + '/' + item.slug, { state: 'failed', at: Date.now(), output: 'removed from the launch line: ' + reason });
  };
  /** Gives the reason why a plan in line can never start (its project, pipeline or plan file is gone), or null. */
  const lineGone = (projects, item) => {
    const proj = projects.find((p) => p.name === item.project);
    return !proj ? 'no project' : !proj.hasPipeline ? 'no pipeline'
      : !existsSync(path.join(proj.plansDir, item.slug + '.md')) ? 'no plan file' : null;
  };
  /**
   * Starts at most one plan from the line (D6, D11): the first item that can start, when the gate is open.
   * Items that can never start are removed; items that must wait keep their place. Returns the key of the started plan, or null.
   * Runs inside withStartLock(). From the last check to the launch there is no await (D8).
   */
  const startFromLine = async (projects) => {
    // a plan whose project, pipeline or plan file is gone leaves the line also while the gate is closed,
    // so it does not hold a "#n" place for as long as the computer is busy
    const q = [];
    for (const item of readQueue()) {
      const gone = lineGone(projects, item);
      if (gone) { queueDrop(item, gone, false); continue; }
      q.push(item);
      // a sprint hold of ▶ Launch that ended: the same hold counts when it comes back
      const left = holds.gone(projects.find((p) => p.name === item.project), item);
      const cur = left && readItem(item.project, item.slug);
      if (cur && cur.id === item.id) ctx.writeJsonFile(itemFile(item.project, item.slug), { ...cur, holds: left });
    }
    if (!q.length) return null;
    // only held items that are not marked: none can start, so no gate check (one listPlans() per project) runs
    // for a line that the owner holds. A held item that itemAction() may drop (proposed, a worktree, a run report,
    // a starting or live run) goes on to the check below, so the shortcut never keeps an item that must leave the line
    let heldOnly = true;
    for (const it of q) {
      const proj = projects.find((p) => p.name === it.project);
      const m = proj && ctx.loadMeta(proj)[it.slug];
      if (it.startedAt != null || !m?.hold || m.status === 'proposed' || existsSync(ctx.worktreeOf(proj, it.slug))
        || existsSync(path.join(proj.autoRunsDir, it.slug + '.md'))
        || launches.get(it.project + '/' + it.slug)?.state === 'starting' || await ctx.pipelineLive(proj, it.slug)) { heldOnly = false; break; }
    }
    if (heldOnly) return null;
    const gate = await gateNow(projects);
    if (!gate.open) {
      // only the gap holds the gate: check again when the gap ends. The gap and the queue timer are both 30 s,
      // so without this a check that comes some ms early would let the next start wait a second interval.
      const now = Date.now(), rest = ctx.GAP_MS - (now - gate.lastStartAt);
      if (rest > 0 && rest <= ctx.GAP_MS && gateCheck({ ...gate, paused: pause.reason(), maxRuns: loadGate(), testHold: testHoldNow(), gapMs: 0, now }).open)
        setTimeout(queueTick, rest + 100).unref();
      return null;
    }
    await testGateDelay();
    const alive = new Map();
    for (const it of q) {
      if (it.startedAt != null && Date.now() - it.startedAt >= ctx.PENDING_MS && !alive.has(it.slug))
        alive.set(it.slug, await launcherAlive(it.slug));
    }
    const order = ctx.loadOrder();
    const cache = new Map();   // one fetch per repo and base in this check
    for (const item of q) {
      const key = item.project + '/' + item.slug;
      // a plan before it in the start order can start (also a go plan of the watcher): that plan goes first
      if (firstBlocker(order, ctx.startReadyNow(), key)) continue;
      const proj = projects.find((p) => p.name === item.project);
      const gone = lineGone(projects, item);
      if (gone) { queueDrop(item, gone, false); continue; }
      const row = (gate.rowsBy.get(proj.name) || []).find((r) => r.slug === item.slug && !r.archived) || null;
      const p = row && { ...row, running: runningCount([row], Date.now(), ctx.STALE_RUN_MS) === 1 };
      const ch = ctx.chats.get(key);
      const act = itemAction(item, p, ch ? { busy: ch.busy, bg: ch.bg.size, waits: ch.waits.size } : ctx.parkedWorking(key) && { busy: true, bg: 0, waits: 0 }, Date.now(), ctx.PENDING_MS, alive.get(item.slug) || false);
      if (act === 'drop') { queueDrop(item, dropReason(p), true); continue; }
      if (act === 'wait') continue;
      if (act === 'retry') {
        const cur = readItem(item.project, item.slug);
        if (cur && cur.id === item.id) { const { startedAt, ...rest } = cur; ctx.writeJsonFile(itemFile(item.project, item.slug), rest); }
        continue;
      }
      const seen = await holds.check(proj, item, cache);
      // 'start': from here to the launch no await, so no request and no other check can start the plan in between
      ctx.fence();
      const cur = readItem(item.project, item.slug);
      if (!cur || cur.id !== item.id || cur.startedAt != null) return null;   // removed, replaced or marked during the awaits
      if (loadLast() !== gate.lastStartAt) return null;                        // a start in any server during the awaits
      if (launches.get(key)?.state === 'starting') continue;                   // a resume of this plan runs now
      if (ctx.prUpdateHeld(proj, item.slug)) continue;                             // a PR update holds the plan: it waits its place
      if (ctx.loadMeta(proj)[item.slug]?.hold) continue;                           // the owner holds the plan: it keeps its place
      if (!existsSync(path.join(proj.plansDir, item.slug + '.md'))) return null;
      // a hold that came after ▶ Launch: the plan keeps its place, and the plans after it can start
      const why = holds.reasonNow(proj, cur, seen);
      holds.note(cur, why);
      if (why) { ctx.startReadyNow().delete(key); ctx.invalidateState(); continue; }
      // the gate again with the values of now: ⏸ Pause all or a usage hold can come during the git work
      if (!gateCheck({ ...gate, paused: pause.reason(), maxRuns: loadGate(), testHold: testHoldNow(), quota: quota.quotaHoldNow(), gapMs: ctx.GAP_MS, now: Date.now() }).open) return null;
      const c2 = ctx.chats.get(key);
      if (existsSync(ctx.worktreeOf(proj, item.slug)) || ctx.loadMeta(proj)[item.slug]?.status === 'proposed'
        || (c2 && (c2.busy || c2.bg.size || c2.waits.size)) || ctx.parkedWorking(key)) return null;      // the next check drops or waits for it
      ctx.writeJsonFile(itemFile(item.project, item.slug), { ...cur, startedAt: Date.now() });
      noteStart();
      try { launchPipeline(proj, [{ slug: item.slug, mode: cur.mode }]); }
      catch (e) {
        ctx.writeJsonFile(itemFile(item.project, item.slug), cur);
        console.log(`launch queue: ${key} did not launch: ${redact(e.message || e)}`);
        return null;
      }
      removeItem(item.project, item.slug, cur.id);
      holds.note(item, null);
      ctx.startReadyNow().delete(key);
      ctx.invalidateState();
      return key;
    }
    return null;
  };
  /**
   * Resumes at most one run that ⏸ Pause all stopped, when the pause is off and the gate is open. True when one started.
   * A run that is live again or has no worktree leaves the list; a held plan and a plan whose chat works wait.
   * Runs inside withStartLock(), before startFromLine(): the stopped runs go before new plans.
   */
  const resumePaused = async (projects) => {
    const { paused, runs } = pause.load();
    if (paused || !runs.length) return false;
    let gate = null;
    for (const { project, slug } of runs) {
      const key = project + '/' + slug, proj = projects.find((p) => p.name === project);
      if (!proj?.hasPipeline || !existsSync(ctx.worktreeOf(proj, slug))) { pause.forget(project, slug); continue; }
      const waits = () => {
        const ch = ctx.chats.get(key);
        return !!ctx.loadMeta(proj)[slug]?.hold || !!(ch && (ch.busy || ch.bg.size || ch.waits.size)) || !!ctx.parkedWorking(key);
      };
      if (waits()) continue;
      gate ??= await gateNow(projects);
      if (!gate.open) {
        const rest = ctx.GAP_MS - (Date.now() - gate.lastStartAt);
        if (rest > 0 && rest <= ctx.GAP_MS) setTimeout(queueTick, rest + 100).unref();
        return false;
      }
      const before = () => {
        ctx.fence();
        return pause.reason() || (loadLast() !== gate.lastStartAt ? 'another start came first' : waits() ? 'the plan waits' : null);
      };
      const r = await resumeRun(proj, slug, undefined, before);
      if (r.ok) {
        ctx.invalidateState();
        if (pause.load().runs.length) setTimeout(queueTick, ctx.GAP_MS + 100).unref();
        return true;
      }
      if (r.busy === 'live') pause.forget(project, slug);
    }
    return false;
  };
  // queueNext: the follow-up checks that are scheduled and not started yet (only their own callback lowers it)
  let queueing = false, queueAgain = false, queueNext = 0;
  /**
   * One check of the launch line. Only the server that holds watcher.lock starts plans (D2).
   * A call during a check runs one more check after it, so a ▶ Launch during a check is not lost until the next interval.
   */
  const queueTick = async () => {
    if (!ctx.queueOn()) return;
    if (queueing) { queueAgain = true; return; }
    queueing = true;
    try {
      if (!ctx.holdsLock() && !ctx.takeLock()) return;
      await withStartLock(async () => (await resumePaused(ctx.allProjects())) || startFromLine(ctx.allProjects()));
      const delay = ctx.TEST_TICK ? +process.env.DASH_TEST_QUEUE_DELAY_MS : 0;
      if (delay > 0) { console.log('launch queue: test delay'); await new Promise((r) => setTimeout(r, delay)); }
    } catch (e) {
      console.log(e === ctx.LOST_LOCK ? 'launch queue: lost the lock, check stopped' : `launch queue: ${redact(e.message || e)}`);
    } finally {
      queueing = false;
      if (queueAgain) { queueAgain = false; queueNext += 1; setTimeout(() => { queueNext -= 1; queueTick(); }, 0).unref(); }
    }
  };
  // the `launch` of a plan in line, for /api/state: its place across all projects and the reason it waits:
  // its own busy chat first (the check skips the plan then, also with an open gate), else the reason of the last check
  const queuedLaunch = (queue, key) => {
    const i = queue.findIndex((q) => q.project + '/' + q.slug === key);
    if (i < 0) return null;
    const ch = ctx.chats.get(key);
    const reason = (ch && (ch.busy || ch.bg.size || ch.waits.size)) || ctx.parkedWorking(key) ? 'waits for its chat'
      : lastGate && !lastGate.open ? lastGate.reason : null;
    return { state: 'queued', at: queue[i].at, position: i + 1, reason, held: holds.reasonOf(queue[i]) };
  };
  const busy = () => queueing || queueAgain || queueNext > 0;

  /**
   * Launches the plans `items` (`[{ slug, mode }]`) of the project `proj`: the body of ▶ Launch (`/api/launch`), also used
   * by the Telegram Launch button. It refuses a plan under the PR update lock or held by the owner (⏸ Hold). When the
   * launch queue is off, the plans start at once; when it is on, they go into the launch line. With `force` (▶ Start now),
   * they start at once past the launch gate. Gives `{ code, body }`, the HTTP answer of `/api/launch`.
   * Example: `await launchPlans(proj, [{ slug: '20261220-101010-0420-refunds', mode: 'pr' }])` with the queue on →
   * `{ code: 200, body: { ok: true } }` and one item in the launch line.
   */
  const launchPlans = async (proj, items, { force = false } = {}) => {
    if (!proj || !proj.hasPipeline) return { code: 400, body: { error: 'not a pipeline project' } };
    if (!Array.isArray(items) || !items.length || !items.every((i) => ctx.safeName(i.slug)))
      return { code: 400, body: { error: 'no valid plans' } };
    if (items.some((i) => ctx.prUpdateHeld(proj, i.slug))) return { code: 409, body: ctx.PR_UPDATE_BUSY };
    // the owner holds a plan of the batch (⏸ Hold): nothing starts it until ▶ Release
    const meta = ctx.loadMeta(proj), held = items.find((i) => meta[i.slug]?.hold);
    if (held) return { code: 409, body: { ok: false, output: 'The plan ' + held.slug + ' is held: click ▶ Release first.' } };
    // the queue is off: the plans start at once, but count as a start for the watcher's gap (D3)
    if (!ctx.queueOn()) { noteStart(); launchPipeline(proj, items); return { code: 200, body: { ok: true } }; }
    // ▶ Start now (`force: true`): the owner starts the plans at once, past the launch gate (quota, run slots, gap).
    // The plans leave the line first, so the line does not start them a second time; the start counts for the gap.
    if (force === true) {
      const busyKey = items.find((i) => launches.get(proj.name + '/' + i.slug)?.state === 'starting');
      if (busyKey) return { code: 409, body: { ok: false, output: 'The plan ' + busyKey.slug + ' starts now.' } };
      try {
        await withStartLock(() => {
          for (const it of items) {
            removeItem(proj.name, it.slug);
            const key = proj.name + '/' + it.slug;
            if (launches.get(key)?.state === 'failed') launches.delete(key);
          }
          noteStart();
          launchPipeline(proj, items);
          for (const it of items) ctx.startReadyNow().delete(proj.name + '/' + it.slug);
        });
      } catch (e) {
        console.log('launch: start now failed: ' + redact(e.message || e));
        return { code: 500, body: { error: 'start now failed' } };
      }
      console.log(`launch: started now past the gate: ${items.map((i) => proj.name + '/' + i.slug).join(', ')}`);
      ctx.invalidateState();
      return { code: 200, body: { ok: true } };
    }
    // the watcher is on: the plans go in line and start when the gate is open (docs/plans-dashboard.md, "Launch queue")
    try {
      // each item after the newest one in line and after the one before it: the batch keeps its order (D14)
      let last = readQueue().reduce((m, q) => Math.max(m, Date.parse(q.at)), 0);
      for (const it of items) {
        const key = proj.name + '/' + it.slug;
        if (launches.get(key)?.state === 'failed') launches.delete(key);   // a re-launch after "didn't start"
        last = Math.max(last + 1, Date.now());
        writeItem({ project: proj.name, slug: it.slug, mode: it.mode, holds: holds.atLaunch(proj, it.slug) }, new Date(last).toISOString());
      }
    } catch (e) {
      console.log('launch queue: ' + redact(e.message || e));
      return { code: 500, body: { error: 'launch queue error' } };
    }
    queueTick();
    return { code: 200, body: { ok: true } };
  };

  const routes = [
    { method: '*', path: '/api/lanes', handler: async ({ res, getProj }) => {
      const proj = getProj();
      if (!proj || !proj.hasLanes) return ctx.json(res, 400, { error: 'no lane analyzer for this project' });
      const r = await runLanes(proj);
      // a checker can print valid JSON that is not an object (null, a number)
      if (!r || typeof r !== 'object' || Array.isArray(r)) return ctx.json(res, 500, { error: 'analyzer returned invalid JSON' });
      return ctx.json(res, r.error ? 500 : 200, r);
    } },
    // one batch across every project; refused until each project has its own lane checker
    { method: '*', path: '/api/lanes-all', handler: async ({ res }) => {
      const all = ctx.allProjects(), missing = all.filter((p) => !p.hasLanes);
      if (missing.length)
        return ctx.json(res, 409, {
          error: missing.length + ' of ' + all.length + ' projects have no lane checker',
          missing: missing.map((p) => ({ name: p.name, root: ctx.tilde(p.root) })),
          prompt: lanesFixPrompt(missing, all.find((p) => p.hasLanes)),
        });
      const runs = await Promise.all(all.map(runLanes));
      return ctx.json(res, 200, { projects: all.map((p, i) => ({ name: p.name, ...runs[i] })) });
    } },
    // the launch queue: its cap and the plans in line (docs/plans-dashboard.md, "Launch queue"). ⚙ Settings reads this,
    // with no gate check. `?check=1` adds `gate`: a full gate check now (all projects, so it can take long on a busy
    // computer), or null while the queue is off; the tests and a manual check use it.
    { method: 'GET', path: '/api/launch-gate', handler: async ({ res, url }) => {
      try {
        const on = ctx.queueOn();
        const check = url?.searchParams.get('check') === '1';
        let gate = null;
        if (check && on) {
          const g = await gateNow(ctx.allProjects());
          gate = { open: g.open, reason: g.reason, running: g.running, quota: g.quota || null };
        }
        const items = readQueue().map(({ project, slug, mode, at }) => ({ project, slug, mode, at }));
        return ctx.json(res, 200, { on, maxRuns: loadGate(), quotaPct: quota.loadQuotaPct(), gapMs: ctx.GAP_MS, ...(check ? { gate } : {}), items });
      } catch (e) {
        console.log('launch queue: ' + redact(e.message || e));
        return ctx.json(res, 500, { error: 'launch queue error' });
      }
    } },
    { method: '*', path: '/api/log', handler: async ({ res, url, slug, getProj }) => {
      const proj = getProj();
      if (!proj || !ctx.safeName(slug)) return ctx.json(res, 400, { error: 'bad request' });
      return ctx.json(res, 200, ctx.logHistory(proj, slug,
        Object.fromEntries(['from', 'before', 'limit'].map((k) => [k, url.searchParams.get(k)]))));
    } },
    { method: '*', path: '/api/report', handler: async ({ res, slug, getProj }) => {
      const proj = getProj();
      if (!proj || !ctx.safeName(slug)) return ctx.json(res, 400, { error: 'bad request' });
      const f = path.join(proj.autoRunsDir, slug + '.md');
      return ctx.text(res, existsSync(f) ? readFileSync(f, 'utf8') : '(no report yet)');
    } },
    { method: 'POST', path: '/api/launch',handler: async ({ res, b, proj }) => {
      const r = await launchPlans(proj, b.items, { force: b.force === true });
      return ctx.json(res, r.code, r.body);
    } },
    { method: 'POST', path: '/api/launch-gate', handler: async ({ res, b }) => {
      const { maxRuns, quotaPct } = b;
      // both keys are checked before the write, so one bad key saves nothing
      const runsBad = maxRuns === undefined ? quotaPct === undefined : !(Number.isInteger(maxRuns) && maxRuns >= 1 && maxRuns <= 50);
      if (runsBad) return ctx.json(res, 400, { error: 'maxRuns must be 1 to 50' });
      if (quotaPct !== undefined && !(Number.isInteger(quotaPct) && quotaPct >= 50 && quotaPct <= 100))
        return ctx.json(res, 400, { error: 'quotaPct must be 50 to 100' });
      try { saveGate({ maxRuns, quotaPct }); } catch (e) {
        console.log('launch queue: ' + redact(e.message || e));
        return ctx.json(res, 500, { error: 'launch queue error' });
      }
      return ctx.json(res, 200, { ok: true, maxRuns: loadGate(), quotaPct: quota.loadQuotaPct() });
    } },
    { method: 'POST', path: '/api/unqueue', handler: async ({ res, b, proj }) => {
      if (!proj || !ctx.safeName(b.slug)) return ctx.json(res, 400, { error: 'bad request' });
      if (!ctx.queueOn()) return ctx.json(res, 409, { error: 'the launch queue is off' });
      let removed;
      try { removed = removeItem(proj.name, b.slug); } catch (e) {
        console.log('launch queue: ' + redact(e.message || e));
        return ctx.json(res, 500, { error: 'launch queue error' });
      }
      return ctx.json(res, 200, { ok: true, removed });
    } },
    { method: 'POST', path: '/api/launch-generic', handler: ctx.planPost(async ({ res, b, proj }) =>
      ctx.json(res, 200, launchGeneric(proj, b.slug, +b.launcher || 0))) },
    { method: 'POST', path: '/api/clear-run', handler: ctx.planPost(async ({ res, b, proj }) =>
      ctx.json(res, 200, clearGenericRun(proj, b.slug))) },
    { method: 'POST', path: '/api/resume', handler: ctx.planPost(async ({ res, b, proj }) => {
      if (!proj.hasPipeline) return ctx.json(res, 400, { error: 'not a pipeline project' });
      const r = await resumeRun(proj, b.slug, b.mode);
      if (r.busy === 'pr-update') return ctx.json(res, 409, ctx.PR_UPDATE_BUSY);
      if (r.busy) return ctx.json(res, 409, { ok: false, output: RESUME_BUSY[r.busy] || r.output });
      return ctx.json(res, 200, { ok: true });
    }) },
    { method: 'POST', path: '/api/cleanup', handler: ctx.planPost(async ({ res, b, proj }) => {
      if (!proj.hasPipeline) return ctx.json(res, 400, { error: 'not a pipeline project' });
      if (ctx.prUpdateHeld(proj, b.slug)) return ctx.json(res, 409, ctx.PR_UPDATE_BUSY);
      return ctx.json(res, 200, await cleanup(proj, b.slug, !!b.artifacts));
    }) },
  ];
  return {
    routes, launches, launchPipeline, launchPlans, resumeRun, RESUME_BUSY, noteStart, loadLast, gateNow, lastGate: () => lastGate, testGateDelay, withStartLock,
    itemFile, readQueue, queuedLaunch, lineHeld: holds.reasonOf, queueTick, busy, pause,
    quotaHoldNow: quota.quotaHoldNow, codexHoldNow: quota.codexHoldNow, quotaWatch: quota.quotaWatch, loadQuotaPct: quota.loadQuotaPct,
    QUOTA_EVENT_AGE_MS,
  };
}
