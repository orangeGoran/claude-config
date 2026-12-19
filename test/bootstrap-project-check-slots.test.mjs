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
    // skill-auto-pipeline: the Scoped gate, phase-verify, the Test gate of phase-document-commit (no full unit-suite run: it is batched);
    // skill-5-ship: the Step 3 checks, the "Test (one file)" item after a merge; skill-6-finish: item 6, item 8; test-review: item 4
    const want = { 'skill-2-implement': 2, 'skill-3-test': 2, 'skill-4-verify': 1, 'skill-auto-pipeline': 3, 'skill-5-ship': 2, 'skill-6-finish': 2, 'test-review': 1 };
    for (const [s, n] of Object.entries(want)) assert.equal((s === 'skill-auto-pipeline' ? pipelineOf(repo) : skillOf(repo, s)).split(SLOT_WAIT).length - 1, n, s);
    assert.ok(readF(repo, '.claude/agents/test-reviewer.md').includes('The caller runs every test row command in the background'));
    assert.match(between(skillOf(repo, 'test-review'), 'node .claude/scripts/revert-checks.mjs --checks', 'Read one line per check'), /run_in_background: true/);
    // no "check slot" in the rendered Claude skills, agents, AGENTS.md or auto-pipeline.sh
    const texts = [['AGENTS.md', readF(repo, 'AGENTS.md')], ['auto-pipeline.sh', readF(repo, '.claude/scripts/auto-pipeline.sh')], ['skill-auto-pipeline', pipelineOf(repo)],
      ['test-reviewer.md', readF(repo, '.claude/agents/test-reviewer.md')]];
    for (const s of readdirSync(path.join(repo, '.claude/skills'))) if (s !== 'skill-auto-pipeline' && existsSync(path.join(repo, '.claude/skills', s, 'SKILL.md'))) texts.push([s, skillOf(repo, s)]);
    for (const [name, t] of texts) assert.ok(!/check slot/i.test(t), name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('test-review: with no Test (one file) row, revert checks are NOT RUN, never Test (full)', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.stack.commands.testScoped = ''; return p; });
  try {
    assert.ok(readF(repo, 'AGENTS.md').includes('| Test (one file) | not available yet |'));
    // the reviewer writes a fixed "not run" command, never the full suite
    const agent = readF(repo, '.claude/agents/test-reviewer.md');
    const rule = between(agent, '`command` is one bare test command', 'The caller runs every test row command');
    for (const x of ['not run: no Test (one file) row', 'not run: no Test (end to end) row', 'still give find and replace', 'Never use "Test (full)"']) {
      assert.ok(rule.includes(x), x);
    }
    assert.ok(!agent.includes('use "Test (full)" and say so in Notes'));
    const tr = skillOf(repo, 'test-review');
    // Step 2: NOT RUN is decided first, before the find check, and does not count against --max-checks
    const s2 = between(tr, '## Step 2', '## Step 3');
    for (const x of ['starts with `not run:`', 'the "Test (full)" row', 'NOT RUN (full suite)', 'it does not count against `--max-checks`']) assert.ok(s2.includes(x), x);
    assert.ok(s2.indexOf('starts with `not run:`') < s2.indexOf('must occur **exactly once**'), 'NOT RUN before the find check');
    // Step 3: the script runs only the test-row checks, in the background
    const run = between(tr, '## Step 3', '## Step 4');
    assert.ok(!run.includes('"Test (full)"'), run);
    assert.ok(run.includes('(not the NOT RUN ones)'), run);
    assert.match(run, /run_in_background: true/);
    // Step 4 (--fix): a new test with no one-file row is not run and reaches a person
    const s4 = between(tr, '## Step 4', '## Step 5');
    for (const x of ['never with "Test (full)"', 'not run (no Test (one file) row)', 'not run (no Test (end to end) row)', 'the row can wait in the test line first',
      'add it to `Open for a human`', 'A NOT RUN check stays NOT RUN']) assert.ok(s4.includes(x), x);
    // Step 5: the table names NOT RUN; the Insights line keeps its format; NOT RUN checks and unrun tests go to a person
    assert.ok(between(tr, '## Step 5', '## Summary for the PR').includes('KILLED / SURVIVED / INVALID / NOT RUN and the reason'), 'Step 5 table lists NOT RUN');
    const line = tr.split('\n').find((l) => l.startsWith('Revert checks: '));
    assert.equal(line, 'Revert checks: <k> killed, <s> survived, <i> invalid.');
    const open = tr.split('\n').find((l) => l.startsWith('Open for a human: '));
    assert.ok(open.includes('NOT RUN (the check ids and the reason)') && open.includes('a new test not run (its file and the reason)'), open);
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
    // no start full line (the full unit suite is batched) and one start e2e line (the plan's verify commands)
    for (const r of [def.repo, noBump.repo]) {
      const lines = startOf(r, 'skill-auto-pipeline');
      assert.equal(lines.length, 1, lines.join('\n'));
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start full')).length, 0);
      assert.equal(lines.filter((l) => l.includes('suite-mark.mjs start e2e')).length, 1);
      // only the scope full line of the Scoped gate is left (no Tests only scope, no flaky line, no covers full line)
      const scoped = pipelineOf(r).split('\n').filter((l) => /suite-mark\.mjs (scope|flaky|covers) full/.test(l) && l.trim().startsWith('`'));
      assert.equal(scoped.length, 1, scoped.join('\n'));
      const t = scoped[0].trim();
      assert.ok(t.includes('suite-mark.mjs scope full') && t.endsWith('--report <report>`'), t);
      if (r === def.repo) assert.ok(t.includes('--version-file package.json --report <report>'), t);
      else assert.ok(t.includes('--base origin/<base> --report <report>') && !t.includes('--version-file'), t);
      // the Scoped gate ends at the Batched suite bullet
      const units = between(pipelineOf(r), '\n## Unit-suite runs\n', '\n## Phases\n');
      assert.ok(between(units, '- **Scoped gate**', '- **Batched suite**').includes(t), 'the scope line is in the Scoped gate');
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
    // the Scoped gate: check full first, then scope full, then "Test (one file)", then the batched fallback and the failed gate
    const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
    const scoped = between(units, '- **Scoped gate**', '- **Batched suite**');
    let at = -1;
    for (const want of ['`node .claude/scripts/suite-mark.mjs check full --report <report>`', 'Exit 0 → no run; Timeline `<gate>: skipped — <its output>`',
      '`node .claude/scripts/suite-mark.mjs scope full --base origin/<base>', 'run "Test (one file)" with the printed test files',
      'Exit 1 of `scope full` → no run; Timeline `<gate>: batched — scope full exit 1: <first line>`',
      '"Test (one file)" "not available yet" → no run; Timeline `<gate>: batched — no Test (one file) command`',
      'the Verification row `Test (one file): skipped: <reason> (batched)`',
      'Exit 2 of `scope full` → Timeline `<gate>: scope full exit 2 — <first line>; gate failed`']) {
      const i = scoped.indexOf(want);
      assert.ok(i > at, `out of order or missing: ${want}`);
      at = i;
    }
    // the scope command reads the green run of the report (item 1 also names --report <report>, so check the line itself)
    const scopeLine = scoped.split('\n').find((l) => l.includes('suite-mark.mjs scope full'));
    assert.ok(scopeLine && scopeLine.includes('--report <report>'), scopeLine);
    assert.ok(scoped.includes('The change is the change against the merge base (a pipeline run records no full mark).'), scoped);
    assert.ok(!scoped.includes('the merged files count as changed'), scoped);
    // the plan-verification bullet runs over several lines (the start e2e line has its version-file variants)
    const runAll = between(pipe, 'Run every command in the plan', '\n   - Copy its review order');
    for (const want of ['`node .claude/scripts/suite-mark.mjs check e2e --report <report>`', 'does not exit 0', 'wrapped in suite marks',
      '`node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>', '`node .claude/scripts/suite-mark.mjs record e2e --report <report>`',
      'no `check full` and no `record full` for the end-to-end suite', 'except "Test (full)": it runs as a batch', 'Timeline line `Test (full): batched — <base>`']) {
      assert.ok(runAll.includes(want), want);
    }
    assert.ok(!runAll.includes('Flaky rule'), runAll);
    assert.ok(!runAll.includes('suite-mark.mjs check full'), 'the plan-verification bullet leaves "Test (full)" to the batch suite');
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
    // the Batched suite: no full run, no suite mark, no start or record line
    const batched = units.slice(units.indexOf('- **Batched suite**'));
    assert.ok(batched.includes('no full run, no suite mark and no fix commit'), batched);
    for (const bad of ['start full', 'record full', 'check full']) assert.ok(!batched.includes(bad), bad);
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
      assert.ok(pipe.includes('runs the scoped fix loop and the scoped gate of `## Unit-suite runs` (`unit-suite.md`) as evidence (no full unit-suite run).'));
      const units = between(pipe, '\n## Unit-suite runs\n', '\n## Phases\n');
      assert.ok(units.includes('A pipeline run (unattended with `--report`) never runs the full unit suite ("Test (full)").'), units);
      const scoped = between(units, '- **Scoped gate**', '- **Batched suite**');
      for (const want of ['when fewer files ran than were given, run one call per file', '(the batch suite covers them)', 'a scoped run records no mark']) assert.ok(scoped.includes(want), want);
      // a path with no test gets no run in the gate
      assert.ok(scoped.includes('they get no run here'));
      for (const want of ['`<gate>: batched — scope full exit 1: <first line>`', '`<gate>: batched — no Test (one file) command`',
        '`Test (one file): skipped: <reason> (batched)`', '`<gate>: scope full exit 2 — <first line>; gate failed`',
        'When two gates of one run fall back, the PR body gets one `Test (one file)` row', 'The row stays when a later gate runs scoped tests that pass']) {
        assert.ok(scoped.includes(want), want);
      }
      // the Batched suite replaces the Final run, the Flaky rule, the Fix round and the Suite cut
      const batched = units.slice(units.indexOf('- **Batched suite**'));
      for (const want of ['`<gate>` = `final unit-suite run`, unless the caller names another', 'Timeline line `<gate>: batched — <base>`',
        '`Test (full): batched — <base> (the dashboard runs the full suite on the tip of <base> after the merge)`', 'The `Checks:` line does not count it.',
        // a project with no Test (full) command gets no batch run, so its row says so and counts as skipped
        'When the "Test (full)" row is "not available yet", the dashboard runs no suite either', '`<gate>: not available yet`',
        'the Verification row is `Test (full): not available yet`, counted under skipped']) {
        assert.ok(batched.includes(want), want);
      }
      assert.ok(!units.includes('as today'), 'current state only');
      for (const bad of ['**Final run**', '**Flaky rule**', '**Fix round**', '**Suite cut**', '**Covers**', '**Tests only**', 'suite-mark.mjs start full',
        'suite-mark.mjs record full', 'covers full', '--only tests', '(the final run covers them)']) {
        assert.ok(!units.includes(bad), bad);
      }
      assert.ok(!pipe.includes('## Suite cut entry'), 'no suite cut entry');
      assert.ok(!units.includes('@@'), 'no leftover @@');
      // the stop-at-verify mode and the commit mode apply the Batched suite; item 6 before git status --porcelain
      assert.ok(between(pipe, '## If `--stop-after=verify`', '## If `--stop-after=commit`').includes('First, apply the **Batched suite** of `## Unit-suite runs` (`unit-suite.md`).'));
      // verify mode writes one batched line: item 3 of Verify may have written it already
      assert.ok(between(pipe, '## If `--stop-after=verify`', '## If `--stop-after=commit`').includes('When item 3 wrote the Timeline line `Test (full): batched — <base>` already, that line is the batched line of this run: write no second one.'));
      const item6 = between(pipe, '6. **Commit**', '**commit mode:**');
      assert.ok(item6.indexOf('apply the **Batched suite**') >= 0 && item6.indexOf('apply the **Batched suite**') < item6.indexOf('1. `git status --porcelain`'), item6);
      assert.ok(item6.includes('In `--stop-after=commit` mode only'));
      // the commit rules name no final-run fix commit
      assert.ok(pipe.includes('except the merge commit when `<base>` moved.'));
      assert.ok(!pipe.includes('Final run'), 'no Final run in the pipeline skill');
    }
    const pipe = pipelineOf(def.repo);
    assert.ok(pipe.includes('(the test step, the regression gate, the decision-sheet test gate, finish Part 1)'));
    assert.ok(pipe.includes('item 7.6 can add one fix commit, one merge commit and one checks commit; the squash'));
    assert.ok(!pipe.includes('In finish Part 4, the same commit comes before the body.'));
    const plain = pipelineOf(noSheet.repo);
    assert.ok(plain.includes('- **Scoped gate** (the test step, the regression gate):'));
    for (const bad of ['finish Part', 'Test gate', 'finish final run']) assert.ok(!plain.includes(bad), bad);
    // skill-2-implement names the batch suite for "Test (full)"
    const t2 = skillOf(def.repo, 'skill-2-implement');
    assert.ok(t2.includes('skip that run too: the plans dashboard runs "Test (full)" as a batch after the merge)'));
    assert.ok(t2.includes('the plans dashboard runs "Test (full)" as a batch after the merge, and `/skill-3-test` Step 3 runs "Test (end to end)"'));
    assert.ok(!/`\/skill-3-test` Step 3 runs (it|them)\b/.test(t2), 'no sentence says that skill-3-test Step 3 runs "Test (full)"');
    // skill-6-finish: Merge only on conflict before the merge item; the batched suite before the body; the scoped gate in Part 1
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
    const batchedAt = part4.indexOf('1. **The batched suite.** Unattended with `--report`: apply the **Batched suite** of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`<gate>` = `finish final run`): no full run. Interactive: skip this item.');
    assert.ok(batchedAt >= 0 && batchedAt < part4.indexOf('--body-file'), 'the batched suite comes before the body');
    assert.ok(part4.indexOf('--json state') < part4.indexOf('git push'));
    // the Fix round of Part 4 and its resume lines are gone
    for (const gone of ['Fix round', 'finish part 4: committed', 'fix the final unit-suite run', '`covers full`', '**Tests only**', 'finish part 4: started', 'finish part 4: edit']) {
      assert.ok(!fin.includes(gone), gone);
    }
    const step0 = between(fin, '## Step 0', '## Resume');
    assert.ok(!step0.includes('Part 4 does the final run again.'), 'Step 0 has no part-4 resume');
    assert.ok(!fin.includes('--suite-result'), 'no suite result in finish');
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
    assert.match(t, /argument-hint: "\[plan file \| pattern \| all\] \[--unattended\] \[--report <report \.md> --base <base>\] \[--after-codex\]"/);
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
      '"Test (full)" does not run in a pipeline run: the plans dashboard runs it as a batch on the tip of the base branch after the merge.',
      'test step: no scoped tests — <line 1>; no test: <list> (the batch suite covers them)', 'When the gate falls back, it runs no suite (its item 3).',
      '"Test (end to end)", and a run without `--report`, stay as written in this item.']) {
      assert.ok(step3.includes(want), want);
    }
    assert.ok(step3.includes('Run each full test command once per tree state, not scoped (AGENTS.md, **Commands**, "Test (full)"'));
    // item 2: the node --test failure markers; item 2a: no Flaky rule
    assert.ok(step3.includes('`not ok` lines and the `# fail <n>` line (`node --test`)'));
    assert.ok(step3.includes('2a. A fix in this step changes the tree'));
    assert.ok(!t.includes('Flaky rule'), 'no Flaky rule in skill-3-test');
    assert.ok(t.includes('(a retry under item 2a is not a partial run; it adds to the full run)'));
    // Step 1: a pipeline run with no "Test (one file)" runs no unit test there
    assert.ok(t.includes('`scoped run: none (no Test (one file) command; the batch suite covers it)`'));
    assert.ok(t.includes('without `--report`, run "Test (full)" once'));
    assert.ok(t.includes('Step 3 runs the evidence gate.') && !t.includes('Step 3 runs the full suites.'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: unattended, "Test (full)" is batched; a failing check stops; the batched row is not counted', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const step3 = between(ship, '## Step 3 — Checks', '## Step 3.5');
    assert.ok(step3.includes('One exception: unattended with `--report`, "Test (full)" runs as a batch on the tip of `<base>` after the merge (the **Batched suite**), so it is not run here.'));
    assert.ok(step3.includes('A failing check → stop. Unattended with `--report`, "Test (full)" does not run: apply the **Batched suite** of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`<gate>` = `final unit-suite run`).'));
    assert.ok(ship.includes('A row whose result starts with `batched` (the `Test (full)` row of Step 3) is not counted.'));
    // no counted check at all gives its own line, never "all passed" (checksLine of run-report.mjs)
    assert.ok(ship.includes('`Checks: none counted` (no check was counted, for example only a batched row)'), 'Checks: none counted format');
    assert.ok(!ship.includes('Final run'), 'no Final run in skill-5-ship');
    for (const gone of ['suite-mark.mjs check full', 'covers full', '**Tests only**', 'Flaky rule', 'Fix round']) assert.ok(!ship.includes(gone), gone);
    // the PR-body template row names the batched row
    assert.ok(between(ship, '### Verification', '### Code review').includes('unattended, the `Test (full)` row is the batched row of Step 3'));
    assert.ok(between(ship, '### Verification', '### Code review').includes('adds the row `Test (one file): skipped: <reason> (batched)`'), 'Verification cell: the gate fallback row');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ship: one end-to-end flow (check e2e, then covers e2e) for both merge outcomes; the skipped row counts as skipped', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const ship = skillOf(repo, 'skill-5-ship');
    const step3 = between(ship, '## Step 3 — Checks', '## Step 3.5');
    const first = 'so it is not run here.';
    const second = 'A second: an end-to-end suite that `suite-mark.mjs check e2e` reports unchanged or `suite-mark.mjs covers e2e` reports not covered, after either merge outcome (below).';
    assert.ok(step3.includes(`${first} ${second}`), 'the second exception follows the first');
    const reuse = between(step3, '**Reuse of an end-to-end suite.**', '\n\n');
    for (const want of ['Unattended with `--report`, "Test (full)" does not run (the **Batched suite**); the lint and the type check still run.',
      'after both merge outcomes', '`node .claude/scripts/suite-mark.mjs check e2e --report <report>`',
      '`Test (end to end): reused — green run at <HH:MM from the check output>, no counted file changed (suite-mark)`',
      'Exit 1 → run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`',
      '`Test (end to end): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line', 'Any other exit → run it.',
      'Any other case (interactive, or an exit the flow above does not skip) → run the suite as above.']) {
      assert.ok(reuse.includes(want), want);
    }
    for (const gone of ['"Test (full)" always runs', 'a retry never reuses "Test (full)"', 'the "Test (full)" reuse of the paragraph above does not apply', '**Reuse of a green suite.**']) {
      assert.ok(!step3.includes(gone), gone);
    }
    // a flaky test is a failure; every failing check is a stop
    assert.ok(step3.includes('A "flaky" test is a failure that you report, not a pass.\n'));
    assert.ok(step3.includes('Each failure is a stop, as above.'));
    assert.ok(!between(ship, '### Verification', '### Code review').includes('(flaky:'));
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
      '`git merge-base <merge>^1 <merge>^2`', '`git diff --name-only <mb> <merge>^1`', '`git diff --name-only <mb> <merge>^2`', '- "Test (full)", except unattended with `--report` (the **Batched suite**).', '- "Test (end to end)", when the plan\'s checks include it: the end-to-end flow'];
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
  // pipeline.unitTestFiles has the same rule (suite-mark.mjs scope full and flaky full read it)
  assert.ok(errsOf((p) => { p.pipeline.unitTestFiles = 'x'; }).includes('pipeline.unitTestFiles must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.unitTestFiles = null; }).includes('pipeline.unitTestFiles must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.unitTestFiles = ['(']; }).includes('pipeline.unitTestFiles: "(" is not a valid regular expression'));
  assert.ok(errsOf((p) => { p.pipeline.unitTestFiles = ['']; }).includes('pipeline.unitTestFiles: an empty pattern matches every path'));
  assert.deepEqual(errsOf((p) => { p.pipeline.unitTestFiles = ['^src/']; }), []);
  assert.deepEqual(errsOf((p) => { delete p.pipeline.unitTestFiles; }), []);
  // pipeline.generatedSubmodules: plain submodule paths (suite-mark.mjs counts them by their commit)
  assert.ok(errsOf((p) => { p.pipeline.generatedSubmodules = 'contracts'; }).includes('pipeline.generatedSubmodules must be a list of texts'));
  assert.ok(errsOf((p) => { p.pipeline.generatedSubmodules = ['/']; }).includes('pipeline.generatedSubmodules: an empty path names no submodule'));
  assert.deepEqual(errsOf((p) => { p.pipeline.generatedSubmodules = ['contracts']; }), []);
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

test('unusedParts offers the fast lane only while pipeline.fastLane is missing', async () => {
  const { unusedParts } = await import('../skills/bootstrap-project/scripts/render.mjs');
  const base = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const keys = (p) => unusedParts(p).map((i) => `${i.group}:${i.key}`);
  assert.ok(base().pipeline.fastLane);
  assert.ok(!keys(base()).includes('setting:fastLane'));
  const off = base();
  delete off.pipeline.fastLane;
  assert.ok(keys(off).includes('setting:fastLane'));
  assert.match(unusedParts(off).find((i) => i.key === 'fastLane').turnOn, /^pipeline\.fastLane = /);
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
