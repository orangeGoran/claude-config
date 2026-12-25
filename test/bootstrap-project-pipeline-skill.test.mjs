// Tests for skills/bootstrap-project: the pipeline diet, suite marks and template updates from an upgraded repo.
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLE, node, readF, skillOf, pipelineOf, bootstrapRepo, pipelineBash, NO_JQ, render, lanesWith, writePlans, civOn, between, SPLIT_FIXTURES, LANE_RULE } from './bootstrap-project-helpers.mjs';

// ---------------------------------------------------------------------------
// pipeline diet: fewer repeated checks on the same tree; Codex in verify unless codexInVerify is false
// ---------------------------------------------------------------------------

test('render rejects a codexInVerify that is not a boolean, or that is on while the codex module is off', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const run = (edit) => {
      const p = edit(JSON.parse(readFileSync(EXAMPLE, 'utf8')));
      writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(p));
      return node('render.mjs', ['.', '--params', 'answers.json', '--stage', path.join(dir, 'stage')], dir);
    };
    const notBool = run((p) => { p.pipeline.codexInVerify = 'yes'; return p; });
    assert.equal(notBool.status, 1);
    assert.match(notBool.stderr, /pipeline\.codexInVerify must be true or false/);
    const noModule = run((p) => { p.pipeline.codexInVerify = true; p.modules.codex = false; return p; });
    assert.equal(noModule.status, 1);
    assert.match(noModule.stderr, /pipeline\.codexInVerify needs modules\.codex/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the diet texts: one lint and drift check after the loop, a third stop rule, no re-read of nested AGENTS.md, one full run per tree', () => {
  const def = bootstrapRepo();
  const civ = bootstrapRepo(civOn);
  try {
    const v = skillOf(def.repo, 'skill-4-verify');
    for (const want of ['--max-checks 3', '**No behaviour fix:**', 'do not read it again', 'no behaviour fix, hit the cap']) assert.ok(v.includes(want), want);
    const step1 = between(v, '## Step 1', '## Step 2');
    assert.doesNotMatch(step1, /check-only lint/);
    assert.doesNotMatch(step1, /migration drift check/);
    assert.match(v, /^\| \d+ \| Migration drift \|/m);
    for (const s of ['skill-2-implement', 'skill-3-test', 'skill-4-verify']) {
      const t = skillOf(def.repo, s);
      for (const bad of ['Read every nested', 'Read the nested', 'Read `test/AGENTS.md`']) assert.ok(!t.includes(bad), `${s}: ${bad}`);
    }
    const t3 = skillOf(def.repo, 'skill-3-test');
    for (const want of ['once per tree state', 'ECONNREFUSED', 'SIGSEGV', 'retried alone', 'lists end-to-end tests', 'only infra failures that item 2a cleared']) assert.ok(t3.includes(want), want);
    const t2 = skillOf(def.repo, 'skill-2-implement');
    assert.ok(t2.includes('skip the full "Test (full)"'));
    assert.ok(t2.includes('With `--unattended`'));
    assert.match(t2, /argument-hint: "<plan file> \[--unattended\] \[--report=<abs-path>\]"/);
    assert.ok(skillOf(def.repo, 'test-review').includes('(Step 3, one call with a checks file of only those checks), when they exist'));
    const pipe = pipelineOf(def.repo);
    // no full unit-suite run in a pipeline run: the plan's "Test (full)" runs as a batch
    assert.ok(pipe.includes('Timeline line `Test (full): batched — <base>`'));
    assert.ok(!pipe.includes('met by the final unit-suite run'));
    assert.ok(!pipe.includes('this run counts for it'));
    // the regression gate comes before "Run every command", which leaves "Test (full)" to the batch
    const gate = pipe.indexOf('If its review loop (with the lint run after it) or its test review changed a file');
    const runAll = pipe.indexOf('Run every command in the plan');
    assert.ok(gate >= 0 && runAll > gate, `${gate} ${runAll}`);
    assert.ok(pipe.includes('as bare commands, except "Test (full)": it runs as a batch'));
    assert.ok(!pipe.includes('the regression gate already ran on the same tree'));
    // the verify audit lint row uses the lint run after the loop; the test red flag; the hand-off text
    assert.ok(v.includes('use the output of the lint run after the Step 1 loop'));
    assert.ok(t3.includes('A partial run reported as the full run'));
    assert.ok(pipe.includes('/skill-2-implement <plan-file> --unattended'));
    assert.match(readF(def.repo, 'AGENTS.md'), /round 2 only after a behaviour fix/);
    // decision 2A: the Codex variant has the same stop rule
    const cv = skillOf(civ.repo, 'skill-4-verify');
    assert.match(cv, /^## Step 1 — Bug hunt \(max 2 rounds; each round is one Claude review, then one Codex review\)$/m);
    assert.ok(cv.includes('**No behaviour fix:**'));
    assert.ok(cv.includes('no behaviour fix, hit the cap'));
    assert.doesNotMatch(between(cv, '## Step 1', '## Step 2'), /check-only lint/);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(civ.dir, { recursive: true, force: true });
  }
});

test('the "after the PR opened" rule renders only into the skills that run after a PR opened', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const s of ['skill-3-test', 'skill-4-verify']) assert.doesNotMatch(skillOf(repo, s), /after the PR opened/, s);
    for (const s of ['skill-5-ship', 'decision-sheet', 'skill-6-finish']) assert.match(skillOf(repo, s), /When the evidence changes after the PR opened/, s);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a check-only lint, verify runs the fixing lint once after the loop; the audit lint row stays', () => {
  const noCheck = bootstrapRepo((p) => { p.stack.commands.lintCheck = ''; return p; });
  const def = bootstrapRepo();
  try {
    assert.ok(skillOf(noCheck.repo, 'skill-4-verify').includes('**After the loop:**'));
    assert.ok(!skillOf(def.repo, 'skill-4-verify').includes('**After the loop:**'));
    for (const r of [noCheck.repo, def.repo]) assert.match(skillOf(r, 'skill-4-verify'), /^\| 2 \| Lint and format \|/m);
  } finally {
    rmSync(noCheck.dir, { recursive: true, force: true });
    rmSync(def.dir, { recursive: true, force: true });
  }
});

test('render --vars lists CODEX_IN_VERIFY and REPORTING_RULES_AFTER_PR', () => {
  const r = node('render.mjs', ['--vars']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\bCODEX_IN_VERIFY\b/);
  assert.match(r.stdout, /\bREPORTING_RULES_AFTER_PR\b/);
});

test('the decision sheet lists each fixed Codex finding; "ran in verify" unless codexInVerify is false', () => {
  const def = bootstrapRepo();
  const civ = bootstrapRepo(civOn);
  const no = bootstrapRepo((p) => { p.pipeline.codexInVerify = false; return p; });
  try {
    const sheet = skillOf(def.repo, 'decision-sheet');
    assert.match(sheet, /ran in verify/);
    assert.ok(sheet.includes('A fixed finding is not a question'));
    assert.ok(sheet.includes('findings fixed (<file:line> — <one-line gist>, …)'));
    assert.match(skillOf(civ.repo, 'decision-sheet'), /ran in verify/);
    assert.doesNotMatch(skillOf(no.repo, 'decision-sheet'), /ran in verify/);
  } finally {
    for (const r of [def, civ, no]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('decision 3B: in "to PR" mode the decision sheet runs before the one commit, with --fix and a test gate', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const pipe = pipelineOf(def.repo);
    const i5 = pipe.indexOf('5. **Decision sheet**'), i6 = pipe.indexOf('6. **Commit**');
    assert.ok(i5 >= 0 && i6 >= 0 && i5 < i6, `${i5} ${i6}`);
    const item5 = pipe.slice(i5, i6);
    for (const want of ['--fix', 'decision sheet: done', 'tree: <mark>', 'decision sheet: gate failed', 'FAILED: decision sheet', 'do not commit',
      'git log --format=%s origin/<base>..HEAD', '**After the commit**', 'without `--fix`', 'DOCUMENTED', 'COMMITTED — READY TO PUSH', '- HH:MM:SS — ']) {
      assert.ok(item5.includes(want), want);
    }
    const commit = between(pipe, '6. **Commit**', '**commit mode:**');
    assert.ok(commit.includes('do item 5.2 (Which case)'));
    // a resume after the commit skips a sheet that is done; the sub-items never read as the Commit or Ship item
    assert.match(item5, /lists the plan's commit, and a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` → done; go to the Ship item/);
    for (const want of ['item 5.6 (After the commit)', 'item 5.7 (After a failed gate)', 'item 5.5 (Test gate)', 'the sheet names no file that its fixes touched', 'take the tree mark again']) {
      assert.ok(item5.includes(want), want);
    }
    assert.doesNotMatch(item5, /→ item [367] \(/);
    // the tree mark follows file contents (an edit inside an untracked file changes it), not only line counts
    assert.ok(item5.includes('git hash-object -- <path> <path> …'));
    // a new folder lists each file, so an edit inside it changes the mark
    assert.ok(item5.includes('git status --porcelain --untracked-files=all'));
    assert.ok(item5.includes('git hash-object <report dir>/<slug>-tree.txt'));
    assert.doesNotMatch(item5, /shortstat/);
    assert.ok(commit.includes("the decision sheet's fixes"));
    assert.ok(between(pipe, '**Resume:**', '## Report protocol').includes('Which case → After the commit'));
    assert.ok(readF(def.repo, '.codex/skills/validate-implementation/SKILL.md').includes('git ls-files --others --exclude-standard'));
    // the macOS sandbox noise of git (xcrun cache) does not stop a Codex review
    for (const s of ['validate-implementation', 'validate-plan']) assert.match(readF(def.repo, `.codex/skills/${s}/SKILL.md`), /xcrun_db-.*harmless noise/);
    assert.match(readF(def.repo, 'AGENTS.md'), /`\/decision-sheet` \("to PR" mode\) → one commit for the whole plan/);
    assert.ok(readF(def.repo, 'AGENTS.md').includes('In "to PR" mode the pipeline runs it before the commit'));
    // codex off: the sheet runs without --fix
    assert.ok(!between(pipelineOf(noCodex.repo), '**Before the commit.**', '**No change**').includes('--fix'));
    // decision sheet off: no sheet text, the numbers stay
    const off = pipelineOf(noSheet.repo);
    for (const bad of ['Decision sheet', 'decision sheet: done', "decision sheet's fixes", 'decision sheet']) assert.ok(!off.includes(bad), bad);
    assert.ok(off.includes('6. **Commit**'));
    assert.ok(off.includes('7. **Ship**'));
  } finally {
    for (const r of [def, noCodex, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// pipeline diet 2, plan 1: suite marks
// ---------------------------------------------------------------------------
const SUITE_MARK_ROWS = [
  '| Suite mark: start (pipeline runs) | `node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref>` |',
  '| Suite mark: record (pipeline runs) | `node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>` |',
  '| Suite mark: check (pipeline runs) | `node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>` |',
  '| Suite mark: covers e2e (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>` |',
  '| Suite mark: covers full (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>` |',
  '| Suite mark: scope (pipeline runs) | `node .claude/scripts/suite-mark.mjs scope full --base <ref>` |',
  '| Suite mark: flaky (pipeline runs) | `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` |',
  '| Test suite-mark.mjs | `node --test .claude/scripts/suite-mark.selftest.mjs` |',
];
const SUITE_MARK_RULE = 'Bash(node .claude/scripts/suite-mark.mjs *)';

test('suite-mark.mjs ships as a core script: its self-test passes, Commands rows and allow rules', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['suite-mark.mjs', 'suite-mark.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/suite-mark.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) {
      for (const row of SUITE_MARK_ROWS) {
        assert.ok(readF(repo, f).includes(row), `${f}: ${row}`);
        // exactly two cells: no "|" inside a cell
        assert.equal(row.split('|').length, 4, row);
      }
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(SUITE_MARK_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/suite-mark.selftest.mjs)'));
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(SUITE_MARK_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/suite-mark.mjs check full --report x.md'), listed);
    // the launch preflight refuses a run whose rules lack the suite-mark rule
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${SUITE_MARK_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*suite-mark\.mjs check full/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- template updates from an upgraded repo: lanes fields, changelog lists, hook type check, run-skill lock ----

test('layout.lanes fills the plan-lanes lists and label patterns; empty lists keep the defaults', () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => {
    p.layout.lanes = { scopeSections: ['Fixtures and page objects', 'Steps'], skipSections: ['Context', 'Expected results'],
      ignorePatterns: ['^src/gen/'], labelPatterns: ['^(src/[^/]+)/'] };
    return p;
  });
  try {
    const d = readF(def.repo, '.claude/scripts/plan-lanes.mjs');
    assert.ok(d.includes("const SCOPE_SECTIONS = ['implementation steps', 'steps'];"));
    assert.ok(d.includes("const SKIP_SECTIONS = ['context', 'reference implementation', 'out of scope', 'follow-ups', 'how to verify', 'open questions'];"));
    assert.ok(d.includes('const IGNORE_PATTERNS = [/(^|\\/)(dist|build|coverage|node_modules|\\.build)\\//];'));
    assert.ok(d.includes('const LABEL_PATTERNS = [/^((?:apps|packages|services|libs|native|src\\/domains|src\\/modules)\\/[^/]+)/, /^([^/]+)\\//];'));
    const o = readF(own.repo, '.claude/scripts/plan-lanes.mjs');
    assert.ok(o.includes("const SCOPE_SECTIONS = ['fixtures and page objects', 'steps'];"));
    assert.ok(o.includes("const SKIP_SECTIONS = ['context', 'expected results'];"));
    assert.ok(o.includes('const IGNORE_PATTERNS = [/^src\\/gen\\//];'));
    assert.ok(o.includes('const LABEL_PATTERNS = [/^(src\\/[^/]+)\\//];'));
    // the lists work: an ignored path is no footprint, the label is the capture group, a skipped section names no file
    const text = '# Plan: ana\n\n## Context\n\nReads `src/billing/read-only.ts`.\n\n## Fixtures and page objects\n\n1. Change `src/orders/a.ts`, `src/orders/b.ts` and `src/gen/types.ts`.\n';
    for (const c of [def, own]) writePlans(c.repo, { ana: text });
    const run = (c) => {
      const r = spawnSync(process.execPath, ['.claude/scripts/plan-lanes.mjs', '--json'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout).plans.find((p) => p.slug === 'ana');
    };
    const ana = run(own);
    assert.deepEqual(ana.hardFiles, ['src/orders/a.ts', 'src/orders/b.ts']);
    assert.deepEqual(ana.areas, ['src/orders']);
    // the default: no scope heading matches, so the whole plan minus "Context" counts; the label is the top folder
    const dana = run(def);
    assert.ok(dana.hardFiles.includes('src/gen/types.ts'));
    assert.deepEqual(dana.areas, ['src']);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

test('render rejects bad layout.lanes, changelog, planSections and reposUnderTest values', () => {
  const byRelease = (p) => Object.assign(p.changelog, { versionBy: 'release', versionFile: 'package.json', validateCmd: 'pnpm changelog:validate' });
  const bad = [
    [(p) => { p.layout.lanes = { ignorePatterns: ['(['] }; }, /layout\.lanes\.ignorePatterns: "\(\[" is not a valid regular expression/],
    [(p) => { p.layout.lanes = { labelPatterns: ['^src/'] }; }, /labelPatterns: "\^src\/" needs a capture group/],
    [(p) => { p.layout.lanes = { scopes: [] }; }, /layout\.lanes\.scopes is unknown/],
    [(p) => { p.changelog.extraLists = ['summary']; }, /changelog\.extraLists must be a list of field names/],
    [(p) => { p.changelog.noEntry = 'none'; }, /changelog\.noEntry must be one of label, body/],
    [(p) => { p.changelog.noEntry = 'body'; }, /changelog\.noEntry "body" needs changelog\.validateCmd/],
    [(p) => { p.changelog.versionBy = 'sprint'; }, /changelog\.versionBy must be one of pr, release/],
    [(p) => { byRelease(p); p.changelog.versionFile = ''; }, /changelog\.versionBy "release" needs changelog\.versionFile/],
    [(p) => { byRelease(p); p.changelog.validateCmd = ''; }, /changelog\.versionBy "release" needs changelog\.validateCmd/],
    [(p) => { byRelease(p); p.changelog.versionFile = '../x/package.json'; }, /needs a changelog\.versionFile inside the repo/],
    [(p) => { byRelease(p); p.changelog.versionFile = '/x/package.json'; }, /needs a changelog\.versionFile inside the repo/],
    [(p) => { byRelease(p); p.changelog.versionFile = 'apps/my app/package.json'; }, /needs a changelog\.versionFile inside the repo/],
    [(p) => { byRelease(p); p.changelog.versionFile = ' package.json'; }, /needs a changelog\.versionFile inside the repo/],
    [(p) => { byRelease(p); p.modules.changelog = false; }, /changelog\.versionBy "release" needs modules\.changelog/],
    [(p) => { p.rules.planSections = { wiring: 'No' }; }, /rules\.planSections\.wiring must be true or false/],
    [(p) => { p.pipeline.reposUnderTest = [{ name: 'Web app' }]; }, /pipeline\.reposUnderTest\[0\] needs "name" and "path"/],
    [(p) => { p.pipeline.reposUnderTest = [{ name: 'Web app', path: '../web', branchEnv: 'web-branch' }]; }, /branchEnv must be an env variable name/],
    [(p) => { p.stack.postEditLint.typecheck = 'tsc && echo ok'; }, /has a shell operator/],
  ];
  for (const [edit, want] of bad) {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    edit(p);
    assert.ok(render.checkParams(p).some((e) => want.test(e)), `${want}: ${render.checkParams(p).join('; ')}`);
  }
  assert.deepEqual(render.checkParams(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), []);
  const body = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  body.changelog.noEntry = 'body';
  body.changelog.validateCmd = 'pnpm changelog:validate';
  assert.deepEqual(render.checkParams(body), []);
  for (const versionBy of render.CHANGELOG_VERSION_BY) {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    byRelease(p);
    p.changelog.versionBy = versionBy;
    assert.deepEqual(render.checkParams(p), [], versionBy);
  }
});

test('changelog.extraLists: the validator reads YAML lists of texts and maps, and a list field that is not a list is an error', async () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => { p.changelog.extraLists = ['specs', 'defects']; return p; });
  try {
    assert.ok(readF(def.repo, '.claude/scripts/changelog-validate.mjs').includes('const EXTRA_LISTS = [];'));
    const v = await import(path.join(own.repo, '.claude/scripts/changelog-validate.mjs'));
    const src = ['kind: added', 'audience: internal', 'scope: orders', 'summary: Ana can export orders.', 'internal: |', '  The export endpoint.',
      'specs:', '  - specs/orders.md', '  # a comment', '  - specs/export.md', 'defects:', '  - repo: web', '    issue: 12', '  - repo: api', '    issue: 7', ''].join('\n');
    const e = v.parseEntry(src);
    assert.equal(e.error, undefined, e.error);
    assert.deepEqual(e.value.specs, ['specs/orders.md', 'specs/export.md']);
    assert.deepEqual(e.value.defects, [{ repo: 'web', issue: 12 }, { repo: 'api', issue: 7 }]);
    assert.equal(e.value.internal, 'The export endpoint.\n');
    assert.deepEqual(v.checkEntry(e.value, 'a.yaml'), []);
    // a list field written as one text is not a list
    const flat = v.parseEntry(src.replace('specs:\n  - specs/orders.md\n  # a comment\n  - specs/export.md', 'specs: specs/orders.md'));
    assert.match(v.checkEntry(flat.value, 'a.yaml').join('\n'), /"specs" must be a list of "- item" lines/);
    // comment and blank lines inside a map item are skipped; a key may have digits
    const commented = v.parseEntry('defects:\n  - repo: api\n    # the server\n\n    branch: main\n    v2: x\n  - repo: web\n');
    assert.equal(commented.error, undefined, commented.error);
    assert.deepEqual(commented.value.defects, [{ repo: 'api', branch: 'main', v2: 'x' }, { repo: 'web' }]);
    // an empty list: `[]`, or the field with no lines under it
    assert.deepEqual(v.parseEntry('specs: []\n').value.specs, []);
    assert.deepEqual(v.parseEntry('specs:\ninternal: x\n').value.specs, []);
    assert.deepEqual(v.parseEntry('specs:\n').value.specs, []);
    assert.deepEqual(v.checkEntry(v.parseEntry(src.replace('specs:\n  - specs/orders.md\n  # a comment\n  - specs/export.md', 'specs: []')).value, 'a.yaml'), []);
    // a nested value in an item is an error, not a flat value
    assert.match(v.parseEntry('defects:\n  - repo: api\n    links:\n      - a\n').error, /"links" in an item of "defects:" has a nested value/);
    assert.match(v.parseEntry('defects:\n  - repo:\n      name: api\n').error, /"repo" in an item of "defects:" has a nested value/);
    // a bad line in a map item is a parse error
    assert.match(v.parseEntry('defects:\n  - repo: web\n    not a pair\n').error, /expected "key: value" in an item of "defects:"/);
    // without the setting, the field is unknown
    const d = await import(path.join(def.repo, '.claude/scripts/changelog-validate.mjs'));
    assert.match(d.checkEntry(d.parseEntry(src).value, 'a.yaml').join('\n'), /unknown field "specs"/);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

test('plan-lanes counts the older -codex-<n> report name as a Codex round', () => {
  const c = bootstrapRepo();
  try {
    const out = JSON.parse(lanesWith(c, { 'ana-plan': 'Ana plan' }, ['ana-plan-validation-claude-1.md', 'ana-plan-codex-1.md', 'ana-plan-codex-2.md']));
    assert.deepEqual(out.plans.find((p) => p.slug === 'ana-plan').validation, { claude: 1, codex: 2, rounds: 2 });
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('the core scripts and the changelog validator import process and console explicitly', () => {
  const c = bootstrapRepo();
  try {
    for (const [f, names] of [['plan-lanes.mjs', ['process', 'console']], ['run-usage.mjs', ['process', 'console']],
      ['run-usage.selftest.mjs', ['process']], ['changelog-validate.mjs', ['process', 'console']], ['vscode-session-copy.mjs', ['process', 'console']],
      ['suite-mark.mjs', ['process', 'console']], ['suite-mark.selftest.mjs', ['process']],
      ['check-slot.mjs', ['process', 'console']], ['check-slot.selftest.mjs', ['process']],
      ['check-slot-remote.mjs', ['process', 'console']],
      ['lane-check.mjs', ['process', 'console']], ['lane-check.selftest.mjs', ['process']]]) {
      const t = readF(c.repo, `.claude/scripts/${f}`);
      for (const n of names) assert.ok(t.includes(`import ${n} from 'node:${n}';`), `${f}: ${n}`);
    }
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('post-edit-lint runs stack.postEditLint.typecheck after an edit; empty keeps the hook without a type check', () => {
  const tc = bootstrapRepo((p) => { p.stack.postEditLint = { fix: '', format: '', typecheck: 'node check-types.mjs', extensions: ['ts'] }; return p; });
  const none = bootstrapRepo((p) => { p.stack.postEditLint = { fix: '', format: '', extensions: ['ts'] }; return p; });
  try {
    assert.match(readF(none.repo, '.claude/scripts/post-edit-lint.sh'), /^TYPECHECK_CMD=""$/m);
    assert.match(readF(tc.repo, '.claude/scripts/post-edit-lint.sh'), /^TYPECHECK_CMD="node check-types.mjs"$/m);
    const hook = (c) => {
      mkdirSync(path.join(c.repo, 'src'), { recursive: true });
      writeFileSync(path.join(c.repo, 'src/a.ts'), 'export const a = 1;\n');
      return spawnSync('bash', ['.claude/scripts/post-edit-lint.sh'], { cwd: c.repo, encoding: 'utf8',
        input: JSON.stringify({ tool_input: { file_path: path.join(c.repo, 'src/a.ts') } }) });
    };
    writeFileSync(path.join(tc.repo, 'check-types.mjs'), "console.error('src/a.ts(1,1): type error TS0000'); process.exit(1);\n");
    const fail = hook(tc);
    assert.equal(fail.status, 2, fail.stderr);
    assert.match(fail.stderr, /The type check found errors/);
    assert.match(fail.stderr, /type error TS0000/);
    writeFileSync(path.join(tc.repo, 'check-types.mjs'), 'process.exit(0);\n');
    assert.equal(hook(tc).status, 0);
    // no lint, format or type check command: the hook stops at once
    const off = hook(none);
    assert.equal(off.status, 0, off.stderr);
    assert.equal(off.stderr, '');
  } finally {
    rmSync(tc.dir, { recursive: true, force: true });
    rmSync(none.dir, { recursive: true, force: true });
  }
});

test('run-skill.sh warns when the repo is not trusted, and runs either way', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const bin = path.join(c.dir, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho "fake claude $2"\necho "args: $*"\n', { mode: 0o755 });
    writeFileSync(path.join(c.repo, '.plans/ana-plan.md'), '# Plan: Ana\n');
    const env = { ...process.env, HOME: c.dir, PATH: `${bin}:${process.env.PATH}` };
    const run = () => spawnSync('bash', ['.claude/scripts/run-skill.sh', 'skill-2-implement', '.plans/ana-plan.md'], { cwd: c.repo, encoding: 'utf8', env });
    assert.ok(!readF(c.repo, '.claude/scripts/run-skill.sh').includes('.auto-run.lock'), 'no lock check: no template writes the lock');
    const ran = run();
    assert.equal(ran.status, 0, ran.stderr);
    assert.match(ran.stdout, /fake claude \/skill-2-implement \.plans\/ana-plan\.md/);
    // the deny rules of settings.json go along as --disallowedTools, before --allowedTools
    const args = ran.stdout.split('\n').find((l) => l.startsWith('args: ')) || '';
    const d = args.indexOf('--disallowedTools'), dr = args.indexOf('Bash(git reset --hard*)');
    assert.ok(d > 0 && d < dr && dr < args.indexOf('--allowedTools'), args);
    assert.match(ran.stderr, /WARNING: .* is not trusted in ~\/\.claude\.json/);
    // the script names the repo by its physical path (macOS: /private/var, not /var)
    writeFileSync(path.join(c.dir, '.claude.json'), JSON.stringify({ projects: { [realpathSync(c.repo)]: { hasTrustDialogAccepted: true } } }));
    const trusted = run();
    assert.equal(trusted.status, 0, trusted.stderr);
    assert.doesNotMatch(trusted.stderr, /not trusted/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('auto-pipeline.sh: --trust-worktree skips the trust question, and --status without plan-lanes reads landed runs from origin/<base>', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const src = readF(c.repo, '.claude/scripts/auto-pipeline.sh');
    assert.match(src, /--trust-worktree\) TRUST_WT="yes" ;;/);
    assert.match(src, /if \[ "\$TRUST_WT" = "ask" \]; then\n  if \[ -t 0 \]; then/);
    assert.match(src, /^#   --trust-worktree /m);
    // the usage text covers the whole header, also the new line
    const usage = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--help'], { cwd: c.repo, encoding: 'utf8' });
    assert.match(usage.stdout, /--trust-worktree  mark each new worktree trusted/);
    assert.match(usage.stdout, /A failure stops the launch/);
    // --status: plan-lanes gives nothing, ana-run landed on origin/develop, bea-run did not
    const git = (...a) => execFileSync('git', a, { cwd: c.repo, encoding: 'utf8' });
    mkdirSync(path.join(c.repo, '.plans/done'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/done/ana-run.md'), '# Plan: Ana\n');
    git('add', '.plans/done/ana-run.md');
    git('-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'docs: ana-run done');
    git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    const hash = git('rev-parse', '--short', 'HEAD').trim();
    mkdirSync(path.join(c.repo, '.plans/auto-runs'), { recursive: true });
    writeFileSync(path.join(c.repo, '.plans/auto-runs/ana-run.md'), '# Auto-pipeline run: ana-run\n\n## Status: PR OPEN — https://example.test/pr/1\n');
    writeFileSync(path.join(c.repo, '.plans/auto-runs/bea-run.md'), '# Auto-pipeline run: bea-run\n\n## Status: BLOCKED — tests\n');
    rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
    const st = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.match(st.stdout, /State from the reports and origin\/develop/);
    assert.match(st.stdout, new RegExp(`ana-run +landed in ${hash}\\n`));
    assert.match(st.stdout, /bea-run +BLOCKED — tests/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('planSections switches, the Test data rule once, the no-entry form and reposUnderTest render; defaults keep today\'s text', () => {
  const def = bootstrapRepo();
  const own = bootstrapRepo((p) => {
    p.rules.planSections = { reference: false, wiring: false, migrations: false, endpointAccess: false };
    p.rules.hard.push({ title: 'Test data', rule: 'Tests make their own data in the test tenants only.' });
    p.changelog.noEntry = 'body';
    p.changelog.validateCmd = 'pnpm changelog:validate';
    p.pipeline.reposUnderTest = [{ name: 'Web app', path: '~/code/acme-web', branchEnv: 'WEB_BRANCH' }, { name: 'API', path: '../acme-api', branch: 'develop' }];
    return p;
  });
  try {
    // plan sections: on by default, off with false (plan template, self-check, both validators)
    const dv = readF(def.repo, '.claude/agents/plan-validator.md'), ov = readF(own.repo, '.claude/agents/plan-validator.md');
    const dc = readF(def.repo, '.codex/skills/validate-plan/SKILL.md'), oc = readF(own.repo, '.codex/skills/validate-plan/SKILL.md');
    const dp = skillOf(def.repo, 'skill-1-plan'), op = skillOf(own.repo, 'skill-1-plan');
    for (const t of [dv, dc]) for (const want of ['**Reference implementation:**', 'Wiring & registration', '**Schema:**', 'an Endpoint access row']) assert.ok(t.includes(want), want);
    for (const t of [ov, oc]) for (const bad of ['Reference implementation', 'Wiring & registration', '**Schema:**', 'Migrations section', 'Endpoint access']) assert.ok(!t.includes(bad), bad);
    assert.ok(ov.includes('Hard rules, Contracts, Affected files, Breaking changes,'));
    assert.ok(oc.includes('- **Signatures:** each call has the right argument count'));
    for (const h of ['## Reference implementation', '## Wiring & registration', '## Migrations', '## Endpoint access', '## Step 1.25']) {
      assert.ok(dp.includes(h), h);
      assert.ok(!op.includes(h), h);
    }
    assert.ok(dp.includes('fail only at run time. Write the result in **Wiring & registration**.'));
    assert.ok(op.includes('fail only at run time.\n'));
    // the Test data rule: printed once, from the hard rule
    const da = readF(def.repo, 'AGENTS.md'), oa = readF(own.repo, 'AGENTS.md');
    assert.equal((da.match(/^- \*\*Test data\.\*\*/gm) || []).length, 1);
    assert.equal((oa.match(/^- \*\*Test data\.\*\*/gm) || []).length, 1);
    assert.ok(oa.includes('- **Test data.** Tests make their own data in the test tenants only.'));
    // the no-entry form: the label by default, the PR body line with noEntry "body"
    assert.ok(da.includes('Every PR adds one, or carries the `no-changelog` label.'));
    assert.ok(oa.includes('Every PR adds one, or says `Changelog: none — <reason>` in the PR body.'));
    for (const f of ['changelog.d/AGENTS.md', '.claude/skills/changelog-entry/SKILL.md', '.claude/skills/skill-5-ship/SKILL.md']) {
      assert.ok(readF(def.repo, f).includes('no-changelog'), f);
      const t = readF(own.repo, f);
      assert.ok(t.includes('`Changelog: none — <reason>`'), f);
      assert.ok(!t.includes('no-changelog'), f);
    }
    // repos under test: a Versions header in skill-4-verify and read-only allow rules
    const dvf = skillOf(def.repo, 'skill-4-verify'), ovf = skillOf(own.repo, 'skill-4-verify');
    assert.ok(!dvf.includes('**Versions**'));
    assert.ok(ovf.includes('> **Versions**: Web app `<branch>` `<hash>` + <n> uncommitted files; API `<branch>` `<hash>` + <n> uncommitted files.'));
    for (const cmd of ['git -C ~/code/acme-web branch --show-current', 'git -C ~/code/acme-web rev-parse --short HEAD', 'git -C ../acme-api status --short']) assert.ok(ovf.includes(cmd), cmd);
    assert.ok(ovf.includes('Web app (`~/code/acme-web`): the branch in `WEB_BRANCH` of `.env`'));
    assert.ok(ovf.includes('API (`../acme-api`): expected branch `develop`'));
    const allow = JSON.parse(readF(own.repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes('Bash(git -C ~/code/acme-web status --short)'));
    assert.ok(readF(own.repo, '.claude/scripts/auto-pipeline.sh').includes('"Bash(git -C $HOME/code/acme-web status --short)"'));
    // skill-3-test sorts each failure by layer, with a regression rule
    const t3 = skillOf(def.repo, 'skill-3-test');
    for (const want of ['### Sort each failure by layer', '| Test data |', '| Frontend |', '| Backend |', '| Environment |', 'is a regression from this change until you show otherwise', '**Failures by layer:**']) assert.ok(t3.includes(want), want);
    // the sort of failures outside the diff, and the partial step after a Codex fallback
    for (const want of ['the same failure on', '[--after-codex]', '## After a Codex fallback', 'codex-step.mjs open --report',
      'codex-step.mjs sort --worktree . --base origin/<base>', 'after codex: partial <n>', 'test step: after codex — <k> open files',
      'except a file that `codex-step.mjs sort` called `- flaky:` or `- base failure:`',
      'or only files that `codex-step.mjs sort` called `- flaky:` or `- base failure:`',
      'Results from an earlier run do not count, except the Codex scoped run of **After a Codex fallback**',
      'A result from an earlier run instead of a fresh one (except the Codex scoped run of **After a Codex fallback**']) assert.ok(t3.includes(want), want);
    assert.ok(t3.indexOf('## After a Codex fallback') < t3.indexOf('## Step 1 '), 'the Codex fallback section comes before Step 1');
    const afterCodex = t3.slice(t3.indexOf('## After a Codex fallback'), t3.indexOf('## Step 1 '));
    for (const want of [
      'Exit 1, exit 2 or a denied call → write the summary line `after codex: full step (<its line>)` and run this skill as written',
      'The scope of Step 2 is the printed open files plus the test files that this session writes for the plan',
      'An end-to-end open file (`sandbox` or `failed`) runs with "Test (end to end)" and its file filter', 'The launcher\'s gate already ran each open file once outside the Codex sandbox',
      'in place of the Scoped gate, run "Test (one file)" once with the open unit test files and this session\'s new test files',
      'When this session changed any other file (a code file, a test helper, another test file, a lint fix',
      'run the Scoped gate of `unit-suite.md` as written instead',
      'open` then says `full: partial step ran before`',
    ]) assert.ok(afterCodex.includes(want), want);
    for (const want of [
      'before the first fix of a test file that still fails',
      'A file with no result line stays a failure',
      '`- flaky:` and `- base failure:` lines are not from this change: no fix',
      'A `- failed:` line is from this change: fix it',
      'The command is denied or exits 2 → the failure stays a failure',
    ]) assert.ok(t3.includes(want), want);
    const us = readF(def.repo, '.claude/skills/skill-auto-pipeline/unit-suite.md');
    for (const want of ['not from this change: <n> files', 'Before a failure counts, sort the failing test files']) assert.ok(us.includes(want), want);
    for (const want of [
      'A file with a `- flaky:` or `- base failure:` line does not count and gets no fix',
      'When every failing file got such a line, the gate passes',
      'Any other failure counts toward the failure budget',
    ]) assert.ok(us.includes(want), want);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(own.dir, { recursive: true, force: true });
  }
});

// ---- the fast run (plan 20261210-142534-fast-run) ----
const fastOf = (r) => readF(r, '.claude/skills/skill-auto-pipeline/phase-fast.md');
// asserts that each text is in `text`, in the given order
const inOrder = (text, parts, msg) => {
  let at = -1;
  for (const p of parts) {
    const i = text.indexOf(p, at + 1);
    assert.ok(i > at, `${msg}: ${p} missing or out of order`);
    at = i;
  }
};

test('phase-fast.md (every module on): the chain in order, the fall back, the last guard and the resume rules', () => {
  const { dir, repo } = bootstrapRepo(SPLIT_FIXTURES.all);
  try {
    const f = fastOf(repo);
    inOrder(f, ['`phase-implement-test.md`', 'lane-check.mjs diff --base origin/<base>', 'fast guard (implement)', 'fast test gate',
      'code-review", args: "medium --fix"', 'regression gate', 'fast guard (review)', 'fast guard (final)'], 'the fast chain');
    for (const s of ['lane: fast → full (', '- **Lane**: full (guard: ', 'go on at item 2 (Test)', 'fast: implement done', 'fast: checks done', 'fast: review done',
      'only when the run goes on', 'also when the review changed nothing', 'ticket: none (fast run)', 'ticket: open', '--no-codex', 'not cut (d) and not item 7.6',
      'Do not run item 7.5', 'pre-existing, fast run (no ticket)', 'BLOCKED: fast guard (final)', 'Launch the plan again without `--fast`', 'never items 7.5 or 7.6',
      'the next free numbers', '390 px', 'no "old" shot', '- Round 1: code review medium']) assert.ok(f.includes(s), s);
    assert.ok(between(f, '**Resume:**', 'PR: <url>').includes('`needs-decision.md`'), 'Resume names needs-decision.md');
    // a session that stopped inside the fall back: Resume finishes the Lane line and the D<n> tickets first
    assert.ok(between(f, '**Resume:**', 'PR: <url>').includes('first do **Fall back** items 2 and 3 again when they are not done'), 'Resume finishes an interrupted fall back');
    // the intro sends a fallen-back report to Resume before item 1
    const intro = f.slice(0, f.indexOf('\n1. '));
    assert.ok(intro.includes('`lane: fast → full`') && intro.includes('go to **Resume** first'), intro);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('phase-fast.md: the step-gate marks come before their done lines, and go with the module', () => {
  const on = bootstrapRepo(), off = bootstrapRepo((p) => { p.modules['step-gate'] = false; return p; });
  try {
    const f = fastOf(on.repo);
    const at = (s) => { const i = f.indexOf(s); assert.ok(i >= 0, s); return i; };
    assert.ok(at('workflow-complete-step.sh <plan-basename> test') < at('Write the Timeline line `fast: checks done`'));
    assert.ok(at('workflow-complete-step.sh <plan-basename> verify') < at('Write the Timeline line `fast: review done`'));
    assert.ok(!fastOf(off.repo).includes('workflow-complete-step.sh'));
  } finally { for (const r of [on, off]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('phase-fast.md module blocks: no sheet, no codex, no browser test', () => {
  const noSheet = bootstrapRepo(SPLIT_FIXTURES.noSheet), noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; }), noBrowser = bootstrapRepo(SPLIT_FIXTURES.noBrowser);
  try {
    const s = fastOf(noSheet.repo);
    for (const x of ['--no-codex', 'item 7.6', 'cut (d)']) assert.ok(!s.includes(x), `noSheet: ${x}`);
    assert.ok(s.includes('Do not run item 7.5') && s.includes('never item 7.5'), 'noSheet keeps the item 7.5 rule');
    const c = fastOf(noCodex.repo);
    assert.ok(!c.includes('--no-codex') && c.includes('item 5, item 6'), 'codex off: item 5 with no --no-codex');
    const b = fastOf(noBrowser.repo);
    for (const x of ['390 px', 'Browser test']) assert.ok(!b.includes(x), `noBrowser: ${x}`);
  } finally { for (const r of [noSheet, noCodex, noBrowser]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('launch_lane and report_lane: only an exact "fast" plan header line makes a fast run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const file = (name, text) => { const p = path.join(dir, name); writeFileSync(p, text); return p; };
    const lane = (asked, text) => {
      const r = pipelineBash(repo, ['launch_lane'], 'launch_lane "$ASKED" "$PLAN"', { ASKED: asked, PLAN: file('plan.md', text) });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.replace(/\n$/, '');
    };
    assert.equal(lane('yes', '# P\n\n- **Lane**: fast\n\n## Goal\n'), 'fast');
    assert.equal(lane('no', '# P\n\n- **Lane**: fast\n\n## Goal\n'), 'full');
    assert.equal(lane('yes', '# P\n- **Lane**: full (R6 risky path: src/auth/token.ts)\n## Goal\n'), 'full (plan lane: full (R6 risky path: src/auth/token.ts))');
    assert.equal(lane('yes', '# P\n\n## Goal\n'), 'full (plan lane: none)');
    assert.equal(lane('yes', '# P\n\n## Goal\n- **Lane**: fast\n'), 'full (plan lane: none)');
    assert.equal(lane('yes', '# P\n- **Lane**: fast (x)\n## Goal\n'), 'full (plan lane: fast (x))');
    assert.equal(lane('yes', '# P\r\n- **Lane**: fast  \r\n## Goal\r\n'), 'fast');
    const rep = (text) => {
      const r = pipelineBash(repo, ['report_lane'], 'report_lane "$REP"', { REP: file('report.md', text) });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.replace(/\n$/, '');
    };
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n- **Lane**: fast\n'), 'fast');
    assert.equal(rep('# Run\n- **Lane**: full (guard: R6 risky path: src/auth/token.ts)\n'), 'full (guard: R6 risky path: src/auth/token.ts)');
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n'), 'none');
    // a Lane line below the header (a copied plan header, for example) does not count
    assert.equal(rep('# Run\n- **Mode**: pr (to PR)\n\n## Status: RUNNING\n\n## Implementation\n- **Lane**: fast\n'), 'none');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the launcher text: --fast parse, the Lane line, the fast arg on launch and resume, the usage', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(script, 'utf8');
    assert.ok(src.includes('    --fast) FAST="yes" ;;'));
    const launch = between(src, 'git -C "$REPO" worktree add', 'start_session "$wt" "/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg$fast_arg"');
    assert.ok(launch.includes('run_lane="$(launch_lane "$FAST" "$wt/.plans/$plan_base")"'));
    // fast_arg is reset in each pass of the plan loop, so a fast plan does not make the next plan fast
    assert.ok(launch.includes('  fast_arg=""\n  if [ "$run_lane" = fast ]; then\n'), 'launch: fast_arg reset before the lane branch');
    const fastBranch = between(launch, 'if [ "$run_lane" = fast ]; then', 'elif');
    assert.ok(fastBranch.includes('fresh_arg=""') && fastBranch.includes('fast_arg=" --fast"'), fastBranch);
    assert.ok(launch.indexOf('fresh_arg=""') < launch.indexOf('[ -z "$fresh_arg" ] || chain='));
    assert.ok(launch.includes('- **Mode**: $STOP_AFTER ($(mode_label "$STOP_AFTER"))\n- **Lane**: $run_lane\n'));
    assert.ok(launch.includes('echo "NOTE: $slug: the plan\'s lane line is not fast (${lane_value%)}): full run"'));
    const resume = between(src, 'report_lane "$report"', '--resume — RESUME MODE');
    assert.ok(resume.includes('fresh_arg=""') && resume.includes('$fresh_arg$engine_arg$fast_arg'), resume);
    // the resume is fast only when the report line is exactly "fast" (a run that fell back stays full)
    assert.ok(src.includes('  fast_arg=""\n  if [ "$(report_lane "$report")" = fast ]; then\n    fast_arg=" --fast"\n    fresh_arg=""\n  fi\n'), 'resume: exact fast condition');
    // the NOTE line, run through bash with a plan lane that has its own parentheses
    const noteSrc = launch.split('\n').filter((l) => l.includes('lane_value=') || l.includes('echo "NOTE: $slug')).map((l) => l.trim());
    assert.equal(noteSrc.length, 2, noteSrc.join('\n'));
    const note = spawnSync('bash', ['-c', `slug=s; run_lane="$RL"; ${noteSrc.join('; ')}`], { encoding: 'utf8', env: { ...process.env, RL: 'full (plan lane: full (R6 risky path: src/auth/token.ts))' } });
    assert.equal(note.stdout, "NOTE: s: the plan's lane line is not fast (full (R6 risky path: src/auth/token.ts)): full run\n", note.stderr);
    const noneNote = spawnSync('bash', ['-c', `slug=s; run_lane="$RL"; ${noteSrc.join('; ')}`], { encoding: 'utf8', env: { ...process.env, RL: 'full (plan lane: none)' } });
    assert.equal(noneNote.stdout, "NOTE: s: the plan's lane line is not fast (none): full run\n", noneNote.stderr);
    const h = spawnSync('bash', [script, '-h'], { encoding: 'utf8' });
    assert.match(h.stdout, /--fast/);
    assert.doesNotMatch(h.stdout, /set -euo/);
    // the usage range ends at the last header line: a shorter range loses it
    assert.match(h.stdout, /A failure stops the launch with the reason, before the headless session starts\.\n$/);
    assert.equal(spawnSync('bash', ['-n', script]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run overlay: the fast guard is a run command, and the launch preflight needs the lane-check rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(LANE_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/lane-check.mjs diff --base origin/x'), listed);
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${LANE_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*lane-check\.mjs diff/);
    assert.ok(readF(repo, 'AGENTS.md').includes('the lane-check rows'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the fast run in the other skills: ship, finish, core, decision sheet and defects', () => {
  const web = bootstrapRepo(SPLIT_FIXTURES.all), plain = bootstrapRepo(SPLIT_FIXTURES.noBrowser);
  try {
    const ship = skillOf(web.repo, 'skill-5-ship');
    assert.ok(between(ship, '## Step 4 ', '## Step 5 ').includes('has After shots only'));
    assert.ok(between(ship, '## Step 5.5 ', '## Step 6 ').includes('row b needs one After picture per ticket'));
    const step6 = between(ship, '## Step 6 ', '## Step 6.5 ');
    inOrder(step6, ['lane-check.mjs diff --base origin/<base>', 'fast guard (final)', 'git push -u origin'], 'Step 6');
    const plainShip = skillOf(plain.repo, 'skill-5-ship');
    for (const s of ['has After shots only', 'row b needs one After picture per ticket']) assert.ok(!plainShip.includes(s), `no browser test: ${s}`);
    assert.ok(readF(web.repo, '.claude/skills/skill-auto-pipeline/phase-ship-finish.md').includes('(not in a fast run'));
    const core = skillOf(web.repo, 'skill-auto-pipeline');
    assert.ok(core.includes('(a fast run: item 8 only'));
    assert.match(core, /^argument-hint: ".*\[--fast\][^"]*"$/m);
    const sheet = skillOf(web.repo, 'decision-sheet');
    for (const s of ['⏭ Test review: not run (fast run)', '⏭ Finish: not run (fast run)', 'open (fast run: listed under Findings, no finish step)',
      '`<n> (listed under Findings, no ticket: fast run)`']) assert.ok(sheet.includes(s), s);
    // the After-only browser line goes with the browser test module
    assert.ok(sheet.includes('says `After pictures` in place of `before/after pictures`'), 'browser test: After pictures');
    assert.ok(!skillOf(plain.repo, 'decision-sheet').includes('`After pictures`'), 'no browser test: no After pictures line');
    assert.ok(readF(web.repo, '.claude/skills/skill-auto-pipeline/defects.md').includes('ticket: none (fast run)'));
  } finally { for (const r of [web, plain]) rmSync(r.dir, { recursive: true, force: true }); }
});

test('checkParams: pipeline.fastLane needs risky paths and whole-number limits; null is the same as missing', () => {
  const errsOf = (edit) => { const p = JSON.parse(readFileSync(EXAMPLE, 'utf8')); edit(p); return render.checkParams(p); };
  const has = (fastLane, msg) => { const e = errsOf((p) => { p.pipeline.fastLane = fastLane; }); assert.ok(e.includes(msg), `${msg}: ${e.join('; ')}`); };
  has('x', 'pipeline.fastLane must be an object');
  has({}, 'pipeline.fastLane.riskyPaths must be a list of one or more texts');
  has({ riskyPaths: [] }, 'pipeline.fastLane.riskyPaths must be a list of one or more texts');
  has({ riskyPaths: [''] }, 'pipeline.fastLane.riskyPaths: an empty pattern matches every path');
  has({ riskyPaths: ['('] }, 'pipeline.fastLane.riskyPaths: "(" is not a valid regular expression');
  has({ riskyPaths: ['^a/'], maxFiles: 0 }, 'pipeline.fastLane.maxFiles must be a whole number from 1 to 50');
  has({ riskyPaths: ['^a/'], maxFiles: 51 }, 'pipeline.fastLane.maxFiles must be a whole number from 1 to 50');
  has({ riskyPaths: ['^a/'], maxLines: 1.5 }, 'pipeline.fastLane.maxLines must be a whole number from 1 to 5000');
  has({ riskyPaths: ['^a/'], extra: 1 }, 'pipeline.fastLane.extra is unknown (use riskyPaths, maxFiles, maxLines)');
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = { riskyPaths: ['^a/'] }; }), []);
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = { riskyPaths: ['^a/'], maxFiles: null }; }), []);
  assert.deepEqual(errsOf((p) => { p.pipeline.fastLane = null; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.fastLane; }), []);
});

test('FAST_LANE_DEFAULTS: each role list is valid and matches the risky paths of its role', () => {
  const d = render.FAST_LANE_DEFAULTS;
  assert.deepEqual(Object.keys(d).sort(), ['backend', 'e2e', 'frontend']);
  for (const [role, list] of Object.entries(d)) {
    for (const s of list) new RegExp(s);
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    p.pipeline.fastLane = { riskyPaths: list };
    assert.deepEqual(render.checkParams(p), [], role);
  }
  const hit = (role, f) => d[role].some((s) => new RegExp(s).test(f));
  for (const f of ['src/cases/case.controller.ts', 'apps/api/src/auth/jwt.ts', 'src/orders/order.entity.ts', '.env.example']) assert.ok(hit('backend', f), f);
  assert.ok(!hit('backend', 'scripts/stress/x.ts'));
  for (const f of ['src/router/index.ts', 'src/order.route.ts', 'src/route.ts', 'src/app.routes.ts', 'src/api/client.ts', 'src/apiClient.ts', 'src/api-client.ts', 'src/lib/ApiClient.tsx']) assert.ok(hit('frontend', f), f);
  for (const f of ['src/components/Button.tsx', 'src/routeHelper.ts', 'src/clientApi.ts']) assert.ok(!hit('frontend', f), f);
  for (const f of ['tests/fixtures/users.ts', 'playwright.config.ts', 'tests/global-setup.ts']) assert.ok(hit('e2e', f), f);
  assert.ok(!hit('e2e', 'tests/cases/list.spec.ts'));
  // the example answers carry the backend list
  assert.deepEqual(JSON.parse(readFileSync(EXAMPLE, 'utf8')).pipeline.fastLane, { riskyPaths: d.backend, maxFiles: 4, maxLines: 150 });
});

test('skill-1-plan writes the lane line in Step 5.5 and shows it in Step 7, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const s = skillOf(r, 'skill-1-plan');
      assert.ok(between(s, '````markdown', '## Step 5 ').includes('- **Lane**: <fast'), 'header template');
      const s5 = s.indexOf('## Step 5 '), s55 = s.indexOf('## Step 5.5 — Lane'), s6 = s.indexOf('## Step 6 ');
      assert.ok(s5 >= 0 && s5 < s55 && s55 < s6, 'Step 5.5 sits between Step 5 and Step 6');
      const lane = s.slice(s55, s6);
      for (const x of ['lane-check.mjs plan', '- **Lane**: fast', 'lane check error']) assert.ok(lane.includes(x), x);
      const note = between(s, '## Affected files', '## Breaking changes');
      for (const x of ['One path per item', 'the version raise']) assert.ok(note.includes(x), x);
      assert.ok(s.slice(s.indexOf('## Step 7')).includes('Show the lane line'), 'Step 7');
      assert.ok(!s.includes('@@'), 'leftover @@');
    }
  } finally {
    for (const r of [def, noCodex]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('skill-auto-validate-plan: a fast plan gets one Claude round, and a lane change to full starts a full round', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const [r, codex] of [[def.repo, true], [noCodex.repo, false]]) {
      const s = skillOf(r, 'skill-auto-validate-plan');
      const step0 = between(s, '## Step 0', '## Rounds');
      const said = step0.indexOf('Say which plan you resolved'), laneAt = step0.indexOf('- **Lane**: fast');
      assert.ok(said >= 0 && said < laneAt, 'lane bullet after "Say which plan you resolved"');
      assert.ok(step0.includes('`<max>` is 1'));
      const d = between(s, '### d. Continue or stop', '### e. Final edits check');
      const fe = d.indexOf('**Final edits check.**'), lc = d.indexOf('**Lane check.**'), st = d.indexOf('**Status.**');
      assert.ok(fe >= 0 && fe < lc && lc < st, 'Lane check between Final edits check and Status');
      for (const x of ['lane-check.mjs plan', 'lane: fast → full', 'counts as an accepted fix', 'Never set a `READY` status before one full round ran after the change']) assert.ok(d.includes(x), x);
      // the lane check runs after the edits of every round: also when the loop goes on (part 2)
      const cont = d.slice(d.indexOf('**Continue.**'), d.indexOf('**Final edits check.**'));
      assert.ok(cont.includes('first do part 4 (Lane check) on the edits of this round, then run round `k+1`'), 'Continue runs the lane check first');
      assert.ok(d.includes('It runs after the last edit of every round'));
      // a fast plan whose Claude validator fails gets the full round limit back
      assert.equal(s.includes('`<max>` becomes the `--max-rounds` value or 4, and this round is round `k` = 1 of it'), codex);
      assert.equal(s.includes('Codex skipped (fast plan)'), codex);
      assert.equal(s.includes('Codex skipped: fast plan'), codex);
      assert.equal(s.includes('Claude is OFF on a fast plan'), codex);
      assert.equal(d.includes('Run the Codex preflight of Step 0 before that round'), codex);
      assert.ok(!s.includes('@@'), 'leftover @@');
    }
  } finally {
    for (const r of [def, noCodex]) rmSync(r.dir, { recursive: true, force: true });
  }
});
