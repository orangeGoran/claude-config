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
import {
  readFileSync, existsSync, mkdirSync, unlinkSync,
  writeFileSync, renameSync,
} from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseWaitsFor, prMap, prEvents, headMoves, outcomeEvents, runTicketEvents, runningCount, canAutoLaunch, redact, sameConditions, statMemo } from './core/watch.mjs';
import { chatRules, localRepos, permissionArgs, CHAT_RULES_RE } from './core/run-rules.mjs';
import { cleanOrder, byOrder, firstBlocker, pruneOrder } from './core/start-order.mjs';
import { safeGroup, repoOf, triageEvents, ticketKey } from './core/groups.mjs';
import { ticketsToRead, planQuestions, answerEvents, pickStale, tickPicks } from './features/checklist/questions.mjs';
import { slotOrder, plansSprintTicket, sprintBrief } from './features/sprints/sprints.mjs';
import { hasMasterMarker } from './core/plan-tree.mjs';
import { envMs, claudeDir } from './core/env.mjs';
import { findRoute, routeProblems, contextProblems, staleOk } from './core/router.mjs';
import { watchRequests, counted, gitName } from './core/request-log.mjs';
import { FEATURES, featureRoutes, featureNeeds } from './features/index.mjs';
import { usageRoutes, USAGE_NEEDS } from './routes/usage.mjs';
import { enginesRoutes, ENGINES_NEEDS } from './routes/engines.mjs';
import { historyRoutes, HISTORY_NEEDS } from './routes/history.mjs';
import { registryRoutes, REGISTRY_NEEDS } from './routes/registry.mjs';
import { shipyardRoutes, SHIPYARD_NEEDS } from './routes/shipyard.mjs';
import { pageRoutes, PAGE_NEEDS } from './routes/page.mjs';
import { ghListsRoutes, GH_LISTS_NEEDS } from './routes/gh-lists.mjs';
import { projectRunsRoutes, PROJECT_RUNS_NEEDS } from './routes/project-runs.mjs';
import { projectStateRoutes, PROJECT_STATE_NEEDS } from './routes/project-state.mjs';
import { LOST_LOCK, ASK_BUTTONS } from './features/watcher/watcher-notify.mjs';
import {
  CONDUCTOR_SLUG, LEAD_SLUG, LEAD_SLUGS, GO_CONDITION, ROUNDS_MIN, ROUNDS_MAX, FRESH_AT_MIN, FRESH_AT_MAX,
  conductorSettings,
  ownerDecisions, ownerQuestions, poQuestions, createdTickets, changedParents,
} from './features/conductor/conductor.mjs';
import { ledgerText } from './features/conductor/ledger-text.mjs';
import { syncLedger, LEDGER, chatTurnLine, appendChatTurn } from './insights.mjs';
import { startQaReports, COPY_DIR, CLIPBOARD_IMAGE_JXA, pngBytes } from './features/qa/qa-reports.mjs';
const VERSION = '1.0.0';
const HOME = os.homedir();
const CLAUDE_DIR = claudeDir();   // ~/.claude, or DASH_CLAUDE_DIR (a test dashboard)
const REG_FILE = path.join(CLAUDE_DIR, 'pipeline-projects.json');
const CENTRAL = path.join(CLAUDE_DIR, 'pipeline-dashboard');
// report pages written by the browser-usability-test skill, one folder per project
const QA_REPORTS = process.env.QA_HOME || path.join(CLAUDE_DIR, 'browser-usability-test', 'projects');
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
  DASH_BRANCH_SUITE=0 no automatic branch suites (the full unit suite of each base and
                      sprint branch; Run now still starts one); 1 turns them on also
                      with DASH_TEST_TICK=1; only 0 turns off the merge-back suite hold
  DASH_SUITE_MS=<n>   time from the start of a branch suite run to the next run of
                      the same branch, in ms (default 3600000)
  DASH_SUITE_LOOK_MS=<n>
                      how often the branch tips on origin are read, in ms (default 300000)
  DASH_EPICS_MS=<n>   how often the epics are read from GitHub, in ms (default 600000; 0 = off)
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
  DASH_GATE_SLOW_MS=<n>
                      a gate check that takes this long or more, in ms, writes a
                      launch gate: slow check line in the log (default 5000, at
                      most 600000; 0: every check)
  DASH_SHARE_HOLD_MS=<n>
                      how long the other groups wait for a group that has the turn
                      (slot shares) but starts no plan, in ms (default 300000, at
                      most 1 day)
  DASH_ORIGIN_FETCH_MS=<n>
                      the limit of the git fetch of origin/<base> before a plan
                      starts from the line or by its Waits for lines, in ms
                      (default 15000, also for 0; at most 120000)
  DASH_GATE_HOLD_FILE=<f>
                      test hook: a JSON file { hold: "<reason>" }; a hold text
                      closes the launch gate with that reason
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
  DASH_STATE_STALE_MS=<n>
                      how old the last finished build can be when the page gets it
                      at once (?stale=1) while a new one runs, in ms (default
                      120000, max 600000; 0 turns it off, and so does
                      DASH_STATE_CACHE_MS=0)
  DASH_ROW_RECHECK_MS=<n>
                      how long the server keeps the disk part of a plan row
                      (sessions, validation rounds, worktree, chat file) when its
                      sources do not change: n to 2 x n ms (default 60000, max
                      600000; 0 turns it off, and so does DASH_STATE_CACHE_MS=0)
  DASH_NO_NOTIFY=1    the server sends no macOS notifications (watcher events
                      and permission asks)
  DASH_NOTIFIER=<f>   the notifier program the watcher and the permission asks
                      call (default Shipyard, then terminal-notifier, else
                      osascript)
  DASH_BUILD_APP=<f>  the program that POST /api/app/build runs instead of
                      node apps/plans-mac/build.mjs (for tests)
  DASH_APP_PATH=<dir> the Shipyard app that GET /open checks for the
                      shipyard:// link type (default ~/Applications/Shipyard.app)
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
// a link on another site (the sprint issue on GitHub) may open the page itself: a top-level page open (not a frame)
// of / starts no action, and the other site cannot read the answer. Every API request and every POST stays refused.
const linkOpen = (req) => req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate'
  && req.headers['sec-fetch-dest'] === 'document' && (req.url || '').split('?')[0] === '/';
// returns a reason string when the request must be refused, null when it is fine
const crossSiteReason = (req) => {
  let url;
  try { url = new URL('http://' + (req.headers.host || '')); } catch { return 'unknown host'; }
  if (!url.hostname || !isLocalHost(url.hostname)) return 'unknown host';
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none' && !linkOpen(req)) return 'cross-site request';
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
const planFiles = (...args) => features.plans.planFiles(...args);
const doneFiles = (...args) => features.plans.doneFiles(...args);
const loadMeta = (...args) => features.plans.loadMeta(...args);
const saveMeta = (...args) => features.plans.saveMeta(...args);
const loadSummaries = (...args) => features.plans.loadSummaries(...args);
const loadSummaryStyles = (...args) => features.plans.loadSummaryStyles(...args);
const saveSummaries = (...args) => features.plans.saveSummaries(...args);
const planTitle = (...args) => features.plans.planTitle(...args);
const planBranch = (...args) => features.plans.planBranch(...args);
const planBase = (...args) => features.plans.planBase(...args);
const ownBranch = (...args) => features.plans.ownBranch(...args);
const validationRounds = (...args) => features.plans.validationRounds(...args);
const outcomeOf = (...args) => features.plans.outcomeOf(...args);
const parseReport = (...args) => features.plans.parseReport(...args);
const pipelineRunInfo = (...args) => features.plans.pipelineRunInfo(...args);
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
const needFreshState = (...args) => projectState.needFreshState(...args);
const buildStateBody = (...args) => projectState.buildStateBody(...args);
const staleStateBody = (...args) => projectState.staleStateBody(...args);
const groupState = (...args) => projectState.groupState(...args);
const insightsBody = (...args) => projectState.insightsBody(...args);
const enqueueMissingSummaries = (...args) => projectState.enqueueMissingSummaries(...args);
const jumpCards = (...args) => features['contracts-jump'].jumpCards(...args);
const jumpPlanTrusted = (...args) => features['contracts-jump'].jumpPlanTrusted(...args);
const archivePlan = (...args) => features.plans.archivePlan(...args);
const gh = (...args) => ghLists.gh(...args);
const listSubIssues = (...args) => ghLists.listSubIssues(...args);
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
// how old the last finished build can be when the page takes it (?stale=1); 0: never
const STATE_STALE_MS = envMs('DASH_STATE_STALE_MS', 120000, 600000);
// how long the disk part of a plan row stays in memory with no change of its sources (diskOf() of routes/project-runs.mjs); 0: not kept
const ROW_RECHECK_MS = STATE_CACHE_MS > 0 ? envMs('DASH_ROW_RECHECK_MS', 60000, 600000) : 0;
// the start order (docs/plans-dashboard.md, "Start order"): the owner's order of the waiting plans, all projects
const ORDER_FILE = path.join(CENTRAL, 'start-order.json');
/** Reads the owner's start order: `<project>/<slug>` keys, first to start first; [] when none. */
const loadOrder = () => cleanOrder((loadJson(ORDER_FILE, null) || {}).order);
// the keys of the start order that could start at the last watcher tick (a go plan with no hold, a plan in line
// whose chat is free): a plan waits while one of them is before it in the order
let startReady = new Set();
// envMs (core/env.mjs): an env value that is not a finite number >= 0 gives the default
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
const watchFile = (...args) => features.watcher.notify.watchFile(...args);
const eventsFile = (...args) => features.watcher.notify.eventsFile(...args);
const loadWatch = (...args) => features.watcher.notify.loadWatch(...args);
const psCommand = (...args) => features.watcher.notify.psCommand(...args);
const holdsLock = (...args) => features.watcher.notify.holdsLock(...args);
const fence = (...args) => features.watcher.notify.fence(...args);
const lockState = (...args) => features.watcher.notify.lockState(...args);
const takeLock = (...args) => features.watcher.notify.takeLock(...args);
const saveWatch = (...args) => features.watcher.notify.saveWatch(...args);
const addEvents = (...args) => features.watcher.notify.addEvents(...args);
const dashUrl = (...args) => features.watcher.notify.dashUrl(...args);
const notifyParts = (...args) => features.watcher.notify.notifyParts(...args);
const canNotify = (...args) => features.watcher.notify.canNotify(...args);
const selQuery = (...args) => features.watcher.notify.selQuery(...args);
const noteAsk = (...args) => features.watcher.notify.noteAsk(...args);
const once = (...args) => features.watcher.conditions.once(...args);
const checkCondition = (...args) => features.watcher.conditions.checkCondition(...args);
const checkWatchedSubs = (...args) => features.watcher.conditions.checkWatchedSubs(...args);
const checkUpgradeStale = (...args) => features.watcher.conditions.checkUpgradeStale(...args);
const autoMode = (...args) => features.watcher.conditions.autoMode(...args);
const gitCommonDir = (...args) => features.watcher.conditions.gitCommonDir(...args);
const ownRepo = (...args) => features.watcher.conditions.ownRepo(...args);
const readUpdatedPrs = (...args) => features.watcher.conditions.readUpdatedPrs(...args);
const isRunning = (...args) => features.watcher.conditions.isRunning(...args);
const prUpdateHeld = (...args) => features.watcher.prUpdate.prUpdateHeld(...args);
const updateQueuedPrs = (...args) => features.watcher.prUpdate.updateQueuedPrs(...args);
const followStacks = (...args) => features.watcher.stack.followStacks(...args);
const refreshOrder = (...args) => features.watcher.refreshOrder(...args);
const watchTick = (...args) => features.watcher.watchTick(...args);
const startWatcher = (...args) => features.watcher.startWatcher(...args);
const ownsWatcher = (...args) => features.watcher.ownsWatcher(...args);
// ---------- launch queue: what stays in the server ----------
// The launch line lives in features/launch/routes.mjs (the module object `launch`). The server keeps the JSON file writer (the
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
  while ((watch && features.watcher.watching) || features.launch.busy()) await new Promise((r) => setTimeout(r, 20));
};
/** One test tick (DASH_TEST_TICK): the whole watcher tick and queue check, after the ones that run or wait. */
const runTestTick = async () => {
  await tickBusy(true);
  await watchTick();
  if (queueOn()) await features.launch.queueTick();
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
// ---------- git helpers: a git call with no prompt and no optional locks, the SHA form, the Push and Discard lock and the run base (the worktree list, the PR update, the chats and dash push read them; the local changes view is in features/pr/routes.mjs) ----------
// GIT_OPTIONAL_LOCKS=0: a status or diff every few seconds must never hold index.lock while an agent commits.
const gitRaw = (wt, args, timeout = 60000) =>
  new Promise((resolve) => execFile('git', ['-C', wt, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }, timeout, maxBuffer: 64 * 1024 * 1024 },
    counted(gitName(args), (err, stdout, stderr) => resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout || ''),
      err: String(stderr || (err && err.message) || '').trim() }))));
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
let featuresReady = false;
const CTX = Object.freeze({ get chat() { return features.chat.chat; }, get shipyard() { return shipyard; }, QA_PORT, dashPushNow: () => features.conductor.push, projectPlansNow: () => features.plans, stopRunNow: () => features['stop-run'].stopRun, summarizingNow: () => projectState.summarizing, get summaryQueue() { return projectState.summaryQueue; }, onboardingNow: () => features.settings, projectChatNow: () => features.chat.project, worktreesFor, STATE_CACHE_MS, STATE_STALE_MS, ROW_RECHECK_MS, SUMMARY_MODEL, NO_SUMMARY, loadSummaryStyles, GATE_FRESH_MS, planWaits, planFiles, doneFiles, ownBranch, planTitle, validationRounds, parseReport, outcomeOf, lockState, QUEUE_MS, QUESTION_KEEP_MS, QUESTION_TICKETS_MAX, ORDER_FILE, waitStatus, launchedNow, readUpdatedPrs, prEvents, headMoves, prMap, repoOf, triageReader, get triageLists() { return ghLists.triageLists; }, triageEvents, ticketsToRead, get questionLists() { return ghLists.questionLists; }, pickStale, refreshQuestions, planQuestions, questionsFor, answerEvents, runTicketEvents, outcomeEvents, existsSync, path, readFileSync, parseWaitsFor, once, GO_CONDITION, sameConditions, checkCondition, checkWatchedSubs, checkUpgradeStale, hasMasterMarker, ownerQuestions, poQuestions, ticketKey, byOrder, slotOrder, canAutoLaunch, firstBlocker, autoMode, updateQueuedPrs, followStacks, pruneOrder, tickPicks, refreshTriage, syncLedger, fullState, buildStateBody, staleStateBody, watchFile, unlinkSync, get startReady() { return startReady; }, set startReady(value) { startReady = value; }, fleetNow: () => features.fleet, PR_UPDATE_DIR, SHA, ensureOwnCommand: () => features.watcher.notify.ensureOwnCommand(), launchNow: () => features.launch, prNow: () => features.pr, prUpdateNow: () => features.watcher.prUpdate, isRunning, listOpenPrs, saveWatch, notifyParts, selQuery, dashUrl, ledgerText, CONDUCTOR_SLUG, get PR_JQ() { return ghLists.PR_JQ; }, planBranch, planBase, WATCH_LOCK, pidAlive, get planSessions() { return features.chat.chat.planSessions; }, get followVscodeCopy() { return features.chat.chat.followVscodeCopy; }, get defaultSession() { return features.chat.chat.defaultSession; }, chatLandSeq: () => features.chat.session.chatLandSeq(), chatLanded: (...args) => features.chat.session.chatLanded(...args), get CHAT_IMG_TYPES() { return features.chat.actions.CHAT_IMG_TYPES; }, REG_FILE, CLAUDE_DIR, COLLECT_REPO, expand, loadRegistry, saveRegistry, resolveProject, cleanEntry, json, planPost, safeName, projByName, allProjects, loadJson, tilde: (...args) => features.settings.tilde(...args), HOME, CENTRAL, DASH_REPO, ENV, get WAVE_TEMPLATES() { return featuresReady ? features.settings.WAVE_TEMPLATES : null; }, loadMeta, saveMeta, get loadChat() { return features.chat.chat.loadChat; }, get saveChat() { return features.chat.chat.saveChat; }, chatMessage: (...args) => features.chat.actions.chatMessage(...args), chatAnswer: (...args) => features.chat.actions.chatAnswer(...args),archivePlan, ownRepo, ownsWatcher, holdsLock, fence, bootstrapStatus: (...args) => features.settings.bootstrapStatus(...args), bootstrapStatusFresh: (...args) => features.settings.bootstrapStatusFresh(...args), bootstrapRunOf: (...args) => features.settings.bootstrapRunOf(...args), bootstrapUpgrade: (...args) => features.settings.bootstrapUpgrade(...args), get bootstrapCache() { return featuresReady ? features.settings.bootstrapCache : null; }, startBootstrapCollect: (...args) => features.settings.startBootstrapCollect(...args), get prLists() { return ghLists.prLists; }, addEvents, notifyMac: (proj, ...args) => features.watcher.notify.notifyMac(proj, ...args),
  WATCH_MS, psCommand, pidGone: (...args) => features.settings.pidGone(...args), openInVsCode: (...args) => features.settings.openInVsCode(...args),
  insightsBody, redact, groupChatProj: (...args) => features.checklist.groupChatProj(...args), groupProjects: (...args) => features.checklist.groupProjects(...args), groupState, STALE_RUN_MS, conductorSoon: (...args) => features.conductor.main.conductorSoon(...args), fileState: (...args) => features.checklist.fileState(...args), openFolderInVsCode: (...args) => features.settings.openFolderInVsCode(...args), canNotify, mutedNow, eventsFile,
  gh, listSubIssues, ghProblem, get PR_TTL() { return ghLists.PR_TTL; }, refreshPrList, prsFor, issuesUrlFor, buttonMerged, pullRoot, loadConductor: (...args) => features.checklist.loadConductor(...args), sprintsLoad: (group) => features.sprints.load(group), longSprints: (group, cache) => features.sprints.longSprints(group, cache), sprintGone: (group, name) => features.sprints.sprintGone(group, name),
  saveQuestionSettings: (...args) => features.checklist.saveQuestionSettings(...args), gitRaw, localLocks, extWorktree, worktreeOf, pipelineBase, get chats() { return features.chat.chat.chats; }, get parkedWorking() { return features.chat.chat.parkedWorking; }, pipelineLive, prUpdateHeld,
  text, chatEnd: (...args) => features.chat.actions.chatEnd(...args), relatedEnv: (...args) => features.checklist.relatedEnv(...args), pipelineModes, pipelineRunInfo, genericRunInfo, loadRuns, saveRuns, runExitFile, runReportFile, loadSummaries,
  saveSummaries, listPlans, invalidateState, needFreshState, takeLock, LOST_LOCK, queueOn, TEST_TICK, GAP_MS, PENDING_MS, PR_UPDATE_BUSY, logHistory,
  LEAD_SLUGS, LEAD_SLUG, conductorSettings, saveConductor: (...args) => features.checklist.saveConductor(...args), leadChatsSetMode: (...args) => features.conductor.main.leadChatsSetMode(...args), conductorPush: (...args) => features.conductor.push.conductorPush(...args),
  triageFor, questionsState, jumpCards, sprintsState: (group, st, opts) => features.sprints.state(group, st, opts), sprintBrief, chatContext: (...args) => features.chat.session.chatContext(...args), askFile: (...args) => features.conductor.main.askFile(...args), get chatFile() { return features.chat.chat.chatFile; }, waitView: (...args) => features.chat.actions.waitView(...args), waitWhat: (...args) => features.chat.actions.waitWhat(...args), ASK_BUTTONS, goList: (...args) => features.conductor.main.goList(...args),
  upgradeSession: (...args) => features.settings.upgradeSession(...args), transcriptDirFor, sessionsIn, sessionIdsInLog, redact, chatAttach: (...args) => features.chat.session.chatAttach(...args), chatEmit: (...args) => features.chat.session.chatEmit(...args), historyNow: () => history, ledgerNow: () => features.checklist, sprintsNow: () => features.sprints, afterMergeNow: () => features['after-merge'], suiteNow: () => features['test-line'].suite, workersNow: () => features['test-workers']?.book ?? null, PORT, applyModeModel: (...args) => features.chat.session.applyModeModel(...args), chatContextRefresh: (...args) => features.chat.session.chatContextRefresh(...args), chatEmitState: (...args) => features.chat.session.chatEmitState(...args), chatRestart: (...args) => features.chat.actions.chatRestart(...args), gitCommonDir, gitIn, jumpPlanTrusted, loadWatch, savedModeModel: (...args) => features.chat.session.savedModeModel(...args), writeJsonFile, loadOrder, startReadyNow: () => startReady, conductorNow: () => features.conductor.main, prOpenNow, chatNow: () => features.chat.chat, chatSessionNow: () => features.chat.session, usageNow: () => usage, telegramNow: () => features.telegram, handoverNow: () => features['merge-handover'], globalChatNow: () => features['global-chat'], usageCodex: () => usage.usageCodex(), enginesEnv: (proj, planText) => engines.env(proj ? features.sprints.enginesFor(proj.group, planText) : null), enginesNow: () => engines, chatState: (...args) => features.chat.actions.chatState(...args), chatCommitOffer: (...args) => features.chat.actions.commitOffer(...args), noteAsk, get PROJECT_CHAT() { return features.chat.project.PROJECT_CHAT; }, pngBytes: (...args) => pngBytes(...args), copyDir: () => COPY_DIR, clipboardImageJxa: () => CLIPBOARD_IMAGE_JXA });
const worktrees = worktreesRoutes(CTX);
const ghLists = ghListsRoutes(CTX);
const projectRuns = projectRunsRoutes(CTX);
const projectState = projectStateRoutes(CTX);
const registry = registryRoutes(CTX);
const shipyard = shipyardRoutes(CTX);
const deferredChatKeys = new Set(['chat', 'planSessions', 'followVscodeCopy', 'defaultSession', 'CHAT_IMG_TYPES', 'loadChat', 'saveChat', 'chats', 'parkedWorking', 'chatFile', 'PROJECT_CHAT']);
// a deferred chat key passes the first check only when CTX has it (no getter runs); its value is checked after the features are built
const checkCtx = new Proxy(CTX, { get(target, key) { return deferredChatKeys.has(key) && key in target ? true : target[key]; } });
const ctxErrs = [...contextProblems(checkCtx, WORKTREES_NEEDS, 'worktrees'), ...contextProblems(checkCtx, GH_LISTS_NEEDS, 'gh-lists'), ...contextProblems(checkCtx, PROJECT_RUNS_NEEDS, 'project-runs'), ...contextProblems(checkCtx, PROJECT_STATE_NEEDS, 'project-state'),
  ...contextProblems(checkCtx, USAGE_NEEDS, 'usage'), ...contextProblems(checkCtx, ENGINES_NEEDS, 'engines'), ...contextProblems(checkCtx, HISTORY_NEEDS, 'history'), ...contextProblems(checkCtx, REGISTRY_NEEDS, 'registry'), ...contextProblems(checkCtx, SHIPYARD_NEEDS, 'shipyard'), ...contextProblems(checkCtx, PAGE_NEEDS, 'page')];
ctxErrs.push(...featureNeeds(FEATURES, checkCtx)); if (ctxErrs.length) { console.error('Bad server context:\n' + ctxErrs.join('\n')); process.exit(1); }
const features = featureRoutes(FEATURES, CTX);
const chatErrs = [...deferredChatKeys].filter((key) => CTX[key] === undefined).map((key) => 'chat: CTX.' + key + ' is missing after the features are built');
if (chatErrs.length) { console.error('Bad server context:\n' + chatErrs.join('\n')); process.exit(1); }
featuresReady = true;
const usage = usageRoutes(CTX);
const engines = enginesRoutes(CTX);
const history = historyRoutes(CTX);
const page = pageRoutes(CTX, FEATURES);
const { pageRoute } = page;
const ROUTES = [
  ...worktrees.routes,
  ...projectState.routes,
  ...projectRuns.routes,
  { method: '*', path: '/', handler: pageRoute },
  { method: '*', path: '/insights', handler: pageRoute },
  { method: '*', path: '/groups', handler: pageRoute },
  { method: '*', path: '/dashboard', handler: pageRoute },
  ...page.routes,
  ...usage.routes, ...engines.routes,
  ...history.routes,
  ...shipyard.routes.slice(0, 1),
  { method: '*', path: '/api/state', handler: async ({ res, url }) => {
    const { n, body } = await (staleOk(url) ? staleStateBody() : buildStateBody());
    // the page sends the X-State-Sig of the state that it shows: an unchanged state is one line, not 2 MB again
    const sig = stateSig(body);
    if (url.searchParams.get('since') === sig) return json(res, 200, { same: true });
    res.writeHead(200, { 'Content-Type': 'application/json', 'X-State-Build': String(n), 'X-State-Sig': sig });
    return res.end(body);
  } },
  ...registry.routes.slice(0, 1),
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
    const proj = group != null ? features.checklist.groupChatProj(String(group).toLowerCase()) : getProj();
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
    return json(res, 200, features.settings.bootstrapUpgrade(proj));
  } },
  { method: 'POST', path: '/api/bootstrap-collect', handler: async ({ res, b }) => {
    if (b.hash != null && !/^[0-9a-f]{16}$/.test(String(b.hash))) return json(res, 400, { error: 'bad hash' });
    return json(res, 200, features.settings.startBootstrapCollect(b.hash || null));
  } },
  ...registry.routes.slice(2, 3),
  ...shipyard.routes.slice(1, 3),
  ...registry.routes.slice(3),
  ...shipyard.routes.slice(3, 4),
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
      features.launch.queueTick();
    }
    return json(res, 200, { ok: true, hold: value });
  }) },
  ...shipyard.routes.slice(4, 6),
  ...FEATURES.flatMap((entry) => features[entry.name]?.routes || []),
];
// the server does not start with a bad route table: a duplicate row would make the answer depend on the row order
const routeErrs = routeProblems(ROUTES);
if (routeErrs.length) { console.error('Bad route table:\n' + routeErrs.join('\n')); process.exit(1); }
// the hash of the last state text: one build answers many requests
let sigOf = { body: null, sig: '' };
const stateSig = (body) => {
  if (sigOf.body !== body) sigOf = { body, sig: createHash('sha1').update(body).digest('hex') };
  return sigOf.sig;
};
watchRequests();
setInterval(() => features['request-log'].save(), 60000).unref();
const server = http.createServer(async (req, res) => {
  if (BIND !== '127.0.0.1' && !LOOPBACK.has(req.socket.remoteAddress)) {
    res.writeHead(403); return res.end('local access only');
  }
  const refused = crossSiteReason(req);
  if (refused) { res.writeHead(403); return res.end('refused: ' + refused); }
  // a request that is not a GET can change the state: clear the shared /api/state build before and after it.
  // A click on the page (a browser sends `origin`) also ends the old answers, so the page shows its own change;
  // a script or an agent has no `origin`, and its request must not make the page wait
  const changes = req.method !== 'GET';
  const clearState = () => { (req.headers.origin ? needFreshState : invalidateState)(); projectState.insightsCache = null; };
  if (changes) clearState();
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
    if (changes) clearState();
  }
});
startQaReports({ QA_PORT, QA_REPORTS, CLAUDE_TMP, safeName, crossSiteReason });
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
  features.chat.chat.chatReattach();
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
