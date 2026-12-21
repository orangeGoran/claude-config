// Tests for the replay set of a browser test (skills/browser-usability-test/scripts/replay.mjs):
// check(), the pure readers (step lines, log lines), classify and the finding decisions, the list
// checks, and the pack and run commands with fake click scripts that print the step() and log:
// lines themselves, so no browser and no project profile are needed. Made-up names and keys only.
//   node --test test/browser-usability-replay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testTmpDir } from './test-tmp.mjs';
import { logLine } from '../skills/browser-usability-test/scripts/log-summary.mjs';
import {
  CHECK_PREFIX,
  allowedRoot,
  check,
  classify,
  covered,
  decideFindings,
  descendants,
  formatLine,
  logCounts,
  logLines,
  noReplay,
  parseStepLines,
  summaryLine,
  validateEntry,
  validateList,
} from '../skills/browser-usability-test/scripts/replay.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPLAY = path.join(HERE, '..', 'skills', 'browser-usability-test', 'scripts', 'replay.mjs');
const tmp = testTmpDir('qa-replay-test-');
test.after(() => rmSync(tmp, { recursive: true, force: true }));

let n = 0;
/** A new empty folder below the test folder. */
const newDir = (name = 'd') => {
  const dir = path.join(tmp, `${name}-${++n}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};

/** A fake click script that prints the given stderr lines; `head` and `tail` add code. */
const fakeScript = (dir, name, lines, { head = '', tail = '' } = {}) => {
  const file = path.join(dir, name);
  writeFileSync(file, `${head}\n${lines.map((l) => `console.error(${JSON.stringify(l)});`).join('\n')}\n${tail}\n`);
  return file;
};

const entry = (script, steps, extra = {}) => ({
  script,
  args: [],
  account: 'ana',
  qaDir: path.join(tmp, 'qa', 'ana'),
  route: '/orders',
  width: 390,
  steps,
  ...extra,
});

const writeList = (dir, scripts, runSlug = 'add-order-export') => {
  const file = path.join(dir, 'replay-list.json');
  writeFileSync(file, JSON.stringify({ version: 1, runSlug, scripts }, null, 2));
  return file;
};

/** Runs replay.mjs; returns { status, out } with stdout and stderr together. */
const replay = (args, env = {}) => {
  const base = { ...process.env };
  delete base.QA_RUN_SLUG;
  const r = spawnSync(process.execPath, [REPLAY, ...args], { encoding: 'utf8', env: { ...base, ...env }, timeout: 60000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

/** Packs the entries into a new replay folder and gives the path of its replay.json. */
const packed = (scripts, runSlug = 'add-order-export') => {
  const dir = newDir('src');
  const to = path.join(newDir('qa'), 'replay', runSlug);
  const r = replay(['pack', writeList(dir, scripts, runSlug), '--to', to]);
  assert.equal(r.status, 0, r.out);
  return path.join(to, 'replay.json');
};

const LOG_CLEAN = `${logLine({})} (not saved)`;
const LOG_ONE_ERROR = `${logLine({ consoleErrors: [{ type: 'error' }] })} (not saved)`;

// ── check() ──────────────────────────────────────────────────────────────────

test('check() throws "check failed: <message>" for a falsy value and does nothing for a truthy value', () => {
  assert.equal(CHECK_PREFIX, 'check failed: ');
  assert.throws(() => check(false, '3 rows, want 2'), (err) => err instanceof Error && err.message === 'check failed: 3 rows, want 2');
  assert.throws(() => check(0, 'zero'), /^Error: check failed: zero$/);
  assert.equal(check(true, 'never'), undefined);
  assert.equal(check('x', 'never'), undefined);
});

test('lib.mjs re-exports check from replay.mjs', () => {
  const lib = readFileSync(path.join(HERE, '..', 'skills', 'browser-usability-test', 'scripts', 'lib.mjs'), 'utf8');
  assert.match(lib, /export \{ check \} from "\.\/replay\.mjs";/);
});

// ── the readers ──────────────────────────────────────────────────────────────

test('parseStepLines() reads the exact ok and FAIL lines of step()', () => {
  const steps = parseStepLines(
    [
      'ok   first-view (3 ms)',
      'FAIL filter-status (4 ms) — check failed: 3 rows, want 2',
      'FAIL bare (5 ms)',
      'ok  two-spaces (1 ms)',
      'some other line',
      'log: 0 console errors',
      'FAIL again (6 ms) — Timeout 5000ms exceeded',
      'ok   again (7 ms)',
      'FAIL multi (8 ms) — locator.click: Timeout 5000ms exceeded.',
      'Call log:',
      '  - waiting for getByRole(\'button\')',
    ].join('\n'),
  );
  assert.deepEqual(steps.get('first-view'), { ok: true, error: null });
  assert.deepEqual(steps.get('filter-status'), { ok: false, error: 'check failed: 3 rows, want 2' });
  assert.deepEqual(steps.get('bare'), { ok: false, error: '' });
  assert.equal(steps.has('two-spaces'), false);
  assert.equal(steps.has(' two-spaces'), false);
  assert.deepEqual(steps.get('again'), { ok: true, error: null }, 'the last line of a name wins');
  assert.deepEqual(steps.get('multi'), { ok: false, error: 'locator.click: Timeout 5000ms exceeded.' });
  assert.equal(steps.size, 5);
});

test('logCounts() sums the log: lines of two launch() calls, reads auth 429 and gives null for no line', () => {
  const a = `${logLine({ consoleErrors: [{}, {}], pageErrors: [{}], failedRequests: [{}], httpErrors: [{ status: 404 }, { status: 500 }], throttled: [{}] })} → /tmp/qa/log-a.json`;
  const b = `${logLine({ consoleErrors: [{}], httpErrors: [{ status: 404 }] })} (not saved)`;
  assert.deepEqual(logCounts([a, b]), { consoleErrors: 3, pageErrors: 1, failedRequests: 1, http: 3, auth429: 1 });
  assert.deepEqual(logCounts([LOG_CLEAN]), { consoleErrors: 0, pageErrors: 0, failedRequests: 0, http: 0, auth429: 0 });
  assert.equal(logCounts([]), null);
  assert.equal(logCounts(undefined), null);
  assert.deepEqual(logLines(`ok   x (1 ms)\n${a}\nother\n${b}\n`), [a, b]);
});

// ── classify and decide ──────────────────────────────────────────────────────

test('classify() gives each kind of a step', () => {
  const e = entry('orders.mjs', [
    { name: 'fix-1', finding: '1' },
    { name: 'fix-2', finding: '2' },
    { name: 'first-view' },
    { name: 'totals' },
    { name: 'export' },
    { name: 'missing' },
  ]);
  const steps = parseStepLines(
    [
      'ok   fix-1 (1 ms)',
      'FAIL fix-2 (1 ms) — check failed: still cut off',
      'ok   first-view (1 ms)',
      'FAIL totals (1 ms) — check failed: 3 rows, want 2',
      'FAIL export (1 ms) — Timeout 5000ms exceeded',
    ].join('\n'),
  );
  const rs = classify(e, steps, { exit: 1 });
  const kind = (step) => rs.find((r) => r.step === step);
  assert.equal(kind('fix-1').kind, 'step ok');
  assert.equal(kind('fix-1').finding, '1');
  assert.equal(kind('fix-2').kind, 'step check');
  assert.equal(kind('fix-2').detail, 'check failed: still cut off');
  assert.equal(kind('first-view').kind, 'pass');
  assert.equal(kind('totals').kind, 'new failure');
  assert.equal(kind('export').kind, 'broken');
  assert.equal(kind('export').detail, 'Timeout 5000ms exceeded');
  assert.equal(kind('missing').kind, 'broken');
  assert.equal(kind('missing').detail, 'step did not run (exit 1)');
  assert.equal(rs.filter((r) => r.step === null).length, 0, 'no script-level result when a step is missing');
});

test('classify() adds a script-level broken result and a log result', () => {
  const e = entry('orders.mjs', [{ name: 'first-view' }]);
  const ok = parseStepLines('ok   first-view (1 ms)');
  const scriptLevel = (rs) => rs.filter((r) => r.step === null);

  const exit1 = scriptLevel(classify(e, ok, { exit: 1 }));
  assert.deepEqual(exit1.map((r) => [r.kind, r.detail]), [['broken', 'exit 1']]);

  const withLog = { ...e, log: [LOG_CLEAN] };
  assert.deepEqual(scriptLevel(classify(withLog, ok, { exit: 0, logs: [] })).map((r) => r.detail), ['no log line']);
  const throttled = `${logLine({ httpErrors: [{ status: 429 }], throttled: [{}] })} (not saved)`;
  assert.deepEqual(
    scriptLevel(classify(e, ok, { exit: 0, logs: [throttled] })).map((r) => [r.kind, r.detail]),
    [['broken', 'auth 429: wait 60 s and run again']],
  );
  const more = scriptLevel(classify(withLog, ok, { exit: 0, logs: [LOG_ONE_ERROR] }));
  assert.deepEqual(more.map((r) => [r.kind, r.detail]), [['log', LOG_ONE_ERROR]]);
  assert.deepEqual(scriptLevel(classify(withLog, ok, { exit: 0, logs: [LOG_CLEAN] })), [], 'same counts: no log result');
  assert.deepEqual(scriptLevel(classify(e, ok, { exit: 0, logs: [LOG_ONE_ERROR] })), [], 'no stored log: no log result');
});

test('classify() marks a budget stop and a script that did not run', () => {
  const e = entry('orders.mjs', [{ name: 'a' }, { name: 'b', finding: '1' }]);
  const stopped = classify(e, parseStepLines('ok   a (1 ms)'), { exit: 'SIGKILL', timedOut: true });
  assert.deepEqual(stopped.map((r) => [r.step, r.kind, r.detail]), [
    ['a', 'pass', null],
    ['b', 'broken', 'stopped by the time budget'],
  ]);
  const notRun = classify(e, new Map(), { notRun: true });
  assert.deepEqual(notRun.map((r) => [r.kind, r.detail]), [
    ['broken', 'not run: time budget'],
    ['broken', 'not run: time budget'],
  ]);
});

test('decideFindings() decides a finding from all its steps', () => {
  const r = (kind, script, step, finding, detail = null) => ({ kind, script, step, finding, detail });
  const both = decideFindings([r('step ok', 'a.mjs', 's1', '1'), r('step ok', 'a.mjs', 's2', '1')]);
  assert.deepEqual(both, { 1: { decision: 'fixed', detail: null } });
  const oneCheck = decideFindings([r('step ok', 'a.mjs', 's1', '1'), r('step check', 'a.mjs', 's2', '1', 'check failed: x')]);
  assert.deepEqual(oneCheck['1'], { decision: 'still failing', detail: 'check failed: x' });
  const oneBroken = decideFindings([
    r('step ok', 'a.mjs', 's1', '1'),
    r('broken', 'a.mjs', 's2', '1', 'Timeout'),
    r('step check', 'a.mjs', 's3', '1', 'check failed: y'),
  ]);
  assert.equal(oneBroken['1'].decision, 'not decided');
  assert.match(oneBroken['1'].detail, /a\.mjs › s2: Timeout/);
  const scriptBroken = decideFindings([r('step ok', 'a.mjs', 's1', '1'), r('broken', 'a.mjs', null, null, 'exit 1'), r('step ok', 'b.mjs', 's1', '2')]);
  assert.equal(scriptBroken['1'].decision, 'not decided');
  assert.equal(scriptBroken['1'].detail, 'a.mjs: exit 1');
  // The finding step passed, then the script stopped before a later step (exit 1, or the budget).
  const e = entry('orders.mjs', [{ name: 'fix', finding: '1' }, { name: 'later' }]);
  for (const opts of [{ exit: 1 }, { exit: 'SIGKILL', timedOut: true }]) {
    const early = decideFindings(classify(e, parseStepLines('ok   fix (1 ms)'), opts));
    assert.equal(early['1'].decision, 'not decided', `a script that stopped early (${JSON.stringify(opts)}) decides nothing`);
    assert.match(early['1'].detail, /^orders\.mjs › later: /);
  }
  assert.equal(scriptBroken['2'].decision, 'fixed', 'the broken script of another finding does not count');
});

test('noReplay(), covered(), formatLine() and summaryLine()', () => {
  const list = {
    scripts: [
      entry('a.mjs', [{ name: 's', finding: '1' }]),
      entry('b.mjs', [{ name: 's' }], { width: 1280 }),
      entry('c.mjs', [{ name: 's' }]),
    ],
  };
  assert.deepEqual(noReplay(list, ['1', '2']), ['2']);
  assert.deepEqual(covered(list), [
    { route: '/orders', width: 390 },
    { route: '/orders', width: 1280 },
  ]);
  assert.equal(formatLine({ kind: 'fixed', finding: '1' }), 'fixed 1');
  assert.equal(formatLine({ kind: 'still failing', finding: '2', detail: 'check failed: x' }), 'still failing 2 (check failed: x)');
  assert.equal(formatLine({ kind: 'pass', script: 'a.mjs', step: 'first-view' }), 'pass a.mjs › first-view');
  assert.equal(formatLine({ kind: 'broken', script: 'a.mjs', step: null, detail: 'exit 1' }), 'broken a.mjs (exit 1)');
  const long = formatLine({ kind: 'broken', script: 'a.mjs', step: 's', detail: 'x'.repeat(500) });
  assert.ok(long.length < 240, long.length);
  const logFile = `/tmp/qa/${'x'.repeat(150)}/log-orders-1.json`;
  const logDetail = `${LOG_ONE_ERROR.replace(' (not saved)', '')} → ${logFile}`;
  assert.ok(logDetail.length > 200, 'the log detail is longer than the cut');
  assert.ok(formatLine({ kind: 'log', script: 'a.mjs', step: null, detail: logDetail }).includes(logFile), 'a log line keeps the log file path');
  assert.equal(
    summaryLine({ fixed: 1, broken: 2, pass: 3 }),
    'replay: 1 fixed, 0 still failing, 0 not decided, 0 new failure, 2 broken, 0 log, 3 pass, 0 no replay',
  );
});

// ── the list checks ──────────────────────────────────────────────────────────

test('validateList() and validateEntry() find each error', () => {
  const dir = newDir('v');
  const good = fakeScript(dir, 'good.mjs', ['ok   s (1 ms)'], { head: 'import { check } from "/abs/lib.mjs";' });
  const list = { version: 1, runSlug: 'add-order-export', scripts: [entry(good, [{ name: 's', finding: '1' }])] };
  assert.deepEqual(validateList(list), []);
  assert.deepEqual(validateEntry(list.scripts[0], { packed: false }), []);
  assert.deepEqual(validateEntry({ ...list.scripts[0], script: 'good.mjs' }, { packed: true }), []);

  assert.match(validateList({ ...list, version: 2 }).join('\n'), /version must be 1/);
  assert.match(validateList({ version: 1, scripts: list.scripts }).join('\n'), /runSlug/);
  assert.match(validateList({ ...list, runSlug: 'a/b' }).join('\n'), /runSlug/);
  assert.match(validateList({ ...list, scripts: [] }).join('\n'), /no scripts/);
  const other = path.join(newDir('v2'), 'good.mjs');
  assert.match(validateList({ ...list, scripts: [list.scripts[0], { ...list.scripts[0], script: other }] }).join('\n'), /two scripts named good\.mjs/);

  const bad = (patch, re, packed = false) =>
    assert.match(validateEntry({ ...list.scripts[0], ...patch }, { packed }).join('\n'), re, JSON.stringify(patch));
  bad({ steps: [{ name: 's', finding: 1 }] }, /finding must be a non-empty string/);
  bad({ steps: [{ name: 's' }, { name: 's' }] }, /two steps named s/);
  bad({ steps: [{}] }, /a step has no name/);
  bad({ steps: [] }, /no steps/);
  bad({ qaDir: path.join(os.homedir(), 'not-allowed-qa') }, /qaDir/);
  bad({ qaDir: 'relative/qa' }, /qaDir/);
  bad({ account: 3 }, /account/);
  bad({ args: [1] }, /args/);
  bad({ route: '' }, /no route/);
  bad({ width: 0 }, /width/);
  bad({ log: 'log: x' }, /log must be/);
  bad({ script: 'flows/good.mjs' }, /absolute \.mjs path/);
  bad({ script: 'flows/good.mjs' }, /no \//, true);
  bad({ script: path.join(dir, 'gone.mjs') }, /no such script/);
  for (const [name, head] of [
    ['rel1.mjs', 'import "./helpers.mjs";'],
    ['rel2.mjs', "import { x } from '../x.mjs';"],
    ['rel3.mjs', 'const m = await import("./x.mjs");'],
  ]) {
    bad({ script: fakeScript(dir, name, [], { head }) }, /relative import/);
  }
});

test('validateEntry() refuses a source script outside the allowed folders', (t) => {
  const outside = path.join(HERE, 'browser-usability-replay.test.mjs');
  const errors = validateEntry(entry(outside, [{ name: 's' }]), { packed: false });
  assert.match(errors.join('\n'), /must live in the scratchpad/);
  t.diagnostic(errors.join('; '));
});

test('allowedRoot() accepts a new folder below the temp folder and refuses one below the home folder', () => {
  assert.equal(allowedRoot(path.join(tmp, 'not', 'made', 'yet')), true);
  assert.equal(allowedRoot(path.join(os.homedir(), `replay-test-not-allowed-${process.pid}`, 'x')), false);
  assert.equal(allowedRoot('relative/path'), false);
});

// ── pack ─────────────────────────────────────────────────────────────────────

test('pack copies the scripts into a new folder and writes replay.json; a second pack from the folder works', () => {
  const src = newDir('src');
  const a = fakeScript(src, 'orders-filter.mjs', ['ok   first-view (1 ms)']);
  const b = fakeScript(src, 'orders-export.mjs', ['ok   export (1 ms)']);
  const to = path.join(newDir('qa'), 'replay', 'add-order-export');
  assert.equal(existsSync(to), false);
  const r = replay(['pack', writeList(src, [entry(a, [{ name: 'first-view', finding: '1' }]), entry(b, [{ name: 'export' }])]), '--to', to]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /replay: packed 2 scripts, 2 steps into /);
  const list = JSON.parse(readFileSync(path.join(to, 'replay.json'), 'utf8'));
  assert.equal(list.version, 1);
  assert.equal(list.runSlug, 'add-order-export');
  assert.deepEqual(list.scripts.map((e) => e.script), ['orders-filter.mjs', 'orders-export.mjs']);
  assert.equal(readFileSync(path.join(to, 'orders-filter.mjs'), 'utf8'), readFileSync(a, 'utf8'));

  // a repair round packs again from the replay folder itself
  const again = replay(['pack', writeList(newDir('src'), list.scripts.map((e) => ({ ...e, script: path.join(to, e.script) }))), '--to', to]);
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /packed 2 scripts/);
});

test('pack leaves out an entry with a relative import and packs the rest', () => {
  const src = newDir('src');
  const good = fakeScript(src, 'good.mjs', ['ok   s (1 ms)']);
  const rel = fakeScript(src, 'rel.mjs', [], { head: 'import "./helpers.mjs";' });
  const to = path.join(newDir('qa'), 'replay', 'add-order-export');
  const r = replay(['pack', writeList(src, [entry(good, [{ name: 's' }]), entry(rel, [{ name: 's' }])]), '--to', to]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /replay: left out .*rel\.mjs \(.*relative import/);
  assert.match(r.out, /packed 1 scripts/);
  assert.deepEqual(JSON.parse(readFileSync(path.join(to, 'replay.json'), 'utf8')).scripts.map((e) => e.script), ['good.mjs']);
});

test('pack refuses --to outside the allowed folders, a list-level error and two scripts with one file name', () => {
  const src = newDir('src');
  const good = fakeScript(src, 'good.mjs', ['ok   s (1 ms)']);
  const outside = path.join(os.homedir(), `replay-test-not-allowed-${process.pid}`);
  const r1 = replay(['pack', writeList(src, [entry(good, [{ name: 's' }])]), '--to', outside]);
  assert.equal(r1.status, 2, r1.out);
  assert.match(r1.out, /--to must be/);
  assert.equal(existsSync(outside), false);

  const listFile = path.join(src, 'v2.json');
  writeFileSync(listFile, JSON.stringify({ version: 2, runSlug: 'x', scripts: [entry(good, [{ name: 's' }])] }));
  const r2 = replay(['pack', listFile, '--to', path.join(newDir('qa'), 'replay', 'x')]);
  assert.equal(r2.status, 2, r2.out);
  assert.match(r2.out, /replay: version must be 1/);

  const twin = fakeScript(newDir('src'), 'good.mjs', ['ok   s (1 ms)']);
  const r3 = replay(['pack', writeList(src, [entry(good, [{ name: 's' }]), entry(twin, [{ name: 's' }])]), '--to', path.join(newDir('qa'), 'r')]);
  assert.equal(r3.status, 2, r3.out);
  assert.match(r3.out, /two scripts named good\.mjs/);

  const r4 = replay(['pack', writeList(src, [entry(good, [{ name: 's' }])])]);
  assert.equal(r4.status, 2);
  assert.match(r4.out, /usage:/);
});

test('two runs of one account keep their replay sets apart', () => {
  const qaDir = path.join(newDir('qa'), 'ana');
  const src = newDir('src');
  const a = fakeScript(src, 'a.mjs', ['ok   from-a (1 ms)']);
  const bDir = newDir('src');
  const b = fakeScript(bDir, 'b.mjs', ['ok   from-b (1 ms)']);
  const toA = path.join(qaDir, 'replay', 'run-a');
  const toB = path.join(qaDir, 'replay', 'run-b');
  assert.equal(replay(['pack', writeList(src, [entry(a, [{ name: 'from-a' }], { qaDir })], 'run-a'), '--to', toA]).status, 0);
  assert.equal(replay(['pack', writeList(bDir, [entry(b, [{ name: 'from-b' }], { qaDir })], 'run-b'), '--to', toB]).status, 0);
  const ra = replay(['run', path.join(toA, 'replay.json')], { QA_RUN_SLUG: 'run-a' });
  assert.equal(ra.status, 0, ra.out);
  assert.match(ra.out, /pass a\.mjs › from-a/);
  assert.doesNotMatch(ra.out, /b\.mjs/);
  const rb = replay(['run', path.join(toB, 'replay.json')]);
  assert.match(rb.out, /pass b\.mjs › from-b/);
  assert.doesNotMatch(rb.out, /a\.mjs/);
  const wrong = replay(['run', path.join(toA, 'replay.json')], { QA_RUN_SLUG: 'run-b' });
  assert.equal(wrong.status, 2, wrong.out);
  assert.match(wrong.out, /replay: error: list of run run-a/);
});

// ── run ──────────────────────────────────────────────────────────────────────

test('run prints the finding and step lines and the summary, writes result.json and exits 1', () => {
  const src = newDir('src');
  const one = fakeScript(src, 'orders-filter.mjs', ['ok   fix-1 (3 ms)', 'ok   first-view (2 ms)', LOG_CLEAN]);
  const two = fakeScript(src, 'orders-totals.mjs', [
    'FAIL totals (4 ms) — check failed: 3 rows, want 2',
    'FAIL export (5 ms) — Timeout 5000ms exceeded',
    LOG_CLEAN,
  ]);
  const list = packed([
    entry(one, [{ name: 'fix-1', finding: '1' }, { name: 'first-view' }], { log: [LOG_CLEAN] }),
    entry(two, [{ name: 'totals' }, { name: 'export' }], { log: [LOG_CLEAN], width: 1280 }),
  ]);
  const r = replay(['run', list]);
  assert.equal(r.status, 1, r.out);
  const lines = r.out.trim().split('\n');
  assert.deepEqual(lines, [
    'fixed 1',
    'pass orders-filter.mjs › first-view',
    'new failure orders-totals.mjs › totals (check failed: 3 rows, want 2)',
    'broken orders-totals.mjs › export (Timeout 5000ms exceeded)',
    'replay: 1 fixed, 0 still failing, 0 not decided, 1 new failure, 1 broken, 0 log, 1 pass, 0 no replay',
  ]);
  const result = JSON.parse(readFileSync(path.join(path.dirname(list), 'result.json'), 'utf8'));
  assert.deepEqual(result.covered, [
    { route: '/orders', width: 390 },
    { route: '/orders', width: 1280 },
  ]);
  assert.equal(result.findings['1'].decision, 'fixed');

  const clean = packed([entry(one, [{ name: 'fix-1', finding: '1' }, { name: 'first-view' }], { log: [LOG_CLEAN] })]);
  const ok = replay(['run', clean]);
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.out, /replay: 1 fixed, 0 still failing, 0 not decided, 0 new failure, 0 broken, 0 log, 1 pass, 0 no replay/);
});

test('run reports a script that exits 1 and a new console error', () => {
  const src = newDir('src');
  const exits = fakeScript(src, 'exits.mjs', ['ok   a (1 ms)'], { tail: 'process.exitCode = 1;' });
  const noisy = fakeScript(src, 'noisy.mjs', ['ok   b (1 ms)', LOG_ONE_ERROR]);
  const r = replay(['run', packed([entry(exits, [{ name: 'a' }]), entry(noisy, [{ name: 'b' }], { log: [LOG_CLEAN] })])]);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /^broken exits\.mjs \(exit 1\)$/m);
  assert.match(r.out, /^log noisy\.mjs \(log: 1 console error/m);
  assert.match(r.out, /1 broken, 1 log, 2 pass/);
});

test('run gives each script only its own account and QA_DIR, and no QA_EMAIL', () => {
  const src = newDir('src');
  const body = [
    "const e = process.env;",
    "for (const s of ['acct=' + (e.QA_ACCOUNT ?? 'none'), 'dir=' + e.QA_DIR, 'email=' + (e.QA_EMAIL ?? 'none'), 'pw=' + (e.QA_PASSWORD ?? 'none'), 'tfa=' + (e.QA_2FA ?? 'none'), 'phase=' + e.QA_PHASE, 'version=' + e.QA_VERSION])",
    "  console.error('ok   ' + s + ' (1 ms)');",
  ].join('\n');
  const steps = (acct, dir) =>
    [`acct=${acct}`, `dir=${dir}`, 'email=none', 'pw=none', 'tfa=none', 'phase=after', 'version=new'].map((name) => ({ name }));
  const anaDir = path.join(newDir('qa'), 'ana');
  const benDir = path.join(newDir('qa'), 'ben');
  const nobodyDir = path.join(newDir('qa'), 'none');
  const a = fakeScript(src, 'as-ana.mjs', [], { head: body });
  const b = fakeScript(src, 'as-ben.mjs', [], { head: body });
  const c = fakeScript(src, 'no-login.mjs', [], { head: body });
  const list = packed([
    entry(a, steps('ana', anaDir), { account: 'ana', qaDir: anaDir }),
    entry(b, steps('ben', benDir), { account: 'ben', qaDir: benDir }),
    entry(c, steps('none', nobodyDir), { account: null, qaDir: nobodyDir }),
  ]);
  const r = replay(['run', list], {
    QA_ACCOUNT: 'zed',
    QA_EMAIL: 'zed@example.test',
    QA_PASSWORD: 'sk-test-0000000000000000',
    QA_2FA: '123456',
    QA_PHASE: 'before',
  });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /pass as-ana\.mjs › acct=ana/);
  assert.match(r.out, /pass as-ben\.mjs › acct=ben/);
  assert.match(r.out, /pass no-login\.mjs › acct=none/);
  assert.match(r.out, /0 broken, 0 log, 21 pass/);
});

test('run stops at the time budget: SIGTERM, then SIGKILL of the process group', () => {
  const src = newDir('src');
  const pidFile = path.join(src, 'grandchild.pid');
  const stubborn = fakeScript(src, 'stubborn.mjs', ['ok   started (1 ms)'], {
    head: [
      "import { spawn } from 'node:child_process';",
      "import { writeFileSync } from 'node:fs';",
      "process.on('SIGTERM', () => {});",
      "const g = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)\"], { stdio: 'ignore' });",
      `writeFileSync(${JSON.stringify(pidFile)}, String(g.pid));`,
    ].join('\n'),
    tail: 'setInterval(() => {}, 1000);',
  });
  const forever = fakeScript(src, 'forever.mjs', [], { tail: 'setInterval(() => {}, 1000);' });
  const list = packed([entry(stubborn, [{ name: 'started' }, { name: 'never' }]), entry(forever, [{ name: 'later' }])]);
  const t0 = Date.now();
  const r = replay(['run', list, '--budget-s', '2']);
  const took = Date.now() - t0;
  assert.equal(r.status, 1, r.out);
  assert.ok(took < 20000, `took ${took} ms`);
  assert.match(r.out, /^broken stubborn\.mjs › never \(stopped by the time budget\)$/m);
  assert.match(r.out, /^broken forever\.mjs › later \(not run: time budget\)$/m);
  assert.match(r.out, /^replay: 0 fixed, 0 still failing, 0 not decided, 0 new failure, 2 broken, 0 log, 1 pass, 0 no replay$/m);
  assert.ok(existsSync(path.join(path.dirname(list), 'result.json')));
  const pid = Number(readFileSync(pidFile, 'utf8'));
  assert.ok(pid > 0);
  let alive = true;
  for (let i = 0; i < 20 && alive; i++) {
    try {
      process.kill(pid, 0);
      spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 100)']);
    } catch {
      alive = false;
    }
  }
  assert.equal(alive, false, `grandchild ${pid} still runs`);
});

/** True when the process `pid` still runs after about 2 s of tries. */
const stillRuns = (pid) => {
  for (let i = 0; i < 20; i++) {
    try {
      process.kill(pid, 0);
      spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 100)']);
    } catch {
      return false;
    }
  }
  return true;
};

test('descendants() gives the children and grandchildren of a process, not the others', () => {
  const table = [
    { pid: 10, ppid: 1, pgid: 10 },
    { pid: 11, ppid: 10, pgid: 10 },
    { pid: 12, ppid: 11, pgid: 12 },
    { pid: 13, ppid: 12, pgid: 12 },
    { pid: 20, ppid: 1, pgid: 20 },
  ];
  assert.deepEqual(descendants(table, 10).map((p) => p.pid), [11, 12, 13]);
  assert.deepEqual(descendants(table, 12).map((p) => p.pid), [13]);
  assert.deepEqual(descendants(table, 20), []);
});

test('run stops at the time budget also a process in a process group of its own and its group (F12)', (t) => {
  const src = newDir('src');
  const pidFile = path.join(src, 'own-group.pid');
  const innerFile = path.join(src, 'inner.pid');
  const termFile = path.join(src, 'term');
  // Like Playwright: the script ends on SIGTERM, and its Chromium runs in a process group of its own
  // and ignores SIGTERM. When the script ended, the leader of that group has no parent that leads to
  // replay, so only the list taken before the SIGTERM finds it. A second process of that group, whose
  // own parent ended at once, is found by no parent: only the SIGKILL of the group stops it.
  const inner = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)";
  const mid = [
    "const { spawn } = require('node:child_process');",
    "const { writeFileSync } = require('node:fs');",
    `const c = spawn(process.execPath, ['-e', ${JSON.stringify(inner)}], { stdio: 'ignore' });`,
    `writeFileSync(${JSON.stringify(innerFile)}, String(c.pid));`,
    'process.exit(0);',
  ].join('\n');
  const outer = [
    "const { spawn } = require('node:child_process');",
    "const { existsSync, readFileSync, writeFileSync } = require('node:fs');",
    "process.on('SIGTERM', () => {});",
    `spawn(process.execPath, ['-e', ${JSON.stringify(mid)}], { stdio: 'ignore' });`,
    `const wait = setInterval(() => { if (!existsSync(${JSON.stringify(innerFile)})) return; clearInterval(wait);`,
    `  writeFileSync(${JSON.stringify(pidFile)}, process.pid + ' ' + readFileSync(${JSON.stringify(innerFile)}, 'utf8')); }, 50);`,
    'setInterval(() => {}, 1000);',
  ].join('\n');
  const script = fakeScript(src, 'own-group.mjs', ['ok   started (1 ms)'], {
    head: [
      "import { spawn } from 'node:child_process';",
      "import { existsSync, writeFileSync } from 'node:fs';",
      `process.on('SIGTERM', () => { writeFileSync(${JSON.stringify(termFile)}, 'term'); process.exit(0); });`,
      `spawn(process.execPath, ['-e', ${JSON.stringify(outer)}], { detached: true, stdio: 'ignore' }).unref();`,
      `while (!existsSync(${JSON.stringify(pidFile)})) await new Promise((r) => setTimeout(r, 50));`,
    ].join('\n'),
    tail: 'setInterval(() => {}, 1000);',
  });
  const list = packed([entry(script, [{ name: 'started' }, { name: 'never' }])]);
  t.after(() => {
    if (!existsSync(pidFile)) return;
    for (const pid of readFileSync(pidFile, 'utf8').split(' ').map(Number)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* gone */
      }
    }
  });
  const r = replay(['run', list, '--budget-s', '2']);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /^broken own-group\.mjs › never \(stopped by the time budget\)$/m);
  assert.ok(existsSync(termFile), 'the script got no SIGTERM');
  const [leader, other] = readFileSync(pidFile, 'utf8').split(' ').map(Number);
  assert.ok(leader > 0 && other > 0);
  assert.equal(stillRuns(leader), false, `own-group leader ${leader} still runs`);
  assert.equal(stillRuns(other), false, `own-group process ${other} still runs`);
});

test('run --items --retest decides the non-visual findings and leaves the visual ones to the caller', () => {
  const src = newDir('src');
  const s = fakeScript(src, 'orders.mjs', [
    'ok   s1 (1 ms)',
    'FAIL s2 (1 ms) — check failed: total 12, want 3',
    'ok   s3 (1 ms)',
    'FAIL s4 (1 ms) — Timeout 5000ms exceeded',
    'ok   s5 (1 ms)',
  ]);
  const list = packed([
    entry(s, [
      { name: 's1', finding: '1' },
      { name: 's2', finding: '2' },
      { name: 's3', finding: '3' },
      { name: 's4', finding: '4' },
      { name: 's5', finding: '5' },
    ]),
  ]);
  const itemsFile = path.join(src, 'items.json');
  const spec = {
    route: '/orders',
    items: [
      { id: '1', problem: 'Total is wrong', severity: 'High' },
      { id: '2', problem: 'Count is wrong', severity: 'Medium' },
      { id: '3', problem: 'Filter bar cut off', severity: 'Low', shots: ['filterbar-390', { name: 'filterbar-dark' }] },
      { id: '4', problem: 'Export fails', severity: 'High', result: 'fixed', afterText: 'old' },
      { id: '5', problem: 'Not retested', severity: 'Low' },
      { id: '6', problem: 'No step', severity: 'Low', result: 'fixed' },
    ],
  };
  writeFileSync(itemsFile, JSON.stringify(spec));
  const r = replay(['run', list, '--items', itemsFile, '--retest', '1,2,3,4,6']);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /^fixed 1$/m);
  assert.match(r.out, /^still failing 2 \(check failed: total 12, want 3\)$/m);
  assert.match(r.out, /^fixed 3$/m);
  assert.match(r.out, /^not decided 4 \(orders\.mjs › s4: Timeout 5000ms exceeded\)$/m);
  assert.match(r.out, /^no replay 6$/m);
  assert.match(r.out, /^look: 3 — open the after shots filterbar-390, filterbar-dark$/m);
  assert.doesNotMatch(r.out, /^fixed 5$/m);
  assert.match(r.out, /replay: 2 fixed, 1 still failing, 1 not decided, 0 new failure, 1 broken, 0 log, 0 pass, 1 no replay/);
  const after = JSON.parse(readFileSync(itemsFile, 'utf8'));
  const item = (id) => after.items.find((i) => i.id === id);
  assert.equal(item('1').result, 'fixed');
  assert.equal(item('1').afterText, 'Replay: the check passed');
  assert.equal(item('2').result, 'not-fixed');
  assert.match(item('2').afterText, /check failed: total 12, want 3/);
  assert.equal(item('3').result, undefined, 'a finding with shots is set by the caller');
  assert.equal(item('4').result, undefined, 'a not-decided finding loses its old result');
  assert.match(item('4').afterText, /^Replay: not decided \(/);
  assert.equal(item('6').result, undefined);
  assert.equal(item('5').result, undefined);
  assert.equal(item('1').problem, 'Total is wrong');
  assert.equal(item('3').severity, 'Low');
  assert.equal(after.route, '/orders');
});

test('run --items --retest also prints a fixed finding outside --retest that fails again, and no open one', () => {
  const src = newDir('src');
  const s = fakeScript(src, 'orders.mjs', [
    'ok   s1 (1 ms)',
    'FAIL s2 (1 ms) — check failed: total 12, want 3',
    'FAIL s3 (1 ms) — check failed: 0 rows, want 1',
  ]);
  const list = packed([
    entry(s, [
      { name: 's1', finding: '1' },
      { name: 's2', finding: '2' },
      { name: 's3', finding: '3' },
    ]),
  ]);
  const itemsFile = path.join(src, 'items.json');
  writeFileSync(itemsFile, JSON.stringify({
    route: '/orders',
    items: [
      { id: '1', problem: 'Total is wrong', severity: 'High' },
      { id: '2', problem: 'Count is wrong', severity: 'Medium', result: 'fixed' },
      { id: '3', problem: 'Still open', severity: 'Low' },
    ],
  }));
  const r = replay(['run', list, '--items', itemsFile, '--retest', '1']);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /^fixed 1$/m);
  assert.match(r.out, /^still failing 2 \(check failed: total 12, want 3\)$/m);
  assert.doesNotMatch(r.out, /still failing 3/);
  assert.match(r.out, /replay: 1 fixed, 1 still failing, 0 not decided/);
  const after = JSON.parse(readFileSync(itemsFile, 'utf8'));
  assert.equal(after.items.find((i) => i.id === '2').result, 'not-fixed');
  assert.equal(after.items.find((i) => i.id === '3').result, undefined);
});

test('run redacts secrets in the output, in result.json and in afterText', () => {
  const src = newDir('src');
  const secret = 'check failed: header Bearer abc.def.ghi key sk-test-0000000000000000 url /orders?token=x1';
  const s = fakeScript(src, 'leak.mjs', [`FAIL s1 (1 ms) — ${secret}`]);
  const list = packed([entry(s, [{ name: 's1', finding: '1' }])]);
  const itemsFile = path.join(src, 'items.json');
  writeFileSync(itemsFile, JSON.stringify({ items: [{ id: '1', problem: 'p', severity: 'Low' }] }));
  const r = replay(['run', list, '--items', itemsFile, '--retest', '1']);
  const files = [r.out, readFileSync(path.join(path.dirname(list), 'result.json'), 'utf8'), readFileSync(itemsFile, 'utf8')];
  for (const text of files) {
    assert.match(text, /<redacted>/);
    for (const leak of ['abc.def.ghi', 'sk-test-0000000000000000', 'token=x1']) assert.ok(!text.includes(leak), `${leak} in ${text}`);
  }
});

test('validation errors redact secrets in caller-provided paths', () => {
  const src = newDir('src');
  const secret = 'sk-test-0000000000000000';
  const good = fakeScript(src, 'good.mjs', ['ok   s (1 ms)']);
  const bad = fakeScript(src, `${secret}.mjs`, [], { head: 'import "./helper.mjs";' });
  const list = writeList(src, [entry(good, [{ name: 's' }]), entry(bad, [{ name: 's' }])]);
  const errors = [
    replay(['pack', list, '--to', path.join(os.homedir(), secret)]),
    replay(['pack', list, '--to', path.join(newDir('qa'), 'replay')]),
    replay(['run', path.join(src, secret, 'replay.json')]),
  ];
  assert.deepEqual(errors.map((r) => r.status), [2, 0, 2]);
  assert.deepEqual(errors.map((r) => r.out.includes(secret)), [false, false, false]);
  assert.ok(errors.every((r) => r.out.includes('<redacted>')));
});

test('run with no list or a broken items.json exits 2 and runs no script', () => {
  const missing = replay(['run', path.join(tmp, 'nothing', 'replay.json')]);
  assert.equal(missing.status, 2);
  assert.match(missing.out, /replay: no list at /);

  const src = newDir('src');
  const marker = path.join(src, 'ran.txt');
  const s = fakeScript(src, 'marker.mjs', ['ok   s (1 ms)'], { head: `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'ran');` });
  const list = packed([entry(s, [{ name: 's' }])]);
  const itemsFile = path.join(src, 'items.json');
  writeFileSync(itemsFile, '{ not json');
  const r = replay(['run', list, '--items', itemsFile, '--retest', '1']);
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /replay: error: /);
  assert.equal(existsSync(marker), false);
});
