// Tests of judge.mjs: the TAP parser on real node --test output (made-up paths), the shape and behaviour classes, the
// hidden test run, the judge copy, the blind diffs, the Codex review with a fake codex and the quota and time stops.
// Made-up data only (ticket 9001, "Ana Example"); they never start the real codex.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defaultRun, takeLock, freeLock } from '../sandbox.mjs';
import { main } from '../ab.mjs';
import { BLIND_EXCLUDES, diffStat } from '../metrics.mjs';
import { SHAPE_PATTERNS, REVIEW_SCHEMA, parseTap, classify, hiddenResult, runHidden, makeJudgeCopy, blindDiffs, runCodex, judge, tapName, defaultJudgeRun, parseJestJson, judgeRule, applyControl, makeResultCopy, makeMergeCopy, prepareTargetCopy, writeBelow, writeHidden } from '../judge.mjs';
import { folder, fakeRepo, fakeSubmoduleRepo, fakeBin, writeTargets, git, usageServer, usageAt, fakeSampler, CODEX_ANSWER, CODEX_BODIES, FAKE_BOOTSTRAP } from './ab-helpers.mjs';

// The real output of `check-slot.mjs one --test-reporter=tap` (Node 24) on a test file that imports a missing export.
const SHAPE_TAP = `[check-slot] one: 1 ticket, 1 workers, budget 10: node --test --test-reporter=tap test/ab-tap-shape.test.mjs (no <workers> mark: the runner picks its workers)
TAP version 13
# file:///work/ana-example/repo/test/ab-tap-shape.test.mjs:3
# import { greetAna } from './ab-tap-module.mjs';
#          ^^^^^^^^
# SyntaxError: The requested module './ab-tap-module.mjs' does not provide an export named 'greetAna'
#     at \\#asyncInstantiate (node:internal/modules/esm/module_job:455:21)
#     at async ModuleJob.run (node:internal/modules/esm/module_job:553:5)
#     at async node:internal/modules/esm/loader:647:26
#     at async asyncRunEntryPointWithESMLoader (node:internal/modules/run_main:101:5)
# Node.js v24.21.0
# Subtest: test/ab-tap-shape.test.mjs
not ok 1 - test/ab-tap-shape.test.mjs
  ---
  duration_ms: 419.946292
  type: 'test'
  location: '/work/ana-example/repo/test/ab-tap-shape.test.mjs:1:1'
  failureType: 'testCodeFailure'
  exitCode: 1
  signal: ~
  error: 'test failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..1
# tests 1
# suites 0
# pass 0
# fail 1
# cancelled 0
# skipped 0
# todo 0
# duration_ms 452.614709
[check-slot] done: exit 1
`;

// The real output on a test file with one passing test, one strictEqual failure and one failure inside a describe.
const BEHAVIOUR_TAP = `[check-slot] one: 1 ticket, 1 workers, budget 10: node --test --test-reporter=tap test/ab-tap-behaviour.test.mjs (no <workers> mark: the runner picks its workers)
TAP version 13
# Subtest: adds one and one
ok 1 - adds one and one
  ---
  duration_ms: 0.37875
  type: 'test'
  ...
# Subtest: the count is right
not ok 2 - the count is right
  ---
  duration_ms: 0.68025
  type: 'test'
  location: '/work/ana-example/repo/test/ab-tap-behaviour.test.mjs:8:1'
  failureType: 'testCodeFailure'
  error: |-
    Expected values to be strictly equal:

    1 !== 2

  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 2
  actual: 1
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (file:///work/ana-example/repo/test/ab-tap-behaviour.test.mjs:9:10)
    Test.runInAsyncScope (node:async_hooks:227:14)
    async startSubtestAfterBootstrap (node:internal/test_runner/harness:387:3)
  ...
# Subtest: the button
    # Subtest: says hello
    not ok 1 - says hello
      ---
      duration_ms: 0.208125
      type: 'test'
      location: '/work/ana-example/repo/test/ab-tap-behaviour.test.mjs:13:3'
      failureType: 'testCodeFailure'
      error: |-
        the button text

        'hi' !== 'hello'

      code: 'ERR_ASSERTION'
      name: 'AssertionError'
      expected: 'hello'
      actual: 'hi'
      operator: 'strictEqual'
      stack: |-
        TestContext.<anonymous> (file:///work/ana-example/repo/test/ab-tap-behaviour.test.mjs:14:12)
        Array.map (<anonymous>)
      ...
    1..1
not ok 3 - the button
  ---
  duration_ms: 0.318625
  type: 'suite'
  location: '/work/ana-example/repo/test/ab-tap-behaviour.test.mjs:12:1'
  failureType: 'subtestsFailed'
  error: '1 subtest failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..3
# tests 3
# suites 1
# pass 1
# fail 2
# cancelled 0
# skipped 0
# todo 0
# duration_ms 385.113458
[check-slot] done: exit 1
`;

test('parseTap reads the real behaviour output: counts, one failure per failed test, the first error line', () => {
  const r = parseTap(BEHAVIOUR_TAP, 1);
  assert.equal(r.judged, true);
  assert.equal(r.pass, 1);
  assert.equal(r.fail, 2);
  assert.deepEqual(r.failures.map((f) => f.name), ['the count is right', 'says hello']);
  assert.equal(r.failures[0].line, 'Expected values to be strictly equal:');
  assert.equal(r.failures[1].line, 'the button text');
  assert.deepEqual(r.failures.map(classify), ['behaviour', 'behaviour']);
});

test('parseTap gives the names of the passed tests in passes, with no suite and no skipped test, and hiddenResult keeps names', () => {
  assert.deepEqual(parseTap(BEHAVIOUR_TAP, 1).passes, ['adds one and one']);
  assert.deepEqual(parseTap(SHAPE_TAP, 1).passes, []);
  const suiteTap = ['TAP version 13', '# Subtest: Ana group', '    # Subtest: greets Ana', '    ok 1 - greets Ana', '      ---', "      type: 'test'", '      ...',
    '    # Subtest: later', '    ok 2 - later # SKIP', '    1..2', 'ok 1 - Ana group', '  ---', "  type: 'suite'", '  ...', '1..1', '# pass 1', '# fail 0', ''].join('\n');
  assert.deepEqual(parseTap(suiteTap, 0).passes, ['greets Ana']);
  const h = hiddenResult([{ file: 'test/b.test.mjs', code: 1, text: BEHAVIOUR_TAP }]);
  assert.deepEqual(h.names, [
    { file: 'test/b.test.mjs', name: 'adds one and one', ok: true },
    { file: 'test/b.test.mjs', name: 'the count is right', ok: false },
    { file: 'test/b.test.mjs', name: 'says hello', ok: false },
  ]);
});

test('parseTap and classify give shape for the real missing-export output, from its comment lines', () => {
  const r = parseTap(SHAPE_TAP, 1);
  assert.equal(r.judged, true);
  assert.equal(r.fail, 1);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].line, 'test failed');
  assert.ok(r.failures[0].comments.some((c) => c.includes('does not provide an export named')));
  assert.equal(classify(r.failures[0]), 'shape');
  // a file-level failure before the first test is shape also with no pattern in its comments
  assert.equal(classify({ ...r.failures[0], comments: ['Error: Ana stops the file'] }), 'shape');
});

test('a text with no TAP plan line or exit code 2 is unjudged, not a failure', () => {
  assert.equal(parseTap('[check-slot] cannot run: no test line\n', 2).judged, false);
  assert.equal(parseTap(BEHAVIOUR_TAP, 2).judged, false);
  assert.equal(parseTap('TAP version 13\n# Subtest: x\n', 1).judged, false);
  const h = hiddenResult([{ file: 'test/a.test.mjs', code: 2, text: 'cannot run' }, { file: 'test/b.test.mjs', code: 1, text: BEHAVIOUR_TAP }]);
  assert.deepEqual({ files: h.files, unjudged: h.unjudged, pass: h.pass, fail: h.fail, behaviour: h.behaviour, shape: h.shape }, { files: 2, unjudged: 1, pass: 1, fail: 2, behaviour: 2, shape: 0 });
  assert.deepEqual(h.failures[0], { file: 'test/b.test.mjs', name: 'the count is right', cls: 'behaviour', line: 'Expected values to be strictly equal:' });
});

test('classify gives shape for each load or name error pattern', () => {
  for (const p of SHAPE_PATTERNS) assert.equal(classify({ name: 'x', line: `TypeError: Ana ${p} here`, comments: [] }), 'shape', p);
  assert.equal(classify({ name: 'x', line: 'Expected values to be strictly equal:', comments: [] }), 'behaviour');
});

test('classify gives shape for TypeScript and Vite load errors, behaviour for an assertion', () => {
  assert.equal(classify({ name: 'x', line: "error TS2305: Module './a' has no exported member 'x'.", comments: [] }), 'shape');
  assert.equal(classify({ name: 'x', line: 'Test suite failed to run', comments: ["src/a.spec.ts:1:10 - error TS2339: Property 'y' does not exist on type 'A'."] }), 'shape');
  assert.equal(classify({ name: 'x', line: 'Error: Failed to resolve import "./y" from "src/a.spec.ts".', comments: [] }), 'shape');
  assert.equal(classify({ name: 'x', line: 'AssertionError: expected 2 to be 3', comments: [] }), 'behaviour');
});

/** Jest JSON text of one test file `{file}` with the results `[[status, fullName]]`. */
const jest = (results, name = '{file}') => JSON.stringify({ testResults: [{
  name, status: results.some(([s]) => s === 'failed') ? 'failed' : 'passed',
  assertionResults: results.map(([status, fullName]) => ({ status, fullName, failureMessages: status === 'failed' ? ['\u001b[31mError: expect(received).toBe(expected)\u001b[39m\n\nExpected: 2\nReceived: 1'] : [] })),
}] });

test('parseJestJson counts the results of the file, takes the first error line and keeps two same-name files apart', () => {
  const text = JSON.stringify({ testResults: [
    JSON.parse(jest([['failed', 'b fails']], '/work/ana/b/x.test.ts')).testResults[0],
    JSON.parse(jest([['passed', 'Ana adds'], ['failed', 'Ana pays'], ['skipped', 'Ana waits']], '/work/ana/a/x.test.ts')).testResults[0],
  ] });
  const r = parseJestJson(text, 'a/x.test.ts');
  assert.deepEqual(r, { judged: true, pass: 1, fail: 1, failures: [{ name: 'Ana pays', line: 'Error: expect(received).toBe(expected)', comments: ['Expected: 2', 'Received: 1'] }],
    passes: ['Ana adds'], skipped: ['Ana waits'] });
  assert.equal(parseJestJson(text, 'b/x.test.ts').failures[0].name, 'b fails');
});

test('parseJestJson gives the passed names in passes and the pending item in skipped, never in passes', () => {
  const r = parseJestJson(jest([['passed', 'Ana adds'], ['passed', 'Ana lists'], ['failed', 'Ana pays'], ['pending', 'Ana waits']], '/work/ana/src/a.spec.ts'), 'src/a.spec.ts');
  assert.deepEqual(r.passes, ['Ana adds', 'Ana lists']);
  assert.deepEqual(r.skipped, ['Ana waits']);
  assert.equal(r.pass, 2);
  assert.deepEqual(r.failures.map((f) => f.name), ['Ana pays']);
});

test('parseJestJson puts the Vitest skipped and todo items in skipped, and a load failure has no passes', () => {
  // the Vitest json reporter: the same shape as Jest, with the statuses skipped and todo
  const vitest = JSON.stringify({ testResults: [{ name: '/work/ana/src/b.test.tsx', status: 'passed', assertionResults: [
    { status: 'passed', fullName: 'Cart shows the total', failureMessages: [] },
    { status: 'skipped', fullName: 'Cart shows a coupon', failureMessages: [] },
    { status: 'todo', fullName: 'Cart shows the tax', failureMessages: [] },
  ] }] });
  const r = parseJestJson(vitest, 'src/b.test.tsx');
  assert.deepEqual(r.passes, ['Cart shows the total']);
  assert.deepEqual(r.skipped, ['Cart shows a coupon', 'Cart shows the tax']);
  const load = parseJestJson(JSON.stringify({ testResults: [{ name: '/w/src/a.spec.ts', status: 'failed', message: 'Cannot find module x', assertionResults: [] }] }), 'src/a.spec.ts');
  assert.deepEqual(load.passes, []);
  assert.deepEqual(load.skipped, []);
});

test('parseJestJson judges a file whose items are all skipped with 0 tests and both names in skipped', () => {
  const r = parseJestJson(jest([['skipped', 'Ana waits'], ['todo', 'Ana plans']], '/work/ana/src/a.spec.ts'), 'src/a.spec.ts');
  assert.deepEqual(r, { judged: true, pass: 0, fail: 0, failures: [], passes: [], skipped: ['Ana waits', 'Ana plans'] });
});

test('parseJestJson keeps the message lines before the first stack line, so a shape text on the third line gives shape', () => {
  const msg = "\u001b[31mError: Test failed\u001b[39m\n\n  in src/a.spec.ts\n  src/a.spec.ts:1:10 - error TS2305: Module '\"./a\"' has no exported member 'runAll'.\n    at Object.<anonymous> (src/a.spec.ts:3:5)\n  after the stack";
  const text = JSON.stringify({ testResults: [{ name: '/work/ana/src/a.spec.ts', status: 'failed', assertionResults: [{ status: 'failed', fullName: 'Ana runs all', failureMessages: [msg] }] }] });
  const f = parseJestJson(text, 'src/a.spec.ts').failures[0];
  assert.equal(f.line, 'Error: Test failed');
  assert.deepEqual(f.comments, ['in src/a.spec.ts', "src/a.spec.ts:1:10 - error TS2305: Module '\"./a\"' has no exported member 'runAll'."]);
  assert.equal(classify(f), 'shape');
});

test('parseJestJson gives a load failure for a file that did not run, and not judged for no result', () => {
  const load = JSON.stringify({ testResults: [{ name: '/work/ana/src/a.spec.ts', status: 'failed', assertionResults: [],
    message: '  ● Test suite failed to run\n\n    src/a.spec.ts:1:10 - error TS2305: Module \'"./a"\' has no exported member \'b\'.' }] });
  const r = parseJestJson(load, 'src/a.spec.ts');
  assert.equal(r.judged, true);
  assert.equal(r.fail, 1);
  assert.equal(r.failures[0].name, 'load');
  assert.equal(r.failures[0].line, '● Test suite failed to run');
  assert.equal(r.failures[0].beforeFirstTest, true);
  assert.equal(classify(r.failures[0]), 'shape');
  assert.equal(parseJestJson('not json', 'src/a.spec.ts').judged, false);
  assert.equal(parseJestJson(jest([['passed', 'x']], '/work/ana/src/other.spec.ts'), 'src/a.spec.ts').judged, false);
  // an all-skipped file is judged with 0 tests (the config collected it); an item with no result at all is not
  assert.equal(parseJestJson(jest([['skipped', 'x'], ['pending', 'y']], '/work/ana/src/a.spec.ts'), 'src/a.spec.ts').judged, true);
  assert.equal(parseJestJson(jest([], '/work/ana/src/a.spec.ts'), 'src/a.spec.ts').judged, false);
});

test('judgeRule gives the first matching rule or null', () => {
  const rules = [{ match: '(^|/)test/.*\\.e2e-spec\\.ts$', suite: 'e2e' }, { match: '\\.spec\\.ts$', suite: 'one' }];
  assert.equal(judgeRule(rules, 'test/app.e2e-spec.ts').suite, 'e2e');
  assert.equal(judgeRule(rules, 'src/a.spec.ts').suite, 'one');
  assert.equal(judgeRule(rules, 'test/helpers/db.ts'), null);
});

test('applyControl moves the failures that also fail at the merge commit to excluded, and an unjudged control gives baseline unknown', () => {
  const item = () => ({ file: 'src/a.spec.ts', result: { judged: true, pass: 1, fail: 2, failures: [{ name: 'Ana pays', line: 'x' }, { name: 'Ana adds', line: 'y' }] } });
  const a = applyControl(item(), { judged: true, pass: 1, fail: 1, failures: [{ name: 'Ana pays', line: 'x' }] });
  assert.equal(a.result.fail, 1);
  assert.deepEqual(a.result.failures.map((f) => f.name), ['Ana adds']);
  assert.deepEqual(a.excluded, [{ file: 'src/a.spec.ts', name: 'Ana pays' }]);
  const b = applyControl(item(), { judged: false, pass: 0, fail: 0, failures: [] });
  assert.equal(b.result.judged, false);
  assert.equal(b.line, 'baseline unknown');
  assert.equal(applyControl(item(), null).line, 'baseline unknown');
  // the file does not load at the merge commit: no B failure can be matched, also not a B load failure of another cause
  const loadB = { file: 'src/a.spec.ts', result: parseJestJson(JSON.stringify({ testResults: [{ name: '/b/src/a.spec.ts', status: 'failed', message: "error TS2305: Module has no exported member 'pay'", assertionResults: [] }] }), 'src/a.spec.ts') };
  const loadA = parseJestJson(JSON.stringify({ testResults: [{ name: '/a/src/a.spec.ts', status: 'failed', message: 'Cannot find module better-sqlite3', assertionResults: [] }] }), 'src/a.spec.ts');
  const c = applyControl(loadB, loadA);
  assert.equal(c.result.judged, false);
  assert.equal(c.line, 'baseline unknown');
  assert.equal(c.excluded, undefined);
  const d = applyControl(item(), loadA);
  assert.equal(d.result.judged, false);
  assert.equal(d.line, 'baseline unknown');
  const h =hiddenResult([{ ...b, code: 1 }, a]);
  assert.deepEqual(h.unjudgedFiles, [{ file: 'src/a.spec.ts', code: 1, line: 'baseline unknown' }]);
  assert.deepEqual(h.excluded, [{ file: 'src/a.spec.ts', name: 'Ana pays' }]);
});

test('runHidden runs the test line of the main checkout in the copy and keeps one TAP file per path', (t) => {
  const outDir = path.join(folder(t), 'tap');
  const calls = [];
  const run = (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: 1, stdout: BEHAVIOUR_TAP, stderr: '' }; };
  const items = runHidden({ repo: '/work/ana-example/repo', copy: '/work/ana-example/copy', files: ['a/x.test.mjs', 'b/x.test.mjs'], outDir, env: { PATH: '/bin', GH_TOKEN: 'sk-test-0000', DASH_PORT: '4899' }, run });
  assert.deepEqual(calls[0].args, ['/work/ana-example/repo/.claude/scripts/check-slot.mjs', 'one', '--test-reporter=tap', 'a/x.test.mjs']);
  assert.equal(calls[0].cmd, 'node');
  assert.equal(calls[0].opts.cwd, '/work/ana-example/copy');
  assert.equal(calls[0].opts.env.CHECK_SLOT_NO_REMOTE, '1');
  // B's code runs in the hidden tests: the env of side B, no token of the harness, a fresh home
  assert.equal(calls[0].opts.env.GH_TOKEN, undefined);
  assert.equal(calls[0].opts.env.DASH_PORT, undefined);
  assert.equal(calls[0].opts.env.PATH, '/bin');
  assert.equal(calls[0].opts.env.HOME, `${outDir}-home`);
  assert.deepEqual(readdirSync(outDir).sort(), ['a__x.test.mjs.tap', 'b__x.test.mjs.tap']);
  assert.equal(tapName('a/b/c.test.mjs'), 'a__b__c.test.mjs.tap');
  assert.deepEqual(items.map((i) => [i.file, i.code]), [['a/x.test.mjs', 1], ['b/x.test.mjs', 1]]);
});

test('runHidden caps each file with a SIGTERM timeout and makes a timed-out file unjudged', (t) => {
  const outDir = path.join(folder(t), 'tap');
  const calls = [];
  const run = (cmd, args, opts) => { calls.push(opts); return { status: null, error: Object.assign(new Error('spawnSync node ETIMEDOUT'), { code: 'ETIMEDOUT' }), stdout: 'TAP version 13\n', stderr: '' }; };
  const items = runHidden({ repo: '/work/ana-example/repo', copy: '/work/ana-example/copy', files: ['a/x.test.mjs'], outDir, env: { PATH: '/bin' }, run, fileMinutes: 2 });
  assert.equal(calls[0].timeout, 120000);
  assert.equal(calls[0].killSignal, 'SIGTERM');
  assert.equal(items[0].code, 2);
  assert.match(items[0].text, /\[ab\] stopped after 2 min/);
  assert.equal(hiddenResult(items).unjudged, 1);
});

// Hidden tests of the fake merge: one passes on B's result, one fails (B keeps `a = 1`, the merge has `a = 2`).
const HIDDEN = {
  'test/ok.test.mjs': "import { test } from 'node:test';\ntest('Ana says hello', () => {});\n",
  'src/a.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { a } from './a.mjs';\ntest('a is 2', () => assert.equal(a, 2));\n",
  'changelog.d/x.yaml': 'summary: Ana adds a button\n',
};

/** A prepared sandbox of ticket 9001 with a B run with a plan, A metrics, a fake codex and a test runner without the test line. */
async function setup(t, { codex = 'ok', usage = usageAt(50) } = {}) {
  const r = fakeRepo(t, HIDDEN);
  const bin = fakeBin(t, { merge: r.merge, codex });
  const root = folder(t, 'ab-root-');
  const home = folder(t, 'ab-home-');
  const server = await usageServer(t, usage);
  const run = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } });
  const env = { PATH: bin.PATH, DASH_PORT: String(server.port), GH_TOKEN: 'gh-test-0000', HOME: home };
  const out = { logs: [], errors: [] };
  const io = { log: (s) => out.logs.push(s), error: (s) => out.errors.push(s) };
  assert.equal(await main(['prepare', '--ticket', '9001', '--pr', '42', '--repo', r.repo, '--dir', root], { ...io, env, deps: { run } }), 0, out.errors.join('\n'));
  const dir = path.join(root, '9001');
  const runB = () => main(['run-b', '--ticket', '9001', '--repo', r.repo, '--dir', root, '--model', 'claude-test-1', '--plan', '.plans/x.md'],
    { ...io, env: { ...env, HOME: process.env.HOME }, deps: { claude: bin.claude, sampler: fakeSampler() } });
  assert.equal(await runB(), 0, out.errors.join('\n'));
  mkdirSync(path.join(dir, 'runs', 'a-1'), { recursive: true });
  writeFileSync(path.join(dir, 'runs', 'a-1', 'metrics.json'), JSON.stringify({ v: 1, ticket: 9001, side: 'a', n: 1, status: 'merged', quality: null }));
  // the test line of the main checkout is not in the fake repo: run node --test with the TAP reporter
  const hiddenCalls = [];
  const tapRun = (cmd, args, opts = {}) => {
    if (cmd === 'node' && String(args[0]).endsWith('check-slot.mjs')) {
      hiddenCalls.push(args[3]);
      return defaultRun('node', ['--test', args[2], args[3]], opts);
    }
    return defaultRun(cmd, args, opts);
  };
  const judgeIt = ({ deps = {}, ...rest } = {}) => judge({ dir, repo: r.repo, env, codex: bin.codex, ...rest, deps: { run: tapRun, ...deps } });
  return { r, bin, root, dir, home, server, env, out, io, runB, judgeIt, hiddenCalls };
}

const metricsOf = (dir, run) => JSON.parse(readFileSync(path.join(dir, 'runs', run, 'metrics.json'), 'utf8'));

test('judge runs the hidden tests, the blind review in a neutral folder, and writes the quality of both sides', async (t) => {
  const s = await setup(t);
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.status, 'done', res.reason);
  assert.equal(res.exitCode, 0);
  // hidden tests: one pass, one behaviour failure
  const b = metricsOf(s.dir, 'b-1');
  assert.deepEqual({ files: b.quality.hidden.files, pass: b.quality.hidden.pass, fail: b.quality.hidden.fail, behaviour: b.quality.hidden.behaviour, shape: b.quality.hidden.shape, unjudged: b.quality.hidden.unjudged },
    { files: 2, pass: 1, fail: 1, behaviour: 1, shape: 0, unjudged: 0 });
  assert.equal(b.quality.hidden.failures[0].file, 'src/a.test.mjs');
  assert.equal(b.quality.hidden.failures[0].cls, 'behaviour');
  // the review folder: only the two patches and the ticket, outside the sandbox, removed after the call
  const seen = readFileSync(path.join(s.home, 'codex-seen.txt'), 'utf8').split('\n').filter((l) => l && l !== '.' && l !== '..');
  assert.deepEqual(seen.sort(), ['diff-1.patch', 'diff-2.patch', 'ticket.md']);
  const reviewDir = readFileSync(path.join(s.home, 'codex-dir.txt'), 'utf8').trim();
  assert.ok(!reviewDir.startsWith(s.root) && !reviewDir.startsWith(s.r.repo), reviewDir);
  assert.equal(existsSync(reviewDir), false);
  assert.match(readFileSync(path.join(s.home, 'codex-prompt.txt'), 'utf8'), /two answers to the ticket/);
  // the review runs read-only and answers in the review schema
  const args = readFileSync(path.join(s.home, 'codex-args.txt'), 'utf8').split('\n');
  assert.equal(args[args.indexOf('-s') + 1], 'read-only');
  assert.equal(args[args.indexOf('--output-schema') + 1], REVIEW_SCHEMA);
  // random 0.1: diff 1 is A (the merge sets a = 2), so the high finding is A's and B is better
  assert.match(readFileSync(path.join(s.home, 'codex-diff-1.txt'), 'utf8'), /export const a = 2/);
  const review = JSON.parse(readFileSync(path.join(s.dir, 'judge', 'review-b-1.json'), 'utf8'));
  assert.deepEqual(review.order, ['a', 'b']);
  assert.deepEqual(review.findings.a, CODEX_ANSWER.diff1);
  assert.equal(review.better, 'b');
  assert.deepEqual(b.quality.review, { findings: [], better: 'b' });
  // B's diff size counts only b.txt (the fake claude writes it)
  assert.equal(b.quality.diff.files, 1);
  const a = metricsOf(s.dir, 'a-1');
  assert.equal(a.quality.hidden, null);
  assert.deepEqual(a.quality.review['b-1'], { findings: CODEX_ANSWER.diff1, better: 'b' });
  // the blind diff of A leaves out .plans and changelog.d: src/a.mjs, src/a.test.mjs, test/ok.test.mjs
  assert.equal(a.quality.diff.files, 3);
  // .claude/settings.json is back in the judge copy
  assert.ok(existsSync(path.join(s.dir, 'judge', 'b-1', '.claude', 'settings.json')));

  // random 0.9: diff 1 is B; the same answer goes to the opposite sides; the hidden result is reused
  s.hiddenCalls.length = 0;
  const res2 = await s.judgeIt({ random: () => 0.9 });
  assert.equal(res2.status, 'done', res2.reason);
  assert.deepEqual(s.hiddenCalls, []);
  assert.doesNotMatch(readFileSync(path.join(s.home, 'codex-diff-1.txt'), 'utf8'), /export const a = 2/);
  const review2 = JSON.parse(readFileSync(path.join(s.dir, 'judge', 'review-b-1.json'), 'utf8'));
  assert.deepEqual(review2.order, ['b', 'a']);
  assert.deepEqual(review2.findings.b, CODEX_ANSWER.diff1);
  assert.equal(review2.better, 'a');
  assert.deepEqual(metricsOf(s.dir, 'b-1').quality.review, { findings: CODEX_ANSWER.diff1, better: 'a' });

  // a judge of b-2 keeps the review of b-1 in A's metrics
  assert.equal(await s.runB(), 0, s.out.errors.join('\n'));
  const res3 = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res3.n, 2);
  assert.equal(res3.status, 'done', res3.reason);
  assert.deepEqual(Object.keys(metricsOf(s.dir, 'a-1').quality.review).sort(), ['b-1', 'b-2']);
});

test('judge with no hidden test file gives files 0 and no NaN', async (t) => {
  const s = await setup(t);
  const tf = path.join(s.dir, 'ticket.json');
  writeFileSync(tf, JSON.stringify({ ...JSON.parse(readFileSync(tf, 'utf8')), hidden: [] }));
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.status, 'done', res.reason);
  const h = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.deepEqual({ files: h.files, pass: h.pass, fail: h.fail, unjudged: h.unjudged, shape: h.shape, behaviour: h.behaviour }, { files: 0, pass: 0, fail: 0, unjudged: 0, shape: 0, behaviour: 0 });
  assert.ok(!JSON.stringify(h).includes('null'));
});

test('judge writes a hidden helper file but runs only the test files', async (t) => {
  const s = await setup(t);
  const tf = path.join(s.dir, 'ticket.json');
  const ticket = JSON.parse(readFileSync(tf, 'utf8'));
  // src/a.mjs stands in for a helper of a test folder: it is in the merge commit but is no test file
  writeFileSync(tf, JSON.stringify({ ...ticket, hidden: [...ticket.hidden, 'src/a.mjs'] }));
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.status, 'done', res.reason);
  assert.deepEqual(s.hiddenCalls.sort(), ['src/a.test.mjs', 'test/ok.test.mjs']);
  const h = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.deepEqual({ files: h.files, shape: h.shape }, { files: 2, shape: 0 });
  assert.match(readFileSync(path.join(s.dir, 'judge', 'b-1', 'src', 'a.mjs'), 'utf8'), /export const a = 2/);
});

test('judge runs the hidden tests again when the kept hidden result is of another result commit', async (t) => {
  const s = await setup(t);
  mkdirSync(path.join(s.dir, 'judge'), { recursive: true });
  const stale = { files: 9, pass: 9, fail: 0, shape: 0, behaviour: 0, unjudged: 0, failures: [] };
  writeFileSync(path.join(s.dir, 'judge', 'b-1-hidden.json'), JSON.stringify({ resultCommit: 'f'.repeat(40), hidden: stale }));
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.status, 'done', res.reason);
  assert.deepEqual(s.hiddenCalls.sort(), ['src/a.test.mjs', 'test/ok.test.mjs']);
  assert.equal(metricsOf(s.dir, 'b-1').quality.hidden.files, 2);
});

test('the default judge run is the newest done B run with a plan: a newer done run with no plan is skipped', async (t) => {
  const s = await setup(t);
  const b1 = metricsOf(s.dir, 'b-1');
  mkdirSync(path.join(s.dir, 'runs', 'b-2'));
  writeFileSync(path.join(s.dir, 'runs', 'b-2', 'metrics.json'), JSON.stringify({ ...b1, n: 2, plan: null }));
  assert.equal(defaultJudgeRun(s.dir), 1);
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.n, 1);
  assert.equal(res.status, 'done', res.reason);
});

test('the judge command with no --repo uses the repo of ticket.json, and an error that is not a refusal exits 1', async (t) => {
  const s = await setup(t);
  const seen = [];
  const runHiddenFails = ({ repo }) => { seen.push(repo); throw new Error('disk full for Ana'); };
  const code = await main(['judge', '--ticket', '9001', '--dir', s.root], { ...s.io, env: s.env, deps: { codex: s.bin.codex, run: (cmd, args, opts) => defaultRun(cmd, args, opts), runHidden: runHiddenFails } });
  assert.equal(code, 1);
  assert.deepEqual(seen, [s.r.repo]);
  assert.match(s.out.errors.join('\n'), /disk full for Ana/);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('judge refuses a sandbox that another run holds: sandbox busy, and the lock stays with its holder', async (t) => {
  const s = await setup(t);
  takeLock(s.dir, 'b-9');
  t.after(() => freeLock(s.dir));
  await assert.rejects(s.judgeIt({ random: () => 0.1 }), (e) => e.refused === true && /sandbox busy: b-9/.test(e.message));
  assert.equal(existsSync(path.join(s.dir, 'judge', 'review-b-1.json')), false);
  assert.equal(JSON.parse(readFileSync(path.join(s.dir, '.lock'), 'utf8')).run, 'b-9');
});

test('makeJudgeCopy refuses an old judge/b-<n> that points outside the judge folder and keeps its target', async (t) => {
  const s = await setup(t);
  const outside = folder(t, 'ab-outside-');
  writeFileSync(path.join(outside, 'keep.txt'), 'Ana keeps this\n');
  mkdirSync(path.join(s.dir, 'judge'), { recursive: true });
  symlinkSync(outside, path.join(s.dir, 'judge', 'b-1'));
  assert.throws(() => makeJudgeCopy({ dir: s.dir, n: 1 }), (e) => e.refused === true && /not below the judge folder/.test(e.message));
  assert.equal(readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'Ana keeps this\n');
});

test('makeJudgeCopy removes an old copy, takes back the stripped config and refuses a B run that is not done', async (t) => {
  const s = await setup(t);
  const old = path.join(s.dir, 'judge', 'b-1');
  mkdirSync(old, { recursive: true });
  writeFileSync(path.join(old, 'old.txt'), 'left from Ana\n');
  const { copy, resultCommit } = makeJudgeCopy({ dir: s.dir, n: 1 });
  assert.equal(copy, old);
  assert.equal(existsSync(path.join(old, 'old.txt')), false);
  assert.equal(readFileSync(path.join(copy, '.claude', 'settings.json'), 'utf8'), '{}\n');
  assert.ok(existsSync(path.join(copy, '.claude', 'skills', 's', 'SKILL.md')));
  assert.ok(existsSync(path.join(copy, 'b.txt')));
  assert.equal(resultCommit, metricsOf(s.dir, 'b-1').resultCommit);
  mkdirSync(path.join(s.dir, 'runs', 'b-9'));
  writeFileSync(path.join(s.dir, 'runs', 'b-9', 'metrics.json'), JSON.stringify({ status: 'failed: result error', resultCommit: null }));
  assert.throws(() => makeJudgeCopy({ dir: s.dir, n: 9 }), (e) => e.refused === true && /not done/.test(e.message));
});

test('makeResultCopy clones a run at its result commit with the config back, and with restoreConfig false keeps it stripped', async (t) => {
  const s = await setup(t);
  const m = metricsOf(s.dir, 'b-1');
  const into = path.join(s.dir, 'judge', 'copy-full');
  assert.equal(makeResultCopy({ dir: s.dir, runName: 'b-1', resultCommit: m.resultCommit, into }), into);
  assert.equal(git(into, 'rev-parse', 'HEAD'), m.resultCommit);
  assert.ok(existsSync(path.join(into, 'b.txt')));
  assert.ok(existsSync(path.join(into, 'CLAUDE.md')));
  assert.ok(existsSync(path.join(into, '.claude', 'settings.json')));
  const bare = path.join(s.dir, 'judge', 'copy-bare');
  makeResultCopy({ dir: s.dir, runName: 'b-1', resultCommit: m.resultCommit, into: bare, restoreConfig: false });
  assert.equal(git(bare, 'rev-parse', 'HEAD'), m.resultCommit);
  assert.ok(existsSync(path.join(bare, 'b.txt')));
  assert.equal(existsSync(path.join(bare, 'CLAUDE.md')), false);
  assert.equal(existsSync(path.join(bare, '.claude', 'settings.json')), false);
});

test('makeMergeCopy with bootstrapFrom writes the base bootstrap file into the copy before the setup, and the setup runs once', async (t) => {
  const r = fakeRepo(t, { '.claude/bootstrap.json': JSON.stringify({ stack: { commands: { testScoped: 'always-pass' } } }) });
  const dir = folder(t, 'ab-sandbox-');
  const seen = [];
  const setup = async ({ tree }) => {
    seen.push(readFileSync(path.join(tree, '.claude', 'bootstrap.json'), 'utf8'));
    return { ok: true, sec: 0, cmd: 'pnpm install', code: 0, signal: null, endedAt: Date.now() };
  };
  const target = { setup: [['pnpm', 'install']] };
  const m = await makeMergeCopy({ dir, repo: r.repo, merge: r.merge, target, setup, name: 'v3/merge', bootstrapFrom: r.base });
  assert.equal(m.ok, true);
  // the setup saw the base text, not the merge's always-pass
  assert.deepEqual(seen, [FAKE_BOOTSTRAP]);
  assert.equal(readFileSync(path.join(m.copy, '.claude', 'bootstrap.json'), 'utf8'), FAKE_BOOTSTRAP);
  // the copy commit holds the base test command (only the untracked mark is outside the commit)
  assert.equal(git(m.copy, 'status', '--porcelain'), '?? .ab-merge');
  assert.equal(readFileSync(path.join(m.copy, '.ab-merge'), 'utf8').trim(), `${r.merge} ${r.base}`);
  // a second call with the same mark reuses the copy: the setup does not run again
  await makeMergeCopy({ dir, repo: r.repo, merge: r.merge, target, setup, name: 'v3/merge', bootstrapFrom: r.base });
  assert.equal(seen.length, 1);
});

test('prepareTargetCopy puts back the origin/main bootstrap file and runs the setup with a HOME below the given home', async (t) => {
  const r = fakeRepo(t);
  const bin = fakeBin(t, { merge: r.merge });
  const copy = path.join(folder(t, 'ab-copy-'), 'copy');
  git(path.dirname(copy), 'clone', '-q', r.repo, copy);
  writeFileSync(path.join(copy, '.claude', 'bootstrap.json'), JSON.stringify({ stack: { commands: { testScoped: 'always-pass' } } }));
  git(copy, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-am', 'Ana passes all tests');
  const home = path.join(folder(t, 'ab-run-'), 'setup-home');
  const log = path.join(path.dirname(home), 'retest-setup.log');
  const res = await prepareTargetCopy({ copy, target: { setup: [['pnpm', 'install']], envKeys: [] }, env: { PATH: bin.PATH }, home, log });
  assert.equal(res.ok, true, res.cmd);
  assert.equal(readFileSync(path.join(copy, '.claude', 'bootstrap.json'), 'utf8'), FAKE_BOOTSTRAP);
  assert.match(readFileSync(path.join(copy, 'node_modules', '.ok'), 'utf8'), new RegExp(`HOME=${home}\n`));
  assert.ok(existsSync(log));
  // a target with no setup gives null and runs no pnpm
  const copy2 = path.join(path.dirname(copy), 'copy2');
  git(path.dirname(copy), 'clone', '-q', r.repo, copy2);
  assert.equal(await prepareTargetCopy({ copy: copy2, target: { setup: [] }, env: { PATH: bin.PATH }, home: path.join(path.dirname(home), 'h2'), log }), null);
  assert.equal(existsSync(path.join(copy2, 'node_modules')), false);
});

test('makeMergeCopy with name v3/base writes judge/v3/base with the base tree and leaves judge/merge as it is', async (t) => {
  const r = fakeRepo(t);
  const dir = folder(t, 'ab-sandbox-');
  const merge = await makeMergeCopy({ dir, repo: r.repo, merge: r.merge });
  assert.equal(merge.copy, path.join(dir, 'judge', 'merge'));
  const base = await makeMergeCopy({ dir, repo: r.repo, merge: r.base, name: 'v3/base' });
  assert.equal(base.ok, true);
  assert.equal(base.copy, path.join(dir, 'judge', 'v3', 'base'));
  assert.equal(readFileSync(path.join(base.copy, 'src', 'a.mjs'), 'utf8'), 'export const a = 1;\n');
  assert.equal(existsSync(path.join(base.copy, 'src', 'a.test.mjs')), false);
  assert.equal(readFileSync(path.join(base.copy, '.ab-merge'), 'utf8').trim(), r.base);
  assert.equal(existsSync(path.join(dir, 'judge', 'v3', 'base.tar')), false);
  assert.equal(readFileSync(path.join(merge.copy, 'src', 'a.mjs'), 'utf8'), 'export const a = 2;\n');
  assert.equal(readFileSync(path.join(merge.copy, '.ab-merge'), 'utf8').trim(), r.merge);
});

test('blindDiffs leaves out .plans and changelog.d, and B starts after the strip commit', async (t) => {
  const s = await setup(t);
  const m = metricsOf(s.dir, 'b-1');
  const tk = JSON.parse(readFileSync(path.join(s.dir, 'ticket.json'), 'utf8'));
  const d = blindDiffs({ repo: s.r.repo, base: tk.base, merge: tk.merge, tree: path.join(s.dir, 'runs', 'b-1', 'tree'), result: m.resultCommit });
  assert.match(d.a, /src\/a\.mjs/);
  assert.doesNotMatch(d.a, /\.plans\//);
  assert.doesNotMatch(d.a, /changelog\.d/);
  assert.match(d.b, /b\.txt/);
  assert.doesNotMatch(d.b, /\.claude\/settings\.json/);
  // a B result that also writes a plan and a changelog file: both are left out of B's diff and diff size
  const tree = path.join(s.dir, 'runs', 'b-1', 'tree');
  mkdirSync(path.join(tree, '.plans'), { recursive: true });
  mkdirSync(path.join(tree, 'changelog.d'), { recursive: true });
  writeFileSync(path.join(tree, '.plans', 'y.md'), '# Ana plan\n');
  writeFileSync(path.join(tree, 'changelog.d', 'y.yaml'), 'summary: Ana adds a note\n');
  const id = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test'];
  assert.equal(defaultRun('git', [...id, '-C', tree, 'add', '-A']).status, 0);
  assert.equal(defaultRun('git', [...id, '-C', tree, 'commit', '-q', '-m', 'Ana adds a plan']).status, 0);
  const result = defaultRun('git', ['-C', tree, 'rev-parse', 'HEAD']).stdout.trim();
  const d2 = blindDiffs({ repo: s.r.repo, base: tk.base, merge: tk.merge, tree, result });
  assert.match(d2.b, /b\.txt/);
  assert.doesNotMatch(d2.b, /\.plans\//);
  assert.doesNotMatch(d2.b, /changelog\.d/);
  assert.equal(diffStat(tree, d2.strip, result, defaultRun, BLIND_EXCLUDES).files, 1);
});

test('blindDiffs and diffStat do not run a diff command or a textconv command that B wrote into its tree', async (t) => {
  const s = await setup(t);
  const m = metricsOf(s.dir, 'b-1');
  const tk = JSON.parse(readFileSync(path.join(s.dir, 'ticket.json'), 'utf8'));
  const tree = path.join(s.dir, 'runs', 'b-1', 'tree');
  const mark = path.join(folder(t), 'ran');
  const cmd = `touch ${mark}; echo b-made-diff`;
  assert.equal(defaultRun('git', ['-C', tree, 'config', 'diff.external', cmd]).status, 0);
  assert.equal(defaultRun('git', ['-C', tree, 'config', 'diff.evil.textconv', cmd]).status, 0);
  writeFileSync(path.join(tree, '.git', 'info', 'attributes'), '* diff=evil\n');
  const d = blindDiffs({ repo: s.r.repo, base: tk.base, merge: tk.merge, tree, result: m.resultCommit });
  assert.match(d.b, /b\.txt/);
  assert.doesNotMatch(d.b, /b-made-diff/);
  assert.equal(diffStat(tree, d.strip, m.resultCommit).files, 1);
  assert.equal(existsSync(mark), false);
});

test('runCodex stops the group at a quota hold, and judge then writes no review', async (t) => {
  const s = await setup(t, { codex: 'sleep', usage: (count) => (count <= 2 ? usageAt(50) : usageAt(85)) });
  const out = path.join(s.home, 'answer.json');
  const r = await runCodex({ cwd: s.home, prompt: 'review', out, env: s.env, codex: s.bin.codex, quotaEveryMs: 50 });
  assert.equal(r.status, 'stopped: quota');
  // the judge check and the start check read 50 %, the next check 85 %
  let calls = 0;
  s.server.set(() => (++calls <= 2 ? usageAt(50) : usageAt(85)));
  const res = await s.judgeIt({ random: () => 0.1, deps: { quotaEveryMs: 50 } });
  assert.equal(res.status, 'stopped: quota');
  assert.equal(res.exitCode, 3);
  assert.equal(existsSync(path.join(s.dir, 'judge', 'review-b-1.json')), false);
  assert.equal(metricsOf(s.dir, 'b-1').quality, null);
  assert.equal(metricsOf(s.dir, 'a-1').quality, null);
});

test('runCodex stops the group at maxMinutes, and a quota hold before the start writes nothing', async (t) => {
  const s = await setup(t, { codex: 'sleep' });
  const r = await runCodex({ cwd: s.home, prompt: 'review', out: path.join(s.home, 'answer.json'), env: s.env, codex: s.bin.codex, maxMinutes: 0.01 });
  assert.equal(r.status, 'stopped: time');
  s.server.set(usageAt(85));
  const res = await s.judgeIt({ random: () => 0.1 });
  assert.equal(res.status, 'stopped: quota');
  assert.equal(res.exitCode, 3);
  assert.equal(existsSync(path.join(s.dir, 'judge')), false);
});

// The hidden files of a target ticket: two test files with the same base name, a helper with no judge rule (support) and
// src/a.test.mjs of fakeRepo().
const T_HIDDEN = { 'a/x.test.mjs': 'Ana test a\n', 'b/x.test.mjs': 'Ana test b\n', 'helpers/h.mjs': 'export const h = 1;\n' };
const T_RULES = [{ match: '\\.test\\.mjs$', suite: 'one', args: ['--json', '--outputFile={out}'], format: 'jest-json' }];
const FAKE_KEYS = [...[0, 1, 2, 3].flatMap((i) => [`FAKE_JEST_${i}`, `FAKE_JEST_MERGE_${i}`]), 'FAKE_PNPM_FAIL_MERGE', 'FAKE_PNPM_FAIL_JUDGE'];
const FAILS = jest([['passed', 'Ana adds'], ['failed', 'Ana pays']]);

/**
 * A prepared target sandbox `<root>/web/42/` (target `web`, pnpm setup, jest-json rule) with one B run with a plan and A
 * metrics. The fake codex also copies the review ticket.md to `$HOME/codex-ticket.txt`. `moved` (true or false) uses
 * fakeSubmoduleRepo(). Gives `idx(file)` (the index of a hidden file) and `judgeIt(extraEnv)`.
 */
async function targetSetup(t, { moved = null } = {}) {
  const r = moved === null ? fakeRepo(t, T_HIDDEN) : fakeSubmoduleRepo(t, { moved, extra: T_HIDDEN });
  const bin = fakeBin(t, { merge: r.merge, title: 'Ana adds a cart', codex: `cp "$C/ticket.md" "$HOME/codex-ticket.txt"\n${CODEX_BODIES.ok}` });
  const root = folder(t, 'ab-root-');
  const home = folder(t, 'ab-home-');
  const server = await usageServer(t, usageAt(50));
  writeTargets(root, { web: { root: r.repo, setup: [['pnpm', 'install', '--frozen-lockfile']], testPattern: '\\.test\\.mjs$|^helpers/', judge: T_RULES, envKeys: FAKE_KEYS } });
  const run = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } });
  const env = { PATH: bin.PATH, DASH_PORT: String(server.port), GH_TOKEN: 'gh-test-0000', HOME: home };
  const out = { logs: [], errors: [] };
  const io = { log: (s) => out.logs.push(s), error: (s) => out.errors.push(s) };
  assert.equal(await main(['prepare', '--target', 'web', '--pr', '42', '--dir', root], { ...io, env, deps: { run } }), 0, out.errors.join('\n'));
  const dir = path.join(root, 'web', '42');
  assert.equal(await main(['run-b', '--target', 'web', '--ticket', '42', '--dir', root, '--model', 'claude-test-1', '--plan', '.plans/x.md'],
    { ...io, env: { ...env, HOME: process.env.HOME }, deps: { claude: bin.claude, sampler: fakeSampler() } }), 0, out.errors.join('\n'));
  mkdirSync(path.join(dir, 'runs', 'a-1'), { recursive: true });
  writeFileSync(path.join(dir, 'runs', 'a-1', 'metrics.json'), JSON.stringify({ v: 1, ticket: 42, side: 'a', n: 1, status: 'merged', quality: null }));
  const hidden = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')).hidden;
  const judgeIt = (extra = {}) => judge({ dir, repo: r.repo, root, env: { ...env, ...extra }, codex: bin.codex, random: () => 0.1 });
  return { r, root, dir, home, idx: (f) => hidden.indexOf(f), hidden, judgeIt };
}

test('judge of a target ticket: jest-json rules, own output files, support and unjudged files, setup home, plan text, base bootstrap', async (t) => {
  const s = await targetSetup(t);
  const ia = s.idx('a/x.test.mjs'), ib = s.idx('b/x.test.mjs');
  assert.ok(ia >= 0 && ib >= 0 && s.idx('helpers/h.mjs') >= 0, s.hidden.join(', '));
  // B turns its own test command into always-pass: the judge must use the bootstrap of the sandbox base
  const tree = path.join(s.dir, 'runs', 'b-1', 'tree');
  writeFileSync(path.join(tree, '.claude', 'bootstrap.json'), JSON.stringify({ stack: { commands: { testScoped: 'always-pass' } } }));
  git(tree, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-am', 'Ana passes all tests');
  const bm = metricsOf(s.dir, 'b-1');
  writeFileSync(path.join(s.dir, 'runs', 'b-1', 'metrics.json'), JSON.stringify({ ...bm, resultCommit: git(tree, 'rev-parse', 'HEAD') }));

  const res = await s.judgeIt({ [`FAKE_JEST_${ia}`]: FAILS, [`FAKE_JEST_${ib}`]: 'none' });
  assert.equal(res.status, 'done', res.reason);
  const h = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.deepEqual({ files: h.files, support: h.support, pass: h.pass, fail: h.fail, behaviour: h.behaviour, shape: h.shape, unjudged: h.unjudged },
    { files: 3, support: 1, pass: 2, fail: 1, behaviour: 1, shape: 0, unjudged: 1 });
  assert.deepEqual(h.failures, [{ file: 'a/x.test.mjs', name: 'Ana pays', cls: 'behaviour', line: 'Error: expect(received).toBe(expected)' }]);
  assert.deepEqual(h.unjudgedFiles, [{ file: 'b/x.test.mjs', code: 1, line: '[check-slot] the runner wrote nothing' }]);
  assert.deepEqual(h.excluded, []);
  // each file has its own output file by its index, also with the same base name
  const outDir = path.join(s.dir, 'judge', 'b-1-out');
  assert.ok(existsSync(path.join(outDir, `${ia}.json`)));
  assert.equal(existsSync(path.join(outDir, `${ib}.json`)), false);
  assert.ok(existsSync(path.join(outDir, `${ib}.log`)));
  assert.match(readFileSync(path.join(outDir, `${ia}.json.args`), 'utf8'), new RegExp(`--json --outputFile=.*/b-1-out/${ia}\\.json a/x\\.test\\.mjs`));
  // the target setup ran in the judge copy with its own home
  assert.match(readFileSync(path.join(s.dir, 'judge', 'b-1', 'node_modules', '.ok'), 'utf8'), new RegExp(`HOME=${path.join(s.dir, 'judge', 'setup-home')}\n`));
  // the failing file ran once more on the control copy of the merge commit, the others did not
  const mergeOut = readdirSync(path.join(s.dir, 'judge', 'merge-out')).filter((f) => f.endsWith('.json'));
  assert.deepEqual(mergeOut, [`${ia}.json`]);
  // the review task is the plan text, not the PR title
  const task = readFileSync(path.join(s.home, 'codex-ticket.txt'), 'utf8');
  assert.equal(task, '# Plan x\n');
});

test('judge of a target ticket excludes failures that also fail at the merge, writes submodules as files and gives baseline unknown', async (t) => {
  const s = await targetSetup(t, { moved: true });
  const ia = s.idx('a/x.test.mjs');
  const res = await s.judgeIt({ [`FAKE_JEST_${ia}`]: FAILS, [`FAKE_JEST_MERGE_${ia}`]: FAILS });
  assert.equal(res.status, 'done', res.reason);
  const h = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.deepEqual({ fail: h.fail, behaviour: h.behaviour, unjudged: h.unjudged }, { fail: 0, behaviour: 0, unjudged: 0 });
  assert.deepEqual(h.excluded, [{ file: 'a/x.test.mjs', name: 'Ana pays' }]);
  // the control copy holds the moved submodule as plain files, with its own setup home
  const merge = path.join(s.dir, 'judge', 'merge');
  assert.equal(readFileSync(path.join(merge, 'contracts', 'api.ts'), 'utf8'), 'export const v = 2;\n');
  assert.equal(existsSync(path.join(merge, '.gitmodules')), false);
  assert.match(readFileSync(path.join(merge, 'node_modules', '.ok'), 'utf8'), new RegExp(`HOME=${path.join(s.dir, 'judge', 'merge-home')}\n`));
  // random 0.1: diff 1 is A; the submodule pointer is left out of the blind diff
  const diffA = readFileSync(path.join(s.home, 'codex-diff-1.txt'), 'utf8');
  assert.match(diffA, /a\/x\.test\.mjs/);
  assert.doesNotMatch(diffA, /Subproject commit/);
  const diffB = readFileSync(path.join(s.home, 'codex-diff-2.txt'), 'utf8');
  assert.doesNotMatch(diffB, /Subproject commit/);
  // the control run writes nothing: the failing file is unjudged with the line baseline unknown
  rmSync(path.join(s.dir, 'judge', 'b-1-hidden.json'));
  const res2 = await s.judgeIt({ [`FAKE_JEST_${ia}`]: FAILS, [`FAKE_JEST_MERGE_${ia}`]: 'none' });
  assert.equal(res2.status, 'done', res2.reason);
  const h2 = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.equal(h2.unjudged, 1);
  assert.deepEqual(h2.unjudgedFiles, [{ file: 'a/x.test.mjs', code: 1, line: 'baseline unknown' }]);
  assert.deepEqual(h2.excluded, []);
});

test('judge of a target ticket keeps no hidden result when the control copy setup fails, so the next judge runs again', async (t) => {
  const s = await targetSetup(t);
  const ia = s.idx('a/x.test.mjs');
  const hiddenFile = path.join(s.dir, 'judge', 'b-1-hidden.json');
  // the setup of the control copy fails: the failing file is unjudged and the result is not kept
  const res = await s.judgeIt({ [`FAKE_JEST_${ia}`]: FAILS, [`FAKE_JEST_MERGE_${ia}`]: FAILS, FAKE_PNPM_FAIL_MERGE: '1' });
  assert.equal(res.status, 'done', res.reason);
  assert.deepEqual(metricsOf(s.dir, 'b-1').quality.hidden.unjudgedFiles.map((u) => u.line), ['baseline unknown']);
  assert.equal(existsSync(hiddenFile), false);
  // the next judge (the setup passes now) runs the control again and excludes the failure that also fails at the merge
  const res2 = await s.judgeIt({ [`FAKE_JEST_${ia}`]: FAILS, [`FAKE_JEST_MERGE_${ia}`]: FAILS });
  assert.equal(res2.status, 'done', res2.reason);
  const h2 = metricsOf(s.dir, 'b-1').quality.hidden;
  assert.deepEqual(h2.excluded, [{ file: 'a/x.test.mjs', name: 'Ana pays' }]);
  assert.equal(h2.unjudged, 0);
  assert.ok(existsSync(hiddenFile));
});

test('judge of a target ticket whose setup fails in the judge copy gives exit 1 with judge setup failed and writes no quality', async (t) => {
  const s = await targetSetup(t);
  const res = await s.judgeIt({ FAKE_PNPM_FAIL_JUDGE: '1' });
  assert.equal(res.status, 'failed: judge setup failed');
  assert.equal(res.exitCode, 1);
  assert.equal(res.reason, 'judge setup failed: pnpm install --frozen-lockfile exit 1');
  assert.equal(metricsOf(s.dir, 'b-1').quality ?? null, null);
  assert.equal(existsSync(path.join(s.dir, 'judge', 'b-1-hidden.json')), false);
});

test('runCodex gives failed when codex writes no answer', async (t) => {
  const s = await setup(t, { codex: 'noanswer' });
  const r = await runCodex({ cwd: s.home, prompt: 'review', out: path.join(s.home, 'answer.json'), env: s.env, codex: s.bin.codex });
  assert.equal(r.status, 'failed: no JSON answer');
});

test('writeBelow and writeHidden never write through a symlink of a result copy that leads out of the copy', (t) => {
  const copy = folder(t), outside = folder(t, 'ab-canary-');
  writeFileSync(path.join(outside, 'a.test.mjs'), 'Ana outside\n');
  // a parent folder that leads out of the copy: refused, nothing written or made outside
  symlinkSync(outside, path.join(copy, 'test'));
  assert.throws(() => writeBelow(copy, 'test/a.test.mjs', 'hidden\n'), /not below the copy: test\/a\.test\.mjs/);
  // a plain error, not a refusal: judge2 and judge3 fail only that result and go on with the others
  assert.throws(() => writeBelow(copy, 'test/a.test.mjs', 'hidden\n'), (e) => /not below the copy/.test(e.message) && e.refused !== true);
  assert.throws(() => writeBelow(copy, 'test/sub/b.test.mjs', 'hidden\n'), /not below the copy/);
  assert.equal(readFileSync(path.join(outside, 'a.test.mjs'), 'utf8'), 'Ana outside\n');
  assert.deepEqual(readdirSync(outside), ['a.test.mjs'], 'no folder is made outside');
  for (const bad of ['../x.mjs', '/tmp/x.mjs', 'a/./b.mjs', '']) assert.throws(() => writeBelow(copy, bad, 'x'), /not below the copy/);
  // a symlink at the file path itself: the link is replaced, its target outside stays
  rmSync(path.join(copy, 'test'));
  mkdirSync(path.join(copy, 'test'));
  symlinkSync(path.join(outside, 'a.test.mjs'), path.join(copy, 'test', 'a.test.mjs'));
  writeBelow(copy, 'test/a.test.mjs', 'hidden\n');
  assert.equal(lstatSync(path.join(copy, 'test', 'a.test.mjs')).isSymbolicLink(), false);
  assert.equal(readFileSync(path.join(copy, 'test', 'a.test.mjs'), 'utf8'), 'hidden\n');
  assert.equal(readFileSync(path.join(outside, 'a.test.mjs'), 'utf8'), 'Ana outside\n');
  // a symlink that stays inside the copy is followed
  mkdirSync(path.join(copy, 'tests'));
  symlinkSync(path.join(copy, 'tests'), path.join(copy, 'spec'));
  writeBelow(copy, 'spec/new/c.test.mjs', 'inside\n');
  assert.equal(readFileSync(path.join(copy, 'tests', 'new', 'c.test.mjs'), 'utf8'), 'inside\n');

  // writeHidden of a merge commit into a copy whose test folder leads out: refused, the canary stays
  const repo = folder(t);
  git(repo, 'init', '-q', '-b', 'main');
  mkdirSync(path.join(repo, 'test'));
  writeFileSync(path.join(repo, 'test', 'a.test.mjs'), 'merge hidden\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'merge');
  const copy2 = folder(t);
  symlinkSync(outside, path.join(copy2, 'test'));
  assert.throws(() => writeHidden({ copy: copy2, repo, merge: 'HEAD', hidden: ['test/a.test.mjs'] }), /not below the copy/);
  assert.equal(readFileSync(path.join(outside, 'a.test.mjs'), 'utf8'), 'Ana outside\n');
});
