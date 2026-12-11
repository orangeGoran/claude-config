#!/usr/bin/env node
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
  readFileSync, readdirSync, existsSync, openSync, mkdirSync, unlinkSync,
  writeFileSync, renameSync, statSync, closeSync, readSync, realpathSync, linkSync, rmSync,
} from 'node:fs';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { OTHER, inlineHtml, findIssues, readMeta } from '../../scripts/artifact-copies.mjs';
import { olderVersions } from '../../scripts/page-versions.mjs';
import { parseWaitsFor, prMap, prEvents, outcomeEvents, runTicketEvents, runningCount, canAutoLaunch, redact, sameConditions, statMemo } from './watch.mjs';
import { chatRules, localRepos, permissionArgs, prOpenForGrant, CHAT_RULES_RE } from './run-rules.mjs';
import { gateText } from './launch-gate.mjs';
import { cleanOrder, rankOf, byOrder, firstBlocker, pruneOrder } from './start-order.mjs';
import { safeGroup, parseTickets, buildChain, groupSummary, repoOf, triageEvents, ticketKey } from './groups.mjs';
import { ticketsToRead, ticketQuestions, planQuestions, answerEvents, sortQuestions, pickStale, tickPicks } from './questions.mjs';
import { parseSprintLine, slotOrder, plansSprintTicket } from './sprints.mjs';
import { prUpdateView } from './pr-update.mjs';
import { planParent, planTodo, kidCounts, hasMasterMarker } from './plan-tree.mjs';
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
import { watcherRoutes, WATCHER_NEEDS } from './routes/watcher.mjs';
import { watcherConditionsRoutes, WATCHER_CONDITIONS_NEEDS } from './routes/watcher-conditions.mjs';
import { watcherPrUpdateRoutes, WATCHER_PR_UPDATE_NEEDS } from './routes/watcher-pr-update.mjs';
import { watcherNotifyRoutes, WATCHER_NOTIFY_NEEDS, LOST_LOCK, ASK_BUTTONS } from './routes/watcher-notify.mjs';
import { planLane, reportLane, fastLaunchOf } from './fast-lane.mjs';
import {
  CONDUCTOR_SLUG, LEAD_SLUG, LEAD_SLUGS, EVENTS_HEAD, GO_CONDITION, ROUNDS_MIN, ROUNDS_MAX, FRESH_AT_MIN, FRESH_AT_MAX,
  conductorSettings,
  ownerDecisions, ownerQuestions, createdTickets, openedTickets, changedParents,
} from './conductor.mjs';
import { parseSubPaths, parseJumpLine, jumpSlug, planStamp, recommendJump, jumpPlanText } from './contracts-jump.mjs';
import { syncLedger, LEDGER, readLedger, planCounts, planStamps, insightsRuns, runMinutes, planUsage, liveRunUsage, CHAT_LEDGER, chatTurnLine, appendChatTurn, insightsChats } from './insights.mjs';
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

const planFiles = (proj) => {
  try { return readdirSync(proj.plansDir).filter((f) => f.endsWith('.md')).sort(); }
  catch { return []; }
};
const doneFiles = (proj) => {
  try { return readdirSync(proj.doneDir).filter((f) => f.endsWith('.md')).sort(); }
  catch { return []; }
};
const loadMeta = (proj) => loadJson(proj.metaFile);
const saveMeta = (proj, m) => {
  mkdirSync(path.dirname(proj.metaFile), { recursive: true });
  writeFileSync(proj.metaFile, JSON.stringify(m, null, 2) + '\n');
};
const loadSummaries = (proj) => loadJson(proj.summaryFile);
// slug -> SUMMARY_STYLE the summary was written with. Kept apart from plan-summaries.json
// (which can live in the project repo) so that file stays a plain slug -> text map.
const loadSummaryStyles = (proj) => loadJson(proj.summaryStyleFile);
const saveSummaries = (proj, s) => {
  mkdirSync(path.dirname(proj.summaryFile), { recursive: true });
  writeFileSync(proj.summaryFile, JSON.stringify(s, null, 2));
};

const planTitle = (content) => {
  const m = content.match(/^#\s*(?:Plan:\s*)?(.+)$/m);
  return m ? m[1].trim() : null;
};
// A plan may name its branch ("- **Branch**: fix/case-overview") when its PR is not on the
// pipeline's auto/<slug>, for example a PR opened before the plan was written. Such a plan
// gets that branch's PR and the worktree on that branch.
const planBranch = (content) => {
  const m = content.match(/^\s*[-*]\s*\*\*Branch\*\*:\s*`?([\w./-]+)`?\s*$/m);
  return m ? m[1] : null;
};
// The base branch a plan names ("- **Base**: main"). A value that starts with "-" does not
// match, so it can never reach `git fetch` as an option.
const planBase = (content) => {
  const m = content.match(/^\s*[-*]\s*\*\*Base\*\*:\s*`?([\w./][\w./-]*)`?\s*$/m);
  return m ? m[1] : null;
};
// root -> { slug: branch named in the plan }. listPlans() fills its own map and puts it here only at its end,
// so two builds that overlap never read a map that the other build has only started.
const planBranches = {};
// the branch a plan names, when it is not the pipeline's own auto/<slug>
const ownBranch = (proj, slug, map = planBranches[proj.root] || {}) => {
  const b = map[slug];
  return b && b !== 'auto/' + slug ? b : null;
};
// Counts the rounds of a plan that have at least one validator report, with the new
// (`validation-claude`, `validation-codex`) and old (`validation`, `codex-raw`) names.
// A report name belongs to one plan only, so no list of plans is needed.
// An empty report (only blank lines, for example a Codex run that stopped early) does not count.
// The folder is read once for each change of its mtime, and each report once for each change of its mtime or size
// (only after the mtime is RACY_MS old; before that, each build reads them again, the folder once per build).
const VALIDATOR_REPORT = /^(?:validation-claude|validation-codex|validation|codex-raw)-(\d+)\.md$/;
// A file system can keep the same mtime for two changes in a short time (1 s on HFS+, 2 s on FAT, a few ms on ext4).
// So a cache keeps a result only when the mtime is RACY_MS or more in the past: a later change then gets a new mtime.
const RACY_MS = 2000;
const settled = (mtimeMs) => Date.now() - mtimeMs >= RACY_MS;
// goes up at the start of each listPlans(): a folder index that is not settled holds for that pass only
let indexPass = 0;
// file path -> { key: 'mtimeMs:size', text }; the same pattern as sessionIdCache
const textCache = new Map();
const hasText = (file) => {
  try {
    const st = statSync(file);
    const key = st.mtimeMs + ':' + st.size;
    const hit = textCache.get(file);
    if (hit && hit.key === key) return hit.text;
    const text = readFileSync(file, 'utf8').trim() !== '';
    if (settled(st.mtimeMs)) textCache.set(file, { key, text });
    else textCache.delete(file);
    return text;
  } catch { return false; }
};
// folder path -> { mtime, bySlug: Map(slug -> [{ file, round }]) }
const validIndexes = new Map();
/**
 * Gives the validator reports of a project, grouped by the plan slug that owns them.
 * It reads the folder again only when the folder mtime changes. A missing folder gives an empty Map.
 */
const validationIndex = (proj) => {
  const dir = proj.validDir;
  let st;
  try { st = statSync(dir); } catch {
    // only a folder that had an index can have cached files: no scan of the cache for each plan of a project with no folder
    if (validIndexes.delete(dir)) for (const f of textCache.keys()) if (path.dirname(f) === dir) textCache.delete(f);
    return new Map();
  }
  const hit = validIndexes.get(dir);
  // a settled index holds until the folder changes; one that is not settled holds for the rest of this
  // listPlans() pass only (validationIndex runs once for each plan), so the next pass reads the folder again
  if (hit && hit.mtime === st.mtimeMs && (hit.settled || hit.pass === indexPass)) return hit.bySlug;
  let names;
  try { names = readdirSync(dir); } catch { return new Map(); }
  const bySlug = new Map();
  for (const f of names) {
    for (let i = f.indexOf('-', 1); i > 0; i = f.indexOf('-', i + 1)) {
      const m = f.slice(i + 1).match(VALIDATOR_REPORT);
      if (!m) continue;
      const slug = f.slice(0, i);
      if (!bySlug.has(slug)) bySlug.set(slug, []);
      bySlug.get(slug).push({ file: f, round: m[1] });
    }
  }
  const present = new Set(names);
  for (const f of textCache.keys()) if (path.dirname(f) === dir && !present.has(path.basename(f))) textCache.delete(f);
  validIndexes.set(dir, { mtime: st.mtimeMs, bySlug, settled: settled(st.mtimeMs), pass: indexPass });
  return bySlug;
};
const validationRounds = (proj, slug) => {
  const rounds = new Set();
  for (const { file, round } of validationIndex(proj).get(slug) || []) {
    if (!rounds.has(round) && hasText(path.join(proj.validDir, file))) rounds.add(round);
  }
  return rounds.size;
};

// Where a run stands, for the strips and buttons: 'running' | 'needs-you' | 'failed'.
// A report that has no `**Outcome**:` line is judged by its status words.
const OUTCOMES = ['running', 'needs-you', 'failed'];
const outcomeOf = (status) =>
  /^(VERIFIED|REVIEWED|COMMITTED|FINISHED|PR OPEN)/i.test(status) ? 'needs-you'
  : /^(BLOCKED|FAILED|ENDED)/i.test(status) ? 'failed' : 'running';

// The run-report lines both flavors read: `## Status:`, `- **Outcome**:`, `- **Mode**:`
// and `- **Link**: <label> | <url>` (one button each in the strip and the plan view).
// Missing lines come back as null / [].
const parseReport = (content) => {
  const outcome = ((content.match(/^- \*\*Outcome\*\*:\s*(\S+)/m) || [])[1] || '').toLowerCase();
  return {
    status: ((content.match(/^## Status:\s*(.+)$/m) || [])[1] || '').trim() || null,
    outcome: OUTCOMES.includes(outcome) ? outcome : null,
    mode: (content.match(/^- \*\*Mode\*\*:\s*([\w-]+)/m) || [])[1] || null,
    // the lane the run took (fast-lane.mjs): the launcher writes it, and a guard fall back rewrites it
    lane: reportLane(content),
    links: [...content.matchAll(/^- \*\*Link\*\*:\s*(.+?)\s*\|\s*(https?:\/\/\S+)\s*$/gm)]
      .map((m) => ({ label: m[1].slice(0, 40), url: m[2] })).slice(0, 5),
  };
};

/**
 * Gives the start of the last pipeline session of a run report as an ISO time, or null.
 * The last "pipeline session started" line wins (a relaunch adds one); else the `**Launched**` line.
 * auto-pipeline.sh writes local time (`date '+%Y-%m-%d %H:%M:%S'`), so the time is read as local time.
 */
const reportStartedAt = (content) => {
  const at = [...content.matchAll(/^- (20\d\d-\d\d-\d\d \d\d:\d\d:\d\d) — pipeline session started/gm)].at(-1)?.[1]
    || (content.match(/^- \*\*Launched\*\*:\s*(20\d\d-\d\d-\d\d \d\d:\d\d:\d\d)/m) || [])[1];
  const t = at ? new Date(at.replace(' ', 'T')) : null;
  return t && !isNaN(t) ? t.toISOString() : null;
};
// The phases of a pipeline run per mode, and the status that closes each one
// (the status chain of skill-auto-pipeline: RUNNING → IMPLEMENTED → TESTED → VERIFIED → DOCUMENTED → …).
const PHASES_OF_MODE = {
  verify: ['Implement', 'Test', 'Verify'],
  commit: ['Implement', 'Test', 'Verify', 'Document', 'Commit'],
  pr: ['Implement', 'Test', 'Verify', 'Document', 'Ship'],
};
const PHASE_DONE_STATUS = ['IMPLEMENTED', 'TESTED', 'VERIFIED', 'DOCUMENTED'];
/**
 * Gives the phase a pipeline run is in: { name, n, of } (n counts from 1), from its report.
 * The status names the last phase that ended. A resumed run sets the status back to RUNNING,
 * so a later "<Phase> starts" line of the timeline wins over it.
 */
const reportPhase = (content, status, mode) => {
  const names = PHASES_OF_MODE[mode] || PHASES_OF_MODE.pr;
  // the finish step (skill-6-finish) runs after the PR is open and sets the status back to RUNNING
  if (/^- .*\bfinish part \d/m.test(content)) return { name: 'Finish', n: names.length, of: names.length };
  const doneAt = (s) => PHASE_DONE_STATUS.findIndex((w) => new RegExp('^' + w + '\\b').test(s)) + 1;
  let i = doneAt(status);
  // a resume sets the status back to RUNNING, so the furthest "status <X>" line of the timeline counts too
  for (const m of content.matchAll(/^- .*\bstatus ([A-Z][A-Z ]*[A-Z])\b/gm)) i = Math.max(i, /^PR OPEN/.test(m[1]) ? names.length - 1 : doneAt(m[1]));
  const said = [...content.matchAll(new RegExp('^- .*\\b(' + names.join('|') + ') starts', 'gm'))].at(-1);
  if (said) i = Math.max(i, names.indexOf(said[1]));
  i = Math.min(i, names.length - 1);
  return { name: names[i], n: i + 1, of: names.length };
};
// pipeline flavor: report lives in <plansDir>/auto-runs/<slug>.md
const pipelineRunInfo = (proj, slug) => {
  const report = path.join(proj.autoRunsDir, slug + '.md');
  if (!existsSync(report)) return null;
  const content = readFileSync(report, 'utf8');
  const r = parseReport(content);
  const status = r.status || 'unknown';
  const timeline = [...content.matchAll(/^- (20\d\d[^\n]+)$/gm)].map((m) => m[1]);
  // the launcher writes Outcome only after its own sessions; a chat that later fixes
  // the run moves the status on (e.g. to "PR OPEN") and leaves a stale "failed" behind
  const stale = r.outcome === 'failed' && outcomeOf(status) !== 'failed';
  return { ...r, status, lastEvent: timeline.at(-1) || '', startedAt: reportStartedAt(content),
    phase: reportPhase(content, status, r.mode), outcome: !stale && r.outcome || outcomeOf(status),
    opened: openedTickets(content), minutes: runMinutes(proj.name + '/' + slug), usage: planUsage(proj.name + '/' + slug) };
};
// An interactive claude chat (VS Code, terminal) can continue a run inside the
// worktree after the headless pipeline exits. pgrep does not see that chat, so the
// card showed the report's frozen status. A chat counts as live when a claude
// process has the worktree as its cwd and its transcript changed in the last
// CHAT_ACTIVE_MS. The time check skips a chat that is open but idle.
const CHAT_ACTIVE_MS = 10 * 60 * 1000;
let claudeCwds = { at: 0, set: new Set() };
const claudeProcessCwds = () => {
  if (Date.now() - claudeCwds.at < 4000) return claudeCwds.set;
  let out = '';
  try { out = execFileSync('lsof', ['-a', '-c', 'claude', '-d', 'cwd', '-Fn'], { encoding: 'utf8' }); }
  catch (e) { out = e.stdout || ''; } // lsof exits 1 when it cannot read one process
  const set = new Set(out.split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1)));
  claudeCwds = { at: Date.now(), set };
  return set;
};
const chatActiveIn = (wtPath) => {
  if (!claudeProcessCwds().has(wtPath)) return false;
  const dir = transcriptDirFor(wtPath);
  try {
    return readdirSync(dir).some((f) => f.endsWith('.jsonl')
      && Date.now() - statSync(path.join(dir, f)).mtimeMs < CHAT_ACTIVE_MS);
  } catch { return false; }
};
// a run's worktree: the per-project folder, or the flat folder older runs still live in
const worktreeOf = (proj, slug) => {
  const wt = path.join(proj.worktrees, slug), legacy = path.join(proj.legacyWorktrees, slug);
  return !existsSync(wt) && existsSync(legacy) ? legacy : wt;
};
// One `ps` read gives the command lines of all processes, or null when ps fails. The calls that come while a read
// runs share it, so a state build with 100 plans starts one process, not one pgrep per plan.
let psRead = null;
const processLines = () => psRead || (psRead = new Promise((resolve) =>
  execFile('ps', ['-axww', '-o', 'command='], { maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
    psRead = null;
    resolve(err ? null : String(out).split('\n'));
  })));
/**
 * Gives true when a headless run of the plan works now: a process has `skill-auto-pipeline <slug>.md` in its
 * command line, or an interactive claude chat works in the plan's worktree (chatActiveIn).
 */
const pipelineLive = async (proj, slug) => {
  const mark = 'skill-auto-pipeline ' + slug + '.md';
  if ((await processLines())?.some((l) => l.includes(mark))) return true;
  // the chat panel's own claude runs there too, and chatting is not running the plan
  return !chat.chats.has(proj.name + '/' + slug) && !chat.parked.has(proj.name + '/' + slug) && chatActiveIn(worktreeOf(proj, slug));
};

// generic flavor: runs tracked by this dashboard in <stateDir>/runs.json
const loadRuns = (proj) => loadJson(proj.runsFile);
const saveRuns = (proj, r) => {
  mkdirSync(proj.stateDir, { recursive: true });
  writeFileSync(proj.runsFile, JSON.stringify(r, null, 2));
};
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// Each run also records its own exit code to <stateDir>/<slug>.exit (see launchGeneric).
// The in-memory 'exit' listener is lost whenever this server restarts — under launchd
// it restarts on every edit of this file — so the file is the durable source of truth,
// and it is also immune to the pid having been recycled by an unrelated process.
const runExitFile = (proj, slug) => path.join(proj.stateDir, slug + '.exit');
// A launcher may write the same report lines as a pipeline run to $PLAN_REPORT
// (see launchGeneric). Without them, the exit code decides, as it always has.
const runReportFile = (proj, slug) => path.join(proj.stateDir, slug + '.report.md');
const readExit = (proj, slug) => {
  try {
    const f = runExitFile(proj, slug);
    const raw = readFileSync(f, 'utf8').trim();
    if (!raw) return null;
    const code = Number(raw);
    return { code: Number.isFinite(code) ? code : -1, at: new Date(statSync(f).mtimeMs).toISOString() };
  } catch { return null; }
};
const genericRunInfo = (proj, slug) => {
  const r = loadRuns(proj)[slug];
  if (!r) return { run: null, live: false };
  const onDisk = r.exitCode == null ? readExit(proj, slug) : null;
  const code = r.exitCode != null ? r.exitCode : onDisk ? onDisk.code : null;
  const finishedAt = r.finishedAt || (onDisk ? onDisk.at : null);
  const live = code == null && pidAlive(r.pid);
  let status;
  if (live) status = 'RUNNING — ' + (r.label || 'launcher');
  else if (code === 0) status = 'FINISHED — review the result';
  else if (code != null) status = 'FAILED: exit ' + code;
  else status = 'ENDED — process is gone and recorded no exit code';
  let rep = { links: [] };
  try { rep = parseReport(readFileSync(runReportFile(proj, slug), 'utf8')); } catch {}
  // a report's needs-you or failed wins once the process is gone; its "running" does
  // not, or a launcher that dies mid-run would stay in progress for ever
  const told = !live && (rep.outcome === 'needs-you' || rep.outcome === 'failed');
  return {
    run: { status: told && rep.status || status, outcome: told ? rep.outcome : outcomeOf(status),
      links: rep.links, startedAt: r.startedAt || null,
      lastEvent: (finishedAt ? 'finished ' + finishedAt : 'started ' + r.startedAt) || '' },
    live,
  };
};

// claude stores headless transcripts under ~/.claude/projects/<encoded-cwd>/
const transcriptDirFor = (cwd) =>
  path.join(HOME, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
// Every generic run of every plan shares one transcript dir — the repo root's —
// so listing it whole attributed all 92 sessions ever run in that repo, the
// interactive ones included, to each individual plan, and pointed the "reopen
// the latest session" command at whatever the user happened to do there last.
// A plan's own captured log names the sessions that really belong to it: claude
// stamps session_id on every stream-json event, and the log is appended across
// runs, so a second run adds to the list rather than replacing it.
// Cached on the log's size+mtime — /api/state is polled every 5s per plan.
const sessionIdCache = {};
const sessionIdsInLog = (proj, slug) => {
  const f = path.join(proj.logsDir, slug + '.log');
  try {
    const st = statSync(f);
    const key = st.mtimeMs + ':' + st.size;
    const hit = sessionIdCache[f];
    if (hit && hit.key === key) return hit.ids;
    const ids = new Set(
      [...readFileSync(f, 'utf8').matchAll(/"session_id"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
    );
    sessionIdCache[f] = { key, ids };
    return ids;
  } catch { return new Set(); }
};
// `only` limits the listing to those ids. Omitted for the auto-pipeline flavor,
// whose transcript dir is the plan's own worktree and so is already per-plan.
const sessionsIn = (dir, only) => {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
      .map((f) => f.replace(/\.jsonl$/, ''))
      .filter((id) => !only || only.has(id))
      .map((id) => {
        const st = statSync(path.join(dir, id + '.jsonl'));
        return { id, mtime: st.mtimeMs, size: st.size };
      }).sort((a, b) => a.mtime - b.mtime);
  } catch { return []; }
};

const listPlans = async (proj) => {
  indexPass++;
  const summaries = loadSummaries(proj);
  const meta = loadMeta(proj);
  const prs = prsFor(proj);
  const allPrs = (prLists[proj.root] || {}).allByBranch || {};
  const branches = {};
  const prOf = (slug) => { const b = ownBranch(proj, slug, branches); return (b ? allPrs[b] : prs['auto/' + slug]) || null; };
  // the watcher's saved waits, read once (a dashboard without the watcher lock shows them too)
  const w = loadJson(watchFile(proj), null);
  const savedWaits = w && typeof w === 'object' ? w.waits : null;
  // the launch line of the whole computer: a plan in line shows as launch { state: 'queued' }
  let queue = [];
  if (queueOn()) try { queue = launch.readQueue(); } catch {}
  // the PR update of each plan for the chat's status line (queue and last stop from watch.json)
  const watchNow = proj.hasPipeline && proj.autoUpdatePrs ? loadWatch(proj) : null;
  const prUpdateOf = (slug, pr) => {
    const branch = 'auto/' + slug;
    if (!watchNow || !pr || pr.state !== 'OPEN') return null;
    return prUpdateView({ pr, held: prUpdateHeld(proj, slug), queued: watchNow.prUpdates[branch], stop: watchNow.prStops[branch] });
  };
  // the dash launch go records the watcher has not started: the row shows that the plan waits for its start
  const goBy = new Map();
  if (proj.group && proj.hasPipeline) try { for (const g of await conductor.goList(proj)) goBy.set(g.slug, { at: g.at, held: g.held }); } catch {}
  // the paused sprints of the group: the watcher does not start their plans by Waits for lines (conductor.sprintPaused())
  let pausedSprints = new Set();
  if (proj.group) try { pausedSprints = new Set(sprints.load(proj.group).filter((x) => x.sprint.status === 'paused').map((x) => x.name)); } catch {}
  // the owner's start order: the place of a waiting plan, and the plan above it that it waits for
  const order = loadOrder();
  const active = await Promise.all(
    planFiles(proj).map(async (f) => {
      const slug = f.replace(/\.md$/, '');
      const key = proj.name + '/' + slug;
      const content = readFileSync(path.join(proj.plansDir, f), 'utf8');
      branches[slug] = planBranch(content);
      let run, live;
      if (proj.hasPipeline) {
        run = pipelineRunInfo(proj, slug);
        live = await pipelineLive(proj, slug);
        // a run that runs now has no run log line yet: its tokens come from its growing .log
        if (run && live) run.usage = planUsage(key, { run: liveRunUsage(path.join(proj.autoRunsDir, slug + '.log')) });
      } else ({ run, live } = genericRunInfo(proj, slug));
      let reportAt = null;
      try { reportAt = statSync(proj.hasPipeline ? path.join(proj.autoRunsDir, slug + '.md') : runReportFile(proj, slug)).mtimeMs; } catch {}
      return {
        reportAt, waits: planWaits(key, slug, content, savedWaits),
        tickets: parseTickets(content), parent: planParent(content), todo: planTodo(content), sprint: parseSprintLine(content),
        // the plan's lane line and the owner's "full" pick of the fast-lane switch (fast-lane.mjs)
        planLane: planLane(content), fastLanePick: meta[slug]?.lane === 'full' ? 'full' : null,
        master: hasMasterMarker(content),
        slug, file: f, key,
        title: planTitle(content) || slug,
        summary: summaries[slug] || null,
        summarizing: summarizing === key || summaryQueue.some((q) => q.key === key),
        // a launch starting now wins; a plan in line wins over an old "didn't start" of this server,
        // so a re-launch through another dashboard on the same HOME shows in line here too
        launch: live ? null : launch.launches.get(key)?.state === 'starting' ? launch.launches.get(key)
          : launch.queuedLaunch(queue, key) || launch.launches.get(key) || null,
        validations: validationRounds(proj, slug),
        run, live,
        worktree: proj.hasPipeline && existsSync(worktreeOf(proj, slug)),
        status: meta[slug]?.status || null,
        // the owner holds the plan (⏸ Hold): nothing starts it until ▶ Release
        hold: meta[slug]?.hold || null,
        // the plan's Sprint line names a paused sprint: the watcher does not start it by its Waits for lines
        sprintPaused: pausedSprints.has(parseSprintLine(content)),
        // the full text of the last closed gate check of this server, only while it is fresh (GATE_FRESH_MS)
        slotWhy: live || !launch.lastGate() || Date.now() - launch.lastGate().at > GATE_FRESH_MS ? null : gateText(launch.lastGate()),
        tags: meta[slug]?.tags || [],
        ...chat.planSessions(proj, slug),
        asked: existsSync(chat.chatFile(proj, slug)),
        chatting: !!(chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key)),
        chatWaits: chat.chats.get(key)?.waits.size || 0,
        pr: prOf(slug),
        prUpdate: prUpdateOf(slug, prOf(slug)),
        go: live ? null : goBy.get(slug) || null,
        startRank: live || rankOf(order, key) === Infinity ? null : rankOf(order, key),
        startAfter: live ? null : firstBlocker(order, startReady, key),
      };
    }),
  );
  // archived plans (doneDir): read-only rows — no run state, no summarizer cost
  const activeSlugs = new Set(active.map((p) => p.slug));
  const archived = doneFiles(proj)
    .map((f) => f.replace(/\.md$/, ''))
    .filter((slug) => !activeSlugs.has(slug))
    .map((slug) => {
      let title = slug;
      let tickets = [];
      let parent = null;
      let todo = 0;
      let sprint = null;
      let master = false;
      let lane = null;
      try {
        const content = readFileSync(path.join(proj.doneDir, slug + '.md'), 'utf8');
        master = hasMasterMarker(content);
        lane = planLane(content);
        title = planTitle(content) || slug;
        tickets = parseTickets(content);
        parent = planParent(content);
        todo = planTodo(content);
        sprint = parseSprintLine(content);
        branches[slug] = planBranch(content);
      } catch {}
      const key = proj.name + '/' + slug;
      return {
        slug, file: slug + '.md', key, title, tickets, parent, todo, sprint, master, planLane: lane, fastLanePick: null,
        summary: summaries[slug] || null, summarizing: false,
        validations: validationRounds(proj, slug),
        run: null, live: false, worktree: !!proj.hasPipeline && existsSync(worktreeOf(proj, slug)), archived: true, reportAt: null, waits: null,
        status: meta[slug]?.status || null, tags: meta[slug]?.tags || [],
        ...chat.planSessions(proj, slug),
        asked: existsSync(chat.chatFile(proj, slug)),
        chatting: !!(chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key)),
        chatWaits: chat.chats.get(key)?.waits.size || 0,
        pr: prOf(slug),
      };
    });
  planBranches[proj.root] = branches;
  return kidCounts([...active, ...archived]);
};

/** Gives the project list of GET /api/state. With `keep`, only the projects for which keep(proj) is true. */
const fullState = async (keep = () => true) => {
  const out = [];
  for (const entry of loadRegistry()) {
    const proj = resolveProject(entry);
    if (!keep(proj)) continue;
    const health = onboarding.projectHealth(proj.root, entry);
    const boot = health.checks.find((c) => c.id === 'bootstrap');
    out.push({
      name: proj.name, client: proj.client, group: proj.group, mute: proj.mute, root: proj.root, plansDir: proj.plansDir,
      color: proj.color, short: proj.short,
      hasPipeline: proj.hasPipeline, hasLanes: proj.hasLanes,
      modes: pipelineModes(proj).map(({ flag, ...m }) => m),
      // the project's auto-pipeline.sh knows --fast: the plan view shows the fast-lane switch
      fastLaunch: !!proj.hasPipeline && fastLaunchOf(proj.launcherScript),
      launchers: proj.launchers, issuesUrl: proj.issuesUrl,
      // only a repo on GitHub can have PRs, so only there is a gh failure worth saying
      prError: proj.issuesUrl ? (prLists[proj.root] || {}).error || '' : '',
      setupLevel: health.level,
      bootstrap: boot && !boot.ok ? boot.state : '',
      // the chip copies this prompt on click, the same text the setup guide shows
      bootstrapPrompt: boot && !boot.ok ? boot.fixPrompt : '',
      // the unattended upgrade run (upgrade-run.mjs) and the hash the templates make now
      bootstrapRun: onboarding.bootstrapRunLive(proj.root),
      bootstrapHash: onboarding.bootstrapStatus(proj.root)?.hash ?? null,
      // the chat of the last upgrade run's Claude session (💬 on the project row)
      upgradeChat: onboarding.upgradeChatOf(proj),
      // the project chats of the ⌘N sheet (archived ones too) and whether "New plan" can run here
      chats: projectChat.projectChatsOf(proj),
      hasPlanSkill: projectChat.hasPlanSkill(proj),
      // the lead chats that write a plan now (the "Planning now" group of the run strip)
      planning: conductor.leadPlanning(proj),
      // the template updates collector: only on the card of the collector repo
      bootstrapCollect: onboarding.isCollectRepo(proj.root) ? (() => {
        const run = onboarding.bootstrapCollectRunOf(proj.root);
        // resume: the last run left a branch with no `collected` line; a start publishes or finishes it
        return { wave: onboarding.cachedPendingWaves()[0] || null, run, resume: run?.state !== 'running' && onboarding.collectNeedsResume(run) };
      })() : null,
      plans: await listPlans(proj),
      // a worktree on a branch that a plan names shows as that plan, not twice
      worktrees: proj.issuesUrl ? worktreesFor(proj)
        .filter((w) => !Object.values(planBranches[proj.root] || {}).includes(w.branch)) : [],
    });
  }
  // the group bar in the sidebar shows the counts of its group's chain (the same chain as GET /api/ledger)
  const now = Date.now();
  for (const g of new Set(out.map((p) => p.group).filter(Boolean))) {
    const sum = groupSummary(buildChain(ledger.groupProjects(g, out), now, STALE_RUN_MS));
    for (const p of out) if (p.group === g) p.groupInfo = sum;
  }
  return out;
};

// One shared /api/state build: stateGen goes up on each change request, stateBuilds counts the builds.
let stateGen = 0, stateBuilds = 0, stateBuild = null;
/** Marks the shared /api/state build as old. The next GET /api/state starts a new build. */
const invalidateState = () => { stateGen++; };
/**
 * Gives the answer of GET /api/state as { n, body }: n is the build number, body is the JSON text.
 * All requests share one build while it is less than STATE_CACHE_MS old, from the start of the build,
 * while it runs and after it ended. The window starts at the start because the build reads the files from that time on.
 * A request that is not a GET clears the shared build (invalidateState). A failed build is not kept.
 * A newer build (after a clear) is never replaced by an older one (the check stateBuild === b).
 */
const buildStateBody = () => {
  // performance.now() is monotonic: a clock set back cannot keep an old build for the length of the jump
  if (stateBuild && stateBuild.gen === stateGen && performance.now() - stateBuild.at < STATE_CACHE_MS) return stateBuild.promise;
  const b = { gen: stateGen, n: ++stateBuilds, at: performance.now() };
  stateBuild = b;
  b.promise = (async () => {
    try {
      enqueueMissingSummaries();
      const body = JSON.stringify(await fullState());
      return { n: b.n, body };
    } catch (e) {
      if (stateBuild === b) stateBuild = null;
      throw e;
    }
  })();
  return b.promise;
};
// One shared build per group, with the same rules as buildStateBody (stateGen, STATE_CACHE_MS, a failed build is not kept).
const groupBuilds = new Map();
/**
 * Gives the state of the projects of `group` only, as a new array for each call (the JSON form of /api/state).
 * GET /api/ledger and GET /api/sprint need one group: a build of all projects reads every plan of every project.
 */
const groupState = async (group) => {
  let b = groupBuilds.get(group);
  if (!b || b.gen !== stateGen || performance.now() - b.at >= STATE_CACHE_MS) {
    const nb = { gen: stateGen, at: performance.now() };
    nb.promise = fullState((p) => p.group === group).then((st) => JSON.stringify(st), (e) => {
      if (groupBuilds.get(group) === nb) groupBuilds.delete(group);
      throw e;
    });
    groupBuilds.set(group, nb);
    b = nb;
  }
  return JSON.parse(await b.promise);
};

// One shared GET /api/insights body: insightsBuilds counts the builds; a request that is not a GET sets insightsCache to null.
const INSIGHTS_CACHE_MS = 10000;
/** Gives the PR flow rows of a project from its PR list, and loads the list when it is older than PR_TTL. */
const prFlowFor = (proj) => { prsFor(proj); return prLists[proj.root]?.flow || []; };
let insightsBuilds = 0, insightsCache = null;
/**
 * Gives the JSON text of GET /api/insights: `{ build, runs, projects }`. `runs` comes from the
 * run log (insightsRuns(readLedger())), `projects` holds per registry entry the name, the plan counts,
 * `created` (the time stamps of the plan file names, planStamps()) and `prs` (the state, open and close
 * times of the newest 200 PRs that the PR list holds; [] until the list loads), with no local paths. The body is kept while the run log has the same size and
 * change time and the body is less than INSIGHTS_CACHE_MS old. A request that is not a GET clears it.
 * The function is synchronous, so two requests cannot build at the same time.
 */
const insightsBody = () => {
  let key = 'none';
  try { const st = statSync(LEDGER); key = st.size + ':' + st.mtimeMs; } catch {}
  try { const st = statSync(CHAT_LEDGER); key += '|' + st.size + ':' + st.mtimeMs; } catch {}
  if (insightsCache && insightsCache.key === key && performance.now() - insightsCache.at < INSIGHTS_CACHE_MS) return insightsCache.body;
  const body = JSON.stringify({
    build: ++insightsBuilds,
    runs: insightsRuns(readLedger(LEDGER)),
    chats: insightsChats(CHAT_LEDGER),
    projects: allProjects().map((p) => ({ name: p.name, group: p.group || null, plans: planCounts(p), created: planStamps(p), prs: prFlowFor(p) })),
  });
  insightsCache = { key, at: performance.now(), body };
  return body;
};

// ---------- background summarizer (auto, sequential, cached per project) ----------

let summarizing = null; // key = "<project>/<slug>"
const summaryQueue = [];
const summaryFailed = new Set();

// bump when the prompt below changes: every summary written with an older style is remade
const SUMMARY_STYLE = 2;
const explain = (proj, slug) =>
  new Promise((resolve, reject) => {
    const content = readFileSync(path.join(proj.plansDir, slug + '.md'), 'utf8').slice(0, 24000);
    const prompt =
      'Summarize this implementation plan in 3-5 sentences for someone completely new to the project. ' +
      'Say WHAT will be built and WHY it matters. No jargon, no file paths.\n' +
      'Write in ASD-STE100 Simplified Technical English: ' +
      'one word for one meaning; simple, common words ("use", not "leverage"); no phrasal verbs ("remove", not "get rid of"); ' +
      'keep the articles; no noun clusters longer than three words; ' +
      'one topic per sentence, 25 words maximum; active voice; simple present, past or future tense only; ' +
      '"can" and "must", not "be able to" or "should be"; no contractions, no "basically", "simply" or "just". ' +
      'Reply with the summary only.\n\n' + content;
    execFile('claude', ['-p', prompt, '--model', SUMMARY_MODEL],
      { env: ENV, timeout: 180000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err);
        const s = loadSummaries(proj);
        s[slug] = stdout.trim();
        saveSummaries(proj, s);
        const v = loadSummaryStyles(proj);
        v[slug] = SUMMARY_STYLE;
        mkdirSync(path.dirname(proj.summaryStyleFile), { recursive: true });
        writeFileSync(proj.summaryStyleFile, JSON.stringify(v, null, 2));
        resolve(s[slug]);
      });
  });
const pumpSummaries = () => {
  if (summarizing || !summaryQueue.length) return;
  const job = summaryQueue.shift();
  summarizing = job.key;
  console.log(`summarizing ${job.key} …`);
  const proj = projByName(job.project);
  (proj ? explain(proj, job.slug) : Promise.reject(new Error('project gone')))
    .then(() => console.log(`summary ready: ${job.key}`))
    .catch((e) => { summaryFailed.add(job.key); console.log(`summary failed: ${job.key} (${e.code || e})`); })
    .finally(() => { summarizing = null; setTimeout(pumpSummaries, 1000); });
};
const enqueueMissingSummaries = () => {
  if (NO_SUMMARY) return;
  for (const proj of allProjects()) {
    const s = loadSummaries(proj);
    const v = loadSummaryStyles(proj);
    for (const f of planFiles(proj)) {
      const slug = f.replace(/\.md$/, '');
      const key = proj.name + '/' + slug;
      if ((!s[slug] || v[slug] !== SUMMARY_STYLE) && !summaryFailed.has(key) && summarizing !== key
          && !summaryQueue.some((q) => q.key === key))
        summaryQueue.push({ key, project: proj.name, slug });
    }
  }
  pumpSummaries();
};

// ---------- actions ----------

// ---------- contracts jump: one jump plan for a watched submodule that is behind ----------
// Guide: docs/plans-dashboard.md, "Contracts jump". Pure helpers: contracts-jump.mjs. The watcher (step 5b) writes
// watch.json `subs`; the checklist shows one card per watched path; Confirm writes one jump plan, never commits it.

/**
 * Gives the jump plans and jump PRs that block a new recommendation for `subPath` of `proj`:
 * each plan in `plansDir` whose `- **Contracts jump**:` line is `subPath` (`{ slug, archived: false, pr, file }`),
 * and each open jump PR that the watcher read (`{ slug, archived: true, pr }`). Open jump PRs that cannot be read
 * give one `{ slug: null, error }`, so an unknown PR state also blocks.
 */
const jumpBlockers = (proj, subPath, sub) => {
  const out = [];
  let names = [];
  try { names = readdirSync(proj.plansDir).filter((n) => n.endsWith('.md')); } catch {}
  const allPrs = (prLists[proj.root] || {}).allByBranch || {};
  for (const n of names) {
    const file = path.join(proj.plansDir, n);
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    if (parseJumpLine(text) !== subPath) continue;
    const slug = n.slice(0, -3);
    const p = allPrs[planBranch(text) || 'auto/' + slug];
    out.push({ slug, archived: false, pr: p ? { number: p.number, state: p.state, url: p.url } : null, file });
  }
  const jp = sub && sub.jumpPrs;
  if (jp && jp.error) out.push({ slug: null, error: jp.error });
  else for (const r of (jp && jp.rows) || []) {
    const slug = String(r.headRefName).replace(/^auto\//, '');
    if (out.some((b) => b.slug === slug)) continue;   // the plan file is still there: one blocker
    out.push({ slug, archived: true, pr: { number: r.number, state: 'OPEN', url: r.url } });
  }
  return out;
};

/** Gives the three commands that push a jump plan file of `proj` to origin/<base>, one per line. */
const jumpPushText = (proj, base, file, subPath) => [
  'git add -- ' + path.relative(proj.root, file),
  'git commit -m "docs(plans): add contracts jump plan for ' + subPath + '"',
  'git push origin ' + base,
].join('\n');

/**
 * Gives the Contracts jump card of `subPath` of `proj`: the watcher's last check (watch.json `subs`) and the
 * recommendation of recommendJump(). The fields of the check are null when the path was not checked yet.
 */
const jumpCard = (proj, subPath) => {
  const sub = (loadWatch(proj).subs || {})[subPath] || null;
  const s = sub || {};
  const rec = recommendJump(sub, jumpBlockers(proj, subPath, sub));
  return {
    project: proj.name, path: subPath, base: s.base ?? null, branch: s.branch ?? null, pin: s.pin ?? null, tip: s.tip ?? null,
    relation: s.relation ?? null, behind: !!s.behind, upstream: s.upstream ?? null, checkedAt: s.checkedAt ?? null,
    ...rec, error: rec.error || s.error || null,
  };
};

/**
 * Gives the `contracts` field of GET /api/ledger: one card per watched path of each project in `stateProjects`,
 * sorted by project and path. Each blocker with a plan file gets `pushed` (origin/<base> has the file; null when
 * the file is outside the root) and `push` (the push commands).
 */
const jumpCards = async (stateProjects) => {
  const cards = [];
  for (const item of stateProjects) {
    const proj = projByName(item.name);
    if (!proj) continue;
    for (const subPath of proj.watchSubmodules) {
      const card = jumpCard(proj, subPath);
      for (const b of card.blockers) {
        const file = b.file;
        delete b.file;
        if (!file) continue;
        const rel = path.relative(proj.root, file);
        if (rel.startsWith('..') || path.isAbsolute(rel)) { b.pushed = null; b.push = ''; continue; }
        b.pushed = card.base ? (await gitIn(proj.root, ['cat-file', '-e', 'origin/' + card.base + ':' + rel])).ok : false;
        b.push = card.base ? jumpPushText(proj, card.base, file, subPath) : '';
      }
      cards.push(card);
    }
  }
  return cards.sort((a, b) => (a.project < b.project ? -1 : a.project > b.project ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};

/** Gives the file of the jump plan records of `proj`: slug → the sha256 of the text that jumpConfirm() wrote (plan 3e D6). */
const jumpTrustFile = (proj) => path.join(proj.stateDir, 'jump-plans.json');
/** Gives the jump plan records of `proj` (`{ <slug>: <sha256 hex> }`); a missing or bad file gives {}. */
const loadJumpTrust = (proj) => {
  const r = loadJson(jumpTrustFile(proj), null);
  return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
};
/** Saves the sha256 `hash` of the jump plan `slug` of `proj`: a temporary file of this process, then a rename (as conductor.saveGo()). */
const saveJumpTrust = (proj, slug, hash) => {
  const f = jumpTrustFile(proj), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify({ ...loadJumpTrust(proj), [slug]: hash }, null, 2) + '\n');
  renameSync(tmp, f);
};
/**
 * Tells if the plan text `text` of the plan `slug` of `proj` is a jump plan that the server wrote, unchanged (plan 3e
 * D6): its `Contracts jump` line names a watched submodule of `proj`, and the sha256 of `text` equals the record that
 * jumpConfirm() saved. Such a plan needs no validation log for dash push and dash launch.
 */
const jumpPlanTrusted = (proj, slug, text) => {
  const p = parseJumpLine(text);
  if (!p || !proj.watchSubmodules.includes(p)) return false;
  const want = loadJumpTrust(proj)[slug];
  return typeof want === 'string' && want === createHash('sha256').update(text).digest('hex');
};

/**
 * Handles POST /api/contracts/jump for `proj` with `b = { path, prs }`. Sync from the card check to the write,
 * so two Confirms cannot both write. Returns null for a path that is not watched, 'bad prs' for a bad `prs`,
 * `{ ok: false, output }` when the card does not allow a jump, else `{ ok: true, slug, file, output }`.
 */
const jumpConfirm = (proj, b) => {
  const subPath = String(b.path || '');
  if (!proj.watchSubmodules.includes(subPath)) return null;
  const raw = b.prs;
  if (!Array.isArray(raw) || raw.length > 50 || !raw.every((n) => Number.isInteger(n) && n >= 1 && n <= 9999999)) return 'bad prs';
  const prs = [...new Set(raw)].sort((x, y) => x - y);
  const card = jumpCard(proj, subPath);
  if (card.state === 'unchecked') return { ok: false, output: 'Not checked yet. The watcher checks once a minute.' };
  if (card.state === 'error') return { ok: false, output: 'Cannot jump: ' + card.error };
  if (card.state === 'diverged') return { ok: false, output: 'The pin is ahead of origin/' + card.branch + ' or on another line. No jump is offered.' };
  if (card.state === 'blocked') {
    const bl = card.blockers[0];
    return { ok: false, output: bl.slug ? 'A jump plan is on its way: ' + bl.slug + '. Archive it to get a new recommendation.'
      : 'Cannot read the open PRs of this repo: ' + bl.error + '. No jump is offered until they can be read.' };
  }
  if (!card.base) return { ok: false, output: 'no BASE_BRANCH in auto-pipeline.sh' };
  if (path.resolve(proj.plansDir) !== path.join(proj.root, '.plans'))
    return { ok: false, output: 'A jump plan must go into ' + onboarding.tilde(path.join(proj.root, '.plans')) + '/: the launcher reads only that folder on origin/' + card.base + '.' };
  const bad = prs.find((n) => !card.recommended.some((p) => p.number === n));
  if (bad !== undefined) return { ok: false, output: 'PR #' + bad + ' is not an open, non-draft PR of ' + (card.upstream || 'the upstream') + ' on ' + card.branch + '.' };
  if (!prs.length && !card.behind) return { ok: false, output: 'Nothing to jump: the pin is not behind origin/' + card.branch + '.' };
  const now = new Date();
  const slug = jumpSlug(subPath, planStamp(now));
  const date = planStamp(now).replace(/^(\d{4})(\d\d)(\d\d)-.*$/, '$1-$2-$3');
  const text = jumpPlanText({ subPath, branch: card.branch, base: card.base, upstream: card.upstream, prs, pin: card.pin, tip: card.tip, date });
  const file = path.join(proj.plansDir, slug + '.md');
  try {
    mkdirSync(proj.plansDir, { recursive: true });
    writeFileSync(file, text, { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') return { ok: false, output: 'A plan with this name exists. Try again in one second.' };
    return { ok: false, output: 'Cannot write ' + onboarding.tilde(file) + ': ' + ((e && e.code) || 'unknown') };
  }
  // the trust record of the server's own text (plan 3e D6), only after the write: a refused write (a plan with this
  // name exists) must not replace the record of that plan. A failed save only costs the exception
  try { saveJumpTrust(proj, slug, createHash('sha256').update(text).digest('hex')); } catch (e) {
    console.log('contracts jump ' + proj.name + ': cannot save the jump plan record (' + redact(String((e && e.code) || (e && e.message) || e)) + ')');
  }
  const output = [
    'Wrote ' + path.relative(proj.root, file) + '. ' + (prs.length && card.upstream
      ? 'It starts by itself when ' + prs.map((n) => '#' + n).join(', ') + (prs.length === 1 ? ' is' : ' are') + ' merged.'
      : 'Launch it by hand after the push.'),
    'Push it to origin/' + card.base + ' first, in ' + onboarding.tilde(proj.root) + ', on branch ' + card.base + ':',
    jumpPushText(proj, card.base, file, subPath),
  ].join('\n');
  return { ok: true, slug, file: onboarding.tilde(file), output };
};
const archivePlan = async (proj, slug) => {
  const live = proj.hasPipeline ? await pipelineLive(proj, slug) : genericRunInfo(proj, slug).live;
  if (live) return { ok: false, output: 'A session for this plan is still running.' };
  if (proj.hasPipeline && existsSync(worktreeOf(proj, slug)))
    return { ok: false, output: 'Worktree still exists — run Clean up first, then archive.' };
  const src = path.join(proj.plansDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Plan file not found.' };
  mkdirSync(proj.doneDir, { recursive: true });
  renameSync(src, path.join(proj.doneDir, slug + '.md'));
  return { ok: true, output: `Moved to ${path.join(proj.doneDir, slug + '.md')} — commit the move if the folder is tracked.` };
};
const unarchivePlan = (proj, slug) => {
  const src = path.join(proj.doneDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Archived plan not found.' };
  const dst = path.join(proj.plansDir, slug + '.md');
  if (existsSync(dst)) return { ok: false, output: 'An active plan with this name already exists.' };
  renameSync(src, dst);
  return { ok: true, output: 'Moved back to active plans.' };
};

// ---------- pull requests (gh CLI) ----------

// A plan's PR is the newest one on its pipeline branch, auto/<slug>. One `gh pr list`
// per project, at most once a minute and never on the 5s poll's critical path:
// /api/state serves what is cached and the refresh lands on a later tick.
const PR_TTL = 60000;
const prLists = {}; // root -> { at, byBranch, loading }
const gh = (proj, args, input) =>
  new Promise((resolve) => {
    const child = execFile('gh', args, { cwd: proj.root, env: ENV, timeout: 30000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => resolve(err
        ? { ok: false, output: String(stderr || err.message).trim() || 'gh failed' }
        : { ok: true, out: stdout }));
    if (input != null) child.stdin.end(input);
  });
const ghProblem = (out) => /ENOENT/.test(out) ? 'gh is not installed'
  : /auth login|not logged/i.test(out) ? 'gh is not logged in' : out.split('\n')[0].slice(0, 160);
// The REST API, not `gh pr list`/`gh pr diff`: those use GraphQL, and when GitHub refuses
// GraphQL for the account (other tools and agents share it) the PR tabs went blank.
// The newest 200 PRs, newest first, in the shape `gh pr list --json` gave.
const PR_JQ = '[.[] | {number, title, url: .html_url, isDraft: .draft, headRefName: .head.ref, headRefOid: .head.sha,' +
  ' baseRefName: .base.ref, baseRefOid: .base.sha, mergedAt: .merged_at, createdAt: .created_at, closedAt: .closed_at,' +
  ' state: (if .merged_at then "MERGED" elif .state == "open" then "OPEN" else "CLOSED" end)}]';
const listPrs = async (proj) => {
  const all = [];
  for (const page of [1, 2]) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=all&sort=created&direction=desc&per_page=100&page=' + page, '--jq', PR_JQ]);
    if (!r.ok) return r;
    const rows = JSON.parse(r.out);
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return { ok: true, prs: all };
};
// PR_JQ plus the repos of the head and the base: the PR update after a merge leaves out fork PRs
const OPEN_PR_JQ = PR_JQ.replace(/\}\]$/, ', headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}]');
/**
 * Reads every open PR on `base` (up to 10 pages of 100) for the PR update after a merge. Returns `{ ok: true, prs }`
 * only when every page was read and the last page was not full, else `{ ok: false, output }`.
 */
const listOpenPrs = async (proj, base) => {
  const prs = [];
  for (let p = 1; p <= 10; p++) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=open&base=' + encodeURIComponent(base) + '&per_page=100&page=' + p,
      '--jq', OPEN_PR_JQ]);
    if (!r.ok) return { ok: false, output: ghProblem(r.output) };
    let rows;
    try { rows = JSON.parse(r.out); } catch { rows = null; }
    if (!Array.isArray(rows)) return { ok: false, output: 'gh gave no PR data' };
    prs.push(...rows);
    if (rows.length < 100) return { ok: true, prs };
  }
  return { ok: false, output: 'more than 1000 open PRs' };
};
const refreshPrList = (proj) => {
  const c = prLists[proj.root] = prLists[proj.root] || { at: 0, byBranch: {} };
  if (c.loading) return c.loading;
  return c.loading = listPrs(proj).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    // byBranch: the plans' auto/ branches; allByBranch: every branch, for the worktrees section
    const byBranch = {}, allByBranch = {};
    if (r.ok) for (const p of r.prs) {   // newest first: keep the first PR per branch
      if (allByBranch[p.headRefName]) continue;
      const pr = allByBranch[p.headRefName] = { number: p.number, state: p.state, isDraft: p.isDraft, title: p.title,
        url: p.url, head: p.headRefOid, base: p.baseRefName, baseSha: p.baseRefOid, mergedAt: p.mergedAt || null,
        createdAt: p.createdAt || null };
      if (p.headRefName.startsWith('auto/')) byBranch[p.headRefName] = pr;
    }
    // flow: every listed PR, for the PR flow of Insights (the times only, no titles or branches)
    const flow = r.ok ? r.prs.map((p) => ({ state: p.state, createdAt: p.createdAt || null, closedAt: p.closedAt || null })) : c.flow || [];
    Object.assign(c, { at: Date.now(), flow, byBranch: r.ok ? byBranch : c.byBranch,
      allByBranch: r.ok ? allByBranch : c.allByBranch || {}, loading: null,
      error: r.ok ? '' : ghProblem(r.output) });
  });
};
const prsFor = (proj) => {
  const c = prLists[proj.root];
  if (!c || Date.now() - c.at > PR_TTL) refreshPrList(proj);
  return (c && c.byBranch) || {};
};
// the PR of a chat's run is open by a fresh, good read of the PR list (run-rules.mjs prOpenForGrant).
// prsFor() starts a new read only after PR_TTL, and the read takes a few seconds: a list up to
// 2 × PR_TTL old still counts, so a chat that starts during that read gets the rules too
const prOpenNow = (proj, slug) => { prsFor(proj); return prOpenForGrant(prLists[proj.root], slug, Date.now(), 2 * PR_TTL); };

// ---------- needs-triage issues (gh CLI) ----------
// A pipeline run that cannot tell which repo has a defect opens an issue in its own repo with the labels
// from-pipeline and needs-triage. The checklist shows them in "Needs you now", the watcher notifies each new one.
// Only projects with a group and a GitHub remote are read. Guide: docs/plans-dashboard.md, "Groups and the checklist".

/** The cache of the open needs-triage issues: lower-case repo -> { at, items, full, error, loading }. */
const triageLists = {};
/** The jq filter of the triage read: the issues (not the PRs) of one page, and `full` when the page has 100 rows. */
const TRIAGE_JQ = '{full: (length == 100), items: [.[] | select(.pull_request | not) | {number, title, url: .html_url, createdAt: .created_at}]}';
/** Reads the open issues of `proj`'s repo with both labels. Returns { ok: true, items, full } or { ok: false, output }. */
const listTriage = async (proj) => {
  const r = await gh(proj, ['api', 'repos/{owner}/{repo}/issues?labels=from-pipeline,needs-triage&state=open&per_page=100', '--jq', TRIAGE_JQ]);
  if (!r.ok) return r;
  try {
    const v = JSON.parse(r.out);
    if (!v || !Array.isArray(v.items)) return { ok: false, output: 'gh gave no issue list' };
    return { ok: true, items: v.items, full: !!v.full };
  } catch { return { ok: false, output: 'gh gave no issue list' }; }
};
/** Reads the triage issues of `proj`'s repo into triageLists, one read at a time per repo. A failed read keeps the old items. */
const refreshTriage = (proj) => {
  const key = repoOf(proj.issuesUrl).toLowerCase();
  const c = triageLists[key] = triageLists[key] || { at: 0, items: [], full: false, error: '' };
  if (c.loading) return c.loading;
  return c.loading = listTriage(proj).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    Object.assign(c, { at: Date.now(), items: r.ok ? r.items : c.items || [], full: r.ok ? r.full : !!c.full,
      error: r.ok ? '' : ghProblem(r.output), loading: null });
  });
};
/**
 * Gives the cached { items, full, error } of the triage issues of `proj`'s repo, and starts a read when the cache is
 * missing or older than PR_TTL. A project without a group or a GitHub remote gives no items and makes no call.
 */
const triageFor = (proj) => {
  if (!proj.group || !repoOf(proj.issuesUrl)) return { items: [], full: false, error: '' };
  const c = triageLists[repoOf(proj.issuesUrl).toLowerCase()];
  if (!c || Date.now() - c.at > PR_TTL) refreshTriage(proj);
  return c ? { items: c.items || [], full: !!c.full, error: c.error || '' } : { items: [], full: false, error: '' };
};
/**
 * Tells if `proj` is the project that reads the triage issues of its repo: it has a group and a GitHub remote,
 * and it is the first item of `projects` with a group and the same (lower-case) repo.
 */
const triageReader = (proj, projects) => {
  const repo = proj.group && repoOf(proj.issuesUrl);
  if (!repo) return false;
  const first = projects.find((p) => p.group && (repoOf(p.issuesUrl) || '').toLowerCase() === repo.toLowerCase());
  return !!first && first.name === proj.name;
};

// ---------- PO questions (gh CLI) ----------
// The finish step of a "to PR" run posts each product question as a comment on the plan's ticket, with the marker
// `<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->`; the PO answers with `<n>A` or `<n>B`.
// Only the watcher reads the comments (watchProject() step 2b); the checklist shows the cache.
// Pure helpers: questions.mjs. Guide: docs/plans-dashboard.md, "Groups and the checklist".

/** The jq filter of the comment read: one JSON line per comment, the whole body (never cut). */
const QUESTION_JQ = '.[] | {id, body: (.body // ""), user: .user.login, association: .author_association, createdAt: .created_at, url: .html_url}';
/** The cache of the ticket comments: ticket key -> { at, rows, error, loading }; `rows` are the rows of the last good read. */
const questionLists = {};
/**
 * Reads every comment of the ticket `t` ({ repo, number }) in `proj`'s folder. Returns { ok: true, rows } (oldest first)
 * or { ok: false, output }. A line that is not a JSON object with a string `body` fails the whole read.
 */
const listQuestions = async (proj, t) => {
  const r = await gh(proj, ['api', 'repos/' + t.repo + '/issues/' + t.number + '/comments?per_page=100', '--paginate', '--jq', QUESTION_JQ]);
  if (!r.ok) return r;
  const rows = [];
  for (const line of r.out.split('\n')) {
    if (!line.trim()) continue;
    let v;
    try { v = JSON.parse(line); } catch { return { ok: false, output: 'gh gave a bad comment list' }; }
    if (!v || typeof v !== 'object' || typeof v.body !== 'string') return { ok: false, output: 'gh gave a bad comment list' };
    rows.push(v);
  }
  rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || (+a.id || 0) - (+b.id || 0));
  return { ok: true, rows };
};
/** Reads the comments of the ticket `t` into questionLists, one read at a time per ticket. A failed read keeps the old rows. */
const refreshQuestions = (proj, t) => {
  const c = questionLists[t.key] = questionLists[t.key] || { at: 0, rows: null, error: '' };
  if (c.loading) return c.loading;
  return c.loading = listQuestions(proj, t).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    Object.assign(c, { at: Date.now(), rows: r.ok ? r.rows : c.rows || null, error: r.ok ? '' : ghProblem(r.output), loading: null });
  });
};
/**
 * Gives the cached { items, error, at } of the ticket `t`, made from the cached rows with the trusted logins `trusted`.
 * It never starts a read: only the watcher reads.
 */
const questionsFor = (t, trusted) => {
  const c = questionLists[t.key];
  if (!c) return { items: [], error: '', at: 0 };
  return { items: ticketQuestions(c.rows || [], { key: t.key, url: t.url }, trusted), error: c.error || '', at: c.at };
};
/**
 * Gives the `questions` field of GET /api/ledger for `group`: the PO questions on the tickets of the plans of
 * `stateProjects` (the /api/state project objects of the group), from the cache, in the checklist order, with the
 * read errors, `full` (a project has more tickets than QUESTION_TICKETS_MAX), a note and the trusted logins.
 */
const questionsState = (group, stateProjects) => {
  const trusted = ledger.loadQuestionSettings(group).trustedLogins;
  const items = [], errors = [], seen = new Set(), seenErr = new Set();
  let full = false;
  for (const p of stateProjects) {
    const reads = ticketsToRead(p.name, p.issuesUrl, p.plans || [], Date.now(), QUESTION_KEEP_MS);
    full ||= reads.length > QUESTION_TICKETS_MAX;
    for (const t of reads.slice(0, QUESTION_TICKETS_MAX)) {
      const c = questionsFor(t, trusted);
      for (const q of planQuestions(c.items, t, p.name)) {
        if (seen.has(q.id)) continue;
        seen.add(q.id);
        items.push(q);
      }
      // one cache per ticket: a ticket that two projects of the group name shows its read error once (as triage does per repo)
      if (c.error && !seenErr.has(t.key)) { seenErr.add(t.key); errors.push({ project: p.name, ticket: t.key, error: c.error }); }
    }
  }
  const note = items.length ? ''
    : !(WATCH_MS > 0) || !holdsLock() ? 'The watcher reads the PO questions; it does not run in this dashboard.'
      : 'No PO questions on the tickets of this group yet.';
  return { source: 'github-comments', items: sortQuestions(items), errors, full, note, trusted };
};

// ---------- worktrees outside the plan pipeline ----------
// A Claude Code session can make its own worktree (EnterWorktree, claude --worktree), work
// there and open a PR on any branch. No plan names it, so the plan list never showed it. This
// lists every worktree of the repo except the main checkout and the pipeline's auto/ runs (those
// are plans already), with its PR and the sessions that worked in it. Such a session usually
// runs with the repo root as its cwd and only moves into the worktree, so its transcript is in
// the root's transcript dir: every event carries the cwd, and a session belongs to each
// worktree it had as its cwd. Served from a cache like the PR list: the 5s poll never waits for git.
const WT_TTL = 15000;
const WT_SESSION_DAYS = 14;        // older transcripts are not read
const WT_WORKING_MS = 2 * 60 * 1000;   // a transcript written this recently: the agent is working
const wtLists = {};   // root -> { at, list, loading }
const wtSlug = (name) => 'wt.' + name;
// the cwds a transcript had, read on from where the last read stopped (a live one grows each second)
const transcriptCwds = {};   // file -> { size, cwds: Set, rest }
const cwdsOf = (file, size) => {
  const t = transcriptCwds[file] = transcriptCwds[file] && transcriptCwds[file].size <= size
    ? transcriptCwds[file] : { size: 0, cwds: new Set(), rest: '' };
  if (t.size === size) return t.cwds;
  let fd;
  try {
    fd = openSync(file, 'r');
    const buf = Buffer.alloc(size - t.size);
    readSync(fd, buf, 0, buf.length, t.size);
    const text = t.rest + buf.toString('utf8');
    const cut = text.lastIndexOf('\n') + 1;   // a half-written last line is read next time
    for (const m of text.slice(0, cut).matchAll(/"cwd":"((?:[^"\\]|\\.)*)"/g)) t.cwds.add(JSON.parse('"' + m[1] + '"'));
    t.rest = text.slice(cut);
    t.size = size;
  } catch {} finally { if (fd != null) try { closeSync(fd); } catch {} }
  return t.cwds;
};
// session id -> { id, mtime, dir (where claude --resume finds it) } for each worktree path
const worktreeSessions = (root, paths) => {
  const out = Object.fromEntries(paths.map((p) => [p, []]));
  const since = Date.now() - WT_SESSION_DAYS * 86400000;
  for (const cwd of [root, ...paths]) {
    const dir = transcriptDirFor(cwd);
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
    for (const f of files) {
      let st;
      try { st = statSync(path.join(dir, f)); } catch { continue; }
      if (st.mtimeMs < since) continue;
      const cwds = cwdsOf(path.join(dir, f), st.size);
      for (const p of paths)
        if ([...cwds].some((c) => c === p || c.startsWith(p + path.sep)))
          out[p].push({ id: f.replace(/\.jsonl$/, ''), mtime: st.mtimeMs, dir: cwd });
    }
  }
  for (const p of paths) out[p].sort((a, b) => a.mtime - b.mtime);
  return out;
};
const parseWorktrees = (out) => out.split('\n\n').map((block) => {
  const w = {};
  for (const line of block.split('\n')) {
    const [k, ...v] = line.split(' ');
    if (k) w[k] = v.join(' ') || true;
  }
  return w;
}).filter((w) => w.worktree);
// a plan's run worktree whose branch is no longer auto/<slug>: the plan's card shows it already
const planRunWorktree = (proj, wtPath) => {
  const name = path.basename(wtPath);
  return [proj.worktrees, proj.legacyWorktrees].includes(path.dirname(wtPath))
    && [proj.plansDir, proj.doneDir].some((d) => existsSync(path.join(d, name + '.md')));
};
const refreshWorktrees = (proj) => {
  const c = wtLists[proj.root] = wtLists[proj.root] || { at: 0, list: [] };
  if (c.loading) return c.loading;
  return c.loading = (async () => {
    const r = await gitRaw(proj.root, ['worktree', 'list', '--porcelain']);
    if (!r.ok) return Object.assign(c, { at: Date.now(), loading: null });
    // git can print another form of the path than proj.stateDir (a symlink in it): compare real paths
    const realpathOr = (p) => { try { return realpathSync(p); } catch { return p; } };
    const updDir = realpathOr(PR_UPDATE_DIR(proj)) + path.sep;
    const wts = parseWorktrees(r.out).slice(1)   // the first one is the main checkout
      .map((w) => ({ path: w.worktree, head: w.HEAD || '', branch: typeof w.branch === 'string' ? w.branch.replace(/^refs\/heads\//, '') : '' }))
      .filter((w) => !w.branch.startsWith('auto/') && existsSync(w.path) && !planRunWorktree(proj, w.path)
        // the temporary worktrees of the PR update after a merge
        && !realpathOr(w.path).startsWith(updDir));
    const sessions = worktreeSessions(proj.root, wts.map((w) => w.path));
    const list = await Promise.all(wts.map(async (w) => {
      const [log, st] = await Promise.all([gitRaw(w.path, ['log', '-1', '--format=%s%x00%cI']),
        gitRaw(w.path, ['status', '--porcelain'])]);
      const [subject = '', committedAt = ''] = log.ok ? log.out.trim().split('\0') : [];
      const ss = sessions[w.path];
      const last = ss.at(-1);
      return { name: path.basename(w.path), path: w.path, branch: w.branch, head: w.head, subject, committedAt,
        dirty: st.ok ? st.out.split('\n').filter(Boolean).length : 0,
        sessions: ss.map((s) => ({ ...s, dir: onboarding.tilde(s.dir) })),
        agent: !last ? null : Date.now() - last.mtime < WT_WORKING_MS ? 'working' : 'idle',
        lastActive: last ? new Date(last.mtime).toISOString() : null };
    }));
    Object.assign(c, { at: Date.now(), list, loading: null });
  })();
};
const worktreesFor = (proj) => {
  const c = wtLists[proj.root];
  if (!c || Date.now() - c.at > WT_TTL) refreshWorktrees(proj);
  const prs = (prLists[proj.root] || {}).allByBranch || {};
  return ((c && c.list) || []).map((w) => ({ ...w, slug: wtSlug(w.name), pr: (w.branch && prs[w.branch]) || null }));
};
// a worktree item's slug ("wt.<name>") -> that worktree; a plan that names its own branch ->
// the worktree on that branch, so its PR tab, push and chat work in it; else null
const extWorktree = (proj, slug) => {
  const s = String(slug || '');
  if (s.startsWith('wt.')) return worktreesFor(proj).find((w) => w.slug === s) || null;
  const b = ownBranch(proj, s);
  return b ? worktreesFor(proj).find((w) => w.branch === b) || null : null;
};
// After a merge, bring the main checkout (never a worktree) up to date, so the merged plan
// shows in done/ and the local code matches. Fast-forward only, and only on the base branch.
const gitIn = (root, args) =>
  new Promise((resolve) => execFile('git', ['-C', root, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0' }, timeout: 120000 }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || '').trim(), err: String(stderr || (err && err.message) || '').trim() })));
const pullRoot = async (proj, base) => {
  const where = onboarding.tilde(proj.root);
  // a dash push holds the root (plan 3e D8): no git call; the next push fast-forwards local <base> itself
  const held = dashPush.busyOf(proj.root);
  if (held.push) return 'Not pulled: a plan push runs in ' + where + '. Pull by hand.';
  dashPush.busySet(proj.root, { ...held, pulls: held.pulls + 1 });
  try { return await pullRootNow(proj, base, where); } finally {
    const now = dashPush.busyOf(proj.root);
    dashPush.busySet(proj.root, { ...now, pulls: Math.max(0, now.pulls - 1) });
  }
};
// the git part of pullRoot(), while the root counts this pull
const pullRootNow = async (proj, base, where) => {
  const br = await gitIn(proj.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!br.ok) return 'Not pulled: ' + where + ' is not a git repository.';
  if (!base || br.out !== base)
    return 'Not pulled: ' + where + ' is on ' + br.out + ', not ' + (base || 'the base branch') + '. Pull by hand.';
  const r = await gitIn(proj.root, ['pull', '--ff-only']);
  if (!r.ok) {
    // stderr also holds fetch progress and hints: keep git's own reason
    const lines = r.err.split('\n'), why = lines.filter((l) => /^(fatal|error):/.test(l));
    return 'Not pulled: git pull --ff-only failed in ' + where + ': ' + (why.length ? why : lines.slice(-1)).join(' ') + ' Pull by hand.';
  }
  return 'Pulled ' + base + ' in ' + where + (/Already up to date/i.test(r.out) ? ' (it was already up to date).' : '.');
};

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
const notifyMac = (...args) => watcherNotify.notifyMac(...args);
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
const CTX = Object.freeze({ lockState, QUEUE_MS, QUESTION_KEEP_MS, QUESTION_TICKETS_MAX, ORDER_FILE, waitStatus, launchedNow, readUpdatedPrs, prEvents, prMap, repoOf, triageReader, triageLists, triageEvents, ticketsToRead, questionLists, pickStale, refreshQuestions, planQuestions, questionsFor, answerEvents, runTicketEvents, outcomeEvents, existsSync, path, readFileSync, parseWaitsFor, once, GO_CONDITION, sameConditions, checkCondition, checkWatchedSubs, checkUpgradeStale, hasMasterMarker, ownerQuestions, ticketKey, byOrder, slotOrder, canAutoLaunch, firstBlocker, autoMode, updateQueuedPrs, pruneOrder, tickPicks, refreshTriage, syncLedger, fullState, watchFile, unlinkSync, get startReady() { return startReady; }, set startReady(value) { startReady = value; }, fleetNow: () => fleet, PR_UPDATE_DIR, SHA, ensureOwnCommand: () => watcherNotify.ensureOwnCommand(), launchNow: () => launch, isRunning, listOpenPrs, saveWatch, notifyParts, selQuery, PR_JQ, planBranch, planBase, WATCH_LOCK, pidAlive, get planSessions() { return chat.planSessions; }, get followVscodeCopy() { return chat.followVscodeCopy; }, get defaultSession() { return chat.defaultSession; }, chatLandSeq: () => chatSession.chatLandSeq(), chatLanded: (...args) => chatSession.chatLanded(...args), get CHAT_IMG_TYPES() { return chatActions.CHAT_IMG_TYPES; }, REG_FILE, COLLECT_REPO, expand, loadRegistry, saveRegistry, resolveProject, cleanEntry, json, planPost, safeName, projByName, allProjects, loadJson, tilde: (...args) => onboarding.tilde(...args), HOME, CENTRAL, DASH_REPO, ENV, get WAVE_TEMPLATES() { return onboarding.WAVE_TEMPLATES; }, loadMeta, saveMeta, get loadChat() { return chat.loadChat; }, get saveChat() { return chat.saveChat; }, chatMessage: (...args) => chatActions.chatMessage(...args), archivePlan, ownRepo, ownsWatcher, holdsLock, fence, bootstrapStatus: (...args) => onboarding.bootstrapStatus(...args), bootstrapStatusFresh: (...args) => onboarding.bootstrapStatusFresh(...args), bootstrapRunOf: (...args) => onboarding.bootstrapRunOf(...args), bootstrapUpgrade: (...args) => onboarding.bootstrapUpgrade(...args), get bootstrapCache() { return onboarding.bootstrapCache; }, startBootstrapCollect: (...args) => onboarding.startBootstrapCollect(...args), prLists, addEvents, notifyMac,
  WATCH_MS, psCommand, pidGone: (...args) => onboarding.pidGone(...args), openInVsCode: (...args) => onboarding.openInVsCode(...args),
  groupChatProj: (...args) => ledger.groupChatProj(...args), groupProjects: (...args) => ledger.groupProjects(...args), groupState, STALE_RUN_MS, conductorSoon: (...args) => conductor.conductorSoon(...args), fileState: (...args) => ledger.fileState(...args), openFolderInVsCode: (...args) => onboarding.openFolderInVsCode(...args), canNotify, mutedNow, eventsFile,
  gh, ghProblem, PR_TTL, refreshPrList, prsFor, issuesUrlFor, buttonMerged, pullRoot, loadConductor: (...args) => ledger.loadConductor(...args), sprintsLoad: (group) => sprints.load(group),
  saveQuestionSettings: (...args) => ledger.saveQuestionSettings(...args), gitRaw, localLocks, extWorktree, worktreeOf, pipelineBase, get chats() { return chat.chats; }, get parkedWorking() { return chat.parkedWorking; }, pipelineLive, prUpdateHeld,
  text, chatEnd: (...args) => chatActions.chatEnd(...args), relatedEnv: (...args) => ledger.relatedEnv(...args), pipelineModes, pipelineRunInfo, genericRunInfo, loadRuns, saveRuns, runExitFile, runReportFile, loadSummaries,
  saveSummaries, listPlans, invalidateState, takeLock, LOST_LOCK, queueOn, TEST_TICK, GAP_MS, PENDING_MS, PR_UPDATE_BUSY, logHistory,
  LEAD_SLUGS, LEAD_SLUG, conductorSettings, saveConductor: (...args) => ledger.saveConductor(...args), leadChatsSetMode: (...args) => conductor.leadChatsSetMode(...args), conductorPush: (...args) => dashPush.conductorPush(...args),
  triageFor, questionsState, jumpCards, sprintsState: (group, st) => sprints.state(group, st), chatContext: (...args) => chatSession.chatContext(...args), askFile: (...args) => conductor.askFile(...args), get chatFile() { return chat.chatFile; }, waitView: (...args) => chatActions.waitView(...args), waitWhat: (...args) => chatActions.waitWhat(...args), ASK_BUTTONS, goList: (...args) => conductor.goList(...args),
  upgradeSession: (...args) => onboarding.upgradeSession(...args), transcriptDirFor, sessionsIn, sessionIdsInLog, redact, chatAttach: (...args) => chatSession.chatAttach(...args), chatEmit: (...args) => chatSession.chatEmit(...args), historyNow: () => history, ledgerNow: () => ledger, sprintsNow: () => sprints, PORT, applyModeModel: (...args) => chatSession.applyModeModel(...args), chatContextRefresh: (...args) => chatSession.chatContextRefresh(...args), chatEmitState: (...args) => chatSession.chatEmitState(...args), chatRestart: (...args) => chatActions.chatRestart(...args), gitCommonDir, gitIn, jumpPlanTrusted, loadWatch, savedModeModel: (...args) => chatSession.savedModeModel(...args), writeJsonFile, loadOrder, startReadyNow: () => startReady, conductorNow: () => conductor, prOpenNow, chatNow: () => chat, chatSessionNow: () => chatSession, usageNow: () => usage, chatState: (...args) => chatActions.chatState(...args), noteAsk, get PROJECT_CHAT() { return projectChat.PROJECT_CHAT; }, pngBytes: (...args) => pngBytes(...args), copyDir: () => COPY_DIR, clipboardImageJxa: () => CLIPBOARD_IMAGE_JXA });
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
const ctxErrs = [...contextProblems(CTX, WATCHER_NEEDS, 'watcher'), ...contextProblems(CTX, WATCHER_PR_UPDATE_NEEDS, 'watcher-pr-update'), ...contextProblems(CTX, WATCHER_CONDITIONS_NEEDS, 'watcher-conditions'), ...contextProblems(CTX, WATCHER_NOTIFY_NEEDS, 'watcher-notify'), ...contextProblems(CTX, LEDGER_NEEDS, 'ledger'), ...contextProblems(CTX, SCOUT_NEEDS, 'scout'), ...contextProblems(CTX, FLEET_NEEDS, 'fleet'), ...contextProblems(CTX, SPRINTS_NEEDS, 'sprints'),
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
  ...watcher.routes,
  ...watcherPrUpdate.routes,
  ...watcherConditions.routes,
  ...watcherNotify.routes,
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
  if (changes) { invalidateState(); insightsCache = null; }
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
    if (changes) { invalidateState(); insightsCache = null; }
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
