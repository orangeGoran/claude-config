import { readFileSync, readdirSync, existsSync, openSync, mkdirSync, unlinkSync, statSync, closeSync, realpathSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { liveRunUsage } from '../../insights.mjs';
import { pendingWaves, readWave, wavesDir } from '../../../../skills/bootstrap-project/scripts/waves.mjs';

/** The server context keys used by these routes. */
export const ONBOARDING_NEEDS = ['HOME', 'DASH_REPO', 'COLLECT_REPO', 'ENV', 'REG_FILE', 'loadJson', 'resolveProject', 'loadRegistry', 'saveRegistry', 'expand', 'cleanEntry', 'prLists', 'chatNow', 'extWorktree', 'worktreeOf', 'json'];

/** Gives onboarding routes and shared helpers. */
export function onboardingRoutes(ctx) {
  const { HOME, DASH_REPO, COLLECT_REPO, ENV, REG_FILE, loadJson, resolveProject, loadRegistry, saveRegistry, expand, cleanEntry, extWorktree, worktreeOf, json } = ctx;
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
  const bs = bootstrapStatus(root);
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
  if (s.state === 'pr') return { ...s, prState: ctx.prLists[root]?.allByBranch?.[s.branch]?.state };
  return s;
};

// the header line that upgrade-run.mjs writes into its appended log before each Claude session
const UPGRADE_SESSION_LINE = /^=== bootstrap upgrade, Claude session /;
/** Gives bootstrapRunOf(root); a running run also gets `usage` ({ tokens, cost, live }, or null): the tokens of its Claude session so far, from its log. */
const bootstrapRunLive = (root) => {
  const run = bootstrapRunOf(root);
  if (run?.state !== 'running') return run;
  return { ...run, usage: liveRunUsage(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.log'), undefined, { resetAt: UPGRADE_SESSION_LINE }) };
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
  if (!m) return null;
  const run = bootstrapRunOf(proj.root), q = run && run.session;
  if (!q || q.hash !== m[1] || !/^[0-9a-f-]{36}$/.test(String(q.id)) || typeof q.runDir !== 'string') return null;
  if (!path.isAbsolute(q.runDir) || !/^bootstrap-upgrade-run-[A-Za-z0-9]{6}$/.test(path.basename(q.runDir))
    || !tmpRoots().has(path.dirname(q.runDir))) return null;
  const worktree = run.hash === q.hash && typeof run.worktree === 'string' && path.isAbsolute(run.worktree) ? run.worktree : null;
  return { id: q.id, runDir: q.runDir, hash: q.hash, worktree };
};
/** Gives what the page needs to show the upgrade chat of a project, or null when the last run has no session. */
const upgradeChatOf = (proj) => {
  const run = bootstrapRunOf(proj.root);
  const slug = run && run.session ? 'bootstrap-upgrade-' + run.session.hash : '';
  const up = slug ? upgradeSession(proj, slug) : null;
  if (!up) return null;
  const key = proj.name + '/' + slug, ch = ctx.chatNow().chats.get(key);
  return { slug, hash: up.hash, session: up.id, runDir: up.runDir, worktree: up.worktree,
    // the PR from the PR list (state, base, title) when it is there, so the page shows the same PR view as a plan's
    branch: run.hash === up.hash ? run.branch || null : null,
    pr: run.hash !== up.hash ? null : (run.branch && ctx.prLists[proj.root]?.allByBranch?.[run.branch]) || run.pr || null,
    prState: run.hash === up.hash ? run.prState || null : null, state: run.hash === up.hash ? run.state : null,
    endedAt: run.endedAt || null, runFolderGone: !existsSync(up.runDir),
    // a merged or closed PR cannot change any more: the chat goes to the archived list (search finds it)
    archived: run.hash === up.hash && ['MERGED', 'CLOSED'].includes(run.prState),
    asked: existsSync(ctx.chatNow().chatFile(proj, slug)), chatting: !!(ch?.busy || ch?.bg.size || ctx.chatNow().parkedWorking(proj.name + '/' + slug)), chatWaits: ch?.waits.size || 0 };
};

// root -> the upgrade child this server started and that has not exited: between the spawn and
// the moment the child takes its lock, a second click must not report "started" too
const bootstrapChildren = new Map();

/** Starts the unattended upgrade of one project in the background. Gives { ok } or { ok: false, output }. */
const bootstrapUpgrade = (proj) => {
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
  if (s.state === 'pr') return { ...s, prState: root ? ctx.prLists[root]?.allByBranch?.[s.branch]?.state : undefined };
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

  const routes = [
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
  { method: 'POST', path: '/api/add-project', handler: async ({ res, b }) => json(res, 200, addProject(b)) },
  ];
  return { routes, pidGone, tilde, WAVE_TEMPLATES, bootstrapCache, bootstrapStatus, bootstrapStatusFresh, bootstrapRunOf, bootstrapRunLive, upgradeSession, upgradeChatOf, bootstrapUpgrade, bootstrapCollectRunOf, collectNeedsResume, cachedPendingWaves, isCollectRepo, startBootstrapCollect, projectHealth, openFolderInVsCode, openInVsCode };
}
