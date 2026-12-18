// Tests for skills/bootstrap-project: a stacked run (--stack-on=auto/<slug>) starts one plan from the branch of an
// open PR on the plan base. The report keeps both bases (Base, Final base, Stacked on), and every reader picks the
// right one. The shared helpers are in bootstrap-project-helpers.mjs. Made-up data only (acme-api, Ana Example, sprint/demo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { readF, skillOf, bootstrapRepo, pipelineBash, NO_JQ, runLanes, writePlans, sleepMs, GIT_ID,
  runGit, commitTo, launchRepo, testPlan, testReport } from './bootstrap-project-helpers.mjs';

const cleanup = (t, dir) => t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const git = runGit, plan = testPlan;
const PARENT = '20261216-090000-parent-notes', B = '20261216-090100-stacked-notes';
const STACK_LINES = ['- **Final base**: `sprint/demo`', '- **Stacked on**: #400'];
const stackedReport = (slug, base = `auto/${PARENT}`, extra = STACK_LINES) => testReport(slug, base, 'pr (to PR)', extra);
const writeReport = (repo, slug, text) => {
  mkdirSync(path.join(repo, '.plans/auto-runs'), { recursive: true });
  writeFileSync(path.join(repo, '.plans/auto-runs', `${slug}.md`), text);
};
const prRules = (b) => [`Bash(git fetch origin ${b})`, `Bash(git merge --no-edit origin/${b})`, `Bash(node .claude/scripts/ship.mjs merge --report * --base ${b})`];
const REPORT_FNS = ['base_problem', 'stack_problem', 'report_base', 'report_final_base', 'report_base_problem', 'report_landed_base'];

// A fake gh: it adds its folder and arguments to the file FAKE_GH_ARGS (when set); FAKE_GH_FAIL set → two stderr
// lines and exit 1; else it prints the file FAKE_GH_JSON.
const FAKE_GH = `#!/usr/bin/env bash
if [ -n "\${FAKE_GH_ARGS:-}" ]; then printf '%s|%s\\n' "$(pwd -P)" "$*" >> "$FAKE_GH_ARGS"; fi
if [ -n "\${FAKE_GH_FAIL:-}" ]; then printf '%s\\n' "$FAKE_GH_FAIL" 'second line of the gh error' >&2; exit 1; fi
cat "$FAKE_GH_JSON"
`;
const GOOD_PR = [{ number: 400, baseRefName: 'sprint/demo', isCrossRepository: false }];
// the gh pr view answer of ship.mjs base for the parent PR #400
const PARENT_PR = (state) => ({ state, mergedAt: state === 'MERGED' ? '2026-12-17T10:05:00Z' : null, headRefName: `auto/${PARENT}`, baseRefName: 'sprint/demo' });
const SHIP_BASE = 'Bash(node .claude/scripts/ship.mjs base --report *)';
const SWITCH_LINE = `ship: base auto/${PARENT} is gone, PR #400 merged: base is now sprint/demo`;

/**
 * Makes a launch repo with the sprint plan B (on develop and on sprint/demo) and the fake gh. gh(v) sets the gh
 * answer; run() passes it to the launcher. pushParent(name, files) pushes auto/<name> from origin/sprint/demo with
 * parent.txt plus `files` (path -> text, null removes the file) and leaves no local branch.
 */
function stackRepo(t, plans = {}) {
  const L = launchRepo({ [B]: plan('stacked notes', ['- **Base**: sprint/demo']), ...plans }, { gh: FAKE_GH });
  cleanup(t, L.dir);
  L.pushSprint();
  const ghFile = path.join(L.dir, 'gh.json');
  const gh = (v) => writeFileSync(ghFile, typeof v === 'string' ? v : JSON.stringify(v));
  gh(GOOD_PR);
  const argsFile = path.join(L.dir, 'gh-args.txt');
  const run = (args, more = {}) => L.run(args, { FAKE_GH_JSON: ghFile, FAKE_GH_ARGS: argsFile, ...more });
  const ghCalls = () => (existsSync(argsFile) ? readFileSync(argsFile, 'utf8').split('\n').filter(Boolean) : []);
  const pushParent = (name = PARENT, files = {}) => {
    git(L.repo, ['checkout', '-q', '-b', `auto/${name}`, 'origin/sprint/demo']);
    for (const [p, text] of Object.entries({ 'parent.txt': 'parent work of Ana Example\n', ...files })) {
      const f = path.join(L.repo, p);
      if (text === null) { git(L.repo, ['rm', '-q', p]); continue; }
      mkdirSync(path.dirname(f), { recursive: true });
      writeFileSync(f, text);
    }
    git(L.repo, ['add', '-A']);
    git(L.repo, [...GIT_ID, 'commit', '-q', '-m', 'parent work']);
    git(L.repo, ['push', '-q', 'origin', `auto/${name}`]);
    git(L.repo, ['checkout', '-q', 'develop']);
    git(L.repo, ['branch', '-q', '-D', `auto/${name}`]);
  };
  return { ...L, gh, run, pushParent, ghCalls };
}

// ---- stack_problem ----

test('stack_problem: auto/<slug> is ok; a bad name, another prefix or the run itself gives the reason', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const call = (b, own = B) => {
      const r = pipelineBash(repo, ['stack_problem'], 'stack_problem "$SB" "$OWN"', { SB: b, OWN: own });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    assert.equal(call(`auto/${PARENT}`), '');
    for (const b of ['auto/a..b', 'auto/', 'auto/x.lock', 'sprint/demo', 'develop', 'feature/x', 'auto/-x y', `auto/${B}`, 'auto/.x', 'auto/a/b']) {
      assert.equal(call(b), `--stack-on "${b}" is not auto/<slug>\n`, b);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('stack_pr_of: with no gh on PATH, the answer is bad with the reason gh not found', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const r = pipelineBash(repo, ['stack_pr_of'], 'PATH=/nonexistent-dir; stack_pr_of "auto/x" "sprint/demo"');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'bad gh cannot read the PRs of auto/x: gh not found\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- report_base_problem and report_landed_base ----

test('report_base_problem and report_landed_base: a stacked pair needs a good auto/ Base and a run-base Final base', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const OWN = '20261216-091000-own-run';
    const call = (text) => {
      const f = path.join(dir, `${OWN}.md`);
      writeFileSync(f, text);
      const r = pipelineBash(repo, REPORT_FNS, 'printf "p=%s\\n" "$(report_base_problem "$F")"; printf "l=%s\\n" "$(report_landed_base "$F")"', { F: f });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const bad = (b) => `p=The report's Base "${b}" is not develop or sprint/<name>\n`;
    assert.equal(call(testReport(OWN, 'develop')), 'p=\nl=develop\n');
    assert.equal(call(testReport(OWN, 'sprint/demo')), 'p=\nl=sprint/demo\n');
    assert.equal(call(stackedReport(OWN)), 'p=\nl=sprint/demo\n');
    assert.equal(call(stackedReport(OWN, `auto/${PARENT}`, ['- **Stacked on**: #400'])), `${bad(`auto/${PARENT}`)}l=develop\n`, 'no Final base');
    assert.equal(call(stackedReport(OWN, `auto/${PARENT}`, ['- **Final base**:'])), `${bad(`auto/${PARENT}`)}l=develop\n`, 'empty Final base');
    assert.equal(call(stackedReport(OWN, `auto/${PARENT}`, ['- **Final base**: `staging`'])), `${bad(`auto/${PARENT}`)}l=develop\n`, 'Final base staging');
    // a stale Final base next to a run base: the Base wins
    assert.equal(call(stackedReport(OWN, 'develop')), 'p=\nl=develop\n');
    assert.equal(call(stackedReport(OWN, 'auto/x.lock')), `${bad('auto/x.lock')}l=develop\n`);
    assert.equal(call(stackedReport(OWN, `auto/${OWN}`)), `${bad(`auto/${OWN}`)}l=develop\n`, 'the run itself');
    assert.equal(call(testReport(OWN, null)), 'p=\nl=develop\n', 'an old report with no Base line');
    assert.equal(call(testReport(OWN, '')), `${bad('')}l=develop\n`, 'an empty Base value');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- launch ----

test('launch --stack-on: the worktree starts from origin/auto/<parent>, the report has both bases, the PR rules use the stacked branch', { skip: NO_JQ }, (t) => {
  const L = stackRepo(t);
  L.pushParent();
  let r = L.run(['--to-pr', '--trust-worktree', `--stack-on=auto/${PARENT}`, `${B}.md`]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(1);
  // gh asks for the open PRs of the parent branch only, from the repo folder
  assert.deepEqual(L.ghCalls(), [`${realpathSync(L.repo)}|pr list --head auto/${PARENT} --state open --json number,baseRefName,isCrossRepository --limit 2`]);
  assert.equal(git(L.wtOf(B), ['rev-parse', 'HEAD']), git(L.repo, ['rev-parse', `origin/auto/${PARENT}`]));
  assert.ok(existsSync(path.join(L.wtOf(B), 'parent.txt')));
  const rp = path.join(L.runs, `${B}.md`);
  const rep = readFileSync(rp, 'utf8');
  assert.match(rep, new RegExp(`^- \\*\\*Base\\*\\*: \`auto/${PARENT}\`\\n- \\*\\*Final base\\*\\*: \`sprint/demo\`\\n- \\*\\*Stacked on\\*\\*: #400$`, 'm'), rep);
  assert.ok(L.prompts()[0].includes(` --base=auto/${PARENT}`), L.prompts()[0]);
  const allow = L.settings(B);
  assert.ok(allow.includes(`Bash(git merge --no-edit origin/auto/${PARENT})`), allow.join('\n'));
  assert.ok(!allow.includes('Bash(git merge --no-edit origin/develop)'));
  // the final base rules: Ship can switch to sprint/demo when the parent PR merged first
  for (const rule of [...prRules('sprint/demo'), SHIP_BASE]) assert.ok(allow.includes(rule), rule);
  // --chat-rules reads the stacked pair
  r = L.run(['--chat-rules', B]);
  assert.equal(r.status, 0, r.stderr);
  const chat = r.stdout.split('\n');
  for (const rule of [...prRules(`auto/${PARENT}`), ...prRules('sprint/demo'), SHIP_BASE]) assert.ok(chat.includes(rule), rule);
  assert.ok(!chat.includes('Bash(git merge --no-edit origin/develop)'));
  // resume keeps the stacked base
  r = L.run(['--resume', B, '--to-pr']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(2);
  assert.ok(L.prompts()[1].includes(` --base=auto/${PARENT} `), L.prompts()[1]);
  // with no Final base line, the pair is not good: resume and --chat-rules stop
  writeFileSync(rp, readFileSync(rp, 'utf8').replace('- **Final base**: `sprint/demo`\n', ''));
  r = L.run(['--resume', B, '--to-pr']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, new RegExp(`The report's Base "auto/${PARENT}" is not develop or sprint/<name>`));
  r = L.run(['--chat-rules', B]);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  sleepMs(300);
  assert.equal(L.prompts().length, 2, 'no new session');
});

// ---- resume after the parent PR merged and GitHub deleted its branch ----

/**
 * Launches the stacked run B (one session), then deletes auto/<PARENT> on origin. keepRef keeps the local ref
 * origin/auto/<PARENT>; else it is gone too (as after a fetch --prune). Returns the repo helpers, the report path
 * and planCommit(), which commits the plan move to .plans/done/ in the worktree (the plan commit).
 */
function goneParentRun(t, { keepRef }) {
  const L = stackRepo(t);
  L.pushParent();
  const r = L.run(['--to-pr', '--trust-worktree', `--stack-on=auto/${PARENT}`, `${B}.md`]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(1);
  const ref = `refs/remotes/origin/auto/${PARENT}`;
  const sha = git(L.repo, ['rev-parse', ref]);
  git(L.repo, ['push', '-q', 'origin', '--delete', `auto/${PARENT}`]);
  spawnSync('git', ['update-ref', '-d', ref], { cwd: L.repo });
  if (keepRef) git(L.repo, ['update-ref', ref, sha]);
  const wt = L.wtOf(B);
  const planCommit = () => {
    mkdirSync(path.join(wt, '.plans/done'), { recursive: true });
    git(wt, ['mv', `.plans/${B}.md`, `.plans/done/${B}.md`]);
    git(wt, [...GIT_ID, 'commit', '-q', '-m', 'feat: stacked notes']);
  };
  return { L, rp: path.join(L.runs, `${B}.md`), planCommit };
}

test('resume: the parent PR merged and its branch and local ref are gone, so the run base becomes the Final base', { skip: NO_JQ }, (t) => {
  const { L, rp, planCommit } = goneParentRun(t, { keepRef: false });
  planCommit();
  L.gh(PARENT_PR('MERGED'));
  let r = L.run(['--resume', B, '--to-pr']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes(`NOTE: ${B}: the parent PR merged; the run base is now sprint/demo`), r.stdout);
  L.waitSessions(2);
  assert.ok(L.prompts()[1].includes(' --base=sprint/demo '), L.prompts()[1]);
  let rep = readFileSync(rp, 'utf8');
  assert.match(rep, /^- \*\*Base\*\*: `sprint\/demo`\n- \*\*Final base\*\*: `sprint\/demo`\n- \*\*Stacked on\*\*: #400$/m, rep);
  assert.equal(rep.split(SWITCH_LINE).length, 2, 'one switch line');
  const allow = L.settings(B);
  assert.ok(allow.includes('Bash(node .claude/scripts/ship.mjs merge --report * --base sprint/demo)'));
  // the switched run has the rules of sprint/demo once, and no rule of the gone parent branch
  for (const rule of prRules('sprint/demo')) assert.equal(allow.filter((a) => a === rule).length, 1, rule);
  assert.ok(!allow.includes(`Bash(git merge --no-edit origin/auto/${PARENT})`), allow.join('\n'));
  assert.ok(L.ghCalls().at(-1).endsWith('pr view 400 --json state,mergedAt,headRefName,baseRefName'), L.ghCalls().join('\n'));
  // a second resume keeps the switched base, with no new switch line and no gh call
  const calls = L.ghCalls().length;
  r = L.run(['--resume', B, '--to-pr']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(3);
  assert.ok(L.prompts()[2].includes(' --base=sprint/demo '), L.prompts()[2]);
  rep = readFileSync(rp, 'utf8');
  assert.equal(rep.split(SWITCH_LINE).length, 2, 'still one switch line');
  assert.equal(L.ghCalls().length, calls);
});

test('resume: the parent branch is gone but its local ref is there, so the run keeps the stacked base and asks no gh', { skip: NO_JQ }, (t) => {
  const { L, rp, planCommit } = goneParentRun(t, { keepRef: true });
  L.gh(PARENT_PR('MERGED'));
  // the launcher adds its own Timeline lines at each resume: the base lines must stay, with no switch line
  const baseLines = (text) => text.split('\n').filter((l) => /^- \*\*(Base|Final base|Stacked on)\*\*:/.test(l) || l.includes(SWITCH_LINE));
  const before = baseLines(readFileSync(rp, 'utf8'));
  const calls = L.ghCalls().length;
  for (const [n, commit] of [[2, false], [3, true]]) {
    if (commit) planCommit();
    const r = L.run(['--resume', B, '--to-pr']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(`NOTE: ${B}: auto/${PARENT} is gone on origin; the run keeps the local ref`), r.stdout);
    L.waitSessions(n);
    assert.ok(L.prompts()[n - 1].includes(` --base=auto/${PARENT} `), L.prompts()[n - 1]);
    assert.deepEqual(baseLines(readFileSync(rp, 'utf8')), before, 'the base lines stay');
    assert.equal(L.ghCalls().length, calls, 'no gh call');
  }
});

test('resume: with no local ref, a merge before the plan commit, a closed or open parent PR, a gh failure or a live chain stops the resume', { skip: NO_JQ }, (t) => {
  const { L, rp, planCommit } = goneParentRun(t, { keepRef: false });
  const before = readFileSync(rp, 'utf8');
  const stops = (state, want, env = {}) => {
    L.gh(PARENT_PR(state));
    const r = L.run(['--resume', B, '--to-pr'], env);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(want), r.stdout + r.stderr);
    assert.equal(readFileSync(rp, 'utf8'), before, 'the report bytes stay');
    return r;
  };
  stops('MERGED', 'PR #400 merged before the plan commit: run the plan again from sprint/demo.');
  stops('CLOSED', 'PR #400 was closed with no merge, and this run holds its code: run the plan again from sprint/demo.');
  stops('OPEN', `auto/${PARENT} is gone, but PR #400 is still open`);
  const r = stops('MERGED', `git fetch origin auto/${PARENT} failed: the branch is not on origin, or no connection`, { FAKE_GH_FAIL: 'HTTP 401: Bad credentials' });
  assert.doesNotMatch(r.stdout + r.stderr, /HTTP 401|second line/, r.stdout + r.stderr);
  // a live session chain of B: the resume stops before ship.mjs base, with no gh call
  planCommit();
  const pid = path.join(L.runs, `${B}-chain.pid`);
  writeFileSync(pid, `${process.pid}\n`);
  try {
    const calls = L.ghCalls().length;
    stops('MERGED', `The session chain of ${B} is still running`);
    assert.equal(L.ghCalls().length, calls, 'no gh call');
  } finally { rmSync(pid, { force: true }); }
  sleepMs(300);
  assert.equal(L.prompts().length, 1, 'no new session');
});

test('launch --stack-on: a bad value or a bad gh answer skips the plan with no worktree, no branch and no session', { skip: NO_JQ }, (t) => {
  const L = stackRepo(t);
  L.pushParent();
  const skip = (want, { value = `auto/${PARENT}`, gh = null, env = {} } = {}) => {
    if (gh !== null) L.gh(gh);
    const r = L.run(['--to-pr', '--trust-worktree', `--stack-on=${value}`, `${B}.md`], env);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(`SKIP: ${B} — ${want}`), r.stdout + r.stderr);
    L.noRun(B);
    return r;
  };
  skip('--stack-on "auto/a..b" is not auto/<slug>', { value: 'auto/a..b' });
  const r = skip(`gh cannot read the PRs of auto/${PARENT}: HTTP 401: Bad credentials`, { env: { FAKE_GH_FAIL: 'HTTP 401: Bad credentials' } });
  assert.ok(!r.stdout.includes('second line'), r.stdout);
  skip(`auto/${PARENT} has no open PR`, { gh: [] });
  skip(`auto/${PARENT} has 2 open PRs`, { gh: [...GOOD_PR, { number: 401, baseRefName: 'sprint/demo', isCrossRepository: false }] });
  skip(`the PR of auto/${PARENT} comes from a fork`, { gh: [{ ...GOOD_PR[0], isCrossRepository: true }] });
  skip(`the PR of auto/${PARENT} goes to develop, not to sprint/demo`, { gh: [{ ...GOOD_PR[0], baseRefName: 'develop' }] });
  skip(`gh gave no PR number for auto/${PARENT}`, { gh: [{ ...GOOD_PR[0], number: '40a' }] });
  sleepMs(300);
  assert.deepEqual(L.prompts(), [], 'no session');
});

test('launch --stack-on: a branch that is not on origin, or with no skill, no plan, another plan or a done plan, is skipped', { skip: NO_JQ }, (t) => {
  const L = stackRepo(t);
  const GONE = '20261216-090200-gone-parent', NO_SKILL = '20261216-090300-noskill-parent', NO_PLAN = '20261216-090400-noplan-parent',
    OTHER = '20261216-090500-other-parent', DONE = '20261216-090600-done-parent';
  L.pushParent(NO_SKILL, { '.claude/skills/skill-auto-pipeline/SKILL.md': null });
  L.pushParent(NO_PLAN, { [`.plans/${B}.md`]: null });
  L.pushParent(OTHER, { [`.plans/${B}.md`]: plan('stacked notes, changed on the parent', ['- **Base**: sprint/demo']) });
  L.pushParent(DONE, { [`.plans/done/${B}.md`]: plan('stacked notes', ['- **Base**: sprint/demo']) });
  const skip = (parent, want) => {
    const r = L.run(['--to-pr', '--trust-worktree', `--stack-on=auto/${parent}`, `${B}.md`]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(`SKIP: ${B} — ${want}`), r.stdout + r.stderr);
    L.noRun(B);
    return r;
  };
  const r = skip(GONE, `git fetch origin auto/${GONE} failed: the branch is not on origin, or no connection`);
  // the fetch output is not printed: it can hold a remote URL with a token
  assert.doesNotMatch(r.stdout + r.stderr, /fatal|origin\.git/, r.stdout + r.stderr);
  skip(NO_SKILL, `the pipeline skill is not on origin/auto/${NO_SKILL}`);
  const differs = (p) => `the plan on origin/auto/${p} is missing or differs from origin/develop: merge sprint/demo into auto/${p} first`;
  skip(NO_PLAN, differs(NO_PLAN));
  skip(OTHER, differs(OTHER));
  skip(DONE, `the plan is done on origin/auto/${DONE} already`);
  sleepMs(300);
  assert.deepEqual(L.prompts(), [], 'no session');
});

test('--stack-on option checks: an empty value, no =, twice, or two plans exit 1 with no worktree; --help names the option', { skip: NO_JQ }, (t) => {
  const OTHER = '20261216-090700-other-notes';
  const L = stackRepo(t, { [OTHER]: plan('other notes') });
  L.pushParent();
  const refused = (args, want) => {
    const r = L.run(['--to-pr', '--trust-worktree', ...args]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(want), r.stdout + r.stderr);
    L.noRun(B);
    L.noRun(OTHER);
  };
  const needs = 'REFUSED: --stack-on needs auto/<slug> (write --stack-on=auto/<slug>)';
  refused(['--stack-on=', `${B}.md`], needs);
  refused(['--stack-on', `auto/${PARENT}`, `${B}.md`], needs);
  refused([`--stack-on=auto/${PARENT}`, `--stack-on=auto/${PARENT}`, `${B}.md`], 'REFUSED: --stack-on is given twice');
  refused([`--stack-on=auto/${PARENT}`, `${B}.md`, `${OTHER}.md`], 'REFUSED: --stack-on takes one plan, not 2.');
  const h = L.run(['--help']);
  assert.ok(h.stdout.includes('--stack-on=auto/<slug>  start the one plan from origin/auto/<slug>'), h.stdout);
  assert.ok(h.stdout.includes('before the headless session starts.'), 'the last usage line');
  sleepMs(300);
  assert.deepEqual(L.prompts(), [], 'no session');
});

// ---- --status and --cleanup ----

test('--status without plan-lanes and --cleanup: a stacked run lands on its Final base, not on develop', { skip: NO_JQ }, (t) => {
  const c = bootstrapRepo();
  cleanup(t, c.dir);
  const ON_SPRINT = '20261216-091100-stacked-landed', ON_DEV = '20261216-091200-stacked-on-develop';
  const first = commitTo(c.repo, 'refs/heads/first', { 'README.md': 'acme-api\n' });
  commitTo(c.repo, 'refs/remotes/origin/develop', { [`.plans/done/${ON_DEV}.md`]: plan('on develop') }, first);
  const onSprint = commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { [`.plans/done/${ON_SPRINT}.md`]: plan('landed') }, first);
  writeReport(c.repo, ON_SPRINT, stackedReport(ON_SPRINT));
  writeReport(c.repo, ON_DEV, stackedReport(ON_DEV));
  rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
  const env = { ...process.env, HOME: c.dir };
  let r = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env });
  const short = git(c.repo, ['log', '-1', '--format=%h', onSprint]);
  assert.match(r.stdout, new RegExp(`${ON_SPRINT} +landed in ${short}`), r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, new RegExp(`${ON_DEV} +landed in`), r.stdout);
  r = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--cleanup', ON_SPRINT], { cwd: c.repo, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(readF(c.repo, `.plans/auto-runs/${ON_SPRINT}.md`), new RegExp(`^## Status: CLEANED — shipped in ${short}, `, 'm'));
});

// ---- plan-lanes ----

test('plan-lanes: a stacked run ships by its done file on the Final base; an auto/ Base of the run itself reads as develop', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c.dir);
  const S1 = '20261216-092000-stacked-shipped', S2 = '20261216-092100-stacked-on-develop', S3 = '20261216-092200-own-base',
    S4 = '20261216-092300-bad-final-base';
  const first = commitTo(c.repo, 'refs/heads/first', { 'README.md': 'acme-api\n' });
  const dev = commitTo(c.repo, 'refs/heads/develop', { [`.plans/done/${S2}.md`]: plan('s2') }, first);
  commitTo(c.repo, 'refs/remotes/origin/develop', {}, dev);
  commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { [`.plans/done/${S1}.md`]: plan('s1') }, first);
  writePlans(c.repo, { [S1]: plan('s1'), [S2]: plan('s2'), [S3]: plan('s3'), [S4]: plan('s4') });
  writeReport(c.repo, S1, stackedReport(S1));
  writeReport(c.repo, S2, stackedReport(S2));
  writeReport(c.repo, S3, stackedReport(S3, `auto/${S3}`));
  // a Final base that is not a run base (develop or sprint/<name>) reads as develop
  writeReport(c.repo, S4, stackedReport(S4, `auto/${PARENT}`, ['- **Final base**: `staging`', '- **Stacked on**: #400']));
  const bySlug = Object.fromEntries(runLanes(c).plans.map((p) => [p.slug, p]));
  assert.equal(bySlug[S1].base, 'sprint/demo');
  assert.equal(bySlug[S1].runState, 'shipped');
  assert.equal(bySlug[S2].base, 'sprint/demo');
  assert.notEqual(bySlug[S2].runState, 'shipped', 'the done file is only on develop');
  assert.equal(bySlug[S3].base, 'develop');
  assert.equal(bySlug[S4].base, 'develop');
});

// ---- the rendered skill texts ----

test('rendered skills: the Stacked on paragraph after the changelog marker, the final base of the batched suite, and auto/ in the decision sheet', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const para = '(#<n>): merge #<n> first. Until then, this diff also shows the change of #<n>.';
    const cond = 'only when the report has a `- **Stacked on**:` line and its `- **Base**:` value starts with `auto/`';
    const ship = skillOf(repo, 'skill-5-ship');
    const line = ship.split('\n').find((l) => l.includes(para));
    assert.ok(line && line.includes(cond), 'skill-5-ship Step 5 paragraph');
    // a run reads the report lines; only the interactive case asks GitHub for the parent PR number
    assert.ok(line.includes('In a run, `<base>` and `<n>` come from the report lines (`- **Base**:`, `- **Stacked on**:`), with no GitHub call'), line);
    assert.ok(line.includes('interactive, `<base>` is the `auto/` branch and `<n>` its open PR (`gh pr view <base> --json number`)'), line);
    const marker = ship.indexOf('<!-- changelog-entry: changelog.d/<file> -->');
    if (marker >= 0) assert.ok(ship.indexOf(line) > marker, 'the paragraph comes after the changelog-entry marker');
    assert.ok(ship.includes('In a stacked run (the report has a `- **Final base**:` line), the batch of the first exception runs on the tip of the final base, after this PR merges there.'));
    assert.ok(ship.includes('In a stacked run (the report has a `- **Final base**:` line), `--base` here is that final base, not `<base>`: the PR of a stacked run always goes to the final base.'),
      'skill-5-ship Step 6: the PR base of a stacked run');
    // Step 1 checks the stacked base before the preflight; Step 2 checks again after a failed fetch
    const stacked = ship.indexOf('**Stacked base.** Unattended, when the report has a `- **Final base**:` line, first run `node .claude/scripts/ship.mjs base --report <report>`');
    assert.ok(stacked >= 0 && stacked < ship.indexOf('Unattended: one call `node .claude/scripts/ship.mjs preflight'), 'skill-5-ship Step 1 Stacked base');
    assert.ok(ship.includes('when `ship.mjs merge` fails with `fetch failed` and `<base>` starts with `auto/`, run `ship.mjs base` once more first'), 'skill-5-ship Step 2 retry');
    const psf = readF(repo, '.claude/skills/skill-auto-pipeline/phase-ship-finish.md');
    assert.ok(psf.includes('Ship can change `<base>` (its Stacked base check, Step 1)'), 'phase-ship-finish item 7');
    const finish = psf.split('\n').find((l) => l.startsWith('7.6.'));
    assert.ok(finish && finish.indexOf('ship.mjs base --report <report>') < finish.indexOf('skill-6-finish/SKILL.md'), 'phase-ship-finish item 7.6');
    const pdc = readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
    const pline = pdc.split('\n').find((l) => l.includes(para));
    assert.ok(pline && pline.includes(cond) && pline.includes('after the changelog-entry marker line'), 'phase-document-commit paragraph');
    assert.ok(!pline.includes('gh '), pline);
    assert.ok(pdc.includes('In a stacked run (the report has a `- **Final base**:` line), the base of the gh pr create line is that final base.'),
      'phase-document-commit hand-off: the PR base of a stacked run');
    const us = readF(repo, '.claude/skills/skill-auto-pipeline/unit-suite.md');
    assert.ok(us.includes('In a stacked run (the report has a `- **Final base**:` line), `<base>` in this item is that final base, and the Verification row ends with `after this PR merges there`.'));
    for (const [name, text] of [['skill-5-ship', ship], ['phase-document-commit.md', pdc], ['unit-suite.md', us]]) {
      assert.ok(!text.includes('this PR moves to') && !text.includes('PR moves there'), name + ' has no old "moves" text');
    }
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes('A bare `<base>` that starts with `sprint/` becomes `origin/<base>`'));
    assert.ok(sheet.includes('A bare `<base>` that starts with `auto/` becomes `origin/<base>` too'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
