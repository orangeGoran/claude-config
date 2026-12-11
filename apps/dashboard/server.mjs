#!/usr/bin/env node
import { worktreesRoutes, WORKTREES_NEEDS } from './routes/worktrees.mjs';
// Multi-project plans & pipeline dashboard (global, zero deps).
//
//   node ~/Workspace/claude-config/apps/dashboard/server.mjs   →  http://127.0.0.1:4899
//
// Projects are registered in ~/.claude/pipeline-projects.json:
//   { "projects": [ { "name": "...", "client": "...", "root": "<repo>",
//                     "plansDir": "<any folder with *.md plans>",
//                     "launchers": [ { "label": "...", "cmd": "... {plan} ..." } ] } ] }
// See scripts/pipeline-projects.example.json, `--help` for the options,
// and docs/plans-dashboard.md for the full field reference.
//
// Two flavors per project, auto-detected:
//  - auto-pipeline: <root>/.claude/scripts/auto-pipeline.sh exists → full solver-style
//    features (modes, resume, worktrees, reports, cleanup, lanes). The script can list
//    its own modes (`--describe`) and say in its report when a run needs you.
//  - generic: plans launch via per-project launcher commands ({plan}/{root}/{slug}
//    placeholders). First launch opens a setup dialog that discovers the repo's
//    .claude/skills and .claude/scripts. Runs are tracked by the dashboard itself
//    (pid + captured log under ~/.claude/pipeline-dashboard/).
//
// State: statuses and tags live centrally in ~/.claude/pipeline-dashboard/state/<project>/
// for every project, never in the repo. Logs are always central for generic runs. Localhost only.
import http from 'node:http';
import { pageCss } from './page/styles.mjs';
import {
  readFileSync, readdirSync, existsSync, mkdirSync, unlinkSync,
  writeFileSync, renameSync, statSync, realpathSync, linkSync, rmSync,
} from 'node:fs';
import { execFile, execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { OTHER, inlineHtml, findIssues, readMeta } from '../../scripts/artifact-copies.mjs';
import { olderVersions } from '../../scripts/page-versions.mjs';
import { parseWaitsFor, prMap, prEvents, outcomeEvents, runTicketEvents, runningCount, canAutoLaunch, redact, sameConditions, statMemo } from './watch.mjs';
import { chatRules, localRepos, permissionArgs, CHAT_RULES_RE } from './run-rules.mjs';
import { cleanOrder, byOrder, firstBlocker, pruneOrder } from './start-order.mjs';
import { safeGroup, repoOf, triageEvents, ticketKey } from './groups.mjs';
import { ticketsToRead, planQuestions, answerEvents, pickStale, tickPicks } from './questions.mjs';
import { slotOrder, plansSprintTicket } from './sprints.mjs';
import { hasMasterMarker } from './plan-tree.mjs';
import { findRoute, routeProblems, contextProblems } from './router.mjs';
import { scoutRoutes, SCOUT_NEEDS } from './routes/scout.mjs';
import { fleetRoutes, FLEET_NEEDS } from './routes/fleet.mjs';
import { ledgerRoutes, LEDGER_NEEDS } from './routes/ledger.mjs';
import { sprintsRoutes, SPRINTS_NEEDS } from './routes/sprints.mjs';
import { githubRoutes, GITHUB_NEEDS } from './routes/github.mjs';
import { launchRoutes, LAUNCH_NEEDS } from './routes/launch.mjs';
import { fastLaneRoutes, FAST_LANE_NEEDS } from './routes/fast-lane.mjs';
import { conductorRoutes, CONDUCTOR_NEEDS } from './routes/conductor.mjs';
import { dashPushRoutes, DASH_PUSH_NEEDS } from './routes/dash-push.mjs';
import { usageRoutes, USAGE_NEEDS } from './routes/usage.mjs';
import { historyRoutes, HISTORY_NEEDS } from './routes/history.mjs';
import { chatRoutes, CHAT_NEEDS } from './routes/chat.mjs';
import { chatSessionRoutes, CHAT_SESSION_NEEDS } from './routes/chat-session.mjs';
import { chatActionsRoutes, CHAT_ACTIONS_NEEDS } from './routes/chat-actions.mjs';
import { projectChatRoutes, PROJECT_CHAT_NEEDS } from './routes/project-chat.mjs';
import { onboardingRoutes, ONBOARDING_NEEDS } from './routes/onboarding.mjs';
import { registryRoutes, REGISTRY_NEEDS } from './routes/registry.mjs';
import { shipyardRoutes, SHIPYARD_NEEDS } from './routes/shipyard.mjs';
import { projectPlansRoutes, PROJECT_PLANS_NEEDS } from './routes/project-plans.mjs';
import { planActionsRoutes, PLAN_ACTIONS_NEEDS } from './routes/plan-actions.mjs';
import { ghListsRoutes, GH_LISTS_NEEDS } from './routes/gh-lists.mjs';
import { projectRunsRoutes, PROJECT_RUNS_NEEDS } from './routes/project-runs.mjs';
import { projectStateRoutes, PROJECT_STATE_NEEDS } from './routes/project-state.mjs';
import { watcherRoutes, WATCHER_NEEDS } from './routes/watcher.mjs';
import { watcherConditionsRoutes, WATCHER_CONDITIONS_NEEDS } from './routes/watcher-conditions.mjs';
import { watcherPrUpdateRoutes, WATCHER_PR_UPDATE_NEEDS } from './routes/watcher-pr-update.mjs';
import { watcherNotifyRoutes, WATCHER_NOTIFY_NEEDS, LOST_LOCK, ASK_BUTTONS } from './routes/watcher-notify.mjs';
import {
  CONDUCTOR_SLUG, LEAD_SLUG, LEAD_SLUGS, EVENTS_HEAD, GO_CONDITION, ROUNDS_MIN, ROUNDS_MAX, FRESH_AT_MIN, FRESH_AT_MAX,
  conductorSettings,
  ownerDecisions, ownerQuestions, createdTickets, changedParents,
} from './conductor.mjs';
import { syncLedger, LEDGER, chatTurnLine, appendChatTurn } from './insights.mjs';
import { QA_ICON, QA_ICON_URI } from '../../skills/browser-usability-test/scripts/qa-icon.mjs';

const VERSION = '1.0.0';
const HOME = os.homedir();
const REG_FILE = path.join(HOME, '.claude', 'pipeline-projects.json');
const CENTRAL = path.join(HOME, '.claude', 'pipeline-dashboard');
// report pages written by the browser-usability-test skill, one folder per project
const QA_REPORTS = process.env.QA_HOME || path.join(HOME, '.claude', 'browser-usability-test', 'projects');
const QA_PORT = +(process.env.QA_REPORTS_PORT || 4898);
// Claude Code's per-session temp folders; HTML in their scratchpads shows as unpublished drafts
const CLAUDE_TMP = process.env.CLAUDE_TMP ?? `/private/tmp/claude-${process.getuid?.() ?? ''}`;
const PORT = +(process.env.DASH_PORT || 4899);
const NO_SUMMARY = !!process.env.DASH_NO_SUMMARY;
const SUMMARY_MODEL = process.env.DASH_SUMMARY_MODEL || 'haiku';
// the claude-config checkout this script lives in — onboarding points prompts at its
// docs and launcher template, and scans its parent folder for sibling repos
const DASH_REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
// the repo whose templates the "Collect template updates" run changes (a test points it at a throwaway repo)
const COLLECT_REPO = process.env.DASH_COLLECT_REPO || DASH_REPO;

if (process.argv.includes('--version') || process.argv.includes('-v')) {
  console.log(VERSION);
  process.exit(0);
}
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`plans-dashboard ${VERSION} — local web dashboard for plan files across projects

  node server.mjs                     start the server (default http://127.0.0.1:4899)

Options
  -h, --help          show this help
  -v, --version       print the version

Environment
  DASH_PORT=<n>       port to listen on (default 4899). Ports below 1024 bind on
                      0.0.0.0 because macOS forbids binding them on 127.0.0.1;
                      non-loopback connections are still refused per request.
  DASH_NO_OPEN=1      do not open a browser window at startup
  DASH_NO_SUMMARY=1   do not call the claude CLI to summarize plans. Summaries
                      send plan text to the Anthropic API — set this for repos
                      whose contents must not leave the machine.
  DASH_SUMMARY_MODEL=<m>
                      model the claude CLI uses for summaries (default haiku),
                      e.g. sonnet or claude-opus-5-5
  DASH_WATCH_MS=<n>   how often the event watcher runs, in ms (default 60000;
                      0 turns it off — set it for a test dashboard with the real HOME)
  DASH_QUEUE_MS=<n>   how often the launch queue starts the next plan in line, in ms
                      (default 30000; 0 turns the queue off: plans start at once).
                      The queue is off when the watcher is off
  DASH_LAUNCH_GAP_MS=<n>
                      the least time between two starts, in ms (default 30000)
  DASH_GATE_FRESH_MS=<n>
                      how long the last gate check is the reason of a plan that
                      waits for a run slot, in ms (default two times the longer of
                      DASH_WATCH_MS and DASH_QUEUE_MS); older: the page shows no
                      full gate text (a plan in line shows the short reason)
  DASH_LOAD_FILE=<f>  test hook: a JSON file { load, cores, memFree } that the
                      launch gate reads instead of the real CPU load and memory
  DASH_TEST_TICK=1    test hook: the watcher tick and the queue check run no timer
                      (▶ Launch, ▶ Release, a check during a check and the gap retry
                      still check the line); POST /api/test/tick runs one watcher tick and one
                      queue check
  DASH_TEST_QUEUE_DELAY_MS=<n>
                      test hook (only with DASH_TEST_TICK=1): each queue check, after
                      it started the plans of the line, logs launch queue: test delay
                      and waits n ms (only when n > 0)
  DASH_TEST_GATE_DELAY_MS=<n>
                      test hook (only with DASH_TEST_TICK=1): after a gate check that
                      found the gate open, the watcher's auto-start and the queue check
                      log launch gate: test delay and wait n ms before the start
                      (only when n > 0)
  DASH_CHAT_CHECK_MS=<n>
                      how often an open chat checks its transcript for changes made
                      outside this dashboard, in ms (default 2000; 0 turns it off)
  DASH_STATE_CACHE_MS=<n>
                      how long, from the start of a build, all clients share that
                      /api/state build and its answer, in ms (default 1000; 0 turns
                      the sharing off). Each request that is not a GET clears it
  DASH_NO_NOTIFY=1    the server sends no macOS notifications (watcher events
                      and permission asks)
  DASH_NOTIFIER=<f>   the notifier program the watcher and the permission asks
                      call (default Shipyard, then terminal-notifier, else
                      osascript)
  DASH_BUILD_APP=<f>  the program that POST /api/app/build runs instead of
                      node apps/plans-mac/build.mjs (for tests)
  QA_REPORTS_PORT=<n> port for the browser-usability-test report pages
                      (default 4898, http://localhost:<n>/<project>/<file>.html)
  QA_HOME=<dir>       where those reports live (default
                      ~/.claude/browser-usability-test/projects)
  DASH_COLLECT_REPO=<dir>
                      the repo whose bootstrap templates the "Collect template
                      updates" run changes (default: this claude-config checkout)
  DASH_WAVE_TEMPLATES=<dir>
                      the templates folder whose hash and git state start a fleet
                      wave (default: skills/bootstrap-project/templates; for tests)
  DASH_UPGRADE_RUN=<f>
                      the script that a bootstrap upgrade starts (default:
                      skills/bootstrap-project/scripts/upgrade-run.mjs; for tests)

Files
  ${REG_FILE}
      the project registry — see scripts/pipeline-projects.example.json
  ${CENTRAL}
      logs, run records and per-project state for projects with no plan-meta.json
  ${LEDGER}
      the insights run log: one line per finished pipeline run (docs/plans-dashboard.md)`);
  process.exit(0);
}
// macOS lets unprivileged processes bind low ports (e.g. 80) only on 0.0.0.0,
// never on 127.0.0.1 — so for low ports we bind wide but enforce loopback-only
// per connection below, keeping the app unreachable from the LAN.
const BIND = PORT < 1024 ? '0.0.0.0' : '127.0.0.1';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// The loopback check keeps other machines out, but the browser on this machine is
// loopback too: any website open in it could POST here and run a launcher. So every
// request must also name a local host (blocks DNS rebinding — a public name pointed
// at 127.0.0.1) and must not come from another site (Origin / Sec-Fetch-Site).
// Local hosts: loopback IPs, localhost, *.localhost, and any name /etc/hosts maps to
// loopback (e.g. shipyard.test) — a web page cannot add one. /etc/hosts is re-read on a
// miss, at most every 5 s, so a domain added while the server runs still works.
let hostsNames = new Set(), hostsReadAt = 0;
const readHostsFile = () => {
  hostsReadAt = Date.now();
  const names = new Set();
  try {
    for (const line of readFileSync('/etc/hosts', 'utf8').split('\n')) {
      const [ip, ...rest] = line.replace(/#.*/, '').trim().split(/\s+/);
      if (LOOPBACK.has(ip) || ip === '127.0.1.1') rest.forEach((n) => names.add(n.toLowerCase()));
    }
  } catch {}
  hostsNames = names;
};
const isLocalHost = (hostname) => {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '[::1]') return true;
  if (hostsNames.has(h)) return true;
  if (Date.now() - hostsReadAt > 5000) { readHostsFile(); return hostsNames.has(h); }
  return false;
};
const hostOf = (s) => { try { return new URL(s).host; } catch { return null; } };
// returns a reason string when the request must be refused, null when it is fine
const crossSiteReason = (req) => {
  let url;
  try { url = new URL('http://' + (req.headers.host || '')); } catch { return 'unknown host'; }
  if (!url.hostname || !isLocalHost(url.hostname)) return 'unknown host';
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return 'cross-site request';
  const origin = req.headers.origin;
  // behind Caddy the Origin is https://shipyard.test and Host is shipyard.test — compare host[:port]
  if (origin !== undefined && hostOf(origin) !== url.host) return 'cross-site request';
  return null;
};
readHostsFile();

const expand = (p) => (p && p.startsWith('~') ? path.join(HOME, p.slice(1)) : p);
// under launchd the PATH is minimal (/usr/bin:/bin:…) — no nvm node, no claude,
// no code. Augment it for every child process this server spawns.
const ENV = {
  ...process.env,
  PATH: [
    process.env.PATH || '',
    path.dirname(process.execPath),        // the node running this server (nvm)
    path.join(HOME, '.local', 'bin'),      // claude CLI
    ...[process.env.PNPM_HOME || path.join(HOME, 'Library', 'pnpm')]
      .flatMap((d) => [path.join(d, 'bin'), d]), // pnpm standalone install (repo launchers)
    '/usr/local/bin', '/opt/homebrew/bin', // code, brew tools
  ].filter(Boolean).join(':'),
};
const loadJson = (f, fallback = {}) => {
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; }
};

const loadRegistry = (...args) => registry.loadRegistry(...args);
const saveRegistry = (...args) => registry.saveRegistry(...args);
const issuesUrlFor = (...args) => registry.issuesUrlFor(...args);
const resolveProject = (...args) => registry.resolveProject(...args);
const pipelineModes = (...args) => registry.pipelineModes(...args);
const allProjects = (...args) => registry.allProjects(...args);
const projByName = (...args) => registry.projByName(...args);
const cleanEntry = (...args) => registry.cleanEntry(...args);
const mutedNow = (...args) => registry.mutedNow(...args);

// ---------- per-project data ----------

const planFiles = (...args) => projectPlans.planFiles(...args);
const doneFiles = (...args) => projectPlans.doneFiles(...args);
const loadMeta = (...args) => projectPlans.loadMeta(...args);
const saveMeta = (...args) => projectPlans.saveMeta(...args);
const loadSummaries = (...args) => projectPlans.loadSummaries(...args);
const loadSummaryStyles = (...args) => projectPlans.loadSummaryStyles(...args);
const saveSummaries = (...args) => projectPlans.saveSummaries(...args);
const planTitle = (...args) => projectPlans.planTitle(...args);
const planBranch = (...args) => projectPlans.planBranch(...args);
const planBase = (...args) => projectPlans.planBase(...args);
const ownBranch = (...args) => projectPlans.ownBranch(...args);
const validationRounds = (...args) => projectPlans.validationRounds(...args);
const outcomeOf = (...args) => projectPlans.outcomeOf(...args);
const parseReport = (...args) => projectPlans.parseReport(...args);
const pipelineRunInfo = (...args) => projectPlans.pipelineRunInfo(...args);
const worktreeOf = (...args) => projectRuns.worktreeOf(...args);
const pipelineLive = (...args) => projectRuns.pipelineLive(...args);
const loadRuns = (...args) => projectRuns.loadRuns(...args);
const saveRuns = (...args) => projectRuns.saveRuns(...args);
const pidAlive = (...args) => projectRuns.pidAlive(...args);
const runExitFile = (...args) => projectRuns.runExitFile(...args);
const runReportFile = (...args) => projectRuns.runReportFile(...args);
const genericRunInfo = (...args) => projectRuns.genericRunInfo(...args);
const transcriptDirFor = (...args) => projectRuns.transcriptDirFor(...args);
const sessionIdsInLog = (...args) => projectRuns.sessionIdsInLog(...args);
const sessionsIn = (...args) => projectRuns.sessionsIn(...args);
const listPlans = (...args) => projectRuns.listPlans(...args);

const fullState = (...args) => projectState.fullState(...args);
const invalidateState = (...args) => projectState.invalidateState(...args);
const buildStateBody = (...args) => projectState.buildStateBody(...args);
const groupState = (...args) => projectState.groupState(...args);
const insightsBody = (...args) => projectState.insightsBody(...args);
const enqueueMissingSummaries = (...args) => projectState.enqueueMissingSummaries(...args);

const jumpCards = (...args) => planActions.jumpCards(...args);
const jumpPlanTrusted = (...args) => planActions.jumpPlanTrusted(...args);
const jumpConfirm = (...args) => planActions.jumpConfirm(...args);
const archivePlan = (...args) => planActions.archivePlan(...args);
const unarchivePlan = (...args) => planActions.unarchivePlan(...args);

const gh = (...args) => ghLists.gh(...args);
const ghProblem = (...args) => ghLists.ghProblem(...args);
const listOpenPrs = (...args) => ghLists.listOpenPrs(...args);
const refreshPrList = (...args) => ghLists.refreshPrList(...args);
const prsFor = (...args) => ghLists.prsFor(...args);
const prOpenNow = (...args) => ghLists.prOpenNow(...args);
const refreshTriage = (...args) => ghLists.refreshTriage(...args);
const triageFor = (...args) => ghLists.triageFor(...args);
const triageReader = (...args) => ghLists.triageReader(...args);
const refreshQuestions = (...args) => ghLists.refreshQuestions(...args);
const questionsFor = (...args) => ghLists.questionsFor(...args);
const questionsState = (...args) => ghLists.questionsState(...args);

const worktreesFor = (...args) => worktrees.worktreesFor(...args);
const extWorktree = (...args) => worktrees.extWorktree(...args);
const gitIn = (...args) => worktrees.gitIn(...args);
const pullRoot = (...args) => worktrees.pullRoot(...args);

// ---------- event watcher ----------
// Every WATCH_MS, with no page open, the server reads the PRs and the runs of each project,
// writes what changed as events (<stateDir>/events.jsonl), starts a plan when the
// `- **Waits for**:` lines of its header became true, pulls the main checkout after a merge
// on GitHub, and sends a macOS notification when something needs the owner. One server per
// HOME runs it (watcher.lock). Guide: docs/plans-dashboard.md, "Waits for and the event watcher".
const WATCH_MS = process.env.DASH_WATCH_MS == null ? 60000 : +process.env.DASH_WATCH_MS;   // 0: off
// test hook: no watcher or queue timer; POST /api/test/tick runs one tick
const TEST_TICK = process.env.DASH_TEST_TICK === '1';
// how long all clients share one /api/state build, from its start (0: no sharing); empty or not a number: 1000
const STATE_CACHE_MS = (() => {
  const raw = String(process.env.DASH_STATE_CACHE_MS ?? '').trim();
  const v = raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : 1000;
})();
// the start order (docs/plans-dashboard.md, "Start order"): the owner's order of the waiting plans, all projects
const ORDER_FILE = path.join(CENTRAL, 'start-order.json');
/** Reads the owner's start order: `<project>/<slug>` keys, first to start first; [] when none. */
const loadOrder = () => cleanOrder((loadJson(ORDER_FILE, null) || {}).order);
// the keys of the start order that could start at the last watcher tick (a go plan with no hold, a plan in line
// whose chat is free): a plan waits while one of them is before it in the order
let startReady = new Set();
// an env value that is not a finite number >= 0 gives the default
const envMs = (name, def) => {
  const raw = String(process.env[name] ?? '').trim();
  const v = raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : def;
};
const QUEUE_MS = envMs('DASH_QUEUE_MS', 30000);      // how often the lock holder starts a plan from the line
const GAP_MS = envMs('DASH_LAUNCH_GAP_MS', 30000);   // the least time between two starts
// how long the last gate check is the reason of a waiting plan (`slotWhy`); `|| 0` keeps a bad DASH_WATCH_MS from giving NaN
const GATE_FRESH_MS = envMs('DASH_GATE_FRESH_MS', 2 * Math.max(WATCH_MS || 0, QUEUE_MS));
/** True when the launch queue runs: only together with the watcher (D2). */
const queueOn = () => WATCH_MS > 0 && QUEUE_MS > 0;
const STALE_RUN_MS = 30 * 60 * 1000;       // a "running" report older than this and no process: a dead run
// the PO questions on the tickets (docs/plans-dashboard.md, "Groups and the checklist")
const QUESTION_KEEP_MS = 14 * 24 * 60 * 60 * 1000;     // an archived plan's tickets are read while its PR is open or merged this recently
const QUESTION_TICKETS_MAX = 20;                       // at most this many tickets per project, newest plan slug first
const WATCH_LOCK = path.join(CENTRAL, 'watcher.lock');
const PENDING_MS = 10 * 60 * 1000;        // an auto-start that shows no run after this has failed
// the PR update after a merge (docs/plans-dashboard.md, "Waits for and the event watcher")
const PR_UPDATE_DIR = (proj) => path.join(proj.stateDir, 'pr-update');
const PR_UPDATE_BUSY = { ok: false, output: 'A PR update is running in this plan. Try again in a minute.' };
const waitStatus = new Map();     // plan key -> [{ text, met, error }] of the last tick
const launchedNow = new Map();    // plan key -> its `launched` record in watch.json
const buttonMerged = new Map();   // "<root>#<number>" -> when the merge button merged it

const watchFile = (...args) => watcherNotify.watchFile(...args);
const eventsFile = (...args) => watcherNotify.eventsFile(...args);
const loadWatch = (...args) => watcherNotify.loadWatch(...args);
const psCommand = (...args) => watcherNotify.psCommand(...args);
const holdsLock = (...args) => watcherNotify.holdsLock(...args);
const fence = (...args) => watcherNotify.fence(...args);
const lockState = (...args) => watcherNotify.lockState(...args);
const takeLock = (...args) => watcherNotify.takeLock(...args);
const saveWatch = (...args) => watcherNotify.saveWatch(...args);
const addEvents = (...args) => watcherNotify.addEvents(...args);
const dashUrl = (...args) => watcherNotify.dashUrl(...args);
const notifyParts = (...args) => watcherNotify.notifyParts(...args);
const canNotify = (...args) => watcherNotify.canNotify(...args);
const selQuery = (...args) => watcherNotify.selQuery(...args);
const noteAsk = (...args) => watcherNotify.noteAsk(...args);

const once = (...args) => watcherConditions.once(...args);
const checkCondition = (...args) => watcherConditions.checkCondition(...args);
const checkWatchedSubs = (...args) => watcherConditions.checkWatchedSubs(...args);
const checkUpgradeStale = (...args) => watcherConditions.checkUpgradeStale(...args);
const autoMode = (...args) => watcherConditions.autoMode(...args);
const gitCommonDir = (...args) => watcherConditions.gitCommonDir(...args);
const ownRepo = (...args) => watcherConditions.ownRepo(...args);
const readUpdatedPrs = (...args) => watcherConditions.readUpdatedPrs(...args);
const isRunning = (...args) => watcherConditions.isRunning(...args);

const prUpdateHeld = (...args) => watcherPrUpdate.prUpdateHeld(...args);
const updateQueuedPrs = (...args) => watcherPrUpdate.updateQueuedPrs(...args);

const refreshOrder = (...args) => watcher.refreshOrder(...args);
const watchTick = (...args) => watcher.watchTick(...args);
const startWatcher = (...args) => watcher.startWatcher(...args);
const ownsWatcher = (...args) => watcher.ownsWatcher(...args);

// ---------- launch queue: what stays in the server ----------
// The launch line lives in routes/launch.mjs (the module object `launch`). The server keeps the JSON file writer (the
// launch line and the start order use it), the test tick (it runs the whole watcher tick) and planWaits() (it reads
// the watcher state). Guide: docs/plans-dashboard.md, "Launch queue".

/** Writes `o` as JSON to `f` through a temporary file, so a reader never sees a half-written file. */
const writeJsonFile = (f, o) => {
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(o, null, 2) + '\n');
  renameSync(tmp, f);
};
let testTicks = 0, testTickChain = Promise.resolve();
const tickBusy = async (watch) => {
  while ((watch && watcher.watching) || launch.busy()) await new Promise((r) => setTimeout(r, 20));
};
/** One test tick (DASH_TEST_TICK): the whole watcher tick and queue check, after the ones that run or wait. */
const runTestTick = async () => {
  await tickBusy(true);
  await watchTick();
  if (queueOn()) await launch.queueTick();
  await tickBusy(false);
  testTicks += 1;
  return { tick: testTicks, ran: holdsLock() };
};
/**
 * Gives what /api/state shows for the `Waits for:` lines of a plan: the result of the last tick in memory,
 * else the saved result of watch.json (`saved` = its `waits`) when its texts are the same, else "not met yet".
 * Returns null when the plan has no such line, or when the watcher started it.
 */
const planWaits = (key, slug, content, saved) => {
  const conds = parseWaitsFor(content);
  if (!conds || launchedNow.has(key)) return null;
  const last = waitStatus.get(key);
  if (last && sameConditions(last, conds)) return last;
  if (Array.isArray(saved?.[slug]) && sameConditions(saved[slug], conds)) return saved[slug];
  return conds.map((c) => ({ text: c.text, met: false, error: null }));
};

// ---------- git helpers: a git call with no prompt and no optional locks, the SHA form, the Push and Discard lock and the run base (the worktree list, the PR update, the chats and dash push read them; the local changes view is in routes/github.mjs) ----------
// GIT_OPTIONAL_LOCKS=0: a status or diff every few seconds must never hold index.lock while an agent commits.
const gitRaw = (wt, args, timeout = 60000) =>
  new Promise((resolve) => execFile('git', ['-C', wt, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }, timeout, maxBuffer: 64 * 1024 * 1024 },
    (err, stdout, stderr) => resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout || ''),
      err: String(stderr || (err && err.message) || '').trim() })));
// a full commit sha (the PR update checks the base it read)
const SHA = /^[0-9a-f]{40}$/;
// a plan whose Push or Discard runs now: the chat does not start a turn meanwhile
const localLocks = new Set();
/** Gives the base branch of a project's runs: the BASE_BRANCH line of its auto-pipeline.sh, else main. */
const pipelineBase = (proj) => {
  try {
    const m = readFileSync(path.join(proj.root, '.claude/scripts/auto-pipeline.sh'), 'utf8').match(/^BASE_BRANCH="([\w./-]+)"/m);
    if (m) return m[1];
  } catch {}
  return 'main';
};

// a message from the page; it starts the session when none is open. `opts` comes only from the server
// (the conductor delivery): `fromConductor`, and `carry` with `gen` for the batch this message carries (D5, D7).
// ---------- http ----------

// a run's log is stream-json mixed with plain launcher output; both become the chat's items.
// A subagent's steps are marked, and its prompt is left out: the Agent call already shows it.
const logLine = (t, line) => {
  if (!line.trim()) return;
  const raw = () => {
    const last = t.items.at(-1);
    if (last?.k === 'raw' && last.lines < 200) { last.text += '\n' + line; last.lines++; }
    else t.items.push({ k: 'raw', text: line, lines: 1 });
  };
  if (!line.startsWith('{')) return raw();
  let j;
  try { j = JSON.parse(line); } catch { return raw(); }
  if (j.type === 'system' && j.subtype === 'init') {
    t.cwd = j.cwd;
    t.items.push({ k: 'note', text: '⚙️ Session started, model ' + (j.model || '?') });
  } else if (j.type === 'assistant') {
    const n = t.items.length;
    history.assistantItems(t, j, t.cwd);
    if (j.parent_tool_use_id) t.items.slice(n).forEach((it, k) => {
      t.items[n + k] = it.k === 'agent' ? { k: 'note', text: 'Subagent message', body: history.clip(it.text, 6000), sub: true, at: it.at } : Object.assign(it, { sub: true });
    });
  } else if (j.type === 'user') {
    const c = j.message?.content;
    if (j.parent_tool_use_id) history.userItems(t, { message: { content: Array.isArray(c) ? c.filter((b) => b.type === 'tool_result') : [] }, timestamp: j.timestamp }, t.cwd);
    else history.userItems(t, { ...j, isMeta: j.isMeta || j.isSynthetic }, t.cwd);
  } else if (j.type === 'result') {
    t.items.push({ k: 'note', text: '🏁 ' + (j.subtype || 'done'), body: j.result ? history.clip(j.result, 4000) : '', err: !!j.is_error });
  }
};
const logHistory = (proj, slug, q) => {
  const file = path.join(proj.hasPipeline ? proj.autoRunsDir : proj.logsDir, slug + '.log');
  const t = history.readTranscript(file, null, logLine);
  const all = [...t.items];
  // plain output without its line end yet (a launcher's last words) still shows
  if (t.rest?.trim() && !t.rest.startsWith('{')) {
    const last = all.at(-1);
    if (last?.k === 'raw') all[all.length - 1] = { ...last, text: last.text + '\n' + t.rest };
    else all.push({ k: 'raw', text: t.rest });
  }
  return history.itemsPage(all, q);
};

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};
const text = (res, t) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(t);
};
const body = (req) =>
  new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
  });
const safeName = (s) => /^[A-Za-z0-9._-]+$/.test(s || '');

// ---------- route table ----------
// Each endpoint is one row `{ method, path, handler }` of ROUTES; findRoute() in router.mjs finds the row of a request
// (exact path; method 'GET', 'POST' or '*' for any method). A handler gets one argument
// c = { req, res, url, slug, pname, getProj, b, proj }: `b` (the JSON body) and `proj` (the project that the body names)
// are null for a row that is not 'POST'. A handler takes from c only the names that its body reads.

/**
 * Gives a POST handler that needs a project and a plan slug in the body: it answers 400 `bad request` when the body
 * names no known project or no safe `slug`, else it gives the result of `fn(c)`.
 */
const planPost = (fn) => async (c) => {
  if (!c.proj || !safeName(c.b.slug)) return json(c.res, 400, { error: 'bad request' });
  return fn(c);
};

/**
 * Gives the handler of a POST chat path. A conductor chat (`group`) or a lead chat (`lead`, ledger.chatKind()) runs only in the
 * dashboard that owns the conductors (D7, D14): a bad chat answers 400, another dashboard answers `{ ok: false }`. A plan
 * chat needs a project and a plan slug, as planPost(). Then it answers 200 with `await fn(proj, slug, b)`.
 */
/**
 * The shared server context: the server functions, state and paths that a route module of `routes/` reads.
 * Built once; each module lists its keys in `<AREA>_NEEDS`, and the server does not start when a key is missing.
 */
const CTX = Object.freeze({ dashPushNow: () => dashPush, projectPlansNow: () => projectPlans, summarizingNow: () => projectState.summarizing, get summaryQueue() { return projectState.summaryQueue; }, onboardingNow: () => onboarding, projectChatNow: () => projectChat, worktreesFor, STATE_CACHE_MS, SUMMARY_MODEL, NO_SUMMARY, loadSummaryStyles, GATE_FRESH_MS, planWaits, planFiles, doneFiles, ownBranch, planTitle, validationRounds, parseReport, outcomeOf, lockState, QUEUE_MS, QUESTION_KEEP_MS, QUESTION_TICKETS_MAX, ORDER_FILE, waitStatus, launchedNow, readUpdatedPrs, prEvents, prMap, repoOf, triageReader, get triageLists() { return ghLists.triageLists; }, triageEvents, ticketsToRead, get questionLists() { return ghLists.questionLists; }, pickStale, refreshQuestions, planQuestions, questionsFor, answerEvents, runTicketEvents, outcomeEvents, existsSync, path, readFileSync, parseWaitsFor, once, GO_CONDITION, sameConditions, checkCondition, checkWatchedSubs, checkUpgradeStale, hasMasterMarker, ownerQuestions, ticketKey, byOrder, slotOrder, canAutoLaunch, firstBlocker, autoMode, updateQueuedPrs, pruneOrder, tickPicks, refreshTriage, syncLedger, fullState, watchFile, unlinkSync, get startReady() { return startReady; }, set startReady(value) { startReady = value; }, fleetNow: () => fleet, PR_UPDATE_DIR, SHA, ensureOwnCommand: () => watcherNotify.ensureOwnCommand(), launchNow: () => launch, isRunning, listOpenPrs, saveWatch, notifyParts, selQuery, get PR_JQ() { return ghLists.PR_JQ; }, planBranch, planBase, WATCH_LOCK, pidAlive, get planSessions() { return chat.planSessions; }, get followVscodeCopy() { return chat.followVscodeCopy; }, get defaultSession() { return chat.defaultSession; }, chatLandSeq: () => chatSession.chatLandSeq(), chatLanded: (...args) => chatSession.chatLanded(...args), get CHAT_IMG_TYPES() { return chatActions.CHAT_IMG_TYPES; }, REG_FILE, COLLECT_REPO, expand, loadRegistry, saveRegistry, resolveProject, cleanEntry, json, planPost, safeName, projByName, allProjects, loadJson, tilde: (...args) => onboarding.tilde(...args), HOME, CENTRAL, DASH_REPO, ENV, get WAVE_TEMPLATES() { return onboarding.WAVE_TEMPLATES; }, loadMeta, saveMeta, get loadChat() { return chat.loadChat; }, get saveChat() { return chat.saveChat; }, chatMessage: (...args) => chatActions.chatMessage(...args), archivePlan, ownRepo, ownsWatcher, holdsLock, fence, bootstrapStatus: (...args) => onboarding.bootstrapStatus(...args), bootstrapStatusFresh: (...args) => onboarding.bootstrapStatusFresh(...args), bootstrapRunOf: (...args) => onboarding.bootstrapRunOf(...args), bootstrapUpgrade: (...args) => onboarding.bootstrapUpgrade(...args), get bootstrapCache() { return onboarding.bootstrapCache; }, startBootstrapCollect: (...args) => onboarding.startBootstrapCollect(...args), get prLists() { return ghLists.prLists; }, addEvents, notifyMac: (proj, ...args) => watcherNotify.notifyMac(proj, ...args),
  WATCH_MS, psCommand, pidGone: (...args) => onboarding.pidGone(...args), openInVsCode: (...args) => onboarding.openInVsCode(...args),
  groupChatProj: (...args) => ledger.groupChatProj(...args), groupProjects: (...args) => ledger.groupProjects(...args), groupState, STALE_RUN_MS, conductorSoon: (...args) => conductor.conductorSoon(...args), fileState: (...args) => ledger.fileState(...args), openFolderInVsCode: (...args) => onboarding.openFolderInVsCode(...args), canNotify, mutedNow, eventsFile,
  gh, ghProblem, get PR_TTL() { return ghLists.PR_TTL; }, refreshPrList, prsFor, issuesUrlFor, buttonMerged, pullRoot, loadConductor: (...args) => ledger.loadConductor(...args), sprintsLoad: (group) => sprints.load(group),
  saveQuestionSettings: (...args) => ledger.saveQuestionSettings(...args), gitRaw, localLocks, extWorktree, worktreeOf, pipelineBase, get chats() { return chat.chats; }, get parkedWorking() { return chat.parkedWorking; }, pipelineLive, prUpdateHeld,
  text, chatEnd: (...args) => chatActions.chatEnd(...args), relatedEnv: (...args) => ledger.relatedEnv(...args), pipelineModes, pipelineRunInfo, genericRunInfo, loadRuns, saveRuns, runExitFile, runReportFile, loadSummaries,
  saveSummaries, listPlans, invalidateState, takeLock, LOST_LOCK, queueOn, TEST_TICK, GAP_MS, PENDING_MS, PR_UPDATE_BUSY, logHistory,
  LEAD_SLUGS, LEAD_SLUG, conductorSettings, saveConductor: (...args) => ledger.saveConductor(...args), leadChatsSetMode: (...args) => conductor.leadChatsSetMode(...args), conductorPush: (...args) => dashPush.conductorPush(...args),
  triageFor, questionsState, jumpCards, sprintsState: (group, st) => sprints.state(group, st), chatContext: (...args) => chatSession.chatContext(...args), askFile: (...args) => conductor.askFile(...args), get chatFile() { return chat.chatFile; }, waitView: (...args) => chatActions.waitView(...args), waitWhat: (...args) => chatActions.waitWhat(...args), ASK_BUTTONS, goList: (...args) => conductor.goList(...args),
  upgradeSession: (...args) => onboarding.upgradeSession(...args), transcriptDirFor, sessionsIn, sessionIdsInLog, redact, chatAttach: (...args) => chatSession.chatAttach(...args), chatEmit: (...args) => chatSession.chatEmit(...args), historyNow: () => history, ledgerNow: () => ledger, sprintsNow: () => sprints, PORT, applyModeModel: (...args) => chatSession.applyModeModel(...args), chatContextRefresh: (...args) => chatSession.chatContextRefresh(...args), chatEmitState: (...args) => chatSession.chatEmitState(...args), chatRestart: (...args) => chatActions.chatRestart(...args), gitCommonDir, gitIn, jumpPlanTrusted, loadWatch, savedModeModel: (...args) => chatSession.savedModeModel(...args), writeJsonFile, loadOrder, startReadyNow: () => startReady, conductorNow: () => conductor, prOpenNow, chatNow: () => chat, chatSessionNow: () => chatSession, usageNow: () => usage, chatState: (...args) => chatActions.chatState(...args), noteAsk, get PROJECT_CHAT() { return projectChat.PROJECT_CHAT; }, pngBytes: (...args) => pngBytes(...args), copyDir: () => COPY_DIR, clipboardImageJxa: () => CLIPBOARD_IMAGE_JXA });
const worktrees = worktreesRoutes(CTX);
const ghLists = ghListsRoutes(CTX);
const planActions = planActionsRoutes(CTX);
const projectPlans = projectPlansRoutes(CTX);
const projectRuns = projectRunsRoutes(CTX);
const projectState = projectStateRoutes(CTX);
const watcher = watcherRoutes(CTX);
const watcherPrUpdate = watcherPrUpdateRoutes(CTX);
const watcherNotify = watcherNotifyRoutes(CTX);
const watcherConditions = watcherConditionsRoutes(CTX);
const shipyard = shipyardRoutes(CTX);
const registry = registryRoutes(CTX);
const onboarding = onboardingRoutes(CTX);
const projectChat = projectChatRoutes(CTX);
const chat = chatRoutes(CTX);
const chatSession = chatSessionRoutes(CTX);
const chatActions = chatActionsRoutes(CTX);
const ctxErrs = [...contextProblems(CTX, WORKTREES_NEEDS, 'worktrees'), ...contextProblems(CTX, GH_LISTS_NEEDS, 'gh-lists'), ...contextProblems(CTX, PLAN_ACTIONS_NEEDS, 'plan-actions'), ...contextProblems(CTX, PROJECT_PLANS_NEEDS, 'project-plans'), ...contextProblems(CTX, PROJECT_RUNS_NEEDS, 'project-runs'), ...contextProblems(CTX, PROJECT_STATE_NEEDS, 'project-state'), ...contextProblems(CTX, WATCHER_NEEDS, 'watcher'), ...contextProblems(CTX, WATCHER_PR_UPDATE_NEEDS, 'watcher-pr-update'), ...contextProblems(CTX, WATCHER_CONDITIONS_NEEDS, 'watcher-conditions'), ...contextProblems(CTX, WATCHER_NOTIFY_NEEDS, 'watcher-notify'), ...contextProblems(CTX, LEDGER_NEEDS, 'ledger'), ...contextProblems(CTX, SCOUT_NEEDS, 'scout'), ...contextProblems(CTX, FLEET_NEEDS, 'fleet'), ...contextProblems(CTX, SPRINTS_NEEDS, 'sprints'),
  ...contextProblems(CTX, GITHUB_NEEDS, 'github'), ...contextProblems(CTX, LAUNCH_NEEDS, 'launch'), ...contextProblems(CTX, FAST_LANE_NEEDS, 'fast-lane'), ...contextProblems(CTX, CONDUCTOR_NEEDS, 'conductor'), ...contextProblems(CTX, DASH_PUSH_NEEDS, 'dash-push'), ...contextProblems(CTX, USAGE_NEEDS, 'usage'), ...contextProblems(CTX, HISTORY_NEEDS, 'history'), ...contextProblems(CTX, CHAT_NEEDS, 'chat'), ...contextProblems(CTX, CHAT_SESSION_NEEDS, 'chat-session'), ...contextProblems(CTX, CHAT_ACTIONS_NEEDS, 'chat-actions'), ...contextProblems(CTX, PROJECT_CHAT_NEEDS, 'project-chat'), ...contextProblems(CTX, ONBOARDING_NEEDS, 'onboarding'), ...contextProblems(CTX, REGISTRY_NEEDS, 'registry'), ...contextProblems(CTX, SHIPYARD_NEEDS, 'shipyard')];
if (ctxErrs.length) { console.error('Bad server context:\n' + ctxErrs.join('\n')); process.exit(1); }
const ledger = ledgerRoutes(CTX);
const scout = scoutRoutes(CTX);
const fleet = fleetRoutes(CTX);
const sprints = sprintsRoutes(CTX);
const github = githubRoutes(CTX);
const launch = launchRoutes(CTX);
const fastLane = fastLaneRoutes(CTX);
const conductor = conductorRoutes(CTX);
const dashPush = dashPushRoutes(CTX);
const usage = usageRoutes(CTX);
const history = historyRoutes(CTX);

// ---------- page ----------

// The browser page lives in page/: page.html is the shell, and the CSS files of styles.mjs are inlined into it at startup. app.js (the
// entry module) and the section modules of page/js/ are browser modules, read once at startup and served at /app.js
// and /js/<file>. The server fills in the values the page needs from it: the icon and the QA port in the shell, the
// boot id, the rings, the chat modes and the lead slug in app.js.
const UI_DIR = fileURLToPath(new URL('./page/', import.meta.url));
const uiFile = (f) => readFileSync(path.join(UI_DIR, f), 'utf8');
const fill = (s, mark, value) => s.split(mark).join(value); // split/join: no $-patterns as in String.replace
// The Shipyard icon (page/icon.svg, also the Mac app icon) as a data: URI, cut to its square: the 100 px margin of
// the macOS icon grid would only make the 16 px tab icon smaller.
const ICON_URI = 'data:image/svg+xml,' + encodeURIComponent(uiFile('icon.svg').replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'));
const PAGE = fill(fill(fill(uiFile('page.html'),
  '<!--@CSS-->', pageCss()),
  '{{QA_PORT}}', String(QA_PORT)),
  '{{ICON}}', ICON_URI);
const APP_JS = fill(fill(fill(fill(fill(uiFile('app.js'),
  '/*@CHAT_MODES*/[]', JSON.stringify(chat.CHAT_MODES)),
  "/*@BOOT*/''", JSON.stringify(shipyard.BOOT)),
  '/*@RINGS*/{}', JSON.stringify(shipyard.RINGS)),
  // the slug of lead chat slot 1 (conductor.mjs LEAD_SLUG): the page opens it for a button with no data-slot
  "/*@LEAD_SLUG*/'lead'", JSON.stringify(LEAD_SLUG)),
  // the start of an event message (conductor.mjs EVENTS_HEAD): the page colours those messages in a conductor chat
  "/*@EVENTS_HEAD*/'Events since '", JSON.stringify(EVENTS_HEAD));
// Read plain module names at the root and one folder level below page/js/.
const PAGE_MODULES = new Map(readdirSync(path.join(UI_DIR, 'js'), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  .flatMap((entry) => {
    if (entry.isFile() && /^[a-z0-9-]+\.js$/.test(entry.name)) return [[entry.name, uiFile(path.join('js', entry.name))]];
    if (!entry.isDirectory() || !/^[a-z0-9-]+$/.test(entry.name)) return [];
    return readdirSync(path.join(UI_DIR, 'js', entry.name), { withFileTypes: true })
      .filter((file) => file.isFile() && /^[a-z0-9-]+\.js$/.test(file.name)).sort((a, b) => a.name.localeCompare(b.name))
      .map((file) => [entry.name + '/' + file.name, uiFile(path.join('js', entry.name, file.name))]);
  }));
/**
 * Sends the text of a page module with status 200. A browser runs a module script only with a JavaScript MIME type;
 * `no-cache` makes the browser ask again after each restart, so an old app.js never runs against a new server.
 */
const sendJs = (res, text) => {
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(text);
};

// the page: one handler for its three paths (it does not read the path)
const pageRoute = async ({ res }) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  return res.end(PAGE);
};

const ROUTES = [
  ...worktrees.routes,
  ...projectState.routes,
  ...watcher.routes,
  ...watcherPrUpdate.routes,
  ...watcherConditions.routes,
  ...watcherNotify.routes,
  ...projectPlans.routes,
  ...projectRuns.routes,
  ...ledger.routes,
  ...conductor.routes,
  ...dashPush.routes,
  { method: '*', path: '/', handler: pageRoute },
  { method: '*', path: '/insights', handler: pageRoute },
  { method: '*', path: '/dashboard', handler: pageRoute },
  { method: 'GET', path: '/app.js', handler: ({ res }) => sendJs(res, APP_JS) },
  ...[...PAGE_MODULES].map(([f, src]) => ({ method: 'GET', path: '/js/' + f, handler: ({ res }) => sendJs(res, src) })),
  ...usage.routes,
  ...history.routes,
  ...chat.routes,
  ...chatSession.routes,
  ...shipyard.routes.slice(0, 1),
  { method: '*', path: '/api/state', handler: async ({ res }) => {
    const { n, body } = await buildStateBody();
    res.writeHead(200, { 'Content-Type': 'application/json', 'X-State-Build': String(n) });
    return res.end(body);
  } },
  { method: 'GET', path: '/api/insights', handler: async ({ res }) => {
    // the body is built before the headers, so a read error gives a clean 500; its message can hold a path, so it stays in the log
    let body;
    try { body = insightsBody(); } catch (e) {
      console.log('insights: ' + redact(String(e.message || e)));
      return json(res, 500, { error: 'Cannot read the run log or the plan files. See the server log.' });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(body);
  } },
  ...registry.routes.slice(0, 1),
  ...onboarding.routes.slice(0, 2),
  ...registry.routes.slice(1, 2),
  { method: '*', path: '/api/plan', handler: async ({ res, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    const f = path.join(proj.plansDir, slug + '.md');
    const fd = path.join(proj.doneDir, slug + '.md');
    return text(res, existsSync(f) ? readFileSync(f, 'utf8')
      : existsSync(fd) ? readFileSync(fd, 'utf8') : '(plan not found)');
  } },
  // the watcher's events of one project, or of one group (`group`: the sprint events), oldest first: the last `limit` (default 200, max 1000)
  { method: '*', path: '/api/events', handler: async ({ res, url, getProj }) => {
    const group = url.searchParams.get('group');
    if (group != null && url.searchParams.get('project') != null) return json(res, 400, { error: 'bad request' });
    const proj = group != null ? ledger.groupChatProj(String(group).toLowerCase()) : getProj();
    if (!proj) return json(res, 400, { error: group != null ? 'bad group' : 'bad project' });
    let limit = parseInt(url.searchParams.get('limit') || '', 10);
    if (!(limit >= 1)) limit = 200;
    limit = Math.min(limit, 1000);
    const events = [];
    let t = '';
    try { t = readFileSync(eventsFile(proj), 'utf8'); } catch {}
    for (const line of t.split('\n')) {
      if (!line.trim()) continue;
      try { events.push(JSON.parse(line)); } catch {}
    }
    return json(res, 200, { events: events.slice(-limit) });
  } },
  ...chatActions.routes.filter((r) => r.method === 'GET'),
  // ---- POST rows: the server reads the JSON body (`b`) and its project (`proj`) before the handler ----
  // test hook (DASH_TEST_TICK): one whole watcher tick and queue check per request, one request after another;
  // without the hook, or with the watcher off, the route does not exist
  { method: 'POST', path: '/api/test/tick', handler: async ({ res }) => {
    if (!TEST_TICK || !(WATCH_MS > 0)) return json(res, 404, { error: 'not found' });
    const done = testTickChain.then(runTestTick);
    testTickChain = done.catch(() => {});
    try { return json(res, 200, await done); } catch (e) {
      console.log(`test tick: ${redact(e.message || e)}`);
      return json(res, 500, { error: 'test tick failed' });
    }
  } },
  { method: 'POST', path: '/api/start-order', handler: async ({ res, b }) => {
    // the owner's order of the waiting plans, all projects (docs/plans-dashboard.md, "Start order")
    if (!Array.isArray(b.order)) return json(res, 400, { error: 'order must be a list of <project>/<slug>' });
    const order = cleanOrder(b.order);
    if (order.length !== b.order.length) return json(res, 400, { error: 'order must be a list of <project>/<slug>, each one time' });
    try { writeJsonFile(ORDER_FILE, { order }); } catch (e) {
      console.log('start order: ' + redact(e.message || e));
      return json(res, 500, { error: 'start order error' });
    }
    invalidateState();
    return json(res, 200, { ok: true, order });
  } },
  { method: 'POST', path: '/api/bootstrap-upgrade', handler: async ({ res, proj }) => {
    if (!proj) return json(res, 400, { error: 'unknown project' });
    return json(res, 200, onboarding.bootstrapUpgrade(proj));
  } },
  { method: 'POST', path: '/api/bootstrap-collect', handler: async ({ res, b }) => {
    if (b.hash != null && !/^[0-9a-f]{16}$/.test(String(b.hash))) return json(res, 400, { error: 'bad hash' });
    return json(res, 200, onboarding.startBootstrapCollect(b.hash || null));
  } },
  ...registry.routes.slice(2, 3),
  ...onboarding.routes.slice(2),
  ...shipyard.routes.slice(1, 3),
  ...registry.routes.slice(3),
  ...shipyard.routes.slice(3, 4),
  // Confirm of the Contracts jump card: writes one jump plan (docs/plans-dashboard.md, "Contracts jump")
  { method: 'POST', path: '/api/contracts/jump', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    const r = jumpConfirm(proj, b);
    return r === null ? json(res, 400, { error: 'not a watched submodule' })
      : r === 'bad prs' ? json(res, 400, { error: 'bad prs' }) : json(res, 200, r);
  } },
  ...projectChat.routes,
  ...chatActions.routes.filter((r) => r.method === 'POST'),
  // the per-plan POST paths: planPost() checks the project and the plan slug of the body
  { method: 'POST', path: '/api/meta', handler: planPost(async ({ res, b, proj }) => {
    const m = loadMeta(proj);
    m[b.slug] = {
      // a status or tag edit keeps the owner's ⏸ Hold and the fast-lane pick
      ...(m[b.slug]?.hold ? { hold: m[b.slug].hold } : {}),
      ...(m[b.slug]?.lane ? { lane: m[b.slug].lane } : {}),
      status: typeof b.status === 'string' && b.status ? b.status.slice(0, 40) : null,
      tags: Array.isArray(b.tags) ? b.tags.map((t) => String(t).slice(0, 30)).slice(0, 12) : [],
    };
    saveMeta(proj, m);
    return json(res, 200, { ok: true });
  }) },
  /**
   * ⏸ Hold and ▶ Release of a plan (docs/plans-dashboard.md, "Launch queue"). Body `{ project, slug, hold: boolean }`.
   * Hold writes `hold: <ISO time>` in the plan's plan-meta.json entry (an existing hold keeps its time); Release removes
   * the key (an entry with no other key is removed). A held plan is not started by the watcher or by the launch line,
   * and ▶ Launch refuses it. Answers `{ ok: true, hold: <ISO time or null> }`; 400 for a bad body or a project with
   * no pipeline, 404 when the plan file does not exist. A release checks the launch line at once.
   */
  { method: 'POST', path: '/api/hold', handler: planPost(async ({ res, b, proj }) => {
    if (!proj.hasPipeline) return json(res, 400, { error: 'not a pipeline project' });
    if (typeof b.hold !== 'boolean') return json(res, 400, { error: 'bad request' });
    if (!existsSync(path.join(proj.plansDir, b.slug + '.md'))) return json(res, 404, { error: 'no plan' });
    const m = loadMeta(proj), cur = m[b.slug];
    let value = null, changed = false;
    if (b.hold) {
      value = cur?.hold || new Date().toISOString();
      if (!cur?.hold) { m[b.slug] = { ...(cur || {}), hold: value }; changed = true; }
    } else if (cur && 'hold' in cur) {
      const { hold, ...rest } = cur;
      if (Object.keys(rest).length) m[b.slug] = rest; else delete m[b.slug];
      changed = true;
    }
    if (changed) saveMeta(proj, m);
    // a held plan does not hold the plans after it in the start order from now on, not only after the next
    // watcher tick (refreshOrder)
    if (b.hold) startReady.delete(proj.name + '/' + b.slug);
    invalidateState();
    if (!b.hold && queueOn()) {
      // a released go plan holds the plans after it in the start order again before the line check below,
      // else a plan in line after it could start first (the watcher starts the go plan only at its next tick)
      try { await refreshOrder(allProjects()); } catch {}
      // a released plan in line does not wait a full interval
      launch.queueTick();
    }
    return json(res, 200, { ok: true, hold: value });
  }) },
  { method: 'POST', path: '/api/archive', handler: planPost(async ({ res, b, proj }) => json(res, 200, await archivePlan(proj, b.slug))) },
  { method: 'POST', path: '/api/unarchive', handler: planPost(async ({ res, b, proj }) => json(res, 200, unarchivePlan(proj, b.slug))) },
  ...shipyard.routes.slice(4, 5),
  ...scout.routes,
  ...fleet.routes,
  ...sprints.routes,
  ...github.routes,
  ...launch.routes,
  ...fastLane.routes,
];
// the server does not start with a bad route table: a duplicate row would make the answer depend on the row order
const routeErrs = routeProblems(ROUTES);
if (routeErrs.length) { console.error('Bad route table:\n' + routeErrs.join('\n')); process.exit(1); }

const server = http.createServer(async (req, res) => {
  if (BIND !== '127.0.0.1' && !LOOPBACK.has(req.socket.remoteAddress)) {
    res.writeHead(403); return res.end('local access only');
  }
  const refused = crossSiteReason(req);
  if (refused) { res.writeHead(403); return res.end('refused: ' + refused); }
  // a request that is not a GET can change the state: clear the shared /api/state build before and after it
  const changes = req.method !== 'GET';
  if (changes) { invalidateState(); projectState.insightsCache = null; }
  const url = new URL(req.url, 'http://x');
  const slug = url.searchParams.get('slug');
  const pname = url.searchParams.get('project');
  const getProj = () => (safeName(pname) ? projByName(pname) : null);
  try {
    const route = findRoute(ROUTES, req.method, url.pathname);
    if (!route) return json(res, 404, { error: 'not found' });
    let b = null, proj = null;
    if (route.method === 'POST') {
      b = await body(req);
      proj = safeName(b.project) ? projByName(b.project) : null;
    }
    return await route.handler({ req, res, url, slug, pname, getProj, b, proj });
  } catch (e) {
    json(res, 500, { error: String(e) });
  } finally {
    if (changes) { invalidateState(); projectState.insightsCache = null; }
  }
});

// Report pages of the browser-usability-test skill, read-only, so a chat link can open
// them: http://localhost:4898/<project>/<file>.html, and the list of all of them at /. A separate port is a separate
// origin: a report runs its own scripts, and the dashboard's crossSiteReason refuses
// its calls, while localStorage and the clipboard (localhost is secure) still work.
const htmlText = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
// QA_ICON (the skill's qa-icon.svg, a clipboard with a check mark) is the tab icon of the list, and /favicon.ico
// gives it to reports written before they had an icon of their own.
const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// every report page, grouped by project, the project with the newest report first
// every project's report pages and artifacts (single-file pages, see scripts/artifact-copies.mjs),
// the project with the newest page first. What the list shows comes from <title> and the
// qa:* meta tags in the first KB: a page can be MBs of embedded screenshots.
const qaPages = (project, folder) => {
  const dir = path.join(QA_REPORTS, project, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.html') && safeName(f) && !f.startsWith('.')).map((f) => {
    const file = path.join(dir, f), st = statSync(file), meta = readMeta(file);
    const remote = !!meta['remote-only'];
    return { file: f, path: file, title: meta.title ? htmlText(meta.title) : f, size: remote ? 0 : st.size,
      mtime: meta.updated ? Date.parse(meta.updated) : st.mtimeMs, day: !!meta.updated,
      href: remote ? null : `/${encodeURIComponent(project)}/${folder === 'reports' ? '' : 'artifacts/'}${encodeURIComponent(f)}`,
      // a downloaded Claude artifact: its claude.ai link; Docs, Slides and Design open only there
      url: meta.source, live: !!meta.live, guessed: meta['project-from'] === 'content',
      versions: olderVersions(file).length + 1,
      issues: (meta.issues || '').split(/\s+/).filter(Boolean) };
  }).sort((a, b) => b.mtime - a.mtime);
};
const qaReports = () => (existsSync(QA_REPORTS) ? readdirSync(QA_REPORTS) : [])
  .filter((p) => safeName(p) && !p.startsWith('.'))
  .map((project) => ({ project, rows: qaPages(project, 'reports'), arts: qaPages(project, 'artifacts') }))
  .filter((g) => g.rows.length || g.arts.length)
  .sort((a, b) => (a.project === OTHER) - (b.project === OTHER)
    || Math.max(...[...b.rows, ...b.arts].map((r) => r.mtime)) - Math.max(...[...a.rows, ...a.arts].map((r) => r.mtime)));
// HTML pages Claude wrote to a session scratchpad and never published. macOS empties
// /private/tmp now and then, so these can disappear.
const DRAFT_SKIP = new Set(['node_modules', 'artifact-files', '.git']);
const draftFile = (rel) => {
  try {
    // checked after .. and symlinks are resolved: only <project>/<session>/scratchpad/…/*.html
    const root = realpathSync(CLAUDE_TMP), f = realpathSync(path.resolve(root, decodeURIComponent(rel)));
    return /^[^/]+\/[^/]+\/scratchpad\/.+\.html$/.test(path.relative(root, f)) ? f : null;
  } catch { return null; }
};
const draftRows = () => {
  if (!CLAUDE_TMP || !existsSync(CLAUDE_TMP)) return [];
  const walk = (dir, depth) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith('.') || DRAFT_SKIP.has(d.name)) return [];
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return depth < 4 ? walk(p, depth + 1) : [];
    return d.name.endsWith('.html') ? [p] : [];
  });
  const rows = [];
  for (const proj of readdirSync(CLAUDE_TMP, { withFileTypes: true })) for (const sess of proj.isDirectory() ? readdirSync(path.join(CLAUDE_TMP, proj.name)) : []) {
    const sp = path.join(CLAUDE_TMP, proj.name, sess, 'scratchpad');
    if (!existsSync(sp)) continue;
    for (const f of walk(sp, 0)) {
      const st = statSync(f), rel = path.relative(CLAUDE_TMP, f);
      const text = st.size < 4194304 ? readFileSync(f, 'utf8') : '';
      const title = text.match(/<title>([^<]*)<\/title>/i)?.[1];
      rows.push({ title: title ? htmlText(title) : path.basename(f), file: `${proj.name.replace(/^-Users-[^-]+-(Workspace-)?/, '')} · ${path.relative(sp, f)}`,
        path: f, size: st.size, mtime: st.mtimeMs, href: `/drafts/${rel.split(path.sep).map(encodeURIComponent).join('/')}`,
        download: path.basename(f), issues: findIssues(text) });
    }
  }
  return rows.sort((a, b) => b.mtime - a.mtime);
};
const qaListPage = () => {
  const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  // "https://github.com/o/r/issues/435" → "r#435"
  const issueLabel = (i) => { const m = i.match(/github\.com\/[^/]+\/([^/]+)\/(?:issues|pull)\/(\d+)/); return m ? `${m[1]}#${m[2]}` : i; };
  const issueChip = (i) => (/^https?:/.test(i) ? `<a class="tk" href="${escH(i)}" target="_blank" rel="noopener">${escH(issueLabel(i))}</a>` : `<span class="tk">${escH(i)}</span>`);
  const row = (r) => {
    const search = [r.title, r.file, r.project, ...r.issues.map(issueLabel)].join(' ').toLowerCase();
    const open = r.href ? `<a href="${r.href}" target="_blank" rel="noopener">${escH(r.title)}</a>`
      : `<a href="${escH(r.url)}" target="_blank" rel="noopener">${escH(r.title)} ↗</a>`;
    const sub = [...r.issues.map(issueChip), r.file && `<span>${escH(r.file)}</span>`,
      r.versions > 1 && `<span class="tk">${r.versions} versions</span>`,
      r.url && r.href && `<a class="tk" href="${escH(r.url)}" target="_blank" rel="noopener">claude.ai ↗</a>`,
      r.live && '<span class="warn">saved data and comments work only on claude.ai</span>',
      !r.href && '<span>Docs, Slides or Design: opens on claude.ai only</span>',
      r.guessed && '<span>project guessed from the page text</span>'].filter(Boolean).join(' ');
    const dl = r.download || r.file;
    return `<tr data-search="${escH(search)}"><td>${open}<div class="file">${sub}</div></td><td>${r.day ? day(r.mtime) : when(r.mtime)}</td><td>${r.size ? size(r.size) : ''}</td>
<td><div class="act">${r.href ? `<a class="btn" href="${r.href}?download" download="${escH(dl)}" aria-label="Download ${escH(dl)}">Download</a><button class="btn" type="button" data-path="${escH(r.path)}" aria-label="Copy the path of ${escH(dl)}">Copy path</button><button class="btn" type="button" data-reveal="${r.href}" aria-label="Show ${escH(dl)} in Finder">Show in Finder</button>` : `<button class="btn" type="button" data-path="${escH(r.url)}" aria-label="Copy the link of ${escH(r.title)}">Copy link</button>`}</div></td></tr>`;
  };
  const section = (name, rows, note = '') => `<section><h2>${escH(name)} <span>${rows.length}</span></h2>${note}
<table><thead><tr><th>Page</th><th>Updated</th><th>Size</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map(row).join('\n')}
</tbody></table></section>`;
  const groups = qaReports(), drafts = draftRows();
  const artNote = `<p class="dim">Pages as single files, images included, in ${escH(QA_REPORTS)}/&lt;project&gt;/artifacts/. Claude artifacts downloaded from claude.ai link back there.</p>`;
  // one fold per project; which ones are closed is remembered in this browser (script below)
  const fold = (key, name, n, inner) => `<details class="proj" data-key="${escH(key)}" open><summary>${escH(name)} <span>${n} page${n === 1 ? '' : 's'}</span></summary>${inner}</details>`;
  const reports = groups.map(({ project, rows, arts }) => fold(project, project === OTHER ? 'Other' : project, rows.length + arts.length, [
    rows.length && section('Reports', rows),
    arts.length && section('Artifacts', arts.map((r) => ({ ...r, project })), artNote),
  ].filter(Boolean).join('\n'))).join('\n')
    || `<p class="dim">No reports yet. The browser-usability-test skill writes them to ${escH(QA_REPORTS)}/&lt;project&gt;/reports/.</p>`;
  const body = `${reports}
${drafts.length ? fold('drafts', 'Unpublished drafts', drafts.length, section('Drafts', drafts, `<p class="dim">HTML that Claude wrote to a session scratchpad in ${escH(CLAUDE_TMP)}. macOS empties that folder now and then. Download gives one file with the images inside; Copy path gives the raw file.</p>`)) : ''}
<p class="dim" id="none" hidden>Nothing matches.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QA reports</title><link rel="icon" href="${QA_ICON_URI}"><style>
:root { --bg:#f4f5f8; --panel:#fff; --line:#d9dde6; --fg:#1d2433; --dim:#5f6b81; --link:#1d4ed8; color-scheme:light; }
@media (prefers-color-scheme: dark) { :root { --bg:#292e39; --panel:#2e3440; --line:#434c5e; --fg:#eceff4; --dim:#a3abbd; --link:#88c0d0; color-scheme:dark; } }
body { margin:0; background:var(--bg); color:var(--fg); font:14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; }
main { max-width:1100px; margin:0 auto; padding:28px 16px 64px; }
h1 { font-size:20px; margin:0 0 4px; } .dim, h2 span, .file, th { color:var(--dim); }
h2 { font-size:16px; margin:28px 0 8px; } h2 span { font-weight:400; font-size:13px; }
table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:8px; overflow:hidden; }
th, td { text-align:left; vertical-align:top; padding:9px 12px; border-bottom:1px solid var(--line); }
th { font-size:12px; font-weight:500; } tr:last-child td { border-bottom:0; }
td:nth-child(n+2) { white-space:nowrap; } a { color:var(--link); text-decoration:none; font-weight:500; } a:hover { text-decoration:underline; }
.file { font:12px ui-monospace, Menlo, monospace; overflow-wrap:anywhere; }
.act { display:flex; gap:6px; justify-content:flex-end; }
.btn { font:inherit; font-size:12.5px; font-weight:400; color:var(--fg); background:var(--bg); border:1px solid var(--line); border-radius:6px; padding:4px 10px; cursor:pointer; white-space:nowrap; }
.btn:hover { border-color:var(--link); text-decoration:none; } .btn:focus-visible, a:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
.tk { font:12px ui-monospace, Menlo, monospace; margin-right:8px; } .warn { color:#d08770; }
.search { width:100%; box-sizing:border-box; font:inherit; padding:8px 12px; border:1px solid var(--line); border-radius:8px; background:var(--panel); color:var(--fg); margin:14px 0 0; }
.proj { margin-top:22px; } .proj > summary { font-size:17px; font-weight:600; cursor:pointer; padding:4px 0; }
.proj > summary span { color:var(--dim); font-weight:400; font-size:13px; } .proj > summary:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
.proj h2 { margin-top:12px; } .folds { display:flex; gap:6px; margin-top:10px; }
.sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); }
@media (max-width:600px) { th:nth-child(3), td:nth-child(3) { display:none; } .act { flex-direction:column; } th, td { padding:9px 8px; } td:nth-child(2) { white-space:normal; } }
</style></head><body><main><h1>QA reports</h1>
<p class="dim">Report pages of the browser-usability-test skill, newest first. Saved in ${escH(QA_REPORTS)}.</p>
<input class="search" type="search" placeholder="Search by ticket number or title, e.g. 435" aria-label="Search by ticket number or title" autofocus>
<div class="folds"><button class="btn" type="button" id="fold-all">Collapse all</button><button class="btn" type="button" id="open-all">Expand all</button></div>
${body}
<p class="dim">Download saves the file to your Downloads folder, ready to drag into a chat or an issue. Copy path copies where it is saved, for a file picker (⌘⇧G) or Finder (Go → Go to Folder). Show in Finder opens its folder with the file selected.</p></main>
<script>
const q = document.querySelector('.search');
const folds = document.querySelectorAll('details.proj');
let closed = new Set();
try { closed = new Set(JSON.parse(localStorage.getItem('qa-closed') || '[]')); } catch {}
const saveFolds = () => { try { localStorage.setItem('qa-closed', JSON.stringify([...closed])); } catch {} };
folds.forEach((d) => {
  if (closed.has(d.dataset.key)) d.open = false;
  d.addEventListener('toggle', () => { if (q.value.trim()) return; d.open ? closed.delete(d.dataset.key) : closed.add(d.dataset.key); saveFolds(); });
});
const setAll = (open) => { folds.forEach((d) => { d.open = open; open ? closed.delete(d.dataset.key) : closed.add(d.dataset.key); }); saveFolds(); };
document.getElementById('fold-all').addEventListener('click', () => setAll(false));
document.getElementById('open-all').addEventListener('click', () => setAll(true));
q.addEventListener('input', () => {
  const words = q.value.toLowerCase().replace(/#/g, ' ').split(/\\s+/).filter(Boolean);
  let any = false;
  document.querySelectorAll('section').forEach((s) => {
    let n = 0;
    s.querySelectorAll('tbody tr').forEach((tr) => { const hit = words.every((w) => tr.dataset.search.includes(w)); tr.hidden = !hit; n += hit; });
    s.hidden = !n; any ||= n > 0;
  });
  // while searching, show every project with a hit opened; after, back to the saved folds
  folds.forEach((d) => {
    d.hidden = !!words.length && !d.querySelector('section:not([hidden])');
    d.open = words.length ? true : !closed.has(d.dataset.key);
  });
  document.getElementById('none').hidden = any || !words.length;
});
document.querySelectorAll('[data-path]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.path); b.textContent = 'Copied'; }
  catch { window.prompt('Copy the path:', b.dataset.path); }
  setTimeout(() => { b.textContent = label; }, 1500);
}));
document.querySelectorAll('[data-reveal]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.textContent;
  const r = await fetch('/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: b.dataset.reveal }) }).catch(() => null);
  b.textContent = r && r.ok ? 'Opened' : 'Not found';
  setTimeout(() => { b.textContent = label; }, 1500);
}));
</script></body></html>`;
};
// a bar at the top right of every page served here: Copy HTML, Copy file, Download, and a version menu
// on a page with older versions (scripts/page-versions.mjs). ?download gives the file as saved, without
// the bar; Copy HTML puts that same file on the clipboard as text (for a Claude chat), Copy file puts
// the file itself there (POST /copy-file), so Cmd+V attaches it in a chat that limits pasted text (Teams)
const QA_BAR_ITEM = 'all:initial;display:block;box-sizing:border-box;font:500 12.5px system-ui,-apple-system,sans-serif;color:#eceff4;background:rgb(46,52,64);border:1px solid #4c566a;border-radius:6px;padding:5px 11px;cursor:pointer;white-space:nowrap';
const QA_BAR_STYLE = `<style>#qa-bar{all:initial;position:fixed;top:10px;right:10px;z-index:2147483647;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;max-width:calc(100vw - 20px)}
#qa-dl,#qa-cp,#qa-cf,#qa-old,#qa-ver>summary,#qa-ver a{${QA_BAR_ITEM}}#qa-dl,#qa-cp,#qa-cf,#qa-ver>summary{opacity:.75}
#qa-old{background:#b35c00;color:#fff;border-color:#b35c00;text-decoration:underline}
#qa-ver{all:initial;display:block;position:relative;z-index:1}#qa-ver>div{all:initial;display:block;position:absolute;top:calc(100% + 4px);right:0;max-height:60vh;overflow:auto}
#qa-ver a{border-radius:0;margin-top:-1px}#qa-ver a[aria-current]{background:#434c5e;font-weight:700}
#qa-dl:hover,#qa-dl:focus-visible,#qa-cp:hover,#qa-cp:focus-visible,#qa-cf:hover,#qa-cf:focus-visible,#qa-ver>summary:hover,#qa-ver>summary:focus-visible,#qa-ver[open]>summary{opacity:1}
#qa-dl:hover,#qa-dl:focus-visible,#qa-cp:hover,#qa-cp:focus-visible,#qa-cf:hover,#qa-cf:focus-visible,#qa-old:focus-visible,#qa-ver>summary:focus-visible,#qa-ver a:hover,#qa-ver a:focus-visible{outline:2px solid #88c0d0;outline-offset:-2px}@media print{#qa-bar{display:none}}</style>`;
// versions: [{ n, mtime, latest, href, current }], newest first; one entry means no menu
const qaBar = (versions) => {
  const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const current = versions.find((v) => v.current), latest = versions[0];
  const old = current && !current.latest;
  const menu = versions.length > 1 ? `<details id="qa-ver"><summary aria-label="Versions of this page">v${current.n}${current.latest ? ' (latest)' : ''} ▾</summary><div>
${versions.map((v) => `<a href="${escH(v.href)}"${v.current ? ' aria-current="page"' : ''}>v${v.n}${v.latest ? ' (latest)' : ''} · ${escH(when(v.mtime))}</a>`).join('\n')}</div></details>` : '';
  return `${QA_BAR_STYLE}<div id="qa-bar">${old ? `<a id="qa-old" href="${escH(latest.href)}">Old version from ${escH(when(current.mtime))}. Go to latest</a>` : ''}${menu}
<button id="qa-cp" type="button" title="Copy this page's HTML as text, to paste into a Claude chat">⧉ Copy HTML</button>
<button id="qa-cf" type="button" title="Copy this page as a file, to paste as an attachment (Teams, Slack, email)">📎 Copy file</button>
<a id="qa-dl" href="?${old ? `v=${current.n}&amp;` : ''}download" download title="Download this page as one HTML file">⬇ Download</a></div>
<script>(() => {
  const b = document.getElementById('qa-cp'), f = document.getElementById('qa-cf'), src = document.getElementById('qa-dl').href;
  [b, f].forEach((el) => { el.dataset.label = el.textContent; });
  const show = (t, el = b) => { el.textContent = t; setTimeout(() => { el.textContent = el.dataset.label; }, 1500); };
  f.addEventListener('click', async () => {
    const r = await fetch('/copy-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: src }) }).catch(() => null);
    show(r && r.ok ? 'Copied, paste with ⌘V' : 'Copy failed', f);
  });
  b.addEventListener('click', async () => {
    const text = () => fetch(src, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
    try {
      // a ClipboardItem holding a promise keeps the click's permission while the file loads (Safari needs this)
      if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text().then((t) => new Blob([t], { type: 'text/plain' })) })]);
      else await navigator.clipboard.writeText(await text());
      show('Copied');
    } catch { show('Copy failed'); }
  });
})();</script>`;
};
const sendPage = (req, res, html, name, versions = []) => {
  const dl = new URL(req.url, 'http://x').searchParams.has('download');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    ...(dl && { 'Content-Disposition': `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, '_')}"` }) });
  if (dl) return res.end(html);
  const s = String(html), at = s.lastIndexOf('</body>'), bar = qaBar(versions);
  res.end(at < 0 ? s + bar : s.slice(0, at) + bar + s.slice(at));
};
// what ?download gives for a page link (with ?v=<n>, that older version): { html, name } or null
const pageDownload = (pathname, v) => {
  const pg = qaPageFile(pathname);
  if (!pg || !existsSync(pg.file)) return null;
  // a draft's images sit next to it: packed in, so a download is one file
  if (pg.kind === 'draft') return { html: inlineHtml(readFileSync(pg.file, 'utf8'), path.dirname(pg.file), { page: pg.file }), name: path.basename(pg.file) };
  if (!v) return { html: readFileSync(pg.file), name: pg.name };
  const old = olderVersions(pg.file).find((o) => String(o.n) === v);
  return old ? { html: readFileSync(old.path), name: pg.name.replace(/\.html$/, `-v${old.n}.html`) } : null;
};
// Copy file: the download is written to a temp folder and that file is put on the macOS clipboard
// the way Finder's Copy does (a file URL), so pasting attaches it. Teams reads it on paste, so it stays
const COPY_DIR = path.join(os.tmpdir(), 'qa-copy-file');
const CLIPBOARD_FILE_JXA = `function run(argv) { ObjC.import('AppKit'); const pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents; if (!pb.writeObjects($([$.NSURL.fileURLWithPath(argv[0])]))) throw new Error('clipboard refused'); }`;
// Copy image: the PNG file as an image on the clipboard, so a paste in a chat (Telegram) attaches a picture
const CLIPBOARD_IMAGE_JXA = `function run(argv) { ObjC.import('AppKit'); const pb = $.NSPasteboard.generalPasteboard;
  const img = $.NSImage.alloc.initWithContentsOfFile(argv[0]);
  pb.clearContents; if (!img || !pb.writeObjects($([img]))) throw new Error('clipboard refused'); }`;
/**
 * Gives the bytes of the PNG in the base64 text `b64` (POST /api/clipboard-image), or null when it is not a string,
 * is larger than about 7 MB or does not start with the PNG signature.
 */
const pngBytes = (b64) => {
  if (typeof b64 !== 'string' || !b64 || b64.length > 1e7) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? buf : null;
};
// a saved page, or with ?v=<n> one of its older versions, downloaded as <name>-v<n>.html
const sendSaved = (req, res, file, name) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  const older = olderVersions(file), v = searchParams.get('v');
  const old = v && older.find((o) => String(o.n) === v);
  if (v && !old) { res.writeHead(404); return res.end('version not found'); }
  const versions = [...older.map((o) => ({ n: o.n, mtime: o.mtime, href: `${pathname}?v=${o.n}`, current: o === old })),
    { n: (older.at(-1)?.n || 0) + 1, mtime: statSync(file).mtimeMs, href: pathname, current: !old, latest: true }].reverse();
  sendPage(req, res, readFileSync(old ? old.path : file), old ? name.replace(/\.html$/, `-v${old.n}.html`) : name, versions);
};
// the file behind a page link of the list: an artifact, a scratchpad draft or a report
const qaPageFile = (pathname) => {
  const art = pathname.match(/^\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/artifacts\/([A-Za-z0-9_-][A-Za-z0-9._-]*\.html)$/);
  if (art) return { kind: 'artifact', file: path.join(QA_REPORTS, art[1], 'artifacts', art[2]), name: art[2] };
  const draft = pathname.startsWith('/drafts/') && draftFile(pathname.slice(8));
  if (draft) return { kind: 'draft', file: draft };
  const m = pathname.match(/^\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/([A-Za-z0-9_-][A-Za-z0-9._-]*\.html)$/);
  return m ? { kind: 'report', file: path.join(QA_REPORTS, m[1], 'reports', m[2]), name: m[2] } : null;
};
const reportServer = http.createServer((req, res) => {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  // a rebound public name must not read the reports (they hold test data)
  if (!['localhost', '127.0.0.1'].includes(host)) { res.writeHead(403); return res.end('local access only'); }
  const pathname = new URL(req.url, 'http://x').pathname;
  if (pathname === '/favicon.ico' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
    return res.end(QA_ICON);
  }
  if (pathname === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(qaListPage());
  }
  // Show in Finder: only for a page this server lists, and only from its own list page
  if (pathname === '/reveal' && req.method === 'POST') {
    const why = crossSiteReason(req);
    if (why) { res.writeHead(403); return res.end(why); }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    return req.on('end', () => {
      let href = '';
      try { href = new URL(JSON.parse(body).href, 'http://x').pathname; } catch {}
      const pg = qaPageFile(href);
      if (!pg || !existsSync(pg.file)) { res.writeHead(404); return res.end('page not found'); }
      execFile('open', ['-R', pg.file], (err) => { res.writeHead(err ? 500 : 204); res.end(); });
    });
  }
  // Copy file: from a page's own bar, for a page this server lists
  if (pathname === '/copy-file' && req.method === 'POST') {
    const why = crossSiteReason(req);
    if (why) { res.writeHead(403); return res.end(why); }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    return req.on('end', () => {
      let dl = null;
      try { const u = new URL(JSON.parse(body).href, 'http://x'); dl = pageDownload(u.pathname, u.searchParams.get('v')); } catch {}
      if (!dl) { res.writeHead(404); return res.end('page not found'); }
      const file = path.join(COPY_DIR, dl.name.replace(/[^A-Za-z0-9._-]/g, '_'));
      try { mkdirSync(COPY_DIR, { recursive: true }); writeFileSync(file, dl.html); }
      catch { res.writeHead(500); return res.end('could not write the file'); }
      execFile('osascript', ['-l', 'JavaScript', '-e', CLIPBOARD_FILE_JXA, file], (err) => { res.writeHead(err ? 500 : 204); res.end(); });
    });
  }
  const pg = req.method === 'GET' && qaPageFile(pathname);
  if (!pg || !existsSync(pg.file)) { res.writeHead(404); return res.end('page not found'); }
  if (pg.kind === 'draft')
    // a draft's images sit next to it: packed in, so a download is one file
    return sendPage(req, res, inlineHtml(readFileSync(pg.file, 'utf8'), path.dirname(pg.file), { page: pg.file }), path.basename(pg.file));
  sendSaved(req, res, pg.file, pg.name);
});
reportServer.on('error', (e) => console.error(`QA reports server on port ${QA_PORT}: ${e.code || e}`));
reportServer.listen(QA_PORT, '127.0.0.1');

// Caddy keeps an idle connection to the dashboard open for 2 minutes, but Node closes it
// after 5 seconds. When Caddy sends a request on a connection that Node just closed, the
// request gets "connection reset" and Caddy answers 502 (it does not retry a POST). Keep
// idle connections open longer than Caddy does, so Caddy always closes them first.
server.keepAliveTimeout = 130_000;
server.headersTimeout = 131_000;

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE')
    console.error(`Port ${PORT} is already taken — another dashboard instance or a web `
      + `server has it.\nStop that process, or pick another port: DASH_PORT=4899 node ${process.argv[1]}`);
  else if (e.code === 'EACCES')
    console.error(`Not allowed to bind port ${PORT}. Pick a port above 1023: DASH_PORT=4899 node ${process.argv[1]}`);
  else console.error(String(e));
  process.exit(1);
});

server.listen(PORT, BIND, () => {
  chat.chatReattach();
  startWatcher();
  // the domain setup-macos.sh gave Caddy, else the local port
  const sfx = PORT === 80 ? '' : `:${PORT}`;
  const n = allProjects().length;
  console.log(`Plans dashboard → ${dashUrl()}  (also http://127.0.0.1${sfx})`);
  console.log(`${n} project${n === 1 ? '' : 's'} from ${REG_FILE}`);
  if (!n) console.log(`No projects registered yet — create ${REG_FILE} (see header of this file).`);
  if (NO_SUMMARY) console.log('DASH_NO_SUMMARY=1 — plan summaries are off.');
  enqueueMissingSummaries();
  if (process.platform === 'darwin' && !process.env.DASH_NO_OPEN)
    spawn('open', [url], { stdio: 'ignore' }).unref();
});
