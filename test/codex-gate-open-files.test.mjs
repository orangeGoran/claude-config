// The launcher's gate (codex-step.mjs gate) runs the open files of a Codex test block outside the Codex sandbox:
// a file that passes there is done, only a file that still fails goes to the Claude test session as open work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs');
const { gateCommand, parseResult, openWork, failurePlaces, rowOf } = await import(SCRIPT);

/** A Codex test block: result line, then the ## Test runs lines. */
const block = (result, runs) => [result, '', '## Summary', '', '- the tests of the change', '', '## Test runs', '',
  '- plan tests: 1 test files, 3 pass', ...runs, '', '## Lint', '', 'none', ''].join('\n');

const SCOPE = (files) => ({ code: 0, out: `scoped: ${files.length} test files (1 changed files)\nno test: none\n${files.join('\n')}\n`, err: '' });
const PASS_RUN = () => ({ code: 0, out: 'ℹ tests 3\nℹ pass 3\nℹ fail 0\n' });

/** A report with one Codex test step that fell back for the reason. */
const report = (reason) => ['# Run', '', '## Status: RUNNING', '', '## Timeline', '', '- 2026-12-20 10:00:00 — codex test: started',
  `- 2026-12-20 10:05:00 — test engine: codex → claude (${reason})`, ''].join('\n');

/**
 * Runs gateCommand on a temp folder that holds the files (repo path → text) and the result block.
 * runOpen(row, file) → { code, out }. Returns { code, text, stdout, ran, log }.
 */
function gate(text, { files = [], runOpen = () => ({ code: 0, out: 'ok' }), scope = () => SCOPE(['test/unit.test.mjs']), runFiles = PASS_RUN } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'codex-gate-open-'));
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  for (const f of files) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), '// a test\n'); }
  const out = path.join(dir, 'codex-test.txt');
  const log = path.join(dir, 'gate.out');
  writeFileSync(out, text);
  const ran = [];
  const logs = [];
  const keep = console.log;
  console.log = (l) => logs.push(l);
  try {
    const code = gateCommand({ worktree: dir, base: 'main', out, log }, {
      runOpen: (root, row, file) => { ran.push(`${row} ${file}`); return runOpen(row, file); },
      scope: () => scope(), runFiles: () => runFiles(), runOne: () => ({ code: 1, out: '' }), env: {},
    });
    return { code, text: readFileSync(out, 'utf8'), stdout: logs.join('\n'), ran, log: readFileSync(log, 'utf8') };
  } finally { console.log = keep; rmSync(dir, { recursive: true, force: true }); }
}

test('rowOf: an end-to-end file runs with the e2e row, any other file with the one row', () => {
  assert.equal(rowOf('test/orders.e2e-spec.ts'), 'e2e');
  assert.equal(rowOf('e2e/orders.spec.ts'), 'e2e');
  assert.equal(rowOf('src/orders.spec.ts'), 'one');
  assert.equal(rowOf('test/a.test.mjs'), 'one');
});

test('gate: a sandbox file that passes outside the sandbox is done, and the step stays on Codex', () => {
  const r = gate(block('## Result: done', ['- sandbox: test/orders.e2e-spec.ts — end-to-end']), { files: ['test/orders.e2e-spec.ts'] });
  assert.equal(r.code, 0, r.stdout);
  assert.deepEqual(r.ran, ['e2e test/orders.e2e-spec.ts']);
  assert.match(r.text, /^- gate passed: test\/orders\.e2e-spec\.ts — Test \(end to end\), exit 0 \(Codex: sandbox — end-to-end\)$/m);
  assert.doesNotMatch(r.text, /^- sandbox: /m);
  assert.match(r.text, /^- scoped: 1 test files, exit 0, 3 tests, 3 pass, 0 fail$/m);
  assert.equal(parseResult(r.text, 'test').ok, true);
  assert.match(r.stdout, /gate: open files outside the sandbox: 1 passed, 0 lines still open/);
  assert.match(r.log, /^\[gate\] open file test\/orders\.e2e-spec\.ts \(Test \(end to end\)\): exit 0$/m);
});

test('gate: a sandbox file that fails outside the sandbox too is the only open work of the Claude test session', () => {
  const r = gate(block('## Result: done', ['- sandbox: test/orders.e2e-spec.ts — end-to-end']), {
    files: ['test/orders.e2e-spec.ts'], runOpen: () => ({ code: 1, out: 'FAIL test/orders.e2e-spec.ts\nexpected 200, got 500\n' }),
  });
  assert.equal(r.code, 1);
  assert.match(r.text, /^- failed: test\/orders\.e2e-spec\.ts — fails outside the Codex sandbox too \(Test \(end to end\) exit 1: expected 200, got 500\)$/m);
  assert.match(r.text, /^## Result: done$/m);
  const res = parseResult(r.text, 'test');
  assert.deepEqual(res, { ok: false, reason: 'tests failed: test/orders.e2e-spec.ts' });
  // the gate still ran the scope: the block has the - scoped: line, so the fallback is partial, not the full step
  const w = openWork(r.text, report(res.reason));
  assert.equal(w.full, undefined, JSON.stringify(w));
  assert.deepEqual([w.failed, w.sandbox], [['test/orders.e2e-spec.ts'], []]);
});

test('gate: a mix — passed and failed files, a unit file on the one row, a file named twice runs once, a line with no file stays', () => {
  const runs = [
    '- sandbox: 428 scoped test files — test line wait',
    '- sandbox: test/a.e2e-spec.ts — end-to-end',
    '- sandbox: test/b.e2e-spec.ts — end-to-end',
    '- sandbox: test/api.test.mjs — listen EPERM',
    '- failed: test/b.e2e-spec.ts — in the change',
    '- sandbox: test/missing.e2e-spec.ts — end-to-end',
  ];
  const r = gate(block('## Result: done', runs), {
    files: ['test/a.e2e-spec.ts', 'test/b.e2e-spec.ts', 'test/api.test.mjs'],
    runOpen: (row, file) => (file === 'test/b.e2e-spec.ts' ? { code: 1, out: 'b breaks\n[check-slot] done: exit 1\n' } : { code: 0, out: 'ok' }),
  });
  assert.equal(r.code, 1);
  assert.deepEqual(r.ran, ['e2e test/a.e2e-spec.ts', 'e2e test/b.e2e-spec.ts', 'one test/api.test.mjs']);
  const runsOut = r.text.split('## Test runs')[1].split('## Lint')[0].split('\n').filter((l) => l.startsWith('- '));
  assert.deepEqual(runsOut, [
    '- plan tests: 1 test files, 3 pass',
    '- sandbox: 428 scoped test files — test line wait',
    '- gate passed: test/a.e2e-spec.ts — Test (end to end), exit 0 (Codex: sandbox — end-to-end)',
    '- failed: test/b.e2e-spec.ts — fails outside the Codex sandbox too (Test (end to end) exit 1: b breaks)',
    '- gate passed: test/api.test.mjs — Test (one file), exit 0 (Codex: sandbox — listen EPERM)',
    '- sandbox: test/missing.e2e-spec.ts — end-to-end',
    '- scoped: 1 test files, exit 0, 3 tests, 3 pass, 0 fail',
  ]);
  assert.match(r.stdout, /2 passed, 3 lines still open/);
  const w = openWork(r.text, report('sandbox: 428 scoped test files, test/missing.e2e-spec.ts'));
  assert.deepEqual([w.failed, w.sandbox], [['test/b.e2e-spec.ts'], ['428 scoped test files', 'test/missing.e2e-spec.ts']]);
});

test('gate: a row that cannot run keeps the line as it was', () => {
  const r = gate(block('## Result: done', ['- sandbox: test/orders.e2e-spec.ts — end-to-end']), {
    files: ['test/orders.e2e-spec.ts'], runOpen: () => ({ code: 2, out: '[check-slot] cannot run: no Test (end to end) command\n' }),
  });
  assert.equal(r.code, 1);
  assert.match(r.text, /^- sandbox: test\/orders\.e2e-spec\.ts — end-to-end$/m);
  assert.deepEqual(parseResult(r.text, 'test'), { ok: false, reason: 'sandbox: test/orders.e2e-spec.ts' });
});

test('gate: a block that Codex ended as tests failing becomes done when its failed files pass outside the sandbox', () => {
  const failing = block('## Result: failed — tests failing', ['- failed: test/api.test.mjs — in the change']);
  let r = gate(failing, { files: ['test/api.test.mjs'] });
  assert.equal(r.code, 0, r.stdout);
  assert.deepEqual(r.ran, ['one test/api.test.mjs']);
  assert.match(r.text, /^## Result: done$/m);
  assert.equal(parseResult(r.text, 'test').ok, true);
  // still failing: the block stays failing, with the - scoped: line, so the Claude session gets only that file
  r = gate(failing, { files: ['test/api.test.mjs'], runOpen: () => ({ code: 1, out: '✖ api fails\n' }) });
  assert.equal(r.code, 1);
  assert.match(r.text, /^## Result: failed — tests failing$/m);
  const w = openWork(r.text, report('tests failing'));
  assert.deepEqual([w.full, w.failed], [undefined, ['test/api.test.mjs']]);
  // a failing block with no open line stays failing (no evidence that the failure went away)
  r = gate(block('## Result: failed — tests failing', []));
  assert.match(r.text, /^## Result: failed — tests failing$/m);
});

test('gate: the time limit in the open-file runs gives no scoped run (the full Claude step)', () => {
  const r = gate(block('## Result: done', ['- sandbox: test/orders.e2e-spec.ts — end-to-end']), {
    files: ['test/orders.e2e-spec.ts'], runOpen: () => { const e = new Error('gate timeout'); e.code = 'GATE_TIMEOUT'; throw e; },
    scope: () => assert.fail('no scope after the time limit'),
  });
  assert.equal(r.code, 1);
  assert.match(r.text, /^## Result: failed — no scoped run \(gate timeout after 5400 s\)$/m);
});

test('failurePlaces: the failed files of a Jest output, fail closed when the summary names more files', () => {
  const jest = ['PASS src/ok.spec.ts', 'FAIL src/a.spec.ts (5.2 s)', '  ● a › works', '\u001b[1mFAIL\u001b[22m src/b.spec.ts', 'Summary of all failing tests',
    'FAIL src/a.spec.ts', 'Test Suites: 2 failed, 1 passed, 3 total', 'Tests:       2 failed, 9 passed, 11 total'].join('\n');
  assert.deepEqual(failurePlaces(jest), { places: ['src/a.spec.ts', 'src/b.spec.ts'], unplaced: 0 });
  assert.deepEqual(failurePlaces(jest.replace('Test Suites: 2 failed', 'Test Suites: 3 failed')), { places: ['src/a.spec.ts', 'src/b.spec.ts'], unplaced: 1 });
  // FAIL lines with no summary (the run stopped): one failure more that has no place
  assert.deepEqual(failurePlaces('FAIL src/a.spec.ts\n'), { places: ['src/a.spec.ts'], unplaced: 1 });
  // a Vitest test line is no file; "No tests found" gives nothing (the gate counts it as one unplaced failure)
  assert.deepEqual(failurePlaces('FAIL src/a.test.ts > suite > name\n'), { places: [], unplaced: 0 });
  assert.deepEqual(failurePlaces('No tests found, exiting with code 1\n'), { places: [], unplaced: 0 });
});

test('gate: a failing Jest scoped run sorts its failed files (partial fallback), and does not give tests incomplete', () => {
  const out = 'FAIL src/a.spec.ts\n  ● a › works\nTest Suites: 1 failed, 1 passed, 2 total\n';
  const r = gate(block('## Result: done', []), { scope: () => SCOPE(['src/a.spec.ts', 'src/b.spec.ts']), runFiles: () => ({ code: 1, out }) });
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.text, /tests incomplete/);
  // the gate folder is an empty repo: the sort calls the file "not a test file"; it is still the one open file
  assert.match(r.text, /^- failed: src\/a\.spec\.ts — /m);
  assert.deepEqual(openWork(r.text, report('tests failed: src/a.spec.ts')).failed, ['src/a.spec.ts']);
});

test('gate as a process: the worktree check-slot runs an e2e file with e2e and a unit file with one, then the scope', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'codex-gate-open-real-'));
  const rec = path.join(dir, 'slot.rec');
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
    mkdirSync(path.join(dir, '.claude', 'scripts'), { recursive: true });
    mkdirSync(path.join(dir, 'test'));
    writeFileSync(path.join(dir, 'test', 'orders.e2e-spec.ts'), '// e2e\n');
    writeFileSync(path.join(dir, 'test', 'y.test.mjs'), '// unit\n');
    writeFileSync(path.join(dir, '.claude', 'scripts', 'suite-mark.mjs'), "console.log('scoped: 1 test files (1 changed files)\\nno test: none\\ntest/z.test.mjs');\n");
    writeFileSync(path.join(dir, '.claude', 'scripts', 'check-slot.mjs'), [
      "import { appendFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(rec)}, process.argv.slice(2).join(' ') + '\\n');`,
      "const a = process.argv.slice(2);",
      "if (a[0] === 'one' && a[1] === 'test/y.test.mjs' && a.length === 2) { console.log('y fails'); process.exitCode = 1; }",
      "else console.log('ℹ tests 2\\nℹ pass 2\\nℹ fail 0');", ''].join('\n'));
    const out = path.join(dir, 'codex-test.txt');
    writeFileSync(out, block('## Result: done', ['- sandbox: test/orders.e2e-spec.ts — end-to-end', '- sandbox: test/y.test.mjs — listen EPERM']));
    const r = spawnSync(process.execPath, [SCRIPT, 'gate', '--worktree', dir, '--base', 'main', '--out', out, '--log', path.join(dir, 'gate.out')], { encoding: 'utf8' });
    assert.equal(r.status, 1, r.stderr + r.stdout);
    assert.deepEqual(readFileSync(rec, 'utf8').trim().split('\n'), ['e2e test/orders.e2e-spec.ts', 'one test/y.test.mjs', 'one test/z.test.mjs']);
    const text = readFileSync(out, 'utf8');
    assert.match(text, /^- gate passed: test\/orders\.e2e-spec\.ts — Test \(end to end\), exit 0/m);
    assert.match(text, /^- failed: test\/y\.test\.mjs — fails outside the Codex sandbox too \(Test \(one file\) exit 1: y fails\)$/m);
    assert.match(text, /^- scoped: 1 test files, exit 0, 2 tests, 2 pass, 0 fail$/m);
    const log = readFileSync(path.join(dir, 'gate.out'), 'utf8');
    assert.match(log, /\[gate\] open file test\/y\.test\.mjs \(Test \(one file\)\): exit 1\ny fails/);
    // the scoped run adds to the log; it does not replace the open-file runs
    assert.ok(log.indexOf('[gate] open file') < log.lastIndexOf('ℹ tests 2'), log);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
