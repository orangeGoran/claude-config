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
import net from 'node:net';
import { EventEmitter } from 'node:events';
import {
  readFileSync, readdirSync, existsSync, openSync, mkdirSync, unlinkSync,
  writeFileSync, renameSync, statSync, fstatSync, closeSync, readSync, realpathSync, appendFileSync, linkSync, rmSync,
} from 'node:fs';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { OTHER, inlineHtml, findIssues, readMeta } from '../../scripts/artifact-copies.mjs';
import { olderVersions } from '../../scripts/page-versions.mjs';
import { plistScript } from './restart.mjs';
import { parseWaitsFor, prMap, prEvents, outcomeEvents, runningCount, canAutoLaunch, capLines, redact, sameConditions, upgradeStale, statMemo } from './watch.mjs';
import { chatRules, localRepos, permissionArgs, prOpenForGrant, CHAT_RULES_RE } from './run-rules.mjs';
import { gateCheck, parseMemoryFree, queueOrder, itemAction, dropReason } from './launch-gate.mjs';
import { safeGroup, parseTickets, buildChain, groupSummary, ledgerTemplate, repoOf, relatedRepos, triageEvents, ticketKey, planRows, leadPlanRequest } from './groups.mjs';
import { ticketsToRead, ticketQuestions, planQuestions, answerEvents, sortQuestions, pickStale, tickPicks, questionSettings, checkLogins } from './questions.mjs';
import {
  safeSprintName, parseSprintLine, parseTime, parseSprint, sprintText, setSprintStatus, setSprintHeader, addSprintTicket, sprintView, checkpointChanges,
  slotOrder, sprintOverlaps, plansSprintTicket, sprintRefKey, SPRINT_NOTE_MAX, parseRef,
} from './sprints.mjs';
import { boardArgs, boardColumns, boardItems, BOARD_ITEMS_MAX } from './board.mjs';
import { targetVersion, versionFileOf, versionFields, classifyConflicts, conflictSides, setVersion, hasVersion, prsToUpdate, worktreeVerdict, updateMessage, stopHint, prUpdateView } from './pr-update.mjs';
import { planParent, planTodo, kidCounts } from './plan-tree.mjs';
import { findRoute, routeProblems } from './router.mjs';
import {
  CONDUCTOR_SLUG, MESSAGE_MAX, FAILS_TO_PAUSE, SAVE_NOTES_TEXT, LEAD_SLUG, LEAD_SLUGS, GO_CONDITION, ROUNDS_MIN, ROUNDS_MAX, FRESH_AT_MIN, FRESH_AT_MAX,
  conductorSettings, needsFresh, batchText, introText, readLines, moveLines, addNote, noteRecover, writeIfUnchanged,
  leadIntroText, ownerDecisions, ownerQuestions, validRounds, validBoard, createdTickets, conductorSkips,
} from './conductor.mjs';
import { parseSubPaths, launcherBase, submoduleBranch, repoKey, parseJumpLine, jumpPathPart, jumpSlug, planStamp, recommendJump, jumpPlanText } from './contracts-jump.mjs';
import { NOTIFIERS, SHIPYARD_NOTIFIER, notifyFirst } from '../scout/scout.mjs';
import { shellHash } from '../plans-mac/build.mjs';
import { syncLedger, LEDGER, readLedger, planCounts, planStamps, insightsRuns, runMinutes, CHAT_LEDGER, chatTurnLine, appendChatTurn, insightsChats } from './insights.mjs';
import { prImageTarget, attachmentUrl, imageType, readImage, imageCache, PR_IMAGE_MAX, PR_IMAGE_CACHE_MAX } from './pr-images.mjs';
import { QA_ICON, QA_ICON_URI } from '../../skills/browser-usability-test/scripts/qa-icon.mjs';
import { pendingWaves, readWave, wavesDir } from '../../skills/bootstrap-project/scripts/waves.mjs';
import { templatesHash, baseBranch } from '../../skills/bootstrap-project/scripts/render.mjs';
import { WAVES_KEPT, memberState, newWave, stepWave, fleetRows } from './fleet.mjs';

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
  DASH_LOAD_FILE=<f>  test hook: a JSON file { load, cores, memFree } that the
                      launch gate reads instead of the real CPU load and memory
  DASH_TEST_TICK=1    test hook: the watcher tick and the queue check run no timer
                      (▶ Launch, a check during a check and the gap retry still check
                      the line); POST /api/test/tick runs one watcher tick and one
                      queue check
  DASH_TEST_QUEUE_DELAY_MS=<n>
                      test hook (only with DASH_TEST_TICK=1): each queue check, after
                      it started the plans of the line, logs launch queue: test delay
                      and waits n ms (only when n > 0)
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

// ---------- registry ----------

const loadRegistry = () => {
  const reg = loadJson(REG_FILE, null);
  return reg && Array.isArray(reg.projects) ? reg.projects : [];
};
const saveRegistry = (projs) =>
  writeFileSync(REG_FILE, JSON.stringify({ projects: projs }, null, 2) + '\n');

const issuesCache = {};
const issuesUrlFor = (root) => {
  if (!(root in issuesCache)) {
    try {
      const out = execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'],
        { timeout: 5000 }).toString();
      const m = out.trim().match(/github\.com[:/]([^/]+\/[^/\s]+?)(?:\.git)?$/);
      issuesCache[root] = m ? `https://github.com/${m[1]}/issues/` : '';
    } catch { issuesCache[root] = ''; }
  }
  return issuesCache[root];
};

// resolve one registry entry into full per-project config (paths, flavor, state files)
const resolveProject = (p) => {
  const root = expand(p.root);
  const plansDir = expand(p.plansDir) || path.join(root, '.plans');
  const stateDir = path.join(CENTRAL, 'state', p.name);
  const autoRunsDir = path.join(plansDir, 'auto-runs');
  const pipeSummaries = path.join(autoRunsDir, 'plan-summaries.json');
  const launcherScript = path.join(root, '.claude/scripts/auto-pipeline.sh');
  return {
    name: p.name, client: p.client || 'Default', root, plansDir,
    color: /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : '', short: p.short ? String(p.short).slice(0, 12) : '',
    group: safeGroup(p.group) ? p.group.toLowerCase() : '',
    mute: p.mute === true,
    watchSubmodules: parseSubPaths(p.watchSubmodules).paths,
    autoUpdatePrs: p.autoUpdatePrs !== false,
    launchers: Array.isArray(p.launchers) ? p.launchers : [],
    hasPipeline: existsSync(launcherScript), launcherScript,
    hasLanes: existsSync(path.join(root, '.claude/scripts/plan-lanes.mjs')),
    worktrees: path.join(path.dirname(root), 'worktrees', path.basename(root)),
    legacyWorktrees: path.join(path.dirname(root), 'worktrees'),
    doneDir: expand(p.doneDir) || path.join(plansDir, 'done'),
    validDir: path.join(plansDir, '.validations'),
    autoRunsDir,
    metaFile: path.join(stateDir, 'plan-meta.json'),
    summaryFile: existsSync(pipeSummaries) ? pipeSummaries : path.join(stateDir, 'plan-summaries.json'),
    summaryStyleFile: path.join(stateDir, 'summary-style.json'),
    stateDir,
    logsDir: path.join(CENTRAL, 'logs', p.name),
    runsFile: path.join(stateDir, 'runs.json'),
    issuesUrl: issuesUrlFor(root),
  };
};
// Pipeline modes. A script that handles `--describe)` prints its own modes as JSON:
//   { "default": "pr", "modes": [ { "id": "verify", "flag": "--stop-at-verify", "label": "..." }, ... ] }
// `id` is what the report's `**Mode**:` line holds, `flag` what launch and resume pass.
// `default` (optional) is the mode a new plan starts on; without it, the first mode.
// Without it, the two modes every auto-pipeline.sh has. The script is only run when its
// text has the case, so a script that would read --describe as a plan file never sees it.
const DEFAULT_MODES = [
  { id: 'verify', flag: '--stop-at-verify', label: 'stop at verify — I review by hand', default: true },
  { id: 'commit', flag: '--full', label: 'full — through local commit' },
];
const modesCache = {}; // script path -> { key: mtime, modes }
const pipelineModes = (proj) => {
  if (!proj.hasPipeline) return [];
  let key;
  try { key = statSync(proj.launcherScript).mtimeMs; } catch { return DEFAULT_MODES; }
  const hit = modesCache[proj.launcherScript];
  if (hit && hit.key === key) return hit.modes;
  let modes = DEFAULT_MODES;
  try {
    if (/^\s*--describe\)/m.test(readFileSync(proj.launcherScript, 'utf8'))) {
      const out = execFileSync('bash', [proj.launcherScript, '--describe'],
        { cwd: proj.root, env: ENV, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
      const spec = JSON.parse(out);
      const list = (spec.modes || []).filter((m) => m && safeName(m.id)
        && /^--[a-z0-9-]+$/.test(m.flag || '') && typeof m.label === 'string');
      const def = list.some((m) => m.id === spec.default) ? spec.default : list[0]?.id;
      if (list.length) modes = list.map(({ id, flag, label }) =>
        ({ id, flag, label: label.slice(0, 80), ...(id === def ? { default: true } : {}) }));
    }
  } catch (e) { console.log(`--describe failed for ${proj.name}: ${e.message || e}`); }
  modesCache[proj.launcherScript] = { key, modes };
  return modes;
};
const allProjects = () => loadRegistry().map(resolveProject);
const projByName = (name) => allProjects().find((p) => p.name === name);

// the project's own .claude/scripts/plan-lanes.mjs: which plans can run in parallel
const runLanes = (proj) => new Promise((resolve) =>
  execFile(process.execPath, [path.join(proj.root, '.claude/scripts/plan-lanes.mjs'), '--json'],
    { cwd: proj.root, env: ENV, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve({ error: String(err) });
      try { resolve(JSON.parse(stdout)); } catch { resolve({ error: 'analyzer returned invalid JSON' }); }
    }));
// a prompt for Claude Code that adds the missing lane checkers; the dashboard reads the fields listed in it
const lanesFixPrompt = (missing, model) => [
  'Add a plan lane checker to ' + (missing.length === 1 ? 'this repo' : 'these repos') +
    ', so the plans dashboard can suggest which plans can run in parallel across all projects:',
  '',
  ...missing.map((p) => '- ' + p.name + ': ' + tilde(p.root) + ' (plans in ' + tilde(p.plansDir) + ')'),
  '',
  'In each repo, create .claude/scripts/plan-lanes.mjs. It reads every plan in the plans folder, finds the repo files each plan says it will touch, and puts plans that share files into one "lane" (they must run one after another). Plans in different lanes can run at the same time in separate worktrees.',
  model
    ? 'Read ' + tilde(path.join(model.root, '.claude/scripts/plan-lanes.mjs')) + ' first and follow it. Adapt it to each repo: its plans folder, its source layout, and its own list of shared files that many plans only append to (registrations, enums, translation files). Those files must not force plans into one lane.'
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
    minutes: runMinutes(proj.name + '/' + slug) };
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
  return !chats.has(proj.name + '/' + slug) && chatActiveIn(worktreeOf(proj, slug));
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
  if (queueOn()) try { queue = readQueue(); } catch {}
  // the PR update of each plan for the chat's status line (queue and last stop from watch.json)
  const watchNow = proj.hasPipeline && proj.autoUpdatePrs ? loadWatch(proj) : null;
  const prUpdateOf = (slug, pr) => {
    const branch = 'auto/' + slug;
    if (!watchNow || !pr || pr.state !== 'OPEN') return null;
    return prUpdateView({ pr, held: prUpdateHeld(proj, slug), queued: watchNow.prUpdates[branch], stop: watchNow.prStops[branch] });
  };
  // the dash launch go records the watcher has not started: the row shows that the plan waits for its start
  const goBy = new Map();
  if (proj.group && proj.hasPipeline) try { for (const g of await goList(proj)) goBy.set(g.slug, { at: g.at, held: g.held }); } catch {}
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
      } else ({ run, live } = genericRunInfo(proj, slug));
      let reportAt = null;
      try { reportAt = statSync(proj.hasPipeline ? path.join(proj.autoRunsDir, slug + '.md') : runReportFile(proj, slug)).mtimeMs; } catch {}
      return {
        reportAt, waits: planWaits(key, slug, content, savedWaits),
        tickets: parseTickets(content), parent: planParent(content), todo: planTodo(content), sprint: parseSprintLine(content),
        slug, file: f, key,
        title: planTitle(content) || slug,
        summary: summaries[slug] || null,
        summarizing: summarizing === key || summaryQueue.some((q) => q.key === key),
        // a launch starting now wins; a plan in line wins over an old "didn't start" of this server,
        // so a re-launch through another dashboard on the same HOME shows in line here too
        launch: live ? null : launches.get(key)?.state === 'starting' ? launches.get(key)
          : queuedLaunch(queue, key) || launches.get(key) || null,
        validations: validationRounds(proj, slug),
        run, live,
        worktree: proj.hasPipeline && existsSync(worktreeOf(proj, slug)),
        status: meta[slug]?.status || null,
        tags: meta[slug]?.tags || [],
        ...planSessions(proj, slug),
        asked: existsSync(chatFile(proj, slug)),
        chatting: !!(chats.get(key)?.busy || chats.get(key)?.bg.size),
        chatWaits: chats.get(key)?.waits.size || 0,
        pr: prOf(slug),
        prUpdate: prUpdateOf(slug, prOf(slug)),
        go: live ? null : goBy.get(slug) || null,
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
      try {
        const content = readFileSync(path.join(proj.doneDir, slug + '.md'), 'utf8');
        title = planTitle(content) || slug;
        tickets = parseTickets(content);
        parent = planParent(content);
        todo = planTodo(content);
        sprint = parseSprintLine(content);
        branches[slug] = planBranch(content);
      } catch {}
      const key = proj.name + '/' + slug;
      return {
        slug, file: slug + '.md', key, title, tickets, parent, todo, sprint,
        summary: summaries[slug] || null, summarizing: false,
        validations: validationRounds(proj, slug),
        run: null, live: false, worktree: !!proj.hasPipeline && existsSync(worktreeOf(proj, slug)), archived: true, reportAt: null, waits: null,
        status: meta[slug]?.status || null, tags: meta[slug]?.tags || [],
        ...planSessions(proj, slug),
        asked: existsSync(chatFile(proj, slug)),
        chatting: !!(chats.get(key)?.busy || chats.get(key)?.bg.size),
        chatWaits: chats.get(key)?.waits.size || 0,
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
    const health = projectHealth(proj.root, entry);
    const boot = health.checks.find((c) => c.id === 'bootstrap');
    out.push({
      name: proj.name, client: proj.client, group: proj.group, mute: proj.mute, root: proj.root, plansDir: proj.plansDir,
      color: proj.color, short: proj.short,
      hasPipeline: proj.hasPipeline, hasLanes: proj.hasLanes,
      modes: pipelineModes(proj).map(({ flag, ...m }) => m),
      launchers: proj.launchers, issuesUrl: proj.issuesUrl,
      // only a repo on GitHub can have PRs, so only there is a gh failure worth saying
      prError: proj.issuesUrl ? (prLists[proj.root] || {}).error || '' : '',
      setupLevel: health.level,
      bootstrap: boot && !boot.ok ? boot.state : '',
      // the chip copies this prompt on click, the same text the setup guide shows
      bootstrapPrompt: boot && !boot.ok ? boot.fixPrompt : '',
      // the unattended upgrade run (upgrade-run.mjs) and the hash the templates make now
      bootstrapRun: proj.root === DASH_REPO ? null : bootstrapRunOf(proj.root),
      bootstrapHash: proj.root === DASH_REPO ? null : bootstrapStatus(proj.root)?.hash ?? null,
      // the chat of the last upgrade run's Claude session (💬 on the project row)
      upgradeChat: upgradeChatOf(proj),
      // the project chats of the ⌘N sheet (archived ones too) and whether "New plan" can run here
      chats: projectChatsOf(proj),
      hasPlanSkill: hasPlanSkill(proj),
      // the lead chats that write a plan now (the "Planning now" group of the run strip)
      planning: leadPlanning(proj),
      // the template updates collector: only on the card of the collector repo
      bootstrapCollect: isCollectRepo(proj.root) ? (() => {
        const run = bootstrapCollectRunOf(proj.root);
        // resume: the last run left a branch with no `collected` line; a start publishes or finishes it
        return { wave: cachedPendingWaves()[0] || null, run, resume: run?.state !== 'running' && collectNeedsResume(run) };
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
    const sum = groupSummary(buildChain(groupProjects(g, out), now, STALE_RUN_MS));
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

// pipeline flavor: delegate to the repo's auto-pipeline.sh
const dashLog = (proj) => {
  mkdirSync(proj.autoRunsDir, { recursive: true });
  return openSync(path.join(proj.autoRunsDir, '_dashboard.log'), 'a');
};
// "<project>/<slug>" -> { state: 'starting' | 'failed', at, output }. The launcher sets up
// a worktree and runs pnpm install for each plan in turn before the run appears, so this
// is what the list shows in between. In memory only: a restart forgets it, which is fine.
const launches = new Map();
const runLauncher = (proj, args, slugs) => {
  const logFile = path.join(proj.autoRunsDir, '_dashboard.log');
  const fd = dashLog(proj);
  const from = statSync(logFile).size;
  const keys = slugs.map((s) => proj.name + '/' + s);
  for (const s of slugs) chatEnd(proj, s);
  for (const k of keys) { launches.set(k, { state: 'starting', at: Date.now() }); }
  // the other repos of the project's group, for the run's tickets (docs/plans-dashboard.md, "Groups and the checklist"),
  // and their roots, for the run's read-only git -C rules
  const child = spawn('bash', [proj.launcherScript, ...args], {
    cwd: proj.root, env: { ...ENV, DASH_RELATED_REPOS: relatedEnv(proj), DASH_LOCAL_REPOS: localRepos(proj, allProjects()).join('\n') }, detached: true, stdio: ['ignore', fd, fd],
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
  const modes = pipelineModes(proj);
  return (modes.find((m) => m.id === id) || modes.find((m) => m.default) || modes[0]).flag;
};
const launchPipeline = (proj, items) => {
  const groups = {}; // flag -> slugs
  for (const it of items) (groups[modeFlag(proj, it.mode)] ||= []).push(it.slug);
  for (const [flag, slugs] of Object.entries(groups))
    runLauncher(proj, [flag, ...slugs.map((s) => s + '.md')], slugs);
};
// The plan view preselects the mode the run was launched with (the report's `**Mode**:`
// line), so `picked` is that mode unless the user changed it. Without a pick, the line.
const resumeFlag = (proj, slug, picked) =>
  modeFlag(proj, pipelineModes(proj).some((m) => m.id === picked)
    ? picked : (pipelineRunInfo(proj, slug) || {}).mode);

// generic flavor: spawn the configured launcher command, capture log, track pid
const launchGeneric = (proj, slug, launcherIdx) => {
  const l = proj.launchers[launcherIdx];
  if (!l || !l.cmd) return { ok: false, output: 'No launcher configured for this project yet.' };
  const existing = genericRunInfo(proj, slug);
  if (existing.live) return { ok: false, output: 'A run for this plan is already live.' };
  chatEnd(proj, slug);
  const planPath = path.join(proj.plansDir, slug + '.md');
  const cmd = l.cmd
    .replaceAll('{plan}', planPath)
    .replaceAll('{root}', proj.root)
    .replaceAll('{slug}', slug);
  mkdirSync(proj.logsDir, { recursive: true });
  mkdirSync(proj.stateDir, { recursive: true });
  const exitFile = runExitFile(proj, slug);
  try { unlinkSync(exitFile); } catch {}   // a stale code would read as "already finished"
  const reportFile = runReportFile(proj, slug);
  try { unlinkSync(reportFile); } catch {} // and a stale report as the last run's outcome
  // an EXIT trap (not a trailing line) so the code is recorded even when the launcher
  // calls exit itself; the path travels via the environment to dodge shell quoting
  const script = `trap 'printf %s $? > "$DASH_EXIT_FILE"' EXIT\n` + cmd + '\n';
  const env = { ...ENV, DASH_EXIT_FILE: exitFile, PLAN_REPORT: reportFile };
  const fd = openSync(path.join(proj.logsDir, slug + '.log'), 'a');
  const argv = process.platform === 'darwin'
    ? ['caffeinate', ['-i', 'bash', '-lc', script]]   // keep the mac awake overnight
    : ['bash', ['-lc', script]];
  noteStart();   // starts at once, but the next start from the launch line waits the gap (D3)
  const child = spawn(argv[0], argv[1], {
    cwd: proj.root, env, detached: true, stdio: ['ignore', fd, fd],
  });
  child.unref();
  const runs = loadRuns(proj);
  runs[slug] = { pid: child.pid, label: l.label || 'launcher', cmd,
    startedAt: new Date().toISOString(), exitCode: null };
  saveRuns(proj, runs);
  child.on('exit', (code) => {
    const r = loadRuns(proj);
    if (r[slug] && r[slug].pid === child.pid) {
      r[slug].exitCode = code == null ? -1 : code;
      r[slug].finishedAt = new Date().toISOString();
      saveRuns(proj, r);
    }
  });
  return { ok: true };
};
const clearGenericRun = (proj, slug) => {
  const info = genericRunInfo(proj, slug);
  if (info.live) return { ok: false, output: 'Run is still live — not clearing.' };
  const runs = loadRuns(proj);
  delete runs[slug];
  saveRuns(proj, runs);
  try { unlinkSync(path.join(proj.logsDir, slug + '.log')); } catch {}
  try { unlinkSync(runExitFile(proj, slug)); } catch {}
  try { unlinkSync(runReportFile(proj, slug)); } catch {}
  return { ok: true, output: 'Run record and log cleared.' };
};

// launcher discovery for the setup dialog: the repo's skills and scripts
const discover = (proj) => {
  // each option ships with a one-line description scraped from its own docs,
  // so the setup dialog can explain what the user is picking
  const skillDesc = (d) => {
    try {
      const raw = readFileSync(path.join(proj.root, '.claude/skills', d, 'SKILL.md'), 'utf8').slice(0, 2000);
      const m = raw.match(/^description:\s*(.+)$/m);
      return m ? m[1].trim().replace(/^["']|["']$/g, '').slice(0, 180) : '';
    } catch { return ''; }
  };
  const scriptDesc = (f) => {
    try {
      const lines = readFileSync(path.join(proj.root, '.claude/scripts', f), 'utf8').split('\n').slice(0, 12);
      for (const l of lines) {
        if (l.startsWith('#!')) continue;
        const m = l.match(/^\s*(?:#|\/\/)\s*(.+)$/);
        if (m && m[1].trim()) return m[1].trim().slice(0, 180);
      }
      return '';
    } catch { return ''; }
  };
  const skills = [];
  try {
    for (const d of readdirSync(path.join(proj.root, '.claude/skills')).sort())
      if (existsSync(path.join(proj.root, '.claude/skills', d, 'SKILL.md')))
        skills.push({ name: d, desc: skillDesc(d) });
  } catch {}
  const scripts = [];
  try {
    for (const f of readdirSync(path.join(proj.root, '.claude/scripts')).sort())
      if (/\.(sh|mjs|js)$/.test(f)) scripts.push({ name: f, desc: scriptDesc(f) });
  } catch {}
  return { skills, scripts, hasPipeline: proj.hasPipeline };
};
const saveLaunchers = (name, launchers) => {
  const reg = loadRegistry();
  const entry = reg.find((p) => p.name === name);
  if (!entry) return { ok: false, output: 'Unknown project.' };
  entry.launchers = launchers
    .filter((l) => l && typeof l.cmd === 'string' && l.cmd.trim())
    .map((l) => ({ label: String(l.label || '').slice(0, 60), cmd: String(l.cmd).slice(0, 2000) }))
    .slice(0, 12);
  saveRegistry(reg);
  return { ok: true };
};
/** The most project names that one POST /api/mute takes; the page (MUTE_MAX in app.js) sends larger groups in parts. */
const MUTE_MAX = 100;
/**
 * Sets `mute: true` (when `on`) or removes `mute` on each registry entry named in `names`, and saves the registry.
 * The read and the write have no await between them, so two requests do not mix.
 */
const saveMute = (names, on) => {
  const reg = loadRegistry();
  const set = new Set(names);
  for (const entry of reg) {
    if (!set.has(entry.name)) continue;
    if (on) entry.mute = true;
    else delete entry.mute;
  }
  saveRegistry(reg);
};

// one registry entry as the settings panel and onboarding submit it → stored shape
const cleanEntry = (e) => {
  if (!e || !safeName(e.name) || !e.root || typeof e.root !== 'string')
    return { warning: 'Skipped an entry with a missing/invalid name or root.' };
  const entry = {
    name: e.name,
    client: String(e.client || 'Default').slice(0, 40),
    root: String(e.root).slice(0, 500),
    launchers: Array.isArray(e.launchers) ? e.launchers : [],
  };
  if (e.plansDir && String(e.plansDir).trim()) entry.plansDir = String(e.plansDir).slice(0, 500);
  if (e.doneDir && String(e.doneDir).trim()) entry.doneDir = String(e.doneDir).slice(0, 500);
  // optional look: a CSS hex color and a short tag; without them the dashboard picks both
  if (/^#[0-9a-f]{3,8}$/i.test(e.color || '')) entry.color = e.color;
  if (e.short && String(e.short).trim()) entry.short = String(e.short).trim().slice(0, 12);
  // optional group: repos that share work get one ledger; lower case, because it is also a folder name
  const g = String(e.group || '').trim().toLowerCase();
  if (safeGroup(g)) entry.group = g;
  // optional: false turns off the PR update after a merge (on by default)
  if (e.autoUpdatePrs === false) entry.autoUpdatePrs = false;
  let warning;
  if (!existsSync(expand(entry.root)))
    warning = entry.name + ': root does not exist: ' + entry.root;
  else if (entry.plansDir && !existsSync(expand(entry.plansDir)))
    warning = entry.name + ': plansDir does not exist: ' + entry.plansDir;
  // a typed group that is not a good name is not kept: say so, else "Settings saved" hides the loss
  if (g && !entry.group)
    warning = (warning ? warning + '\n' : '') + entry.name + ': group not kept (use 1 to 40 of A-Z a-z 0-9 . _ -): ' + g.slice(0, 60);
  // optional watched submodules (docs/plans-dashboard.md, "Contracts jump"): bad paths are dropped with a warning
  const ws = parseSubPaths(e.watchSubmodules);
  if (ws.paths.length) entry.watchSubmodules = ws.paths;
  if (ws.dropped.length)
    warning = (warning ? warning + '\n' : '') + entry.name + ': submodule path not kept: ' + ws.dropped.join(', ').slice(0, 120);
  return { entry, warning };
};

// ---------- onboarding: system check, repo discovery, readiness ----------

const tilde = (p) => (p && p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p);
const toolVersion = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { env: ENV, timeout: 8000 }, (err, out) =>
      resolve(err ? null : String(out).trim().split('\n')[0]));
  });
const systemCheck = async () => {
  const [claude, git, jq, gh] = await Promise.all([
    toolVersion('claude', ['--version']), toolVersion('git', ['--version']), toolVersion('jq', ['--version']),
    toolVersion('gh', ['--version']),
  ]);
  const ghAuth = gh && await new Promise((resolve) =>
    execFile('gh', ['auth', 'status'], { env: ENV, timeout: 8000 }, (err) => resolve(!err)));
  const nodeMajor = +process.versions.node.split('.')[0];
  return [
    { id: 'node', label: 'Node.js 18 or newer', ok: nodeMajor >= 18, required: true,
      detail: 'v' + process.versions.node, why: 'Runs this dashboard.', fixCmd: 'brew install node' },
    { id: 'claude', label: 'Claude Code CLI', ok: !!claude, required: true,
      detail: claude || 'not found on PATH',
      why: 'Every launched plan runs through it, and it writes the plain-language plan summaries.',
      fixCmd: 'curl -fsSL https://claude.ai/install.sh | bash' },
    { id: 'git', label: 'git', ok: !!git, required: true, detail: git || 'not found on PATH',
      why: 'Runs are reviewed as diffs, and parallel runs each get their own git worktree.',
      fixCmd: 'xcode-select --install' },
    { id: 'gh', label: 'GitHub CLI', ok: !!ghAuth, required: false,
      detail: !gh ? 'not found on PATH' : ghAuth ? gh : 'not logged in',
      why: 'Shows each plan\u2019s pull request, its files and the Merge button. The pipeline also opens PRs with it.',
      fixCmd: gh ? 'gh auth login' : 'brew install gh && gh auth login' },
    { id: 'jq', label: 'jq', ok: !!jq, required: false, detail: jq || 'not found on PATH',
      why: 'The launcher template uses it to copy a repo’s permission allowlist into headless runs.',
      fixCmd: 'brew install jq' },
  ];
};

// the registration scripts/launcher-template.sh documents for a repo that copied it
const WRAPPER_LAUNCHER = { label: 'Implement', cmd: 'bash .claude/scripts/run-skill.sh implement {plan}' };
// where plan folders usually live, most common first
const PLAN_DIR_CANDIDATES = ['.plans', 'docs/plans', 'wiki/plans', 'plans'];
const countMd = (dir) => {
  try { return readdirSync(dir).filter((f) => f.endsWith('.md')).length; } catch { return 0; }
};
const allowRuleCount = (root) =>
  ((loadJson(path.join(root, '.claude', 'settings.json')).permissions || {}).allow || []).length;
const skillNames = (root) => {
  try {
    return readdirSync(path.join(root, '.claude', 'skills'))
      .filter((d) => existsSync(path.join(root, '.claude', 'skills', d, 'SKILL.md')));
  } catch { return []; }
};

// Bootstrap status: is the /bootstrap-project scaffolding there, and do the templates still
// make the files it last applied? render.mjs --status takes ~70 ms, so it runs in the
// background, one repo at a time. A result is kept until bootstrap.json or the skill changes,
// or 10 minutes pass (an edit in the repo changes the file counts only).
const BOOTSTRAP_SKILL = path.join(DASH_REPO, 'skills/bootstrap-project');
// the templates whose hash starts a fleet wave, and the script an upgrade starts (tests point both elsewhere)
const WAVE_TEMPLATES = process.env.DASH_WAVE_TEMPLATES || path.join(BOOTSTRAP_SKILL, 'templates');
const UPGRADE_RUN = process.env.DASH_UPGRADE_RUN || path.join(BOOTSTRAP_SKILL, 'scripts/upgrade-run.mjs');
const newestMtime = (dir) => {
  let m = 0;
  try {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      m = Math.max(m, e.isDirectory() ? newestMtime(p) : statSync(p).mtimeMs);
    }
  } catch {}
  return m;
};
let skillStamp = { at: 0, m: 0 };
const bootstrapSkillMtime = () => {
  if (Date.now() - skillStamp.at > 5000) skillStamp = { at: Date.now(),
    m: Math.max(newestMtime(path.join(BOOTSTRAP_SKILL, 'templates')), newestMtime(path.join(BOOTSTRAP_SKILL, 'scripts'))) };
  return skillStamp.m;
};
const bootstrapCache = new Map();   // root -> { key, at, busy, result }
let bootstrapQueue = Promise.resolve();
const BOOTSTRAP_TTL = 10 * 60 * 1000;
// { state: 'missing' | 'ok' | 'outdated' | 'error', differ, saved, hash, error }, or null while the first check runs
const bootstrapStatus = (root) => {
  let mtime;
  try { mtime = statSync(path.join(root, '.claude', 'bootstrap.json')).mtimeMs; } catch { return { state: 'missing' }; }
  const key = mtime + ':' + bootstrapSkillMtime();
  const c = bootstrapCache.get(root);
  if (c && (c.busy || (c.key === key && Date.now() - c.at < BOOTSTRAP_TTL))) return c.result;
  // checkFrom: when this check started; bootstrapStatusFresh() takes only a result checked after a given time
  const checkFrom = Date.now();
  bootstrapCache.set(root, { key, at: checkFrom, busy: true, result: c ? c.result : null, checkFrom });
  bootstrapQueue = bootstrapQueue.then(() => new Promise((resolve) => {
    execFile(process.execPath, [path.join(BOOTSTRAP_SKILL, 'scripts/render.mjs'), root, '--status'],
      { env: ENV, timeout: 20000 }, (err, out, errOut) => {
        let result;
        try {
          if (err) throw new Error(String(errOut || err.message).trim().replace(/^render: /, '').split('\n').slice(0, 3).join(' '));
          const s = JSON.parse(out), n = s.counts || {};
          // config = only a hand-tuned CONFIG block differs, orphan = a turned-off module: neither needs an upgrade
          const differ = (n.changed || 0) + (n.new || 0) + (n.merge || 0);
          // with a saved hash, only a change in the templates or the answers counts, not the repo's own edits
          // hash: the page compares it with the hash of an upgrade PR (bootstrapRun)
          result = { state: (s.saved ? s.saved !== s.hash : differ > 0) ? 'outdated' : 'ok', differ, saved: !!s.saved, hash: s.hash };
        } catch (e) { result = { state: 'error', error: e.message }; }
        bootstrapCache.set(root, { key, at: Date.now(), busy: false, result, checkFrom });
        resolve();
      });
  }));
  return c ? c.result : null;
};
/**
 * Gives the bootstrap status of `root` from a check that started at or after `sinceMs`, so a fleet wave never starts
 * from a result older than the templates it upgrades to. No bootstrap.json gives `{ state: 'missing' }`. An older
 * result starts a new check (when none is busy) and gives undefined: the caller tries again on its next tick.
 */
const bootstrapStatusFresh = (root, sinceMs) => {
  try { statSync(path.join(root, '.claude', 'bootstrap.json')); } catch { return { state: 'missing' }; }
  const c = bootstrapCache.get(root);
  if (c && !c.busy && c.checkFrom >= sinceMs && c.result) return c.result;
  // a new check that keeps the old result for the other readers while it runs (no delete: they would read null)
  if (!c || !c.busy) { if (c) c.key = null; bootstrapStatus(root); }
  return undefined;
};
const bootstrapCheck = (root) => {
  const bs = root === DASH_REPO ? null : bootstrapStatus(root);
  if (!bs) return null;
  const files = (n) => n + ' file' + (n === 1 ? '' : 's');
  const detail = bs.state === 'missing' ? 'no .claude/bootstrap.json — never set up with /bootstrap-project'
    : bs.state === 'error' ? 'render.mjs --status failed: ' + bs.error
    : bs.state === 'ok' ? 'up to date with the bootstrap-project templates'
    : bs.saved ? 'the templates or the answers changed since the last apply' + (bs.differ ? ' · ' + files(bs.differ) + ' differ' : '')
    : files(bs.differ) + ' differ from the templates';
  return { id: 'bootstrap', label: 'Bootstrap scaffolding', required: false, ok: bs.state === 'ok', state: bs.state, detail,
    why: 'The skills, the pipeline script and the allow list come from the bootstrap-project templates. ' +
      'Running it brings this repo the fixes made to them since.',
    fixPrompt: bs.state === 'missing' ? 'Run /bootstrap-project in this repository. Do not commit.'
      : bs.state === 'error' ? 'Run /bootstrap-project --upgrade in this repository and fix what render.mjs reports ' +
        'about .claude/bootstrap.json. Do not commit.'
      : 'Run /bootstrap-project --upgrade in this repository. Do not commit.' };
};

// The unattended upgrade (skills/bootstrap-project/scripts/upgrade-run.mjs): its lock and
// status file in the repo's .plans/auto-runs/ (references/contracts.md, "Upgrade run status").
const bootstrapRunFile = (root) => path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json');
const bootstrapLockFile = (root) => path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.lock');
const pidGone = (pid) => {
  try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
};
// a run ends in well under this time (the Claude session times out after 45 minutes), so an
// older live PID is another process that got the number after the run was killed
const BOOTSTRAP_RUN_MAX_MS = 2 * 60 * 60 * 1000;

/** Reads the upgrade run status of a repo: null when there is none; a running run whose PID is gone, or that is older than 2 hours, reads as failed. */
const bootstrapRunOf = (root) => {
  let s;
  try { s = JSON.parse(readFileSync(bootstrapRunFile(root), 'utf8')); } catch { return null; }
  if (!s || typeof s !== 'object') return null;
  if (s.state === 'running' && Number.isInteger(s.pid) && pidGone(s.pid))
    return { ...s, state: 'failed', error: `the run stopped (pid ${s.pid} is gone)` };
  if (s.state === 'running' && Date.now() - Date.parse(s.startedAt) > BOOTSTRAP_RUN_MAX_MS)
    return { ...s, state: 'failed', error: 'the run stopped (it started more than 2 hours ago)' };
  if (s.state === 'pr') return { ...s, prState: prLists[root]?.allByBranch?.[s.branch]?.state };
  return s;
};

// The chat of an upgrade run: slug bootstrap-upgrade-<hash> opens the Claude session of the last
// upgrade run (status file "session"), in the run folder it ran in. Only the last run's session is
// known: the status file is replaced by each run.
const UPGRADE_CHAT = /^bootstrap-upgrade-([0-9a-f]{16})$/;
const tmpRoots = () => { const t = os.tmpdir(); try { return new Set([t, realpathSync(t)]); } catch { return new Set([t]); } };
/**
 * Gives the session of the upgrade chat `slug`, or null when the slug is not an upgrade chat or the last
 * run of the project has no session for that hash. The run folder must be a bootstrap-upgrade-run-* folder
 * right in the temp folder, so a status file cannot point the chat at another folder.
 * @returns {{ id: string, runDir: string, hash: string, worktree: string | null } | null}
 */
const upgradeSession = (proj, slug) => {
  const m = UPGRADE_CHAT.exec(String(slug));
  if (!m || proj.root === DASH_REPO) return null;
  const run = bootstrapRunOf(proj.root), q = run && run.session;
  if (!q || q.hash !== m[1] || !/^[0-9a-f-]{36}$/.test(String(q.id)) || typeof q.runDir !== 'string') return null;
  if (!path.isAbsolute(q.runDir) || !/^bootstrap-upgrade-run-[A-Za-z0-9]{6}$/.test(path.basename(q.runDir))
    || !tmpRoots().has(path.dirname(q.runDir))) return null;
  const worktree = run.hash === q.hash && typeof run.worktree === 'string' && path.isAbsolute(run.worktree) ? run.worktree : null;
  return { id: q.id, runDir: q.runDir, hash: q.hash, worktree };
};
/** Gives what the page needs to show the upgrade chat of a project, or null when the last run has no session. */
const upgradeChatOf = (proj) => {
  const run = proj.root === DASH_REPO ? null : bootstrapRunOf(proj.root);
  const slug = run && run.session ? 'bootstrap-upgrade-' + run.session.hash : '';
  const up = slug ? upgradeSession(proj, slug) : null;
  if (!up) return null;
  const key = proj.name + '/' + slug, ch = chats.get(key);
  return { slug, hash: up.hash, session: up.id, runDir: up.runDir, worktree: up.worktree,
    // the PR from the PR list (state, base, title) when it is there, so the page shows the same PR view as a plan's
    branch: run.hash === up.hash ? run.branch || null : null,
    pr: run.hash !== up.hash ? null : (run.branch && prLists[proj.root]?.allByBranch?.[run.branch]) || run.pr || null,
    prState: run.hash === up.hash ? run.prState || null : null, state: run.hash === up.hash ? run.state : null,
    endedAt: run.endedAt || null, runFolderGone: !existsSync(up.runDir),
    // a merged or closed PR cannot change any more: the chat goes to the archived list (search finds it)
    archived: run.hash === up.hash && ['MERGED', 'CLOSED'].includes(run.prState),
    asked: existsSync(chatFile(proj, slug)), chatting: !!(ch?.busy || ch?.bg.size), chatWaits: ch?.waits.size || 0 };
};

// root -> the upgrade child this server started and that has not exited: between the spawn and
// the moment the child takes its lock, a second click must not report "started" too
const bootstrapChildren = new Map();

/** Starts the unattended upgrade of one project in the background. Gives { ok } or { ok: false, output }. */
const bootstrapUpgrade = (proj) => {
  if (proj.root === DASH_REPO) return { ok: false, output: 'this dashboard repo has no bootstrap upgrade' };
  const bs = bootstrapStatus(proj.root);
  if (bs?.state !== 'outdated') return { ok: false, output: 'nothing to upgrade' };
  if (bootstrapChildren.has(proj.root)) return { ok: false, output: 'an upgrade run is already live' };
  const run = bootstrapRunOf(proj.root);
  if (run?.state === 'running') return { ok: false, output: 'an upgrade run is already live' };
  if (run?.state === 'pr' && run.hash === bs.hash && run.prState !== 'CLOSED' && run.prState !== 'MERGED')
    return { ok: false, output: `upgrade PR #${run.pr?.number} is open` };
  return startBootstrapScript({ key: proj.root, lock: bootstrapLockFile(proj.root), log: 'bootstrap-upgrade.log',
    args: [UPGRADE_RUN, proj.root], cwd: proj.root, label: 'upgrade', name: proj.name });
};

/**
 * Starts a bootstrap script (the upgrade run or the collect run) detached, after the stale-lock
 * check: a lock is stale when its PID is gone, its PID lock is older than 2 hours, or it is a
 * file with no PID that is older than 60 s. `key` names the child in bootstrapChildren; the log
 * file `log` lies next to the lock. Gives { ok } or { ok: false, output }.
 */
const startBootstrapScript = ({ key, lock, log, args, cwd, label, name }) => {
  if (existsSync(lock)) {
    let text = '', age = 0;
    try { text = readFileSync(lock, 'utf8').trim(); age = Date.now() - statSync(lock).mtimeMs; } catch {}
    const pid = /^\d+$/.test(text) ? Number(text) : null;
    const stale = pid ? pidGone(pid) || age > BOOTSTRAP_RUN_MAX_MS : age > 60000;
    if (!stale) return { ok: false, output: `a${label === 'upgrade' ? 'n' : ''} ${label} run is already live` };
    try { unlinkSync(lock); } catch {}
  }
  let fd = null;
  try {
    mkdirSync(path.dirname(lock), { recursive: true });
    fd = openSync(path.join(path.dirname(lock), log), 'a');
    const argv = process.platform === 'darwin'
      ? ['caffeinate', ['-i', process.execPath, ...args]]   // keep the mac awake while it runs
      : [process.execPath, args];
    const child = spawn(argv[0], argv[1], { cwd, env: ENV, detached: true, stdio: ['ignore', fd, fd] });
    child.on('error', (e) => { bootstrapChildren.delete(key); console.error(`bootstrap ${label} of ${name}: ${e.message}`); });
    child.unref();
    if (!child.pid) return { ok: false, output: `the ${label} run could not start` };
    bootstrapChildren.set(key, child);
    child.on('exit', () => { if (bootstrapChildren.get(key) === child) bootstrapChildren.delete(key); });
  } catch (e) {
    return { ok: false, output: `the ${label} run could not start: ` + e.message };
  } finally {
    // the child holds its own copy; a spawn that throws must not leak it
    if (fd != null) try { closeSync(fd); } catch {}
  }
  return { ok: true };
};

// The template updates collector (skills/bootstrap-project/scripts/collect-run.mjs): its lock and
// status file in the collector repo's .plans/auto-runs/ (references/contracts.md, "Collector run status").
const collectRunsDir = () => path.join(COLLECT_REPO, '.plans', 'auto-runs');
const COLLECT_KEY = 'collect:';
const COLLECT_BRANCH = /^auto\/bootstrap-collect-[0-9a-f]{16}(-\d+)?$/;

/**
 * Reads the collector run status: null when there is none; a running run whose PID is gone, or that
 * is older than 2 hours, reads as failed. `root` is the registered root of the collector repo's card
 * (the PR cache is keyed by it).
 */
const bootstrapCollectRunOf = (root) => {
  let s;
  try { s = JSON.parse(readFileSync(path.join(collectRunsDir(), 'bootstrap-collect.json'), 'utf8')); } catch { return null; }
  if (!s || typeof s !== 'object') return null;
  if (s.state === 'running' && Number.isInteger(s.pid) && pidGone(s.pid))
    return { ...s, state: 'failed', error: `the run stopped (pid ${s.pid} is gone)` };
  if (s.state === 'running' && Date.now() - Date.parse(s.startedAt) > BOOTSTRAP_RUN_MAX_MS)
    return { ...s, state: 'failed', error: 'the run stopped (it started more than 2 hours ago)' };
  if (s.state === 'pr') return { ...s, prState: root ? prLists[root]?.allByBranch?.[s.branch]?.state : undefined };
  return s;
};

/** Gives true when the last collector run left a branch that its own wave has no `collected` line for: the next run resumes it. */
const collectNeedsResume = (s) => {
  if (!s || typeof s.branch !== 'string' || !COLLECT_BRANCH.test(s.branch) || !/^[0-9a-f]{16}$/.test(String(s.hash))) return false;
  try { return !readWave(s.hash).collected.some((l) => l.branch === s.branch); } catch { return false; }
};

// the pending waves, read again only when a file in the wave folder changed (name, size or mtime)
let waveCache = { key: null, list: [] };
const cachedPendingWaves = () => {
  let key = 'none';
  try {
    const dir = wavesDir();
    key = readdirSync(dir).sort().map((n) => { const st = statSync(path.join(dir, n)); return `${n}:${st.size}:${st.mtimeMs}`; }).join('|');
  } catch {}
  if (key !== waveCache.key) {
    let list = [];
    try { list = pendingWaves(); } catch (e) { console.error('bootstrap waves: ' + e.message); }
    waveCache = { key, list };
  }
  return waveCache.list;
};

/** Gives true when a registered project root is the collector repo (real paths; a missing folder gives false). */
const isCollectRepo = (root) => {
  try { return realpathSync(root) === realpathSync(COLLECT_REPO); } catch { return false; }
};

/**
 * Starts one collector run in the background: `hash` (16 hex) picks the wave, else the newest pending
 * wave. It starts when a wave is pending, when the last run left a branch to resume, or when the last
 * run failed. Phase 3 (waves) calls it after the last upgrade run of a wave. Gives { ok } or { ok: false, output }.
 */
const startBootstrapCollect = (hash = null) => {
  const pending = cachedPendingWaves();
  const target = hash ? pending.find((w) => w.hash === hash) : pending[0];
  const run = bootstrapCollectRunOf(null);
  if (!target && !collectNeedsResume(run) && run?.state !== 'failed') return { ok: false, output: 'nothing to collect' };
  if (bootstrapChildren.has(COLLECT_KEY) || run?.state === 'running') return { ok: false, output: 'a collect run is already live' };
  // a requested wave stays the run's wave also when it has no pending update: never fall back to another wave
  const pick = hash || target?.hash || null;
  return startBootstrapScript({ key: COLLECT_KEY, lock: path.join(collectRunsDir(), 'bootstrap-collect.lock'), log: 'bootstrap-collect.log',
    args: [path.join(BOOTSTRAP_SKILL, 'scripts/collect-run.mjs'), COLLECT_REPO, ...(pick ? ['--hash', pick] : [])],
    cwd: COLLECT_REPO, label: 'collect', name: path.basename(COLLECT_REPO) });
};

// What a repo needs before its plans can be launched from here. Every failing check
// carries its own fix: a shell command, or a prompt to paste into Claude Code there.
const projectHealth = (root, entry) => {
  const plansDir = entry ? resolveProject(entry).plansDir
    : PLAN_DIR_CANDIDATES.map((d) => path.join(root, d)).find((d) => existsSync(d)) || null;
  const hasPipeline = existsSync(path.join(root, '.claude/scripts/auto-pipeline.sh'));
  const hasWrapper = existsSync(path.join(root, '.claude/scripts/run-skill.sh'));
  const launchers = entry && Array.isArray(entry.launchers) ? entry.launchers.length : 0;
  const plans = plansDir ? countMd(plansDir) : 0;
  const rules = allowRuleCount(root);
  const skills = skillNames(root);
  const docs = path.join(DASH_REPO, 'docs/plans-dashboard.md');
  const checks = [
    { id: 'git', label: 'Git repository', required: true, ok: existsSync(path.join(root, '.git')),
      why: 'You review what a run changed as a git diff; parallel runs need git worktrees.',
      fixCmd: 'cd ' + tilde(root) + ' && git init' },
    { id: 'plansDir', label: 'Plans folder', required: true, ok: !!plansDir && existsSync(plansDir),
      detail: plansDir ? tilde(plansDir) : 'none of ' + PLAN_DIR_CANDIDATES.join(', '),
      why: 'The dashboard lists the *.md files in this folder as plans.',
      fixPrompt: 'Create a .plans/ folder in this repository for implementation plans: one markdown file ' +
        'per piece of work, kebab-case names such as add-login-rate-limit.md, and a .plans/done/ folder ' +
        'for finished ones. Do not commit.' },
    { id: 'plans', label: 'At least one plan', required: false, ok: plans > 0,
      detail: plans + ' plan' + (plans === 1 ? '' : 's'),
      why: 'Nothing shows on the dashboard until the folder holds a plan.',
      fixPrompt: 'Write a first implementation plan for a small, real improvement you find in this ' +
        'codebase and save it as ' + (plansDir ? path.relative(root, plansDir) || '.' : '.plans') +
        '/<kebab-case-name>.md. Start with "# Plan: <title>", then sections Goal, Context (the files ' +
        'involved), Steps, and How to verify. Keep it short. Do not implement it and do not commit.' },
  ];
  if (hasPipeline) {
    checks.push({ id: 'launch', label: 'A way to launch plans', required: true, ok: true,
      detail: 'auto-pipeline.sh — pipeline mode, nothing to configure' });
    let describes = false;
    try { describes = /^\s*--describe\)/m.test(readFileSync(path.join(root, '.claude/scripts/auto-pipeline.sh'), 'utf8')); } catch {}
    checks.push({ id: 'modes', label: 'Modes and run state for the dashboard', required: false, ok: describes,
      detail: describes ? 'auto-pipeline.sh --describe lists its modes'
        : 'the dashboard offers only stop-at-verify and full',
      why: 'With --describe the script lists its own launch modes; with Outcome and Link lines in its ' +
        'report, the dashboard knows when a run waits for you and shows its links.',
      fixPrompt: 'Read ' + tilde(docs) + ' (section "Pipeline modes and run reports"). Then change ' +
        '.claude/scripts/auto-pipeline.sh: add a --describe case that prints the modes this script really ' +
        'supports as that JSON (ask me which mode should be the "default"), and make each run report keep its "- **Outcome**:" line correct whenever ' +
        'no session runs, plus a "- **Link**:" line for each URL a reviewer needs. Do not commit.' });
  } else {
    // an unregistered repo with the wrapper is ready: adding it saves WRAPPER_LAUNCHER
    checks.push({ id: 'launch', label: 'A way to launch plans', required: true,
      ok: launchers > 0 || (!entry && hasWrapper),
      detail: launchers ? launchers + ' launcher' + (launchers === 1 ? '' : 's') + ' configured'
        : hasWrapper ? (entry ? 'run-skill.sh is in the repo — save it as a launcher'
          : 'run-skill.sh — becomes the launcher when you add the project')
        : 'no launcher script and no launcher configured',
      why: 'The ▶ Launch button runs a launcher command for the plan.',
      action: entry ? 'launchers' : undefined,
      fixPrompt: hasWrapper ? undefined
        : 'Set up a headless launcher so my plans dashboard can run plans in this repository. ' +
          'Read ' + tilde(docs) + ' (section "How a plan gets launched") first. Copy ' +
          tilde(path.join(DASH_REPO, 'scripts/launcher-template.sh')) + ' to .claude/scripts/run-skill.sh ' +
          'and make it executable. Edit its two marked spots: (1) the skills it may run — use the skills ' +
          'in .claude/skills that implement or review a plan; if there is none, create ' +
          '.claude/skills/implement/SKILL.md, a skill that takes a plan file path as its argument, ' +
          'implements the plan following this repo’s conventions, and runs the relevant tests; ' +
          '(2) extra permissions a run needs. Then run it once with --dry-run on a plan and show me the ' +
          'output. Do not commit.' });
  }
  checks.push(
    { id: 'allow', label: 'Permission allowlist', required: !hasPipeline, ok: rules > 0,
      detail: rules ? rules + ' allow rule' + (rules === 1 ? '' : 's') + ' in .claude/settings.json'
        : 'no permissions.allow in .claude/settings.json',
      why: 'A launched run cannot ask you for permission — any command not on the list fails, and the ' +
        'run reports problems that never happened.',
      fixPrompt: 'Create or extend .claude/settings.json in this repository with a permissions.allow list ' +
        'that lets a headless Claude session do routine work here without asking: read and edit files in ' +
        'the repo, run this repo’s real test, lint, type-check and build commands (find them in ' +
        'package.json, Makefile, pyproject.toml or similar), and read-only git commands (git status, git ' +
        'diff, git log). Do not allow push, deploy, or destructive commands. Keep any existing rules. ' +
        'Show me the final list. Do not commit.' },
    { id: 'skills', label: 'Project skills', required: false, ok: skills.length > 0,
      detail: skills.length ? skills.slice(0, 4).map((s) => '/' + s).join(', ') +
        (skills.length > 4 ? ' +' + (skills.length - 4) : '') : 'no .claude/skills',
      why: 'Skills give launched runs this repo’s own workflow (implement, test, review).',
      fixPrompt: 'Create a skill at .claude/skills/implement/SKILL.md for this repository. It takes the ' +
        'path of a plan file as its argument, implements the plan following the conventions in this ' +
        'repo, runs the relevant tests with this repo’s real test command, and ends with a short ' +
        'summary of what changed. It never pushes or opens PRs. Do not commit.' },
    { id: 'claudemd', label: 'CLAUDE.md', required: false, ok: existsSync(path.join(root, 'CLAUDE.md')),
      why: 'Tells every run how this repo is built, tested and structured.',
      fixCmd: 'cd ' + tilde(root) + ' && claude "/init"' },
  );
  const boot = bootstrapCheck(root);
  if (boot) checks.push(boot);
  const failing = checks.filter((c) => !c.ok);
  const level = failing.some((c) => c.required) ? 'red' : failing.length ? 'amber' : 'green';
  // one prompt that fixes everything that can be fixed from inside Claude Code
  const prompts = failing.filter((c) => c.fixPrompt).map((c) => c.fixPrompt);
  const fixAll = prompts.length > 1
    ? 'Get this repository ready for my plans dashboard. Do these steps in order, show me what you ' +
      'changed after each, and do not commit:\n\n' +
      prompts.map((p, i) => (i + 1) + '. ' + p.replace(/\s*Do not commit\.$/, '')).join('\n\n')
    : prompts[0] || null;
  return { root, display: tilde(root), plansDir, hasPipeline, level, checks, fixAll };
};

// A folder is a candidate project when it is a git repo or already has Claude/plan
// folders. Descent stops at a candidate, so submodules and nested packages don't appear.
const SCAN_SKIP = new Set(['node_modules', 'worktrees', 'vendor', 'dist', 'build', 'Library', 'Applications']);
const findRepos = (dir, depth, out, budget) => {
  if (budget.n-- <= 0) return;
  let ents;
  try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  const names = new Set(ents.map((e) => e.name));
  if (['.git', '.claude', '.plans'].some((n) => names.has(n))) {
    // a .git FILE marks a linked worktree or submodule checkout, not a project of its own
    if (!names.has('.git') || ents.find((e) => e.name === '.git').isDirectory()) out.push(dir);
    return;
  }
  if (depth <= 0) return;
  for (const e of ents)
    if (e.isDirectory() && !e.name.startsWith('.') && !SCAN_SKIP.has(e.name))
      findRepos(path.join(dir, e.name), depth - 1, out, budget);
};
// where to look when the user hasn't said: next to this checkout, then the usual dev folders
const defaultScanRoots = () =>
  [...new Set([path.dirname(DASH_REPO),
    ...['Workspace', 'Projects', 'Developer', 'code', 'dev', 'src', 'repos', 'GitHub']
      .map((d) => path.join(HOME, d))])].filter((d) => existsSync(d));
const suggestName = (root, taken) => {
  const base = path.basename(root).replace(/[^A-Za-z0-9._-]/g, '-') || 'project';
  let name = base;
  for (let i = 2; taken.has(name); i++) name = base + '-' + i;
  return name;
};
const scanProjects = (dirs) => {
  const reg = loadRegistry();
  const registered = new Set(reg.map((e) => expand(e.root)));
  const taken = new Set(reg.map((e) => e.name));
  const seen = new Set(), candidates = [];
  for (const scanRoot of dirs) {
    const found = [];
    findRepos(scanRoot, 3, found, { n: 600 });
    for (const root of found) {
      if (seen.has(root) || registered.has(root)) continue;
      seen.add(root);
      const h = projectHealth(root, null);
      const parent = path.dirname(root);
      h.name = suggestName(root, taken);
      taken.add(h.name);
      // a repo grouped under a folder (~/Workspace/acme/api) suggests that folder as the client
      const group = parent !== scanRoot && parent.startsWith(scanRoot) ? path.basename(parent) : '';
      h.client = group ? group[0].toUpperCase() + group.slice(1) : 'Default';
      h.self = root === DASH_REPO;
      candidates.push(h);
    }
  }
  const rank = { green: 0, amber: 1, red: 2 };
  candidates.sort((a, b) => a.self - b.self || rank[a.level] - rank[b.level] || a.root.localeCompare(b.root));
  return { roots: dirs.map(tilde), candidates };
};
const addProject = (b) => {
  const root = expand(String(b.root || '').trim());
  if (!root || !existsSync(root)) return { ok: false, output: 'That folder does not exist.' };
  const reg = loadRegistry();
  if (reg.some((e) => expand(e.root) === root)) return { ok: false, output: 'Already on the dashboard.' };
  const { entry, warning } = cleanEntry({
    name: b.name, client: b.client, root: tilde(root),
    plansDir: b.plansDir ? tilde(expand(b.plansDir)) : undefined,
    color: b.color, short: b.short,
    launchers: existsSync(path.join(root, '.claude/scripts/run-skill.sh'))
      && !existsSync(path.join(root, '.claude/scripts/auto-pipeline.sh')) ? [WRAPPER_LAUNCHER] : [],
  });
  if (!entry) return { ok: false, output: warning };
  if (reg.some((e) => e.name === entry.name)) return { ok: false, output: 'A project named ' + entry.name + ' already exists.' };
  mkdirSync(path.dirname(REG_FILE), { recursive: true });
  saveRegistry([...reg, entry]);
  return { ok: true, name: entry.name, warning };
};

const cleanup = (proj, slug, artifacts) =>
  new Promise((resolve) => {
    execFile('bash', [proj.launcherScript, '--cleanup', slug], { cwd: proj.root, env: ENV, timeout: 60000 },
      (err, stdout, stderr) => {
        const output = ((stdout || '') + (stderr || '')).trim();
        if (err) return resolve({ ok: false, output });
        if (artifacts) {
          for (const ext of ['.md', '.log', '-settings.json', '-pr-body.md', '-related.json', '-pr-body-live.md'])
            try { unlinkSync(path.join(proj.autoRunsDir, slug + ext)); } catch {}
          const s = loadSummaries(proj); delete s[slug]; saveSummaries(proj, s);
        }
        resolve({ ok: true, output });
      });
  });
const openFolderInVsCode = (target) => {
  execFile('code', [target], { env: ENV }, (err) => {
    if (err) execFile('open', ['-a', 'Visual Studio Code', target], () => {});
  });
  return target;
};
// with no slug (the project header's button) it opens the project's main checkout
const openInVsCode = (proj, slug) => {
  const ext = extWorktree(proj, slug);
  const wt = ext ? ext.path : slug ? worktreeOf(proj, slug) : '';
  return openFolderInVsCode((ext || proj.hasPipeline) && wt && existsSync(wt) ? wt : proj.root);
};

// ---------- group ledger: one ledger.md and one checklist per group of projects ----------
// Guide: docs/plans-dashboard.md, "Groups and the checklist". Pure helpers: groups.mjs.

/** The folder of the group ledgers. Not inside state/: state/<name>/ is the folder of the project <name>. */
const LEDGER_DIR = path.join(CENTRAL, 'groups');
/** Gives the path of the ledger file of `group`. */
const ledgerFile = (group) => path.join(LEDGER_DIR, group, 'ledger.md');
/** Gives the path of the conductor settings of `group` (docs/plans-dashboard.md, "The conductor"). */
const conductorFile = (group) => path.join(LEDGER_DIR, group, 'conductor.json');
/** Gives the path of the conductor queue of `group`: the events that wait for delivery, one JSON line each. */
const conductorQueueFile = (group) => path.join(LEDGER_DIR, group, 'conductor-queue.jsonl');
/** Gives the path of the batch that the conductor chat of `group` carries now (sent, not yet acked). */
const conductorSendingFile = (group) => path.join(LEDGER_DIR, group, 'conductor-sending.jsonl');
/** Gives the settings of the conductor of `group`: `{ on, freshAtTokens, gen }`. A missing or bad file means off. */
const loadConductor = (group) => conductorSettings(loadJson(conductorFile(group), {}));
/** Saves the settings `s` of the conductor of `group`: a write to a temporary file of this process, then a rename. */
const saveConductor = (group, s) => {
  const f = conductorFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  renameSync(tmp, f);
};
/** Gives the path of the PO question settings of `group` (the trusted logins; docs/plans-dashboard.md, "Groups and the checklist"). */
const questionsFile = (group) => path.join(LEDGER_DIR, group, 'questions.json');
/** Gives the PO question settings of `group`: `{ trustedLogins }`. A missing or bad file gives an empty list. */
const loadQuestionSettings = (group) => questionSettings(loadJson(questionsFile(group), {}));
/** Saves the PO question settings `s` of `group`: a write to a temporary file of this process, then a rename. */
const saveQuestionSettings = (group, s) => {
  const f = questionsFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  renameSync(tmp, f);
};
/**
 * The file API of the conductor helpers on node:fs: `read` gives '' for a missing file, `write` writes a temporary
 * file and renames it, `remove` ignores a missing file, `rename` moves a file, `stat` gives `{ size, mtimeMs }` or null. A path whose folder
 * is a file counts as a missing file.
 */
const CONDUCTOR_IO = {
  read: (f) => { try { return readFileSync(f, 'utf8'); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return ''; throw e; } },
  write: (f, t) => {
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f + '.tmp', t);
    renameSync(f + '.tmp', f);
  },
  remove: (f) => { try { unlinkSync(f); } catch (e) { if (!e || (e.code !== 'ENOENT' && e.code !== 'ENOTDIR')) throw e; } },
  rename: (from, to) => renameSync(from, to),
  link: (from, to) => linkSync(from, to),
  append: (f, t) => appendFileSync(f, t),
  stat: (f) => { try { const s = statSync(f); return { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino }; } catch { return null; } },
};
/** The server reads at most this many bytes of a ledger file. */
const LEDGER_MAX = 256 * 1024;

/** Gives the items of `stateProjects` (the /api/state project objects) whose group is `group`. */
const groupProjects = (group, stateProjects) => stateProjects.filter((p) => p.group === group);

/**
 * Gives the value of DASH_RELATED_REPOS for a pipeline launch or resume of `proj`: the relatedRepos() JSON
 * (the other GitHub repos of its group), or '' when it has none. The run opens its tickets in these repos.
 */
const relatedEnv = (proj) => {
  const r = relatedRepos(proj, allProjects());
  return r ? JSON.stringify(r) : '';
};

/**
 * Tells what is at `f`: 'file', 'none' (missing, ENOTDIR, a dangling link, or not a file) or 'error'
 * (any other stat error, for example EACCES). It never throws.
 */
const fileState = (f) => {
  try { return statSync(f).isFile() ? 'file' : 'none'; } catch (e) {
    return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'none' : 'error';
  }
};

/**
 * Gives the answer of GET /api/ledger for `group`: the group's projects, its ledger file (at most LEDGER_MAX bytes),
 * the chain ticket → plan → step → PR, the open needs-triage issues of its repos (`triage`), and the PO questions of the group's tickets (questionsState).
 * Returns null for a bad group or a group that no project has, and { failed: true } when the state build fails.
 * A ledger file that cannot be read gives `error` and an empty `text`, never a failure.
 */
const ledgerState = async (group) => {
  if (!safeGroup(group)) return null;
  let st;
  try { st = await groupState(group); } catch (e) {
    console.error('ledger: cannot build the state:', e);
    return { failed: true };
  }
  const projs = groupProjects(group, st);
  if (!projs.length) return null;
  // the open needs-triage issues of the group's repos, each repo#number once, newest first
  const reg = allProjects();
  const triage = { items: [], errors: [], full: false };
  const seenIssue = new Set(), seenErr = new Set();
  for (const p of projs) {
    const rp = reg.find((x) => x.name === p.name);
    if (!rp) continue;
    const t = triageFor(rp), repo = repoOf(rp.issuesUrl);
    if (t.full) triage.full = true;
    for (const item of t.items) {
      const k = (repo || '').toLowerCase() + '#' + item.number;
      if (seenIssue.has(k)) continue;
      seenIssue.add(k);
      triage.items.push({ project: p.name, repo, ...item });
    }
    if (t.error && !seenErr.has((repo || '').toLowerCase())) {
      seenErr.add((repo || '').toLowerCase());
      triage.errors.push({ project: p.name, error: t.error });
    }
  }
  triage.items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const f = ledgerFile(group);
  try { noteRecover(CONDUCTOR_IO, f); } catch {}
  const ledger = { path: tilde(f), exists: false, text: '', truncated: false };
  const state = fileState(f);
  if (state === 'error') {
    let code = 'unknown';
    try { statSync(f); } catch (e) { code = e.code || code; }
    Object.assign(ledger, { exists: true, error: 'Cannot read the ledger: ' + code });
  } else if (state === 'file') {
    ledger.exists = true;
    let fd;
    try {
      fd = openSync(f, 'r');
      // the size of the open file, not of the path: an editor's save (a new file renamed over it) can come in between
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(size, LEDGER_MAX));
      const n = buf.length ? readSync(fd, buf, 0, buf.length, 0) : 0;
      // the decoder holds back the bytes of a character cut at the limit; a real U+FFFD in the file stays
      ledger.text = new StringDecoder('utf8').write(buf.subarray(0, n));
      ledger.truncated = size > LEDGER_MAX;
    } catch (e) {
      ledger.text = '';
      ledger.error = 'Cannot read the ledger: ' + (e.code || 'unknown');
    } finally {
      if (fd !== undefined) try { closeSync(fd); } catch {}
    }
  }
  return {
    group,
    // bootstrap and upgradeRun: what dash ledger needs to propose dash upgrade (plan 3e D10)
    projects: projs.map((p) => ({ name: p.name, short: p.short, color: p.color, bootstrap: p.bootstrap || '',
      upgradeRun: p.bootstrapRun ? { state: p.bootstrapRun.state || null, pr: p.bootstrapRun.pr?.number ?? null,
        prState: p.bootstrapRun.prState || null } : null })),
    ledger,
    chain: buildChain(projs, Date.now(), STALE_RUN_MS),
    triage,
    questions: questionsState(group, projs),
    contracts: await jumpCards(projs),
    conductor: await conductorState(group),
    sprints: (() => {
      // a sprint error must not stop the checklist from loading
      try { return sprintsState(group, st); } catch (e) { console.log('sprints ' + group + ': ' + redact(String(e.message || e))); return []; }
    })(),
  };
};

/**
 * Gives the `conductor` field of GET /api/ledger for `group`: the settings (with `maxRounds`), the number of events in
 * the queue and in the `sending` file, the pause, the state of its chat (`live`, `busy`, `asks`), its context
 * (`{ used, max }` or null), the open owner message (`ask`), one `leads` entry per lead chat slot of each project of
 * the group (`lead` always, `lead-2` and `lead-3` once they have a state file or a live chat), and the
 * go records that the watcher has not started (`go`, oldest first, each with the reason it is `held` or null).
 * A file that cannot be read counts as empty: the checklist must still load.
 */
const conductorState = async (group) => {
  const s = loadConductor(group), gp = groupChatProj(group);
  const ch = chats.get('group:' + group + '/' + CONDUCTOR_SLUG);
  const a = gp ? loadChat(gp, CONDUCTOR_SLUG) : {};
  let context = null;
  try { context = gp ? chatContext(gp, CONDUCTOR_SLUG, ch, a) : null; } catch {}
  // a queue file that cannot be read (EACCES, EISDIR) counts as empty here: the checklist must still load
  const count = (f) => { try { return readLines(CONDUCTOR_IO, f).length; } catch { return 0; } };
  let ask = null;
  try {
    const x = loadJson(askFile(group), null);
    if (x && typeof x === 'object' && typeof x.text === 'string') ask = { at: x.at || null, text: x.text };
  } catch {}
  const members = allProjects().filter((p) => p.group === group);
  // one entry per lead chat slot: slot `lead` always, `lead-2` and `lead-3` only when their state file exists or their
  // chat is live (plan 3f D6)
  const leads = members.flatMap((p) => {
    const lp = leadChatProj(p.name);
    return LEAD_SLUGS.flatMap((slug) => {
      const lc = chats.get('lead:' + p.name + '/' + slug);
      let has = slug === LEAD_SLUG || !!lc;
      if (!has && lp) try { has = existsSync(chatFile(lp, slug)); } catch {}
      // the permission cards of the slot for its "asks you" card. `buttons`: Allow / Deny show there only for an
      // ASK_BUTTONS tool (Bash) whose whole command shows unchanged; a file tool, a question or a plan gets Open only
      const waits = lc ? [...lc.waits].map(([id, r]) => {
        const w = waitView(id, r);
        return { id, tool: w.tool, what: w.what, description: w.description, buttons: ASK_BUTTONS.has(r.tool_name) && !!w.what && w.what === waitWhat(r) };
      }) : [];
      return has ? [{ project: p.name, lead: slug, live: !!lc, busy: !!(lc && lc.busy), asks: !!(lc && lc.waits.size > 0), waits }] : [];
    });
  });
  const go = [];
  for (const p of members) {
    try { go.push(...await goList(p)); } catch {}
  }
  go.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return {
    ...s,
    queued: count(conductorQueueFile(group)),
    sending: count(conductorSendingFile(group)),
    paused: !!a.paused, live: !!ch, busy: !!(ch && ch.busy), asks: !!(ch && ch.waits.size > 0), context,
    ask, leads, go,
    // the range of the validation rounds picker: the page takes it from here, not from a copy of its own
    rounds: { min: ROUNDS_MIN, max: ROUNDS_MAX },
    // the range of the token limit field (freshAtTokens), for the same reason
    fresh: { min: FRESH_AT_MIN, max: FRESH_AT_MAX },
  };
};

/**
 * Makes the ledger file of `group` from ledgerTemplate() when it is missing (never overwrites), then opens it in VS Code.
 * Returns null for a bad group or a group that no registered project has, { ok: false, output } when the file
 * cannot be written, else { ok: true, path, created }.
 */
const ledgerOpen = (group) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return null;
  const f = ledgerFile(group);
  let created;
  try {
    mkdirSync(path.dirname(f), { recursive: true });
    noteRecover(CONDUCTOR_IO, f);
    writeFileSync(f, ledgerTemplate(group), { flag: 'wx' });
    created = true;
  } catch (e) {
    if (e && e.code === 'EEXIST' && fileState(f) === 'file') created = false;
    else return { ok: false, output: 'Cannot write ' + tilde(f) + ': ' + ((e && e.code) || 'not a file') };
  }
  openFolderInVsCode(f);
  return { ok: true, path: tilde(f), created };
};

/** The longest text of one ledger note. */
const NOTE_MAX = 4000;
/**
 * Adds the note `text` as `- <YYYY-MM-DD HH:MM> <text>` (line ends replaced by spaces) at the end of the `## Notes`
 * section of the ledger of `group` (docs/plans-dashboard.md, "The conductor"). Makes the file from ledgerTemplate()
 * when it is missing, as ledgerOpen() does. When `## Notes` is the last section, it appends the line; else it rewrites
 * the file only when the file did not change since the read. Returns `{ code, body }` of the HTTP answer.
 */
const ledgerNote = (group, text) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return { code: 400, body: { error: 'bad group' } };
  const t = typeof text === 'string' ? text.replace(/[\r\n]+/g, ' ').trim() : '';
  if (!t || t.length > NOTE_MAX) return { code: 400, body: { error: 'bad text' } };
  const f = ledgerFile(group);
  mkdirSync(path.dirname(f), { recursive: true });
  noteRecover(CONDUCTOR_IO, f);
  try { writeFileSync(f, ledgerTemplate(group), { flag: 'wx' }); } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const line = '- ' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ' ' + t;
  const r = addNote(CONDUCTOR_IO, f, line);
  return r.code === 200 ? { code: 200, body: { ok: true, path: tilde(f) } } : { code: r.code, body: { error: r.error } };
};

/**
 * Gives the chat "project" of the conductor of `group`: the fields the chat code reads, with the group folder as its
 * root and state folder (`isGroup: true`). Returns null for a bad group or a group that no registered project has.
 * It makes no folder: chatMessage() makes the group folder when the chat starts.
 */
const groupChatProj = (group) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return null;
  const d = path.join(LEDGER_DIR, group);
  return { name: 'group:' + group, group, isGroup: true, root: d, plansDir: d + '/no-plans', doneDir: d + '/no-plans',
    stateDir: d, logsDir: d + '/logs', hasPipeline: false, launchers: [] };
};

// ---------- sprints: an ordered list of tickets with a goal, a deadline and checkpoints, per group ----------
// Guide: docs/plans-dashboard.md, "Sprints". Pure helpers: sprints.mjs. The conductor proposes (POST /api/sprint),
// the owner confirms, discards and ends in the checklist (POST /api/sprint/status, /discard), the conductor moves the
// deadline (POST /api/sprint/deadline); the watcher checks the checkpoints (sprintTick).

/** The largest sprint file that the server reads. */
const SPRINT_MAX = 64 * 1024;
/** The number of ended sprints that the checklist shows (the newest). */
const ENDED_SHOWN = 5;
/** Gives the folder of the sprint files of `group`. */
const sprintsDir = (group) => path.join(LEDGER_DIR, group, 'sprints');
/** Gives the path of the sprint file `name` of `group`. */
const sprintFile = (group, name) => path.join(sprintsDir(group), name + '.md');
/** Gives the path of the checkpoint state of `group`: `{ <sprint>: { reached: { <id>: at }, missed: { <id>: at } } }`. */
const sprintStateFile = (group) => path.join(LEDGER_DIR, group, 'sprint-state.json');

/**
 * Gives one error per `@<project>` of the sprint `tickets` that is not in `members` (a Set of the group's project
 * names): `@<project> is not a project of the group`, each project once.
 */
const sprintProjectErrors = (tickets, members) => {
  const bad = new Set();
  for (const t of tickets || []) for (const p of t.projects || []) if (!members.has(p)) bad.add(p);
  return [...bad].map((p) => '@' + p + ' is not a project of the group');
};

/**
 * Reads every sprint file of `group` (no count limit). First puts back each `<name>.md` that an interrupted
 * writeIfUnchanged() left as `<name>.md.note-old`. Gives `[{ name, path, file, text, stamp, sprint }]` sorted by name:
 * `stamp` is the stat taken before the read, `sprint` the parseSprint() result, plus one error per `@<project>` of a
 * ticket that is no project of the group. A file over 64 KB, or one that cannot be read, gives the empty parseSprint('')
 * shape with that one error.
 */
const loadSprints = (group) => {
  if (!safeGroup(group)) return [];
  const dir = sprintsDir(group);
  let names = [];
  try { names = readdirSync(dir); } catch { return []; }
  for (const n of names) {
    if (!n.endsWith('.md.note-old')) continue;
    try { noteRecover(CONDUCTOR_IO, path.join(dir, n.slice(0, -'.note-old'.length))); } catch {}
  }
  try { names = readdirSync(dir); } catch { return []; }
  const members = new Set(allProjects().filter((p) => p.group === group).map((p) => p.name));
  const out = [];
  for (const n of names.sort()) {
    if (!n.endsWith('.md') || !safeSprintName(n.slice(0, -3))) continue;
    const f = path.join(dir, n), name = n.slice(0, -3);
    const stamp = CONDUCTOR_IO.stat(f);
    const broken = (err) => ({ ...parseSprint(''), errors: [err] });
    let text = '', sprint;
    if (!stamp) continue;
    if (stamp.size > SPRINT_MAX) sprint = broken('the sprint file is larger than 64 KB');
    else {
      try { text = readFileSync(f, 'utf8'); sprint = parseSprint(text); }
      catch (e) { sprint = broken('cannot read the sprint file: ' + ((e && e.code) || 'unknown')); }
      sprint.errors.push(...sprintProjectErrors(sprint.tickets, members));
    }
    out.push({ name, path: tilde(f), file: f, text, stamp, sprint });
  }
  return out;
};
/**
 * Gives loadSprints(`group`), read once per watcher tick: `cache` is the tick's Map (watchTick()); with no `cache`
 * it reads the files now.
 */
const sprintsOnce = (group, cache) => {
  if (!cache) return loadSprints(group);
  const k = 'sprints:' + group;
  if (!cache.has(k)) cache.set(k, loadSprints(group));
  return cache.get(k);
};
/** Gives the sprints of `group` whose status is `active` and that have no errors (read once per tick with `cache`). */
const activeSprints = (group, cache) => sprintsOnce(group, cache).filter((s) => s.sprint.status === 'active' && !s.sprint.errors.length);
/** Gives the path of the "Waits for" notes of `group`: `{ <sprint>: { <ref key>: { text, at } } }` (sprintRefKey()). */
const sprintNotesFile = (group) => path.join(LEDGER_DIR, group, 'sprint-notes.json');
/** Gives the saved "Waits for" notes of `group` (an object; a missing or bad file gives {}). */
const loadSprintNotes = (group) => {
  const s = loadJson(sprintNotesFile(group), {});
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
};
/**
 * Sets the "Waits for" note of one ticket of a sprint (POST /api/sprint/note, dash sprint-note): the body is
 * `{ group, name, ref, text }`; an empty `text` removes the note. The sprint must be proposed or active and list the
 * ticket; the text is one line of at most SPRINT_NOTE_MAX characters. Gives `{ code, body }`.
 * Example: `{ group: 'acme', name: 'lang-demo', ref: '#42', text: 'merge after #41' }` shows "merge after #41" in the row of #42.
 */
const sprintNote = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  const key = sprintRefKey(b.ref);
  if (!key) return no(400, 'bad ref');
  const text = typeof b.text === 'string' ? b.text.trim() : null;
  if (text == null || text.length > SPRINT_NOTE_MAX || /[\r\n]/.test(text)) return no(400, 'bad text: one line of at most ' + SPRINT_NOTE_MAX + ' characters');
  const s = loadSprints(group).find((x) => x.name === name);
  if (!s) return no(404, 'sprint not found');
  if (s.sprint.status !== 'proposed' && s.sprint.status !== 'active') return no(409, 'sprint ' + name + ' is ' + (s.sprint.status || 'without a good Status line'));
  if (!s.sprint.tickets.some((t) => sprintRefKey(t.ref) === key)) return no(404, b.ref + ' is not a ticket of sprint ' + name);
  const all = loadSprintNotes(group);
  const mine = { ...(all[name] || {}) };
  if (text) mine[key] = { text, at: new Date().toISOString() };
  else delete mine[key];
  const next = { ...all, [name]: mine };
  if (!Object.keys(mine).length) delete next[name];
  const f = sprintNotesFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
  renameSync(tmp, f);
  return { code: 200, body: { ok: true, cleared: !text } };
};
/** Gives the saved checkpoint state of `group` (an object; a missing or bad file gives {}). */
const loadSprintState = (group) => {
  const s = loadJson(sprintStateFile(group), {});
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
};

/**
 * Gives the `sprints` field of GET /api/ledger for `group`; `st` is the parsed /api/state body. Each sprint is its
 * sprintView() (the group's planRows() and the saved checkpoint times) with `name`, `path`, `status`, `endedAt` (the file time of an ended sprint, else null), `others` (the
 * plans that are not archived and not done and whose Sprint line names it while it is not active: `{ project, slug, title }`) and, per ticket, `alsoIn` (sprintOverlaps())
 * and `note` (its "Waits for" note `{ text, at }`, sprintNote(), or null).
 * A Sprint line of an active plan with no file gives one `status: 'missing'` entry. Sorted: active by priority and
 * name, proposed, the others (missing, no good status), then the ended ones (only the 5 newest, unless `all`).
 */
const sprintsState = (group, st, { all = false } = {}) => {
  const now = Date.now();
  const rows = planRows(groupProjects(group, st), now, STALE_RUN_MS);
  const saved = loadSprintState(group), notes = loadSprintNotes(group);
  const files = loadSprints(group);
  const live = files.filter((s) => s.sprint.status === 'proposed' || s.sprint.status === 'active')
    .map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
  // a done plan of an ended sprint is history, not a warning: only the plans that can still run count
  const open = (r) => !r.archived && r.step !== 'done';
  const othersOf = (name) => rows.filter((r) => r.sprint === name && open(r)).map((r) => ({ project: r.project, slug: r.slug, title: r.title }));
  const list = files.map((s) => {
    const v = sprintView(s.name, s.sprint, rows, saved[s.name], now);
    const overlaps = new Map(sprintOverlaps(s.name, s.sprint.tickets, live).map((o) => [o.ref, o.sprints]));
    return {
      ...v, name: s.name, path: s.path, status: s.sprint.status, mtime: s.stamp ? s.stamp.mtimeMs : 0,
      tickets: v.tickets.map((t) => ({ ...t, alsoIn: overlaps.get(t.ref) || [], note: (notes[s.name] || {})[sprintRefKey(t.ref)] || null })),
      others: s.sprint.status === 'active' ? [] : othersOf(s.name),
      // End changes only the Status line, so the file time of an ended sprint is the time it ended (or was last edited)
      endedAt: s.sprint.status === 'ended' && s.stamp ? new Date(s.stamp.mtimeMs).toISOString() : null,
    };
  });
  const have = new Set(files.map((s) => s.name));
  for (const name of new Set(rows.filter((r) => r.sprint && open(r) && !have.has(r.sprint)).map((r) => r.sprint)))
    list.push({ name, path: null, status: 'missing', priority: null, deadline: null, deadlineText: null, everythingElse: null,
      goal: '', tickets: [], checkpoints: [], holds: [], cut: '', errors: [], done: false, mtime: 0, endedAt: null, others: othersOf(name) });
  const rank = (s) => (s.status === 'active' ? 0 : s.status === 'proposed' ? 1 : s.status === 'ended' ? 3 : 2);
  const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? b.mtime - a.mtime : 0)
    || (rank(a) === 0 ? (a.priority ?? 100) - (b.priority ?? 100) : 0) || byName(a, b));
  const ended = list.filter((s) => s.status === 'ended');
  const cut = all ? list : [...list.filter((s) => s.status !== 'ended'), ...ended.slice(0, ENDED_SHOWN)];
  return cut.map(({ mtime, ...s }) => s);
};

/**
 * Proposes the sprint of the body `b` of POST /api/sprint (D5, D6): builds the file with sprintText(), checks it with
 * parseSprint(), and writes it as a new file, or over a file whose status is `proposed` (writeIfUnchanged()). An active
 * or ended sprint is never changed. Returns `{ code, body }`; a good answer is `{ ok, path, priority, replaced, overlaps }`.
 */
const sprintPropose = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  const now = Date.now();
  const dl = typeof b.deadline === 'string' ? parseTime(b.deadline) : null;
  if (dl == null || dl <= now) return no(400, 'bad deadline');
  if (Array.isArray(b.checkpoints)) for (const c of b.checkpoints) {
    const m = typeof c === 'string' && c.trim().match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\b/);
    if (m && !(parseTime(m[1]) > now)) return no(400, 'bad checkpoints');
  }
  const f = sprintFile(group, name);
  mkdirSync(path.dirname(f), { recursive: true });
  noteRecover(CONDUCTOR_IO, f);
  const others = loadSprints(group).filter((s) => s.name !== name);
  const stamp = CONDUCTOR_IO.stat(f);
  let old = null;
  if (stamp) {
    old = parseSprint(CONDUCTOR_IO.read(f));
    if (!old.status) return no(409, 'sprint ' + name + ' has no good Status line: the owner edits it with ✎ Edit');
    if (old.status !== 'proposed') return no(409, 'sprint ' + name + ' is ' + old.status + ': the owner edits it with ✎ Edit');
  }
  let priority = b.priority;
  if (priority == null) {
    if (old && old.priority) priority = old.priority;
    else {
      const ps = others.filter((s) => s.sprint.status === 'active' || s.sprint.status === 'proposed').map((s) => s.sprint.priority || 0);
      priority = ps.length ? Math.min(99, Math.max(...ps) + 1) : 1;
    }
  }
  const text = sprintText({ ...b, name, priority });
  if (typeof text !== 'string') return no(400, text.error);
  const parsed = parseSprint(text);
  // an @<project> of no project of the group is an error of the file too (loadSprints()): such a sprint cannot be confirmed
  parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(allProjects().filter((p) => p.group === group).map((p) => p.name))));
  if (parsed.errors.length) return no(400, parsed.errors[0]);
  if (stamp) {
    if (!writeIfUnchanged(CONDUCTOR_IO, f, stamp, text)) return no(409, 'sprint changed, try again');
  } else {
    try { writeFileSync(f, text, { flag: 'wx' }); }
    catch (e) { if (e && e.code === 'EEXIST') return no(409, 'sprint changed, try again'); throw e; }
  }
  const live = others.filter((s) => s.sprint.status === 'proposed' || s.sprint.status === 'active')
    .map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
  return { code: 200, body: { ok: true, path: tilde(f), priority, replaced: !!stamp, overlaps: sprintOverlaps(name, parsed.tickets, live) } };
};

/**
 * Sets the status of a sprint for the owner's Confirm (`active`) or End (`ended`) in the checklist (D7). Confirm needs a
 * proposed sprint with no errors whose deadline and checkpoint times are in the future. Only the Status line changes
 * (writeIfUnchanged()). The event `sprint-confirmed` or `sprint-ended` goes to the group only in the dashboard that
 * holds the watcher lock (D8). Returns `{ code, body }`.
 */
const sprintStatus = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  const to = b.status;
  if (to !== 'active' && to !== 'ended') return no(400, 'bad status');
  const s = loadSprints(group).find((x) => x.name === name);
  if (!s) return no(404, 'sprint not found');
  const cur = s.sprint.status;
  if (to === 'active') {
    if (cur !== 'proposed') return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed sprint can be confirmed');
    if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
    const now = Date.now();
    if (!(s.sprint.deadline > now)) return no(409, 'the deadline has passed: edit it first');
    const late = s.sprint.checkpoints.find((c) => c.at != null && c.at <= now);
    if (late) return no(409, 'checkpoint ' + late.text + ' has passed: edit it first');
  } else if (cur !== 'proposed' && cur !== 'active') {
    return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed or active sprint can end');
  }
  const text = setSprintStatus(s.text, to);
  if (text == null || !writeIfUnchanged(CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
  if (holdsLock()) {
    try {
      addEvents(groupChatProj(group), [{ type: to === 'active' ? 'sprint-confirmed' : 'sprint-ended', sprint: name }]);
      conductorSoon(group);
    } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
  }
  return { code: 200, body: { ok: true, status: to } };
};

/**
 * Moves the deadline of a proposed or active sprint (POST /api/sprint/deadline, dash sprint-deadline): the body is
 * `{ group, name, deadline }` with a future `YYYY-MM-DD HH:MM`. Only the Deadline line changes (writeIfUnchanged()); a
 * deadline before a checkpoint time is refused with that error of the file. The new deadline is a new checkpoint, so a
 * missed old deadline no longer counts. The event `sprint-deadline` goes to the group only in the dashboard that holds
 * the watcher lock. Returns `{ code, body }`; a good answer is `{ ok, from, to }`.
 * Example: `{ group: 'acme', name: 'demo', deadline: '2026-12-05 20:00' }` gives `{ ok: true, from: '2026-12-05 14:00', to: '2026-12-05 20:00' }`.
 */
const sprintDeadline = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  const to = typeof b.deadline === 'string' ? b.deadline.trim() : '';
  const at = parseTime(to);
  if (at == null) return no(400, 'bad deadline: YYYY-MM-DD HH:MM');
  if (!(at > Date.now())) return no(400, 'bad deadline: the time has passed');
  const s = loadSprints(group).find((x) => x.name === name);
  if (!s) return no(404, 'sprint not found');
  const cur = s.sprint.status;
  if (cur !== 'proposed' && cur !== 'active') return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed or active sprint gets a new deadline');
  const text = setSprintHeader(s.text, 'Deadline', to);
  if (text == null) return no(409, 'the sprint has no Deadline line: the owner edits it with ✎ Edit');
  const parsed = parseSprint(text);
  parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(allProjects().filter((p) => p.group === group).map((p) => p.name))));
  if (parsed.errors.length) return no(409, 'the sprint has errors: ' + parsed.errors[0]);
  if (!writeIfUnchanged(CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
  const from = s.sprint.deadlineText;
  if (cur === 'active' && holdsLock()) {
    try {
      addEvents(groupChatProj(group), [{ type: 'sprint-deadline', sprint: name, from, to }]);
      conductorSoon(group);
    } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
  }
  return { code: 200, body: { ok: true, from, to } };
};

/**
 * Adds one ticket to a proposed or active sprint (POST /api/sprint/ticket, dash sprint-add): the body is
 * `{ group, name, ticket, after }`, with `ticket` as a ticket line (`#73 label @project`) and `after` an optional ref
 * of the sprint. Only the Tickets section changes (addSprintTicket(), writeIfUnchanged()). The owner keeps removing
 * and reordering tickets with ✎ Edit. The event `sprint-ticket` goes to the group only in the dashboard that holds the
 * watcher lock, for an active sprint. Returns `{ code, body }`; a good answer is `{ ok, ref, position }`.
 * Example: `{ group: 'acme', name: 'demo', ticket: '#73 Slots @acme-web', after: '#58' }` gives `{ ok: true, ref: '#73', position: 3 }`.
 */
const sprintAddTicket = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  if (typeof b.ticket !== 'string') return no(400, 'bad ticket');
  if (b.after != null && typeof b.after !== 'string') return no(400, 'bad after');
  const s = loadSprints(group).find((x) => x.name === name);
  if (!s) return no(404, 'sprint not found');
  const cur = s.sprint.status;
  if (cur !== 'proposed' && cur !== 'active') return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed or active sprint gets a new ticket');
  const text = addSprintTicket(s.text, b.ticket, b.after || '');
  if (typeof text !== 'string') return no(text.error === 'bad ticket' ? 400 : 409, text.error);
  const parsed = parseSprint(text);
  parsed.errors.push(...sprintProjectErrors(parsed.tickets, new Set(allProjects().filter((p) => p.group === group).map((p) => p.name))));
  if (parsed.errors.length) return no(409, 'the sprint has errors: ' + parsed.errors[0]);
  if (!writeIfUnchanged(CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
  const ref = b.ticket.trim().split(/\s+/)[0];
  const position = parsed.tickets.findIndex((t) => t.ref === ref) + 1;
  if (cur === 'active' && holdsLock()) {
    try {
      addEvents(groupChatProj(group), [{ type: 'sprint-ticket', sprint: name, ref, position }]);
      conductorSoon(group);
    } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
  }
  return { code: 200, body: { ok: true, ref, position } };
};

/**
 * Removes the file of a proposed sprint for the owner's Discard in the checklist (POST /api/sprint/discard), with its
 * "Waits for" notes: the body is `{ group, name }`. An active or ended sprint is never removed (409: end it). A file that
 * changed after the read gives 409. The event `sprint-discarded` goes to the group only in the dashboard that holds the
 * watcher lock. Returns `{ code, body }`.
 */
const sprintDiscard = (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return no(400, 'bad group');
  const name = b.name;
  if (!safeSprintName(name)) return no(400, 'bad name');
  const s = loadSprints(group).find((x) => x.name === name);
  if (!s) return no(404, 'sprint not found');
  if (s.sprint.status !== 'proposed') return no(409, 'sprint ' + name + ' is ' + (s.sprint.status || 'without a good Status line') + ': only a proposed sprint can be discarded');
  const now = CONDUCTOR_IO.stat(s.file);
  if (!now || !s.stamp || now.size !== s.stamp.size || now.mtimeMs !== s.stamp.mtimeMs) return no(409, 'sprint changed, try again');
  try { unlinkSync(s.file); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
  const all = loadSprintNotes(group);
  if (all[name]) {
    const { [name]: _gone, ...next } = all;
    const f = sprintNotesFile(group), tmp = f + '.tmp.' + process.pid;
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    renameSync(tmp, f);
  }
  if (holdsLock()) {
    try {
      addEvents(groupChatProj(group), [{ type: 'sprint-discarded', sprint: name }]);
      conductorSoon(group);
    } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
  }
  return { code: 200, body: { ok: true } };
};

/** Opens the sprint file of the body `{ group, name }` in VS Code. Returns `{ code, body }`. */
const sprintOpen = (b) => {
  const group = String(b.group || '').toLowerCase();
  if (!groupChatProj(group)) return { code: 400, body: { error: 'bad group' } };
  if (!safeSprintName(b.name)) return { code: 400, body: { error: 'bad name' } };
  const f = sprintFile(group, b.name);
  noteRecover(CONDUCTOR_IO, f);
  if (fileState(f) !== 'file') return { code: 404, body: { error: 'sprint not found' } };
  openFolderInVsCode(f);
  return { code: 200, body: { ok: true, path: tilde(f) } };
};

/**
 * The watcher's sprint step for `group` (D9): drops the saved state of sprints whose file is gone or ended (also with
 * no active sprint), then, when `st` (the parsed /api/state body) is set, gives each checkpoint of each active sprint
 * its first `sprint-checkpoint` (reached) and `sprint-checkpoint-missed` (time passed, not reached) event. The state is
 * saved first, then the events go to the group, then one notification per event (the step 7 rule). `cache` is the
 * tick's Map, so the sprint files are read once per tick.
 */
const sprintTick = async (group, st, cache) => {
  const saved = loadSprintState(group);
  const list = sprintsOnce(group, cache);
  const byName = new Map(list.map((s) => [s.name, s]));
  const next = { ...saved };
  let changed = false;
  for (const k of Object.keys(next)) {
    const s = byName.get(k);
    // a file that is only out of sight for a moment (a stat error, or a write of another dashboard between its
    // rename and its link) keeps its state: a drop would give its reached checkpoints a second event
    const gone = !s && safeSprintName(k) && fileState(sprintFile(group, k)) === 'none' && fileState(sprintFile(group, k) + '.note-old') === 'none';
    if (gone || !safeSprintName(k) || (s && s.sprint.status === 'ended')) { delete next[k]; changed = true; }
  }
  const events = [];
  const act = list.filter((s) => s.sprint.status === 'active' && !s.sprint.errors.length);
  if (st && act.length) {
    const now = Date.now();
    const rows = planRows(groupProjects(group, st), now, STALE_RUN_MS);
    for (const s of act) {
      const r = checkpointChanges(sprintView(s.name, s.sprint, rows, next[s.name], now), next[s.name] || { reached: {}, missed: {} }, now);
      if (r.events.length) { next[s.name] = r.state; events.push(...r.events); }
    }
  }
  if (!changed && !events.length) return;
  fence();
  const f = sprintStateFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
  renameSync(tmp, f);
  if (!events.length) return;
  addEvents(groupChatProj(group), events);
  // the notification rings for the group while one of its projects is not muted (a group's 🔔 mutes all of them),
  // as the triage notification does; the event log and the conductor get the events either way
  const voice = canNotify() ? allProjects().find((p) => p.group === group && !mutedNow(p.name)) : null;
  for (const e of events)
    notifyMac(voice, { title: group + ' · sprint ' + e.sprint, subtitle: e.checkpoint,
      message: e.type === 'sprint-checkpoint' ? 'Checkpoint reached.' : 'Checkpoint missed: the conductor applies the cut rule.' },
    '?checklist=' + encodeURIComponent(group) + '&sprint=' + encodeURIComponent(e.sprint) + '&cp=' + encodeURIComponent(e.id));
};

/**
 * Gives the chat "project" of the lead chat of the registered project `name` (D6): a root chat in the repo root
 * (`isLead: true`, `hasPipeline: false`), with its own state folder `state/<name>/lead/` and a plans folder that
 * holds no plan, so a plan named `lead.md` never mixes with it. Returns null for an unknown project or a project
 * with no group.
 */
const leadChatProj = (name) => {
  const p = safeName(name) ? projByName(String(name)) : null;
  if (!p || !p.group) return null;
  const d = path.join(p.stateDir, 'lead');
  return { name: 'lead:' + p.name, project: p.name, group: p.group, isLead: true, root: p.root, plansDir: d + '/no-plans',
    doneDir: d + '/no-plans', stateDir: d, logsDir: path.join(p.logsDir, 'lead'), hasPipeline: false, launchers: [] };
};

/**
 * Gives the chat of a request `q` that names a group chat (`group`, slug `conductor`) or a lead chat (`lead`, a slug of
 * LEAD_SLUGS: `lead`, `lead-2`, `lead-3`): `{ proj, slug }`. Gives `{ bad: true }` when the chat does not exist, the
 * slug is not one of these or both keys are given, and null when neither key is given (a plan chat). A key counts when
 * it is not null or undefined.
 */
const chatKind = (q) => {
  const g = q.group, l = q.lead;
  if (g == null && l == null) return null;
  if (g != null && l != null) return { bad: true };
  const proj = g != null ? groupChatProj(String(g).toLowerCase()) : leadChatProj(String(l));
  const ok = g != null ? q.slug === CONDUCTOR_SLUG : LEAD_SLUGS.includes(q.slug);
  return proj && ok ? { proj, slug: q.slug } : { bad: true };
};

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
/** Saves the sha256 `hash` of the jump plan `slug` of `proj`: a temporary file of this process, then a rename (as saveGo()). */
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
    return { ok: false, output: 'A jump plan must go into ' + tilde(path.join(proj.root, '.plans')) + '/: the launcher reads only that folder on origin/' + card.base + '.' };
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
    return { ok: false, output: 'Cannot write ' + tilde(file) + ': ' + ((e && e.code) || 'unknown') };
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
    'Push it to origin/' + card.base + ' first, in ' + tilde(proj.root) + ', on branch ' + card.base + ':',
    jumpPushText(proj, card.base, file, subPath),
  ].join('\n');
  return { ok: true, slug, file: tilde(file), output };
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
// --- scout proposals (apps/scout/scout.mjs writes them with status "proposed") ---
// Confirm: a new chat in the repo root runs /skill-1-plan, which writes the plan over the proposal,
// so the plan keeps its card. Dismiss: archived with status "dismissed"; the scout reads that and
// proposes the finding again only when it gets worse.
const scoutConfirmPrompt = (rel) => `/skill-1-plan Turn the scout proposal in ${rel} into a plan.

Read that file first: it says what the scout found, with the evidence. Save the finished plan to that same file and replace the proposal, so the plan keeps its place on the dashboard. Keep the evidence in the plan's Context section.`;
const scoutProposal = (proj, slug) => {
  if (loadMeta(proj)[slug]?.status !== 'proposed') return 'This plan is not a scout proposal that waits for you.';
  if (!existsSync(path.join(proj.plansDir, slug + '.md'))) return 'Plan file not found.';
  return '';
};
const scoutConfirm = async (proj, slug) => {
  const why = scoutProposal(proj, slug);
  if (why) return { ok: false, output: why };
  const before = loadChat(proj, slug);
  // the scout's own session (its summary of the finding) goes on; otherwise a new one
  saveChat(proj, slug, { ...before, root: true, current: before.root ? before.current || null : null, fork: false });
  const rel = path.relative(proj.root, path.join(proj.plansDir, slug + '.md'));
  const r = await chatMessage(proj, slug, { text: scoutConfirmPrompt(rel), mode: 'default', model: 'default' });
  if (!r.ok) { saveChat(proj, slug, before); return r; }
  const m = loadMeta(proj);
  m[slug] = { ...m[slug], status: null };
  saveMeta(proj, m);
  return { ok: true };
};
const scoutDismiss = async (proj, slug) => {
  const why = scoutProposal(proj, slug);
  if (why) return { ok: false, output: why };
  const r = await archivePlan(proj, slug);
  if (!r.ok) return r;
  const m = loadMeta(proj);
  m[slug] = { ...m[slug], status: 'dismissed' };
  saveMeta(proj, m);
  return { ok: true };
};
// --- project chats (the ⌘N sheet): a root chat with no plan file, docs/plans-dashboard.md "New session" ---
/** The slug of a project chat: `chat-` and the stamp of its start. A plan slug starts with a digit, so they never meet. */
const PROJECT_CHAT = /^chat-\d{8}-\d{6}$/;
const NO_PLAN_SKILL = 'This project has no /skill-1-plan. Set it up with /bootstrap-project first.';
/** Gives true when the project has the project skill /skill-1-plan, which a "New plan" chat sends. */
const hasPlanSkill = (proj) => existsSync(path.join(proj.root, '.claude', 'skills', 'skill-1-plan', 'SKILL.md'));
/**
 * Gives every project chat of `proj`, archived ones too, newest first, with only the small fields
 * that the page needs: `{ slug, type, title, createdAt, lastActive, archived, chatting, chatWaits }`.
 * `lastActive` is the time of the last write to the chat's transcript (one stat per chat), else `createdAt`.
 */
const projectChatsOf = (proj) => {
  let names = [];
  try { names = readdirSync(path.join(proj.stateDir, 'ask')); } catch { return []; }
  const dir = transcriptDirFor(proj.root);
  const out = [];
  for (const n of names) {
    const slug = n.endsWith('.json') ? n.slice(0, -5) : '';
    if (!PROJECT_CHAT.test(slug)) continue;
    const a = loadChat(proj, slug);
    if (a.chat !== 'ask' && a.chat !== 'plan') continue;
    const ch = chats.get(proj.name + '/' + slug);
    let lastActive = a.createdAt || null;
    const id = ch?.session || a.current?.id;
    if (id) try { lastActive = statSync(path.join(dir, id + '.jsonl')).mtime.toISOString(); } catch {}
    out.push({ slug, type: a.chat, title: a.title || slug, createdAt: a.createdAt || null, lastActive, archived: !!a.archived,
      chatting: !!(ch?.busy || ch?.bg.size), chatWaits: ch?.waits.size || 0 });
  }
  return out.sort((x, y) => (x.slug < y.slug ? 1 : x.slug > y.slug ? -1 : 0));
};
/**
 * Starts a project chat in the repo root of `proj` with `b = { type: 'ask' | 'plan', text, mode, model }`.
 * The chat starts in `b.mode` (the mode the page last used); a missing or unknown mode gives "Ask before edits" (`default`). A `plan` chat sends
 * `/skill-1-plan <text>`. Gives `{ ok: true, slug }` or `{ ok: false, output }`; a failed start leaves no chat file.
 */
const projectChatStart = async (proj, b) => {
  const type = b.type;
  let text = String(b.text || '').trim();
  // a question can be only a pasted picture; a new plan needs words for /skill-1-plan
  const pics = Array.isArray(b.images) && b.images.length > 0;
  if (!text && (type === 'plan' || !pics)) return { ok: false, output: 'Type a message first.' };
  if (type === 'plan') {
    if (!hasPlanSkill(proj)) return { ok: false, output: NO_PLAN_SKILL };
    // the owner may type the command out of habit: it is sent once (only the whole command, so /skill-1-planner stays)
    text = text.replace(/^\/skill-1-plan(?:\s+|$)/, '');
    if (!text) return { ok: false, output: 'Type a message first.' };
  }
  const slug = 'chat-' + planStamp(new Date());
  const title = text ? text.split('\n').find((l) => l.trim()).trim().slice(0, 80) : 'Question about an image';
  const file = chatFile(proj, slug);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ root: true, current: null, fork: false, chat: type, title, createdAt: new Date().toISOString() }, null, 2), { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') return { ok: false, output: 'A chat with this name exists. Try again in one second.' };
    return { ok: false, output: 'Cannot write ' + tilde(file) + ': ' + ((e && e.code) || 'unknown') };
  }
  let r;
  try {
    // the chat starts in the mode the page last used; chatMessage makes an unknown mode "Ask before edits"
    r = await chatMessage(proj, slug, { text: type === 'plan' ? '/skill-1-plan ' + text : text, images: b.images, mode: b.mode, model: b.model });
  } catch (e) {
    try { rmSync(file, { force: true }); } catch (e2) { console.log('project chat ' + proj.name + ': cannot remove ' + redact(String(e2.code || e2))); }
    console.log('project chat ' + proj.name + ': ' + redact(String(e.message || e)));
    return { ok: false, output: 'The chat could not start (' + ((e && e.code) || 'error') + '). The server log has the details.' };
  }
  if (!r.ok) { rmSync(file, { force: true }); return r; }
  return { ok: true, slug };
};
/**
 * Sets `archived` of a project chat. Gives null when the chat file is missing or is not a project
 * chat, `{ ok: false, output }` while the agent works (a turn or a background task), else `{ ok: true }`.
 */
const projectChatArchive = (proj, slug, archived) => {
  const a = loadChat(proj, slug);
  if (!a.chat) return null;
  const ch = chats.get(proj.name + '/' + slug);
  if (ch && (ch.busy || ch.bg.size)) return { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' };
  saveChat(proj, slug, { ...a, archived });
  return { ok: true };
};
// --- the 🔭 Scout drawer: what is set up on this Mac, each project's last run, the log, Run now ---
const SCOUT_CFG = path.join(HOME, '.claude', 'scout.json');
const SCOUT_LOG = path.join(CENTRAL, 'logs', 'scout.log');
const SCOUT_SCRIPT = path.join(DASH_REPO, 'apps', 'scout', 'scout.mjs');
const SCOUT_PLIST = path.join(HOME, 'Library', 'LaunchAgents', 'com.plans-dashboard.scout.plist');
const SCOUT_LOCK = path.join(CENTRAL, 'scout.lock');
let scoutChild = null;
// a run in progress, started here or by launchd: the scout writes its pid to scout.lock
const scoutRunning = () => {
  const l = loadJson(SCOUT_LOCK, null);
  if (!l || !l.pid) return scoutChild ? { startedAt: null } : null;
  try { process.kill(l.pid, 0); return { startedAt: l.startedAt || null }; } catch { return scoutChild ? { startedAt: null } : null; }
};
// the profile names in ~/.aws/config and ~/.aws/credentials, without reading any key
const awsProfiles = () => {
  const names = new Set();
  for (const f of ['config', 'credentials']) {
    let t = '';
    try { t = readFileSync(path.join(HOME, '.aws', f), 'utf8'); } catch {}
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
const scoutStatus = () => {
  const cfg = loadJson(SCOUT_CFG, null), profiles = awsProfiles();
  const projects = Object.entries((cfg && cfg.projects) || {}).map(([name, c]) => ({
    name, registered: !!projByName(name), checks: c.checks || null,
    aws: c.aws && c.aws.profile ? { profile: c.aws.profile, ok: profiles.has(c.aws.profile) } : null,
    ...(({ lastRun, learn, checkRuns }) => ({ lastRun: lastRun || null, learn: learn || null, checkRuns: checkRuns || {} }))(loadJson(path.join(CENTRAL, 'state', name, 'scout.json'))),
    checksOn: c.checks || null,
    runs: loadJson(path.join(CENTRAL, 'state', name, 'scout-runs.json'), []),
  }));
  const running = scoutRunning();
  return {
    config: !!cfg, configPath: tilde(SCOUT_CFG), example: tilde(path.join(DASH_REPO, 'scripts', 'scout.example.json')),
    script: tilde(SCOUT_SCRIPT), docs: tilde(path.join(DASH_REPO, 'docs', 'scout.md')),
    installed: scoutInstalled(), mac: process.platform === 'darwin',
    notifier: NOTIFIERS.some((f) => existsSync(f)),
    running: !!running, startedAt: (running || {}).startedAt || null,
    current: running ? loadJson(path.join(CENTRAL, 'scout-current.json'), null) : null,
    projects, logPath: tilde(SCOUT_LOG), log: logTail(SCOUT_LOG, 200),
  };
};
// Unmute a check or one finding: the scout counts only what happens after this moment
const scoutUnmute = (b) => {
  if (!safeName(b.project) || !projByName(b.project)) return { ok: false, output: 'Unknown project.' };
  const what = b.check ? 'check:' + String(b.check) : b.key ? 'key:' + String(b.key) : '';
  if (!what || what.length > 300) return { ok: false, output: 'Say which check or finding to unmute.' };
  const f = path.join(CENTRAL, 'state', b.project, 'scout.json'), st = loadJson(f, null);
  if (!st) return { ok: false, output: 'The scout has not run for this project yet.' };
  st.unmuted = { ...(st.unmuted || {}), [what]: new Date().toISOString() };
  if (st.learn) {
    if (b.check) delete (st.learn.mutedChecks || {})[b.check];
    if (b.key) delete (st.learn.mutedKeys || {})[b.key];
  }
  writeFileSync(f, JSON.stringify(st, null, 2) + '\n');
  return { ok: true };
};
// ▶ Run now: the same run as the 07:00 job, into the same log
const scoutRun = () => {
  if (scoutRunning()) return { ok: false, output: 'The scout is already running.' };
  if (!existsSync(SCOUT_CFG)) return { ok: false, output: 'Set up ' + tilde(SCOUT_CFG) + ' first.' };
  mkdirSync(path.dirname(SCOUT_LOG), { recursive: true });
  const fd = openSync(SCOUT_LOG, 'a');
  // its own process group: a dashboard restart does not stop the run, and scout.lock shows it again
  const child = spawn(process.execPath, [SCOUT_SCRIPT], { env: ENV, stdio: ['ignore', fd, fd], detached: true });
  child.unref();
  closeSync(fd);
  scoutChild = child;
  const done = () => { if (scoutChild === child) scoutChild = null; };
  child.on('exit', done);
  child.on('error', done);
  return { ok: true };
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
/** Runs `gh` like gh(), but keeps the answer as bytes (a Buffer), for pictures. */
const ghBytes = (proj, args) =>
  new Promise((resolve) => {
    execFile('gh', args, { cwd: proj.root, env: ENV, timeout: 30000, maxBuffer: PR_IMAGE_MAX + 1024 * 1024, encoding: 'buffer' },
      (err, stdout, stderr) => resolve(err
        ? { ok: false, output: String(stderr || err.message).trim() || 'gh failed' }
        : { ok: true, out: stdout }));
  });
// GitHub refuses the whole-PR diff above 300 files (HTTP 406). The files list goes up to 3000
// files, each with its own patch (none for binary or very large files), so the page gets the
// same unified diff text, put together file by file.
async function prDiffFromFiles(proj, n) {
  const r = await gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/pulls/' + n + '/files?per_page=100',
    '--jq', '.[] | {filename, previous_filename, status, patch, changes}']);
  if (!r.ok) return r;
  const out = [];
  for (const line of r.out.split('\n')) {
    if (!line.trim()) continue;
    const f = JSON.parse(line), old = f.previous_filename || f.filename;
    out.push('diff --git a/' + old + ' b/' + f.filename);
    if (f.status === 'added') out.push('new file mode 100644');
    else if (f.status === 'removed') out.push('deleted file mode 100644');
    else if (f.status === 'renamed') out.push('rename from ' + old, 'rename to ' + f.filename);
    if (f.patch) out.push('--- a/' + old, '+++ b/' + f.filename, f.patch);
    else if (f.changes) out.push('GitHub sends no patch for this file');
  }
  return { ok: true, diff: out.join('\n') + '\n' };
}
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
  const trusted = loadQuestionSettings(group).trustedLogins;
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

// ---------- board: a column of a group's GitHub Projects board (gh CLI) ----------
// The conductor reads one column with dash board to propose a sprint from it. The board is read only when someone asks
// (never on a timer); the checklist never reads it. Pure helpers: board.mjs. Guide: docs/plans-dashboard.md, "Sprints".

/**
 * The cache of the board reads: `<group>|<board>|<column lower case>` (or `<group>|<board>|` for the columns) ->
 * `{ at, value, loading }`. It holds only the parsed gh result (the columns, or the gh items), for PR_TTL.
 */
const boardCache = {};
/** The column of a board read: 1 to 60 characters, no `"`, no `\` and no line end (it goes into the gh query). */
const BOARD_COLUMN_RE = /^[^"\\\r\n]{1,60}$/;
/**
 * Gives the error text of a failed board read: the update hint when gh does not know `--query` (an old gh), the scope
 * hint when gh names the project scope, else ghProblem().
 */
const boardProblem = (out) => (/unknown flag: --query/i.test(out) ? 'gh is too old for board columns: update gh (it needs project item-list --query)'
  : /read:project/i.test(out) || (/\bproject\b/i.test(out) && /scope/i.test(out))
    ? 'gh needs the project scope: run gh auth refresh -s read:project' : ghProblem(out));
/**
 * Reads the board with `gh <args>` in the folder of `proj`, once at a time per cache `key` (two calls during a read
 * share its promise), and gives `{ ok: true, value }` or `{ ok: false, error }`. `parse` turns the gh JSON into the
 * value to keep, or `{ error }`. A good value is kept for PR_TTL; a failed read is not kept.
 */
const boardRead = (key, proj, args, parse) => {
  const now = Date.now();
  for (const k of Object.keys(boardCache)) if (!boardCache[k].loading && now - boardCache[k].at > PR_TTL) delete boardCache[k];
  const c = boardCache[key];
  if (c && c.loading) return c.loading;
  if (c) return Promise.resolve({ ok: true, value: c.value });
  const e = boardCache[key] = { at: 0, value: null, loading: null };
  const drop = (error) => { if (boardCache[key] === e) delete boardCache[key]; return { ok: false, error }; };
  return e.loading = gh(proj, args).catch((x) => ({ ok: false, output: String(x.message) })).then((r) => {
    e.loading = null;
    if (!r.ok) return drop(boardProblem(r.output));
    let v = null;
    try { v = parse(JSON.parse(r.out)); } catch {}
    if (!v || v.error) return drop((v && v.error) || 'gh gave no board data');
    e.at = Date.now();
    e.value = v;
    return { ok: true, value: v };
  });
};
/**
 * Reads the GitHub Projects board of `group` (GET /api/board, plan 3c-2). With no `column` (null): `{ board, columns }`.
 * With a column: `{ board, column, items, skipped, full }` (boardItems()), where `project` and `alsoIn` come from the
 * registry and the sprint files of now, also when the gh items come from the cache. The column is checked as sent
 * (a line end anywhere gives 400 `bad column`), then used without its outer spaces. Returns `{ code, body }`.
 */
const readBoard = async (group, column) => {
  const no = (code, error) => ({ code, body: { error } });
  if (!groupChatProj(group)) return no(400, 'bad group');
  if (column != null && (!BOARD_COLUMN_RE.test(column) || !column.trim())) return no(400, 'bad column');
  if (column != null) column = column.trim();
  const board = loadConductor(group).board;
  if (!board) return no(409, 'no board for ' + group + ': set it in the conductor bar or with dash board ' + group + ' --set <owner>/<number>');
  // the registry members of the group, as conductorState() reads them; gh runs in the folder of the first GitHub repo
  const members = allProjects().filter((p) => p.group === group && repoOf(p.issuesUrl));
  if (!members.length) return no(409, 'no GitHub repo in ' + group);
  const proj = members[0];
  const cols = await boardRead(group + '|' + board + '|', proj, boardArgs(board), boardColumns);
  if (!cols.ok) return no(502, cols.error);
  if (column == null) return { code: 200, body: { board, columns: cols.value.map((name) => ({ name })) } };
  // the board's own spelling of the column: it matches the checked column without case and without outer spaces (the
  // route trims the asked column), so it has no `"` either
  const name = cols.value.find((c) => c.trim().toLowerCase() === column.toLowerCase());
  if (!name) return no(400, 'no column ' + column + ': the columns are ' + cols.value.join(', '));
  // the cache keeps only the fields that boardItems() reads, not the issue bodies
  const slim = (it) => (it && typeof it === 'object' ? {
    title: it.title, priority: it.priority, size: it.size,
    content: it.content && typeof it.content === 'object'
      ? { type: it.content.type, repository: it.content.repository, number: it.content.number, title: it.content.title } : null,
  } : null);
  const read = await boardRead(group + '|' + board + '|' + name.toLowerCase(), proj, boardArgs(board, name),
    (v) => (v && Array.isArray(v.items) ? { items: v.items.slice(0, BOARD_ITEMS_MAX + 1).map(slim) } : { error: 'gh gave no item list' }));
  if (!read.ok) return no(502, read.error);
  const projects = members.map((p) => ({ name: p.name, repo: repoOf(p.issuesUrl).toLowerCase() }));
  const others = loadSprints(group).map((s) => ({ name: s.name, status: s.sprint.status, tickets: s.sprint.tickets }));
  // the proposed and active sprints that hold the ticket; `maybe` when a sprint names only the bare #<n> (3c D18)
  const overlapsOf = (ref) => {
    const t = parseRef(ref);
    if (!t) return [];
    return ((sprintOverlaps('', [t], others)[0] || {}).sprints || []).map((s) => ({ name: s.name, status: s.status, maybe: !!s.may }));
  };
  return { code: 200, body: { board, column: name, ...boardItems(read.value, projects, overlapsOf) } };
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
        sessions: ss.map((s) => ({ ...s, dir: tilde(s.dir) })),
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
// the merge methods a repo allows and the viewer's default, read once per server run
const repoMerge = {};
const mergeSettings = async (proj) => {
  if (!repoMerge[proj.root]) {
    const r = await gh(proj, ['repo', 'view', '--json',
      'mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed,viewerDefaultMergeMethod,viewerPermission']);
    if (!r.ok) return { methods: ['merge'], default: 'merge' };
    const m = JSON.parse(r.out);
    repoMerge[proj.root] = {
      methods: [m.mergeCommitAllowed && 'merge', m.squashMergeAllowed && 'squash', m.rebaseMergeAllowed && 'rebase'].filter(Boolean),
      default: String(m.viewerDefaultMergeMethod || 'MERGE').toLowerCase(),
      admin: m.viewerPermission === 'ADMIN',   // may merge past the branch rules (--admin)
    };
  }
  return repoMerge[proj.root];
};
// After a merge, bring the main checkout (never a worktree) up to date, so the merged plan
// shows in done/ and the local code matches. Fast-forward only, and only on the base branch.
const gitIn = (root, args) =>
  new Promise((resolve) => execFile('git', ['-C', root, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0' }, timeout: 120000 }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || '').trim(), err: String(stderr || (err && err.message) || '').trim() })));
const pullRoot = async (proj, base) => {
  const where = tilde(proj.root);
  // a dash push holds the root (plan 3e D8): no git call; the next push fast-forwards local <base> itself
  const held = busyOf(proj.root);
  if (held.push) return 'Not pulled: a plan push runs in ' + where + '. Pull by hand.';
  busySet(proj.root, { ...held, pulls: held.pulls + 1 });
  try { return await pullRootNow(proj, base, where); } finally {
    const now = busyOf(proj.root);
    busySet(proj.root, { ...now, pulls: Math.max(0, now.pulls - 1) });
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
// The same fields as `gh pr view --json`, read with the REST API. Used when GitHub refuses
// GraphQL (its rate limit is shared with other tools and agents), so the PR tab still opens.
// REST has no "review required": reviewDecision is only APPROVED, CHANGES_REQUESTED or null.
const prViewRest = async (proj, n) => {
  const p = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n]);
  if (!p.ok) return p;
  const d = JSON.parse(p.out), sha = d.head.sha;
  const [runs, status, reviews] = await Promise.all([
    gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/commits/' + sha + '/check-runs?per_page=100',
      '--jq', '.check_runs[] | {__typename: "CheckRun", name, status: (.status | ascii_upcase), conclusion: ((.conclusion // "") | ascii_upcase)}']),
    gh(proj, ['api', 'repos/{owner}/{repo}/commits/' + sha + '/status',
      '--jq', '.statuses[] | {__typename: "StatusContext", context, state: (.state | ascii_upcase)}']),
    gh(proj, ['api', '--paginate', 'repos/{owner}/{repo}/pulls/' + n + '/reviews?per_page=100', '--jq', '.[] | {user: .user.login, state}'])]);
  const rows = (r) => r.ok ? r.out.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
  const last = {};   // each reviewer's newest approve or change request counts, as on GitHub
  for (const v of rows(reviews)) if (v.state === 'APPROVED' || v.state === 'CHANGES_REQUESTED') last[v.user] = v.state;
  const votes = Object.values(last);
  return { ok: true, pr: {
    number: d.number, title: d.title, body: d.body || '', url: d.html_url, isDraft: d.draft,
    state: d.merged_at ? 'MERGED' : d.state === 'open' ? 'OPEN' : 'CLOSED',
    baseRefName: d.base.ref, headRefName: d.head.ref, headRefOid: sha,
    mergeable: d.mergeable === true ? 'MERGEABLE' : d.mergeable === false ? 'CONFLICTING' : 'UNKNOWN',
    mergeStateStatus: String(d.mergeable_state || 'unknown').toUpperCase(),
    additions: d.additions, deletions: d.deletions, changedFiles: d.changed_files, commits: d.commits,
    reviewDecision: votes.includes('CHANGES_REQUESTED') ? 'CHANGES_REQUESTED' : votes.includes('APPROVED') ? 'APPROVED' : null,
    statusCheckRollup: [...rows(runs), ...rows(status)] } };
};
const prDetail = async (proj, number) => {
  const r = await gh(proj, ['pr', 'view', String(number), '--json',
    'number,title,body,state,isDraft,url,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,additions,deletions,changedFiles,commits,reviewDecision,statusCheckRollup']);
  let pr;
  if (r.ok) pr = JSON.parse(r.out);
  else {
    const rest = await prViewRest(proj, String(number));
    if (!rest.ok) return r;
    pr = rest.pr;
  }
  const checks = { passed: 0, failed: [], running: 0 };
  for (const c of pr.statusCheckRollup || []) {
    const st = c.__typename === 'StatusContext'
      ? (c.state === 'SUCCESS' ? 'passed' : /PENDING|EXPECTED/.test(c.state) ? 'running' : 'failed')
      : (c.status !== 'COMPLETED' ? 'running' : /SUCCESS|NEUTRAL|SKIPPED/.test(c.conclusion) ? 'passed' : 'failed');
    if (st === 'failed') checks.failed.push(c.name || c.context);
    else checks[st]++;
  }
  const { statusCheckRollup, commits, ...rest } = pr;
  // commits on the base that the PR does not have yet: the "Merge <base> in" button shows when > 0
  const [merge, behind] = await Promise.all([mergeSettings(proj), pr.state !== 'OPEN' ? null
    : gh(proj, ['api', 'repos/{owner}/{repo}/compare/' + pr.headRefOid + '...' + pr.baseRefName, '--jq', '.ahead_by'])]);
  const behindBy = behind && behind.ok ? (parseInt(behind.out, 10) || 0) : null;
  return { ok: true, pr: { ...rest, commits: typeof commits === 'number' ? commits : (commits || []).length, checks, merge, behindBy } };
};
// PR pictures (/api/pr-image): the PR's body_html names the signed address of each user-attachments
// picture. One read per PR for 60 s; a failed read is not kept.
const prHtmlCache = new Map();   // proj.root + '#' + n -> { at, p }
/** Gives the `body_html` of PR `n` (a string), or null when gh fails. Kept for 60 s. */
const prHtml = (proj, n) => {
  const key = proj.root + '#' + n, hit = prHtmlCache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.p;
  // drop the old reads, so the store does not keep each PR's body_html for the life of the process
  for (const [k, v] of prHtmlCache) if (Date.now() - v.at >= 60000) prHtmlCache.delete(k);
  const p = gh(proj, ['api', '-H', 'Accept: application/vnd.github.html+json', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '.body_html // ""'])
    .then((r) => {
      if (r.ok) return r.out;
      if (prHtmlCache.get(key)?.p === p) prHtmlCache.delete(key);
      return null;
    });
  prHtmlCache.set(key, { at: Date.now(), p });
  return p;
};
// the downloaded user-attachments pictures, for the life of the process (a signed address lives ~5 minutes)
const prImageCache = imageCache(100, PR_IMAGE_CACHE_MAX);   // proj.root + '#' + n + '#' + id -> { type, data }
/**
 * Gives one picture of PR `n`: `{ code: 200, im: { type, data } }`, `{ code: 400 }` for an address outside the
 * allow rule, or `{ code: 404 }`. A user-attachments picture must be an <img> of that PR's body_html, also when
 * it is kept already; an own-repo picture comes from the repo that the rule checked.
 */
const prImage = async (proj, n, src) => {
  const t = prImageTarget(src, (issuesUrlFor(proj.root).match(/github\.com\/([^/]+\/[^/]+)\/issues\/$/) || [])[1] || '');
  if (!t) return { code: 400 };
  if (t.kind === 'attachment') {
    const html = await prHtml(proj, n);
    const url = html && attachmentUrl(html, t.id);
    if (!url) return { code: 404 };
    const key = proj.root + '#' + n + '#' + t.id;
    const kept = prImageCache.get(key);
    if (kept) return { code: 200, im: kept };
    const im = await readImage(url);
    if (!im) return { code: 404 };
    prImageCache.set(key, im);
    return { code: 200, im };
  }
  // one lookup: the first segment after raw|blob is the ref (plan decision). A ref with '/' (auto/x) is read as
  // ref "auto" and path "x/..."; when that file does not exist the picture shows as a link
  const r = await ghBytes(proj, ['api', '-H', 'Accept: application/vnd.github.raw',
    'repos/' + t.owner + '/' + t.repo + '/contents/' + t.segments.map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(t.ref)]);
  if (!r.ok || r.out.length > PR_IMAGE_MAX) return { code: 404 };
  const type = imageType(r.out);
  return type ? { code: 200, im: { type, data: r.out } } : { code: 404 };
};
// task-list boxes ("- [ ] …") in order, skipping fenced code and HTML comments — the same ones the page draws
// The page drops each comment (`<!--` … `-->`, also over several lines) before it draws, so the text before an
// open `<!--` and the text after its `-->` join into one visible line. That joined line is a box when it starts
// like one.
// Each answer is { line, at }: the line and the column of the visible box's `[`, so a tick never changes a
// bracket inside a comment on the same line.
const taskLines = (body) => {
  const out = []; let fence = false, comment = null;   // comment: the visible characters before an open <!--
  body.split('\n').forEach((line, i) => {
    let from = 0, head = [];
    if (comment) {
      const end = line.indexOf('-->');
      if (end < 0) return;
      head = comment; from = end + 3; comment = null;
    } else {
      if (/^\s*```/.test(line)) { fence = !fence; return; }
      if (fence) return;
    }
    // the characters of the line outside comments, each with its line and column
    const chars = [...head];
    let k = from, open = false;
    while (k < line.length) {
      if (line.startsWith('<!--', k)) {
        const e = line.indexOf('-->', k + 4);
        if (e < 0) { open = true; break; }
        k = e + 3; continue;
      }
      chars.push({ line: i, at: k, c: line[k] }); k++;
    }
    if (open) { comment = chars; return; }
    const m = chars.map((x) => x.c).join('').match(/^(\s*(?:[-*]|\d+[.)])\s+)\[[ xX]\]/);
    if (m) out.push({ line: chars[m[1].length].line, at: chars[m[1].length].at });
  });
  return out;
};
// After an action the PR list is read again before the answer goes back, so the next poll
// already has the new state. The old list stays meanwhile: deleting it left every plan of the
// repo without its PR for a few seconds, and an open PR tab jumped to the plan and back.
const prAction = async (proj, b) => {
  const r = await runPrAction(proj, b);
  const c = prLists[proj.root];
  if (c && c.loading) await c.loading;   // a read that started before the action is stale
  await refreshPrList(proj);
  return r;
};
const runPrAction = async (proj, b) => {
  const n = String(b.number);
  if (!/^\d{1,7}$/.test(n)) return { ok: false, output: 'Bad PR number.' };
  if (b.action === 'ready') return gh(proj, ['pr', 'ready', n]);
  if (b.action === 'draft') return gh(proj, ['pr', 'ready', n, '--undo']);
  if (b.action === 'close')
    return gh(proj, ['pr', 'close', n, ...(b.deleteBranch ? ['--delete-branch'] : [])]);
  if (b.action === 'merge') {
    if (!['merge', 'squash', 'rebase'].includes(b.method)) return { ok: false, output: 'Unknown merge method.' };
    if (!/^[0-9a-f]{40}$/.test(String(b.head))) return { ok: false, output: 'Bad head commit.' };
    // GitHub refuses when someone pushed after the page loaded, so what you reviewed is what merges
    // marked before the merge: the watcher then leaves the pull to this button (no two pulls at once)
    const mark = proj.root + '#' + n;
    buttonMerged.set(mark, Date.now());
    const m = await gh(proj, ['pr', 'merge', n, '--' + b.method, '--match-head-commit', b.head, ...(b.admin ? ['--admin'] : [])]);
    if (!m.ok) { buttonMerged.delete(mark); return m; }
    const v = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{baseRefName: .base.ref, headRefName: .head.ref}']);
    const { baseRefName: base, headRefName: head } = v.ok ? JSON.parse(v.out) : {};
    const notes = [];
    // not `gh pr merge --delete-branch`: it also deletes the local branch, which the run's worktree has checked out
    if (b.deleteBranch && head) {
      const d = await gh(proj, ['api', '-X', 'DELETE',
        'repos/{owner}/{repo}/git/refs/heads/' + head.split('/').map(encodeURIComponent).join('/')]);
      notes.push(d.ok ? 'Deleted the branch on GitHub.' : 'Could not delete the branch on GitHub: ' + d.output);
    }
    notes.push(await pullRoot(proj, base));
    return { ok: true, notes };
  }
  if (b.action === 'task') {
    // read the body fresh, so a tick never overwrites an edit made on GitHub since the page loaded
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + n, '--jq', '{body: (.body // "")}']);
    if (!r.ok) return r;
    const lines = JSON.parse(r.out).body.split('\n');
    const tasks = taskLines(lines.join('\n'));
    const t = tasks[+b.index];
    if (tasks.length !== +b.count || t == null || /[xX]/.test(lines[t.line][t.at + 1]) !== !!b.was)
      return { ok: false, output: 'The PR description changed on GitHub since this page loaded it. It is reloaded now — tick the box again.' };
    lines[t.line] = lines[t.line].slice(0, t.at) + (b.was ? '[ ]' : '[x]') + lines[t.line].slice(t.at + 3);
    return gh(proj, ['pr', 'edit', n, '--body-file', '-'], lines.join('\n'));
  }
  return { ok: false, output: 'Unknown action.' };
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
// the launch queue (docs/plans-dashboard.md, "Launch queue"): one file per plan in line, the cap, the last start
const QUEUE_DIR = path.join(CENTRAL, 'launch-queue');
const GATE_FILE = path.join(CENTRAL, 'launch-gate.json');
const LAST_FILE = path.join(CENTRAL, 'launch-last.json');
// an env value that is not a finite number >= 0 gives the default
const envMs = (name, def) => {
  const raw = String(process.env[name] ?? '').trim();
  const v = raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : def;
};
const QUEUE_MS = envMs('DASH_QUEUE_MS', 30000);      // how often the lock holder starts a plan from the line
const GAP_MS = envMs('DASH_LAUNCH_GAP_MS', 30000);   // the least time between two starts
const MIN_FREE_PCT = 20;                   // the gate holds at this free memory (%) or less
const DEFAULT_MAX_RUNS = 6;                // runs at the same time on the computer, all projects (⚙ Settings)
/** True when the launch queue runs: only together with the watcher (D2). */
const queueOn = () => WATCH_MS > 0 && QUEUE_MS > 0;
const STALE_RUN_MS = 30 * 60 * 1000;       // a "running" report older than this and no process: a dead run
// the PO questions on the tickets (docs/plans-dashboard.md, "Groups and the checklist")
const QUESTION_TTL = 5 * WATCH_MS;                     // a ticket's comments are read again after 5 watcher ticks
const QUESTION_KEEP_MS = 14 * 24 * 60 * 60 * 1000;     // an archived plan's tickets are read while its PR is open or merged this recently
const QUESTION_TICKETS_MAX = 20;                       // at most this many tickets per project, newest plan slug first
const QUESTION_POOL = 5;                               // comment reads at the same time
const QUESTION_TICK_READS = 20;                        // comment reads per watcher tick over all projects
let questionReadsLeft = 0;                             // the reads left in this tick for a project with no list yet; watchTick() sets it
const questionReadsOf = new Map();                     // project name -> its ticket list of the last tick (ticketsToRead)
let questionPicked = new Set();                        // the ticket keys this tick reads: the oldest caches over all projects
const WATCH_LOCK = path.join(CENTRAL, 'watcher.lock');
const EVENTS_KEPT = 5000;
const CRASH_FREE_MS = 60 * 1000;           // the launch gate: a "running" report with no process stops counting after this
const PENDING_MS = 10 * 60 * 1000;        // an auto-start that shows no run after this has failed
const BUTTON_MARK_MS = 60 * 60 * 1000;
// the PR update after a merge (docs/plans-dashboard.md, "Waits for and the event watcher")
const PR_UPDATES_PER_TICK = 3;                   // PR updates per project per tick; the rest wait for the next tick
const PR_UPDATE_MAX_MS = 24 * 60 * 60 * 1000;    // a queued PR that is not updated in this time is dropped
const PR_UPDATE_BUDGET_MS = 5 * 60 * 1000;       // no new PR update after this much time of one project's tick
const PR_UPDATE_DIR = (proj) => path.join(proj.stateDir, 'pr-update');
const PR_UPDATE_BUSY = { ok: false, output: 'A PR update is running in this plan. Try again in a minute.' };
// PR_JQ plus the change time the watcher compares
const WATCH_PR_JQ = PR_JQ.replace(/\}\]$/, ', updatedAt: .updated_at}]');
const OWN_REPO_NOTE = "Not pulled: this is the dashboard's own repo. Pull and restart by hand (AGENTS.md).";
const waitStatus = new Map();     // plan key -> [{ text, met, error }] of the last tick
const launchedNow = new Map();    // plan key -> its `launched` record in watch.json
const buttonMerged = new Map();   // "<root>#<number>" -> when the merge button merged it
const ledgerFailed = new Map();   // "project/slug" -> { src, at, log } of a run the insights ledger could not read
const ledgerLogged = new Set();   // the log paths whose ledger error is logged already

const watchFile = (proj) => path.join(proj.stateDir, 'watch.json');
const eventsFile = (proj) => path.join(proj.stateDir, 'events.jsonl');
const loadWatch = (proj) => {
  const w = loadJson(watchFile(proj), null);
  const blank = { prs: null, outcomes: null, launched: {}, met: {}, waits: {}, errors: {}, subs: {}, triage: null, upgradeStale: null, questions: null,
    prBases: {}, prUpdates: {}, prStops: {}, since: new Date().toISOString(), checkedAt: null };
  return w && typeof w === 'object' ? { ...blank, ...w, since: w.since || blank.since } : blank;
};

// The lock: one JSON file that names the server that runs the watcher. Each side effect of a
// tick checks it first (fence), so a server that lost the lock stops at once.
const LOST_LOCK = new Error('lost the watcher lock');
const psCommand = (pid) => {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 5000 }).trim(); }
  catch { return null; }
};
let ownCommand = null;
const holdsLock = () => { try { return JSON.parse(readFileSync(WATCH_LOCK, 'utf8')).pid === process.pid; } catch { return false; } };
const fence = () => { if (!holdsLock()) throw LOST_LOCK; };
// link() fails when the file exists, so only one server gets it, and the lock is never half written
const linkLock = () => {
  const tmp = WATCH_LOCK + '.' + process.pid;
  ownCommand ??= psCommand(process.pid);
  // a lock with no command line could be judged stale by a server whose ps works: try next tick
  if (!ownCommand) return false;
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, port: PORT, startedAt: new Date().toISOString(), cmd: ownCommand }));
  try { linkSync(tmp, WATCH_LOCK); return true; } catch { return false; } finally { try { unlinkSync(tmp); } catch {} }
};
// stale: unreadable and older than 10 s, a dead PID, or a PID that another program has now
const lockState = () => {
  let raw;
  try { raw = readFileSync(WATCH_LOCK, 'utf8'); } catch { return { gone: true }; }
  let l = null;
  try { l = JSON.parse(raw); } catch {}
  if (!l || typeof l !== 'object') {
    try { return { stale: Date.now() - statSync(WATCH_LOCK).mtimeMs > 10000, pid: null }; } catch { return { gone: true }; }
  }
  const pid = l.pid ?? null;
  if (!pid || !pidAlive(pid)) return { stale: true, pid };
  // a ps call that fails (load, timeout) says nothing: a live holder is never judged stale on it
  const cmd = psCommand(pid);
  if (cmd != null && cmd !== l.cmd) return { stale: true, pid };
  return { stale: false };
};
/** Takes the watcher lock when it is free or stale. Returns true when this server holds it now. */
const takeLock = () => {
  mkdirSync(CENTRAL, { recursive: true });
  if (linkLock()) return true;
  const s = lockState();
  if (s.gone) return linkLock();
  if (!s.stale) return false;
  // only one server can move the stale file away; the others get ENOENT and stop
  const moved = WATCH_LOCK + '.stale.' + process.pid;
  try { renameSync(WATCH_LOCK, moved); } catch { return false; }
  let m = null;
  try { m = JSON.parse(readFileSync(moved, 'utf8')); } catch {}
  const movedPid = m && typeof m === 'object' ? m.pid ?? null : null;
  if (movedPid !== s.pid) {   // another server replaced the lock in between: put it back
    try { linkSync(moved, WATCH_LOCK); } catch {}
    try { unlinkSync(moved); } catch {}
    return false;
  }
  try { unlinkSync(moved); } catch {}
  return linkLock();
};
const saveWatch = (proj, w) => {
  fence();
  mkdirSync(proj.stateDir, { recursive: true });
  const f = watchFile(proj);
  writeFileSync(f + '.tmp', JSON.stringify(w, null, 2) + '\n');
  renameSync(f + '.tmp', f);
};
/**
 * Appends events to the project's events.jsonl, one JSON line each. The file keeps its last 5000 lines.
 * When the conductor of the project's group is on, the same lines go to its queue first.
 */
const addEvents = (proj, list) => {
  if (!list.length) return;
  fence();
  mkdirSync(proj.stateDir, { recursive: true });
  const f = eventsFile(proj), at = new Date().toISOString();
  const lines = list.map((e) => JSON.stringify({ at, project: proj.name, ...e }) + '\n').join('');
  // the conductor's queue first, so a crash between the two writes repeats an event and never loses one (D5)
  // a queue that cannot be written loses the events for the conductor only: the event log and the later watcher steps go on
  // a run that stays running (only its status text moved) is not news for the conductor (plan 3e D19)
  const news = list.filter((e) => !conductorSkips(e));
  if (proj.group && news.length && loadConductor(proj.group).on) {
    const qf = conductorQueueFile(proj.group);
    try {
      mkdirSync(path.dirname(qf), { recursive: true });
      appendFileSync(qf, news.map((e) => JSON.stringify({ at, project: proj.name, ...e }) + '\n').join(''));
    } catch (e) { console.log('conductor ' + proj.group + ': cannot queue ' + news.length + ' events (' + redact(String(e.message || e)) + ')'); }
  }
  appendFileSync(f, lines);
  let t = '';
  try { t = readFileSync(f, 'utf8'); } catch {}
  if (t.split('\n').length - 1 > EVENTS_KEPT) {
    writeFileSync(f + '.tmp', capLines(t, EVENTS_KEPT));
    renameSync(f + '.tmp', f);
  }
};
// the address a click opens: the domain setup-macos.sh gave Caddy, else the local port (the scout's dashUrl)
const dashUrl = () => {
  let host = '';
  try { host = (readFileSync(path.join(CENTRAL, 'caddy-site.caddy'), 'utf8').match(/^([^\s{]+)\s*\{/m) || [])[1] || ''; } catch {}
  return host ? 'https://' + host : 'http://127.0.0.1:' + PORT;
};
/**
 * Gives { title, subtitle, message } of a plan notification, read like a dashboard tab: the project
 * label, what happened and the PR number in the title, the plan title under it, and the detail
 * without links (a click on the notification opens the plan).
 */
const notifyParts = (proj, slug, plan, what, detail) => {
  const pr = plan && plan.pr && plan.pr.number;
  const name = String(plan && plan.title && plan.title !== slug ? plan.title : slug).replace(/^\d{8}-\d{6}-/, '');
  const msg = String(detail || '').replace(/\s*[—–-]?\s*https?:\/\/\S+/g, '').trim();
  return { title: [proj.short || proj.name, what, pr ? 'PR #' + pr : ''].filter(Boolean).join(' · '), subtitle: name, message: msg || what };
};
/** True when this server can send macOS notifications: DASH_NO_NOTIFY is not set, and it runs on macOS or has a DASH_NOTIFIER. */
const canNotify = () => !process.env.DASH_NO_NOTIFY && (!!process.env.DASH_NOTIFIER || process.platform === 'darwin');
/** Gives the flags of one notifier file: `extra` only for Shipyard and the custom DASH_NOTIFIER, never for terminal-notifier. */
const notifierArgsFor = (file, args, extra, custom) => (file === SHIPYARD_NOTIFIER || (!!custom && file === custom) ? [...args, ...extra] : args);
/**
 * Shows a macOS notification of notifyParts() with the first notifier that works (NOTIFIERS: Shipyard with its icon,
 * then terminal-notifier), else osascript. A click opens `query` on the dashboard (not with osascript).
 * `extra` are flags that only Shipyard and a custom DASH_NOTIFIER get (terminal-notifier does not know them);
 * `group` replaces the default group `plans-<query>`. It does not check the watcher lock: notifyMac does.
 */
const notifySend = ({ title, subtitle, message }, query, { extra = [], group } = {}) => {
  if (!canNotify()) return;
  const custom = process.env.DASH_NOTIFIER;
  const msg = redact(message);
  const args = ['-title', title, '-subtitle', subtitle, '-message', msg, '-open', dashUrl() + '/' + query, '-group', group || 'plans-' + query];
  notifyFirst(custom ? [custom] : NOTIFIERS, (f) => notifierArgsFor(f, args, extra, custom)).then((sent) => {
    if (!sent) execFile('osascript', ['-e', `display notification ${JSON.stringify(msg)} with title ${JSON.stringify(title)} subtitle ${JSON.stringify(subtitle)}`], () => {});
  });
};
/**
 * Tells if the registry entry `name` has `mute: true`. It reads the registry file at send time, so a mute that is
 * saved while a watcher tick runs counts for the notifications of that tick.
 */
const mutedNow = (name) => loadRegistry().some((e) => e.name === name && e.mute === true);
/**
 * Shows a watcher notification (notifySend) for the project `proj` only while this server holds the watcher lock
 * (fence). Sends nothing for a muted project (registry `mute`).
 */
const notifyMac = (proj, parts, query) => {
  // canNotify() first: with notifications off, no registry read
  if (!proj || !canNotify() || mutedNow(proj.name)) return;
  fence();
  notifySend(parts, query);
};
const selQuery = (proj, slug) => '?sel=' + encodeURIComponent(proj.name + '/' + slug);
// the tools whose ask shows its target, and the input field that holds it (as toolSummary reads it)
const ASK_TARGET = { Bash: 'command', Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
// the tools whose target is the whole input, so Allow / Deny approves only what the notification shows. A file tool
// shows its path, but Allow would approve the new content too, which nobody saw: no buttons.
const ASK_BUTTONS = new Set(['Bash']);
const ASK_RUNG_KEPT = 20;
/**
 * Rings one notification for a chat permission ask, once per request id (the chat file keeps the last 20 rung ids
 * in `rung`, saved before the notifier runs: at most once, also across a restart). The ask gets Allow / Deny
 * (the Shipyard flags -askProject, -askSlug, -askId) only when the notification shows its whole input unchanged:
 * an ASK_BUTTONS tool (Bash), 1 to 120 printable ASCII characters with no space at the start or the end, no link,
 * and nothing that redact() hides.
 * A file tool ask shows the tool and the path, with no buttons. Every other ask shows the tool name alone. A conductor's or a lead chat's ask never gets the buttons (its answer needs `group` or `lead`), and its click opens the group's checklist. No watcher lock: only the server that owns the chat sees its ask.
 * A muted project (registry `mute`, mutedNow()) rings nothing.
 */
const noteAsk = (ch, id, request) => {
  try {
    if (!canNotify() || !id) return;
    const { proj, slug } = ch;
    // a muted project (registry `mute`) gets no server notification, also for an ask; the id is not marked as rung
    if (!proj.isGroup && mutedNow(proj.name)) return;
    const a = loadChat(proj, slug);
    const rung = Array.isArray(a.rung) ? a.rung : [];
    if (rung.includes(id)) return;
    saveChat(proj, slug, { ...a, rung: [...rung, id].slice(-ASK_RUNG_KEPT) });
    const tool = String(request?.tool_name || 'a tool');
    const field = Object.hasOwn(ASK_TARGET, tool) ? ASK_TARGET[tool] : null;
    const target = field ? request?.input?.[field] : undefined;
    // the notification must show the target exactly: notifyParts() trims the text and removes links, redact() hides secrets
    const full = typeof target === 'string' && /^[\x20-\x7e]{1,120}$/.test(target) && target.trim() === target
      && !/https?:\/\//.test(target) && redact(target) === target;
    const detail = full ? tool + ': ' + target : tool;
    // a conductor's chat (group project "group:<name>") is answered with `group`, a lead chat ("lead:<name>") with
    // `lead`, not `project`: no buttons
    const extra = full && ASK_BUTTONS.has(tool) && !proj.isGroup && !proj.isLead ? ['-askProject', proj.name, '-askSlug', slug, '-askId', String(id)] : [];
    // a click opens the chat: a conductor's chat shows beside its group's checklist, as the other group notifications
    // open; a lead chat shows there too (its lead line has Open)
    const query = proj.isGroup || proj.isLead ? '?checklist=' + encodeURIComponent(proj.group) : selQuery(proj, slug);
    notifySend(notifyParts(proj, slug, null, 'asks for permission', detail), query, { extra, group: 'plans-ask-' + id });
  } catch (e) { console.log('ask notification of ' + ch.key + ': ' + redact(String(e.message || e))); }
};

// a condition names its project by `name`, else by a `short` that only one project has
const findProject = (ref, projects) => {
  const named = projects.find((p) => p.name === ref);
  if (named) return { proj: named };
  const shorts = projects.filter((p) => p.short && p.short === ref);
  if (shorts.length === 1) return { proj: shorts[0] };
  return { reason: shorts.length ? 'two projects have this short name' : 'unknown project' };
};
// one git or gh call per key per tick, shared by every plan that asks
const once = (cache, key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
/**
 * Checks one `Waits for:` condition of a plan. Returns `{ met, error, fix }`: `error` is a short,
 * redacted reason or null; `fix` is true when the owner must change something.
 */
const checkCondition = async (proj, planText, cond, cache, projects) => {
  const fail = (error, fix) => ({ met: false, error: redact(error), fix });
  if (cond.kind === 'bad') return fail('cannot read this condition', true);
  if (cond.kind === 'pr' || cond.kind === 'plan') {
    const f = findProject(cond.project, projects);
    if (!f.proj) return fail(f.reason, true);
    const other = f.proj;
    if (cond.kind === 'pr') {
      const r = await once(cache, 'pr ' + other.root + ' ' + cond.number,
        () => gh(other, ['api', 'repos/{owner}/{repo}/pulls/' + cond.number, '--jq', '{merged_at}']));
      if (!r.ok) return fail(ghProblem(r.output), false);
      try { return { met: !!JSON.parse(r.out).merged_at, error: null }; } catch { return fail('gh gave no PR data', false); }
    }
    let branch = null, found = false;
    for (const d of [other.plansDir, other.doneDir])
      try { branch = planBranch(readFileSync(path.join(d, cond.slug + '.md'), 'utf8')); found = true; break; } catch {}
    const list = prLists[other.root] || {};
    if (list.error) return fail(list.error, false);
    const pr = (list.allByBranch || {})[branch || 'auto/' + cond.slug];
    // a slug with a typo has no plan file and no PR: say so, or the plan waits for ever in silence
    if (!found && !pr) return fail('unknown plan', true);
    return { met: !!pr && pr.state === 'MERGED', error: null };
  }
  // submodule <path> contains <sha>: the pointer on origin/<base> of this plan's own project
  const base = planBase(planText);
  if (!base) return fail('no Base line', true);
  const sub = path.join(proj.root, cond.path);
  if (!existsSync(path.join(sub, '.git'))) return fail('submodule not initialized in the main checkout', true);
  if (!(await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]))).ok)
    return fail('cannot fetch origin/' + base, false);
  const tree = await gitIn(proj.root, ['ls-tree', 'origin/' + base, '--', cond.path]);
  const ptr = (tree.out.match(/^160000 commit ([0-9a-f]{40})\t/) || [])[1];
  if (!tree.ok || !ptr) return fail('not a submodule', true);
  if (!(await once(cache, 'subfetch ' + sub, () => gitIn(sub, ['fetch', '-q', 'origin']))).ok)
    return fail('cannot fetch the submodule', false);
  if (!(await gitIn(sub, ['cat-file', '-e', cond.sha + '^{commit}'])).ok) return fail('commit not found (unknown or ambiguous)', true);
  const r = await gitRaw(sub, ['merge-base', '--is-ancestor', cond.sha, ptr]);
  if (r.code === 0) return { met: true, error: null };
  if (r.code === 1) return { met: false, error: null };
  return fail('cannot compare the commits', false);
};
/**
 * Reads the open PRs of `proj` in full (not the 200-PR cache): at most 5 pages of 100, with `&base=<branch>`
 * when `branch` is given. Returns `{ error, rows }`: `error` is '' or a short, redacted reason (then `rows` is empty).
 */
const openPrsOf = async (proj, branch, cache) => {
  const rows = [];
  for (let n = 1; n <= 5; n++) {
    const q = 'repos/{owner}/{repo}/pulls?state=open' + (branch ? '&base=' + encodeURIComponent(branch) : '') + '&per_page=100&page=' + n;
    const r = await once(cache, 'openprs ' + proj.root + ' ' + (branch || '*') + ' ' + n, () => gh(proj, ['api', q, '--jq', PR_JQ]));
    if (!r.ok) return { error: redact(ghProblem(r.output)), rows: [] };
    let list;
    try { list = JSON.parse(r.out); } catch { list = null; }
    if (!Array.isArray(list)) return { error: 'gh gave no PR data', rows: [] };
    rows.push(...list);
    if (list.length < 100) return { error: '', rows };
  }
  return { error: '500 or more open PRs', rows: [] };
};
/** Tells if `head` is the branch of a jump plan of `subPath` (`auto/<stamp>-contracts-jump-<path part>`). */
const isJumpBranch = (head, subPath) => {
  const h = String(head || '');
  return h.startsWith('auto/') && h.endsWith('-contracts-jump-' + jumpPathPart(subPath));
};
/**
 * Checks one watched submodule of `proj` (registry `watchSubmodules`): the pin on origin/<base> against the tip of
 * the upstream branch, the upstream project (same origin repo), its open PRs on that branch and the open jump PRs
 * of `proj`. Returns `{ base, branch, pin, tip, relation, behind, upstream, remote, prs, jumpPrs, error }`;
 * a failure gives `error` (a short, redacted reason) and null in the other fields.
 */
const checkSubmodule = async (proj, subPath, cache, projects) => {
  const fail = (reason) => ({ base: null, branch: null, pin: null, tip: null, relation: null, behind: false,
    upstream: null, remote: null, prs: null, jumpPrs: null, error: redact(reason) });
  if (!proj.hasPipeline) return fail('needs .claude/scripts/auto-pipeline.sh');
  let script = '';
  try { script = readFileSync(proj.launcherScript, 'utf8'); } catch {}
  const base = launcherBase(script);
  if (!base) return fail('no BASE_BRANCH in auto-pipeline.sh');
  const sub = path.join(proj.root, subPath);
  if (!existsSync(path.join(sub, '.git'))) return fail('submodule not initialized in the main checkout');
  if (!(await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]))).ok)
    return fail('cannot fetch origin/' + base);
  const tree = await gitIn(proj.root, ['ls-tree', 'origin/' + base, '--', subPath]);
  const pin = (tree.out.match(/^160000 commit ([0-9a-f]{40})\t/) || [])[1];
  if (!tree.ok || !pin) return fail('not a submodule');
  // the pin and the branch come from the same commit
  const gm = await gitIn(proj.root, ['show', 'origin/' + base + ':.gitmodules']);
  let branch = submoduleBranch(gm.ok ? gm.out : '', subPath);
  if (branch === '.') branch = base;
  if (branch == null) {
    const h = await gitIn(sub, ['rev-parse', '--abbrev-ref', 'origin/HEAD']);
    branch = h.ok ? h.out.replace(/^origin\//, '') : '';
  }
  // the name goes into a plan that an agent runs
  if (!branch || !/^[\w.][\w./-]*$/.test(branch)) return fail('cannot find the upstream branch');
  if (!(await once(cache, 'subfetch ' + sub + ' ' + branch,
    () => gitIn(sub, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':refs/remotes/origin/' + branch]))).ok)
    return fail('cannot fetch the submodule');
  const t = await gitIn(sub, ['rev-parse', '--verify', '-q', 'origin/' + branch + '^{commit}']);
  const tip = t.ok && /^[0-9a-f]{40}$/.test(t.out) ? t.out : null;
  if (!tip) return fail('no origin/' + branch + ' in the submodule');
  let relation;
  if (tip === pin) relation = 'equal';
  else {
    const a = await gitRaw(sub, ['merge-base', '--is-ancestor', pin, tip]);
    if (a.code === 0) relation = 'behind';
    else {
      const b = a.code === 1 ? await gitRaw(sub, ['merge-base', '--is-ancestor', tip, pin]) : { code: -1 };
      if (b.code === 0) relation = 'ahead';
      else if (a.code === 1 && b.code === 1) relation = 'diverged';
      else return fail('cannot compare the commits');
    }
  }
  const remote = repoKey((await gitIn(sub, ['remote', 'get-url', 'origin'])).out);
  let up = null;
  if (remote) for (const p of projects) {
    if (p.name === proj.name) continue;
    const u = await once(cache, 'remote ' + p.root, () => gitIn(p.root, ['remote', 'get-url', 'origin']));
    if (u.ok && repoKey(u.out) === remote) { up = p; break; }
  }
  const own = await openPrsOf(proj, null, cache);
  const jumpPrs = { error: own.error, rows: own.rows.filter((r) => r && isJumpBranch(r.headRefName, subPath))
    .map((r) => ({ number: r.number, headRefName: r.headRefName, url: r.url })) };
  const prs = up ? await openPrsOf(up, branch, cache) : null;
  return { base, branch, pin, tip, relation, behind: relation === 'behind', upstream: up ? up.name : null,
    remote, prs, jumpPrs, error: null };
};
/**
 * Watcher step 5b: checks each watched submodule of `proj` and writes `next.subs`. A new error gives one
 * `submodule-error` event; a pin that is behind gives one `submodule-behind` event per new upstream tip.
 */
const checkWatchedSubs = async (proj, saved, next, events, cache, projects, tickAt) => {
  next.subs = {};
  for (const subPath of proj.watchSubmodules || []) {
    const old = (saved.subs || {})[subPath] || {};
    let r;
    try { r = await checkSubmodule(proj, subPath, cache, projects); }
    catch (e) { if (e === LOST_LOCK) throw e; r = { error: redact(e.message || e) }; }
    next.subs[subPath] = { ...r, checkedAt: tickAt, notedTip: old.notedTip || null };
    if (r.error) {
      if (r.error !== old.error) events.push({ type: 'submodule-error', path: subPath, reason: r.error });
    } else if (r.behind && r.tip !== old.notedTip) {
      events.push({ type: 'submodule-behind', path: subPath, branch: r.branch, pin: r.pin, tip: r.tip, upstream: r.upstream });
      next.subs[subPath].notedTip = r.tip;
    }
  }
};
/**
 * Watcher step 5c: checks if the open upgrade PR of `proj` is stale (the templates or the answers changed
 * since the PR) and writes `next.upgradeStale`. A new PR and templates hash gives one `upgrade-stale` event.
 * The templates status is read only when the project has an open upgrade PR (a merged or closed PR clears
 * the key with no status, so no render.mjs run every 10 minutes for an old PR); a status that a refresh may
 * still change counts as not known, so the saved key stays. A failed PR list read keeps the last good list,
 * so its PR state can be old: the step then keeps the saved key and gives no event.
 */
const checkUpgradeStale = (proj, saved, next, events) => {
  if (proj.root === DASH_REPO || prLists[proj.root]?.error) return;
  const run = bootstrapRunOf(proj.root);
  let bs = null;
  if (run?.state === 'pr' && run.prState === 'OPEN') {
    bs = bootstrapStatus(proj.root);
    if (bootstrapCache.get(proj.root)?.busy) bs = null;
  }
  const { key, event } = upgradeStale(saved.upgradeStale ?? null, run, bs);
  if (event) events.push({ type: 'upgrade-stale', ...event });
  next.upgradeStale = key;
};
// an auto-start only merges with the owner: "to PR" when the project has it, else its default mode
const autoMode = (proj) => {
  const modes = pipelineModes(proj);
  return modes.some((m) => m.id === 'pr') ? 'pr' : (modes.find((m) => m.default) || modes[0] || {}).id;
};
// the watcher never pulls the checkout it runs from: that needs the restart check of AGENTS.md.
// A dashboard that runs from a worktree of its repo shares the main checkout's git folder
// (--git-common-dir), so it does not pull the main checkout (the service's code) either.
const gitCommonDir = (dir) => {
  try {
    const out = execFileSync('git', ['-C', dir, 'rev-parse', '--git-common-dir'],
      { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out ? realpathSync(path.resolve(dir, out)) : null;
  } catch { return null; }
};
// the git folder of the dashboard's own checkout does not change while the server runs: one git call, not one per project
let ownCommonDir = null;
const ownRepo = (proj) => {
  try {
    if (realpathSync(proj.root) === realpathSync(DASH_REPO)) return true;
  } catch { return true; }
  const own = ownCommonDir || (ownCommonDir = gitCommonDir(DASH_REPO));
  return own != null && own === gitCommonDir(proj.root);
};
// the PRs updated since the last tick, newest update first (a merge updates a PR, also an old one)
const readUpdatedPrs = async (proj, saved) => {
  const floor = Date.parse(saved.checkedAt || saved.since) - 2 * 60 * 1000;
  const rows = [], seen = new Set();
  for (let page = 1; page <= 10; page++) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=all&sort=updated&direction=desc&per_page=100&page=' + page,
      '--jq', WATCH_PR_JQ]);
    if (!r.ok) return null;
    let list;
    try { list = JSON.parse(r.out); } catch { return null; }
    if (!Array.isArray(list)) return null;
    for (const x of list) if (x && !seen.has(x.number)) { seen.add(x.number); rows.push(x); }
    if (list.length < 100 || Date.parse((list.at(-1) || {}).updatedAt) < floor) break;
  }
  return rows;
};
const isRunning = (p, now) => runningCount([p], now, STALE_RUN_MS) === 1;

// ---- the PR update after a merge: merge the base into the other open auto/ PRs, set the next version, push ----
// No LLM and no owner prompt; only a real conflict stops it (docs/plans-dashboard.md, "Waits for and the event watcher").
/** Runs one git call of the PR update: no repo hooks, no rerere, and 300 s at most. */
const prUpdateGit = (dir, args, timeout = 300000) =>
  gitRaw(dir, ['-c', 'core.hooksPath=/dev/null', '-c', 'rerere.enabled=false', ...args], timeout);
// the PR update's own in-process lock, apart from localLocks, so a Push never reads as "PR update is running"
const prUpdateLocks = new Set();
const prLockFile = (proj, slug) => path.join(PR_UPDATE_DIR(proj), slug + '.lock');
const gitLastLine = (s) => String(s || '').trim().split('\n').filter(Boolean).slice(-1)[0] || 'git failed';
/**
 * Tells if a PR update holds the plan: in this server, or in another dashboard of the same HOME (a lock file whose
 * PID is alive and still runs the same command; a ps call that fails counts as held, the lockState() rule).
 */
const prUpdateHeld = (proj, slug) => {
  if (!proj || !safeName(slug)) return false;
  if (prUpdateLocks.has(proj.name + '/' + slug)) return true;
  let l = null;
  try { l = JSON.parse(readFileSync(prLockFile(proj, slug), 'utf8')); } catch { return false; }
  if (!l || typeof l !== 'object' || !l.pid || !pidAlive(l.pid)) return false;
  const cmd = psCommand(l.pid);
  return cmd == null || cmd === l.cmd;
};
/** Takes the lock file of a plan's PR update atomically (link() fails when the file exists). Returns true when taken. */
const takePrLock = (proj, slug) => {
  fence();
  ownCommand ??= psCommand(process.pid);
  if (!ownCommand) return false;
  const lock = prLockFile(proj, slug), tmp = lock + '.' + process.pid;
  mkdirSync(path.dirname(lock), { recursive: true });
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, cmd: ownCommand }));
  try { linkSync(tmp, lock); return true; } catch { return false; } finally { try { unlinkSync(tmp); } catch {} }
};
/** Removes the lock file of a plan's PR update, only when this server holds it. */
const dropPrLock = (proj, slug) => {
  const lock = prLockFile(proj, slug);
  try { if (JSON.parse(readFileSync(lock, 'utf8')).pid === process.pid) unlinkSync(lock); } catch {}
};
/** Tells if a plan is busy: a live run, a running report, a launch that starts, a busy chat, or a Push or Discard. */
const prUpdateBusy = async (proj, slug, plan, now) => {
  const key = proj.name + '/' + slug, ch = chats.get(key);
  if (await pipelineLive(proj, slug)) return true;
  return !!((plan && isRunning(plan, now)) || launches.get(key)?.state === 'starting'
    || (ch && (ch.busy || ch.waits.size)) || localLocks.has(key));
};
/**
 * Updates one open auto/ PR (`item` = `{ branch, number, base, head }`): merges origin/<base> into its head in a
 * temporary worktree, sets the next version, commits and pushes with no force, then moves a clean run worktree
 * forward. Returns the event fields `{ result, sha?, version?, worktree?, reason?, kind?, files? }`; `result` is
 * 'updated', 'up-to-date', 'stopped', 'skipped' or 'retry' (keep the queue entry). A git failure never throws.
 */
const updateOnePr = async (proj, item, plan) => {
  const { branch, number, base } = item, slug = branch.slice(5), root = proj.root;
  const skip = (reason) => ({ result: 'skipped', reason: redact(reason) });
  const stop = (kind, reason, extra = {}) => ({ result: 'stopped', kind, reason: redact(reason), ...extra });
  const retry = (reason) => ({ result: 'retry', reason: redact(reason) });
  // 1. the slug becomes a path that is removed later
  if (!branch.startsWith('auto/') || branch === base || !safeName(slug)) return skip('not a plan branch');
  // 2. every fetch names its refs; the merge and the version reads use this one base commit
  fence();
  const f = await prUpdateGit(root, ['fetch', '--quiet', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base,
    '+refs/heads/' + branch + ':refs/remotes/origin/' + branch]);
  if (!f.ok) return retry('git fetch failed: ' + gitLastLine(f.err));
  const hd = await prUpdateGit(root, ['rev-parse', '--verify', '-q', 'origin/' + branch + '^{commit}']);
  if (hd.out.trim() !== item.head) return retry('the branch changed');
  const bs = await prUpdateGit(root, ['rev-parse', '--verify', '-q', 'origin/' + base + '^{commit}']);
  const baseSha = bs.out.trim();
  if (!SHA.test(baseSha)) return retry('cannot read origin/' + base);
  const cv = await prUpdateGit(root, ['show', baseSha + ':.claude/scripts/changelog-validate.mjs']);
  const vf = versionFileOf(cv.ok ? cv.out : null), fields = versionFields(vf);
  if (!fields) return stop('version', vf === null ? 'the VERSION_FILE value in changelog-validate.mjs is not a safe path'
    : 'the version file ' + vf + ' is not a package.json: update by hand');
  // 3. the run worktree: never one with the owner's work
  const wt = worktreeOf(proj, slug);
  const wtVerdict = async () => {
    if (!existsSync(wt)) return worktreeVerdict({ exists: false });
    const [br, st, ah] = await Promise.all([prUpdateGit(wt, ['rev-parse', '--abbrev-ref', 'HEAD']),
      prUpdateGit(wt, ['status', '--porcelain', '--untracked-files=no']),
      prUpdateGit(wt, ['rev-list', '--count', 'origin/' + branch + '..HEAD'])]);
    if (!br.ok || !st.ok || !ah.ok) return { skip: 'cannot read the run worktree' };
    let isDashRepo = false;
    try { isDashRepo = realpathSync(wt) === realpathSync(DASH_REPO); } catch {}
    return worktreeVerdict({ exists: true, isDashRepo, branch: br.out.trim(), wanted: branch,
      dirty: st.out.split('\n').filter(Boolean).length, ahead: +ah.out.trim() || 0 });
  };
  const verdict = await wtVerdict();
  if (verdict.skip) return skip(verdict.skip);
  // 4. the temporary worktree: per PID, so two servers of one HOME never share a folder
  const dir = PR_UPDATE_DIR(proj), tmp = path.join(dir, slug + '.' + process.pid);
  if (!path.resolve(tmp).startsWith(path.resolve(dir) + path.sep)) return skip('not a plan branch');
  mkdirSync(dir, { recursive: true });
  // a plain prune also clears the records of the owner's other worktrees whose folders are gone: only when needed
  const dropTmp = async () => {
    const r = await prUpdateGit(root, ['worktree', 'remove', '--force', tmp]);
    rmSync(tmp, { recursive: true, force: true });
    if (!r.ok) await prUpdateGit(root, ['worktree', 'prune']);
  };
  if (existsSync(tmp)) await dropTmp();
  fence();
  let add = await prUpdateGit(root, ['worktree', 'add', '--detach', tmp, item.head]);
  if (!add.ok && !existsSync(tmp)) {   // a record of a folder that is gone: prune once, then try again
    await prUpdateGit(root, ['worktree', 'prune']);
    add = await prUpdateGit(root, ['worktree', 'add', '--detach', tmp, item.head]);
  }
  if (!add.ok) { await dropTmp(); return stop('git', 'git worktree add failed: ' + gitLastLine(add.err)); }
  let out, sha = null, version = null;
  // 5. merge, version, commit, check, push
  try {
    out = await (async () => {
      const abort = () => prUpdateGit(tmp, ['merge', '--abort']);
      const anc = await prUpdateGit(tmp, ['merge-base', '--is-ancestor', baseSha, 'HEAD']);
      if (anc.code === 0) return { result: 'up-to-date' };
      if (anc.code !== 1) return stop('git', 'git merge-base failed: ' + gitLastLine(anc.err));
      const readV = async (ref) => {
        const r = await prUpdateGit(tmp, ['show', ref + ':' + fields.file]);
        if (!r.ok) return undefined;
        let j;
        try { j = JSON.parse(r.out); } catch { return null; }
        return j && typeof j === 'object' && j.version !== undefined ? String(j.version) : undefined;
      };
      let mbV, headV, baseV;
      if (!fields.none) {
        const mb = await prUpdateGit(tmp, ['merge-base', 'HEAD', baseSha]);
        if (!mb.ok) return stop('git', 'git merge-base failed: ' + gitLastLine(mb.err));
        [mbV, headV, baseV] = [await readV(mb.out.trim()), await readV('HEAD'), await readV(baseSha)];
      }
      const m = await prUpdateGit(tmp, ['-c', 'merge.conflictStyle=merge', 'merge', '--no-ff', '--no-commit', baseSha]);
      if (!m.ok && !(await prUpdateGit(tmp, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).ok)
        return stop('git', 'git merge failed: ' + gitLastLine(m.err || m.out));
      const unmerged = async () => {
        const u = await prUpdateGit(tmp, ['diff', '--name-only', '-z', '--diff-filter=U']);
        return u.ok ? u.out.split('\0').filter(Boolean) : null;
      };
      const U = await unmerged();
      if (!U) { await abort(); return stop('git', 'cannot list the merge conflicts'); }
      let kind = 'none';
      if (U.length) {
        const files = U.map((p) => {
          let text = null;
          try { text = readFileSync(path.join(tmp, p), 'utf8'); } catch {}
          return { path: p, text };
        });
        kind = classifyConflicts(files, fields);
        if (kind !== 'version') { await abort(); return stop('conflict', 'merge conflict in ' + U.join(', '), { files: U }); }
        for (const x of files) writeFileSync(path.join(tmp, x.path), conflictSides(x.text).ours);
      }
      const wrote = [];
      if (!fields.none) {
        const t = targetVersion({ mergeBase: mbV, head: headV, base: baseV });
        if (t.error) { await abort(); return stop('version', t.error); }
        if (kind === 'version' && !t.version) {
          await abort();
          return stop('version', 'the version lines conflict, but the PR made no version step');
        }
        if (t.version) {
          for (const [file, keys] of [[fields.file, [[]]], [fields.lock, fields.lockKeys]]) {
            const fp = path.join(tmp, file);
            let text;
            try { text = readFileSync(fp, 'utf8'); } catch {
              if (file === fields.lock) continue;
              await abort();
              return stop('version', 'cannot read ' + file + ' after the merge');
            }
            // a lock file with no version at these keys (another package's lock): nothing to follow
            if (file === fields.lock && hasVersion(text, keys) === false) continue;
            const nt = setVersion(text, t.version, keys);
            if (nt === null) { await abort(); return stop('version', 'cannot write the version in ' + file + ' without changing its format'); }
            if (nt !== text) { writeFileSync(fp, nt); wrote.push(file); }
          }
          version = t.version;
        }
      }
      const toAdd = [...new Set([...U, ...wrote])];
      if (toAdd.length) {
        const a = await prUpdateGit(tmp, ['add', '--', ...toAdd]);
        if (!a.ok) { await abort(); return stop('git', 'git add failed: ' + gitLastLine(a.err)); }
      }
      const left = await unmerged();
      if (!left || left.length) { await abort(); return stop('git', 'conflicts are left after the version fix'); }
      const c = await prUpdateGit(tmp, ['commit', '--no-verify', '-m', updateMessage(base, branch, version)]);
      if (!c.ok) { await abort(); return stop('git', 'git commit failed: ' + gitLastLine(c.err || c.out)); }
      // the PR must still be open on this base with the same head: no push to a PR that left the queue's conditions
      const pv = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + number, '--jq', '{merged_at, state, baseRefName: .base.ref, head: .head.sha}']);
      const lr = await prUpdateGit(tmp, ['ls-remote', 'origin', 'refs/heads/' + branch]);
      if (!pv.ok) return retry('cannot read the PR: ' + ghProblem(pv.output));
      if (!lr.ok) return retry('git ls-remote failed: ' + gitLastLine(lr.err));
      let pj = null;
      try { pj = JSON.parse(pv.out); } catch {}
      if (!pj || typeof pj !== 'object') return retry('gh gave no PR data');
      const remoteHead = (lr.out.match(/^([0-9a-f]{40})\s/) || [])[1] || '';
      if (pj.merged_at || pj.state === 'closed' || pj.baseRefName !== base || (pj.head && pj.head !== item.head) || remoteHead !== item.head)
        return skip('the PR changed during the update');
      sha = (await prUpdateGit(tmp, ['rev-parse', 'HEAD'])).out.trim();
      fence();
      const p = await prUpdateGit(tmp, ['push', '--no-verify', 'origin', 'HEAD:refs/heads/' + branch]);
      if (!p.ok) {
        // a push to the branch between the check and the push: the next tick tries again on the new head
        const again = await prUpdateGit(tmp, ['ls-remote', 'origin', 'refs/heads/' + branch]);
        const nowHead = (again.ok && again.out.match(/^([0-9a-f]{40})\s/) || [])[1] || '';
        if (nowHead && nowHead !== item.head) return retry('the branch changed');
        return stop('git', 'git push refused: ' + p.err.split('\n').slice(-3).join(' '));
      }
      return { result: 'updated', sha, ...(version ? { version } : {}) };
    })();
  } finally { await dropTmp(); }
  if (out.result !== 'updated') return out;
  // 6. a clean run worktree moves forward; a run or a chat may have started since step 3
  if (!verdict.use) return { ...out, worktree: 'none' };
  const now = await prUpdateBusy(proj, slug, plan, Date.now()) ? { skip: 'a run or a chat works in it' } : await wtVerdict();
  if (!now.use) return { ...out, worktree: 'not moved: ' + redact(now.skip || 'the run worktree is gone') };
  fence();
  const ff = await prUpdateGit(wt, ['merge', '--ff-only', sha]);
  return { ...out, worktree: ff.ok ? 'moved' : 'not moved: ' + redact(gitLastLine(ff.err)) };
};
/**
 * Watcher step 8: reads the open PRs of each merged base, queues the open auto/ PRs on it, and updates at most
 * PR_UPDATES_PER_TICK of them (and none after PR_UPDATE_BUDGET_MS). Each result is saved, then written as a
 * `pr-update` event, then a stop rings one notification (state, event, notification: a crash never repeats one).
 */
const updateQueuedPrs = async (proj, next, bySlug) => {
  const start = Date.now(), dir = PR_UPDATE_DIR(proj);
  mkdirSync(dir, { recursive: true });
  // 0. the folders of a server that died and the lock files that nobody holds
  let removeFailed = false;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) {
      const pid = +((name.match(/\.(\d+)$/) || [])[1] || 0);
      if (!pid || pidAlive(pid)) continue;
      fence();
      const r = await prUpdateGit(proj.root, ['worktree', 'remove', '--force', full]);
      rmSync(full, { recursive: true, force: true });
      if (!r.ok) removeFailed = true;
    } else if (name.endsWith('.lock') && !prUpdateHeld(proj, name.slice(0, -5))) {
      try { unlinkSync(full); } catch {}
    } else if (/\.lock\.\d+$/.test(name) && !pidAlive(+name.match(/\.(\d+)$/)[1])) {
      // the temporary file of takePrLock() of a server that died between its write and its unlink
      try { unlinkSync(full); } catch {}
    }
  }
  if (removeFailed) await prUpdateGit(proj.root, ['worktree', 'prune']);
  const baseInfo = new Map(), baseFailed = new Set();
  // fetch the base, read its version file and its open PRs: { fields, open }, { stop: reason, open } or { failed: true }
  const readBase = async (base) => {
    fence();
    const f = await prUpdateGit(proj.root, ['fetch', '--quiet', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base]);
    if (!f.ok) return { failed: true };
    const cv = await prUpdateGit(proj.root, ['show', 'origin/' + base + ':.claude/scripts/changelog-validate.mjs']);
    const vf = versionFileOf(cv.ok ? cv.out : null), fields = versionFields(vf);
    const r = await listOpenPrs(proj, base);
    if (!r.ok) return { failed: true };
    if (!fields) return { open: r.prs, stop: vf === null ? 'the VERSION_FILE value in changelog-validate.mjs is not a safe path'
      : 'the version file ' + vf + ' is not a package.json: update by hand' };
    return { fields, open: r.prs };
  };
  // a version file that the update cannot handle stops the whole base: one event and one notification per merge
  const baseStop = (base, after, reason) => {
    delete next.prBases[base];
    for (const [b, e] of Object.entries(next.prUpdates)) if (e.base === base) delete next.prUpdates[b];
    saveWatch(proj, next);
    const ev = { type: 'pr-update', number: null, branch: null, base, after, result: 'stopped', kind: 'version', reason: redact(reason) };
    addEvents(proj, [ev]);
    // `prupdate` only makes the notifier's group key unique per base, so a second stop does not replace the first
    notifyMac(proj, { title: (proj.short || proj.name) + ' · PR update stopped · ' + base, subtitle: base,
      message: ev.reason + '. ' + stopHint('version') }, '?prupdate=' + encodeURIComponent(proj.name + '/' + base));
  };
  // a queue record older than PR_UPDATE_MAX_MS is dropped, also when its base cannot be read (a deleted base branch)
  const expired = (at) => Date.now() - Date.parse(at) > PR_UPDATE_MAX_MS;
  // 1. each merged base: queue its open auto/ PRs
  for (const [base, rec] of Object.entries(next.prBases)) {
    const info = await readBase(base);
    if (info.stop) {
      // no open auto/ PR on the base: nothing stops, so no event and no notification
      if (prsToUpdate(info.open, { number: rec.after, branch: rec.branch, base }).length) baseStop(base, rec.after, info.stop);
      else { delete next.prBases[base]; saveWatch(proj, next); }
      continue;
    }
    if (info.failed) {   // the base stays queued for the next tick, for at most PR_UPDATE_MAX_MS
      if (expired(rec.at)) { delete next.prBases[base]; saveWatch(proj, next); }
      baseFailed.add(base);
      continue;
    }
    baseInfo.set(base, info);
    for (const it of prsToUpdate(info.open, { number: rec.after, branch: rec.branch, base }))
      next.prUpdates[it.branch] = { ...next.prUpdates[it.branch], number: it.number, base, after: rec.after, at: rec.at, head: it.head };
    delete next.prBases[base];
    saveWatch(proj, next);
  }
  // 2. the bases of the PRs that wait from an earlier tick
  for (const base of new Set(Object.values(next.prUpdates).map((e) => e.base))) {
    if (baseInfo.has(base) || baseFailed.has(base)) continue;
    const info = await readBase(base);
    if (info.stop) {
      baseStop(base, (Object.values(next.prUpdates).find((e) => e.base === base) || {}).after ?? null, info.stop);
      continue;
    }
    if (info.failed) baseFailed.add(base);
    else baseInfo.set(base, info);
  }
  // 3. the updates, in queue order
  let ran = 0, updated = false;
  const finish = (branch, e, r) => {
    delete next.prUpdates[branch];
    // the chat shows the last stop of the branch while its head is still e.head; any other result clears it
    if (r.result === 'stopped') next.prStops[branch] = { at: new Date().toISOString(), head: e.head || null, kind: r.kind || null,
      reason: r.reason || null, files: Array.isArray(r.files) ? r.files.slice(0, 20) : [] };
    else delete next.prStops[branch];
    saveWatch(proj, next);
    const { result, ...rest } = r;
    const ev = { type: 'pr-update', number: e.number, branch, base: e.base, after: e.after, result, ...rest };
    addEvents(proj, [ev]);
    if (result === 'stopped') {
      const slug = branch.slice(5), plan = bySlug.get(slug);
      notifyMac(proj, notifyParts(proj, slug, { ...plan, pr: { number: e.number } }, 'PR needs a merge', ev.reason + '. ' + stopHint(ev.kind)),
        selQuery(proj, slug));
    }
  };
  for (const [branch, e] of Object.entries(next.prUpdates)) {
    const info = baseInfo.get(e.base);
    if (!info) {
      if (expired(e.at))
        finish(branch, e, { result: 'skipped', reason: redact('not updated for 24 hours: ' + (e.lastReason || 'cannot read origin/' + e.base + ' or its open PRs')) });
      continue;
    }
    // closed, merged, moved to another base, or a fork: dropped with no event
    const row = prsToUpdate(info.open, { number: null, branch: null, base: e.base }).find((x) => x.branch === branch);
    if (!row) { delete next.prUpdates[branch]; saveWatch(proj, next); continue; }
    e.head = row.head;
    e.number = row.number;
    const slug = branch.slice(5);
    if (!safeName(slug)) { finish(branch, e, { result: 'skipped', reason: 'not a plan branch' }); continue; }
    if (expired(e.at)) {
      finish(branch, e, { result: 'skipped', reason: redact('not updated for 24 hours: ' + (e.lastReason || 'no reason')) });
      continue;
    }
    if (ran >= PR_UPDATES_PER_TICK || Date.now() - start >= PR_UPDATE_BUDGET_MS) continue;
    if (prUpdateHeld(proj, slug)) { e.lastReason = 'held'; continue; }
    const key = proj.name + '/' + slug;
    prUpdateLocks.add(key);
    let took = false;
    try { took = takePrLock(proj, slug); } catch (err) { prUpdateLocks.delete(key); throw err; }
    if (!took) { prUpdateLocks.delete(key); e.lastReason = 'held'; continue; }
    try {
      const plan = bySlug.get(slug);
      if (await prUpdateBusy(proj, slug, plan, Date.now())) { e.lastReason = 'busy'; continue; }
      ran++;
      const r = await updateOnePr(proj, { branch, number: e.number, base: e.base, head: e.head }, plan);
      if (r.result === 'retry') { e.lastReason = r.reason; continue; }
      if (r.result === 'updated') updated = true;
      finish(branch, e, r);
    } finally { prUpdateLocks.delete(key); dropPrLock(proj, slug); }
  }
  saveWatch(proj, next);
  // 4. the PR tabs show the new heads
  if (updated) {
    const c = prLists[proj.root];
    if (c && c.loading) await c.loading;
    await refreshPrList(proj);
  }
};
/** One watcher tick for one project: PR events, run outcomes, waits and auto-starts. */
const watchProject = async (proj, projects, cache) => {
  const tickAt = new Date().toISOString();
  const saved = loadWatch(proj);
  const next = { ...saved, launched: { ...saved.launched }, met: { ...saved.met }, waits: { ...saved.waits }, errors: { ...saved.errors },
    prBases: { ...saved.prBases }, prUpdates: { ...saved.prUpdates }, prStops: { ...saved.prStops } };
  const events = [];
  // 1. PRs: saved before any pull, so a crash never pulls twice
  const rows = await readUpdatedPrs(proj, saved);
  if (rows) {
    const prEv = prEvents(saved.prs, rows, saved.since);
    next.prs = prMap(rows, saved.prs);
    next.checkedAt = tickAt;
    // a merge queues its base for the PR update (step 8) in the same save as the PR state: a merge that is saved
    // as seen never loses its queue; a later merge to the same base replaces the record, so `at` is the newest merge
    if (proj.hasPipeline && proj.autoUpdatePrs)
      for (const e of prEv) if (e.type === 'pr-merged' && e.base) next.prBases[e.base] = { after: e.number, branch: e.branch, at: tickAt };
    saveWatch(proj, next);
    for (const e of prEv) {
      if (e.type === 'pr-merged') {
        const mark = proj.root + '#' + e.number;
        if (buttonMerged.has(mark)) { buttonMerged.delete(mark); e.pull = 'Pull left to the merge button.'; }
        else if (ownRepo(proj)) e.pull = OWN_REPO_NOTE;
        else { fence(); e.pull = redact(await pullRoot(proj, e.base)); }
      }
      events.push(e);
    }
    // written now: the PR state is saved already, so an error in a later step must not lose them
    addEvents(proj, events.splice(0));
  }
  // 1b. needs-triage issues: one reader per repo; the first good read is a baseline with no event
  const triRepo = repoOf(proj.issuesUrl);
  // no group, no repo, or another entry reads the repo: a later turn as reader starts with a new baseline,
  // so the issues that the other reader notified do not notify again
  if (!proj.group || !triRepo || !triageReader(proj, projects)) next.triage = null;
  else {
    const tc = triageLists[triRepo.toLowerCase()];
    if (tc && !tc.loading && !tc.error) {
      const tEv = triageEvents(saved.triage, tc.items);
      const nums = tc.items.map((i) => i.number);
      // a full page can drop an issue that comes back later: keep the old numbers too, so it does not notify again
      next.triage = tc.full && Array.isArray(saved.triage)
        ? [...new Set([...nums, ...saved.triage])].sort((a, b) => b - a).slice(0, 1000) : nums;
      // state, then events, then notifications (the step 7 rule): a crash can lose an event, never repeat one
      saveWatch(proj, next);
      addEvents(proj, tEv);
      // the repo belongs to every grouped entry on it: the notification goes out (through the first unmuted one, with
      // its label) unless every one of them is muted; then `proj`, which is muted, sends nothing. Only a tick with
      // new issues looks for it, so a quiet tick reads no registry file
      const voice = tEv.length && canNotify() && projects.find((p) => p.group
        && (repoOf(p.issuesUrl) || '').toLowerCase() === triRepo.toLowerCase() && !mutedNow(p.name)) || proj;
      for (const e of tEv)
        notifyMac(voice, { title: [voice.short || voice.name, 'needs triage', '#' + e.number].join(' · '),
          subtitle: redact(String(e.title).replace(/\s*https?:\/\/\S+/g, '').trim()),
          message: 'A run could not tell which repo has the defect.' },
        '?checklist=' + encodeURIComponent(proj.group) + '&issue=' + e.number);
    }
  }
  // 2. plans, 3. run outcomes
  const allPlans = await listPlans(proj);
  const plans = allPlans.filter((p) => !p.archived);
  const bySlug = new Map(plans.map((p) => [p.slug, p]));
  // 2b. PO questions on the tickets of the plans (only with a group); the first good read of a ticket is a baseline
  if (!proj.group) { next.questions = null; questionReadsOf.delete(proj.name); }
  else {
    const reads = ticketsToRead(proj.name, proj.issuesUrl, allPlans, Date.now(), QUESTION_KEEP_MS).slice(0, QUESTION_TICKETS_MAX);
    const atOf = (k) => questionLists[k]?.at ?? null;
    // a project with a list of the last tick reads only what watchTick() picked over all projects (a ticket that
    // another project of this tick read already is fresh now); a new project gets the reads that are left
    const known = questionReadsOf.has(proj.name);
    const stale = known
      ? pickStale(reads.filter((t) => questionPicked.has(t.key)), atOf, Date.now(), QUESTION_TTL, QUESTION_TICK_READS)
      : pickStale(reads, atOf, Date.now(), QUESTION_TTL, questionReadsLeft);
    if (!known) questionReadsLeft -= stale.length;
    questionReadsOf.set(proj.name, reads);
    for (let i = 0; i < stale.length; i += QUESTION_POOL)
      await Promise.all(stale.slice(i, i + QUESTION_POOL).map((t) => {
        const c = questionLists[t.key];
        return c && c.loading ? c.loading : refreshQuestions(proj, t);
      }));
    const trusted = loadQuestionSettings(proj.group).trustedLogins;
    // the rows of a failed read are the last good ones: only a changed trusted list can change their states (D10, D19, D24)
    const okReads = reads.filter((t) => Array.isArray(questionLists[t.key]?.rows));
    const items = okReads.flatMap((t) => planQuestions(questionsFor(t, trusted).items, t, proj.name));
    const { next: nq, events: qEv } = answerEvents(saved.questions ?? null, okReads.map((t) => t.key), items);
    next.questions = nq;
    // state, then events, then notifications: a crash can lose an event, never repeat one
    saveWatch(proj, next);
    addEvents(proj, qEv);
    const textOf = (id) => (items.find((q) => q.id === id) || {}).text || '';
    for (const e of qEv)
      notifyMac(proj, { title: [proj.short || proj.name, 'PO answered', '#' + e.ticket.slice(e.ticket.lastIndexOf('#') + 1)].join(' · '),
        subtitle: redact(String(textOf(e.id)).replace(/\s*https?:\/\/\S+/g, '').trim()),
        message: 'q' + e.n + ': ' + e.choice + (e.shipped && e.shipped !== e.choice ? ' (not the shipped ' + e.shipped + ')' : '') + ' by ' + e.by },
      '?checklist=' + encodeURIComponent(proj.group) + '&q=' + encodeURIComponent(e.id));
  }
  if (proj.hasPipeline) {
    next.outcomes = Object.fromEntries(plans.filter((p) => p.run).map((p) => [p.slug, { outcome: p.run.outcome, status: p.run.status }]));
    events.push(...outcomeEvents(saved.outcomes ?? null, next.outcomes));
  }
  // 4. what became of the plans the watcher started
  for (const [slug, rec] of Object.entries(next.launched)) {
    const inPlans = existsSync(path.join(proj.plansDir, slug + '.md')), inDone = existsSync(path.join(proj.doneDir, slug + '.md'));
    if (!inPlans && !inDone) { delete next.launched[slug]; continue; }
    if (rec.state !== 'pending') continue;
    const p = bySlug.get(slug);
    if (!p) { if (inDone) next.launched[slug] = { ...rec, state: 'started' }; continue; }
    if (p.run || p.live) next.launched[slug] = { ...rec, state: 'started' };
    else if (p.launch && p.launch.state === 'failed') {
      next.launched[slug] = { ...rec, state: 'failed' };
      events.push({ type: 'auto-launch-failed', slug, output: redact(p.launch.output || 'the launcher failed') });
    } else if (!p.launch && Date.now() - Date.parse(rec.at) > PENDING_MS) {
      next.launched[slug] = { ...rec, state: 'failed' };
      events.push({ type: 'auto-launch-failed', slug, output: 'no run started' });
    }
  }
  for (const slug of Object.keys(next.met)) if (!bySlug.has(slug)) delete next.met[slug];
  for (const slug of Object.keys(next.waits)) if (!bySlug.has(slug)) delete next.waits[slug];
  // 5. waits; a plan of a dash launch (a go record, plan 3b D4) has the one met condition GO_CONDITION, in memory only
  const go = proj.group ? loadGo(proj) : {};
  const waitsOf = new Map(), errorsNow = new Set(), newErrors = [];
  for (const p of plans) {
    const key = proj.name + '/' + p.slug;
    let text = '';
    try { text = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { continue; }
    const conds = parseWaitsFor(text);
    // no Waits for line any more: the plan waits no more (no event)
    if (!conds) {
      waitStatus.delete(key); delete next.met[p.slug]; delete next.waits[p.slug];
      if (go[p.slug] && !next.launched[p.slug] && !p.run) {
        // a go plan that waits for the owner's push: one fetch of origin/<base> per tick, so a push from any clone counts
        const base = pipelineBase(proj);
        if (go[p.slug].push && (await goBlob(proj, path.relative(proj.root, path.join(proj.plansDir, p.file)))) !== go[p.slug].blob)
          await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]));
        waitsOf.set(p.slug, [{ text: GO_CONDITION, met: true, error: null }]);
      }
      // a go plan that started (by the watcher or by hand) is done with its go: a later Discard must not start it again
      else if (go[p.slug]) { fence(); dropGo(proj, p.slug); }
      continue;
    }
    if (next.launched[p.slug] || p.run) continue;   // started: not checked again
    // the owner changed the lines of a met plan: met goes, and the new lines are checked now
    if (next.met[p.slug] && Array.isArray(saved.waits?.[p.slug]) && !sameConditions(saved.waits[p.slug], conds)) {
      delete next.met[p.slug];
      events.push({ type: 'wait-reset', slug: p.slug, was: saved.waits[p.slug].map((w) => (w && typeof w === 'object' ? w.text : null)), conditions: conds.map((c) => c.text) });
    }
    const waits = [];
    for (const c of conds) {
      const r = proj.hasPipeline ? await checkCondition(proj, text, c, cache, projects)
        : { met: false, error: 'auto-start needs .claude/scripts/auto-pipeline.sh', fix: true };
      waits.push({ text: c.text, met: !r.error && !!r.met, error: r.error || null });
      if (!r.error) continue;
      const ek = p.slug + '\n' + c.text;
      errorsNow.add(ek);
      if (next.errors[ek]) continue;
      next.errors[ek] = { reason: r.error, fix: !!r.fix };
      events.push({ type: 'wait-error', slug: p.slug, text: c.text, reason: r.error });
      if (r.fix) newErrors.push({ slug: p.slug, reason: r.error });
    }
    waitStatus.set(key, waits);
    next.waits[p.slug] = waits;
    waitsOf.set(p.slug, waits);
    if (waits.every((w) => w.met) && !next.met[p.slug]) {
      next.met[p.slug] = true;
      events.push({ type: 'wait-met', slug: p.slug, conditions: waits.map((w) => w.text) });
    }
  }
  for (const ek of Object.keys(next.errors)) if (!errorsNow.has(ek)) delete next.errors[ek];
  // 5b. watched submodules (registry watchSubmodules): one fetch per path, one event per new upstream tip
  await checkWatchedSubs(proj, saved, next, events, cache, projects, tickAt);
  // 5c. a stale upgrade PR: one event per new PR and templates hash
  checkUpgradeStale(proj, saved, next, events);
  // 6. auto-starts, when the launch gate is open (one per tick)
  if (proj.hasPipeline) {
    const now = Date.now(), startedNow = new Set();
    // a go plan: the blob id that both the local file and origin/<base> still have, checked by goCheck() before notNow()
    const isGo = (slug) => { const w = waitsOf.get(slug); return !!w && w.length === 1 && w[0].text === GO_CONDITION; };
    const goSeen = new Map();
    const goCheck = async (p) => {
      if (!isGo(p.slug)) return;
      const rec = loadGo(proj)[p.slug];
      goSeen.set(p.slug, rec && (await goSame(proj, path.join(proj.plansDir, p.file), rec.blob)) ? rec.blob : null);
    };
    // the synchronous checks of a start: true when the plan must not start now
    const notNow = (p) => {
      const key = proj.name + '/' + p.slug, ch = chats.get(key);
      if (launches.get(key) || (ch && (ch.busy || ch.waits.size)) || prUpdateHeld(proj, p.slug)) return true;
      // the owner may have parked the plan or changed its Waits for lines during the awaits
      let nowText;
      try { nowText = readFileSync(path.join(proj.plansDir, p.file), 'utf8'); } catch { return true; }
      const nowConds = parseWaitsFor(nowText), checked = waitsOf.get(p.slug);
      if (isGo(p.slug)) {
        // a go plan still has no Waits for line and no owner question, its go record is there, and its content is the go's (D4)
        const rec = loadGo(proj)[p.slug];
        if (nowConds || ownerQuestions(nowText).length || !rec || !goSeen.get(p.slug) || goSeen.get(p.slug) !== rec.blob) return true;
        // the sprint rules of dash launch hold the go plan too: a sprint confirmed after the launch counts (D12)
        if (proj.group && sprintHold(proj.group, nowText, proj.name)) return true;
      } else if (!nowConds || !sameConditions(nowConds, checked)) return true;
      if (['parked', 'proposed'].includes(loadMeta(proj)[p.slug]?.status)) return true;
      if (!existsSync(path.join(proj.plansDir, p.file))) return true;
      return existsSync(path.join(proj.autoRunsDir, p.slug + '.md')) || existsSync(worktreeOf(proj, p.slug))
        || existsSync(itemFile(proj.name, p.slug));   // in the launch line: the line owns it (D10)
    };
    // the run slots go to the plans of the active sprints of the group first (D11), then to the rest in today's order
    const sprintsNow = proj.group ? activeSprints(proj.group, cache).map((s) => ({ name: s.name, priority: s.sprint.priority, tickets: s.sprint.tickets })) : [];
    const keysOf = (p) => (p.tickets || []).map((t) => ticketKey(t, proj.issuesUrl, proj.name).key);
    for (const p of slotOrder(plans, sprintsNow, keysOf)) {
      // the cap of runs is in the gate now (gateNow), so canAutoLaunch gets no count of its own
      if (!canAutoLaunch(p, waitsOf.get(p.slug), next.launched, 0, 1)) continue;
      // the cheap checks first: the gate reads every project, so it runs only for a plan that can start.
      // A gate found closed in this tick stays closed for the rest of the tick (cache is per tick).
      if (cache.get('launch-gate-closed')) continue;
      await goCheck(p);
      if (notNow(p) || await pipelineLive(proj, p.slug)) continue;
      // the gate check and the start run in the start lock that the launch queue uses too (D8);
      // 'skip' goes on with the next plan, 'stop' and 'started' end the auto-starts of this tick
      const r = await withStartLock(async () => {
        const gate = await gateNow(projects);
        if (!gate.open) { cache.set('launch-gate-closed', true); return 'stop'; }
        if (await pipelineLive(proj, p.slug)) return 'skip';
        await goCheck(p);
        // from here to the launch no await: no request handler can start the plan in between
        fence();
        if (notNow(p)) return 'skip';
        if (loadLast() !== gate.lastStartAt) return 'stop';           // a start in any server during the awaits
        const mode = autoMode(proj);
        next.launched[p.slug] = { at: new Date().toISOString(), mode, state: 'pending' };
        saveWatch(proj, next);   // saved before the launch: a crash never starts a plan twice
        noteStart();
        launchPipeline(proj, [{ slug: p.slug, mode }]);
        events.push({ type: 'auto-launch', slug: p.slug, mode, ...(isGo(p.slug) ? { by: 'conductor' } : {}) });
        startedNow.add(p.slug);
        return 'started';
      });
      if (r === 'skip') continue;
      break;
    }
  }
  // 7. state, then events, then notifications: a crash can lose an event, never repeat one
  saveWatch(proj, next);
  for (const k of [...launchedNow.keys()]) if (k.startsWith(proj.name + '/')) launchedNow.delete(k);
  for (const [slug, rec] of Object.entries(next.launched)) launchedNow.set(proj.name + '/' + slug, rec);
  addEvents(proj, events);
  const note = (slug, what, detail) => notifyMac(proj, notifyParts(proj, slug, bySlug.get(slug), what, detail), selQuery(proj, slug));
  for (const e of events) {
    if (e.type === 'auto-launch') note(e.slug, 'started', e.by === 'conductor' ? 'Started for the conductor' : 'Started by the plans watcher');
    else if (e.type === 'auto-launch-failed') note(e.slug, 'did not start', e.output);
    else if (e.type === 'run-outcome' && (e.outcome === 'needs-you' || e.outcome === 'failed')) {
      const was = (saved.outcomes || {})[e.slug];
      const prOpen = (s) => /^PR OPEN/i.test(String(s || ''));
      if (e.previous !== e.outcome || (prOpen(e.status) && !prOpen(was && was.status)))
        note(e.slug, e.outcome === 'failed' ? 'run failed' : 'your turn', e.status);
    }
  }
  for (const n of newErrors) note(n.slug, 'cannot start by itself', n.reason);
  // a click opens the checklist of the project's group, where the Contracts jump card is
  for (const e of events) if (e.type === 'submodule-behind')
    notifyMac(proj, { title: [proj.short || proj.name, 'submodule behind'].join(' · '), subtitle: e.path,
      message: e.path + ' pin ' + e.pin.slice(0, 7) + ' is behind origin/' + e.branch + ' ' + e.tip.slice(0, 7) },
    // `sub` only makes the notifier's group key unique per path, so a second path does not replace the first
    '?checklist=' + encodeURIComponent(proj.group || '') + '&sub=' + encodeURIComponent(proj.name + '/' + e.path));
  // a click opens the dashboard picked to this project, where the run strip shows the STALE row;
  // the query also makes the notifier's group key unique per project
  for (const e of events) if (e.type === 'upgrade-stale')
    notifyMac(proj, { title: [proj.short || proj.name, 'upgrade PR stale'].join(' · '), subtitle: 'PR #' + e.number,
      message: 'The templates or the answers changed since PR #' + e.number + '. Start the upgrade again.' },
    '?proj=' + encodeURIComponent(proj.name));
  // 8. the PR update after a merge, last: the state, events and notifications of steps 1 to 7 are out already
  const queued = Object.keys(next.prBases).length || Object.keys(next.prUpdates).length;
  // off, or no auto-pipeline.sh any more: the queue is cleared, so it does not stay in watch.json for ever
  if (!proj.autoUpdatePrs || !proj.hasPipeline) {
    if (queued || Object.keys(next.prStops).length) { next.prBases = {}; next.prUpdates = {}; next.prStops = {}; saveWatch(proj, next); }
  } else if (queued) await updateQueuedPrs(proj, next, bySlug);
};
let watching = false, lockNoted = false;
/** One watcher tick over every project. Only the server that holds watcher.lock does the work. */
const watchTick = async () => {
  if (watching) return;
  watching = true;
  try {
    if (!holdsLock() && !takeLock()) {
      if (!lockNoted) console.log('watcher: another dashboard runs the watcher');
      lockNoted = true;
      return;
    }
    lockNoted = false;
    leadFlush();
    for (const [k, at] of buttonMerged) if (Date.now() - at > BUTTON_MARK_MS) buttonMerged.delete(k);
    const projects = allProjects();
    // the PO question reads of this tick, over all projects (D8): the oldest caches of the ticket lists of the last tick
    // first, whatever the order of the projects; a project with no list yet gets the reads that are left
    questionPicked = tickPicks(projects.filter((p) => p.group && questionReadsOf.has(p.name)).map((p) => questionReadsOf.get(p.name)),
      (k) => questionLists[k]?.at ?? null, Date.now(), QUESTION_TTL, QUESTION_TICK_READS);
    questionReadsLeft = QUESTION_TICK_READS - questionPicked.size;
    // every PR list is read after the tick started, so no condition reads an old one
    await Promise.all(projects.map(async (p) => {
      const c = prLists[p.root];
      if (c && c.loading) await c.loading;
      await refreshPrList(p);
      // the triage issues of each repo once, through its first grouped project
      if (triageReader(p, projects)) {
        const t = triageLists[repoOf(p.issuesUrl).toLowerCase()];
        if (t && t.loading) await t.loading;
        await refreshTriage(p);
      }
    }));
    const cache = new Map();
    for (const p of projects) {
      try { await watchProject(p, projects, cache); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`watcher: ${p.name}: ${redact(e.message || e)}`); }
    }
    // the comment cache keeps only the tickets that a registered project of a group reads: the rows of a ticket
    // that no list names any more (an old plan, a removed project) leave memory
    for (const n of questionReadsOf.keys()) if (!projects.some((p) => p.group && p.name === n)) questionReadsOf.delete(n);
    const qLive = new Set([...questionReadsOf.values()].flatMap((l) => l.map((t) => t.key)));
    for (const k of Object.keys(questionLists)) if (!qLive.has(k) && !questionLists[k].loading) delete questionLists[k];
    // the fleet waves: a new templates hash upgrades the projects, canary first (docs/plans-dashboard.md, "Fleet waves")
    try { fleetTick(projects); } catch (e) { if (e === LOST_LOCK) throw e; console.log('watcher: fleet: ' + redact(e.message || e)); }
    // the insights run log: one line per finished run (docs/plans-dashboard.md, "Insights run log")
    try {
      const r = await syncLedger({
        projects: projects.filter((p) => p.hasPipeline), limit: 20, maxBytes: 40e6, staleMs: STALE_RUN_MS,
        isLive: (p, slug) => pipelineLive(projects.find((x) => x.name === p) || p, slug),
        beforeWrite: fence, failed: ledgerFailed,
      });
      if (!r.busy) {   // busy: a --migrate holds the ledger lock; the next tick tries again
        if (r.added > 0) console.log(`watcher: insights: ${r.added} new runs`);
        if (r.upgraded > 0) console.log(`watcher: insights: ${r.upgraded} runs upgraded to the new line format`);
        for (const f of r.errors) {
          if (ledgerLogged.has(f)) continue;
          ledgerLogged.add(f);
          console.log(`watcher: insights: cannot read ${redact(f)}`);
        }
        // a run that is read now leaves `failed`: when it fails again later, the log says so again
        const stillFailing = new Set([...ledgerFailed.values()].map((f) => f.log));
        for (const f of ledgerLogged) if (!stillFailing.has(f)) ledgerLogged.delete(f);
      }
    } catch (e) { if (e === LOST_LOCK) throw e; console.log(`watcher: insights: ${redact(e.message || e)}`); }
    // the sprints: the plan state once per tick, only when a group has an active sprint (D17). fullState(), not
    // buildStateBody(): the shared /api/state build also queues plan summaries, which a page request does, not the watcher
    const groups = new Set(projects.map((p) => p.group).filter(Boolean));
    let st = null;
    if ([...groups].some((g) => activeSprints(g, cache).length)) {
      try { st = await fullState(); } catch (e) { console.log(`watcher: sprints: ${redact(e.message || e)}`); }
    }
    // the conductors: the queued events of each group go out when its chat is idle (docs/plans-dashboard.md, "The conductor")
    for (const g of groups) {
      try { await sprintTick(g, st, cache); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`sprints ${g}: ${redact(e.message || e)}`); }
      try { await conductorDeliver(g); }
      catch (e) { if (e === LOST_LOCK) throw e; console.log(`conductor ${g}: ${redact(e.message || e)}`); }
    }
  } catch (e) {
    console.log(e === LOST_LOCK ? 'watcher: lost the lock, tick stopped' : `watcher: ${redact(e.message || e)}`);
  } finally { watching = false; }
};
/**
 * Starts the watcher: a first tick after 2 s, then one every WATCH_MS. DASH_WATCH_MS=0 turns it off.
 * DASH_TEST_TICK=1 keeps it on with no timer: POST /api/test/tick runs each tick.
 */
const startWatcher = () => {
  for (const p of allProjects()) {
    const w = loadJson(watchFile(p), null);
    for (const [slug, rec] of Object.entries((w && w.launched) || {})) launchedNow.set(p.name + '/' + slug, rec);
  }
  if (!(WATCH_MS > 0)) return;
  process.on('exit', () => { if (holdsLock()) try { unlinkSync(WATCH_LOCK); } catch {} });
  if (TEST_TICK) return;
  if (QUEUE_MS > 0) setInterval(queueTick, QUEUE_MS).unref();
  setTimeout(() => { watchTick(); setInterval(watchTick, WATCH_MS).unref(); }, 2000).unref();
};

// ---------- fleet waves ----------
// A new templates hash in this checkout upgrades every outdated GitHub project: one canary first, the others after
// its PR merged, then the template updates collector. Guide: docs/plans-dashboard.md, "Fleet waves". Pure helpers:
// fleet.mjs. The state is one file, written by the dashboard that holds the watcher lock.
const FLEET_FILE = path.join(CENTRAL, 'bootstrap-fleet.json');
// the "project" of a notice about the whole wave: the parentheses cannot occur in a registry name, so it is never muted
const FLEET_PROJ = { name: '(fleet)' };
const FLEET_BAD = 'bootstrap-fleet.json cannot be read: fix it or delete it';
const FLEET_OTHER = 'The fleet runs in the dashboard that runs the watcher.';
const FLEET_ACTIONS = ['start', 'pause', 'resume', 'retry', 'next'];
let lastTemplates = null;   // the templatesState() of the last tick, for GET /api/fleet
const selfMemo = new Map(); // root -> { self, at }: ownRepo() runs git, and the fleet asks on every tick
/** Tells if `proj` is this dashboard's own repo (ownRepo()), with the answer kept for 10 minutes per root. */
const fleetSelf = (proj) => {
  const m = selfMemo.get(proj.root);
  if (m && Date.now() - m.at < 10 * 60 * 1000) return m.self;
  const self = ownRepo(proj);
  selfMemo.set(proj.root, { self, at: Date.now() });
  return self;
};
let fleetBadLogged = false;
const isoNow = (now) => new Date(now).toISOString();
const blankFleet = (hash) => ({ v: 1, baseline: hash, paused: false, seen: null, force: null, waves: [] });

/**
 * Tells if this dashboard owns the watcher's work: it holds the watcher lock, or no live process holds it (a test
 * dashboard alone with DASH_WATCH_MS=0). The fleet actions and the conductors act only there.
 */
const ownsWatcher = () => {
  if (holdsLock()) return true;
  const s = lockState();
  return !!(s.gone || s.stale);
};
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
  mkdirSync(CENTRAL, { recursive: true });
  const tmp = FLEET_FILE + '.tmp.' + process.pid;
  writeFileSync(tmp, JSON.stringify(f, null, 2) + '\n');
  renameSync(tmp, FLEET_FILE);
};
/** Writes the fleet file only while this server holds the watcher lock (fence). */
const saveFleet = (f) => { fence(); writeFleet(f); };

/**
 * Gives `{ hash, ready, why }` of the wave templates (WAVE_TEMPLATES): the hash on each call (no cache), and ready
 * only when the checkout is on its base branch, the folder has no uncommitted, untracked or ignored file, and HEAD is
 * on origin/<base> (the local ref, no fetch). Keeps the result for GET /api/fleet.
 */
const templatesState = () => {
  let hash = null, why = null;
  try { hash = templatesHash(WAVE_TEMPLATES); } catch (e) { why = 'cannot hash the templates: ' + redact(String(e.message || e)); }
  // --no-optional-locks: `git status` of a background check takes no index.lock, so it never makes a git command of
  // the owner in the same checkout fail with "index.lock: File exists"
  const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', WAVE_TEMPLATES, ...args],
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
  const self = new Set(projects.filter((p) => fleetSelf(p)).map((p) => p.name));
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
    const checked = projects.filter((p) => p.issuesUrl && !self.has(p.name))
      .map((p) => [p, bootstrapStatusFresh(p.root, since)]);
    if (checked.some(([, s]) => s === undefined)) return;   // a check runs: the next tick tries again
    const members = checked.filter(([, s]) => s?.state === 'outdated')
      .map(([p, s]) => ({ name: p.name, root: p.root, differ: s.differ, renderHash: s.hash }));
    for (const w of f.waves) if (w.stage !== 'done' && w.stage !== 'superseded') { w.stage = 'superseded'; w.endedAt ||= isoNow(now); }
    f.waves.push(newWave(t.hash, members, now));
    f.seen = null;
    f.force = null;
    saveFleet(f);
  }
  const wave = f.waves.at(-1);
  if (!wave || !['canary', 'followers', 'collect'].includes(wave.stage)) return;
  const failedNow = [];
  for (const [name, m] of Object.entries(wave.members)) {
    const run = bootstrapRunOf(m.root);
    // a failed PR list read keeps the last good list, whose PR state can be old: the member waits for a good read
    if (run?.state === 'pr' && prLists[m.root]?.error) continue;
    const next = memberState(m, run, wave, now, name);
    next.error = next.error && redact(String(next.error));
    if (m.state === 'starting' && next.state === 'failed') failedNow.push(name);
    wave.members[name] = next;
  }
  const live = Object.values(wave.members).filter((m) => m.state === 'starting' || m.state === 'running').length;
  // an upgrade run renders the live templates: while they are not ready, or are not the wave's templates (an edit in
  // progress), nothing new starts, as with Pause; the next tick goes on when they are back, or a new wave replaces this one
  const held = !t.ready || t.hash !== wave.hash;
  const r = stepWave(wave, { paused: !!f.paused || held, live, now });
  const w = r.wave;
  f.waves[f.waves.length - 1] = w;
  saveFleet(f);
  for (const name of failedNow) {
    const proj = byName(name);
    if (proj) addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: w.members[name].error }]);
  }
  if (r.start.length) {
    for (const s of r.start) {
      const m = w.members[s.name], proj = byName(s.name);
      if (!proj) { Object.assign(m, { state: 'skipped', error: 'not registered any more', endedAt: isoNow(now) }); continue; }
      const res = bootstrapUpgrade(proj);
      const output = String(res.output || '');
      if (res.ok) addEvents(proj, [{ type: 'wave-launch', hash: w.hash, role: s.role }]);
      else if (/^upgrade PR #\S* is open$/.test(output)) {}   // the next tick adopts the open PR (memberState rule a)
      else if (/already live/.test(output)) {
        // a run of the wave's templates (or a spawn with no status yet) is adopted or timed out later;
        // a run of older templates puts the member back in line until it ends
        const run = bootstrapRunOf(m.root);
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
        const c = bootstrapCache.get(m.root);
        if (c && !c.busy && c.result?.state === 'error') {
          Object.assign(m, { state: 'failed', error: redact('bootstrap status: ' + String(c.result.error || 'unknown error')), endedAt: isoNow(now) });
          addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: m.error }]);
        } else if (bootstrapStatus(m.root)?.state === 'missing' || (c && !c.busy && c.result)) Object.assign(m, { state: 'skipped', endedAt: isoNow(now) });
        else {
          Object.assign(m, { state: 'waiting', launchedAt: null, tried: false });
          if (w.canary === s.name) w.canary = null;
        }
      } else {
        Object.assign(m, { state: 'failed', error: redact(output), endedAt: isoNow(now) });
        addEvents(proj, [{ type: 'wave-launch-failed', hash: w.hash, output: m.error }]);
      }
    }
    saveFleet(f);
  }
  if (r.collect) {
    const res = startBootstrapCollect(w.hash);
    w.collect = { ...w.collect, ok: res.ok === true, output: redact(String(res.output || 'started')) };
    saveFleet(f);
  }
  for (const n of r.notices) {
    const proj = n.project ? byName(n.project) || FLEET_PROJ : FLEET_PROJ;
    notifyMac(proj, { title: 'Fleet · ' + n.key.split(':')[0], subtitle: w.hash, message: n.text },
      '?fleet=1&n=' + encodeURIComponent(n.key));
  }
};

/**
 * Runs one fleet action of the drawer: `pause`, `resume`, `start` (a wave for the current hash at the next tick),
 * `retry` (the failed canary again) or `next` (the next canary). Gives `{ ok, output }`. Only the dashboard that owns
 * the watcher acts. A missing fleet file gets its baseline first, in the same write.
 */
const fleetAction = (action) => {
  if (!ownsWatcher()) return { ok: false, output: FLEET_OTHER };
  let f = loadFleet();
  if (f && f.bad) return { ok: false, output: FLEET_BAD };
  const fresh = !f;
  if (!f) f = blankFleet(templatesState().hash);
  // with the watcher off no process holds the lock, and fence() would refuse every write
  const write = () => (holdsLock() ? saveFleet(f) : writeFleet(f));
  const refuse = (output) => { if (fresh) write(); return { ok: false, output }; };
  const now = Date.now(), wave = f.waves.at(-1) || null;
  if (action === 'pause' || action === 'resume') {
    f.paused = action === 'pause';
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
    const run = bootstrapRunOf(c.root);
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
  const f = loadFleet(), projects = allProjects();
  // a result older than 30 s is checked again: a dashboard with no fleet tick (watcher off, or another dashboard has it)
  // would show the first result for ever
  const t = lastTemplates && Date.now() - lastTemplates.at < 30000 ? lastTemplates : templatesState();
  // fleetSelf() keeps each answer: the drawer reloads every 5 s, and ownRepo() runs git per project
  const self = new Set(projects.filter((p) => fleetSelf(p)).map((p) => p.name));
  const bad = !!(f && f.bad);
  const wave = bad ? null : f?.waves?.at(-1) || null;
  // the error of render.mjs --status is command output: redacted before it leaves the server
  const statusOf = (name) => {
    const p = projects.find((x) => x.name === name), s = p ? bootstrapStatus(p.root) : null;
    return s && s.error ? { ...s, error: redact(String(s.error)) } : s;
  };
  return { templatesHash: t.hash, ready: bad ? false : t.ready, why: bad ? FLEET_BAD : t.why,
    paused: !bad && !!f?.paused, baseline: bad ? null : f?.baseline ?? null, wave,
    projects: fleetRows(projects, wave, statusOf, (n) => self.has(n)) };
};

// ---------- launch queue ----------
// ▶ Launch puts plans in one line for the whole computer; the server that holds watcher.lock starts the
// next one only when the gate is open (launch-gate.mjs). Guide: docs/plans-dashboard.md, "Launch queue".
// Files (each server writes them without the lock, so none is read-modify-write):
//   launch-queue/<project>/<slug>.json  { id, project, slug, mode, at, startedAt? }, one per plan in line
//   launch-gate.json                    { maxRuns }, written only by POST /api/launch-gate
//   launch-last.json                    { at }, the time of the last start in any server

/** Writes `o` as JSON to `f` through a temporary file, so a reader never sees a half-written file. */
const writeJsonFile = (f, o) => {
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(o, null, 2) + '\n');
  renameSync(tmp, f);
};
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
 * Puts one plan in line. A plan already in line keeps its id, place (`at`) and mark (`startedAt`) and takes the new mode.
 * A mode that is not a string of at most 40 letters, digits, `.`, `_` or `-` is stored as null (the default mode).
 */
const writeItem = ({ project, slug, mode }, at) => {
  const m = typeof mode === 'string' && mode.length <= 40 && QUEUE_MODE.test(mode) ? mode : null;
  const cur = readItem(project, slug);
  const o = cur ? { ...cur, mode: m } : { id: randomBytes(8).toString('hex'), project, slug, mode: m, at };
  writeJsonFile(itemFile(project, slug), o);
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
  return queueOrder(items);
};
/** The cap of runs at the same time on the computer: an integer 1–50 from launch-gate.json, else 6. */
const loadGate = () => {
  const n = (loadJson(GATE_FILE, null) || {}).maxRuns;
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : DEFAULT_MAX_RUNS;
};
const saveGate = (maxRuns) => writeJsonFile(GATE_FILE, { maxRuns });
/** The time (ms) of the last start in any server, from launch-last.json; 0 when none. */
const loadLast = () => {
  const v = (loadJson(LAST_FILE, null) || {}).at;
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};
/** Writes "now" as the last start. Every start calls it: the line, the watcher, a resume, a generic launcher (D3). */
const noteStart = () => {
  try { writeJsonFile(LAST_FILE, { at: Date.now() }); }
  catch (e) { console.log('launch queue: cannot write the last start: ' + redact(e.message || e)); }
};

/**
 * Reads the machine: `{ load, cores, memFree }`. With DASH_LOAD_FILE (a test hook) the JSON of that file,
 * read on each call; a file that cannot be read gives an unknown load, so the gate holds.
 * Else the 1-minute load average, the CPU count and the free memory of `memory_pressure -Q` (macOS only, else null).
 */
const machineNow = async () => {
  const f = process.env.DASH_LOAD_FILE;
  if (f) {
    try {
      const o = JSON.parse(readFileSync(f, 'utf8'));
      return { load: Number(o.load), cores: Math.max(1, Number(o.cores) || 1), memFree: typeof o.memFree === 'number' ? o.memFree : null };
    } catch { return { load: Infinity, cores: 1, memFree: null }; }
  }
  const memFree = process.platform !== 'darwin' ? null : await new Promise((resolve) =>
    execFile('memory_pressure', ['-Q'], { timeout: 5000 }, (err, stdout) => resolve(err ? null : parseMemoryFree(stdout))));
  return { load: os.loadavg()[0], cores: Math.max(1, os.cpus().length), memFree };
};
/**
 * Counts the runs of all `projects`: the running plans, the live runs of plans already moved to done/,
 * and the starts marked in the launch line in the last PENDING_MS that no plan row shows yet.
 * Puts the rows of each project in `rowsBy` (project name -> rows of listPlans()).
 * Cost: one listPlans() per project (one pgrep per plan). It runs only while the line is not empty,
 * at a watcher start, and on GET /api/launch-gate.
 */
const globalRunning = async (projects, rowsBy) => {
  let n = 0;
  for (const p of projects) {
    const rows = await listPlans(p);
    rowsBy.set(p.name, rows);
    // a live process counts for as long as it runs; a "running" report with no process (a run that died with
    // its launcher, for example in a reboot) holds its place only CRASH_FREE_MS after its last write, not STALE_RUN_MS
    n += runningCount(rows.filter((x) => !x.archived), Date.now(), CRASH_FREE_MS);
    for (const r of rows) {
      if (!r.archived) continue;
      if (p.hasPipeline ? r.worktree && await pipelineLive(p, r.slug) : genericRunInfo(p, r.slug).live) n++;
    }
  }
  // a start marked in the line (D9) that its plan does not show yet: a launcher still in its preflight after a
  // server stop. It counts for PENDING_MS only, so a mark of a launch that died cannot hold the gate for ever.
  let line = [];
  try { line = readQueue(); } catch {}
  for (const it of line) {
    if (it.startedAt == null || Date.now() - it.startedAt >= PENDING_MS) continue;
    const row = (rowsBy.get(it.project) || []).find((r) => r.slug === it.slug && !r.archived);
    if (!row || (runningCount([row], Date.now(), STALE_RUN_MS) === 0 && !row.worktree)) n++;
  }
  return n;
};
// the result of the last gate check in this server, for the reason in a queued row
let lastGate = null;
/**
 * Checks the gate now: `{ open, reason, running, maxRuns, load, cores, memFree, lastStartAt, rowsBy }`.
 * `lastStartAt` is read first, so a start in any server during the awaits shows as a changed value later.
 */
const gateNow = async (projects) => {
  const lastStartAt = loadLast();
  const rowsBy = new Map();
  const running = await globalRunning(projects, rowsBy);
  const m = await machineNow();
  const maxRuns = loadGate();
  const g = gateCheck({ running, maxRuns, ...m, minFreePct: MIN_FREE_PCT, lastStartAt, gapMs: GAP_MS, now: Date.now() });
  lastGate = { ...g, running, maxRuns, ...m, lastStartAt };
  return { ...lastGate, rowsBy };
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
    if (gone) queueDrop(item, gone, false); else q.push(item);
  }
  if (!q.length) return null;
  const gate = await gateNow(projects);
  if (!gate.open) {
    // only the gap holds the gate: check again when the gap ends. The gap and the queue timer are both 30 s,
    // so without this a check that comes some ms early would let the next start wait a second interval.
    const now = Date.now(), rest = GAP_MS - (now - gate.lastStartAt);
    if (rest > 0 && rest <= GAP_MS && gateCheck({ ...gate, maxRuns: loadGate(), minFreePct: MIN_FREE_PCT, gapMs: 0, now }).open)
      setTimeout(queueTick, rest + 100).unref();
    return null;
  }
  const alive = new Map();
  for (const it of q) {
    if (it.startedAt != null && Date.now() - it.startedAt >= PENDING_MS && !alive.has(it.slug))
      alive.set(it.slug, await launcherAlive(it.slug));
  }
  for (const item of q) {
    const key = item.project + '/' + item.slug;
    const proj = projects.find((p) => p.name === item.project);
    const gone = lineGone(projects, item);
    if (gone) { queueDrop(item, gone, false); continue; }
    const row = (gate.rowsBy.get(proj.name) || []).find((r) => r.slug === item.slug && !r.archived) || null;
    const p = row && { ...row, running: runningCount([row], Date.now(), STALE_RUN_MS) === 1 };
    const ch = chats.get(key);
    const act = itemAction(item, p, ch && { busy: ch.busy, bg: ch.bg.size, waits: ch.waits.size }, Date.now(), PENDING_MS, alive.get(item.slug) || false);
    if (act === 'drop') { queueDrop(item, dropReason(p), true); continue; }
    if (act === 'wait') continue;
    if (act === 'retry') {
      const cur = readItem(item.project, item.slug);
      if (cur && cur.id === item.id) { const { startedAt, ...rest } = cur; writeJsonFile(itemFile(item.project, item.slug), rest); }
      continue;
    }
    // 'start': from here to the launch no await, so no request and no other check can start the plan in between
    fence();
    const cur = readItem(item.project, item.slug);
    if (!cur || cur.id !== item.id || cur.startedAt != null) return null;   // removed, replaced or marked during the awaits
    if (loadLast() !== gate.lastStartAt) return null;                        // a start in any server during the awaits
    if (launches.get(key)?.state === 'starting') continue;                   // a resume of this plan runs now
    if (prUpdateHeld(proj, item.slug)) continue;                             // a PR update holds the plan: it waits its place
    if (!existsSync(path.join(proj.plansDir, item.slug + '.md'))) return null;
    const c2 = chats.get(key);
    if (existsSync(worktreeOf(proj, item.slug)) || loadMeta(proj)[item.slug]?.status === 'proposed'
      || (c2 && (c2.busy || c2.bg.size || c2.waits.size))) return null;      // the next check drops or waits for it
    writeJsonFile(itemFile(item.project, item.slug), { ...cur, startedAt: Date.now() });
    noteStart();
    try { launchPipeline(proj, [{ slug: item.slug, mode: cur.mode }]); }
    catch (e) {
      writeJsonFile(itemFile(item.project, item.slug), cur);
      console.log(`launch queue: ${key} did not launch: ${redact(e.message || e)}`);
      return null;
    }
    removeItem(item.project, item.slug, cur.id);
    invalidateState();
    return key;
  }
  return null;
};
// queueNext: the follow-up checks that are scheduled and not started yet (only their own callback lowers it)
let queueing = false, queueAgain = false, queueNext = 0;
/**
 * One check of the launch line. Only the server that holds watcher.lock starts plans (D2).
 * A call during a check runs one more check after it, so a ▶ Launch during a check is not lost until the next interval.
 */
const queueTick = async () => {
  if (!queueOn()) return;
  if (queueing) { queueAgain = true; return; }
  queueing = true;
  try {
    if (!holdsLock() && !takeLock()) return;
    await withStartLock(() => startFromLine(allProjects()));
    const delay = TEST_TICK ? +process.env.DASH_TEST_QUEUE_DELAY_MS : 0;
    if (delay > 0) { console.log('launch queue: test delay'); await new Promise((r) => setTimeout(r, delay)); }
  } catch (e) {
    console.log(e === LOST_LOCK ? 'launch queue: lost the lock, check stopped' : `launch queue: ${redact(e.message || e)}`);
  } finally {
    queueing = false;
    if (queueAgain) { queueAgain = false; queueNext += 1; setTimeout(() => { queueNext -= 1; queueTick(); }, 0).unref(); }
  }
};
let testTicks = 0, testTickChain = Promise.resolve();
const tickBusy = async (watch) => {
  while ((watch && watching) || queueing || queueAgain || queueNext > 0) await new Promise((r) => setTimeout(r, 20));
};
/** One test tick (DASH_TEST_TICK): the whole watcher tick and queue check, after the ones that run or wait. */
const runTestTick = async () => {
  await tickBusy(true);
  await watchTick();
  if (queueOn()) await queueTick();
  await tickBusy(false);
  testTicks += 1;
  return { tick: testTicks, ran: holdsLock() };
};
// the `launch` of a plan in line, for /api/state: its place across all projects and the reason it waits:
// its own busy chat first (the check skips the plan then, also with an open gate), else the reason of the last check
const queuedLaunch = (queue, key) => {
  const i = queue.findIndex((q) => q.project + '/' + q.slug === key);
  if (i < 0) return null;
  const ch = chats.get(key);
  const reason = ch && (ch.busy || ch.bg.size || ch.waits.size) ? 'waits for its chat'
    : lastGate && !lastGate.open ? lastGate.reason : null;
  return { state: 'queued', at: queue[i].at, position: i + 1, reason };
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

// ---------- local changes: what the worktree has that the PR on GitHub does not ----------
// The chat's agent edits, commits and merges in the plan's worktree, and Files changed read
// only the PR from GitHub, so none of it showed until a push. This is the worktree (uncommitted
// and untracked files too) against the PR's head commit, and against the base for the
// whole-branch view. GIT_OPTIONAL_LOCKS=0: a status or diff every few seconds must never hold
// index.lock while the agent commits.
const gitRaw = (wt, args, timeout = 60000) =>
  new Promise((resolve) => execFile('git', ['-C', wt, ...args],
    { env: { ...ENV, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }, timeout, maxBuffer: 64 * 1024 * 1024 },
    (err, stdout, stderr) => resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout || ''),
      err: String(stderr || (err && err.message) || '').trim() })));
// Files changed from the local repo: the PR's commits are usually here already (the pipeline
// made them), and git answers in milliseconds where the GitHub diff took seconds. null when a
// commit is missing here: the caller asks GitHub. For an open PR the base is the newer of GitHub's
// base commit and origin/<base> (merge-base of all three), so a base merged into the branch since
// adds nothing. A merged or closed PR uses only GitHub's base commit: after a merge commit
// origin/<base> holds the PR's head, and the diff came out empty.
const SHA = /^[0-9a-f]{40}$/;
const hasCommit = async (root, sha) => SHA.test(sha || '') && (await gitRaw(root, ['cat-file', '-e', sha + '^{commit}'])).ok;
// a PR made elsewhere is not here yet: fetch it in the background (GitHub answers this time,
// git every time after), at most once a minute per PR head so an offline Mac does not retry each poll
const prFetchAt = new Map();
const fetchPr = (proj, pr) => {
  const k = proj.root + ' ' + pr.head;
  if (Date.now() - (prFetchAt.get(k) || 0) < 60000) return;
  prFetchAt.set(k, Date.now());
  gitRaw(proj.root, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', 'origin',
    'refs/pull/' + pr.number + '/head', pr.base]);
};
const localPrDiff = async (proj, n) => {
  const pr = Object.values((prLists[proj.root] || {}).allByBranch || {}).find((x) => String(x.number) === n);
  if (!pr) return null;
  if (!(await hasCommit(proj.root, pr.head)) || !(await hasCommit(proj.root, pr.baseSha))) { fetchPr(proj, pr); return null; }
  const tip = pr.state === 'OPEN' ? await gitRaw(proj.root, ['rev-parse', '--verify', '--quiet', 'origin/' + pr.base + '^{commit}']) : { ok: false };
  const mb = await gitRaw(proj.root, ['merge-base', pr.head, pr.baseSha, ...(tip.ok ? [tip.out.trim()] : [])]);
  if (!mb.ok) return null;
  const d = await gitRaw(proj.root, ['diff', '--no-color', '--no-ext-diff', '-M', mb.out.trim(), pr.head]);
  return d.ok ? { ok: true, diff: d.out, local: true } : null;
};
const localPrFile = async (proj, sha, file) => {
  if (!(await hasCommit(proj.root, sha))) return null;
  const r = await gitRaw(proj.root, ['show', sha + ':' + file]);
  return r.ok ? { ok: true, text: r.out, local: true } : null;
};
const UNTRACKED_MAX = 100, UNTRACKED_AT_ONCE = 8;
const localFetchAt = new Map();   // worktree -> when it last fetched the PR's head
// a plan whose Push or Discard runs now: the chat does not start a turn meanwhile
const localLocks = new Set();
const localTarget = (proj, slug) => {
  const ext = extWorktree(proj, slug);
  if (ext) {   // a worktree from the worktrees section: its own branch and its PR
    if (!ext.pr || ext.pr.state !== 'OPEN' || !/^[0-9a-f]{40}$/.test(ext.pr.head || '')) return null;
    return { pr: ext.pr, wt: ext.path, branch: ext.branch };
  }
  const branch = 'auto/' + slug, pr = prsFor(proj)[branch];
  const wt = proj.hasPipeline ? worktreeOf(proj, slug) : null;
  if (!wt || !existsSync(wt)) return null;
  // a run with no PR yet: only what the worktree changed against its base, nothing to push
  if (!pr) return { pr: null, wt, branch, base: pipelineBase(proj) };
  if (pr.state !== 'OPEN' || !/^[0-9a-f]{40}$/.test(pr.head || '')) return null;
  return { pr, wt, branch };
};
/** Gives the base branch of a project's runs: the BASE_BRANCH line of its auto-pipeline.sh, else main. */
const pipelineBase = (proj) => {
  try {
    const m = readFileSync(path.join(proj.root, '.claude/scripts/auto-pipeline.sh'), 'utf8').match(/^BASE_BRANCH="([\w./-]+)"/m);
    if (m) return m[1];
  } catch {}
  return 'main';
};
// the worktree of a run with no PR: its commits and edits against the base, read only
const localNoPr = async (t) => {
  const { wt } = t;
  const [br, head, st, un, mb] = await Promise.all([
    gitRaw(wt, ['rev-parse', '--abbrev-ref', 'HEAD']), gitRaw(wt, ['rev-parse', 'HEAD']),
    gitRaw(wt, ['status', '--porcelain']), gitRaw(wt, ['ls-files', '--others', '--exclude-standard', '-z']),
    gitRaw(wt, ['merge-base', 'origin/' + t.base, 'HEAD'])]);
  if (!mb.ok) return { ok: false, output: 'The worktree has no origin/' + t.base + ' to compare with.' };
  const from = mb.out.trim();
  const [ahead, d] = await Promise.all([gitRaw(wt, ['rev-list', '--count', from + '..HEAD']),
    gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', from])]);
  if (!d.ok) return { ok: false, output: 'git diff against ' + t.base + ' failed.' };
  return { ok: true, noPr: true, branch: br.out.trim(), wanted: t.branch, base: t.base, head: head.out.trim(),
    ahead: +ahead.out || 0, dirty: st.out.split('\n').filter(Boolean).length, vsPr: '', vsBase: d.out + await untrackedDiff(wt, un) };
};
// git diff leaves out untracked files: each one is a diff against /dev/null (exit 1 = they differ)
const untrackedDiff = async (wt, un) => {
  const news = un.out.split('\0').filter(Boolean).slice(0, UNTRACKED_MAX), parts = [];
  for (let i = 0; i < news.length; i += UNTRACKED_AT_ONCE)
    parts.push(...await Promise.all(news.slice(i, i + UNTRACKED_AT_ONCE).map((f) =>
      gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', '--no-index', '--', '/dev/null', f]).then((r) => r.out))));
  return parts.join('');
};
const localState = async (proj, slug) => {
  const t = localTarget(proj, slug);
  if (!t) return { ok: true, none: true };
  if (!t.pr) return localNoPr(t);
  const { pr, wt } = t;
  // pushed from elsewhere (GitHub, another Mac): the PR's head is not here yet. At most one
  // fetch a minute, so a fetch that fails (offline) is not tried again at every poll.
  if (!(await gitRaw(wt, ['cat-file', '-e', pr.head + '^{commit}'])).ok && Date.now() - (localFetchAt.get(wt) || 0) > 60000) {
    localFetchAt.set(wt, Date.now());
    await gitRaw(wt, ['fetch', '--quiet', 'origin', t.branch]);
  }
  const [br, head, ahead, behind, st, un, mb] = await Promise.all([
    gitRaw(wt, ['rev-parse', '--abbrev-ref', 'HEAD']), gitRaw(wt, ['rev-parse', 'HEAD']),
    gitRaw(wt, ['rev-list', '--count', pr.head + '..HEAD']), gitRaw(wt, ['rev-list', '--count', 'HEAD..' + pr.head]),
    gitRaw(wt, ['status', '--porcelain']), gitRaw(wt, ['ls-files', '--others', '--exclude-standard', '-z']),
    gitRaw(wt, ['merge-base', 'origin/' + pr.base, 'HEAD'])]);
  if (!ahead.ok) return { ok: false, output: 'The PR head ' + pr.head.slice(0, 7) + ' is not in ' + tilde(wt) + '.' };
  const untracked = await untrackedDiff(wt, un);
  const diff = async (from) => {
    const d = await gitRaw(wt, ['diff', '--no-color', '--no-ext-diff', from]);
    return d.ok ? d.out + untracked : null;
  };
  const [vsPr, vsBase] = await Promise.all([diff(pr.head), mb.ok ? diff(mb.out.trim()) : null]);
  const ch = chats.get(proj.name + '/' + slug);
  return { ok: true, branch: br.out.trim(), wanted: t.branch, head: head.out.trim(), prHead: pr.head, number: pr.number,
    ahead: +ahead.out || 0, behind: +behind.out || 0, dirty: st.out.split('\n').filter(Boolean).length,
    agentBusy: !!(ch && ch.busy), vsPr: vsPr ?? '', vsBase: vsBase ?? '',
    baseError: !mb.ok ? 'The worktree has no origin/' + pr.base + ' to compare with.' : vsBase == null ? 'git diff against ' + pr.base + ' failed.' : '' };
};
// the page asks every few seconds; an unchanged answer is one line, not the whole diff again
const localFor = async (proj, slug, since) => {
  const r = await localState(proj, slug);
  const sig = createHash('sha1').update(JSON.stringify(r)).digest('hex');
  return sig === since ? { ok: true, same: true, sig } : { ...r, sig };
};
// Push and Discard act only on what the page showed: a commit or an edit made since stops them
const localGuard = async (proj, slug, b) => {
  const t = localTarget(proj, slug);
  if (!t || !t.pr) return { error: 'This plan has no worktree with an open PR.' };
  if ((await localFor(proj, slug, '')).sig !== b.sig)
    return { error: 'The worktree changed since the page showed it. Look at the new changes first, then try again.' };
  const ch = chats.get(proj.name + '/' + slug);
  if (ch && ch.busy) return { error: 'The agent is working. Try again when it has stopped.' };
  if (await pipelineLive(proj, slug)) return { error: 'A run is working in this plan. Try again when it has stopped.' };
  const [br, head] = await Promise.all([gitRaw(t.wt, ['rev-parse', '--abbrev-ref', 'HEAD']), gitRaw(t.wt, ['rev-parse', 'HEAD'])]);
  if (br.out.trim() !== t.branch) return { error: 'The worktree is on ' + br.out.trim() + ', not ' + t.branch + '.' };
  if (head.out.trim() !== b.head) return { error: 'The worktree has a new commit since the page showed it. Look at it first, then try again.' };
  if (b.prHead && b.prHead !== t.pr.head) return { error: 'The PR changed on GitHub since the page loaded it. Reload, then try again.' };
  return t;
};
// the lock is taken before the checks: a chat message in between waits for the answer
const localLocked = async (proj, slug, b, act) => {
  const key = proj.name + '/' + slug;
  if (localLocks.has(key) || prUpdateHeld(proj, slug)) return { ok: false, output: 'A Push, Discard or PR update is running in this plan already.' };
  localLocks.add(key);
  try {
    const t = await localGuard(proj, slug, b);
    return t.error ? { ok: false, output: t.error } : await act(t);
  } finally { localLocks.delete(key); }
};
const localPush = (proj, slug, b) => localLocked(proj, slug, b, async (t) => {
  // the commit that was on screen, not whatever HEAD is by now; no force: GitHub refuses a non-fast-forward
  const r = await gitRaw(t.wt, ['push', 'origin', b.head + ':refs/heads/' + t.branch], 300000);
  const c = prLists[proj.root];
  if (c && c.loading) await c.loading;
  await refreshPrList(proj);
  return r.ok ? { ok: true } : { ok: false, output: 'git push failed: ' + r.err.split('\n').slice(-4).join(' ') };
});
const localDiscard = (proj, slug, b) => localLocked(proj, slug, b, async (t) => {
  // back to the PR's head: unpushed commits, edits and new files go; ignored files (.env, node_modules) stay
  const r = await gitRaw(t.wt, ['reset', '--hard', t.pr.head]);
  if (!r.ok) return { ok: false, output: 'git reset failed: ' + r.err };
  const c = await gitRaw(t.wt, ['clean', '-fd']);
  return c.ok ? { ok: true } : { ok: false, output: 'git clean failed: ' + c.err };
});
// one worktree file as it is on disk: the whole-file view of a local change
const localFile = (proj, slug, file) => {
  const t = localTarget(proj, slug);
  if (!t) return { ok: false, output: 'This plan has no worktree.' };
  try {
    const root = realpathSync(t.wt), f = realpathSync(path.join(t.wt, file));
    if (!f.startsWith(root + path.sep)) return { ok: false, output: 'outside the worktree' };
    if (statSync(f).size > 8 * 1024 * 1024) return { ok: false, output: 'file too large' };
    return { ok: true, text: readFileSync(f, 'utf8') };
  } catch (e) { return { ok: false, output: e.code === 'ENOENT' ? 'not in the worktree' : e.message }; }
};

// ---------- chat: talk to a plan's Claude session from the browser ----------
// The chat panel (beside Files changed and the plan) keeps one `claude -p` per plan open and
// talks to it in stream-json both ways, the protocol the VS Code extension uses: messages and
// Stop go in, the answer streams out word by word, and a call that needs permission comes to
// the page as Allow / Deny (--permission-prompt-tool stdio). It resumes the plan's latest run
// session in the plan's own folder (claude finds a transcript by its cwd); Fork goes on in a
// copy (--fork-session), so the run's transcript keeps only what the run did. The history the
// panel shows is that session's transcript: the run and the chat in one list. A chat with no
// message for CHAT_IDLE_MS stops; the next message resumes the same session.
const CHAT_IDLE_MS = 15 * 60 * 1000;
const CHAT_MODES = ['default', 'acceptEdits', 'plan', 'auto'];
// ---- plan usage (Claude and Codex) ----
// How much of each plan limit is used. Claude has no file for it: every claude request
// streams a rate_limit_event, so the chats' newest one is kept in USAGE_FILE (a restart
// keeps it). Codex writes its limits into each session file under ~/.codex/sessions.
// A window: { name: 'five_hour' | 'seven_day' | …, pct: 0–100, resetsAt: ms }.
const USAGE_FILE = path.join(CENTRAL, 'usage-claude.json');
const usageClaudeSave = (info) => {
  const wins = info?.unifiedWindows || (info?.rateLimitType && { [info.rateLimitType]: info });
  if (!wins) return;
  let old = {};
  try { old = JSON.parse(readFileSync(USAGE_FILE, 'utf8')).windows || {}; } catch {}
  const at = Date.now();
  for (const [name, w] of Object.entries(wins))
    if (typeof w?.utilization === 'number') old[name] = { pct: Math.round(w.utilization * 100), resetsAt: (w.resetsAt || 0) * 1000, at };
  try { mkdirSync(CENTRAL, { recursive: true }); writeFileSync(USAGE_FILE, JSON.stringify({ windows: old })); } catch {}
};
const usageWindows = (wins) => Object.entries(wins).map(([name, w]) => ({ name, ...w,
  // past its reset the number is old: the window starts again from 0
  ...(w.resetsAt && w.resetsAt < Date.now() ? { pct: 0, reset: true } : {}) }));
const usageClaude = () => {
  try { return { windows: usageWindows(JSON.parse(readFileSync(USAGE_FILE, 'utf8')).windows || {}) }; }
  catch { return { windows: [] }; }
};
// the newest session files first: sessions/YYYY/MM/DD/*.jsonl, newest days first
const codexSessionFiles = (max) => {
  const root = path.join(HOME, '.codex', 'sessions'), out = [];
  const desc = (d) => { try { return readdirSync(d).sort().reverse(); } catch { return []; } };
  for (const y of desc(root)) for (const m of desc(path.join(root, y))) for (const d of desc(path.join(root, y, m))) {
    const dir = path.join(root, y, m, d);
    out.push(...desc(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f))
      .map((f) => ({ f, t: statSync(f).mtimeMs })).sort((a, b) => b.t - a.t));
    if (out.length >= max) return out.slice(0, max);
  }
  return out;
};
const codexWinName = (min) => min === 300 ? 'five_hour' : min === 10080 ? 'seven_day' : min + '_minutes';
const usageCodex = () => {
  for (const { f, t } of codexSessionFiles(5)) {
    // the limits are in the token_count events; read the end of the file only
    let text = '';
    try {
      const fd = openSync(f, 'r'), size = statSync(f).size, len = Math.min(size, 512 * 1024), buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len); closeSync(fd);
      text = buf.toString('utf8');
    } catch { continue; }
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"rate_limits"')) continue;
      let r;
      try { const j = JSON.parse(lines[i]); r = j.payload?.rate_limits || j.rate_limits; } catch { continue; }
      if (!r || (r.limit_id && r.limit_id !== 'codex') || !(r.primary || r.secondary)) continue;
      const wins = {};
      for (const w of [r.primary, r.secondary]) if (w && typeof w.used_percent === 'number')
        wins[codexWinName(w.window_minutes)] = { pct: Math.round(w.used_percent), resetsAt: (w.resets_at || 0) * 1000, at: t };
      return { windows: usageWindows(wins), plan: r.plan_type || null };
    }
  }
  return { windows: [] };
};
// The chats give a reading only on a chat turn, so work in other Claude Code sessions did not
// show. The usage API of the Claude login (the one /usage and the claude.ai settings page read)
// gives all of it; it is a status request, not a model request, so it costs no tokens.
// DASH_USAGE_URL sets another address (tests), DASH_USAGE_URL=off stops the call;
// DASH_USAGE_API_MS sets the least time between two calls.
const USAGE_API = process.env.DASH_USAGE_URL || 'https://api.anthropic.com/api/oauth/usage';
const USAGE_API_MS = process.env.DASH_USAGE_API_MS != null ? +process.env.DASH_USAGE_API_MS : 50 * 1000;
let usageApiAt = 0, usageApiRun = null;
// The login token: ~/.claude/.credentials.json (Linux), else the macOS Keychain. The Keychain
// belongs to the real user, so a server with another HOME (a test) never reads it.
const claudeLoginToken = async () => {
  let raw = '';
  try { raw = readFileSync(path.join(HOME, '.claude', '.credentials.json'), 'utf8'); } catch {}
  if (!raw && process.platform === 'darwin' && HOME === os.userInfo().homedir)
    raw = await new Promise((ok) => execFile('security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'],
      { timeout: 5000 }, (e, out) => ok(e ? '' : out)));
  try {
    const o = JSON.parse(raw).claudeAiOauth;
    // an old token is not renewed here: Claude Code renews it on its next request
    return o?.accessToken && !(o.expiresAt && o.expiresAt < Date.now()) ? o.accessToken : null;
  } catch { return null; }
};
// Reads the usage API at most once per USAGE_API_MS and saves its windows to USAGE_FILE.
// A failure keeps the last reading (from the API or from a chat).
const usageClaudeRefresh = () => {
  if (USAGE_API === 'off' || Date.now() - usageApiAt < USAGE_API_MS) return usageApiRun || Promise.resolve();
  usageApiAt = Date.now();
  usageApiRun = (async () => {
    const token = await claudeLoginToken();
    if (!token) return;
    const r = await fetch(USAGE_API, { headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(5000) });
    if (!r.ok) return;
    const j = await r.json(), wins = {};
    for (const name of ['five_hour', 'seven_day']) {
      const w = j[name];
      // the API gives utilization in percent (46.0); usageClaudeSave takes a fraction (0.46)
      if (typeof w?.utilization === 'number')
        wins[name] = { utilization: w.utilization / 100, resetsAt: w.resets_at ? Date.parse(w.resets_at) / 1000 : 0 };
    }
    if (Object.keys(wins).length) usageClaudeSave({ unifiedWindows: wins });
  })().catch(() => {}).finally(() => { usageApiRun = null; });
  return usageApiRun;
};
const usageState = () => ({ claude: usageClaude(), codex: usageCodex() });

const chats = new Map();         // plan key -> the open claude
const chatClients = new Map();   // plan key -> the pages listening (server-sent events)
const chatNotes = new Map();     // plan key -> how the last claude ended, when it failed
// Each chat's claude runs under apps/dashboard/chat-relay.mjs, detached, so a restart of this server
// (launchctl kickstart -k ends its whole process group) does not end it. The relay listens on
// a socket in CHAT_SOCKS; a .json in CHAT_DIR says whose chat it is and where its socket is,
// and a restarted server reads those and connects again (chatReattach). One folder per port:
// a test server on another port never takes the live server's chats. The sockets sit in a
// short folder because macOS allows a socket path of 104 characters at most.
const CHAT_RELAY = fileURLToPath(new URL('./chat-relay.mjs', import.meta.url));
const CHAT_DIR = path.join(CENTRAL, 'chats', String(PORT));
const CHAT_SOCKS = '/tmp/plans-chat-' + (process.getuid?.() ?? 'u');
// the relay as the child process the chat code talks to: stdin, stdout, stderr, kill, exit
const relayChild = (sockPath) => {
  const c = new EventEmitter();
  c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
  let sock = null, queue = [], ended = false, tries = 0;
  const end = (code) => { if (!ended) { ended = true; c.emit('exit', code); } };
  c.stdin = { write: (s) => { if (sock) sock.write(s); else if (!ended) queue.push(s); return true; }, on: () => {} };
  c.kill = () => c.stdin.write('{"relay":"kill"}\n');
  const connect = () => {
    const s = net.connect(sockPath);
    let buf = '', open = false;
    s.on('connect', () => { open = true; sock = s; for (const q of queue) s.write(q); queue = []; });
    s.on('error', () => {});
    s.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const t = line[0], v = line.slice(2);
        if (t === 'o') c.stdout.emit('data', v + '\n');
        else if (t === 'e') { try { c.stderr.emit('data', JSON.parse(v)); } catch {} }
        else if (t === 'p') c.pid = +v;
        else if (t === 'b') c.emit('busy');
        else if (t === 'x') {
          let x = {};
          try { x = JSON.parse(v); } catch {}
          if (x.spawnError) { if (!ended) { ended = true; c.emit('error', new Error(x.spawnError)); } }
          else end(x.code);
        }
      }
    });
    s.on('close', () => {
      sock = null;
      // the relay is still starting: try again for a few seconds
      if (!open && !ended && ++tries < 100) return setTimeout(connect, 50);
      end(1);   // the relay went without saying how: claude is gone with it
    });
  };
  connect();
  return c;
};
// a chat's files: <hash>-<start>.json in CHAT_DIR (whose chat, for chatReattach) and the relay's socket in CHAT_SOCKS
const chatRelayStart = (key, meta, argv, cwd) => {
  mkdirSync(CHAT_DIR, { recursive: true });
  mkdirSync(CHAT_SOCKS, { recursive: true, mode: 0o700 });
  const base = path.join(CHAT_DIR, createHash('sha1').update(key).digest('hex').slice(0, 12) + '-' + Date.now().toString(36));
  const metaFile = base + '.json', sockPath = path.join(CHAT_SOCKS, createHash('sha1').update(base).digest('hex').slice(0, 16) + '.sock');
  writeFileSync(metaFile, JSON.stringify({ ...meta, sock: sockPath }));
  spawn(process.execPath, [CHAT_RELAY, sockPath, ...argv], { cwd, env: ENV, detached: true, stdio: 'ignore' }).unref();
  return { child: relayChild(sockPath), metaFile };
};
// after a restart: the chats still running come back, with the turn that runs now replayed
const chatReattach = () => {
  let files = [];
  try { files = readdirSync(CHAT_DIR).filter((f) => f.endsWith('.json')); } catch { return; }
  // newest first (the start part of the name): of two relays of one chat, the older one is ended
  const startOf = (f) => parseInt(f.slice(f.lastIndexOf('-') + 1, -'.json'.length), 36) || 0;
  files.sort((x, y) => startOf(y) - startOf(x));
  for (const f of files) {
    const metaFile = path.join(CHAT_DIR, f);
    let m = null;
    try { m = JSON.parse(readFileSync(metaFile, 'utf8')); } catch {}
    if (!m || !m.sock || !existsSync(m.sock)) { try { unlinkSync(metaFile); } catch {} continue; }
    // a conductor's meta file names its group as `group:<group>`; a reattached chat carries no batch (D5)
    // a lead chat's meta file names its project as `lead:<project>` (plan 3b D6)
    const mp = String(m.project);
    const proj = mp.startsWith('group:') ? groupChatProj(mp.slice(6)) : mp.startsWith('lead:') ? leadChatProj(mp.slice(5)) : projByName(m.project);
    const key = proj && proj.name + '/' + m.slug;
    // a chat of a project no longer registered, or a second one for a plan: nobody can talk to it
    if (!proj || chats.has(key)) { relayChild(m.sock).kill(); try { unlinkSync(metaFile); } catch {} continue; }
    chatAttach(proj, m.slug, relayChild(m.sock), { ...m, metaFile, fresh: false });
    console.log('Chat ' + key + ' reconnected.');
  }
};
/**
 * Keeps bg, the set of the chat's background tasks (agents and shells) that still run, up to date from
 * one stream message j. claude sends the whole list in background_tasks_changed; task_started and
 * task_notification add and remove one. While bg has one, the agent is not done: the plan shows
 * "working", and the idle close waits. Gives true when bg changed.
 */
const bgTrack = (bg, j) => {
  if (j.type !== 'system') return false;
  const was = [...bg].join();
  if (j.subtype === 'background_tasks_changed' && Array.isArray(j.tasks)) { bg.clear(); for (const t of j.tasks) if (t && t.task_id) bg.add(t.task_id); }
  else if (j.subtype === 'task_started' && j.is_backgrounded && j.task_id) bg.add(j.task_id);
  else if (j.subtype === 'task_notification' && j.task_id) bg.delete(j.task_id);
  return [...bg].join() !== was;
};
// a background shell (Bash run_in_background) is a zsh/bash/sh child of claude; its MCP servers are not shells
const shellsRunning = (pid) => new Promise((resolve) => {
  if (!pid) return resolve(false);
  execFile('pgrep', ['-lP', String(pid)], (e, out) => resolve(/^\d+\s+-?(zsh|bash|sh)$/m.test(out || '')));
});
const chatFile = (proj, slug) => path.join(proj.stateDir, 'ask', slug + '.json');
const loadChat = (proj, slug) => {
  try { return JSON.parse(readFileSync(chatFile(proj, slug), 'utf8')); } catch { return {}; }
};
const saveChat = (proj, slug, a) => {
  mkdirSync(path.dirname(chatFile(proj, slug)), { recursive: true });
  writeFileSync(chatFile(proj, slug), JSON.stringify(a, null, 2));
};
// The pinned session moves to its VS Code copy once you continue the copy there.
// A project's vscode-session-copy.mjs forks headless sessions into copies the extension
// lists, and records old id -> copy id in .vscode-copies.json in the transcript dir.
// Without this the panel kept showing the old session and the next message went on in it.
// Not while the chat is open: its claude is on the pinned session. A session tab you clicked
// (a.current.at) stays open until its VS Code copy changes after the click.
/**
 * Read the VS Code copies of a transcript dir.
 * @param {string} dir the transcript dir
 * @returns {Record<string, string>} old session id -> copy id ({} when there is no index)
 */
const vscodeCopies = (dir) => {
  try { return JSON.parse(readFileSync(path.join(dir, '.vscode-copies.json'), 'utf8')) || {}; } catch { return {}; }
};
/**
 * Tell if a VS Code copy is still as vscode-session-copy.mjs wrote it: its last record is the
 * "Auto-pipeline: …" title the script adds at the end. A message in VS Code writes records after it.
 * The file time cannot tell: the script writes the copy just after the run, so a new copy is newer.
 * @param {string} file the transcript of the copy
 * @returns {boolean} true when nobody continued the copy yet
 */
const copyUntouched = (file) => {
  let fd;
  try {
    fd = openSync(file, 'r');
    const size = fstatSync(fd).size, len = Math.min(size, 8192), buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    const last = JSON.parse(buf.toString('utf8').trim().split('\n').at(-1));
    return last.type === 'ai-title' && String(last.aiTitle || '').startsWith('Auto-pipeline: ');
  } catch { return false; } finally { if (fd !== undefined) closeSync(fd); }
};
/**
 * Give the session that a session leads to in VS Code: its copy, when you continued the copy
 * after the session and after `since`, and then the copy of that copy. A copy nobody continued
 * (copyUntouched) is not followed, though its file is newer than the session.
 * @param {string} dir the transcript dir
 * @param {string} id the session id
 * @param {number} [since] a time in ms: a copy that last changed before it is not followed
 * @returns {string} the session id to open
 */
const followCopies = (dir, id, since = 0) => {
  const map = vscodeCopies(dir);
  const mtime = (s) => { try { return statSync(path.join(dir, s + '.jsonl')).mtimeMs; } catch { return -1; } };
  for (let n = 0; n < 10; n++) {
    const to = map[id];
    if (!to || to === id) break;
    const copyAt = mtime(to);
    if (copyAt < 0 || copyAt <= Math.max(mtime(id), since) || copyUntouched(path.join(dir, to + '.jsonl'))) break;
    id = to;
  }
  return id;
};
const followVscodeCopy = (proj, slug, a) => {
  if (!a.current || chats.has(proj.name + '/' + slug)) return a;
  const up = upgradeSession(proj, slug);
  const dir = transcriptDirFor(up ? up.runDir : proj.hasPipeline ? worktreeOf(proj, slug) : proj.root);
  const to = followCopies(dir, a.current.id, a.current.at || 0);
  if (to === a.current.id) return a;
  a.current = { ...a.current, id: to };
  saveChat(proj, slug, a);
  return a;
};
// A confirmed scout proposal plans in a chat in the repo root (a.root), because it has no worktree
// yet. Once a pipeline run makes the worktree, the plan's sessions are the worktree's again.
const rootChat = (proj, slug, a) => !!a.root && !(proj.hasPipeline && existsSync(worktreeOf(proj, slug)));
// the sessions a plan's runs made; the chat's copies are its own and not listed. A root chat shares
// the repo root's transcript dir with every other session there, so only its own sessions (a.own) count.
const planSessions = (proj, slug) => {
  const a = loadChat(proj, slug);
  const up = upgradeSession(proj, slug);
  if (up) {
    // the run folder is in the temp folder, which the OS may clean: claude needs it as its cwd
    try { mkdirSync(up.runDir, { recursive: true }); } catch {}
    const transcriptDir = transcriptDirFor(up.runDir), copies = new Set(a.copies || []);
    return { wtPath: up.runDir, transcriptDir, sessions: sessionsIn(transcriptDir, null).filter((s) => !copies.has(s.id)),
      addDirs: up.worktree && existsSync(up.worktree) ? [up.worktree] : [] };
  }
  const root = rootChat(proj, slug, a);
  const wtPath = proj.hasPipeline && !root ? worktreeOf(proj, slug) : proj.root;
  const transcriptDir = transcriptDirFor(wtPath);
  const copies = new Set(a.copies || []);
  const only = root ? new Set([...(proj.hasPipeline ? [] : sessionIdsInLog(proj, slug)), ...(a.own || [])])
    : proj.hasPipeline ? null : sessionIdsInLog(proj, slug);
  const sessions = sessionsIn(transcriptDir, only).filter((s) => !copies.has(s.id));
  return { wtPath, transcriptDir, sessions };
};
/**
 * Give the run's own sessions: the plan's sessions without the VS Code copies. In a pipeline
 * project a VS Code copy is in the same transcript dir as the run, and is often the newest.
 * @param {{ transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
 * @returns {{ id: string }[]} oldest first
 */
const runSessions = (ps) => {
  const copies = new Set(Object.values(vscodeCopies(ps.transcriptDir)));
  return ps.sessions.filter((s) => !copies.has(s.id));
};
/**
 * Give the session the chat opens when no tab is picked: the run's latest session, or its
 * VS Code copy when you continued the copy.
 * @param {{ transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
 * @returns {string | null} the session id
 */
const defaultSession = (ps) => {
  const run = runSessions(ps).at(-1)?.id;
  return run ? followCopies(ps.transcriptDir, run) : ps.sessions.at(-1)?.id || null;
};
// headless runs ignore .claude/settings.json, so its allow rules travel on the command line
// (key 'deny' gives the deny rules, passed as --disallowedTools)
const repoAllowRules = (dirs, key = 'allow') => {
  const rules = new Set();
  for (const d of new Set(dirs))
    for (const f of ['settings.json', 'settings.local.json'])
      try {
        for (const r of JSON.parse(readFileSync(path.join(d, '.claude', f), 'utf8')).permissions?.[key] || [])
          rules.add(String(r));
      } catch {}
  return [...rules];
};
const planPathOf = (proj, slug) => {
  const f = path.join(proj.plansDir, slug + '.md');
  return existsSync(f) ? f : path.join(proj.doneDir, slug + '.md');
};

// --- the history: a transcript read as the panel shows it ---
// The transcript is append-only JSONL, a few MB after a long run, so each look reads only
// what was added since the last one. A tool call is one item; its result joins it later.
const transcripts = new Map();   // file -> { size, rest, items, tools }; the 12 last read
const TRANSCRIPTS_KEPT = 12;
const clip = (s, n) => (s = String(s ?? ''), s.length > n ? s.slice(0, n) + '\n… (' + (s.length - n) + ' more characters)' : s);
const toolSummary = (name, i, cwd) => {
  const rel = (f) => (cwd && String(f).startsWith(cwd + '/') ? String(f).slice(cwd.length + 1) : String(f));
  const v = i.command || (i.file_path && rel(i.file_path)) || (i.notebook_path && rel(i.notebook_path))
    || i.pattern || i.url || i.query || i.skill || i.description || i.prompt || '';
  return String(v).replace(/\s+/g, ' ').slice(0, 240);
};
const toolInput = (name, i) => {
  if (name === 'Bash') return clip(i.command, 3000);
  if (name === 'Edit') return clip((i.old_string || '').split('\n').map((l) => '- ' + l).join('\n') + '\n' +
    (i.new_string || '').split('\n').map((l) => '+ ' + l).join('\n'), 3000);
  if (name === 'Write') return clip(i.content, 3000);
  if (name === 'Read') return '';
  const rest = { ...i };
  delete rest.file_path; delete rest.description;
  return Object.keys(rest).length ? clip(JSON.stringify(rest, null, 2), 3000) : '';
};
const resultText = (c) => typeof c === 'string' ? c
  : Array.isArray(c) ? c.map((x) => x.type === 'text' ? x.text : x.type === 'image' ? '[image]' : '').join('\n') : '';
// <ide_selection> is the VS Code extension's way to send selected lines; the chat sends the same
const SEL_RE = /^<ide_selection>The user selected (?:the lines (\d+) to (\d+)|this text) (?:from|in) (?:the version before this pull request of )?(.*?):\n/;
const selLabel = (t, cwd) => {
  const m = SEL_RE.exec(t);
  if (!m) return null;
  const f = m[3].startsWith(cwd + '/') ? m[3].slice(cwd.length + 1) : m[3];
  const name = f.slice(f.lastIndexOf('/') + 1) || 'selected text';
  return name + (m[1] ? ':' + m[1] + (m[2] !== m[1] ? '-' + m[2] : '') : '') + (t.includes('before this pull request') ? ' (before)' : '');
};
// the selected text itself, so a click on the chip shows what went with the message
const selBody = (t) => clip(t.slice((SEL_RE.exec(t) || [''])[0].length)
  .replace(/(?:\n\nThis may or may not be related to the current task\.)?<\/ide_selection>\s*$/, ''), 20000);
const tagText = (s, tag) => ((s.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')) || [])[1] || '').trim();
// A subagent's report reaches the session as a message: queued during a turn, or as a meta line
// between turns. The frame is for the model, and the harness indents each line of the report.
const HAND_BACK_RE = /^(?:Another Claude session sent a message:\n)?<agent-message from="[^"]*">\n\[Subagent hand-back\][^\n]*\n([\s\S]*?)\n<\/agent-message>/;
const handBackItem = (s) => {
  const m = HAND_BACK_RE.exec(s);
  if (!m) return null;
  const body = m[1].replace(/^ {2}/gm, '');
  const title = (body.split('\n').find((l) => l.trim()) || '').replace(/^[#\s]+/, '').replace(/\*\*/g, '');
  return { k: 'note', text: 'Subagent report' + (title ? ': ' + title : ''), body, report: true };
};
const userItems = (t, j, cwd) => {
  const c = j.message?.content;
  const blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
  const you = [], sel = [], selText = [], n0 = t.items.length;
  let imgs = 0;
  for (const b of blocks) {
    if (b.type === 'tool_result') {
      const it = t.tools.get(b.tool_use_id);
      if (it) {
        it.out = clip(resultText(b.content), 4000); it.err = !!b.is_error; it.done = true; it.end = j.timestamp;
        // a picture the tool gave back (a Read of a PNG): the page loads it from this line by the call's id
        const n = Array.isArray(b.content) ? b.content.filter((x) => x.type === 'image').length : 0;
        if (n && j.imgLine) Object.assign(it, { img: j.imgLine, imgs: n, imgTool: b.tool_use_id });
      }
      continue;
    }
    if (b.type === 'image') { imgs++; continue; }
    if (b.type !== 'text' || !b.text) continue;
    const s = b.text;
    if (s.startsWith('<ide_selection>')) { const l = selLabel(s, cwd); if (l) { sel.push(l); selText.push(selBody(s)); } continue; }
    if (s.startsWith('<ide_opened_file>') || s.includes('<local-command-caveat>')) continue;
    if (j.isCompactSummary) { t.items.push({ k: 'note', text: 'The earlier conversation was compacted', body: clip(s, 6000) }); continue; }
    const report = handBackItem(s);
    if (report) { t.items.push(report); continue; }
    if (j.isMeta) {
      const m = /^Base directory for this skill: (.*)/.exec(s);
      if (m) t.items.push({ k: 'note', text: 'Skill loaded: ' + m[1].slice(m[1].lastIndexOf('/') + 1), body: clip(s, 6000) });
      continue;
    }
    if (s.includes('<command-name>')) {
      you.push(tagText(s, 'command-name') + (tagText(s, 'command-args') ? ' ' + tagText(s, 'command-args') : ''));
      continue;
    }
    if (s.includes('<local-command-stdout>') || s.includes('<local-command-stderr>')) {
      const out = tagText(s, 'local-command-stdout') || tagText(s, 'local-command-stderr');
      if (out) t.items.push({ k: 'note', text: 'Command output', body: clip(out, 6000) });
      continue;
    }
    if (s.startsWith('<task-notification>')) {
      t.items.push({ k: 'note', text: 'Background task: ' + (tagText(s, 'summary') || tagText(s, 'status') || 'finished'), body: clip(s, 4000) });
      continue;
    }
    if (/^\[Request interrupted by user/.test(s)) { t.items.push({ k: 'note', text: 'Stopped' }); continue; }
    you.push(s);
  }
  // notes (task notices, command output) get the line's time too: the page shows it on hover
  for (const it of t.items.slice(n0)) if (!it.at) it.at = j.timestamp;
  // A slash command sent with a selection reaches the transcript as two entries of one prompt:
  // the command, then the selection alone. Put the selection on the command's bubble.
  if (!you.length && !imgs && sel.length) {
    let i = t.items.length - 1;
    while (i >= 0 && t.items[i].k === 'note') i--;
    const prev = t.items[i];
    if (prev && prev.k === 'you' && !prev.sel.length && (!prev.pid || !j.promptId || prev.pid === j.promptId)) {
      prev.sel = sel; prev.selText = selText;
      return;
    }
  }
  if (you.length || sel.length || imgs) t.items.push({ k: 'you', text: you.join('\n\n'), sel, selText, imgs,
    ...(imgs && j.imgLine ? { img: j.imgLine } : {}), at: j.timestamp, pid: j.promptId });
};
const assistantItems = (t, j, cwd) => {
  for (const b of j.message?.content || []) {
    const at = j.timestamp;
    if (b.type === 'text' && b.text?.trim()) t.items.push({ k: 'agent', text: b.text.trim(), mid: j.message.id, at });
    else if (b.type === 'thinking' && b.thinking?.trim()) t.items.push({ k: 'think', text: clip(b.thinking.trim(), 6000), at });
    else if (b.type === 'tool_use') {
      const i = b.input || {};
      const it = { k: 'tool', name: b.name, sum: toolSummary(b.name, i, cwd), input: toolInput(b.name, i), done: false, at };
      t.tools.set(b.id, it);
      t.items.push(it);
    }
  }
};
const usageTokens = (u) => u ? (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0) : 0;
const transcriptLine = (t, line, cwd) => {
  // most lines are request copies and attachments; only messages are worth parsing, and
  // a slash command's output (/context, /cost) is a system line of its own, and a message
  // sent during a turn (or a background task's notice) is a queued_command attachment
  if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"') && !line.includes('"subtype":"compact_boundary"')
    && !line.includes('"subtype":"local_command"') && !line.includes('"type":"queued_command"')) return;
  let j;
  try { j = JSON.parse(line); } catch { return; }
  if (j.isSidechain) return;
  if (j.type === 'system' && j.subtype === 'local_command') userItems(t, { message: { content: j.content }, timestamp: j.timestamp }, cwd);
  // t.used: the context size the last answer reported. A compact makes it out of date, and
  // the transcript has no size to replace it: its post_tokens leaves out the system prompt and tools.
  else if (j.type === 'system' && j.subtype === 'compact_boundary') t.used = null;
  else if (j.type === 'attachment' && j.attachment?.type === 'queued_command') {
    userItems(t, { message: { content: j.attachment.prompt }, timestamp: j.attachment.timestamp || j.timestamp, imgLine: j.uuid }, cwd);
  }
  else if (j.type === 'user') userItems(t, { ...j, imgLine: j.uuid }, cwd);
  else if (j.type === 'assistant') {
    t.used = usageTokens(j.message?.usage) || t.used;   // an API error's line reports zero tokens
    assistantItems(t, j, cwd);
  }
};
const readTranscript = (file, cwd, parseLine = transcriptLine) => {
  let st;
  try { st = statSync(file); } catch { return { items: [] }; }
  let t = transcripts.get(file);
  if (!t || st.size < t.size) t = { size: 0, rest: '', items: [], tools: new Map() };
  transcripts.delete(file);
  transcripts.set(file, t);   // last read goes last; the first one is the oldest
  if (transcripts.size > TRANSCRIPTS_KEPT) transcripts.delete(transcripts.keys().next().value);
  if (st.size > t.size) {
    const fd = openSync(file, 'r');
    const buf = Buffer.alloc(st.size - t.size);
    readSync(fd, buf, 0, buf.length, t.size);
    closeSync(fd);
    t.size = st.size;
    const lines = (t.rest + buf.toString('utf8')).split('\n');
    t.rest = lines.pop();
    for (const line of lines) parseLine(t, line, cwd);
  }
  return t;
};
// the transcript the panel shows: the live chat's, the chat's last, or the run's latest
const chatTranscript = (proj, slug) => {
  const ps = planSessions(proj, slug), { wtPath, transcriptDir } = ps;
  const a = followVscodeCopy(proj, slug, loadChat(proj, slug)), ch = chats.get(proj.name + '/' + slug);
  const ids = [ch && ch.session, a.current && a.current.id, a.current && a.current.base, defaultSession(ps)];
  for (const id of ids.filter(Boolean)) {
    const file = path.join(transcriptDir, id + '.jsonl');
    if (existsSync(file)) return { id, file, wtPath };
  }
  return null;
};
// a page of items: the last `limit`, the `limit` before index `before`, or all from index `from`
const itemsPage = (all, q) => {
  const limit = Math.min(500, Math.max(1, +q.limit || 150));
  let lo, hi = all.length;
  if (q.from != null && q.from !== '') lo = Math.max(0, Math.min(all.length, +q.from || 0));
  else if (q.before != null && q.before !== '') { hi = Math.max(0, Math.min(all.length, +q.before || 0)); lo = Math.max(0, hi - limit); }
  else lo = Math.max(0, hi - limit);
  return { total: all.length, first: lo, items: all.slice(lo, hi).map((it, n) => ({ ...it, i: lo + n })) };
};
const chatHistory = (proj, slug, q) => {
  const tr = chatTranscript(proj, slug);
  if (!tr) return { session: null, total: 0, first: 0, items: [], landed: chatLandSeq };
  const items = readTranscript(tr.file, tr.wtPath).items, ch = chats.get(proj.name + '/' + slug);
  if (ch) chatLanded(ch, items);
  // landed goes with these items: the page takes an answer out of the live area as it adds it to the list
  return { session: tr.id, landed: ch ? ch.landed : chatLandSeq, ...itemsPage(items, q) };
};
// a pasted picture of a message in the chat's transcript: the transcript keeps it as an image
// block of the line with this uuid (a message sent during a turn keeps it in its attachment).
// With `tool`, the picture is in the result of that tool call on the line (a Read of a PNG).
const chatImage = (proj, slug, uuid, n, tool = '') => {
  const tr = chatTranscript(proj, slug);
  if (!tr || !/^[0-9a-f-]{36}$/.test(uuid) || !/^\d{1,2}$/.test(n) || !/^[\w-]{0,100}$/.test(tool)) return null;
  let all;
  try { all = readFileSync(tr.file, 'utf8'); } catch { return null; }
  const at = all.indexOf('"uuid":"' + uuid + '"');
  if (at < 0) return null;
  let j;
  try { j = JSON.parse(all.slice(all.lastIndexOf('\n', at) + 1, (all.indexOf('\n', at) + 1 || all.length + 1) - 1)); } catch { return null; }
  let c = j.message?.content || j.attachment?.prompt;
  if (tool) c = (Array.isArray(c) ? c : []).find((x) => x.type === 'tool_result' && x.tool_use_id === tool)?.content;
  const b = (Array.isArray(c) ? c : []).filter((x) => x.type === 'image')[+n];
  const type = b?.source?.media_type;
  if (b?.source?.type !== 'base64' || !CHAT_IMG_TYPES.has(type)) return null;
  return { type, data: Buffer.from(b.source.data, 'base64') };
};

// --- the live session ---
const chatSend = (ch, o) => { try { ch.child.stdin.write(JSON.stringify(o) + '\n'); } catch {} };
const chatControl = (ch, request) => new Promise((resolve) => {
  const id = 'dash-' + Math.random().toString(36).slice(2);
  ch.pending.set(id, resolve);
  chatSend(ch, { type: 'control_request', request_id: id, request });
  setTimeout(() => { if (ch.pending.delete(id)) resolve(null); }, 20000);
});
const chatEmit = (key, event, data) => {
  for (const res of chatClients.get(key) || []) res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
};
const chatEmitState = (proj, slug) => {
  const key = proj.name + '/' + slug;
  if ((chatClients.get(key) || new Set()).size) chatEmit(key, 'state', chatState(proj, slug));
};
// the transcript is written around the time stdout says so: look a little later, and again
const chatHistorySoon = (ch) => {
  clearTimeout(ch.histTimer);
  clearTimeout(ch.histAgain);
  ch.histTimer = setTimeout(() => chatEmit(ch.key, 'history', {}), 250);
  ch.histAgain = setTimeout(() => chatEmit(ch.key, 'history', {}), 1000);
};
// claude prints a finished text block at once but logs it with the whole message, so after a
// long tool input the log has it seconds later. Until then the block stays in the live area.
// Ids grow across restarts, so a page never takes a new block for one that has landed.
let chatLandSeq = Date.now();
const chatLanded = (ch, items) => {
  while (ch.landing.length) {
    const l = ch.landing[0];
    if (!items.some((it) => it.k === 'agent' && it.mid === l.mid && it.text === l.text)) return;
    ch.landing.shift();
    ch.landed = l.id;
  }
};
const chatLandWatch = (ch) => {
  if (ch.landTimer) return;
  ch.landTimer = setInterval(() => {
    const was = ch.landing.length;
    const tr = was && chats.get(ch.key) === ch && chatTranscript(ch.proj, ch.slug);
    if (tr) chatLanded(ch, readTranscript(tr.file, tr.wtPath).items);
    if (ch.landing.length < was) chatEmit(ch.key, 'history', {});
    if (!ch.landing.length || chats.get(ch.key) !== ch) { clearInterval(ch.landTimer); ch.landTimer = null; }
  }, 200);
};
// closing marks the chat at once: a message sent before its exit opens a new session
const chatKill = (ch) => { ch.closing = true; ch.child.kill(); };
const chatIdle = (ch) => {
  clearTimeout(ch.idleTimer);
  ch.idleTimer = setTimeout(async () => {
    if (ch.busy || ch.waits.size || ch.bg.size || await shellsRunning(ch.child.pid)) return chatIdle(ch);
    if (chats.get(ch.key) !== ch || ch.busy) return;
    chatKill(ch);
  }, CHAT_IDLE_MS);
};
// 4, 8: the mode and the model the page asks for. The mode is sent only when it differs from
// the session's, which claude reports at each turn (it leaves Plan mode on its own), unless the
// person picked it just now.
const MODEL_RE = /^[A-Za-z0-9.[\]-]{1,60}$/;
const chatModel = (m) => (MODEL_RE.test(m || '') ? m : 'default');
// the mode and the model of a chat: the live chat's, else the ones its record saved last
const savedModeModel = (ch, a) => ch ? { mode: ch.mode, model: ch.model }
  : { mode: CHAT_MODES.includes(a.mode) ? a.mode : 'default', model: chatModel(a.model) };
const applyModeModel = (ch, b, picked) => {
  if (CHAT_MODES.includes(b.mode) && (picked || b.mode !== ch.mode)) {
    ch.mode = b.mode;
    chatControl(ch, { subtype: 'set_permission_mode', mode: b.mode });
  }
  const model = chatModel(b.model);
  if (model !== ch.model) { ch.model = model; chatControl(ch, { subtype: 'set_model', model }).then(() => chatContextRefresh(ch)); }
  chatMetaSave(ch);
};
// the chat record keeps the mode and the model too: a chat that closed (idle, restart) starts
// again in them when the conductor or the lead path opens it without the page (savedModeModel)
const chatMetaSave = (ch) => {
  const a = loadChat(ch.proj, ch.slug);
  if (a.mode !== ch.mode || a.model !== ch.model) saveChat(ch.proj, ch.slug, { ...a, mode: ch.mode, model: ch.model });
  if (!ch.metaFile || !existsSync(ch.metaFile)) return;
  try {
    const m = JSON.parse(readFileSync(ch.metaFile, 'utf8'));
    writeFileSync(ch.metaFile, JSON.stringify({ ...m, session: ch.session, fork: ch.fork, mode: ch.mode, model: ch.model }));
  } catch {}
};
// how full the session's context is, asked of claude itself: the count includes the system
// prompt and tools. It is asked when the session opens, at the end of each turn (a /compact is
// a turn), after a model change (the window can differ), and at most every CHAT_CONTEXT_MS
// during a long turn. The last answer is saved for the time the session is closed.
const CHAT_CONTEXT_MS = 15000;
const chatContextRefresh = async (ch) => {
  ch.contextAt = Date.now();
  const r = await chatControl(ch, { subtype: 'get_context_usage' });
  const u = r && r.subtype === 'success' && r.response;
  if (!u || !Number.isFinite(u.totalTokens) || chats.get(ch.key) !== ch) return;
  ch.context = { used: u.totalTokens, max: u.maxTokens || 0 };
  const a = loadChat(ch.proj, ch.slug);
  // a conductor's first measure of a session is its base for the growth rule of the fresh session (D2)
  const base = ch.proj.isGroup && a.baseUsed == null ? { baseUsed: u.totalTokens } : {};
  saveChat(ch.proj, ch.slug, { ...a, context: { ...ch.context, session: ch.session }, ...base });
  chatEmitState(ch.proj, ch.slug);
};
// closed session: the last answer's size from the transcript, or after a compact the saved one
const chatContext = (proj, slug, ch, a) => {
  if (ch && ch.context) return ch.context;
  const tr = chatTranscript(proj, slug);
  if (!tr) return null;
  const saved = a.context || {};
  const used = readTranscript(tr.file, tr.wtPath).used || (saved.session === tr.id ? saved.used : 0);
  return used ? { used, max: saved.max || 0 } : null;
};
// the commands, skills and models a session in that folder offers: from the open chat, or a
// claude started only to answer the first question of the protocol (no message is sent)
const chatMetaCache = new Map();   // cwd -> { at, commands, models }
const metaOf = (r) => r && r.subtype === 'success' && r.response ? {
  at: Date.now(),
  commands: (r.response.commands || []).map((c) => ({ name: c.name, description: String(c.description || '').slice(0, 300), hint: c.argumentHint || '' })),
  models: (r.response.models || []).map((m) => ({ value: m.value, name: m.displayName || m.value, description: m.description || '' })),
} : null;
const chatMetaLookups = new Map();   // cwd -> the lookup running now, shared by every page asking
const chatMeta = (proj, slug) => {
  const { wtPath } = planSessions(proj, slug);
  const hit = chatMetaCache.get(wtPath);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return Promise.resolve({ ok: true, ...hit });
  if (!chatMetaLookups.has(wtPath))
    chatMetaLookups.set(wtPath, chatMetaProbe(wtPath).finally(() => chatMetaLookups.delete(wtPath)));
  return chatMetaLookups.get(wtPath);
};
const chatMetaProbe = async (wtPath) => {
  if (!existsSync(wtPath)) return { ok: false, commands: [], models: [] };
  const child = spawn('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--permission-prompt-tool', 'stdio'], { cwd: wtPath, env: ENV, stdio: ['pipe', 'pipe', 'ignore'] });
  const probe = { child, pending: new Map() };
  const ended = () => { for (const f of probe.pending.values()) f(null); probe.pending.clear(); };
  child.on('error', ended);
  child.on('exit', ended);
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try {
        const j = JSON.parse(line), f = j.type === 'control_response' && probe.pending.get(j.response?.request_id);
        if (f) { probe.pending.delete(j.response.request_id); f(j.response); }
      } catch {}
    }
  });
  child.stdin.on('error', () => {});
  const m = metaOf(await chatControl(probe, { subtype: 'initialize' }));
  // the window size, so a session never chatted with can already show its percent
  const u = m && await chatControl(probe, { subtype: 'get_context_usage' });
  child.kill('SIGTERM');
  if (!m) return { ok: false, commands: [], models: [] };
  m.contextMax = u?.response?.maxTokens || 0;
  chatMetaCache.set(wtPath, m);
  return { ok: true, ...m };
};
/**
 * Gives the owner and the kind of a chat for the chat usage log: a conductor (its group), a lead (its project and group),
 * a project chat ('planning' for a "New plan" chat, else 'project') or a chat on a plan ('plan').
 */
const chatUsageOwner = (proj, slug) => {
  if (proj.isGroup) return { project: null, group: proj.group, kind: 'conductor' };
  if (proj.isLead) return { project: proj.project, group: proj.group || null, kind: 'lead' };
  if (PROJECT_CHAT.test(slug)) return { project: proj.name, group: proj.group || null, kind: loadChat(proj, slug).chat === 'plan' ? 'planning' : 'project' };
  return { project: proj.name, group: proj.group || null, kind: 'plan' };
};
const chatOnLine = (ch, j) => {
  const { proj, slug } = ch;
  // the conductor's idle check waits for 3 quiet seconds; the answer to a control request does not count
  if (j.type !== 'control_response') ch.lastLineAt = Date.now();
  if (j.type === 'rate_limit_event') usageClaudeSave(j.rate_limit_info);
  if (j.session_id && j.session_id !== ch.session && !j.parent_tool_use_id) {
    ch.session = j.session_id;
    const a = loadChat(proj, slug);
    if (ch.fork && a.current && j.session_id !== a.current.id) {
      // a fork of a session that is not its own base and not a recorded copy (a VS Code copy the
      // chat followed): record it first, so its tab stays when the new copy takes its place
      const from = a.current.id, keep = from !== a.current.base && !(a.copies || []).includes(from);
      a.copies = [...new Set([...(a.copies || []), ...(keep ? [from] : []), j.session_id])];
      a.bases = { ...(a.bases || {}), ...(keep ? { [from]: a.current.base } : {}), [j.session_id]: a.current.base };
      a.current = { id: j.session_id, base: a.current.base, copy: true };
      a.fork = false;
      ch.fork = false;
    } else if (a.current) a.current.id = j.session_id;
    else if (a.root) a.current = { id: j.session_id, base: j.session_id, copy: false };
    if (a.root) a.own = [...new Set([...(a.own || []), j.session_id])];
    saveChat(proj, slug, a);
    chatMetaSave(ch);
    chatEmitState(proj, slug);
  }
  if (bgTrack(ch.bg, j)) chatEmitState(proj, slug);
  if (j.type === 'system' && j.subtype === 'init' && CHAT_MODES.includes(j.permissionMode) && j.permissionMode !== ch.mode) {
    ch.mode = j.permissionMode;
    chatMetaSave(ch);
    chatEmitState(proj, slug);
  }
  // a message sent during a turn may be answered in that turn or in a turn of its own, so
  // busy is "a turn is running": on when one starts, off at its result
  if (!j.parent_tool_use_id && !ch.busy && (j.type === 'assistant' || (j.type === 'stream_event' && j.event?.type === 'message_start'))) {
    ch.busy = true;
    chatEmitState(proj, slug);
  }
  if (j.type === 'stream_event') {
    if (j.parent_tool_use_id) return;   // a subagent's words: its tool line says enough
    const e = j.event || {};
    if (e.type === 'message_start') {
      ch.partial = ''; chatEmit(ch.key, 'delta', { reset: true });
      chatHistorySoon(ch);   // a queued message the agent has just read moves up, above this new step
    }
    else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
      ch.partial += e.delta.text;
      chatEmit(ch.key, 'delta', { text: e.delta.text });
    }
  } else if (j.type === 'control_request' && j.request?.subtype === 'can_use_tool') {
    ch.waits.set(j.request_id, j.request);
    noteAsk(ch, j.request_id, j.request);
    // only the first permission card of a lead turn goes to the conductor (ch.leadAsked, reset at the result), once per
    // request id, also after a replay (D10): the later cards of the turn show in the lead chat and in "Needs you now"
    if (proj.isLead && !ch.leadAsked) {
      ch.leadAsked = true;
      try {
        const a = loadChat(proj, slug);
        if (j.request_id && a.lastAskId !== j.request_id) {
          // the key and the waiting event in one write: a restart or a failed event write never loses the event
          saveChat(proj, slug, { ...a, lastAskId: j.request_id,
            pending: leadPendingAdd(a, { type: 'lead-asks', lead: slug, tool: String(j.request.tool_name || ''), what: waitWhat(j.request).slice(0, 200) }) });
          leadFlushOne(proj);
        }
      } catch (e) { console.log('lead ' + proj.project + ': ' + redact(String(e.message || e))); }
    }
    chatEmitState(proj, slug);
  } else if (j.type === 'control_cancel_request') {
    ch.waits.delete(j.request_id);
    chatEmitState(proj, slug);
  } else if (j.type === 'control_response') {
    const f = ch.pending.get(j.response?.request_id);
    if (f) { ch.pending.delete(j.response.request_id); f(j.response); }
  } else if (j.type === 'assistant' || j.type === 'user') {
    if (!j.parent_tool_use_id) {
      if (j.type === 'assistant') for (const b of j.message?.content || [])
        if (b.type === 'text' && b.text?.trim()) ch.landing.push({ id: ++chatLandSeq, mid: j.message.id, text: b.text.trim() });
      ch.partial = ''; chatEmit(ch.key, 'delta', { reset: true, landing: ch.landing });
      if (ch.landing.length) chatLandWatch(ch);
      if (Date.now() - (ch.contextAt || 0) > CHAT_CONTEXT_MS) chatContextRefresh(ch);
    }
    chatHistorySoon(ch);
  } else if (j.type === 'result') {
    ch.turnsEnded++;
    ch.busy = false;
    ch.partial = '';
    ch.waits.clear();
    ch.leadAsked = false;
    ch.last = { ok: !j.is_error && j.subtype === 'success', subtype: j.subtype, cost: j.total_cost_usd };
    try { appendChatTurn(chatTurnLine({ at: Date.now(), ...chatUsageOwner(proj, slug), slug, result: j })); }
    catch (e) { console.log('chat usage ' + proj.name + '/' + slug + ': ' + redact(String(e.message || e))); }
    if (proj.isGroup) {
      // the conductor: this result acks the batch it carries; a batch that failed waits for the next tick (D11)
      let putBack = false;
      try { putBack = conductorAck(ch, ch.last.ok, j.subtype); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
      if (!putBack) conductorSoon(proj.group);
    }
    if (proj.isLead) {
      // the lead's reply goes to the conductor once per result: the relay sends the last result again after a restart (D10)
      try {
        const rk = j.uuid ? String(j.uuid) : j.session_id + ':' + j.num_turns + ':' + j.duration_ms;
        const a = loadChat(proj, slug);
        if (a.lastResultKey !== rk) {
          const text = String(j.result || '');
          // the key, the reply and the waiting event in one write: a restart or a failed event write never loses the event
          saveChat(proj, slug, { ...a, lastResultKey: rk,
            lastReply: { at: new Date().toISOString(), ok: ch.last.ok, subtype: j.subtype || null, text: text.slice(0, 8000) },
            pending: leadPendingAdd(a, { type: 'lead-reply', lead: slug, ok: ch.last.ok, subtype: j.subtype || null, text: text.slice(0, 1000),
              ...leadTickets(proj.group, text) }) });
          leadFlushOne(proj);
        }
      } catch (e) { console.log('lead ' + proj.project + ': ' + redact(String(e.message || e))); }
    }
    chatEmitState(proj, slug);
    chatContextRefresh(ch);
    chatHistorySoon(ch);
    const upTo = chatLandSeq;
    setTimeout(() => {
      // the turn is over and the log is written: a block still waiting will not come
      if (ch.landing.some((l) => l.id <= upTo)) { ch.landing = ch.landing.filter((l) => l.id > upTo); ch.landed = Math.max(ch.landed, upTo); }
      chatEmit(ch.key, 'history', {});
    }, 1200);
    chatIdle(ch);
  }
};
const chatStart = (proj, slug, b) => {
  const key = proj.name + '/' + slug;
  let a = loadChat(proj, slug);
  // a group chat (the conductor) has no plan session: it is a root chat in the group folder;
  // a lead chat is a root chat in the repo root (D6)
  if ((proj.isGroup || proj.isLead) && !a.root) { a = { ...a, root: true }; saveChat(proj, slug, a); }
  // the run made the worktree: the root chat's session stays in the repo root, so the chat moves on
  if (a.root && !rootChat(proj, slug, a)) { a = { ...a, root: false, current: null, fork: false }; saveChat(proj, slug, a); }
  const ps = planSessions(proj, slug), { wtPath } = ps;
  // an upgrade chat runs in its run folder and edits the files of the upgrade worktree
  const addDirs = (ps.addDirs || []).flatMap((d) => ['--add-dir', d]);
  a = followVscodeCopy(proj, slug, a);
  // a root chat with no session yet starts a new one; chatOnLine records its id
  const id = a.current ? a.current.id : a.root ? null : defaultSession(ps);
  if (!id && !a.root) return { error: 'This plan has no Claude session to continue yet.' };
  if (!a.current && id) a.current = { id, base: id, copy: false };
  const fork = !!a.fork;
  saveChat(proj, slug, a);
  const mode = CHAT_MODES.includes(b.mode) ? b.mode : 'default';
  const model = chatModel(b.model) === 'default' ? '' : b.model;
  // the conductor gets one rule: the read-only dash CLI and its dash note (D3)
  const dirs = [wtPath, ...(ps.addDirs || []), proj.root];
  // the chat of an open "to PR" run, in its run worktree, also gets the rules of the run:
  // auto-pipeline.sh --chat-rules prints them (an older script without the case is never run).
  // Only the plan's run worktree: not the repo root and not the run folder of an upgrade chat
  const inWorktree = !proj.isGroup && proj.hasPipeline && wtPath !== proj.root && wtPath === worktreeOf(proj, slug) && existsSync(wtPath);
  let lines = [];
  if (inWorktree)
    try {
      if (CHAT_RULES_RE.test(readFileSync(proj.launcherScript, 'utf8')))
        lines = execFileSync('bash', [proj.launcherScript, '--chat-rules', slug], {
          cwd: proj.root, env: { ...ENV, DASH_LOCAL_REPOS: localRepos(proj, allProjects()).join('\n') },
          timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n');
    } catch { lines = []; }
  // the PR list is read only when there are rules to give: a group or root chat starts no gh call
  const run = chatRules({ slug, inWorktree, prOpen: lines.some(Boolean) && prOpenNow(proj, slug), lines });
  const lead = proj.isLead ? leadArgs(proj) : { settings: [], allow: [] };
  const allow = proj.isGroup ? ['Bash(node ' + DASH_REPO + '/apps/dashboard/dash.mjs:*)'] : [...repoAllowRules(dirs), ...run, ...lead.allow];
  const deny = proj.isGroup ? [] : repoAllowRules(dirs, 'deny');
  // the flags the VS Code extension starts its sessions with; --disallowedTools and
  // --allowedTools take every word after them, so they come last
  const meta = { project: proj.name, slug, session: fork ? null : id, fork, mode, model: model || 'default' };
  const { child, metaFile } = chatRelayStart(key, meta, ['claude', '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--setting-sources', 'user,project,local', '--permission-prompt-tool', 'stdio', '--permission-mode', mode,
    ...(model ? ['--model', model] : []), ...(id ? ['--resume', id, ...(fork ? ['--fork-session'] : [])] : []), ...addDirs,
    ...lead.settings, ...permissionArgs({ allow, deny })], wtPath);
  return chatAttach(proj, slug, child, { ...meta, metaFile, fresh: true });
};
// the chat's state around its claude. fresh: claude has just started; otherwise this is a
// reconnect after a restart, and the relay replays the turn running now through chatOnLine.
const chatAttach = (proj, slug, child, { session, fork, mode, model, metaFile, fresh }) => {
  const key = proj.name + '/' + slug, { wtPath } = planSessions(proj, slug);
  const ch = { key, proj, slug, child, metaFile, session, fork: !!fork, mode, model: model || 'default', busy: false,
    closing: false, turnsEnded: 0, partial: '', landing: [], landed: 0, waits: new Map(), pending: new Map(), bg: new Set(), err: '', last: null,
    lastLineAt: 0, carrying: null, stoppedByOwner: false, introSent: false, leadAsked: false };
  chats.set(key, ch);
  chatNotes.delete(key);
  const gone = () => { try { unlinkSync(metaFile); } catch {} };
  child.on('exit', gone);
  child.on('error', gone);
  // a reconnect: the relay says a turn is running before it replays it
  child.on('busy', () => { ch.busy = true; });
  child.stdin.on('error', () => {});
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let j;
      try { j = JSON.parse(line); } catch { continue; }
      chatOnLine(ch, j);
    }
  });
  child.stderr.on('data', (d) => { ch.err = (ch.err + d).slice(-2000); });
  const done = (code) => {
    // a conductor batch that this claude carried goes back to the queue (a replaced chat only drops it)
    if (proj.isGroup) try { conductorAck(ch, false, 'claude ended'); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
    if (chats.get(key) !== ch) return;
    chats.delete(key);
    clearTimeout(ch.idleTimer);
    for (const f of ch.pending.values()) f(null);
    if (code && ch.busy) chatNotes.set(key, (ch.err.trim() || 'claude stopped (exit ' + code + ')').slice(-600));
    chatEmitState(proj, slug);
    chatEmit(key, 'history', {});
  };
  child.on('exit', done);
  child.on('error', (e) => { ch.err = 'Could not start claude: ' + e.message; ch.busy = true; done(-1); });
  if (fresh) chatControl(ch, { subtype: 'initialize' }).then((r) => {
    const m = metaOf(r);
    if (m) chatMetaCache.set(wtPath, { ...chatMetaCache.get(wtPath), ...m });
    chatContextRefresh(ch);
  });
  else chatContextRefresh(ch);
  chatIdle(ch);
  return ch;
};
// a message from the page; it starts the session when none is open. `opts` comes only from the server
// (the conductor delivery): `fromConductor`, and `carry` with `gen` for the batch this message carries (D5, D7).
const chatMessage = async (proj, slug, b, opts = {}) => {
  const key = proj.name + '/' + slug;
  let q = String(b.text || '').trim().slice(0, 20000);
  const imgs = chatImages(b.images);
  if (imgs.error) return { ok: false, output: imgs.error };
  if (!q && !imgs.length) return { ok: false, output: 'Type a message first.' };
  if (localLocks.has(key) || prUpdateHeld(proj, slug))
    return { ok: false, output: 'A Push, Discard or PR update is running in this plan. Send it when that has finished.' };
  // the conductor runs in its group folder, made at its first message
  if (proj.isGroup) mkdirSync(proj.root, { recursive: true });
  const { wtPath } = planSessions(proj, slug);
  let ch = chats.get(key);
  if (ch && ch.closing) {
    // it is being closed (idle, a run starting, Stop): let it go, then open the session again
    await new Promise((r) => { ch.child.once('exit', r); setTimeout(r, 5000); });
    if (chats.get(key) === ch) chats.delete(key);
    ch = chats.get(key);
  }
  if (!ch) {
    if (!existsSync(wtPath)) return { ok: false, output: 'The folder ' + tilde(wtPath) + ' is gone, so the session cannot run there.' };
    if (existsSync(path.join(proj.plansDir, slug + '.md'))
      && (proj.hasPipeline ? await pipelineLive(proj, slug) : genericRunInfo(proj, slug).live))
      return { ok: false, output: 'A run or another chat is working in this plan right now. Send it when that has stopped.' };
    ch = chatStart(proj, slug, b);
    if (ch.error) return { ok: false, output: ch.error };
  } else applyModeModel(ch, b, false);   // the pickers change the open session, as the extension's do
  if (proj.isGroup) {
    let a = loadChat(proj, slug);
    // a new conductor session gets the intro first, also before an owner message (D9); a second message
    // sent before claude reports the session id (a.current) must not get it again
    const intro = conductorIntro(proj.group);
    if ((!a.current && !ch.introSent) || a.introOwed) {
      ch.introSent = true;
      // a slash command (/model, /compact) must be the start of its message: it goes alone, and the
      // next message of the session carries the intro (introOwed is in the chat state, so it outlives a restart)
      const owed = q.startsWith('/');
      if (!owed) q = intro + '\n\n' + q;
      const h = owed ? a.introHash : introHash(intro);
      if (owed !== !!a.introOwed || h !== a.introHash) { a = { ...a, introOwed: owed, introHash: h }; saveChat(proj, slug, a); }
    } else if (a.current && !q.startsWith('/') && a.introHash !== introHash(intro)) {
      // a session that started before the dashboard changed its rules gets the new rules once
      q = INTRO_CHANGED + '\n' + intro + '\n\n' + q;
      a = { ...a, introHash: introHash(intro) }; saveChat(proj, slug, a);
    }
    // an owner message ends a pause (D11)
    if (!opts.fromConductor && (a.paused || a.fails)) saveChat(proj, slug, { ...a, paused: false, fails: 0 });
    // an owner message closes the conductor's open owner message (plan 3b D11); a slash command (/model, /compact)
    // is no answer, so the message stays open
    if (!opts.fromConductor && !String(b.text || '').trim().startsWith('/')) try { CONDUCTOR_IO.remove(askFile(proj.group)); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
  }
  if (proj.isLead) {
    const la = loadChat(proj, slug), intro = leadIntro(proj, slug);
    if (!ch.introSent && !la.current) {
      // a new lead session gets the intro first, also before a slash command: a lead never sends one alone (D9)
      ch.introSent = true;
      q = intro + '\n\n' + q;
      saveChat(proj, slug, { ...la, introHash: introHash(intro) });
    } else if (la.current && !q.startsWith('/') && la.introHash !== introHash(intro)) {
      // a lead session that started before the dashboard changed its rules gets the new rules once
      q = INTRO_CHANGED + '\n' + intro + '\n\n' + q;
      saveChat(proj, slug, { ...la, introHash: introHash(intro) });
    }
    // the plan request of the slot, for the "Planning now" group of the run strip (leadPlanning)
    const lb = loadChat(proj, slug), planReq = leadPlanRequest(b.text, lb.planReq, !!lb.current);
    if (JSON.stringify(planReq || null) !== JSON.stringify(lb.planReq || null)) saveChat(proj, slug, { ...lb, planReq });
  }
  const content = [];
  // a group or lead chat has no plan file and no worktree: it takes no selected lines (D10)
  const sel = proj.isGroup || proj.isLead ? '' : selectionTag(proj, slug, wtPath, b.selection);
  if (sel) content.push({ type: 'text', text: sel });
  content.push(...imgs);
  if (q) content.push({ type: 'text', text: q });
  // the batch is carried from the send on, with no await in between, so no result can come before it (D5)
  if (proj.isGroup && opts.carry) ch.carrying = { kind: opts.carry, gen: opts.gen };
  chatSend(ch, { type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content } });
  ch.busy = true;
  ch.partial = '';
  chatIdle(ch);
  chatEmitState(proj, slug);
  return { ok: true };
};
// pasted pictures, as the image blocks the VS Code extension sends; the page scales them down first
const CHAT_IMG_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const chatImages = (list) => {
  if (!Array.isArray(list) || !list.length) return [];
  if (list.length > 10) return { error: 'Send at most 10 images in one message.' };
  const out = [];
  for (const x of list) {
    const type = String(x?.media_type || ''), data = String(x?.data || '');
    if (!CHAT_IMG_TYPES.has(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
      return { error: 'An image is not a PNG, JPEG, GIF or WebP picture.' };
    if (data.length > 7e6) return { error: 'An image is larger than 5 MB.' };
    out.push({ type: 'image', source: { type: 'base64', media_type: type, data } });
  }
  return out;
};
// lines picked in the diff or the plan, in the words the VS Code extension uses for them
const selectionTag = (proj, slug, wtPath, s) => {
  if (!s || typeof s.text !== 'string' || !s.text.trim()) return '';
  const file = String(s.file || '');
  if (file && (file.startsWith('/') || file.split('/').some((x) => x === '..'))) return '';
  const abs = s.side === 'plan' ? planPathOf(proj, slug) : file ? path.join(wtPath, file) : '';
  const where = !abs ? 'the dashboard' : s.side === 'old' ? 'the version before this pull request of ' + abs : abs;
  const lines = +s.start > 0 && +s.end >= +s.start ? 'the lines ' + +s.start + ' to ' + +s.end + ' from ' : 'this text ' + (abs ? 'from ' : 'in ');
  return '<ide_selection>The user selected ' + lines + where + ':\n' + s.text.slice(0, 20000) +
    '\n\nThis may or may not be related to the current task.</ide_selection>';
};
const chatAnswer = (proj, slug, b) => {
  const ch = chats.get(proj.name + '/' + slug), req = ch && ch.waits.get(b.id);
  if (!req) return { ok: false, output: 'The agent no longer waits for this answer.' };
  ch.waits.delete(b.id);
  // "for this chat": the rules claude suggested, kept for this session only
  const rules = (req.permission_suggestions || []).filter((s) => s.type === 'addRules')
    .map((s) => ({ ...s, destination: 'session' }));
  // "all edits": the session switches to acceptEdits, as the extension's "allow all edits" does
  const edits = b.edits && (req.permission_suggestions || []).some((s) => s.type === 'setMode' && s.mode === 'acceptEdits');
  if (edits) ch.mode = 'acceptEdits';
  // an approved plan ends Plan mode; the next turn's init says which mode claude went on in
  if (b.allow && req.tool_name === 'ExitPlanMode' && ch.mode === 'plan') ch.mode = 'default';
  // AskUserQuestion: the answers go into the tool's input, keyed by the question text, as the
  // extension's question form sends them
  let input = req.input || {};
  if (b.allow && req.tool_name === 'AskUserQuestion' && b.answers && typeof b.answers === 'object') {
    const asked = new Set((input.questions || []).map((q) => q.question));
    const answers = Object.fromEntries(Object.entries(b.answers)
      .filter(([q, a]) => asked.has(q) && typeof a === 'string' && a.trim()).map(([q, a]) => [q, a.trim().slice(0, 4000)]));
    if (!Object.keys(answers).length) { ch.waits.set(b.id, req); return { ok: false, output: 'Pick an answer first.' }; }
    input = { ...input, answers };
  }
  const response = b.allow
    ? { behavior: 'allow', updatedInput: input, ...(edits ? { updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }
      : b.always && rules.length ? { updatedPermissions: rules } : {}) }
    : { behavior: 'deny', message: String(b.message || 'The user said no. Wait for their next message.').slice(0, 2000) };
  chatSend(ch, { type: 'control_response', response: { subtype: 'success', request_id: b.id, response } });
  chatEmitState(proj, slug);
  return { ok: true };
};
const chatStop = (proj, slug) => {
  const ch = chats.get(proj.name + '/' + slug);
  if (!ch) return { ok: true };
  // a Stop during a delivered conductor turn pauses the delivery, whatever result follows (D11)
  if (ch.carrying) ch.stoppedByOwner = true;
  for (const id of ch.waits.keys())
    chatSend(ch, { type: 'control_response', response: { subtype: 'success', request_id: id,
      response: { behavior: 'deny', message: 'The user stopped this.', interrupt: true } } });
  ch.waits.clear();
  chatControl(ch, { subtype: 'interrupt' });
  // a turn that does not end on the interrupt ends with the process. A turn that did end may
  // be followed at once by a new one for the queued messages, and that one stays.
  const turns = ch.turnsEnded;
  setTimeout(() => { if (chats.get(ch.key) === ch && ch.busy && ch.turnsEnded === turns) chatKill(ch); }, 8000);
  return { ok: true };
};
// a run is starting in this folder: the chat gives way (its transcript stays) and lets go of
// its pinned session, because a launch or resume starts a new session that reads the report.
// Kept pinned, the panel showed the session from before the resume and never the new one.
const chatEnd = (proj, slug) => {
  const ch = chats.get(proj.name + '/' + slug);
  if (ch) chatKill(ch);
  const a = loadChat(proj, slug);
  if (a.root || (!a.current && !a.fork)) return;   // a root chat moves on by itself in chatStart
  a.current = null; a.fork = false;
  saveChat(proj, slug, a);
};
// Fork: the next message goes on in a copy of this session. New chat: the next message
// starts again from the run's latest session. Both close the open claude.
const chatRestart = (proj, slug, fork) => {
  const key = proj.name + '/' + slug, ch = chats.get(key);
  if (ch && ch.busy) return { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' };
  if (ch) { chats.delete(key); ch.child.kill(); }
  const a = loadChat(proj, slug);
  if (fork) a.fork = true;
  else { a.current = null; a.fork = false; }
  // the next session gets the intro again (plan 3e D17): a fork with the refresh, a new chat with the intro
  delete a.introHash;
  // a conductor's New chat or Fork starts a new measure of the context
  if (proj.isGroup) Object.assign(a, { baseUsed: null, notes: null, notesFails: 0 });
  saveChat(proj, slug, a);
  chatNotes.delete(key);
  chatEmitState(proj, slug);
  chatEmit(key, 'history', {});
  return { ok: true };
};
// transcript file -> { key: 'size:mtimeMs', last }: the last message you sent in a tab's session.
// A tab that is not open does not change, so its text comes from here and its transcript is not read again.
const tabLastCache = new Map();
const TAB_LAST_KEPT = 100;
const TAB_TAIL_BYTES = 256 * 1024;
/**
 * Give the last message you sent in a transcript, cut to 120 characters. Reads only the end of
 * the file (more when that end has no message of yours), and not through the shared transcript
 * cache, so many copy tabs do not push the open chats out of it.
 * @param {string} file the transcript file
 * @param {string} cwd the folder of the session (for the selection labels)
 * @param {number} size the size of the file
 * @returns {string} the text, or '' when there is none
 */
const lastYouText = (file, cwd, size) => {
  for (let n = TAB_TAIL_BYTES; ; n *= 4) {
    const from = Math.max(0, size - n), buf = Buffer.alloc(size - from), t = { items: [], tools: new Map() };
    const fd = openSync(file, 'r');
    try { readSync(fd, buf, 0, buf.length, from); } finally { closeSync(fd); }
    const lines = buf.toString('utf8').split('\n');
    if (from > 0) lines.shift();   // the first line is cut
    for (const line of lines) transcriptLine(t, line, cwd);
    const you = t.items.findLast((it) => it.k === 'you' && it.text);
    if (you || from === 0) return you ? String(you.text).slice(0, 120) : '';
  }
};
/**
 * Give the session tabs of a chat: the run's latest session (kind 'run'), then each copy
 * that Fork made, then the open session when it is in neither (a VS Code copy, kind 'copy').
 * A session with no transcript file gets no tab.
 * @param {object} a the chat file (loadChat), after followVscodeCopy
 * @param {{ wtPath: string, transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
 * @returns {{ id: string, kind: 'run' | 'copy', at: number, last: string }[]}
 */
const chatTabs = (a, ps) => {
  const ids = [], seen = new Set();
  const add = (id, kind) => { if (id && !seen.has(id)) { seen.add(id); ids.push({ id, kind }); } };
  add(runSessions(ps).at(-1)?.id, 'run');
  for (const id of a.copies || []) add(id, 'copy');
  add(a.current ? a.current.id : defaultSession(ps), 'copy');
  const tabs = [];
  for (const { id, kind } of ids) {
    const file = path.join(ps.transcriptDir, id + '.jsonl');
    let st;
    try { st = statSync(file); } catch { continue; }
    const key = st.size + ':' + st.mtimeMs, hit = tabLastCache.get(file);
    let last;
    if (hit && hit.key === key) last = hit.last;
    else {
      last = lastYouText(file, ps.wtPath, st.size);
      tabLastCache.delete(file);
      tabLastCache.set(file, { key, last });
      if (tabLastCache.size > TAB_LAST_KEPT) tabLastCache.delete(tabLastCache.keys().next().value);
    }
    tabs.push({ id, kind, at: st.mtimeMs, last });
  }
  return tabs;
};
/**
 * Switch the chat to one of its session tabs: the next message continues that session.
 * A click on the open tab only cancels a pending Fork. Closes the open claude, as Fork does.
 * @param {object} proj the project
 * @param {string} slug the plan slug
 * @param {string} id the session id of the tab
 * @returns {{ ok: boolean, output?: string }}
 */
const chatSwitch = (proj, slug, id) => {
  const key = proj.name + '/' + slug, ch = chats.get(key);
  if (ch && ch.busy) return { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' };
  const a = followVscodeCopy(proj, slug, loadChat(proj, slug));
  const ps = planSessions(proj, slug), tabs = chatTabs(a, ps), run = tabs.find((t) => t.kind === 'run');
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return { ok: false, output: 'This session is not a tab of this chat.' };
  const open = a.current ? a.current.id : defaultSession(ps);
  if (id === open) {
    a.fork = false;
    saveChat(proj, slug, a);
    chatEmitState(proj, slug);
    return { ok: true };
  }
  if (ch) { chats.delete(key); ch.child.kill(); }
  // the open session you leave: the pinned one, or the VS Code copy the chat opened by itself
  const leave = open;
  if (leave && tabs.some((t) => t.id === leave) && !runSessions(ps).some((s) => s.id === leave) && !(a.copies || []).includes(leave)) {
    a.copies = [...(a.copies || []), leave];
    a.bases = { ...(a.bases || {}), [leave]: a.current ? a.current.base : run?.id || leave };
  }
  // at: the chat stays on the session you picked until its VS Code copy changes after this click
  if (tab.kind === 'run') a.current = { id, base: id, copy: false, at: Date.now() };
  else a.current = { id, base: (a.bases || {})[id] || run?.id || id, copy: true, at: Date.now() };
  a.fork = false;
  // the other session may know another intro: its next message gets the refresh (plan 3e D17)
  delete a.introHash;
  // a conductor that switches to another session starts a new measure of the context, as New chat does
  if (proj.isGroup) Object.assign(a, { baseUsed: null, notes: null, notesFails: 0 });
  saveChat(proj, slug, a);
  chatNotes.delete(key);
  chatEmitState(proj, slug);
  chatEmit(key, 'history', {});
  return { ok: true };
};
const chatSetMode = (proj, slug, b) => {
  const ch = chats.get(proj.name + '/' + slug);
  if (!ch || ch.closing) return { ok: true };   // the next message starts the session with them
  applyModeModel(ch, b, true);
  chatEmitState(proj, slug);
  return { ok: true };
};
/** Gives the main value of the permission request `r`: its command, file, URL, pattern or skill, else ''. */
const waitWhat = (r) => { const i = (r && r.input) || {}; return String(i.command || i.file_path || i.url || i.pattern || i.skill || ''); };
// what the panel shows around the history: who it talks to, what it waits for
const waitView = (id, r) => {
  const i = r.input || {};
  return {
    id, tool: r.display_name || r.tool_name, description: r.description || i.description || '',
    what: clip(waitWhat(r), 2000),
    detail: r.tool_name === 'ExitPlanMode' ? clip(i.plan, 20000) : r.tool_name === 'Bash' || r.tool_name === 'Read' ? '' : toolInput(r.tool_name, i),
    plan: r.tool_name === 'ExitPlanMode',
    // AskUserQuestion: the page shows the questions with their options instead of Allow / Deny
    ask: r.tool_name === 'AskUserQuestion' && Array.isArray(i.questions) ? i.questions.slice(0, 8).map((q) => ({
      question: clip(q.question, 2000), header: clip(q.header, 60), multi: !!q.multiSelect,
      options: (Array.isArray(q.options) ? q.options : []).slice(0, 12).map((o) => ({ label: clip(o.label, 200), description: clip(o.description, 1000) })),
    })) : null,
    always: (r.permission_suggestions || []).some((s) => s.type === 'addRules'),
    edits: (r.permission_suggestions || []).some((s) => s.type === 'setMode' && s.mode === 'acceptEdits'),
  };
};
const chatState = (proj, slug) => {
  const key = proj.name + '/' + slug, ch = chats.get(key), a = followVscodeCopy(proj, slug, loadChat(proj, slug));
  const ps = planSessions(proj, slug);
  const latest = defaultSession(ps);
  const tabs = chatTabs(a, ps);
  return {
    live: !!ch, busy: !!(ch && ch.busy), bg: ch ? ch.bg.size : 0, mode: ch ? ch.mode : null, model: ch ? ch.model : null,
    session: ch && ch.session ? ch.session : a.current ? a.current.id : latest,
    current: a.current || null, latest, fork: !!a.fork, tabs,
    waits: ch ? [...ch.waits].map(([id, r]) => waitView(id, r)) : [],
    partial: ch ? ch.partial : '', landing: ch ? ch.landing : [], last: ch ? ch.last : null, error: chatNotes.get(key) || '',
    context: chatContext(proj, slug, ch, a),
    idleFrom: chatIdleFrom(proj, slug),
    startedAt: chatStartedAt(proj, slug),
  };
};
// when the session began: the time of the first item in its transcript (a copy keeps its base's start)
const chatStartedAt = (proj, slug) => {
  const tr = chatTranscript(proj, slug);
  if (!tr) return null;
  try { return (readTranscript(tr.file, tr.wtPath).items.find((it) => it.at) || {}).at || null; } catch { return null; }
};
// when the session last wrote to its transcript: the composer counts the idle time from it,
// because the prompt cache usually expires after an hour without a request
const chatIdleFrom = (proj, slug) => {
  const tr = chatTranscript(proj, slug);
  try { return tr ? statSync(tr.file).mtimeMs : null; } catch { return null; }
};
const chatEvents = (req, res, proj, slug) => {
  const key = proj.name + '/' + slug;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  if (!chatClients.has(key)) chatClients.set(key, new Set());
  chatClients.get(key).add(res);
  res.write('event: state\ndata: ' + JSON.stringify(chatState(proj, slug)) + '\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  chatWatchAdd(key, proj, slug);
  req.on('close', () => { clearInterval(ping); chatClients.get(key)?.delete(res); });
};

// ---------- chat file check: a transcript that grows without this dashboard's claude ----------
// A VS Code copy, a terminal session or a chat from before a restart writes the transcript, but only the
// dashboard's own claude sends `history`. One timer for all open chat streams compares the size and time of each
// transcript (one stat per chat) and sends `history` and `state` when they change. It finds the transcript again
// (chatTranscript reads the session folder) only when the folder changes, or every CHAT_FIND_TICKS ticks.
const CHAT_CHECK_MS = process.env.DASH_CHAT_CHECK_MS == null ? 2000 : +process.env.DASH_CHAT_CHECK_MS;   // 0: off
const CHAT_FIND_TICKS = 15;
const chatChecked = new Map();   // plan key -> { proj, slug, file, dir, sig, dirSig, n }
let chatCheckTimer = null;
const statSig = (f) => { try { const s = statSync(f); return s.size + ':' + s.mtimeMs; } catch { return ''; } };
/** Finds the transcript that the chat `w` shows now, and keeps its folder for the next ticks. */
const chatCheckFind = (w) => {
  const tr = chatTranscript(w.proj, w.slug);
  w.file = tr ? tr.file : null;
  w.dir = tr ? path.dirname(tr.file) : null;
  w.dirSig = w.dir ? statSig(w.dir) : '';
  w.n = 0;
};
/** Starts the check of the chat `key` for an open stream. The first tick has a change only when the transcript changes after now. */
const chatWatchAdd = (key, proj, slug) => {
  if (!CHAT_CHECK_MS) return;
  let w = chatChecked.get(key);
  if (!w) {
    w = { proj, slug };
    try { chatCheckFind(w); } catch { w.file = w.dir = null; w.dirSig = ''; w.n = 0; }
    w.sig = w.file ? w.file + '|' + statSig(w.file) : '';
    chatChecked.set(key, w);
  }
  if (!chatCheckTimer) { chatCheckTimer = setInterval(chatCheckTick, CHAT_CHECK_MS); chatCheckTimer.unref(); }
};
/** One check of every chat with an open stream. A chat without streams leaves the check; without chats the timer stops. */
const chatCheckTick = () => {
  for (const [key, w] of chatChecked) {
    if (!(chatClients.get(key) || new Set()).size) { chatChecked.delete(key); continue; }
    try {
      if (++w.n >= CHAT_FIND_TICKS || (w.dir && statSig(w.dir) !== w.dirSig)) chatCheckFind(w);
      const sig = w.file ? w.file + '|' + statSig(w.file) : '';
      if (sig === w.sig) continue;
      w.sig = sig;
      // a turn of the dashboard's own claude sends its own history events
      if (chats.get(key)?.busy) continue;
      chatEmit(key, 'history', {});
      chatEmitState(w.proj, w.slug);
    } catch (e) { console.log(`chat check: ${key}: ${redact(e.message || e)}`); }
  }
  if (!chatChecked.size) { clearInterval(chatCheckTimer); chatCheckTimer = null; }
};

// ---------- conductor: one group chat that gets the watcher events of its group ----------
// Guide: docs/plans-dashboard.md, "The conductor". Pure helpers: conductor.mjs. The plan's decisions D1–D12
// are in .plans/done/20261129-172837-conductor-chat-and-events.md.

/**
 * Tells if this dashboard owns the conductors: it holds the watcher lock, or no live process holds it
 * (a test dashboard alone with DASH_WATCH_MS=0). Only the owner may write a conductor's chat state (D7).
 */
const ownsConductors = () => ownsWatcher();
/**
 * Tells if the chat `ch` is idle: not busy, no permission wait, no background task, not closing, and no
 * conversation line from claude for 3 seconds (D12).
 */
const chatIdleNow = (ch) => !ch.busy && !ch.closing && !ch.waits.size && !ch.bg.size && Date.now() - (ch.lastLineAt || 0) >= 3000;
/** Gives a short hash of an intro text: the chat state keeps it, so a changed intro reaches a running session once. */
const introHash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);
/** The line before the intro that a running conductor or lead session gets when the dashboard changed its rules. */
const INTRO_CHANGED = 'The dashboard changed your rules. These rules replace the rules you got before; follow them from now on:';
/** Gives the intro of a new conductor session of `group` (D9). */
const conductorIntro = (group) => introText({
  group, projects: allProjects().filter((p) => p.group === group).map((p) => p.name),
  dashCmd: 'node ' + DASH_REPO + '/apps/dashboard/dash.mjs --port ' + PORT,
});
const conductorRunning = new Set();   // the groups whose delivery runs now
const conductorTimers = new Map();    // group -> the timer of conductorSoon()
const conductorSendError = new Map(); // group -> the send error logged last (logged once until a send works)
const conductorSmallLogged = new Map(); // group -> the session whose "limit below a new session" is logged

/**
 * Delivers the queued events of `group` to its conductor chat: one batch message when the chat is idle, a notes turn
 * and a fresh session when the context is at the limit, and nothing when the conductor is off, paused or busy.
 * Only the dashboard that holds the watcher lock delivers; one delivery per group runs at a time.
 */
const conductorDeliver = async (group) => {
  if (conductorRunning.has(group)) return;
  conductorRunning.add(group);
  try { await conductorDeliverOnce(group); } finally { conductorRunning.delete(group); }
};
const conductorDeliverOnce = async (group) => {
  if (!holdsLock()) return;
  let s = loadConductor(group);
  const gp = groupChatProj(group);
  if (!gp) return;
  const key = gp.name + '/' + CONDUCTOR_SLUG, qf = conductorQueueFile(group), sf = conductorSendingFile(group);
  let ch = chats.get(key);
  if (!s.on) {
    // off: nothing waits and nothing is carried; an old result then acks nothing
    fence();
    CONDUCTOR_IO.remove(qf);
    CONDUCTOR_IO.remove(sf);
    // a Stop of the dropped batch must not pause the next one
    if (ch) { ch.carrying = null; ch.stoppedByOwner = false; }
    return;
  }
  let a = loadChat(gp, CONDUCTOR_SLUG);
  // the switch went off and on (maybe in another dashboard): the owner resets the pause (D7)
  if (a.gen !== s.gen) { a = { ...a, gen: s.gen, paused: false, fails: 0 }; saveChat(gp, CONDUCTOR_SLUG, a); }
  // a batch that no live chat carries (a restart, a replaced chat) goes back to the front of the queue (D5)
  if (readLines(CONDUCTOR_IO, sf).length && !(ch && ch.carrying)) {
    fence();
    moveLines(CONDUCTOR_IO, sf, qf, Infinity, { front: true });
  }
  if (a.paused || (ch && ch.carrying) || !readLines(CONDUCTOR_IO, qf).length || (ch && !chatIdleNow(ch))) return;

  // the fresh session: measure the context first (the answer is no conversation line, D12)
  const gen = s.gen;
  if (ch) await chatContextRefresh(ch);
  ch = chats.get(key);
  if (ch && (!chatIdleNow(ch) || ch.carrying)) return;
  s = loadConductor(group);
  if (!s.on || s.gen !== gen) return;
  a = loadChat(gp, CONDUCTOR_SLUG);
  if (a.paused) return;
  const used = ch?.context?.used ?? (a.context && a.current && a.context.session === a.current.id ? a.context.used : undefined);
  if (a.baseUsed == null && Number.isFinite(used)) { a = { ...a, baseUsed: used }; saveChat(gp, CONDUCTOR_SLUG, a); }
  let kind = 'batch';
  if (a.current && needsFresh(used, s.freshAtTokens, a.baseUsed)) {
    if (a.notes !== 'done') kind = 'notes';
    else {
      if (ch) { chats.delete(key); ch.child.kill(); ch = null; }
      a = { ...a, root: true, current: null, fork: false, own: [], context: null, baseUsed: null, notes: null, notesFails: 0 };
      saveChat(gp, CONDUCTOR_SLUG, a);
      console.log('conductor ' + group + ': a fresh session starts');
    }
  } else {
    // the context fell again (for example after /compact): the next limit needs a new notes turn
    if (a.notes === 'done') { a = { ...a, notes: null }; saveChat(gp, CONDUCTOR_SLUG, a); }
    const sid = a.current && a.current.id;
    if (Number.isFinite(used) && used >= s.freshAtTokens && conductorSmallLogged.get(group) !== sid) {
      conductorSmallLogged.set(group, sid);
      console.log('conductor ' + group + ': the limit is below the size of a new session');
    }
  }

  // the send: no await between the idle check above and chatSend() in chatMessage()
  let text = SAVE_NOTES_TEXT;
  if (kind === 'batch') {
    const events = readLines(CONDUCTOR_IO, qf);
    const intro = conductorIntro(group);
    const room = a.current && !a.introOwed && a.introHash === introHash(intro) ? 0 : INTRO_CHANGED.length + intro.length + 3;
    const r = batchText(events, { room: MESSAGE_MAX - room });
    if (!r.sent) return;
    fence();
    moveLines(CONDUCTOR_IO, qf, sf, r.sent);
    text = r.text;
  }
  // an open chat keeps the owner's mode and model (D3); a closed one gets them back from its record
  const { mode, model } = savedModeModel(ch, a);
  let r;
  try { r = await chatMessage(gp, CONDUCTOR_SLUG, { text, mode, model }, { fromConductor: true, carry: kind, gen: s.gen }); } catch (e) {
    // a throw after the send: the live chat carries the batch, and its result acks it
    if (chats.get(key)?.carrying) throw e;
    // a throw before the send (for example the chat start) is one failed delivery, as a refused send is
    r = { ok: false, output: String((e && e.message) || e) };
  }
  if (r.ok) { conductorSendError.delete(group); return; }
  // no send was made, so nothing carries the batch: it goes back, and the failure counts
  if (conductorSendError.get(group) !== r.output) {
    conductorSendError.set(group, r.output);
    console.log('conductor ' + group + ': cannot send (' + redact(String(r.output || '')) + ')');
  }
  if (kind === 'batch') { fence(); moveLines(CONDUCTOR_IO, sf, qf, Infinity, { front: true }); }
  conductorFailed(gp, kind);
};
// counts one failed delivery of `kind` in the chat state: 3 failed batches pause; 2 failed notes turns give up the notes
const conductorFailed = (gp, kind, stopped = false) => {
  const a = loadChat(gp, CONDUCTOR_SLUG);
  if (kind === 'notes') {
    const n = (a.notesFails || 0) + 1;
    if (n >= 2) console.log('conductor ' + gp.group + ': the notes turn failed twice, a fresh session starts without notes');
    saveChat(gp, CONDUCTOR_SLUG, { ...a, notesFails: n, ...(n >= 2 ? { notes: 'done' } : {}) });
    return;
  }
  const fails = (a.fails || 0) + 1;
  saveChat(gp, CONDUCTOR_SLUG, { ...a, fails, ...(fails >= FAILS_TO_PAUSE || stopped ? { paused: true } : {}) });
};
/**
 * Acks the batch or the notes turn that the chat `ch` carries, at its first result (`ok`) or at its end (`ok` false).
 * `why` is the result subtype or the reason. A good end deletes the `sending` file; any other end puts the batch
 * back at the front of the queue and counts a failure. A chat that was replaced, a lost lock or a changed settings
 * generation only drops the carrier (D5). Gives true when it put a batch back.
 */
const conductorAck = (ch, ok, why) => {
  if (!ch.carrying) { ch.stoppedByOwner = false; return false; }
  const carrying = ch.carrying, stopped = !!ch.stoppedByOwner;
  ch.carrying = null;
  ch.stoppedByOwner = false;
  const group = ch.proj.group;
  if (!holdsLock() || chats.get(ch.key) !== ch || carrying.gen !== loadConductor(group).gen) return false;
  const good = ok && !stopped;
  if (carrying.kind === 'notes') {
    if (good) saveChat(ch.proj, CONDUCTOR_SLUG, { ...loadChat(ch.proj, CONDUCTOR_SLUG), notes: 'done' });
    // a Stop of the notes turn pauses as a Stop of a batch does (D11); it is no failed notes turn
    else if (stopped) {
      console.log('conductor ' + group + ': the notes turn was stopped by the owner, the delivery pauses');
      saveChat(ch.proj, CONDUCTOR_SLUG, { ...loadChat(ch.proj, CONDUCTOR_SLUG), paused: true });
    } else conductorFailed(ch.proj, 'notes');
    return false;
  }
  fence();
  if (good) {
    CONDUCTOR_IO.remove(conductorSendingFile(group));
    const a = loadChat(ch.proj, CONDUCTOR_SLUG);
    if (a.fails) saveChat(ch.proj, CONDUCTOR_SLUG, { ...a, fails: 0 });
    return false;
  }
  moveLines(CONDUCTOR_IO, conductorSendingFile(group), conductorQueueFile(group), Infinity, { front: true });
  console.log('conductor ' + group + ': delivery failed (' + (stopped ? 'stopped by the owner' : redact(String(why || 'unknown'))) + ')');
  conductorFailed(ch.proj, 'batch', stopped);
  return true;
};
/** Tries a delivery of `group` 3.5 seconds from now (one timer per group): after a turn of the conductor ends well. */
const conductorSoon = (group) => {
  clearTimeout(conductorTimers.get(group));
  conductorTimers.set(group, setTimeout(() => {
    conductorTimers.delete(group);
    conductorDeliver(group).catch((e) => console.log('conductor ' + group + ': ' + redact(String(e.message || e))));
  }, 3500));
};

// ---------- lead chats and conductor actions (plan 3b: .plans/done/20261130-130001-conductor-lead-chats.md, D1–D18) ----------

/** The answer of a conductor or lead chat write in a dashboard that does not own the conductors (3a D7, D14). */
const NOT_OWNER = 'The conductor runs in the dashboard that runs the watcher.';
/** The longest text of the conductor's owner message (D11). */
const ASK_MAX = 8000;
/** Gives the intro of a new lead chat session of the lead chat project `proj` in the slot `slug` (D9; plan 3f D7, D12). */
const leadIntro = (proj, slug = LEAD_SLUG) => leadIntroText({ project: proj.project, group: proj.group, lead: slug, repos: groupRepos(proj.group) });
/**
 * Gives `{ tickets: [{ ref, project }] }` for the tickets that the lead reply `text` names on its `Tickets created:`
 * line (`project`: the project of the group with that repo, else null), or `{}` when it names none.
 */
const leadTickets = (group, text) => {
  const refs = createdTickets(text);
  if (!refs.length) return {};
  const repos = groupRepos(group);
  return { tickets: refs.map((ref) => {
    const repo = ref.slice(0, ref.lastIndexOf('#'));
    return { ref, project: (repos.find((r) => r.repo.toLowerCase() === repo) || {}).project || null };
  }) };
};
/** Gives the GitHub repos of the projects of `group`: `[{ project, repo }]` (`repo` as `owner/repo`), in registry order. */
const groupRepos = (group) => allProjects().filter((p) => p.group === group)
  .map((p) => ({ project: p.name, repo: repoOf(p.issuesUrl) })).filter((r) => r.repo);
/**
 * Gives the extra `claude` arguments of a lead chat: the `--settings` hook that refuses each file edit outside
 * `<repo root>/.plans/` (lead-guard.mjs; the repo's own rules, for example `Edit(./**)`, still load), and the allow
 * rules to create a ticket in each GitHub repo of the group (`gh issue create --repo <owner/repo> …`).
 */
const leadArgs = (proj) => {
  const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";
  const hook = { type: 'command', command: q(process.execPath) + ' ' + q(path.join(DASH_REPO, 'apps/dashboard/lead-guard.mjs')) + ' ' + q(proj.root) };
  return {
    settings: ['--settings', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit', hooks: [hook] }] } })],
    allow: groupRepos(proj.group).map((r) => 'Bash(gh issue create --repo ' + r.repo + ' *)'),
  };
};
/**
 * Sets the permission mode `mode` (a value of CHAT_MODES) in each open lead chat of the projects of `group`, with the
 * same model. The chat record keeps it, so a closed chat starts again in it.
 */
const leadChatsSetMode = (group, mode) => {
  for (const p of allProjects().filter((x) => x.group === group))
    for (const slug of LEAD_SLUGS) {
      const ch = chats.get('lead:' + p.name + '/' + slug);
      if (ch) { applyModeModel(ch, { mode, model: ch.model }, false); chatEmitState(ch.proj, slug); }
      else {
        const lp = leadChatProj(p.name);
        if (lp && existsSync(chatFile(lp, slug))) saveChat(lp, slug, { ...loadChat(lp, slug), mode });
      }
    }
};
/** Gives the path of the open owner message of `group` (D11). */
const askFile = (group) => path.join(LEDGER_DIR, group, 'owner-ask.json');

/** The most lead chat events that wait in the lead chat state for the watcher lock (its `pending` list). */
const LEAD_PENDING_MAX = 100;
/**
 * Gives the `pending` list of the lead chat state `a` with the lead chat event `e` (`lead-reply` or `lead-asks`) added
 * at its end, with the time now. The list keeps its newest LEAD_PENDING_MAX events. chatOnLine() saves it in the same
 * write as the key that makes the event happen once (`lastResultKey`, `lastAskId`), so a restart or a failed event
 * write never loses an event (D10).
 */
const leadPendingAdd = (a, e) => [...(Array.isArray(a.pending) ? a.pending : []), { at: new Date().toISOString(), ...e }].slice(-LEAD_PENDING_MAX);
/**
 * Moves the waiting events of each lead chat slot (LEAD_SLUGS) of the lead chat project `lp` to its project's events
 * (and so to the conductor queue when the conductor is on), then tries a delivery. Only in the dashboard that holds the
 * watcher lock; else they wait for the next watcher tick (leadFlush). Each slot's list is read and shortened by itself:
 * the events go first and the list is shortened second, so a crash in between repeats an event and never loses one
 * (at least once, as the conductor queue). It never throws: an error in one slot is logged, its events stay for the
 * next try, and the loop goes on to the next slot.
 */
const leadFlushOne = (lp) => {
  if (!lp) return;
  let real = null;
  try {
    if (!holdsLock()) return;
    real = projByName(lp.project);
  } catch (err) { console.log('lead ' + lp.project + ': cannot add the event (' + redact(String(err.message || err)) + ')'); return; }
  if (!real) return;
  let moved = false;
  for (const slug of LEAD_SLUGS) {
    try {
      const list = loadChat(lp, slug).pending;
      if (!Array.isArray(list) || !list.length) continue;
      addEvents(real, list);
      moved = true;
      const now = loadChat(lp, slug);
      saveChat(lp, slug, { ...now, pending: (Array.isArray(now.pending) ? now.pending : []).slice(list.length) });
    } catch (err) { console.log('lead ' + lp.project + ' ' + slug + ': cannot add the event (' + redact(String(err.message || err)) + ')'); }
  }
  if (moved) try { conductorSoon(real.group); } catch (err) { console.log('lead ' + lp.project + ': ' + redact(String(err.message || err))); }
};
/** Moves the waiting events of every lead chat (leadFlushOne). Called by each watcher tick that holds the lock. */
const leadFlush = () => {
  for (const p of allProjects()) if (p.group) leadFlushOne(leadChatProj(p.name));
};

/**
 * The lead chat slots that a POST /api/lead/send holds from its pick until chatMessage() returns (`<chat project
 * name>/<slug>`, plan 3f D2): chatMessage() can wait for a closing chat, so the free test alone does not stop two
 * requests from taking one slot.
 */
const leadSlotBusy = new Set();
// a lead chat that works: a turn, a permission card, or a background task (agent or shell) that still runs (bgTrack)
const leadWorking = (ch) => !!(ch && !ch.closing && (ch.busy || ch.waits.size || ch.bg.size));
/**
 * Gives the lead chats of the project `proj` that write a plan now: each slot that is working and whose last
 * /skill-1-plan request (`planReq` of its chat file, leadPlanRequest()) is still its work. Each item is
 * `{ lead, text, tickets, at, asks }` (`asks`: it waits for a permission answer). A project with no group gives [].
 */
const leadPlanning = (proj) => {
  const lp = proj.group ? leadChatProj(proj.name) : null;
  if (!lp) return [];
  return LEAD_SLUGS.flatMap((slug) => {
    const ch = chats.get(lp.name + '/' + slug);
    if (!leadWorking(ch)) return [];
    const r = loadChat(lp, slug).planReq;
    return r && typeof r === 'object' ? [{ lead: slug, text: String(r.text || ''), tickets: Array.isArray(r.tickets) ? r.tickets : [],
      at: r.at || null, asks: ch.waits.size > 0 }] : [];
  });
};
/**
 * Tells why the lead chat slot `slug` of the lead chat project `lp` is not free for new work (plan 3f D2): `starting`
 * (a send holds it), `closing`, `working`, `unread` (its last reply has no `readAt`: `dash lead` did not read it; this
 * includes a reply saved before the slots, as plan 3f D2 says), or null when it is free. No await: the caller reserves
 * the slot right after.
 */
const leadSlotWhy = (lp, slug) => {
  const key = lp.name + '/' + slug;
  if (leadSlotBusy.has(key)) return 'starting';
  const ch = chats.get(key);
  if (ch && ch.closing) return 'closing';
  if (leadWorking(ch)) return 'working';
  const r = loadChat(lp, slug).lastReply;
  return r && typeof r === 'object' && !r.readAt ? 'unread' : null;
};

/**
 * Sends the conductor's text `b.text` to a lead chat of the project `b.project` (POST /api/lead/send, D8; plan 3f D2).
 * `b.lead` (optional, a slug of LEAD_SLUGS, else 400 `bad lead`) names the slot. With `b.fresh === true` it starts a
 * new session first, as New chat does: with no `b.lead` in the first free slot (no reservation, not closing, not
 * working, its last reply read), with `b.lead` in that slot only when it is free. With no `b.fresh` it sends into the
 * open session of `b.lead` (default `lead`), and refuses only a reserved or a working slot. The slot is reserved until
 * chatMessage() returns. Returns `{ code, body }` of the HTTP answer; a sent message answers `{ ok: true, lead }`.
 */
const leadSend = async (b) => {
  const lp = leadChatProj(String(b.project || ''));
  if (!lp) return { code: 400, body: { error: 'bad project' } };
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text || text.length > MESSAGE_MAX) return { code: 400, body: { error: 'bad text' } };
  if (b.lead != null && !LEAD_SLUGS.includes(b.lead)) return { code: 400, body: { error: 'bad lead' } };
  if (!ownsConductors()) return { code: 200, body: { ok: false, output: NOT_OWNER } };
  const fresh = b.fresh === true;
  const no = (output) => ({ code: 200, body: { ok: false, output } });
  const num = (s) => LEAD_SLUGS.indexOf(s) + 1;
  let slug = b.lead == null ? null : b.lead;
  if (fresh && !slug) {
    // --new with no slot: the first free slot; none free names each slot and why
    const why = LEAD_SLUGS.map((s) => [s, leadSlotWhy(lp, s)]);
    const free = why.find(([, w]) => !w);
    if (!free) return no('no free lead chat in ' + lp.project + ': ' + why.map(([s, w]) => s + ' '
      + (w === 'unread' ? 'has an unread reply (dash lead ' + lp.project + ' ' + num(s) + ')' : w)).join(', '));
    slug = free[0];
  } else {
    const named = slug != null;
    slug = slug || LEAD_SLUG;
    const key = lp.name + '/' + slug;
    if (leadSlotBusy.has(key)) return no(slug + ' of ' + lp.project + ' is starting: try again');
    if (leadWorking(chats.get(key)))
      return no(named ? slug + ' of ' + lp.project + ' is working. Wait for its lead-reply event.'
        : 'The lead chat of ' + lp.project + ' is working. Wait for its lead-reply event.');
    if (fresh) {
      // a new session in a named slot: the slot must be free too, so a reply that was not read is never overwritten
      const w = leadSlotWhy(lp, slug);
      if (w === 'unread') return no(slug + ' of ' + lp.project + ' has a reply you did not read: run dash lead ' + lp.project + ' ' + num(slug) + ' first');
      if (w) return no(slug + ' of ' + lp.project + ' is ' + w + ': try again');
    }
  }
  const key = lp.name + '/' + slug;
  // checked above and reserved here with no await in between: a second request sees the slot as starting
  leadSlotBusy.add(key);
  try {
    let ch = chats.get(key);
    if (fresh) {
      const r = chatRestart(lp, slug, false);
      if (!r.ok) return { code: 200, body: r };
      ch = null;
    }
    // the group's "Auto for lead chats" switch gives the mode Auto; else the mode that was picked last
    const mm = savedModeModel(ch, loadChat(lp, slug));
    const r = await chatMessage(lp, slug, { text, ...mm, ...(loadConductor(lp.group).leadAuto ? { mode: 'auto' } : {}) });
    return { code: 200, body: { ...r, lead: slug } };
  } finally { leadSlotBusy.delete(key); }
};

/**
 * Gives the answer of GET /api/lead for the project `name` and the lead chat slot `slug` (default `lead`):
 * `{ project, lead, live, busy, asks, lastReply }`, or null for a bad project. In the dashboard that owns the
 * conductors, it marks the returned reply as read (`readAt`, plan 3f D2): the load and the save have no await in
 * between, so a newer reply is never marked or overwritten. Another dashboard answers but marks nothing.
 */
const leadState = (name, slug = LEAD_SLUG) => {
  const lp = leadChatProj(name);
  if (!lp) return null;
  const ch = chats.get(lp.name + '/' + slug), a = loadChat(lp, slug);
  const r = a.lastReply && typeof a.lastReply === 'object' ? a.lastReply : null;
  if (r && !r.readAt && ownsConductors()) {
    try { saveChat(lp, slug, { ...a, lastReply: { ...r, readAt: new Date().toISOString() } }); }
    catch (e) { console.log('lead ' + lp.project + ' ' + slug + ': cannot mark the reply as read (' + redact(String(e.message || e)) + ')'); }
  }
  return { project: lp.project, lead: slug, live: !!ch, busy: !!(ch && ch.busy), asks: !!(ch && ch.waits.size > 0), lastReply: r };
};

/**
 * Writes or clears the conductor's one open owner message of `b.group` (POST /api/conductor/ask, D11). A macOS
 * notification goes out only when no message was open before. Returns `{ code, body }` of the HTTP answer.
 */
const conductorAsk = (b) => {
  const group = String(b.group || '').toLowerCase();
  const proj = groupChatProj(group);
  if (!proj) return { code: 400, body: { error: 'bad group' } };
  if (!ownsConductors()) return { code: 200, body: { ok: false, output: NOT_OWNER } };
  const f = askFile(group);
  if (b.clear === true) { CONDUCTOR_IO.remove(f); return { code: 200, body: { ok: true } }; }
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text || text.length > ASK_MAX) return { code: 400, body: { error: 'bad text' } };
  const open = !!loadJson(f, null);
  CONDUCTOR_IO.write(f, JSON.stringify({ at: new Date().toISOString(), text }) + '\n');
  let notified = false;
  if (!open && holdsLock() && !process.env.DASH_NO_NOTIFY) {
    try {
      // proj is the group's chat project: a group is never muted (as noteAsk() for a conductor's ask)
      notifyMac(proj, { title: group + ' · the conductor asks you', subtitle: text.split('\n')[0].slice(0, 80),
        message: 'Answer in the conductor chat.' }, '?checklist=' + encodeURIComponent(group));
      notified = true;
    } catch (e) { console.log('conductor ' + group + ': cannot notify (' + redact(String(e.message || e)) + ')'); }
  }
  return { code: 200, body: { ok: true, notified } };
};

/** Gives the folder of the go records of the project `proj` (D3). */
const goDir = (proj) => path.join(proj.stateDir, 'conductor-go');
/** Gives the go records of `proj`: slug → `{ at, blob, decisions }`. A bad file is skipped; no folder gives {}. */
const loadGo = (proj) => {
  const out = {};
  let names = [];
  try { names = readdirSync(goDir(proj)); } catch { return out; }
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    const slug = n.slice(0, -5);
    if (!safeName(slug)) continue;
    const r = loadJson(path.join(goDir(proj), n), null);
    if (r && typeof r === 'object' && typeof r.blob === 'string') out[slug] = r;
  }
  return out;
};
/** Saves the go record `rec` of the plan `slug` of `proj`: a temporary file of this process, then a rename (D3). */
const saveGo = (proj, slug, rec) => {
  const f = path.join(goDir(proj), slug + '.json'), tmp = f + '.tmp.' + process.pid;
  mkdirSync(goDir(proj), { recursive: true });
  writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n');
  renameSync(tmp, f);
};
/** Removes the go record of the plan `slug` of `proj`. */
const dropGo = (proj, slug) => CONDUCTOR_IO.remove(path.join(goDir(proj), slug + '.json'));
/** Gives the blob id of the file `rel` (relative to the repo root) on `origin/<base>` as the local ref knows it, or null. */
const goBlob = async (proj, rel) => {
  const r = await gitIn(proj.root, ['rev-parse', 'origin/' + pipelineBase(proj) + ':' + rel]);
  return r.ok && r.out ? r.out : null;
};
/** Gives the blob id of the local file `rel` (relative to the repo root), or null. */
const localBlob = async (proj, rel) => {
  const r = await gitIn(proj.root, ['hash-object', rel]);
  return r.ok && r.out ? r.out : null;
};
// The checklist reads the go list every 5 s per open tab. Its two git calls per go plan run again only when their
// inputs change (statMemo): the local blob when the plan file or the root .gitattributes changes, the origin blob when
// the loose ref or packed-refs of origin/<base> changes (each fetch, pull or push rewrites one). A repo with neither
// file (for example the reftable format) is not cached. The watcher's start and dash launch never use the cache.
const goMemo = statMemo({ stat: (f) => { try { return statSync(f); } catch { return null; } }, now: () => Date.now() });
/** The git common folder of each repo root, once found (null is not kept, so a later git init counts). */
const commonDirs = new Map();
const commonDirOf = (root) => {
  if (!commonDirs.has(root)) { const c = gitCommonDir(root); if (!c) return null; commonDirs.set(root, c); }
  return commonDirs.get(root);
};
/**
 * Tells if the plan file `file` of `proj` is still the content of the go record: local and origin/<base> have `blob`.
 * With `cached`, the git answers come from goMemo while their files did not change (the checklist only).
 */
const goSame = async (proj, file, blob, opts) => {
  if (!blob) return false;
  const { origin, local } = await goBlobs(proj, file, opts);
  return origin === blob && local === blob;
};
/**
 * Gives the blob ids `{ origin, local }` of the plan file `file` of `proj` on origin/<base> and in the checkout.
 * With `cached`, the git answers come from goMemo while their files did not change (the checklist only).
 */
const goBlobs = async (proj, file, { cached = false } = {}) => {
  const rel = path.relative(proj.root, file);
  if (!cached) {
    const [origin, local] = await Promise.all([goBlob(proj, rel), localBlob(proj, rel)]);
    return { origin, local };
  }
  const base = pipelineBase(proj), common = commonDirOf(proj.root);
  const refFiles = common ? [path.join(common, 'refs', 'remotes', 'origin', base), path.join(common, 'packed-refs')] : [];
  const [origin, local] = await Promise.all([
    goMemo('origin\0' + proj.root + '\0' + base + '\0' + rel, refFiles, () => goBlob(proj, rel)),
    goMemo('local\0' + proj.root + '\0' + rel, [file, path.join(proj.root, '.gitattributes')], () => localBlob(proj, rel)),
  ]);
  return { origin, local };
};
/**
 * Gives why the content check holds the go record `rec` of the plan file `file`, or null when local and origin/<base>
 * both have its blob. A record of a plan that was not on origin at the launch (`rec.push`), whose local file is still
 * the launched one, waits for the owner's push; any other difference is a change after the launch.
 */
const goContentHold = async (proj, file, rec, opts) => {
  const { origin, local } = await goBlobs(proj, file, opts);
  if (rec.blob && origin === rec.blob && local === rec.blob) return null;
  return rec.push && local === rec.blob ? 'waits for the push to origin/' + pipelineBase(proj) : 'changed after dash launch';
};
/**
 * Gives why the sprint rules of the conductor (D12) hold the plan text `text` of a project of `group`, or null when they
 * do not: a plan whose `Sprint:` line names a sprint that is not active (`the plan's sprint <name> is <why>`), or a plan
 * with no sprint while an active sprint with no errors and a deadline in the future says "everything else waits", unless
 * the plan of `project` works on a ticket of an active sprint (plansSprintTicket()).
 * `dash launch` refuses with it, and the watcher holds a go plan with it, so a sprint confirmed after the launch counts too.
 */
const sprintHold = (group, text, project) => {
  const sp = parseSprintLine(text);
  const sprintsNow = loadSprints(group);
  if (sp) {
    const s = sprintsNow.find((x) => x.name === sp);
    const why = !s ? 'missing' : s.sprint.status !== 'active' ? (s.sprint.status || 'missing a Status line')
      : s.sprint.errors.length ? 'active with errors' : null;
    return why ? "the plan's sprint " + sp + ' is ' + why : null;
  }
  const now = Date.now();
  const block = sprintsNow.filter((x) => x.sprint.status === 'active' && !x.sprint.errors.length
    && x.sprint.everythingElse === 'waits' && x.sprint.deadline > now)
    .sort((a, c) => a.sprint.priority - c.sprint.priority || (a.name < c.name ? -1 : 1))[0];
  // a plan for a ticket of an active sprint is sprint work, also with no Sprint line (sprintView() counts it too)
  if (block && sprintsNow.some((x) => x.sprint.status === 'active' && !x.sprint.errors.length
    && plansSprintTicket(x.sprint.tickets, parseTickets(text), project))) return null;
  return block ? 'sprint ' + block.name + ' is active and everything else waits: put the plan in a sprint, or start it by hand' : null;
};
/**
 * Gives the go records of `proj` that the watcher has not started, for the checklist: `{ project, slug, at,
 * decisions, held }`. `held` is null when the plan starts at the next check, else why it does not.
 */
const goList = async (proj) => {
  const recs = loadGo(proj), launched = loadWatch(proj).launched || {}, meta = loadMeta(proj), out = [];
  for (const [slug, r] of Object.entries(recs)) {
    const file = path.join(proj.plansDir, slug + '.md');
    if (launched[slug] || !existsSync(file)) continue;
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    const st = meta[slug]?.status;
    const held = st === 'parked' || st === 'proposed' ? st
      // the watcher starts no plan with a run report or a worktree (notNow, canAutoLaunch)
      : existsSync(path.join(proj.autoRunsDir, slug + '.md')) || existsSync(worktreeOf(proj, slug)) ? 'has a run or a worktree'
      : parseWaitsFor(text) ? 'has Waits for lines'
        : ownerQuestions(text).length ? 'has questions for the owner'
          : sprintHold(proj.group, text, proj.name) || (await goContentHold(proj, file, r, { cached: true }));
    out.push({ project: proj.name, slug, at: r.at || null, decisions: Array.isArray(r.decisions) ? r.decisions.map(String) : [], held });
  }
  return out;
};

/** Tells if the plan `slug` of `proj` has a validation round log (`<slug>-validation-round-<n>.md` in `validDir`). */
const hasRoundLog = (proj, slug) => {
  let logs = [];
  try { logs = readdirSync(proj.validDir); } catch {}
  return logs.some((n) => n.startsWith(slug + '-validation-round-') && /^\d+\.md$/.test(n.slice(slug.length + '-validation-round-'.length)));
};

/**
 * Pushes the one plan `slug` of `proj` for dash launch, as dash push does (conductorPush). Gives `{ ok: true }` when
 * origin has the plan after it, else `{ ok: false, output }` with the refusal (an error of a 4xx answer, or the
 * `output` of a refused push).
 */
const pushPlan = async (proj, slug) => {
  const r = await conductorPush({ project: proj.name, slugs: [slug] });
  if (r.code !== 200) return { ok: false, output: r.body.error };
  return r.body.ok ? { ok: true } : { ok: false, output: r.body.output };
};

/**
 * Writes a go record for the plan `b.slug` of the project `b.project` (POST /api/conductor/launch, D1–D5): the
 * watcher starts the plan at its next check, with all its guards. Refuses with the 400/404/409 answers of D2.
 * Returns `{ code, body }` of the HTTP answer; on success the body has the plan's decisions taken for the owner.
 */
const conductorLaunch = async (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const slug = String(b.slug || '');
  const file = path.join(proj.plansDir, slug + '.md');
  if (!safeName(slug) || !existsSync(file)) return no(404, 'plan not found');
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return no(404, 'plan not found'); }
  if (parseWaitsFor(text)) return no(409, 'the plan waits for its Waits for lines: the watcher starts it when they are met');
  if (ownerQuestions(text).length) return no(409, 'the plan has questions for the owner');
  const sprintWhy = sprintHold(proj.group, text, proj.name);
  if (sprintWhy) return no(409, sprintWhy);
  const st = loadMeta(proj)[slug]?.status;
  if (st === 'parked' || st === 'proposed') return no(409, 'the plan is ' + st);
  const launched = loadWatch(proj).launched || {};
  if (launched[slug]) return no(409, 'the watcher started this plan before (' + (launched[slug].state || 'unknown') + '): start it again by hand in the dashboard');
  if (existsSync(path.join(proj.autoRunsDir, slug + '.md')) || existsSync(worktreeOf(proj, slug))) return no(409, 'the plan has a run already');
  // a jump plan that the server wrote, unchanged, needs no validation log (plan 3e D6)
  if (!hasRoundLog(proj, slug) && !jumpPlanTrusted(proj, slug, text)) return no(409, 'validate the plan first');
  const base = pipelineBase(proj);
  await gitIn(proj.root, ['fetch', '-q', 'origin', base]);   // best effort: a failed fetch keeps the last known origin
  const rel = path.relative(proj.root, file);
  const local = await localBlob(proj, rel);
  if (!local) return no(404, 'plan not found');
  let pushWhy = null;
  if ((await goBlob(proj, rel)) !== local) {
    // the plan is not on origin or differs from it: push it, as dash push does
    const p = await pushPlan(proj, slug);
    if (!p.ok) pushWhy = p.output;
  }
  // a plan that is still not on origin waits for the owner's push: the watcher fetches origin and starts it then
  const waitsPush = (await goBlob(proj, rel)) !== local;
  const decisions = ownerDecisions(text);
  // the go files that the watcher will ignore: their plan started or is gone
  for (const s of Object.keys(loadGo(proj)))
    if (s !== slug && (launched[s] || !existsSync(path.join(proj.plansDir, s + '.md')))) dropGo(proj, s);
  saveGo(proj, slug, { at: new Date().toISOString(), blob: local, decisions, ...(waitsPush ? { push: true } : {}) });
  return { code: 200, body: { ok: true, queued: true, slug, decisions,
    ...(waitsPush ? { waitsForPush: true, why: pushWhy || 'origin/' + base + ' does not have the local plan' } : {}) } };
};

// ---------- dash push: the conductor pushes validated plan files (plan 3e: .plans/20261203-205827-conductor-go.md, D4–D8) ----------

/** Gives the plan names (file names with no `.md`) of the folder `dir`; a missing folder gives []. */
const planNamesIn = (dir) => { try { return readdirSync(dir).filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3)); } catch { return []; } };
/**
 * Gives the files of the plan `slug` of `proj` that dash push commits, relative to the root (D5): the plan file, and
 * each file in `validDir` whose name starts with `<slug>-`. A file of a longer plan name (`<slug>-<more>-…`, a plan in
 * `plansDir` or `doneDir`) belongs to that plan, and a file that git ignores (the `-pre-round-<n>.md` snapshots) is left out.
 */
const planPushFiles = async (proj, slug) => {
  const longer = [...new Set([...planNamesIn(proj.plansDir), ...planNamesIn(proj.doneDir)])].filter((o) => o !== slug && o.startsWith(slug + '-'));
  let names = [];
  try { names = readdirSync(proj.validDir).sort(); } catch {}
  const out = [path.relative(proj.root, path.join(proj.plansDir, slug + '.md'))];
  for (const n of names) {
    if (!n.startsWith(slug + '-') || longer.some((o) => n.startsWith(o + '-'))) continue;
    const full = path.join(proj.validDir, n);
    try { if (!statSync(full).isFile()) continue; } catch { continue; }
    const rel = path.relative(proj.root, full);
    // exit 0: git ignores the file
    if ((await gitIn(proj.root, ['check-ignore', '-q', '--', rel])).ok) continue;
    out.push(rel);
  }
  return out;
};

/**
 * The git work of each main checkout (D8): root → `{ push, pulls }`. A push holds the root alone; pulls of the same
 * root can run together. Each check and change runs with no `await` between them; an entry with no push and 0 pulls
 * is deleted.
 */
const rootGitBusy = new Map();
const busyOf = (root) => rootGitBusy.get(root) || { push: false, pulls: 0 };
const busySet = (root, v) => { if (!v.push && !v.pulls) rootGitBusy.delete(root); else rootGitBusy.set(root, v); };

/** Gives the fixed cause of a failed `git push` from its stderr `err` (D7); git's own text never goes further. */
const pushCause = (err, base) => /\[remote rejected\]|pre-receive hook declined/.test(err) ? 'the remote refused it'
  : /non-fast-forward|fetch first/.test(err) ? 'origin/' + base + ' moved'
    : /Authentication failed|Permission denied/.test(err) ? 'authentication failed'
      : /Could not resolve host|unable to access/.test(err) ? 'no connection' : 'git push failed';

/**
 * Commits the plan files of `b.slugs` of the project `b.project` in its main checkout and pushes the commit to
 * origin/<base> (POST /api/conductor/push, D4–D8). The commit holds only the files of planPushFiles(), is made on top
 * of a verified origin/<base>, and is checked before the push (its parent, its paths and the content of each file).
 * A plan whose files are all on origin/<base> already is skipped. Refuses with the 400/404/409 answers of D4, and
 * answers `{ ok: false, output }` for a busy root, a refused commit and a failed push (a failed push keeps the local
 * commit). No git or hook output goes into an answer or the server log. Returns `{ code, body }` of the HTTP answer;
 * on success the body is `{ ok: true, commit, pushed, skipped, files, base }`.
 */
const conductorPush = async (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const refuse = (output) => ({ code: 200, body: { ok: false, output } });
  if (!ownsConductors()) return refuse(NOT_OWNER);
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const raw = b.slugs;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 10
    || !raw.every((s) => typeof s === 'string' && safeName(s) && !s.startsWith('.'))) return no(400, 'bad slugs');
  const slugs = [...new Set(raw)];
  const base = pipelineBase(proj);
  if (path.resolve(proj.plansDir) !== path.join(proj.root, '.plans'))
    return no(409, 'A plan must go into ' + tilde(path.join(proj.root, '.plans')) + '/: the launcher reads only that folder on origin/' + base + '.');
  const root = proj.root;
  // the lock (D8): checked and taken with no await between
  const held = busyOf(root);
  if (held.push) return refuse('a push of ' + proj.name + ' is running: try again');
  if (held.pulls > 0) return refuse('a pull runs in ' + proj.name + ': try again');
  busySet(root, { ...held, push: true });
  const log = (step, cause) => console.log('conductor push ' + proj.name + ': ' + step + ' failed (' + cause + ')');
  try {
    const br = await gitIn(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
    if (!br.ok || br.out !== base) return no(409, tilde(root) + ' is on ' + (br.ok ? br.out : 'no branch') + ', not ' + base + ': push the plans by hand');
    // an explicit refspec: the fetch must update origin/<base>, else a stale ref lets a commit through that cannot be pushed
    const fetchRef = ['fetch', '-q', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base];
    if (!(await gitIn(root, fetchRef)).ok) { log('fetch', 'git fetch failed'); return no(409, 'cannot fetch origin/' + base + ': push the plans by hand'); }
    const originRef = 'refs/remotes/origin/' + base;
    const [head, origin] = await Promise.all([gitIn(root, ['rev-parse', 'HEAD']), gitIn(root, ['rev-parse', originRef])]);
    if (head.ok && origin.ok && head.out !== origin.out && (await gitIn(root, ['merge-base', '--is-ancestor', 'HEAD', originRef])).ok) {
      // local <base> is behind: move it to the fetched ref by name, never to the branch's configured upstream
      if (!(await gitIn(root, ['merge', '--ff-only', '-q', originRef])).ok) {
        log('merge', 'git merge --ff-only failed');
        return no(409, 'cannot fast-forward local ' + base + ' to origin/' + base + ': push the plans by hand');
      }
    }
    const [head2, origin2] = await Promise.all([gitIn(root, ['rev-parse', 'HEAD']), gitIn(root, ['rev-parse', originRef])]);
    if (!head2.ok || !origin2.ok || head2.out !== origin2.out) return no(409, 'local ' + base + ' differs from origin/' + base + ': push the plans by hand');
    const verified = head2.out;
    // the plan guards read the stored content (D5): hash-object -w stores each file as git commits it
    const plans = [], ids = new Map();
    for (const slug of slugs) {
      const file = path.join(proj.plansDir, slug + '.md');
      if (!existsSync(file)) return no(404, 'plan not found: ' + slug);
      const files = await planPushFiles(proj, slug);
      for (const rel of files) {
        if (ids.has(rel)) continue;
        const h = await gitIn(root, ['hash-object', '-w', '--', rel]);
        if (!h.ok || !h.out) return no(404, 'plan not found: ' + slug);
        ids.set(rel, h.out);
      }
      const t = await gitRaw(root, ['cat-file', 'blob', ids.get(files[0])]);
      if (!t.ok) return no(404, 'plan not found: ' + slug);
      if (ownerQuestions(t.out).length) return no(409, 'the plan has questions for the owner: ' + slug);
      if (!hasRoundLog(proj, slug) && !jumpPlanTrusted(proj, slug, t.out)) return no(409, 'validate the plan first: ' + slug);
      plans.push({ slug, files });
    }
    // each file once: a file of two named plans goes with the first
    const seen = new Set(), pushed = [], skipped = [], paths = [];
    for (const p of plans) {
      const own = p.files.filter((f) => !seen.has(f));
      own.forEach((f) => seen.add(f));
      const same = !own.length || ((await gitIn(root, ['diff', '--quiet', originRef, '--', ...own])).ok
        && (await gitIn(root, ['ls-files', '--others', '--exclude-standard', '--', ...own])).out === '');
      if (same) { skipped.push(p.slug); continue; }
      pushed.push(p.slug);
      paths.push(...own);
    }
    if (!pushed.length) return { code: 200, body: { ok: true, commit: null, pushed, skipped, files: 0, base } };
    const staged = await gitIn(root, ['diff', '--cached', '--name-only', '--', ...paths]);
    if (!staged.ok) { log('add', 'git diff --cached failed'); return refuse('not committed: a git hook or the index refused the commit. The dashboard log has the details.'); }
    if (staged.out) return no(409, staged.out.split('\n')[0] + ' is staged by hand: push the plans by hand');
    const msg = pushed.length === 1 ? ['-m', 'docs(plans): add ' + pushed[0] + ' plan'] : ['-m', 'docs(plans): add ' + pushed.length + ' plans', '-m', pushed.join('\n')];
    const add = await gitIn(root, ['add', '--', ...paths]);
    const commit = add.ok ? await gitIn(root, ['commit', '--only', ...msg, '--', ...paths]) : null;
    if (!add.ok || !commit.ok) {
      log(add.ok ? 'commit' : 'add', add.ok ? 'git commit failed' : 'git add failed');
      // the index goes back as it was: these paths were not staged before (the staged check), the work tree stays
      await gitIn(root, ['reset', '-q', '--', ...paths]);
      return refuse('not committed: a git hook or the index refused the commit. The dashboard log has the details.');
    }
    const sha = (await gitIn(root, ['rev-parse', 'HEAD'])).out;
    const parent = await gitIn(root, ['rev-parse', 'HEAD^']);
    const names = await gitIn(root, ['diff', '--name-only', verified, 'HEAD']);
    const list = names.ok && names.out ? names.out.split('\n') : [];
    if (!parent.ok || parent.out !== verified || !names.ok || list.some((f) => !paths.includes(f))) {
      log('commit', 'the commit holds other files');
      return refuse('the commit ' + sha + ' holds other files: not pushed');
    }
    for (const rel of paths) {
      const r = await gitIn(root, ['rev-parse', 'HEAD:' + rel]);
      if (!r.ok || r.out !== ids.get(rel)) {
        log('commit', 'a file changed during the push');
        return refuse('a file changed during the push: not pushed. The commit ' + sha + ' stays on local ' + base + '.');
      }
    }
    const push = await gitIn(root, ['push', 'origin', sha + ':refs/heads/' + base]);
    if (!push.ok) {
      // the push can have gone through (for example a lost answer): fetch again and compare
      const again = (await gitIn(root, fetchRef)).ok ? await gitIn(root, ['rev-parse', originRef]) : null;
      if (!again || !again.ok || again.out !== sha) {
        const cause = pushCause(push.err, base);
        log('push', cause);
        return refuse('not pushed: ' + cause + '. The commit ' + sha + ' stays on local ' + base + '. The dashboard log has the details.');
      }
    }
    return { code: 200, body: { ok: true, commit: sha, pushed, skipped, files: list.length, base } };
  } finally {
    const now = busyOf(root);
    busySet(root, { ...now, push: false });
  }
};

/** The plans (`<project>/<slug>`) whose /merge-parent request runs now (plan 3e D18). */
const mergeParentBusy = new Set();
/**
 * Sends `/merge-parent <base>` to the chat of the plan `b.slug` of the project `b.project` (POST
 * /api/conductor/merge-parent, plan 3e D18), as the /merge-parent button of the chat does. `<base>` is the base of
 * the plan's open PR. Refuses a dashboard that does not own the conductors, a plan with no open PR by a fresh good
 * read, no worktree, and a plan whose chat or run works. Returns `{ code, body }`; on success `{ ok: true, base }`.
 */
const conductorMergeParent = async (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const busy = { code: 200, body: { ok: false, output: 'the plan\'s chat or run is working: try again later' } };
  if (!ownsConductors()) return { code: 200, body: { ok: false, output: NOT_OWNER } };
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const slug = String(b.slug || '');
  if (!safeName(slug) || slug.startsWith('.') || !existsSync(path.join(proj.plansDir, slug + '.md'))) return no(404, 'plan not found');
  await refreshPrList(proj);
  if (!prOpenNow(proj, slug)) return no(409, 'the plan has no open PR, or the PR list cannot be read now');
  // the PR's own base, as the /merge-parent button sends it (page/app.js: '/merge-parent ' + d.baseRefName)
  const base = prLists[proj.root].byBranch['auto/' + slug].base;
  if (!existsSync(worktreeOf(proj, slug))) return no(409, 'the plan has no worktree: run /merge-parent by hand');
  const key = proj.name + '/' + slug;
  // the reservation: checked and added with no await between
  if (mergeParentBusy.has(key)) return busy;
  mergeParentBusy.add(key);
  try {
    const working = (c) => !!(c && (c.busy || c.waits.size || c.bg.size));
    if (working(chats.get(key))) return busy;
    // chatMessage() checks a live run only when no chat is open
    if (await pipelineLive(proj, slug)) return busy;
    // the chat can have started a turn during that await
    const now = chats.get(key);
    if (working(now)) return busy;
    const r = await chatMessage(proj, slug, { text: '/merge-parent ' + base, ...savedModeModel(now, loadChat(proj, slug)) });
    return { code: 200, body: r.ok ? { ok: true, base } : r };
  } finally { mergeParentBusy.delete(key); }
};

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
    assistantItems(t, j, t.cwd);
    if (j.parent_tool_use_id) t.items.slice(n).forEach((it, k) => {
      t.items[n + k] = it.k === 'agent' ? { k: 'note', text: 'Subagent message', body: clip(it.text, 6000), sub: true, at: it.at } : Object.assign(it, { sub: true });
    });
  } else if (j.type === 'user') {
    const c = j.message?.content;
    if (j.parent_tool_use_id) userItems(t, { message: { content: Array.isArray(c) ? c.filter((b) => b.type === 'tool_result') : [] }, timestamp: j.timestamp }, t.cwd);
    else userItems(t, { ...j, isMeta: j.isMeta || j.isSynthetic }, t.cwd);
  } else if (j.type === 'result') {
    t.items.push({ k: 'note', text: '🏁 ' + (j.subtype || 'done'), body: j.result ? clip(j.result, 4000) : '', err: !!j.is_error });
  }
};
const logHistory = (proj, slug, q) => {
  const file = path.join(proj.hasPipeline ? proj.autoRunsDir : proj.logsDir, slug + '.log');
  const t = readTranscript(file, null, logLine);
  const all = [...t.items];
  // plain output without its line end yet (a launcher's last words) still shows
  if (t.rest?.trim() && !t.rest.startsWith('{')) {
    const last = all.at(-1);
    if (last?.k === 'raw') all[all.length - 1] = { ...last, text: last.text + '\n' + t.rest };
    else all.push({ k: 'raw', text: t.rest });
  }
  return itemsPage(all, q);
};

// ---------- Shipyard: the boot id, the source hash and Build and install ----------

// the boot id of this server start: the page carries it (PAGE_BOOT), and Shipyard reloads the page when it differs
const BOOT = process.pid + '-' + Date.now();
// the events this server rings on the Mac, so the page skips its own notification of them (serverRings in app.js)
const RINGS = (() => {
  const asks = canNotify();
  return { asks, runs: asks && WATCH_MS > 0 };
})();
// the files of the one Shipyard build: its start, its output, its exit code and its lock (the build's shell holds it)
const APP_BUILD = {
  json: path.join(CENTRAL, 'app-build.json'),
  log: path.join(CENTRAL, 'app-build.log'),
  exit: path.join(CENTRAL, 'app-build.exit'),
  lock: path.join(CENTRAL, 'app-build.lock'),
};
// the name the build's shell has in ps (argv0), so a reused PID is not taken for a build
const APP_BUILD_NAME = 'app-build';
const APP_BUILD_EMPTY_MS = 60000;

/**
 * Reads the build lock. Gives { exists, live, pid, text, mtimeMs }. The lock is not live when its PID is gone,
 * when ps names another program for that PID (a reused PID), or when it is empty and older than 60 s (the shell
 * never started). A ps call that fails says nothing: the lock stays live.
 */
const appBuildLock = () => {
  let text, mtimeMs;
  try { text = readFileSync(APP_BUILD.lock, 'utf8').trim(); mtimeMs = statSync(APP_BUILD.lock).mtimeMs; }
  catch { return { exists: false, live: false, pid: null, text: null, mtimeMs: null }; }
  const pid = /^\d+$/.test(text) ? Number(text) : null;
  let live;
  if (!pid) live = Date.now() - mtimeMs <= APP_BUILD_EMPTY_MS;
  else if (pidGone(pid)) live = false;
  else {
    const cmd = psCommand(pid);
    live = cmd == null || cmd.startsWith(APP_BUILD_NAME);
  }
  return { exists: true, live, pid, text, mtimeMs };
};

// the end of the build log that GET /api/app reads: enough for the 4000 characters it gives, also after redact()
const APP_BUILD_LOG_TAIL = 64 * 1024;
/** Gives the last 64 KB of the build log as text (the whole log when it is smaller), or '' when it cannot be read. */
const appBuildLogTail = () => {
  let fd = null;
  try {
    fd = openSync(APP_BUILD.log, 'r');
    const size = fstatSync(fd).size, len = Math.min(size, APP_BUILD_LOG_TAIL);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    const text = buf.toString('utf8');
    // a cut log starts in the middle of a line: drop that part line
    return len < size ? text.slice(text.indexOf('\n') + 1) : text;
  } catch { return ''; } finally { if (fd != null) try { closeSync(fd); } catch {} }
};

/**
 * Gives the state of the last Shipyard build: null with no app-build.json and no lock; else { state, startedAt,
 * endedAt, hash, output }. `state` is running while a live lock exists, else done (exit code 0) or failed (another
 * code, or no exit file: "The build stopped."). `output` is the log, redact() on each line, its last 4000 characters.
 */
const appBuildInfo = () => {
  const lock = appBuildLock();
  let j = null;
  try { j = JSON.parse(readFileSync(APP_BUILD.json, 'utf8')); } catch {}
  if (!j || typeof j !== 'object') j = null;
  if (!j && !lock.exists) return null;
  let output = appBuildLogTail().split('\n').map((l) => redact(l)).join('\n').slice(-4000);
  let state, endedAt = null;
  if (lock.live) state = 'running';
  else {
    let code = null;
    try {
      const raw = readFileSync(APP_BUILD.exit, 'utf8').trim();
      code = raw === '' ? null : Number(raw);
      endedAt = new Date(statSync(APP_BUILD.exit).mtimeMs).toISOString();
    } catch {}
    if (code === 0) state = 'done';
    else {
      state = 'failed';
      if (code == null) output = (output ? output.replace(/\n?$/, '\n') : '') + 'The build stopped.';
    }
  }
  return { state, startedAt: j && typeof j.startedAt === 'string' ? j.startedAt : null, endedAt,
    hash: j && typeof j.hash === 'string' ? j.hash : null, output };
};

/** Gives what Shipyard reads at GET /api/app: the boot id, the hash of the shell source on disk, and the last build. */
const appState = () => ({ boot: BOOT, shellHash: shellHash(path.join(DASH_REPO, 'apps', 'plans-mac')), build: appBuildInfo() });

/**
 * Moves a build lock that appBuildLock() judged stale (`old`: its text and mtime) away, as takeLock() does: only one
 * server can rename it; when the moved file is not the one judged stale (another server put a new lock in place in
 * between), it goes back. Gives true when the stale lock is gone, false when the caller must refuse ("busy").
 */
const moveStaleBuildLock = (old) => {
  const moved = APP_BUILD.lock + '.stale.' + process.pid;
  // the others get ENOENT and stop
  try { renameSync(APP_BUILD.lock, moved); } catch { return false; }
  let text = null, mtimeMs = null;
  try { text = readFileSync(moved, 'utf8').trim(); mtimeMs = statSync(moved).mtimeMs; } catch {}
  if (text !== old.text || mtimeMs !== old.mtimeMs) {
    // a new lock: put it back (linkSync fails when an even newer lock is there; the moved copy goes then)
    try { linkSync(moved, APP_BUILD.lock); } catch {}
    try { unlinkSync(moved); } catch {}
    return false;
  }
  try { unlinkSync(moved); } catch {}
  return true;
};

/**
 * Starts one Shipyard build (`npm run build-app`, or the DASH_BUILD_APP program) detached, as a generic launcher
 * run starts. The lock app-build.lock is taken with an exclusive create first; the build's shell writes its PID
 * into it, and its EXIT trap writes the exit code and removes the lock, so the build holds the lock, also across
 * a server restart. A stale lock is moved away as takeLock() does. Gives { ok: true } or { ok: false, output }.
 * The server never stops the build.
 */
const appBuildStart = () => {
  if (process.platform !== 'darwin' && !process.env.DASH_BUILD_APP) return { ok: false, output: 'Shipyard builds only on macOS.' };
  const busy = { ok: false, output: 'A build is already running.' };
  mkdirSync(CENTRAL, { recursive: true });
  const old = appBuildLock();
  if (old.exists && old.live) return busy;
  if (old.exists && !moveStaleBuildLock(old)) return busy;
  try { closeSync(openSync(APP_BUILD.lock, 'wx')); }
  catch (e) { return e.code === 'EEXIST' ? busy : { ok: false, output: 'The build could not start: ' + e.message }; }
  const dropLock = () => { try { unlinkSync(APP_BUILD.lock); } catch {} };
  let fd = null;
  try {
    try { unlinkSync(APP_BUILD.exit); } catch {}
    writeFileSync(APP_BUILD.json, JSON.stringify({ startedAt: new Date().toISOString(), hash: shellHash(path.join(DASH_REPO, 'apps', 'plans-mac')) }));
    fd = openSync(APP_BUILD.log, 'w');
    const cmd = process.env.DASH_BUILD_APP ? [process.env.DASH_BUILD_APP] : [process.execPath, path.join(DASH_REPO, 'apps', 'plans-mac', 'build.mjs')];
    // the values go as "$@", never into the script text; the shell's own PID is the lock's text
    const script = 'printf %s "$$" > "$DASH_BUILD_LOCK"\ntrap \'printf %s $? > "$DASH_EXIT_FILE"; rm -f "$DASH_BUILD_LOCK"\' EXIT\n"$@"';
    const child = spawn('bash', ['-lc', script, APP_BUILD_NAME, ...cmd], {
      env: { ...ENV, DASH_EXIT_FILE: APP_BUILD.exit, DASH_BUILD_LOCK: APP_BUILD.lock }, argv0: APP_BUILD_NAME,
      cwd: DASH_REPO, detached: true, stdio: ['ignore', fd, fd],
    });
    child.on('error', (e) => { console.error('Shipyard build: ' + e.message); dropLock(); });
    if (!child.pid) { dropLock(); return { ok: false, output: 'The build could not start.' }; }
    child.unref();
  } catch (e) {
    dropLock();
    return { ok: false, output: 'The build could not start: ' + e.message };
  } finally {
    // the child holds its own copy; a spawn that throws must not leak it
    if (fd != null) try { closeSync(fd); } catch {}
  }
  return { ok: true };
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
 * Gives the handler of a POST chat path. A conductor chat (`group`) or a lead chat (`lead`, chatKind()) runs only in the
 * dashboard that owns the conductors (D7, D14): a bad chat answers 400, another dashboard answers `{ ok: false }`. A plan
 * chat needs a project and a plan slug, as planPost(). Then it answers 200 with `await fn(proj, slug, b)`.
 */
const chatPost = (fn) => async (c) => {
  const k = chatKind(c.b);
  if (k) {
    if (k.bad) return json(c.res, 400, { error: 'bad request' });
    if (!ownsConductors()) return json(c.res, 200, { ok: false, output: NOT_OWNER });
    // the delivery fields are never read from a body: chatMessage gets three arguments here
    return json(c.res, 200, await fn(k.proj, k.slug, c.b));
  }
  if (!c.proj || !safeName(c.b.slug)) return json(c.res, 400, { error: 'bad request' });
  return json(c.res, 200, await fn(c.proj, c.b.slug, c.b));
};

/**
 * Gives the handler of a GET chat path. A conductor chat: `group` and the slug `conductor`; a lead chat: `lead` and the
 * slug `lead`; else a plan chat of `project`. It answers 400 `bad request` for a bad chat, a missing project or a bad
 * slug, else it gives the result of `fn(c, proj)`.
 */
const chatGet = (fn) => async (c) => {
  const { res, url, slug, getProj } = c;
  const k = chatKind({ group: url.searchParams.get('group'), lead: url.searchParams.get('lead'), slug });
  if (k && k.bad) return json(res, 400, { error: 'bad request' });
  const proj = k ? k.proj : getProj();
  if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
  return fn(c, proj);
};

// ---------- page ----------

// The browser page lives in page/: page.html is the shell, and app.css is inlined into it at startup. app.js (the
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
  '<!--@CSS-->', uiFile('app.css')),
  '{{QA_PORT}}', String(QA_PORT)),
  '{{ICON}}', ICON_URI);
const APP_JS = fill(fill(fill(fill(uiFile('app.js'),
  '/*@CHAT_MODES*/[]', JSON.stringify(CHAT_MODES)),
  "/*@BOOT*/''", JSON.stringify(BOOT)),
  '/*@RINGS*/{}', JSON.stringify(RINGS)),
  // the slug of lead chat slot 1 (conductor.mjs LEAD_SLUG): the page opens it for a button with no data-slot
  "/*@LEAD_SLUG*/'lead'", JSON.stringify(LEAD_SLUG));
// the section modules of page/js/ by file name; only plain names, so a path never reaches outside the folder
const PAGE_MODULES = new Map(readdirSync(path.join(UI_DIR, 'js')).filter((f) => /^[a-z0-9-]+\.js$/.test(f)).sort()
  .map((f) => [f, uiFile(path.join('js', f))]));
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
  { method: '*', path: '/', handler: pageRoute },
  { method: '*', path: '/insights', handler: pageRoute },
  { method: '*', path: '/dashboard', handler: pageRoute },
  { method: 'GET', path: '/app.js', handler: ({ res }) => sendJs(res, APP_JS) },
  ...[...PAGE_MODULES].map(([f, src]) => ({ method: 'GET', path: '/js/' + f, handler: ({ res }) => sendJs(res, src) })),
  { method: 'GET', path: '/api/scout', handler: async ({ res }) => json(res, 200, scoutStatus()) },
  { method: 'GET', path: '/api/fleet', handler: async ({ res }) => json(res, 200, fleetView()) },
  { method: '*', path: '/api/usage', handler: async ({ res }) => { await usageClaudeRefresh(); return json(res, 200, usageState()); } },
  { method: 'GET', path: '/api/app', handler: async ({ res }) => json(res, 200, appState()) },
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
  { method: '*', path: '/api/lanes', handler: async ({ res, getProj }) => {
    const proj = getProj();
    if (!proj || !proj.hasLanes) return json(res, 400, { error: 'no lane analyzer for this project' });
    const r = await runLanes(proj);
    // a checker can print valid JSON that is not an object (null, a number)
    if (!r || typeof r !== 'object' || Array.isArray(r)) return json(res, 500, { error: 'analyzer returned invalid JSON' });
    return json(res, r.error ? 500 : 200, r);
  } },
  // one batch across every project; refused until each project has its own lane checker
  { method: '*', path: '/api/lanes-all', handler: async ({ res }) => {
    const all = allProjects(), missing = all.filter((p) => !p.hasLanes);
    if (missing.length)
      return json(res, 409, {
        error: missing.length + ' of ' + all.length + ' projects have no lane checker',
        missing: missing.map((p) => ({ name: p.name, root: tilde(p.root) })),
        prompt: lanesFixPrompt(missing, all.find((p) => p.hasLanes)),
      });
    const runs = await Promise.all(all.map(runLanes));
    return json(res, 200, { projects: all.map((p, i) => ({ name: p.name, ...runs[i] })) });
  } },
  // the launch queue: its cap, the gate now, and the plans in line (docs/plans-dashboard.md, "Launch queue")
  { method: 'GET', path: '/api/launch-gate', handler: async ({ res }) => {
    try {
      const on = queueOn();
      let gate = null;
      if (on) {
        const g = await gateNow(allProjects());
        gate = { open: g.open, reason: g.reason, running: g.running, load: g.load, cores: g.cores, memFree: g.memFree };
      }
      const items = readQueue().map(({ project, slug, mode, at }) => ({ project, slug, mode, at }));
      return json(res, 200, { on, maxRuns: loadGate(), minFreePct: MIN_FREE_PCT, gapMs: GAP_MS, gate, items });
    } catch (e) {
      console.log('launch queue: ' + redact(e.message || e));
      return json(res, 500, { error: 'launch queue error' });
    }
  } },
  { method: 'GET', path: '/api/registry', handler: async ({ res }) =>
    json(res, 200, loadRegistry().map((e) => ({
      ...e, _hasPipeline: resolveProject(e).hasPipeline,
    }))) },
  { method: '*', path: '/api/onboarding', handler: async ({ res }) =>
    json(res, 200, {
      system: await systemCheck(),
      dashRepo: tilde(DASH_REPO),
      registryFile: tilde(REG_FILE),
      projects: loadRegistry().map((e) => ({
        ...projectHealth(expand(e.root), e), name: e.name, client: e.client || 'Default',
      })),
    }) },
  { method: '*', path: '/api/scan', handler: async ({ res, url }) => {
    const dir = (url.searchParams.get('dir') || '').trim();
    if (dir && !existsSync(expand(dir))) return json(res, 400, { error: 'Folder not found: ' + dir });
    return json(res, 200, scanProjects(dir ? [path.resolve(expand(dir))] : defaultScanRoots()));
  } },
  { method: '*', path: '/api/discover', handler: async ({ res, getProj }) => {
    const proj = getProj();
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, discover(proj));
  } },
  { method: '*', path: '/api/plan', handler: async ({ res, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    const f = path.join(proj.plansDir, slug + '.md');
    const fd = path.join(proj.doneDir, slug + '.md');
    return text(res, existsSync(f) ? readFileSync(f, 'utf8')
      : existsSync(fd) ? readFileSync(fd, 'utf8') : '(plan not found)');
  } },
  { method: '*', path: '/api/log', handler: async ({ res, url, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    return json(res, 200, logHistory(proj, slug,
      Object.fromEntries(['from', 'before', 'limit'].map((k) => [k, url.searchParams.get(k)]))));
  } },
  { method: '*', path: '/api/report', handler: async ({ res, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    const f = path.join(proj.autoRunsDir, slug + '.md');
    return text(res, existsSync(f) ? readFileSync(f, 'utf8') : '(no report yet)');
  } },
  // the watcher's events of one project, or of one group (`group`: the sprint events), oldest first: the last `limit` (default 200, max 1000)
  { method: '*', path: '/api/events', handler: async ({ res, url, getProj }) => {
    const group = url.searchParams.get('group');
    if (group != null && url.searchParams.get('project') != null) return json(res, 400, { error: 'bad request' });
    const proj = group != null ? groupChatProj(String(group).toLowerCase()) : getProj();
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
  // the group ledger and the computed chain of one group (docs/plans-dashboard.md, "Groups and the checklist")
  { method: 'GET', path: '/api/ledger', handler: async ({ res, url }) => {
    // group names are stored in lower case: Acme-Product and acme-product are the same group
    const r = await ledgerState((url.searchParams.get('group') || '').toLowerCase());
    return !r ? json(res, 400, { error: 'bad group' })
      : r.failed ? json(res, 500, { error: 'Cannot build the state. See server.log.' })
      : json(res, 200, r);
  } },
  // one sprint with its text and its view (dash sprint)
  { method: 'GET', path: '/api/sprint', handler: async ({ res, url }) => {
    const group = (url.searchParams.get('group') || '').toLowerCase(), name = url.searchParams.get('name') || '';
    if (!groupChatProj(group)) return json(res, 400, { error: 'bad group' });
    if (!safeSprintName(name)) return json(res, 400, { error: 'bad name' });
    let st;
    try { st = await groupState(group); } catch { return json(res, 500, { error: 'Cannot build the state. See server.log.' }); }
    const s = sprintsState(group, st, { all: true }).find((x) => x.name === name && x.status !== 'missing');
    if (!s) return json(res, 404, { error: 'sprint not found' });
    // a file over SPRINT_MAX gives no text, as loadSprints() reads none of it
    const size = CONDUCTOR_IO.stat(sprintFile(group, name))?.size ?? 0;
    return json(res, 200, { name, path: s.path, text: size > SPRINT_MAX ? '' : CONDUCTOR_IO.read(sprintFile(group, name)), sprint: s });
  } },
  // the columns of the group's GitHub Projects board, or the open tickets of one column (dash board, plan 3c-2)
  { method: 'GET', path: '/api/board', handler: async ({ res, url }) => {
    // readBoard() checks the column as sent, then reads it without its outer spaces
    const r = await readBoard((url.searchParams.get('group') || '').toLowerCase(), url.searchParams.has('column') ? url.searchParams.get('column') : null);
    return json(res, r.code, r.body);
  } },
  // a lead chat slot of a project (`lead`, default slot 1): its state and its full last reply (dash lead)
  { method: 'GET', path: '/api/lead', handler: async ({ res, url, pname }) => {
    const ls = url.searchParams.get('lead');
    if (ls != null && !LEAD_SLUGS.includes(ls)) return json(res, 400, { error: 'bad lead' });
    const r = leadState(pname || '', ls == null ? LEAD_SLUG : ls);
    return r ? json(res, 200, r) : json(res, 400, { error: 'bad project' });
  } },
  // the GET chat paths: a plan chat, a conductor chat (`group`) or a lead chat (`lead`); chatGet() checks the chat
  { method: 'GET', path: '/api/chat', handler: chatGet(({ res, slug }, proj) => json(res, 200, chatState(proj, slug))) },
  { method: 'GET', path: '/api/chat/history', handler: chatGet(({ res, url, slug }, proj) => json(res, 200, chatHistory(proj, slug,
    Object.fromEntries(['from', 'before', 'limit'].map((k) => [k, url.searchParams.get(k)]))))) },
  { method: 'GET', path: '/api/chat/meta', handler: chatGet(async ({ res, slug }, proj) => json(res, 200, await chatMeta(proj, slug))) },
  { method: 'GET', path: '/api/chat/image', handler: chatGet(({ res, url, slug }, proj) => {
    const im = chatImage(proj, slug, url.searchParams.get('uuid') || '', url.searchParams.get('n') || '', url.searchParams.get('tool') || '');
    if (!im) return json(res, 404, { error: 'image not found' });
    res.writeHead(200, { 'Content-Type': im.type, 'Cache-Control': 'private, max-age=604800' });
    return res.end(im.data);
  }) },
  { method: 'GET', path: '/api/chat/events', handler: chatGet(({ req, res, slug }, proj) => chatEvents(req, res, proj, slug)) },
  { method: '*', path: '/api/pr', handler: async ({ res, url, getProj }) => {
    const proj = getProj();
    const n = url.searchParams.get('number') || '';
    if (!proj || !/^\d{1,7}$/.test(n)) return json(res, 400, { error: 'bad request' });
    return json(res, 200, await prDetail(proj, n));
  } },
  { method: '*', path: '/api/pr-diff', handler: async ({ res, url, getProj }) => {
    const proj = getProj();
    const n = url.searchParams.get('number') || '';
    if (!proj || !/^\d{1,7}$/.test(n)) return json(res, 400, { error: 'bad request' });
    const local = await localPrDiff(proj, n);
    if (local) return json(res, 200, local);
    const r = await gh(proj, ['api', '-H', 'Accept: application/vnd.github.diff', 'repos/{owner}/{repo}/pulls/' + n]);
    if (r.ok || !/HTTP 406|maximum number of files|too_large/i.test(r.output)) return json(res, 200, r.ok ? { ok: true, diff: r.out } : r);
    return json(res, 200, await prDiffFromFiles(proj, n));
  } },
  { method: '*', path: '/api/pr-image', handler: async ({ res, url, getProj }) => {
    // one picture of a PR body: user-attachments of that PR, or a file of the project's own repo
    const proj = getProj();
    const n = url.searchParams.get('number') || '', src = url.searchParams.get('src') || '';
    if (!proj || !/^\d{1,7}$/.test(n)) return json(res, 400, { error: 'bad request' });
    const r = await prImage(proj, n, src);
    if (r.code !== 200) return json(res, r.code, { error: r.code === 400 ? 'bad request' : 'image not found' });
    res.writeHead(200, { 'Content-Type': r.im.type, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
    return res.end(r.im.data);
  } },
  { method: '*', path: '/api/local', handler: async ({ res, url, slug, getProj }) => {
    const proj = getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    return json(res, 200, await localFor(proj, slug, url.searchParams.get('since') || ''));
  } },
  { method: '*', path: '/api/local-file', handler: async ({ res, url, slug, getProj }) => {
    const proj = getProj(), file = url.searchParams.get('path') || '';
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    if (!file || file.split('/').some((s) => !s || s === '..' || s === '.')) return json(res, 400, { error: 'bad request' });
    return json(res, 200, localFile(proj, slug, file));
  } },
  { method: '*', path: '/api/pr-file', handler: async ({ res, url, getProj }) => {
    // one file at the PR's head commit: the whole-file view fills the lines between hunks from it
    const proj = getProj();
    const sha = url.searchParams.get('sha') || '', file = url.searchParams.get('path') || '';
    if (!proj || !/^[0-9a-f]{40}$/.test(sha) || !file || file.split('/').some((s) => !s || s === '..' || s === '.'))
      return json(res, 400, { error: 'bad request' });
    const local = await localPrFile(proj, sha, file);
    if (local) return json(res, 200, local);
    const r = await gh(proj, ['api', '-H', 'Accept: application/vnd.github.raw',
      'repos/{owner}/{repo}/contents/' + file.split('/').map(encodeURIComponent).join('/') + '?ref=' + sha]);
    return json(res, 200, r.ok ? { ok: true, text: r.out } : r);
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
  { method: 'POST', path: '/api/launch',handler: async ({ res, b, proj }) => {
    if (!proj || !proj.hasPipeline) return json(res, 400, { error: 'not a pipeline project' });
    if (!Array.isArray(b.items) || !b.items.length || !b.items.every((i) => safeName(i.slug)))
      return json(res, 400, { error: 'no valid plans' });
    if (b.items.some((i) => prUpdateHeld(proj, i.slug))) return json(res, 409, PR_UPDATE_BUSY);
    // the queue is off: the plans start at once, but count as a start for the watcher's gap (D3)
    if (!queueOn()) { noteStart(); launchPipeline(proj, b.items); return json(res, 200, { ok: true }); }
    // the watcher is on: the plans go in line and start when the gate is open (docs/plans-dashboard.md, "Launch queue")
    try {
      // each item after the newest one in line and after the one before it: the batch keeps its order (D14)
      let last = readQueue().reduce((m, q) => Math.max(m, Date.parse(q.at)), 0);
      for (const it of b.items) {
        const key = proj.name + '/' + it.slug;
        if (launches.get(key)?.state === 'failed') launches.delete(key);   // a re-launch after "didn't start"
        last = Math.max(last + 1, Date.now());
        writeItem({ project: proj.name, slug: it.slug, mode: it.mode }, new Date(last).toISOString());
      }
    } catch (e) {
      console.log('launch queue: ' + redact(e.message || e));
      return json(res, 500, { error: 'launch queue error' });
    }
    queueTick();
    return json(res, 200, { ok: true });
  } },
  { method: 'POST', path: '/api/launch-gate', handler: async ({ res, b }) => {
    const n = b.maxRuns;
    if (!Number.isInteger(n) || n < 1 || n > 50) return json(res, 400, { error: 'maxRuns must be 1 to 50' });
    try { saveGate(n); } catch (e) {
      console.log('launch queue: ' + redact(e.message || e));
      return json(res, 500, { error: 'launch queue error' });
    }
    return json(res, 200, { ok: true, maxRuns: n });
  } },
  { method: 'POST', path: '/api/unqueue', handler: async ({ res, b, proj }) => {
    if (!proj || !safeName(b.slug)) return json(res, 400, { error: 'bad request' });
    if (!queueOn()) return json(res, 409, { error: 'the launch queue is off' });
    let removed;
    try { removed = removeItem(proj.name, b.slug); } catch (e) {
      console.log('launch queue: ' + redact(e.message || e));
      return json(res, 500, { error: 'launch queue error' });
    }
    return json(res, 200, { ok: true, removed });
  } },
  { method: 'POST', path: '/api/fleet', handler: async ({ res, b }) => {
    if (!FLEET_ACTIONS.includes(b.action)) return json(res, 400, { error: 'bad action' });
    return json(res, 200, fleetAction(b.action));
  } },
  { method: 'POST', path: '/api/bootstrap-upgrade', handler: async ({ res, proj }) => {
    if (!proj) return json(res, 400, { error: 'unknown project' });
    return json(res, 200, bootstrapUpgrade(proj));
  } },
  { method: 'POST', path: '/api/bootstrap-collect', handler: async ({ res, b }) => {
    if (b.hash != null && !/^[0-9a-f]{16}$/.test(String(b.hash))) return json(res, 400, { error: 'bad hash' });
    return json(res, 200, startBootstrapCollect(b.hash || null));
  } },
  { method: 'POST', path: '/api/registry', handler: async ({ res, b }) => {
    if (!Array.isArray(b.projects)) return json(res, 400, { error: 'bad registry' });
    const seen = new Set(); const cleaned = []; const warnings = [];
    const was = new Map(loadRegistry().map((e) => [e.name, e]));
    for (const e of b.projects) {
      const { entry, warning } = cleanEntry(e);
      if (!entry) { warnings.push(warning); continue; }
      // the mute changes only through POST /api/mute, so a Settings panel opened before a bell click does not undo it
      if (was.get(e._orig || e.name)?.mute === true) entry.mute = true;
      if (seen.has(entry.name)) { warnings.push('Duplicate name skipped: ' + entry.name); continue; }
      seen.add(entry.name);
      if (warning) warnings.push(warning);
      cleaned.push(entry);
    }
    saveRegistry(cleaned);
    return json(res, 200, { ok: true, warnings,
      output: warnings.length ? warnings.join('\n') : 'Settings saved — ' + cleaned.length + ' project(s).' });
  } },
  { method: 'POST', path: '/api/add-project', handler: async ({ res, b }) => json(res, 200, addProject(b)) },
  // Build and install in Shipyard's update bar: one build at a time, also across a restart
  { method: 'POST', path: '/api/app/build', handler: async ({ res }) => json(res, 200, appBuildStart()) },
  // the Code button in the page header: this dashboard's own repo
  { method: 'POST', path: '/api/vscode-dash', handler: async ({ res }) => json(res, 200, { ok: true, target: openFolderInVsCode(DASH_REPO) }) },
  { method: 'POST', path: '/api/launchers', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, saveLaunchers(proj.name, Array.isArray(b.launchers) ? b.launchers : []));
  } },
  // the 🔔 of the project picker: changes only the `mute` key of the named registry entries
  { method: 'POST', path: '/api/mute', handler: async ({ res, b }) => {
    const names = b.projects, known = new Set(loadRegistry().map((e) => e.name));
    if (!(Array.isArray(names) && names.length >= 1 && names.length <= MUTE_MAX
      && names.every((n) => typeof n === 'string' && safeName(n) && known.has(n)) && typeof b.mute === 'boolean'))
      return json(res, 400, { error: 'bad mute' });
    saveMute(names, b.mute);
    return json(res, 200, { ok: true });
  } },
  // the VS Code button on a project header: the main checkout, not a plan's worktree
  { method: 'POST', path: '/api/vscode-project', handler: async ({ res, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, { ok: true, target: openInVsCode(proj) });
  } },
  { method: 'POST', path: '/api/scout/run', handler: async ({ res }) => json(res, 200, scoutRun()) },
  { method: 'POST', path: '/api/scout/unmute', handler: async ({ res, b }) => json(res, 200, scoutUnmute(b)) },
  // ✎ Edit ledger: makes the group's ledger.md once (never overwrites), then opens it in VS Code
  { method: 'POST', path: '/api/ledger/open', handler: async ({ res, b }) => {
    const r = ledgerOpen(String(b.group || '').toLowerCase());
    return r ? json(res, 200, r) : json(res, 400, { error: 'bad group' });
  } },
  // Confirm of the Contracts jump card: writes one jump plan (docs/plans-dashboard.md, "Contracts jump")
  { method: 'POST', path: '/api/contracts/jump', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    const r = jumpConfirm(proj, b);
    return r === null ? json(res, 400, { error: 'not a watched submodule' })
      : r === 'bad prs' ? json(res, 400, { error: 'bad prs' }) : json(res, 200, r);
  } },
  // the conductor switch and its token limit: writes only conductor.json (docs/plans-dashboard.md, "The conductor")
  { method: 'POST', path: '/api/conductor', handler: async ({ res, b }) => {
    const group = String(b.group || '').toLowerCase();
    if (!groupChatProj(group)) return json(res, 400, { error: 'bad group' });
    const f = b.freshAtTokens;
    if (f !== undefined && conductorSettings({ freshAtTokens: f }).freshAtTokens !== f) return json(res, 400, { error: 'bad freshAtTokens' });
    // the validation rounds: an integer 1–4, or null (ask the owner); nothing is saved for a bad value (plan 3b D12)
    if (b.maxRounds !== undefined && b.maxRounds !== null && !validRounds(b.maxRounds)) return json(res, 400, { error: 'bad maxRounds' });
    // the GitHub Projects board of the group: `<owner>/<number>`, or null (no board) (plan 3c-2 D2)
    if (b.board !== undefined && b.board !== null && !validBoard(b.board)) return json(res, 400, { error: 'bad board' });
    if (b.leadAuto !== undefined && typeof b.leadAuto !== 'boolean') return json(res, 400, { error: 'bad leadAuto' });
    const s = loadConductor(group);
    if (typeof b.on === 'boolean' && b.on !== s.on) { s.on = b.on; s.gen += 1; }
    if (f !== undefined) s.freshAtTokens = f;
    if (b.maxRounds !== undefined) s.maxRounds = b.maxRounds;
    if (b.board !== undefined) s.board = b.board;
    const autoChanged = b.leadAuto !== undefined && b.leadAuto !== s.leadAuto;
    if (b.leadAuto !== undefined) s.leadAuto = b.leadAuto;
    saveConductor(group, s);
    // the open lead chats of the group switch now: Auto when on, Ask before edits when off
    if (autoChanged) leadChatsSetMode(group, s.leadAuto ? 'auto' : 'default');
    return json(res, 200, { ok: true, conductor: { on: s.on, freshAtTokens: s.freshAtTokens, maxRounds: s.maxRounds, board: s.board, leadAuto: s.leadAuto } });
  } },
  // the trusted PO logins of a group: writes only questions.json (docs/plans-dashboard.md, "Groups and the checklist")
  { method: 'POST', path: '/api/questions/trusted', handler: async ({ res, b }) => {
    const group = String(b.group || '').toLowerCase();
    if (!groupChatProj(group)) return json(res, 400, { error: 'bad group' });
    const r = checkLogins(b.trustedLogins);
    if (!r.ok) return json(res, 400, { error: r.error });
    saveQuestionSettings(group, { trustedLogins: r.logins });
    return json(res, 200, { ok: true, trustedLogins: r.logins });
  } },
  // the ⌘N sheet: a project chat has no slug before it starts (docs/plans-dashboard.md, "New session")
  { method: 'POST', path: '/api/project-chat', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    if (b.type !== 'ask' && b.type !== 'plan') return json(res, 400, { error: 'bad type' });
    return json(res, 200, await projectChatStart(proj, b));
  } },
  { method: 'POST', path: '/api/project-chat/archive', handler: async ({ res, b, proj }) => {
    if (!proj || !PROJECT_CHAT.test(String(b.slug || '')) || typeof b.archived !== 'boolean') return json(res, 400, { error: 'bad request' });
    const r = projectChatArchive(proj, b.slug, b.archived);
    return r === null ? json(res, 404, { error: 'not a project chat' }) : json(res, 200, r);
  } },
  // Copy image of a sprint table: the page draws the PNG; the server puts it on the macOS clipboard, because a page
  // on http://shipyard.test is not a secure context and cannot write an image to the clipboard itself
  { method: 'POST', path: '/api/clipboard-image', handler: async ({ res, b }) => {
    const png = pngBytes(b.png);
    if (!png) return json(res, 400, { error: 'bad png' });
    const file = path.join(COPY_DIR, 'shipyard-share.png');
    try { mkdirSync(COPY_DIR, { recursive: true }); writeFileSync(file, png); } catch { return json(res, 500, { error: 'cannot write the image' }); }
    const err = await new Promise((r) => execFile('osascript', ['-l', 'JavaScript', '-e', CLIPBOARD_IMAGE_JXA, file], (e) => r(e)));
    return err ? json(res, 500, { error: 'the clipboard refused the image' }) : json(res, 200, { ok: true });
  } },
  // dash note: one line under ## Notes of the group's ledger.md
  { method: 'POST', path: '/api/ledger/note', handler: async ({ res, b }) => {
    const r = ledgerNote(String(b.group || '').toLowerCase(), b.text);
    return json(res, r.code, r.body);
  } },
  // the sprints (docs/plans-dashboard.md, "Sprints"): dash propose-sprint, the checklist's Confirm / End and ✎ Edit
  { method: 'POST', path: '/api/sprint', handler: async ({ res, b }) => {
    const r = sprintPropose(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/status', handler: async ({ res, b }) => {
    const r = sprintStatus(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/deadline', handler: async ({ res, b }) => {
    const r = sprintDeadline(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/ticket', handler: async ({ res, b }) => {
    const r = sprintAddTicket(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/discard', handler: async ({ res, b }) => {
    const r = sprintDiscard(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/note', handler: async ({ res, b }) => {
    const r = sprintNote(b);
    return json(res, r.code, r.body);
  } },
  { method: 'POST', path: '/api/sprint/open', handler: async ({ res, b }) => {
    const r = sprintOpen(b);
    return json(res, r.code, r.body);
  } },
  // dash send: work for the lead chat of a project (plan 3b D8)
  { method: 'POST', path: '/api/lead/send', handler: async ({ res, b }) => {
    const r = await leadSend(b);
    return json(res, r.code, r.body);
  } },
  // dash launch: a go record that the watcher starts at its next check (plan 3b D1–D5)
  { method: 'POST', path: '/api/conductor/launch', handler: async ({ res, b }) => {
    const r = await conductorLaunch(b);
    return json(res, r.code, r.body);
  } },
  // dash push: one commit of validated plan files, pushed to origin/<base> (plan 3e D4–D8)
  { method: 'POST', path: '/api/conductor/push', handler: async ({ res, b }) => { const r = await conductorPush(b); return json(res, r.code, r.body); } },
  // dash merge-parent: /merge-parent <base> to the chat of a plan with an open PR (plan 3e D18)
  { method: 'POST', path: '/api/conductor/merge-parent', handler: async ({ res, b }) => { const r = await conductorMergeParent(b); return json(res, r.code, r.body); } },
  // dash ask: the conductor's one open message to the owner (plan 3b D11)
  { method: 'POST', path: '/api/conductor/ask', handler: async ({ res, b }) => {
    const r = conductorAsk(b);
    return json(res, r.code, r.body);
  } },
  // the POST chat paths of a plan chat, a conductor chat (`group`) or a lead chat (`lead`): chatPost() checks the chat
  { method: 'POST', path: '/api/chat/send', handler: chatPost(chatMessage) },
  { method: 'POST', path: '/api/chat/answer', handler: chatPost(chatAnswer) },
  { method: 'POST', path: '/api/chat/stop', handler: chatPost(chatStop) },
  { method: 'POST', path: '/api/chat/mode', handler: chatPost(chatSetMode) },
  { method: 'POST', path: '/api/chat/fork', handler: chatPost((p, s) => chatRestart(p, s, true)) },
  { method: 'POST', path: '/api/chat/new', handler: chatPost((p, s) => chatRestart(p, s, false)) },
  { method: 'POST', path: '/api/chat/switch', handler: chatPost((p, s, b) => chatSwitch(p, s, String(b.id || ''))) },
  // the per-plan POST paths: planPost() checks the project and the plan slug of the body
  { method: 'POST', path: '/api/launch-generic', handler: planPost(async ({ res, b, proj }) =>
    json(res, 200, launchGeneric(proj, b.slug, +b.launcher || 0))) },
  { method: 'POST', path: '/api/clear-run', handler: planPost(async ({ res, b, proj }) =>
    json(res, 200, clearGenericRun(proj, b.slug))) },
  { method: 'POST', path: '/api/meta', handler: planPost(async ({ res, b, proj }) => {
    const m = loadMeta(proj);
    m[b.slug] = {
      status: typeof b.status === 'string' && b.status ? b.status.slice(0, 40) : null,
      tags: Array.isArray(b.tags) ? b.tags.map((t) => String(t).slice(0, 30)).slice(0, 12) : [],
    };
    saveMeta(proj, m);
    return json(res, 200, { ok: true });
  }) },
  { method: 'POST', path: '/api/resume', handler: planPost(async ({ res, b, proj }) => {
    if (!proj.hasPipeline) return json(res, 400, { error: 'not a pipeline project' });
    if (prUpdateHeld(proj, b.slug)) return json(res, 409, PR_UPDATE_BUSY);
    // a resume starts at once (not in line) but counts as a start: the next start from the line waits the gap (D3)
    noteStart();
    runLauncher(proj, ['--resume', b.slug, resumeFlag(proj, b.slug, b.mode)], [b.slug]);
    return json(res, 200, { ok: true });
  }) },
  { method: 'POST', path: '/api/cleanup', handler: planPost(async ({ res, b, proj }) => {
    if (!proj.hasPipeline) return json(res, 400, { error: 'not a pipeline project' });
    if (prUpdateHeld(proj, b.slug)) return json(res, 409, PR_UPDATE_BUSY);
    return json(res, 200, await cleanup(proj, b.slug, !!b.artifacts));
  }) },
  { method: 'POST', path: '/api/archive', handler: planPost(async ({ res, b, proj }) => json(res, 200, await archivePlan(proj, b.slug))) },
  { method: 'POST', path: '/api/unarchive', handler: planPost(async ({ res, b, proj }) => json(res, 200, unarchivePlan(proj, b.slug))) },
  { method: 'POST', path: '/api/scout/confirm', handler: planPost(async ({ res, b, proj }) => json(res, 200, await scoutConfirm(proj, b.slug))) },
  { method: 'POST', path: '/api/scout/dismiss', handler: planPost(async ({ res, b, proj }) => json(res, 200, await scoutDismiss(proj, b.slug))) },
  { method: 'POST', path: '/api/vscode', handler: planPost(async ({ res, b, proj }) => json(res, 200, { ok: true, target: openInVsCode(proj, b.slug) })) },
  // ⟳ in the PR bar: read the PR list now, not at the next minute (a push changes the head)
  { method: 'POST', path: '/api/pr-refresh', handler: planPost(async ({ res, proj }) => { await refreshPrList(proj); return json(res, 200, { ok: true }); }) },
  { method: 'POST', path: '/api/local-push', handler: planPost(async ({ res, b, proj }) => {
    if (!/^[0-9a-f]{40}$/.test(String(b.head)) || !/^[0-9a-f]{40}$/.test(String(b.sig))) return json(res, 400, { error: 'bad request' });
    return json(res, 200, await localPush(proj, b.slug, b));
  }) },
  { method: 'POST', path: '/api/local-discard', handler: planPost(async ({ res, b, proj }) => {
    if (!/^[0-9a-f]{40}$/.test(String(b.head)) || !/^[0-9a-f]{40}$/.test(String(b.sig))) return json(res, 400, { error: 'bad request' });
    return json(res, 200, await localDiscard(proj, b.slug, b));
  }) },
  { method: 'POST', path: '/api/pr-action', handler: planPost(async ({ res, b, proj }) => {
    const r = await prAction(proj, b);
    return json(res, 200, r.ok ? { ok: true, notes: r.notes } : r);
  }) },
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
  chatReattach();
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
