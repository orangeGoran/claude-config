// Tests for skills/bootstrap-project: parallel runs, plan 4: check slots.
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SKILL, EXAMPLE, node, readF, skillOf, pipelineOf, bootstrapRepo, pipelineBash, render, civOn, between } from './bootstrap-project-helpers.mjs';

// ---------------------------------------------------------------------------
// parallel runs, plan 4: check slots
// ---------------------------------------------------------------------------
const CHECK_SLOT_ROW = '| Test check-slot.mjs | `node --test .claude/scripts/check-slot.selftest.mjs` |';
const CHECK_SLOT_RULE = 'Bash(node .claude/scripts/check-slot.mjs *)';
const SLOT_WAIT = 'the row can wait in the test line first';

test('check-slot.mjs ships as a core script: its self-test passes, Commands row, allow rules and the launch preflight', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['check-slot.mjs', 'check-slot.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    // the self-test clears CHECK_SLOT_HELD and CI itself, so it passes inside a slot or in CI
    const env = { ...process.env, CHECK_SLOT_HELD: '1', CI: '1' };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/check-slot.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(CHECK_SLOT_ROW), f);
    assert.equal(CHECK_SLOT_ROW.split('|').length, 4);
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(CHECK_SLOT_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/check-slot.selftest.mjs)'));
    const r = pipelineBash(repo, ['run_commands'], 'printf "%s\\n" "${RUN_EXTRA_ALLOW[@]}"; echo ---; run_commands', { REPO: undefined });
    assert.equal(r.status, 0, r.stderr);
    const [rules, listed] = r.stdout.split('---\n');
    assert.ok(rules.split('\n').includes(CHECK_SLOT_RULE), rules);
    assert.ok(listed.split('\n').includes('node .claude/scripts/check-slot.mjs full'), listed);
    const fns = ['rule_matches', 'run_commands', 'check_run_permissions'];
    const without = pipelineBash(repo, fns, `ALLOW_RULES=(); for r in "\${RUN_EXTRA_ALLOW[@]}"; do [ "$r" = "${CHECK_SLOT_RULE}" ] || ALLOW_RULES+=("$r"); done; DENY_RULES=(); check_run_permissions`, { REPO: undefined });
    assert.equal(without.status, 1, without.stdout);
    assert.match(without.stdout, /FATAL: preflight[\s\S]*check-slot\.mjs full/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the three test rows run through check-slot.mjs in the test line, with the real command as a note', () => {
  const a = bootstrapRepo((p) => { p.stack.commands.testScoped = ''; return p; });
  const b = bootstrapRepo((p) => { p.stack.commands.testE2e = 'pnpm test:e2e'; p.stack.commands.testScoped = 'pnpm test -- <file>'; return p; });
  try {
    for (const f of ['AGENTS.md', 'README.md']) {
      assert.ok(readF(a.repo, f).includes('| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `pnpm test` in the test line) |'), f);
      assert.ok(readF(a.repo, f).includes('| Test (end to end) | not available yet |'), f);
      assert.ok(readF(a.repo, f).includes('| Test (one file) | not available yet |'), f);
      assert.ok(readF(b.repo, f).includes('| Test (end to end) | `node .claude/scripts/check-slot.mjs e2e` (runs `pnpm test:e2e` in the test line) |'), f);
      assert.ok(readF(b.repo, f).includes('| Test (one file) | `node .claude/scripts/check-slot.mjs one <file>` (runs `pnpm test -- <file>` in the test line) |'), f);
    }
    // the raw command keeps its rule, so a person can still run it
    assert.ok(JSON.parse(readF(a.repo, '.claude/settings.json')).permissions.allow.includes('Bash(pnpm test*)'));
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('checkParams: pipeline.shards and the check-slot marks', () => {
  const errsOf = (edit) => { const p = JSON.parse(readFileSync(EXAMPLE, 'utf8')); edit(p); return render.checkParams(p); };
  const has = (edit, re) => { const e = errsOf(edit); assert.ok(e.some((x) => re.test(x)), `${re}: ${e.join('; ')}`); };
  has((p) => { p.pipeline.shards = { full: 2 }; }, /^pipeline\.shards\.full is 2, but stack\.commands\.test has no <shard> mark$/);
  assert.deepEqual(errsOf((p) => { p.pipeline.shards = { full: 2 }; p.stack.commands.test = 'pnpm test --shard=<shard>/<shards>'; }), []);
  for (const v of [0, 17, 1.5]) has((p) => { p.pipeline.shards = { full: v }; }, /^pipeline\.shards\.full must be a whole number from 1 to 16$/);
  has((p) => { p.pipeline.shards = { unit: 2 }; }, /^pipeline\.shards\.unit is not a suite \(full, e2e\)$/);
  has((p) => { p.pipeline.shards = 3; }, /^pipeline\.shards must be an object$/);
  has((p) => { p.stack.commands.testE2e = 'pnpm test:e2e <file>'; }, /^stack\.commands\.testE2e may use only the marks <workers>, <shard>, <shards>$/);
  has((p) => { p.stack.commands.lint = 'pnpm lint --workers=<workers>'; }, /^stack\.commands\.lint may not use <workers>, <shard> or <shards> \(only test, testScoped and testE2e\)$/);
  has((p) => { p.stack.commands.test = 'node .claude/scripts/check-slot.mjs full'; }, /^stack\.commands\.test may not call check-slot\.mjs$/);
  assert.deepEqual(errsOf((p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; }), []);
  // testScoped: <workers> and <file> only, no self-call; pipeline.shards has no one key
  assert.deepEqual(errsOf((p) => { p.stack.commands.testScoped = 'pnpm vitest run --maxWorkers=<workers> <file>'; }), []);
  has((p) => { p.stack.commands.testScoped = 'pnpm vitest run --shard=<shard> <file>'; }, /^stack\.commands\.testScoped may use only the marks <workers>, <file>$/);
  has((p) => { p.stack.commands.testScoped = 'node .claude/scripts/check-slot.mjs one <file>'; }, /^stack\.commands\.testScoped may not call check-slot\.mjs$/);
  has((p) => { p.pipeline.shards = { one: 2 }; }, /^pipeline\.shards\.one is not a suite \(full, e2e\)$/);
});

test('the skill texts start every test row in the background, because it can wait in the test line', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const t3 = skillOf(repo, 'skill-3-test');
    assert.ok(t3.includes('The row waits in the test line first; its line `[check-slot] in line: <a> tickets ahead … waiting…` is not a failure'));
    assert.ok(t3.includes('add the counts of each shard'));
    assert.match(between(t3, 'Run the scoped command (AGENTS.md, **Commands**, "Test (one file)")', '2. All pass'), /run_in_background: true/);
    const agents = readF(repo, 'AGENTS.md');
    for (const s of ['the check-slot row', '.claude/scripts/check-slot.mjs', 'machine-wide test line', '"Test (one file)"',
      'start each of the three rows in the background (Bash `run_in_background: true`, `timeout: 7200000`)']) assert.ok(agents.includes(s), s);
    // a count per skill: each place that runs a test row (Test (one file), Test (full), Test (end to end)) has it once
    // skill-2-implement: Step 3 item 3, Step 4 item 4; skill-3-test: 2a item 1, the retry of Step 3 item 2a;
    // skill-4-verify: the re-test item (the example has a lint check, so no after-the-loop paragraph);
    // skill-auto-pipeline: the Scoped gate, the Final run, the Flaky rule, the Fix round, phase-verify, the Test gate of phase-document-commit;
    // skill-5-ship: the Step 3 checks, the "Test (one file)" item after a merge; skill-6-finish: item 6, item 8; test-review: item 4
    const want = { 'skill-2-implement': 2, 'skill-3-test': 2, 'skill-4-verify': 1, 'skill-auto-pipeline': 6, 'skill-5-ship': 2, 'skill-6-finish': 2, 'test-review': 1 };
    for (const [s, n] of Object.entries(want)) assert.equal((s === 'skill-auto-pipeline' ? pipelineOf(repo) : skillOf(repo, s)).split(SLOT_WAIT).length - 1, n, s);
    assert.ok(readF(repo, '.claude/agents/test-reviewer.md').includes('The caller runs every test row command in the background'));
    assert.match(between(skillOf(repo, 'test-review'), 'Run `command` exactly as given.', 'A command that is not bare'), /run_in_background: true/);
    // no "check slot" in the rendered Claude skills, agents, AGENTS.md or auto-pipeline.sh
    const texts = [['AGENTS.md', readF(repo, 'AGENTS.md')], ['auto-pipeline.sh', readF(repo, '.claude/scripts/auto-pipeline.sh')], ['skill-auto-pipeline', pipelineOf(repo)],
      ['test-reviewer.md', readF(repo, '.claude/agents/test-reviewer.md')]];
    for (const s of readdirSync(path.join(repo, '.claude/skills'))) if (s !== 'skill-auto-pipeline' && existsSync(path.join(repo, '.claude/skills', s, 'SKILL.md'))) texts.push([s, skillOf(repo, s)]);
    for (const [name, t] of texts) assert.ok(!/check slot/i.test(t), name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a lint check, skill-4-verify also starts the after-the-loop "Test (one file)" run in the background', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.stack.commands.lintCheck = ''; return p; });
  try {
    assert.equal(skillOf(repo, 'skill-4-verify').split(SLOT_WAIT).length - 1, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('drop_suite_marks deletes the marks of exactly one slug; a fresh launch and --cleanup call it, --resume does not', () => {
  const { dir, repo } = bootstrapRepo();
  const runs = path.join(dir, 'runs');
  mkdirSync(runs);
  try {
    const slug = '20261201-090000-demo';
    // a killed record leaves <mark>.tmp-<pid>: it goes too
    const drop = [`${slug}-suite-full.json`, `${slug}-suite-e2e.json`, `${slug}-suite-full.pending.json`, `${slug}-suite-full.json.tmp-48211`, `${slug}-suite-full.pending.json.tmp-7`];
    const keep = [`20261201-090001-other-suite-full.json`, `${slug}-suite-other-suite-full.json`, `${slug}.md`, `${slug}-suite-full.json.tmp-x`, `${slug}-suite-full.json.bak`, `20261201-090001-other-suite-full.json.tmp-1`];
    for (const f of [...drop, ...keep]) writeFileSync(path.join(runs, f), '{}');
    const r = pipelineBash(repo, ['drop_suite_marks'], `RUNS_DIR="$T_RUNS"; drop_suite_marks ${slug}; echo DONE`, { T_RUNS: runs });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /DONE/);
    assert.deepEqual(readdirSync(runs).sort(), [...keep].sort());
    // no matching file: exit 0
    const none = pipelineBash(repo, ['drop_suite_marks'], 'RUNS_DIR="$T_RUNS"; drop_suite_marks 20261201-090002-none; echo DONE', { T_RUNS: runs });
    assert.equal(none.status, 0, none.stderr);
    assert.match(none.stdout, /DONE/);
    const src = readF(repo, '.claude/scripts/auto-pipeline.sh');
    assert.ok(src.includes('  echo "== $slug =="\n  drop_suite_marks "$slug"\n'), 'the fresh launch drops the marks first');
    const cleanup = src.slice(src.indexOf('if [ "${1:-}" = "--cleanup" ]'), src.indexOf('# --- subcommand: resume'));
    assert.ok(cleanup.includes('rm -f "$RUNS_DIR/$slug-settings.json"\n  drop_suite_marks "$slug"\n'), 'cleanup drops the marks');
    const resume = src.slice(src.indexOf('# --- subcommand: resume'), src.indexOf('# --- launch'));
    assert.ok(!resume.includes('drop_suite_marks'), 'a resume keeps the marks');
    const n = spawnSync('bash', ['-n', path.join(repo, '.claude/scripts/auto-pipeline.sh')], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the suite-mark start lines take --version-file only with a version bump; no leftover @@', () => {
  const def = bootstrapRepo();
  const noBump = bootstrapRepo((p) => { p.changelog.versionFile = ''; return p; });
  try {
    // the command lines only (with their --base), not the prose that names the command
    const textOf = (r, s) => (s === 'skill-auto-pipeline' ? pipelineOf(r) : skillOf(r, s));
    const startOf = (r, s) => textOf(r, s).split('\n').filter((l) => /suite-mark\.mjs start \S+ --report/.test(l));
    for (const s of ['skill-3-test', 'skill-auto-pipeline']) {
      const withBump = startOf(def.repo, s);
      const without = startOf(noBump.repo, s);
      assert.ok(withBump.length >= 1 && withBump.length === without.length, `${s}: ${withBump.length} ${without.length}`);
      for (const l of withBump) assert.ok(l.includes('--base origin/<base> --version-file package.json`'), l);
      for (const l of without) assert.ok(l.includes('--base origin/<base>`') && !l.includes('--version-file'), l);
      for (const r of [def.repo, noBump.repo]) assert.ok(!textOf(r, s).includes('@@'), `${s} has a leftover @@`);
    }
    // one start full line (the Final run of ## Unit-suite runs) and one start e2e line (the plan's verify commands)
    for (const r of [def.repo, noBump.repo]) {
      const lines = startOf(r, 'skill-auto-pipeline');
      assert.equal(lines.length, 2, lines.join('\n'));
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start full')).length, 1);
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start e2e')).length, 1);
      // scope and flaky take the version file only with a version bump
      const scoped = pipelineOf(r).split('\n').filter((l) => /suite-mark\.mjs (scope|flaky) full/.test(l) && l.trim().startsWith('`'));
      // the Scoped gate scope, the Tests only scope and the flaky line
      assert.equal(scoped.length, 3, scoped.join('\n'));
      for (const l of scoped) assert.equal(l.includes('--version-file package.json'), r === def.repo, l);
      const scopeLines = scoped.filter((l) => l.includes('suite-mark.mjs scope full'));
      assert.equal(scopeLines.length, 2, scopeLines.join('\n'));
      for (const l of scopeLines) {
        const t = l.trim();
        assert.ok(t.endsWith('--report <report>`') || t.endsWith('--report <report> --only tests`'), t);
        if (r === def.repo) assert.ok(t.includes('--version-file package.json --report <report>'), t);
        else assert.ok(t.includes('--base origin/<base> --report <report>') && !t.includes('--version-file'), t);
      }
      // the Covers bullet of the Final run: one covers full line, with the version file only with a version bump
      const final = between(between(pipelineOf(r), '\n## Unit-suite runs\n', '\n## Phases\n'), '- **Final run**', '- **Flaky rule**');
      const coversLines = final.split('\n').filter((l) => l.includes('suite-mark.mjs covers full') && l.trim().startsWith('`'));
      assert.equal(coversLines.length, 1, coversLines.join('\n'));
      const want = r === def.repo ? '`node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base> --version-file package.json`' : '`node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base>`';
      assert.equal(coversLines[0].trim(), want);
    }
  } finally {
    for (const r of [def, noBump]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('the pipeline checks a suite mark before each full run: test step, regression gate, verify commands, test gate', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [def.repo, noSheet.repo]) {
      const pipe = pipelineOf(r);
      assert.ok(pipe.includes('invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`'));
      assert.ok(pipe.includes('its `suite mark` lines into the Timeline'));
    }
    const pipe = pipelineOf(def.repo);
    // the regression gate is the Scoped gate of ## Unit-suite runs; it has no start or record line of its own
    const gate = between(pipe, 'run the regression gate', 'Run every command in the plan');
    assert.ok(gate.includes('the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `regression gate`'), gate);
    for (const bad of ['suite-mark.mjs start full', 'suite-mark.mjs record full']) assert.ok(!gate.includes(bad), bad);
    // the Scoped gate: check full first, then scope full, then "Test (one file)", then the fallback to the Final run
    const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
    const scoped = between(units, '- **Scoped gate**', '- **Final run**');
    let at = -1;
    for (const want of ['`node .claude/scripts/suite-mark.mjs check full --report <report>`', 'Exit 0 → no run; Timeline `<gate>: skipped — <its output>`',
      '`node .claude/scripts/suite-mark.mjs scope full --base origin/<base>', 'run "Test (one file)" with the printed test files',
      'Exit 1 or 2 of `scope full`, or "Test (one file)" "not available yet" → the full run of the **Final run** below']) {
      const i = scoped.indexOf(want);
      assert.ok(i > at, `out of order or missing: ${want}`);
      at = i;
    }
    // the scope command reads the green run of the report (item 1 also names --report <report>, so check the line itself)
    const scopeLine = scoped.split('\n').find((l) => l.includes('suite-mark.mjs scope full'));
    assert.ok(scopeLine && scopeLine.includes('--report <report>'), scopeLine);
    for (const want of ['With a green full run (the full mark of the report), the change is the files changed since that run', 'the merged files count as changed']) {
      assert.ok(scoped.includes(want), want);
    }
    // the plan-verification bullet runs over several lines (the start e2e line has its version-file variants)
    const runAll = between(pipe, 'Run every command in the plan', '\n   - Copy its review order');
    for (const want of ['`node .claude/scripts/suite-mark.mjs check e2e --report <report>`', 'does not exit 0', 'wrapped in suite marks',
      '`node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>', '`node .claude/scripts/suite-mark.mjs record e2e --report <report>`',
      'no `check full`, no `record full` and no Flaky rule for the end-to-end suite']) {
      assert.ok(runAll.includes(want), want);
    }
    assert.ok(!runAll.includes('suite-mark.mjs check full'), 'the plan-verification bullet leaves "Test (full)" to the final run');
    assert.ok(!runAll.includes('as in the regression gate'), runAll);
    // after check e2e exits 1, covers e2e decides
    const coversAt = runAll.indexOf('When `check e2e` exits 1, run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`');
    assert.ok(coversAt > runAll.indexOf('check e2e --report <report>`'), runAll);
    for (const want of ['Timeline line `Test (end to end): covers e2e exit <code> — <its output>`', 'Exit 0 → do not run "Test (end to end)" (the line ends with `— skipped`)',
      'Exit 1 or 2 → run it, wrapped in `start` and `record` (suite `e2e`)']) {
      assert.ok(runAll.slice(coversAt).includes(want), want);
    }
    const item55 = between(pipe, '5. **Test gate.**', '6. **After the commit**');
    assert.ok(item55.includes('the Scoped gate of `## Unit-suite runs` (`unit-suite.md`), with `<gate>` = `test gate`'), item55);
    for (const bad of ['suite-mark.mjs start full', 'suite-mark.mjs record full']) assert.ok(!item55.includes(bad), bad);
    // the Final run: check full, start full, record full, in that order
    const final = between(units, '- **Final run**', '- **Flaky rule**');
    assert.ok(final.indexOf('check full') < final.indexOf('start full') && final.indexOf('start full') < final.indexOf('record full'), final);
    // without the sheet module there is no item 5.5
    assert.ok(!pipelineOf(noSheet.repo).includes('Test gate'));
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('one full unit-suite run per pipeline run: the Unit-suite runs section, its callers, and finish merges only on a conflict', () => {
  const def = bootstrapRepo();
  const noSheet = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    for (const r of [def.repo, noSheet.repo]) {
      const pipe = pipelineOf(r);
      // the section appears once, before ## Phases
      assert.equal(pipe.split('\n## Unit-suite runs\n').length, 2);
      assert.ok(pipe.indexOf('\n## Unit-suite runs\n') < pipe.indexOf('\n## Phases\n'));
      assert.ok(!pipe.includes('one full run as evidence'), 'Phases item 2 names the scoped gate');
      assert.ok(pipe.includes('runs the scoped fix loop and the scoped gate of `## Unit-suite runs` (`unit-suite.md`) as evidence (a full run only when that gate falls back to it)'));
      const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
      const scoped = between(units, '- **Scoped gate**', '- **Final run**');
      for (const want of ['when fewer files ran than were given, run one call per file', '(the final run covers them)', 'a scoped run records no mark']) assert.ok(scoped.includes(want), want);
      // a path with no test gets no run in the gate: only exit 1 or 2 of scope full falls back to the full run
      assert.ok(scoped.includes('they get no run here'));
      const flaky = between(units, '- **Flaky rule**', '- **Fix round**');
      let at = -1;
      for (const want of ['the failed-test count of the summary', 'SIGSEGV', 'suite-mark.mjs flaky full --base origin/<base>', '--file <f1> --file <f2>', 'Timeline line `flaky: <file>`', 'suite-mark.mjs record full']) {
        const i = flaky.indexOf(want);
        assert.ok(i > at, `out of order or missing: ${want}`);
        at = i;
      }
      assert.ok(flaky.includes('`/skill-3-test` Step 3 item 2a decides, as today (its pass records nothing)'));
      // the Flaky rule writes the fix-round line before it hands the run over
      const failedLine = flaky.indexOf('first write the Timeline line `<gate>: full run failed — fix round`');
      assert.ok(failedLine >= 0, flaky);
      assert.ok(failedLine < flaky.indexOf('The run failed, as today'), 'before "The run failed, as today"');
      assert.ok(failedLine < flaky.indexOf('`/skill-3-test` Step 3 item 2a decides'), 'before "item 2a decides"');
      // the Final run: Suite result → Covers → Tests only → Suite cut
      const final = between(units, '- **Final run**', '- **Flaky rule**');
      const [resAt, covAt, onlyAt, cutAt] = ['- **Suite result**', '- **Covers**', '- **Tests only**', '- **Suite cut**'].map((x) => final.indexOf(x));
      assert.ok(resAt >= 0 && resAt < covAt && covAt < onlyAt && onlyAt < cutAt, final);
      const coversBullet = between(final, '- **Covers**', '- **Tests only**');
      for (const want of ['covers full --report <report> --base origin/<base>', 'Timeline line `<gate>: covers full exit <code> — <its output',
        'the line ends with `— skipped`', '`Test (full): skipped — <its output> (suite-mark covers)`', 'full run failed — fix round',
        'tests only failed — fix round', '`suite full between sessions: exit` line, if any, is not `exit 1`', 'Exit 1 or 2 → the next bullet.']) {
        assert.ok(coversBullet.includes(want), want);
      }
      const onlyBullet = between(final, '- **Tests only**', '- **Suite cut**');
      for (const want of ['--report <report> --only tests', '"Test (one file)" is available', 'run "Test (one file)" with the printed test files',
        'Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)', 'it records no mark', '0 to run (suite-mark scope)',
        'tests only failed — fix round', 'Exit 1 or 2 → Timeline', 'deletes the mark before that suite']) {
        assert.ok(onlyBullet.includes(want), want);
      }
      assert.ok(final.includes('Any other case (no file,') && between(final, '- **Suite result**', '- **Covers**').includes('→ the next bullet.'), 'an unusable result goes to Covers');
      const cut = between(final, '- **Suite cut**', 'The ordinary path');
      assert.ok(cut.includes('**Covers** did not skip') && cut.includes('**Tests only** did not apply'), cut);
      assert.ok(!units.includes('@@'), 'no leftover @@');
      assert.ok(flaky.includes('the **Covers** bullet or the **Tests only** bullet'), 'the Flaky rule turns off Tests only too');
      const fix = units.slice(units.indexOf('- **Fix round**'));
      assert.ok(fix.includes('without the **Covers** bullet'));
      assert.ok(fix.includes('without the **Tests only** bullet'));
      assert.ok(fix.includes('a failed **Tests only** run keeps the green mark'));
      for (const want of ['the type check and the check-only lint (or "Lint") for the touched files', '`fix(<scope>): fix the final unit-suite run`', 'Still failing → the stop state of the caller']) {
        assert.ok(fix.includes(want), want);
      }
      // the stop-at-verify mode and the commit mode run the Final run; item 6 runs it before git status --porcelain
      assert.ok(between(pipe, '## If `--stop-after=verify`', '## If `--stop-after=commit`').includes('First, do the Final run of `## Unit-suite runs`'));
      const item6 = between(pipe, '6. **Commit**', '**commit mode:**');
      assert.ok(item6.indexOf('do the Final run of `## Unit-suite runs`') >= 0 && item6.indexOf('do the Final run') < item6.indexOf('1. `git status --porcelain`'), item6);
      assert.ok(item6.includes('In `--stop-after=commit` mode only'));
      // the commit rules name the final-run fix commit
      assert.ok(pipe.includes('except the merge commit when `<base>` moved and one fix commit of the Final run'));
    }
    const pipe = pipelineOf(def.repo);
    assert.ok(pipe.includes('(the test step, the regression gate, the decision-sheet test gate, finish Part 1)'));
    assert.ok(pipe.includes('item 7.6 can add one fix commit, one merge commit and one checks commit, and one fix commit of the Final run'));
    assert.ok(pipe.includes('In finish Part 4, the same commit comes before the body.'));
    const plain = pipelineOf(noSheet.repo);
    assert.ok(plain.includes('- **Scoped gate** (the test step, the regression gate):'));
    for (const bad of ['finish Part', 'Test gate']) assert.ok(!plain.includes(bad), bad);
    // skill-2-implement names the final run for "Test (full)"
    const t2 = skillOf(def.repo, 'skill-2-implement');
    assert.ok(t2.includes('skip that run too: the pipeline\'s final unit-suite run runs "Test (full)")'));
    assert.ok(t2.includes('the pipeline\'s final unit-suite run runs "Test (full)" on the final tree, and `/skill-3-test` Step 3 runs "Test (end to end)"'));
    assert.ok(!/`\/skill-3-test` Step 3 runs (it|them)\b/.test(t2), 'no sentence says that skill-3-test Step 3 runs "Test (full)"');
    // skill-6-finish: Merge only on conflict before the merge item; the Final run before the body; the scoped gate in Part 1
    const fin = skillOf(def.repo, 'skill-6-finish');
    const part3 = between(fin, '## Part 3: Merge the base', '## Part 4');
    assert.equal(fin.split('**Merge only on conflict**').length, 2);
    let pos = -1;
    for (const want of ['**Merge only on conflict**', '`gh pr view <PR#> --json mergeable --jq .mergeable`', '`CONFLICTING`', '`MERGEABLE`', 'finish part 3: done (not merged: mergeable', '`UNKNOWN`', '1. Read `.claude/skills/skill-5-ship/SKILL.md`']) {
      const i = part3.indexOf(want);
      assert.ok(i > pos, `out of order or missing: ${want}`);
      pos = i;
    }
    // what each answer does, not only the order of the words
    assert.ok(part3.includes('`CONFLICTING` → items 1 to 7 below.'), 'CONFLICTING merges');
    assert.ok(part3.includes('`MERGEABLE` → no merge and no checks: write `- base: not merged (mergeable)`'), 'MERGEABLE does not merge');
    assert.ok(part3.includes('Any other answer (`UNKNOWN`, empty) or a failed call → items 1 to 7 below'), 'UNKNOWN or a failed call merges');
    const part4 = fin.slice(fin.indexOf('## Part 4'));
    const finalAt = part4.indexOf('**The final run.**');
    assert.ok(finalAt >= 0 && finalAt < part4.indexOf('--body-file'), 'the Final run comes before the body');
    assert.ok(part4.indexOf('--json state') < part4.indexOf('git push'));
    for (const want of ['with its Fix round', 'finish part 4: committed', 'fix the final unit-suite run']) assert.ok(part4.includes(want), want);
    assert.ok(part4.includes('`covers full` exits 0 and nothing runs'), 'Part 4 names the covers full skip');
    assert.ok(part4.includes('its **Tests only** bullet runs only those files'), 'Part 4 names the tests-only run');
    // the Fix round writes edit lines before each edit, and Step 0 puts those files back on a resume
    const fixEdits = part4.indexOf('`finish part 4: edit <path> <hash>`');
    assert.ok(part4.indexOf('`finish part 4: started`') >= 0 && fixEdits > part4.indexOf('`finish part 4: started`'), 'started line before the edit lines');
    assert.ok(fixEdits < part4.indexOf('finish part 4: committed'), 'edit lines before the commit');
    const step0 = between(fin, '## Step 0', '## Resume');
    assert.ok(step0.includes('no `finish part 4: committed`, and every file is named by a `finish part 4: edit` line'), 'Step 0 knows the Part 4 edit lines');
    assert.ok(step0.includes('Part 4 does the final run again.'), 'Step 0 resumes the final run');
    assert.ok(between(fin, '## Part 1', '## Part 2').includes('run the Scoped gate of `.claude/skills/skill-auto-pipeline/unit-suite.md`, section `## Unit-suite runs`'));
    const descLine = fin.split('\n').find((l) => l.startsWith('description: '));
    assert.ok(descLine.includes('merges the base branch when the PR has a conflict'));
    assert.doesNotMatch(fin, /—/);
    assert.match(readF(def.repo, 'AGENTS.md'), /merges `[^`]+` when the PR has a conflict, tests again and pushes/);
  } finally {
    for (const r of [def, noSheet]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('skill-3-test wraps each full command in start and record, and records nothing after a failure or a retry', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const t = skillOf(repo, 'skill-3-test');
    assert.match(t, /argument-hint: "\[plan file \| pattern \| all\] \[--unattended\] \[--report <report \.md> --base <base>\]"/);
    const step3 = between(t, '## Step 3', '## Step 4');
    for (const want of ['Right before the full command, run `node .claude/scripts/suite-mark.mjs start <suite>', 'Do not edit a file while a full command runs.',
      'run `node .claude/scripts/suite-mark.mjs record <suite> --report <report>`', 'suite mark: <suite> recorded (<n> files)',
      'passed through a retry', 'never run `record` after them', 'only when `--report` is given']) {
      assert.ok(step3.includes(want), want);
    }
    assert.ok(step3.indexOf('suite-mark.mjs start') < step3.indexOf('suite-mark.mjs record'));
    assert.ok(t.includes('Without `--report`, run no `suite-mark` command.'));
    // with --report, the unit suite runs the Scoped gate of the pipeline; without it, "Test (full)" as before
    for (const want of ['run its Scoped gate with `<gate>` = `test step`, in place of "Test (full)"', 'section `## Unit-suite runs`',
      'test step: no scoped tests — <line 1>; no test: <list> (the final run covers them)', '"Test (end to end)", and a run without `--report`, stay as written in this item.']) {
      assert.ok(step3.includes(want), want);
    }
    assert.ok(step3.includes('Run each full test command once per tree state, not scoped (AGENTS.md, **Commands**, "Test (full)"'));
    // item 2: the node --test failure markers; item 2a: the Flaky rule first
    assert.ok(step3.includes('`not ok` lines and the `# fail <n>` line (`node --test`)'));
    assert.ok(step3.includes('2a. With `--report`, the Flaky rule of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`## Unit-suite runs`) runs first'));
    assert.ok(t.includes('a rerun alone under the Flaky rule, is not a partial run'));
    assert.ok(t.includes('Step 3 runs the evidence gate.') && !t.includes('Step 3 runs the full suites.'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: "Test (full)" is the Final run after both merge outcomes and in a retry; suite-mark check exits 0 reuses it; lint and the type check still run', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const step3 = between(skillOf(repo, 'skill-5-ship'), '## Step 3 — Checks', '## Step 3.5');
    assert.ok(step3.includes('One exception: unattended with `--report`, "Test (full)" is the Final run of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`## Unit-suite runs`): it reuses a green run that `suite-mark.mjs check full` reports unchanged, or skips a suite that `suite-mark.mjs covers full` reports not covered, after either merge outcome and in a retry, and reruns flaky files alone (below).'));
    const reuse = between(step3, '**Reuse of a green suite.**', '\n\n');
    for (const want of ['after both merge outcomes and in a retry, "Test (full)" is the Final run', 'do its Final run (with its Flaky rule and its Fix round)',
      'Else the Final run\'s **Covers** bullet can skip it: the PR-body Verification row is then `Test (full): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line.',
      '`node .claude/scripts/suite-mark.mjs check full --report <report>`',
      '`node .claude/scripts/suite-mark.mjs check e2e --report <report>`', 'reused — green run at <HH:MM from the check output>, no counted file changed (suite-mark)',
      'The lint and the type check still run.', 'Its **Tests only** bullet can run only the changed test files']) {
      assert.ok(reuse.includes(want), want);
    }
    // the PR-body template row names the scope suffix too
    assert.ok(between(skillOf(repo, 'skill-5-ship'), '### Verification', '### Code review').includes('(suite-mark scope)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: one end-to-end flow (check e2e, then covers e2e) for both merge outcomes; the skipped row counts as skipped', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const step3 = between(ship, '## Step 3 — Checks', '## Step 3.5');
    const first = 'and reruns flaky files alone (below).';
    const second = 'A second: an end-to-end suite that `suite-mark.mjs check e2e` reports unchanged or `suite-mark.mjs covers e2e` reports not covered, after either merge outcome (below).';
    assert.ok(step3.includes(`${first} ${second}`), 'the second exception follows the first');
    const reuse = between(step3, '**Reuse of a green suite.**', '\n\n');
    for (const want of ['after both merge outcomes', 'Exit 1 → run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`',
      '`Test (end to end): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line', 'Any other exit → run it.',
      'Any other case (interactive, or an exit the flow above does not skip) → run the suite as above; after a merge that brought commits, "Test (full)" is the Final run too.']) {
      assert.ok(reuse.includes(want), want);
    }
    // one rule for "Test (full)": the Final run, also in a retry
    for (const gone of ['"Test (full)" always runs', 'a retry never reuses "Test (full)"', 'the "Test (full)" reuse of the paragraph above does not apply']) {
      assert.ok(!step3.includes(gone), gone);
    }
    // the flaky pass exception follows the flaky rule; the stop rules name the Fix round
    assert.ok(step3.includes('A "flaky" test is a failure that you report, not a pass. Unattended with `--report`, a test file that the Flaky rule of the Final run ran again alone and that passed counts as a pass; name it in the Verification row.'));
    assert.ok(step3.includes('A failing check → stop, except a failed Final run (unattended with `--report`), which gets its Fix round and its fix commit (`fix the final unit-suite run`) before the push.'));
    assert.ok(step3.includes('Each failure is a stop, as above, except a failed Final run (unattended with `--report`), which gets its Fix round and its fix commit before the push.'));
    assert.ok(between(ship, '### Verification', '### Code review').includes('the `Test (full)` row may end with `(flaky: <file>, …)`'));
    // the BLOCKED stop for a changed file is only for "Already up to date" without a retry
    assert.ok(step3.includes('- Unattended, after "Already up to date" with no `<merge>` (no retry): stop with `BLOCKED: a check changed <file> on an unchanged tree`'), step3);
    // a merge that brought commits is no longer a reason to run the end-to-end suite
    assert.ok(!reuse.includes('a merge that brought commits, exit 1 or 2'), reuse);
    assert.ok(reuse.indexOf('check e2e --report') < reuse.indexOf('covers e2e --report'));
    // the Verification table and the Checks: line rule
    // inside the body block without the em dash (the block has none): the row is named by its end
    assert.ok(between(ship, '### Verification', '### Code review').includes('`(suite-mark covers)`'));
    assert.ok(ship.includes('A `Test (full)` or `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too.'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: after a merge that brought commits, the checks run in order from the merge commit, also on a retry', () => {
  const withRefresh = bootstrapRepo((p) => { p.stack.commands.refresh = 'pnpm build:shared'; return p; });
  const without = bootstrapRepo();
  try {
    const after = (r) => between(between(skillOf(r, 'skill-5-ship'), '## Step 3 — Checks', '## Step 3.5'), '**After a merge that brought commits**', 'When a check changes a tracked file');
    const a = after(withRefresh.repo);
    assert.ok(!a.includes('<sha>'), 'no pinned base of a pilot run');
    for (const want of ['`git rev-list --merges origin/<base>..HEAD`', 'newest first', '`git merge-base --is-ancestor <m>^2 origin/<base>`',
      'The first one that exits 0 merged the base: note its hash as `<merge>`', 'A merge whose second parent is not on the base (a merge of another branch) is not `<merge>`',
      'Step 2 printed "Already up to date" and `<merge>` exists', 'so the retry runs them again; a check that changes a tracked file is handled as after a merge',
      'gets its follow-up commit only after the last check passed']) {
      assert.ok(a.includes(want), want);
    }
    const order = ['The "Refresh (after a merge)" command', '"Type check", then the check-only lint', '"Test (one file)" for each file that both sides changed',
      '`git merge-base <merge>^1 <merge>^2`', '`git diff --name-only <mb> <merge>^1`', '`git diff --name-only <mb> <merge>^2`', '- The Final run (unattended with `--report`), else "Test (full)".', '- "Test (end to end)", when the plan\'s checks include it: the end-to-end flow'];
    let at = -1;
    for (const want of order) {
      const i = a.indexOf(want);
      assert.ok(i > at, `out of order or missing: ${want}`);
      at = i;
    }
    // without the answer: no refresh bullet, the rest stays
    const b = after(without.repo);
    assert.ok(!b.includes('Refresh (after a merge)'), b);
    assert.ok(b.includes('"Type check", then the check-only lint'));
    for (const r of [withRefresh.repo, without.repo]) assert.ok(!skillOf(r, 'skill-5-ship').includes('@@'), 'leftover @@');
  } finally {
    for (const r of [withRefresh, without]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('ship: the merge recipe picks the newest merge of the base, not a later merge of another branch', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ship-merge-test-'));
  const g = (...args) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
    { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  const commit = (f, text, msg) => { put(f, text); g('add', f); g('commit', '-q', '-m', msg); };
  // the two commands of skill-5-ship Step 3, "After a merge that brought commits", taken from the template text, with main as the base
  const after = between(readFileSync(path.join(SKILL, 'templates/core/dot-claude/skills/skill-5-ship/SKILL.md'), 'utf8'), '**After a merge that brought commits**', '\n\n');
  const cmds = [...after.matchAll(/`(git (?:rev-list|merge-base) [^`]*)`/g)].map((x) => x[1]);
  const list = cmds.find((c) => c.startsWith('git rev-list --merges'));
  const isBase = cmds.find((c) => c.startsWith('git merge-base --is-ancestor'));
  assert.equal(list, 'git rev-list --merges origin/<base>..HEAD', cmds.join('\n'));
  assert.equal(isBase, 'git merge-base --is-ancestor <m>^2 origin/<base>', cmds.join('\n'));
  const argv = (c, m) => c.replaceAll('origin/<base>', 'main').replaceAll('<m>', m ?? '').split(' ').slice(1);
  const findMerge = () => {
    for (const m of g(...argv(list)).split('\n').filter(Boolean)) {
      if (spawnSync('git', argv(isBase, m), { cwd: dir }).status === 0) return m;
    }
    return null;
  };
  try {
    g('init', '-q', '-b', 'main');
    commit('src/app.js', 'export const app = 1;\n', 'base');
    g('checkout', '-q', '-b', 'work');
    commit('src/work.js', 'export const work = 1;\n', 'work');
    assert.equal(findMerge(), null, 'no merge yet');
    g('checkout', '-q', 'main');
    commit('src/orders.controller.js', 'export const orders = 1;\n', 'base moves');
    g('checkout', '-q', 'work');
    g('merge', '-q', '--no-edit', 'main');
    const baseMerge = g('rev-parse', 'HEAD');
    // a later merge of another branch (not on the base)
    g('checkout', '-q', '-b', 'side', 'main~1');
    commit('src/side.js', 'export const side = 1;\n', 'side');
    g('checkout', '-q', 'work');
    g('merge', '-q', '--no-edit', 'side');
    assert.notEqual(g('rev-parse', 'HEAD'), baseMerge);
    assert.equal(g('rev-list', '--merges', '--max-count=1', 'main..HEAD'), g('rev-parse', 'HEAD'), 'the newest merge alone would be the side merge');
    assert.equal(findMerge(), baseMerge);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('stack.commands.refresh: a Commands row after Install, an allow rule, and "not available yet" when empty', () => {
  const withRefresh = bootstrapRepo((p) => { p.stack.commands.refresh = 'pnpm build:shared'; return p; });
  const without = bootstrapRepo();
  try {
    for (const f of ['AGENTS.md', 'README.md']) {
      const lines = readF(withRefresh.repo, f).split('\n');
      const i = lines.indexOf('| Refresh (after a merge) | `pnpm build:shared` |');
      assert.ok(i > 0, f);
      assert.match(lines[i - 1], /^\| Install \|/, f);
      assert.ok(readF(without.repo, f).includes('| Refresh (after a merge) | not available yet |'), f);
    }
    // the example's `pnpm build` rule already covers `pnpm build:shared` (dedupeRules), so a refresh with no such neighbour shows its own rule
    const allowOf = (r) => JSON.parse(readF(r, '.claude/settings.json')).permissions.allow;
    assert.ok(allowOf(withRefresh.repo).includes('Bash(pnpm build*)'));
    const own = bootstrapRepo((p) => { p.stack.commands.refresh = 'git submodule update --init --recursive'; return p; });
    try {
      assert.ok(allowOf(own.repo).includes('Bash(git submodule update --init --recursive*)'), allowOf(own.repo).join('\n'));
    } finally { rmSync(own.dir, { recursive: true, force: true }); }
    assert.ok(!allowOf(without.repo).some((x) => x.includes('submodule update --init --recursive')));
  } finally {
    for (const r of [withRefresh, without]) rmSync(r.dir, { recursive: true, force: true });
  }
});

test('checkParams: pipeline.e2ePaths is a list of valid, non-empty regular expressions; refresh is one bare command', () => {
  const errsOf = (edit) => {
    const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    edit(p);
    return render.checkParams(p);
  };
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = 'x'; }).includes('pipeline.e2ePaths must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = ['(']; }).includes('pipeline.e2ePaths: "(" is not a valid regular expression'));
  assert.ok(errsOf((p) => { p.pipeline.e2ePaths = ['']; }).includes('pipeline.e2ePaths: an empty pattern matches every path'));
  assert.deepEqual(errsOf((p) => { p.pipeline.e2ePaths = ['^src/']; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.e2ePaths; }), []);
  // pipeline.unitPaths has the same rule (suite-mark.mjs covers full reads it)
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = 'x'; }).includes('pipeline.unitPaths must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = ['(']; }).includes('pipeline.unitPaths: "(" is not a valid regular expression'));
  assert.ok(errsOf((p) => { p.pipeline.unitPaths = ['']; }).includes('pipeline.unitPaths: an empty pattern matches every path'));
  assert.deepEqual(errsOf((p) => { p.pipeline.unitPaths = ['^src/']; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.unitPaths; }), []);
  assert.ok(errsOf((p) => { p.stack.commands.refresh = 'pnpm build && rm x'; }).some((e) => /command "pnpm build && rm x" has a shell operator/.test(e)));
  assert.deepEqual(errsOf((p) => { p.stack.commands.refresh = 'pnpm build:shared'; }), []);
});

test('plan validation runs max 4 rounds with an early stop, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const v = skillOf(r, 'skill-auto-validate-plan');
      assert.match(v, /^## Rounds \(max `<max>`, default 4\)$/m);
      for (const want of ['Never run a fifth round', 'RAISED BEFORE (round <m>, F<id>)', '### e. Final edits check', 'READY (round <max> edits self-checked)',
        '**Accepted fix.**', '**Continue.**', 'Do not set a status', 'Raised before:', 'The first rule that matches wins', 'must not break what was correct',
        'step e does not end the loop', 'do not try a third time', 'one the owner deferred or answered with no plan change',
        // a blocking finding counts as an accepted fix only when its fix reached the plan
        'VALID or PARTIALLY VALID and you applied its fix to the plan',
        // after a rollback, the round snapshot is taken again, so the next diff does not show the rollback
        'Then take this round\'s snapshot again (`cp <plan-file> .plans/.validations/<plan-base>-pre-round-<n>.md`)',
        // the step a rollback restores the snapshot taken before the previous round's edits
        'cp .plans/.validations/<plan-base>-pre-round-<n-1>.md <plan-file>']) {
        assert.ok(v.includes(want), `${r}: ${want}`);
      }
      // the stop rules live in step d itself, not only in the final report
      const stepD = between(v, '### d. Continue or stop', '### e. Final edits check');
      for (const want of ['`k` = `<max>`, round `<max>` had an accepted fix, and step e ran → `READY (round <max> edits self-checked)`',
        '`k` < `<max>` → first do part 4 (Lane check) on the edits of this round, then run round `k+1`. Do not set a status']) {
        assert.ok(stepD.includes(want), `${r}: step d: ${want}`);
      }
      assert.doesNotMatch(v, /@@/);
      assert.doesNotMatch(v, /max 2 round/i);
      assert.doesNotMatch(v, /third round/);
      assert.ok(!v.includes('`k` < 2'));
      assert.ok(skillOf(r, 'skill-1-plan').includes('all rounds (max 4; most plans stop earlier)'));
      // the conductor's --max-rounds <n> goes on to the validation (conductor plan 3b, D13)
      assert.ok(skillOf(r, 'skill-1-plan').includes('`--max-rounds <n>`'));
      assert.ok(skillOf(r, 'skill-1-plan').includes('.plans/<plan-file>.md --max-rounds <n>'));
      const agents = readF(r, 'AGENTS.md');
      assert.ok(agents.includes('(max 4 rounds, or `--max-rounds <1-4>`; it stops after a round with no accepted fix and no open regression)'));
      assert.ok(!agents.includes('(max 2 rounds)'));
    }
    // only the Codex variant names an OFF validator in a READY status
    assert.ok(skillOf(def.repo, 'skill-auto-validate-plan').includes('READY (round <max> edits self-checked; <Codex|Claude> OFF)'));
    assert.ok(!skillOf(noCodex.repo, 'skill-auto-validate-plan').includes('<Codex|Claude> OFF'));
    const offRule = ['Never a plain `READY` then', 'Do not run one more round only to retry the OFF validator'];
    const defD = between(skillOf(def.repo, 'skill-auto-validate-plan'), '### d. Continue or stop', '### e. Final edits check');
    const noD = between(skillOf(noCodex.repo, 'skill-auto-validate-plan'), '### d. Continue or stop', '### e. Final edits check');
    for (const want of offRule) {
      assert.ok(defD.includes(want), want);
      assert.ok(!noD.includes(want), want);
    }
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(noCodex.dir, { recursive: true, force: true });
  }
});

test('unusedParts offers codexInVerify only while the codex module is on and the setting is false', async () => {
  const { unusedParts } = await import('../skills/bootstrap-project/scripts/render.mjs');
  const base = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const keys = (p) => unusedParts(p).map((i) => `${i.group}:${i.key}`);
  assert.equal(base().pipeline.codexInVerify, undefined);
  assert.ok(!keys(base()).includes('setting:codexInVerify'));
  const no = base();
  no.pipeline.codexInVerify = false;
  assert.ok(keys(no).includes('setting:codexInVerify'));
  const noCodex = base();
  noCodex.modules.codex = false;
  assert.match(unusedParts(noCodex).find((i) => i.key === 'codex').what, /the finished code in each verify round/);
  assert.ok(!keys(civOn(base())).includes('setting:codexInVerify'));
  const off = base();
  off.modules.codex = false;
  assert.ok(!keys(off).includes('setting:codexInVerify'));
});

test('a repo with submodules gets git -C <submodule> rules, and the checkout rule takes a plain sha and --detach', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-sub-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    writeFileSync(path.join(dir, '.gitmodules'), '[submodule "contracts"]\n\tpath = contracts\n\turl = https://example.test/contracts.git\n'
      + '[submodule "bad"]\n\tpath = has space\n\turl = https://example.test/bad.git\n');
    assert.deepEqual(render.submodulePaths(dir), ['contracts']);
    const params = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    const allowOf = (repo) => JSON.parse(render.renderAll(params, { repo }).find((f) => f.path === '.claude/settings.json').content).permissions.allow;
    const allow = allowOf(dir);
    for (const v of ['fetch', 'status', 'rev-parse', 'log', 'merge-base', 'checkout', 'switch --detach']) assert.ok(allow.includes(`Bash(git -C contracts ${v}*)`), v);
    const matches = (cmd) => allow.some((a) => { const m = /^Bash\((.*)\*\)$/.exec(a); return m && cmd.startsWith(m[1]); });
    assert.ok(matches('git -C contracts checkout 52adfb603fdf948be14b7897cc6799a3df152e3f'));
    assert.ok(matches('git -C contracts checkout --detach 52adfb603fdf948be14b7897cc6799a3df152e3f'));
    assert.ok(!allow.some((a) => a.includes('has space')));
    // no grep: git grep -O starts a program
    assert.ok(!allow.includes('Bash(git -C contracts grep*)'));
    rmSync(path.join(dir, '.gitmodules'));
    assert.ok(!allowOf(dir).some((a) => a.startsWith('Bash(git -C ')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the contracts-jump module is off by default; turned on, it renders its skill and its AGENTS.md line and verify passes', () => {
  const def = bootstrapRepo();
  const on = bootstrapRepo((p) => { p.modules['contracts-jump'] = true; return p; });
  try {
    assert.equal(existsSync(path.join(def.repo, '.claude/skills/contracts-jump/SKILL.md')), false);
    assert.ok(!readF(def.repo, 'AGENTS.md').includes('/contracts-jump'));
    const u = node('render.mjs', ['.', '--unused', '--json'], def.repo);
    assert.equal(u.status, 0, u.stderr);
    const item = JSON.parse(u.stdout).find((i) => i.group === 'module' && i.key === 'contracts-jump');
    assert.ok(item, 'listed as an unused module');
    assert.equal(item.turnOn, 'modules["contracts-jump"] = true');

    const skill = readF(on.repo, '.claude/skills/contracts-jump/SKILL.md');
    assert.doesNotMatch(skill, /@@/);
    assert.match(skill, /^name: contracts-jump$/m);
    assert.match(skill, /origin\/develop/, 'the base branch of the example answers is rendered');
    assert.ok(readF(on.repo, 'AGENTS.md').includes('- `/contracts-jump` holds the rules of a contracts jump plan.'));
    const v = node('verify.mjs', ['.', '--registry', path.join(on.dir, 'none.json'), '--json'], on.repo);
    assert.deepEqual(JSON.parse(v.stdout).failed, [], v.stdout);

    assert.equal(render.moduleOn({ modules: {} }, 'contracts-jump'), false);
    assert.equal(render.moduleOn({ modules: { 'contracts-jump': true } }, 'contracts-jump'), true);
    assert.equal(render.moduleOn({ modules: {} }, 'codex'), true);
    assert.deepEqual(render.DEFAULT_OFF, ['contracts-jump']);
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(on.dir, { recursive: true, force: true });
  }
});

test('the step gate reads the worktree the commit runs in, and blocks a commit whose folder it cannot tell', () => {
  const { dir, repo } = bootstrapRepo();
  const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...a], { cwd, stdio: 'pipe' });
  const wt = path.join(dir, 'wt'), wt2 = path.join(dir, 'wt2');
  const other = path.join(dir, 'other repo'), other2 = path.join(dir, 'other2'), qa = path.join(dir, 'QA-tool');
  try {
    g(repo, 'add', '-A');
    g(repo, 'commit', '-qm', 'init');
    g(repo, 'worktree', 'add', '-q', '-b', 'auto/x', wt);
    g(repo, 'worktree', 'add', '-q', '-b', 'feat/y', wt2);
    for (const r of [other, other2, qa]) { mkdirSync(r); g(r, 'init', '-q', '-b', 'main'); }
    for (const r of [wt, wt2, other, other2, qa]) {
      writeFileSync(path.join(r, 'feature.js'), 'export const x = 1;\n');
      g(r, 'add', 'feature.js');
    }
    const script = path.join(repo, '.claude/scripts/workflow-guard.sh');
    const guard = (command, cwd, jsonCwd, env) => spawnSync('bash', [script], {
      cwd, encoding: 'utf8', env: { ...process.env, ...(env || {}) },
      input: JSON.stringify({ tool_input: { command }, ...(jsonCwd ? { cwd: jsonCwd } : {}) }),
    });
    const blocked = (r, re = /BLOCKED/) => { assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, re); };
    // a cd into the auto/* worktree reads that worktree (before: the hook's folder, main → blocked)
    assert.equal(guard(`cd ${wt} && git commit -m "feat: x"`, repo).status, 0);
    // a -C into a linked worktree of the same repo is checked (before: taken for another repo → passed)
    blocked(guard(`git -C ${wt2} commit -m "feat: x"`, repo));
    // a plain commit in a linked worktree, with the main checkout's guard
    blocked(guard('git commit -m "feat: x"', wt2));
    assert.equal(guard('git commit -m "feat: x"', wt).status, 0);
    // the folder of the hook input wins over the hook process's own folder
    assert.equal(guard('git commit -m "feat: x"', repo, wt).status, 0);
    blocked(guard('git commit -m "feat: x"', repo, wt2));
    // another repo still passes, also through cd with a quoted path that has a space
    assert.equal(guard(`cd "${other}" && git commit -m x`, repo).status, 0);
    // shell order: two relative cd's, two -C's
    assert.equal(guard(`cd ${dir} && cd wt && git commit -m x`, repo).status, 0);
    blocked(guard(`git -C ${dir} -C wt2 commit -m x`, repo));
    // a separator inside quotes does not split the command
    blocked(guard(`git commit -m "a; cd ${wt}"`, wt2));
    // a folder the guard cannot read is blocked, never let through by the auto/* exemption of the folder it runs in
    blocked(guard('cd $WT && git commit -m x', wt), /cannot tell which worktree/);
    // two commits in two folders in one command
    blocked(guard(`cd ${wt} && git commit -m a; cd ${wt2} && git commit -m b`, repo), /cannot tell which worktree/);
    // a cd inside a subshell or a backtick ends with it: the commit runs in the folder before it
    blocked(guard(`(cd ${wt} && git status); git commit -m x`, repo));
    blocked(guard(`echo \`cd ${wt}\`; git commit -m x`, repo));
    assert.equal(guard(`cd ${wt} && (cd ${wt2}) && git commit -m x`, repo).status, 0);
    // pushd and popd: the guard cannot tell the folder
    blocked(guard(`pushd ${wt} && git commit -m x`, repo), /cannot tell which worktree/);
    // an escaped quote outside quotes opens no quoted text, so the commit after it is seen (here: in the feat/y worktree)
    blocked(guard("echo \\' ; git commit -m x ; echo \\'", wt2));
    blocked(guard('echo \\" ; git commit -m x ; echo \\"', wt2));
    // a folder that does not exist, ~- and a symlink with .. are never taken for the folder of the hook (auto/x here)
    blocked(guard(`cd ${repo}; cd /nope-cj-test; git commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard('cd ~- && git commit -m x', wt), /cannot tell which worktree/);
    symlinkSync(path.join(repo, '.claude'), path.join(wt, 'lnk'));
    blocked(guard('git -C lnk/.. commit -m x', wt));
    // a real folder that is no git repo is never checked against the folder of the hook
    blocked(guard(`git -C ${dir} commit -m x`, wt), /not a worktree of a git repo/);
    // --git-dir, --work-tree and GIT_DIR-style variables move the commit: the folder is unknown
    blocked(guard(`git --git-dir=${repo}/.git --work-tree=${repo} commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard(`GIT_DIR=${repo}/.git GIT_WORK_TREE=${repo} git commit -m x`, wt), /cannot tell which worktree/);
    blocked(guard(`export GIT_WORK_TREE=${repo}; git commit -m x`, wt), /cannot tell which worktree/);
    // a cd that may not run makes the folder unknown: after a keyword, after ||, or after && with a ; before the commit
    blocked(guard(`if false; then cd ${wt}; fi; git commit -m x`, wt2), /cannot tell which worktree/);
    blocked(guard(`true || cd ${wt} && git commit -m x`, wt2), /cannot tell which worktree/);
    blocked(guard(`false && cd ${wt}; git commit -m x`, wt2), /cannot tell which worktree/);
    assert.equal(guard(`git status && cd ${wt} && git commit -m x`, wt2).status, 0, 'a cd in the && chain of the commit counts');
    // a cd in a pipeline part or a background part runs in a subshell: the folder does not move
    blocked(guard(`cd ${wt} | cat; git commit -m x`, repo));
    blocked(guard(`cd ${wt} & git commit -m x`, repo));
    // a cd after a background part runs in this shell; a redirection with & is no background part
    blocked(guard(`true & cd ${wt2} && git commit -m x`, wt, wt));
    blocked(guard(`cd ${wt2} >/dev/null 2>&1 && git commit -m x`, wt, wt), /cannot tell which worktree/);
    // a cd or a commit after a shell word (then, do, !) runs in this shell too
    blocked(guard(`if true; then cd ${wt2}; fi; git commit -m x`, wt, wt));
    blocked(guard('if true; then git commit -m x; fi', wt2, wt2));
    blocked(guard(`sudo cd ${wt2}; git commit -m x`, wt, wt), /cannot tell which worktree/);
    // a nested commit runs in the hook input's folder; one that can move the folder is blocked
    assert.equal(guard('bash -c "git commit -m x"', repo, wt).status, 0);
    blocked(guard('bash -c "git commit -m x"', repo, wt2));
    blocked(guard(`bash -c "git -C ${wt2} commit -m x"`, wt, wt), /cannot tell which worktree/);
    blocked(guard(`bash -c "cd ${wt2} && git commit -m x"`, wt, wt), /cannot tell which worktree/);
    // heredoc text is data: a "git commit" in a note or a script body is no commit (here in the feat/y worktree)
    assert.equal(guard("cat > notes.md <<'EOF'\nRun git commit -m x after the review.\nEOF", wt2, wt2).status, 0);
    assert.equal(guard("python3 - <<'PY'\nprint(\"don't git commit yet\")\nPY\necho done", wt2, wt2).status, 0);
    assert.equal(guard('cat <<-END > a.txt\n\tgit commit -m x\n\tEND', wt2, wt2).status, 0);
    // a commit after the end word, on the heredoc line, or in text that a shell runs is still a commit
    blocked(guard("cat > notes.md <<'EOF'\nit's text\nEOF\ngit commit -m x", wt2, wt2));
    blocked(guard("git commit -F - <<'EOF'\nfeat: x\nEOF", wt2, wt2));
    blocked(guard('bash <<EOF\ngit commit -m x\nEOF', wt2, wt2));
    blocked(guard('cat <<EOF | sh\ngit commit -m x\nEOF', wt2, wt2));
    // a heredoc in another folder does not hide the cd before it
    assert.equal(guard(`cd ${wt}\ncat > n.md <<EOF\nx\nEOF\ngit commit -m x`, repo).status, 0);
    // a ~ folder of -C is HOME
    assert.equal(guard('git -C ~/other2 commit -m x', repo, null, { HOME: dir }).status, 0);
    // a folder name with a Q resolves to that folder (another repo here)
    assert.equal(guard('cd QA-tool && git commit -m x', dir, dir).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--max-rounds: the auto-validate skill takes 1-4 rounds, default 4, with and without Codex', () => {
  const def = bootstrapRepo();
  const noCodex = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  try {
    for (const r of [def.repo, noCodex.repo]) {
      const v = skillOf(r, 'skill-auto-validate-plan');
      for (const want of ['argument-hint: "[plan file] [--max-rounds <1-4>]"', '--max-rounds <value> is not 1-4 — using 4',
        '`k` = 1 … `<max>`', 'Never run more than `<max>` rounds. Never run a fifth round.', 'Max 4 rounds (`--max-rounds` sets fewer)'])
        assert.ok(v.includes(want), `${r}: ${want}`);
      assert.ok(!v.includes('`k` < 4'), r);
      assert.ok(!v.includes('`k` = 4'), r);
      assert.ok(readF(r, 'AGENTS.md').includes('or `--max-rounds <1-4>`'), r);
    }
  } finally {
    rmSync(def.dir, { recursive: true, force: true });
    rmSync(noCodex.dir, { recursive: true, force: true });
  }
});
