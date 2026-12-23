// Tests for skills/bootstrap-project: the plan's `- **Base**:` line is the base of its run (the worktree,
// the review, the PR rules, the report, plan-lanes). The shared helpers are in bootstrap-project-helpers.mjs.
// Made-up data only (acme-api, Ana Example, sprint/demo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, renameSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { readF, skillOf, bootstrapRepo, pipelineBash, NO_JQ, chainSetup, runLanes, writePlans, sleepMs, GIT_ID, CHAIN_SLUG,
  runGit, commitTo, launchRepo, testPlan, testReport } from './bootstrap-project-helpers.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cleanup = (t, dir) => t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const git = runGit, plan = testPlan, report = testReport;
const writeReport = (repo, slug, base) => {
  mkdirSync(path.join(repo, '.plans/auto-runs'), { recursive: true });
  writeFileSync(path.join(repo, '.plans/auto-runs', `${slug}.md`), report(slug, base));
};

const SETTINGS_FNS = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings'];
const prRules = (b) => [`Bash(git fetch origin ${b})`, `Bash(git merge --no-edit origin/${b})`, `Bash(node .claude/scripts/ship.mjs merge --report * --base ${b})`];

// ---- plan_base_line ----

test('plan_base_line: prints =<value> per header Base line, strips backticks and spaces, ignores lines after the first ## heading', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const run = (text) => {
      const r = pipelineBash(repo, ['plan_base_line'], 'printf %s "$PLAN" | plan_base_line', { PLAN: text });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    assert.equal(run(plan('x', ['- **Base**: sprint/demo'])), '=sprint/demo\n');
    assert.equal(run(plan('x', ['* **Base**: sprint/demo'])), '=sprint/demo\n');
    assert.equal(run(plan('x', ['  - **Base**: sprint/demo'])), '=sprint/demo\n');
    // no space after the dash: plan-lanes field() and the dashboard planBase() read it too
    assert.equal(run(plan('x', ['-**Base**: sprint/demo'])), '=sprint/demo\n');
    assert.equal(run(plan('x', ['- **Base**: `develop`'])), '=develop\n');
    assert.equal(run(plan('x', ['- **Base**: develop  '])), '=develop\n');
    assert.equal(run(plan('x')), '');
    assert.equal(run(plan('x', ['- **Base**:'])), '=\n');
    assert.equal(run(plan('x', ['- **Base**: develop later'])), '=develop later\n');
    assert.equal(run(plan('x', ['- **Base**: develop', '- **Base**: sprint/demo'])), '=develop\n=sprint/demo\n');
    assert.equal(run(`${plan('x')}\n- **Base**: staging\n`), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- run_base_of and base_problem ----

test('run_base_of: develop or sprint/<name> is ok; no line gives develop; anything else, or two different values, is bad', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const cases = {
      none: [[], 'ok develop'],
      dev: [['- **Base**: develop'], 'ok develop'],
      sprint: [['- **Base**: sprint/demo'], 'ok sprint/demo'],
      empty: [['- **Base**:'], 'bad Base "" is not develop or sprint/<name>'],
      later: [['- **Base**: develop later'], 'bad Base "develop later" is not develop or sprint/<name>'],
      dash: [['- **Base**: -x'], 'bad Base "-x" is not develop or sprint/<name>'],
      staging: [['- **Base**: staging'], 'bad Base "staging" is not develop or sprint/<name>'],
      main: [['- **Base**: main'], 'bad Base "main" is not develop or sprint/<name>'],
      upper: [['- **Base**: sprint/Demo'], 'bad Base "sprint/Demo" is not develop or sprint/<name>'],
      bare: [['- **Base**: sprint/'], 'bad Base "sprint/" is not develop or sprint/<name>'],
      nested: [['- **Base**: sprint/a/b'], 'bad Base "sprint/a/b" is not develop or sprint/<name>'],
      two: [['- **Base**: develop', '- **Base**: sprint/demo'], 'bad Base "sprint/demo" is not develop or sprint/<name>'],
      same: [['- **Base**: sprint/demo', '- **Base**: `sprint/demo`'], 'ok sprint/demo'],
    };
    const files = Object.fromEntries(Object.entries(cases).map(([k, [h]]) => [`.plans/${k}.md`, plan(k, h)]));
    commitTo(repo, 'refs/remotes/origin/develop', files);
    for (const [k, [, want]] of Object.entries(cases)) {
      const r = pipelineBash(repo, ['plan_base_line', 'base_problem', 'run_base_of'],
        'REPO="$TEST_REPO"; BASE_REF=origin/develop; run_base_of "$PLAN_NAME"', { TEST_REPO: repo, PLAN_NAME: `${k}.md` });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, `${want}\n`, k);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('base_problem: the Bash sprint-name pattern is the pattern of SPRINT_NAME_RE of the plans dashboard', async () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const { SPRINT_NAME_RE } = await import(path.join(ROOT, 'apps/dashboard/features/sprints/sprints.mjs'));
    const fn = readF(repo, '.claude/scripts/auto-pipeline.sh').match(/^base_problem\(\) \{[\s\S]*?^\}/m)[0];
    const bash = fn.match(/grep -Eq '([^']+)'/)[1];
    assert.equal(bash, `^sprint/${SPRINT_NAME_RE.source.slice(1)}`);
    // plan-lanes.mjs (a template for other repos) has its own copy of the same rule
    const lanes = readF(repo, '.claude/scripts/plan-lanes.mjs').match(/const isRunBase = .*?\/(\^sprint\\\/[^/]+)\/\.test/)[1];
    assert.equal(lanes.replace('\\/', '/'), bash);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- report_base ----

test('report_base: the value of the report Base line without backticks; nothing for an old report', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(dir, 'r.md');
    const call = () => {
      const r = pipelineBash(repo, ['report_base'], 'report_base "$F"', { F: f });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    writeFileSync(f, report('20261201-090000-x', 'sprint/demo'));
    assert.equal(call(), 'sprint/demo\n');
    writeFileSync(f, report('20261201-090000-x', null));
    assert.equal(call(), '');
    // a missing report gives nothing and no failure
    rmSync(f);
    assert.equal(call().trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- write_run_settings ----

test('write_run_settings pr: RUN_BASE goes into the fetch, merge and ship-merge rules; empty RUN_BASE keeps develop', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const out = path.join(dir, 's.json');
    const allow = (runBase) => {
      const r = pipelineBash(repo, SETTINGS_FNS, 'REPO="$TEST_REPO"; write_run_settings "$OUT" pr "$REPO" x',
        { OUT: out, TEST_REPO: repo, DASH_LOCAL_REPOS: '', RUN_BASE: runBase });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(out, 'utf8')).permissions.allow;
    };
    const sprint = allow('sprint/demo');
    for (const rule of prRules('sprint/demo')) assert.ok(sprint.includes(rule), rule);
    for (const rule of prRules('develop')) assert.ok(!sprint.includes(rule), rule);
    const dev = allow('');
    for (const rule of prRules('develop')) assert.ok(dev.includes(rule), rule);
    assert.ok(!dev.some((x) => x.includes('sprint/')), dev.join('\n'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('auto-pipeline.sh: RUN_BASE is cleared before the first subcommand, so an exported RUN_BASE never reaches the preflight settings', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const sh = readF(repo, '.claude/scripts/auto-pipeline.sh');
    const clear = sh.search(/^RUN_BASE=""$/m);
    assert.ok(clear > 0, 'a top-level RUN_BASE="" line');
    // the main flow starts at the first top-level `case "${1:-}" in`; every subcommand comes after it
    const main = sh.search(/^case "\$\{1:-\}" in$/m);
    assert.ok(main > clear, 'the clear comes before the main flow');
    const preflight = sh.indexOf('write_run_settings "$RUNS_DIR/.preflight-settings.json"');
    assert.ok(preflight > clear, 'the clear comes before the preflight settings');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- --chat-rules ----

test('--chat-rules: the report Base sets the PR rules; a bad Base exits 1 with no rule; an old report keeps develop', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const slug = '20261201-090000-invoice-filter';
    const tmp = path.join(dir, 'tmp');
    mkdirSync(tmp);
    const call = (base) => {
      writeReport(repo, slug, base);
      return spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--chat-rules', slug],
        { cwd: repo, encoding: 'utf8', env: { ...process.env, DASH_LOCAL_REPOS: '', TMPDIR: tmp, HOME: dir } });
    };
    let r = call('sprint/demo');
    assert.equal(r.status, 0, r.stderr);
    for (const rule of prRules('sprint/demo')) assert.ok(r.stdout.split('\n').includes(rule), rule);
    assert.ok(!r.stdout.includes('origin/develop'), r.stdout);
    r = call('staging');
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Base "staging" is not develop or sprint\/<name>/);
    assert.deepEqual(readdirSync(tmp), [], 'no temp file');
    // an empty Base value is not a missing line: it stops, it does not fall back to develop
    r = call('');
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Base "" is not develop or sprint\/<name>/);
    r = call(null);
    assert.equal(r.status, 0, r.stderr);
    for (const rule of prRules('develop')) assert.ok(r.stdout.split('\n').includes(rule), rule);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- the rendered skill texts ----

test('rendered skills: verify takes --base, the phase files compare with origin/<base>, decision-sheet and changelog-entry read a sprint base', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const verify = skillOf(repo, 'skill-4-verify');
    assert.match(verify, /^argument-hint: ".*\[--base <ref>\]/m);
    assert.ok(verify.includes('`--base <ref>` (default `develop`): the ref the change is compared with.'));
    assert.doesNotMatch(verify, /develop\.\.\.HEAD/);
    assert.ok(verify.includes('`git diff --name-only <base>...HEAD`'));
    const exec = verify.split('\n').find((l) => l.includes(' exec --sandbox') && l.includes('test-review'));
    assert.ok(exec, 'the Codex test-review exec line');
    assert.ok(exec.includes('--base <base>'), exec);
    const pv = readF(repo, '.claude/skills/skill-auto-pipeline/phase-verify.md');
    assert.ok(pv.includes('invoke `/skill-4-verify <plan-file> --unattended --base origin/<base>`'));
    const bareRange = /(?<!origin\/)<base>\.\.HEAD/;
    const pdc = readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md');
    assert.ok(pdc.includes('git log --format=%s origin/<base>..HEAD'));
    assert.doesNotMatch(pdc, bareRange);
    // unit-suite.md names no bare range without the decision-sheet module either
    const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
    try {
      assert.doesNotMatch(readF(noSheet.repo, '.claude/skills/skill-auto-pipeline/unit-suite.md'), bareRange);
    } finally { rmSync(noSheet.dir, { recursive: true, force: true }); }
    assert.doesNotMatch(readF(repo, '.claude/skills/skill-auto-pipeline/unit-suite.md'), bareRange);
    assert.ok(readF(repo, '.claude/skills/skill-auto-pipeline/phase-document-commit.md').includes('follow it with `--base origin/<base> --plan'));
    const sheet = skillOf(repo, 'decision-sheet');
    assert.ok(sheet.includes('A bare `<base>` that starts with `sprint/` becomes `origin/<base>`'));
    const cl = skillOf(repo, 'changelog-entry');
    assert.ok(cl.includes('`<base ref>` is `origin/<base>` when a pipeline run follows this skill (its `--base`), else `origin/develop`.'));
    for (const l of ['git diff --stat <base ref>...HEAD', 'git diff --name-only --diff-filter=A <base ref>...HEAD -- changelog.d', 'from the version on `<base ref>`', 'git diff <base ref>...HEAD --']) {
      assert.ok(cl.includes(l), l);
    }
    assert.doesNotMatch(cl, /origin\/develop\.\.\.HEAD/);
    assert.doesNotMatch(cl, /version on `origin\/develop`/);
    const t3 = skillOf(repo, 'skill-3-test');
    assert.ok(t3.includes('`git diff --name-only <base ref>...HEAD` (`<base ref>` is `origin/<base>` when `--base` is given, else `develop`)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- codex_step ----

const IMPL_DONE = ['## Result: done', '## Summary', '- notes.txt changed', '## Steps', '- Step 1: done — change the notes',
  '## Open questions', 'none', '## Lint', 'not available yet'].join('\n');
const TEST_DONE = ['## Result: done', '## Summary', '- 2 test files written', '## Test runs', '- plan tests: 1 test files, 3 passed', '## Lint', 'not available yet'].join('\n');
const CODEX_ENV = { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '',
  FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;;', FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE };

for (const [runBase, want] of [['sprint/demo', 'sprint/demo'], ['', 'develop']]) {
  test(`codex_step: RUN_BASE=${runBase || '(empty)'} → the Codex prompt says Base: ${want}. and finish gets --base origin/${want}`, { skip: NO_JQ }, (t) => {
    const s = chainSetup({ git: true });
    cleanup(t, s.dir);
    git(s.main, ['update-ref', 'refs/remotes/origin/sprint/demo', 'HEAD']);
    // a wrapper codex-step.mjs records its argv, then runs the real one (same folder: its imports still work)
    const scripts = path.join(s.repo, '.claude/scripts'), argvRec = path.join(s.dir, 'step-argv');
    renameSync(path.join(scripts, 'codex-step.mjs'), path.join(scripts, 'codex-step-real.mjs'));
    writeFileSync(path.join(scripts, 'codex-step.mjs'), `import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
appendFileSync(${JSON.stringify(argvRec)}, process.argv.slice(2).join(' ') + '\\n');
const r = spawnSync(process.execPath, [${JSON.stringify(path.join(scripts, 'codex-step-real.mjs'))}, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
`);
    const r = s.run({ mode: 'verify', codexFirst: 'implement', env: { ...CODEX_ENV, RUN_BASE: runBase } });
    const prompts = r.codex.filter((l) => l.startsWith('ARG Use the pipeline-'));
    assert.ok(prompts.length >= 1, r.codex.join('\n'));
    for (const p of prompts) assert.ok(p.includes(`Plan: .plans/${CHAIN_SLUG}.md. Base: ${want}.`), p);
    const finishes = readFileSync(argvRec, 'utf8').split('\n').filter((l) => l.startsWith('finish '));
    assert.ok(finishes.length >= 1, readFileSync(argvRec, 'utf8'));
    for (const f of finishes) assert.ok(f.includes(` --base origin/${want} `), f);
    // the scoped gate after the Codex test session gets the run base too, and passes it to the scope
    const gates = readFileSync(argvRec, 'utf8').split('\n').filter((l) => l.startsWith('gate '));
    assert.equal(gates.length, 1, readFileSync(argvRec, 'utf8'));
    assert.ok(gates[0].includes(` --base origin/${want} `), gates[0]);
    assert.ok(r.suite.includes(`MARK scope full --base origin/${want}`), r.suite.join('\n'));
  });
}

// ---- --status and --cleanup read the report base ----

test('--status without plan-lanes: a sprint run landed on origin/sprint/demo; a bad report Base reads as develop and does not stop', { skip: NO_JQ }, (t) => {
  const c = bootstrapRepo();
  cleanup(t, c.dir);
  const sprintSlug = '20261201-090000-sprint-notes', oddSlug = '20261201-090100-odd-notes';
  const onSprint = commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { [`.plans/done/${sprintSlug}.md`]: plan('sprint notes') });
  const onDev = commitTo(c.repo, 'refs/remotes/origin/develop', { [`.plans/done/${oddSlug}.md`]: plan('odd notes') });
  writeReport(c.repo, sprintSlug, 'sprint/demo');
  writeReport(c.repo, oddSlug, '-x');
  rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
  const r = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
  const short = (h) => git(c.repo, ['log', '-1', '--format=%h', h]);
  assert.match(r.stdout, new RegExp(`${sprintSlug} +landed in ${short(onSprint)}`), r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`${oddSlug} +landed in ${short(onDev)}`), r.stdout + r.stderr);
});

test('--cleanup: a bad report Base reads as origin/develop, and the run is stamped CLEANED with its landing commit', () => {
  const c = bootstrapRepo();
  try {
    const slug = '20261201-090100-odd-notes';
    const onDev = commitTo(c.repo, 'refs/remotes/origin/develop', { [`.plans/done/${slug}.md`]: plan('odd notes') });
    writeReport(c.repo, slug, '-x');
    const r = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--cleanup', slug], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const short = git(c.repo, ['log', '-1', '--format=%h', onDev]);
    assert.match(readF(c.repo, `.plans/auto-runs/${slug}.md`), new RegExp(`^## Status: CLEANED — shipped in ${short}, `, 'm'));
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('--cleanup: a sprint run is stamped CLEANED with its landing commit on origin/sprint/demo', () => {
  const c = bootstrapRepo();
  try {
    const slug = '20261201-090000-sprint-notes';
    commitTo(c.repo, 'refs/remotes/origin/develop', { 'README.md': 'acme-api\n' });
    const onSprint = commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { [`.plans/done/${slug}.md`]: plan('sprint notes') });
    writeReport(c.repo, slug, 'sprint/demo');
    const r = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--cleanup', slug], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const short = git(c.repo, ['log', '-1', '--format=%h', onSprint]);
    assert.match(readF(c.repo, `.plans/auto-runs/${slug}.md`), new RegExp(`^## Status: CLEANED — shipped in ${short}, `, 'm'));
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

// ---- plan-lanes ----

test('plan-lanes: a done file on origin/sprint/demo ships a sprint run (by the header or the report), never a run of another base', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c.dir);
  const S1 = '20261201-090000-sprint-header', S2 = '20261201-090100-sprint-report', S3 = '20261201-090200-sprint-on-develop',
    S4 = '20261201-090300-develop-on-sprint', S5 = '20261201-090400-old-report', S6 = '20261201-090500-sprint-gone',
    S7 = '20261201-090600-free-text-base';
  // develop and sprint/demo share a first commit; each has its own done files on top
  const first = commitTo(c.repo, 'refs/heads/first', { 'README.md': 'acme-api\n' });
  const dev = commitTo(c.repo, 'refs/heads/develop', { [`.plans/done/${S3}.md`]: plan('s3'), [`.plans/done/${S6}.md`]: plan('s6'),
    [`.plans/done/${S7}.md`]: plan('s7') }, first);
  commitTo(c.repo, 'refs/remotes/origin/develop', {}, dev);
  commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { [`.plans/done/${S1}.md`]: plan('s1'), [`.plans/done/${S2}.md`]: plan('s2'),
    [`.plans/done/${S4}.md`]: plan('s4') }, first);
  writePlans(c.repo, {
    [S1]: plan('s1', ['- **Base**: sprint/demo']),
    [S2]: plan('s2', ['- **Base**: develop']),
    [S3]: plan('s3', ['- **Base**: sprint/demo']),
    [S4]: plan('s4'),
    [S5]: plan('s5', ['- **Base**: sprint/demo']),
    [S6]: plan('s6', ['- **Base**: sprint/gone']),
    [S7]: plan('s7', ['- **Base**: develop (stacked on the notes plan)']),
  });
  writeReport(c.repo, S2, 'sprint/demo');
  writeReport(c.repo, S3, 'sprint/demo');
  writeReport(c.repo, S4, 'develop');
  writeReport(c.repo, S5, null);
  writeReport(c.repo, S6, 'sprint/gone');
  const out = runLanes(c);
  const bySlug = Object.fromEntries(out.plans.map((p) => [p.slug, p]));
  assert.equal(bySlug[S1].runState, 'shipped', 'the header names sprint/demo');
  assert.equal(bySlug[S1].base, 'sprint/demo');
  assert.equal(bySlug[S2].runState, 'shipped', 'the report wins over the header');
  assert.equal(bySlug[S2].base, 'sprint/demo');
  assert.notEqual(bySlug[S3].runState, 'shipped', 'a sprint run with its done file only on develop');
  assert.notEqual(bySlug[S4].runState, 'shipped', 'a develop run with its done file only on sprint/demo');
  assert.equal(bySlug[S5].base, 'develop', 'an old report with no Base line means develop');
  assert.equal(bySlug[S6].base, 'sprint/gone');
  assert.equal(bySlug[S6].runState, 'shipped', 'a sprint branch that is gone (merged back, pruned): the done file on develop counts');
  assert.equal(bySlug[S7].base, 'develop', 'a free-text header Base that is not a run base means develop');
  assert.equal(bySlug[S7].runState, 'shipped', 'its done file on develop counts');
  assert.equal(git(c.repo, ['branch', '--list', 'sprint/demo']), '', 'no local sprint/demo');
});

test('plan-lanes: a sprint run with no local sprint branch compares its branch with origin/sprint/demo (merged, cherry, landing commit and held files)', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c.dir);
  const C = '20261201-091000-sprint-commits', M = '20261201-091100-sprint-merged', S = '20261201-091200-sprint-picked',
    Q = '20261201-091300-next-notes';
  // develop and sprint/demo share a first commit; develop has its own file, so a compare with develop gives other results
  const first = commitTo(c.repo, 'refs/heads/first', { 'README.md': 'acme-api\n' });
  const dev = commitTo(c.repo, 'refs/heads/develop', { 'src/dev.ts': 'dev\n' }, first);
  commitTo(c.repo, 'refs/remotes/origin/develop', {}, dev);
  const s1 = commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { 'src/sprint.ts': 'sprint work of Ana Example\n' }, first);
  const s2 = commitTo(c.repo, 'refs/remotes/origin/sprint/demo', { 'src/s.ts': 's\n' }, s1);
  // C: one commit of its own on top of the sprint; M: the sprint tip, nothing of its own;
  // S: the same change as the sprint's last commit, made on the first commit (a cherry-pick)
  commitTo(c.repo, `refs/heads/auto/${C}`, { 'src/c.ts': 'c\n' }, s2);
  git(c.repo, ['update-ref', `refs/heads/auto/${M}`, s2]);
  commitTo(c.repo, `refs/heads/auto/${S}`, { 'src/s.ts': 's\n' }, first);
  writePlans(c.repo, {
    [C]: plan('c'), [M]: plan('m'), [S]: plan('s'),
    [Q]: [plan('next'), 'Change `src/c.ts` and `src/sprint.ts`.', ''].join('\n'),
  });
  for (const s of [C, M, S]) writeReport(c.repo, s, 'sprint/demo');
  const out = runLanes(c);
  const bySlug = Object.fromEntries(out.plans.map((p) => [p.slug, p]));
  assert.equal(git(c.repo, ['branch', '--list', 'sprint/demo']), '', 'no local sprint/demo');
  // git cherry origin/sprint/demo: one own commit → in flight
  assert.equal(bySlug[C].runState, 'in-flight');
  // git branch --merged origin/sprint/demo: no own commit → not in flight (develop lacks the sprint commits)
  assert.notEqual(bySlug[M].runState, 'in-flight');
  // every commit has an equal on origin/sprint/demo → shipped, landing commit = the sprint tip
  assert.equal(bySlug[S].runState, 'shipped');
  assert.equal(bySlug[S].shippedCommit, git(c.repo, ['log', '-1', '--format=%h', s2]));
  // git diff origin/sprint/demo...<branch>: C holds only its own file, not the sprint's file
  const held = bySlug[Q].blockedByActiveRun.find((b) => b.slug === C);
  assert.ok(held, JSON.stringify(bySlug[Q].blockedByActiveRun));
  assert.deepEqual(held.files, ['src/c.ts']);
  assert.deepEqual(held.sources, { committed: 1 });
});

// ---- end to end: full launches of the rendered auto-pipeline.sh ----

const SPRINT = '20261201-090000-sprint-notes', PLAIN = '20261201-090100-plain-notes';

test('launcher saves review engines on start, restores them on a hand resume, and cleanup removes them', { skip: NO_JQ }, (t) => {
  const slug = '20261201-091000-engine-notes';
  const L = launchRepo({ [slug]: plan('engine notes') });
  cleanup(t, L.dir);
  const engines = path.join(L.runs, `${slug}-engines.env`);
  let r = L.run(['--to-pr', '--trust-worktree', `${slug}.md`], {
    AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-lean', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'sprint demo',
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(1);
  assert.equal(readFileSync(engines, 'utf8'), 'AUTO_PIPELINE_ENGINE_CODE_REVIEW=claude-lean\nAUTO_PIPELINE_ENGINE_TEST_REVIEW=codex\nAUTO_PIPELINE_ENGINE_NOTE=sprint demo\n');
  assert.match(L.prompts()[0], /--code-review-engine=claude-lean --test-review-engine=codex/);
  r = L.run(['--resume', slug, '--to-pr']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(2);
  assert.match(L.prompts()[1], /--code-review-engine=claude-lean --test-review-engine=codex/);
  assert.match(readFileSync(path.join(L.runs, `${slug}.md`), 'utf8'), /sprint demo; restored from the last start/);
  r = L.run(['--cleanup', slug]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(existsSync(engines), false);
});

// #427: a run that stopped before its test step; the resume has no engine environment
for (const [why, onCodex] of [['quota or rate limit', true], ['tests failed: test/a.test.mjs', false]]) {
  test(`launcher: a hand resume after "${why}" starts the test step on ${onCodex ? 'Codex' : 'Claude'}`, { skip: NO_JQ }, (t) => {
    const slug = '20261201-091100-resume-notes';
    const L = launchRepo({ [slug]: plan('resume notes') }, { codex: true });
    cleanup(t, L.dir);
    const report = path.join(L.runs, `${slug}.md`), handoff = path.join(L.runs, `${slug}-handoff.md`);
    let r = L.run(['--to-pr', '--trust-worktree', `${slug}.md`], { AUTO_PIPELINE_FRESH_SESSIONS: '1', AUTO_PIPELINE_ENGINE_TEST: 'codex' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    L.waitSessions(1);
    assert.equal(existsSync(L.codexRec), false, 'the launch starts implement on Claude');
    writeFileSync(report, readFileSync(report, 'utf8') + '- 10:00:00 — handoff: written; Test starts in a new session\n'
      + `- 10:30:00 — test engine: codex → claude (${why})\n`);
    writeFileSync(handoff, '# Handoff\n');
    r = L.run(['--resume', slug, '--to-pr'], { AUTO_PIPELINE_FRESH_SESSIONS: '1' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    L.waitSessions(2);
    const out = readFileSync(report, 'utf8');
    const resumed = out.slice(out.indexOf('resume requested'));
    assert.match(resumed, /restored from the last start/);
    const calls = existsSync(L.codexRec) ? readFileSync(L.codexRec, 'utf8').split('\n') : [];
    assert.equal(calls.filter((l) => l === 'CODEX').length, onCodex ? 1 : 0, calls.join('\n'));
    if (onCodex) {
      assert.ok(calls.some((l) => l.startsWith('ARG Use the pipeline-test skill') && l.includes('An earlier session of this step stopped')), calls.join('\n'));
      assert.ok(resumed.indexOf('restored from the last start') < resumed.indexOf('codex test: started'), resumed);
      // the fake codex writes no result block: the step falls back to a Claude test session.
      // The launcher prints the real path of the repo (macOS: /private/var for /var)
      assert.ok(L.prompts()[1].includes(` --start-at=test --handoff=${realpathSync(handoff)}`), L.prompts()[1]);
    } else {
      assert.ok(resumed.includes(`test engine: claude (codex fell back before: ${why})`), resumed);
      assert.ok(L.prompts()[1].includes(' --resume — RESUME MODE'), L.prompts()[1]);
    }
  });
}

// a run with no chain (the fast lane, or fresh sessions off) stays on Claude and gets no engine line; the first case is
// the same resume with a chain, so the other two cannot pass for another reason
for (const [name, fast, fresh, onCodex] of [['fresh sessions', false, '1', true], ['the fast lane', true, '1', false], ['fresh sessions off', false, '0', false]]) {
  test(`launcher: a hand resume of the implement step with ${name} runs on ${onCodex ? 'Codex' : 'Claude'}`, { skip: NO_JQ }, (t) => {
    const slug = '20261201-091200-lane-notes';
    const L = launchRepo({ [slug]: plan('lane notes') }, { codex: true });
    cleanup(t, L.dir);
    const report = path.join(L.runs, `${slug}.md`);
    let r = L.run(['--to-pr', '--trust-worktree', `${slug}.md`], { AUTO_PIPELINE_FRESH_SESSIONS: fresh });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    L.waitSessions(1);
    if (fast) {
      const text = readFileSync(report, 'utf8');
      assert.match(text, /^- \*\*Lane\*\*: .*$/m);
      writeFileSync(report, text.replace(/^- \*\*Lane\*\*: .*$/m, '- **Lane**: fast'));
    }
    r = L.run(['--resume', slug, '--to-pr'], { AUTO_PIPELINE_FRESH_SESSIONS: fresh, AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    L.waitSessions(2);
    const out = readFileSync(report, 'utf8');
    const calls = existsSync(L.codexRec) ? readFileSync(L.codexRec, 'utf8').split('\n') : [];
    assert.equal(calls.filter((l) => l === 'CODEX').length, onCodex ? 1 : 0, calls.join('\n') + out);
    if (!onCodex) {
      assert.ok(!out.includes('engine: claude ('), out);
      assert.ok(L.prompts()[1].includes(`${fast ? ' --fast' : ''} --resume — RESUME MODE`), L.prompts()[1]);
    }
  });
}

test('launch: a sprint plan runs from origin/sprint/demo, the next plan of the call from origin/develop; resume keeps the report base', { skip: NO_JQ }, (t) => {
  const L = launchRepo({ [SPRINT]: plan('sprint notes', ['- **Base**: sprint/demo']), [PLAIN]: plan('plain notes') });
  cleanup(t, L.dir);
  L.pushSprint();
  let r = L.run(['--to-pr', '--trust-worktree', `${SPRINT}.md`, `${PLAIN}.md`]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(2);
  // the sprint run
  assert.equal(git(L.wtOf(SPRINT), ['rev-parse', 'HEAD']), git(L.repo, ['rev-parse', 'origin/sprint/demo']));
  assert.ok(existsSync(path.join(L.wtOf(SPRINT), 'sprint.txt')));
  assert.match(readFileSync(path.join(L.runs, `${SPRINT}.md`), 'utf8'), /^- \*\*Base\*\*: `sprint\/demo`$/m);
  // a launch without --stack-on writes no stacked lines (else the PR body names a parent PR that does not exist)
  assert.doesNotMatch(readFileSync(path.join(L.runs, `${SPRINT}.md`), 'utf8'), /^- \*\*(Final base|Stacked on)\*\*:/m);
  // the two session chains run at the same time, so their record lines can come in either order
  const byPlan = (slug) => L.prompts().find((p) => p.startsWith(`/skill-auto-pipeline ${slug}.md `)) || '';
  const p1 = byPlan(SPRINT), p2 = byPlan(PLAIN);
  assert.ok(p1.startsWith(`/skill-auto-pipeline ${SPRINT}.md `) && p1.includes(' --base=sprint/demo'), p1);
  assert.ok(L.settings(SPRINT).includes('Bash(git merge --no-edit origin/sprint/demo)'));
  // the plain run: RUN_BASE is set again on its pass
  assert.equal(git(L.wtOf(PLAIN), ['rev-parse', 'HEAD']), git(L.repo, ['rev-parse', 'origin/develop']));
  assert.match(readFileSync(path.join(L.runs, `${PLAIN}.md`), 'utf8'), /^- \*\*Base\*\*: `develop`$/m);
  assert.doesNotMatch(readFileSync(path.join(L.runs, `${PLAIN}.md`), 'utf8'), /^- \*\*(Final base|Stacked on)\*\*:/m);
  assert.ok(p2.startsWith(`/skill-auto-pipeline ${PLAIN}.md `) && p2.includes(' --base=develop'), p2);
  assert.ok(L.settings(PLAIN).includes('Bash(git merge --no-edit origin/develop)'));
  assert.ok(!L.settings(PLAIN).some((x) => x.includes('sprint/demo')), L.settings(PLAIN).join('\n'));
  // resume: the plan header now says develop, the report still says sprint/demo → the report wins
  writeFileSync(path.join(L.repo, '.plans', `${SPRINT}.md`), plan('sprint notes', ['- **Base**: develop']));
  r = L.run(['--resume', SPRINT, '--to-pr']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  L.waitSessions(3);
  assert.ok(L.prompts()[2].includes(' --base=sprint/demo '), L.prompts()[2]);
  assert.ok(L.settings(SPRINT).includes('Bash(git merge --no-edit origin/sprint/demo)'));
  assert.ok(!L.settings(SPRINT).includes('Bash(git merge --no-edit origin/develop)'));
  // a report Base that is not a run base stops the resume, with no session
  const rp = path.join(L.runs, `${SPRINT}.md`);
  writeFileSync(rp, readFileSync(rp, 'utf8').replace('- **Base**: `sprint/demo`', '- **Base**: `staging`'));
  r = L.run(['--resume', SPRINT, '--to-pr']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /The report's Base "staging" is not develop or sprint\/<name>/);
  // an empty report Base stops the resume too: it is not an old report with no Base line
  writeFileSync(rp, readFileSync(rp, 'utf8').replace('- **Base**: `staging`', '- **Base**:'));
  r = L.run(['--resume', SPRINT, '--to-pr']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /The report's Base "" is not develop or sprint\/<name>/);
  sleepMs(300);
  assert.equal(L.prompts().length, 3, 'no new session');
});

test('launch: a sprint plan that is not on sprint/demo, is done there, has no pipeline skill there, or names a bad base is skipped with no worktree and no branch', { skip: NO_JQ }, (t) => {
  const ONLY_DEV = '20261201-090200-only-develop', DONE = '20261201-090300-done-on-sprint', BAD = '20261201-090400-staging-notes',
    NO_SKILL = '20261201-090600-no-skill-notes';
  const L = launchRepo({ [DONE]: plan('done', ['- **Base**: sprint/demo']), [BAD]: plan('bad', ['- **Base**: staging']),
    [NO_SKILL]: plan('no skill', ['- **Base**: sprint/noskill']) });
  cleanup(t, L.dir);
  L.pushSprint({ [`.plans/done/${DONE}.md`]: plan('done', ['- **Base**: sprint/demo']) });
  // sprint/noskill holds the plan, but not the pipeline skill
  git(L.repo, ['checkout', '-q', '-b', 'sprint/noskill']);
  git(L.repo, ['rm', '-q', '.claude/skills/skill-auto-pipeline/SKILL.md']);
  git(L.repo, [...GIT_ID, 'commit', '-q', '-m', 'no pipeline skill']);
  git(L.repo, ['push', '-q', 'origin', 'sprint/noskill']);
  git(L.repo, ['checkout', '-q', 'develop']);
  git(L.repo, ['branch', '-q', '-D', 'sprint/noskill']);
  L.commitPlans({ [ONLY_DEV]: plan('only develop', ['- **Base**: sprint/demo']) });
  const r = L.run(['--to-pr', '--trust-worktree', `${ONLY_DEV}.md`, `${DONE}.md`, `${BAD}.md`, `${NO_SKILL}.md`]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes(`SKIP: ${ONLY_DEV} — the plan on origin/sprint/demo is missing or differs from origin/develop: push the same plan to both`), r.stdout);
  assert.ok(r.stdout.includes(`SKIP: ${DONE} — the plan is done on origin/sprint/demo already`), r.stdout);
  assert.ok(r.stdout.includes(`SKIP: ${BAD} — Base "staging" is not develop or sprint/<name>`), r.stdout);
  assert.ok(r.stdout.includes(`SKIP: ${NO_SKILL} — the pipeline skill is not on origin/sprint/noskill`), r.stdout);
  for (const s of [ONLY_DEV, DONE, BAD, NO_SKILL]) L.noRun(s);
  sleepMs(300);
  assert.deepEqual(L.prompts(), [], 'no session');
});

test('launch: a sprint branch that is not on origin skips its plan; the next plan of the call still launches from origin/develop', { skip: NO_JQ }, (t) => {
  const GONE = '20261201-090500-gone-notes';
  const L = launchRepo({ [GONE]: plan('gone', ['- **Base**: sprint/gone']), [PLAIN]: plan('plain notes') });
  cleanup(t, L.dir);
  const r = L.run(['--to-pr', '--trust-worktree', `${GONE}.md`, `${PLAIN}.md`]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes(`SKIP: ${GONE} — git fetch origin sprint/gone failed: the branch is not on origin, or no connection`), r.stdout);
  // the fetch output is not printed: it can hold a remote URL with a token
  assert.doesNotMatch(r.stdout + r.stderr, /fatal|origin\.git/, r.stdout + r.stderr);
  L.noRun(GONE);
  L.waitSessions(1);
  assert.ok(L.prompts()[0].includes(' --base=develop'), L.prompts()[0]);
  assert.equal(git(L.wtOf(PLAIN), ['rev-parse', 'HEAD']), git(L.repo, ['rev-parse', 'origin/develop']));
});
