import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkSummary, checkText, checksLine, failedCheckLines, runChecks } from '../checks.mjs';
import { folder } from './ab-helpers.mjs';

/** A check that runs `node -e <code>`. */
const nodeCheck = (label, code, extra = {}) => ({ label, command: [process.execPath, '-e', code], paths: [], needs: null, ...extra });

test('checkSummary takes the count of a known summary line, else counts the error lines of a failed run', () => {
  assert.deepEqual(checkSummary('src/a.ts(3,1): error TS2304: Cannot find name x.\nFound 1 error.', 2), { errors: 1, firstLine: 'src/a.ts(3,1): error TS2304: Cannot find name x.' });
  assert.deepEqual(checkSummary('/src/a.ts\n  3:1  error  no-unused-vars\n\n✖ 12 problems (10 errors, 2 warnings)', 1), { errors: 10, firstLine: '3:1  error  no-unused-vars' });
  assert.equal(checkSummary('Found 2 warnings and 3 errors.\nFinished in 5ms', 1).errors, 3);
  assert.deepEqual(checkSummary('\u001b[31mError: Ana broke it\u001b[0m\nerror again', 1), { errors: 2, firstLine: 'Error: Ana broke it' });
  // a passed run with no summary has 0 errors, and its first line is the first non-empty line
  assert.deepEqual(checkSummary('\nbuild ok\n', 0), { errors: 0, firstLine: 'build ok' });
  assert.equal(checkSummary(`error ${'x'.repeat(400)}`, 1).firstLine.length, 300);
});

test('runChecks runs each check in the copy, keeps exit, errors and first line, and removes the copy path from the line', (t) => {
  const copy = folder(t, 'ab-copy-');
  const outDir = path.join(folder(t, 'ab-out-'), 'checks');
  writeFileSync(path.join(copy, 'marker.txt'), 'x');
  const checks = [
    nodeCheck('lint', "console.log(require('fs').existsSync('marker.txt') ? 'clean' : 'no marker')"),
    nodeCheck('types', "console.error(process.cwd() + '/src/a.ts(1,1): error TS1: Ana'); console.error('Found 1 error.'); process.exit(2)"),
    nodeCheck('env', "process.exit(process.env.HOME === '/tmp/ana-home' ? 0 : 1)"),
  ];
  const res = runChecks({ copy, checks, env: { ...process.env, HOME: '/tmp/ana-home' }, outDir });
  assert.deepEqual(res, [
    { label: 'lint', exit: 0, errors: 0, firstLine: 'clean' },
    { label: 'types', exit: 2, errors: 1, firstLine: 'src/a.ts(1,1): error TS1: Ana' },
    { label: 'env', exit: 0, errors: 0, firstLine: '' },
  ]);
  assert.deepEqual(readdirSync(outDir).sort(), ['0-lint.log', '1-types.log', '2-env.log']);
  // the log keeps the full output, with the command first
  assert.match(readFileSync(path.join(outDir, '1-types.log'), 'utf8'), /^\$ .* -e .*\n[\s\S]*Found 1 error\./);
});

test('runChecks: a check that cannot start or whose needs fail is not run, and a paths check with no matching change is skipped', (t) => {
  const copy = folder(t, 'ab-copy-');
  const outDir = path.join(copy, '..', `${path.basename(copy)}-out`);
  const checks = [
    { label: 'missing', command: ['ab-no-such-command-9001'], paths: [], needs: null },
    nodeCheck('db', 'process.exit(0)', { needs: [process.execPath, '-e', 'process.exit(3)'] }),
    nodeCheck('migrations', 'process.exit(1)', { paths: ['\\.entity\\.ts$', '^src/migrations/'] }),
    nodeCheck('entities', 'process.exit(1)', { paths: ['\\.entity\\.ts$'] }),
  ];
  const res = runChecks({ copy, checks, changed: ['src/a.ts', 'src/migrations/1-add.ts'], env: process.env, outDir });
  const none = { exit: null, errors: null, firstLine: null };
  assert.deepEqual(res, [
    { label: 'missing', ...none, notRun: 'cannot start: ENOENT' },
    { label: 'db', ...none, notRun: `needs ${process.execPath} -e process.exit(3): exit 3` },
    { label: 'migrations', exit: 1, errors: 0, firstLine: '' },
    { label: 'entities', ...none, skipped: 'no changed file matches' },
  ]);
});

// alone: the short limit holds for each check of a call, and a check that must end by itself can need longer on a busy computer
test('runChecks: a check that runs longer than the limit is stopped and is not run', (t) => {
  const copy = folder(t, 'ab-copy-');
  const outDir = path.join(copy, '..', `${path.basename(copy)}-out`);
  const res = runChecks({ copy, checks: [nodeCheck('slow', 'setTimeout(() => {}, 5000)')], env: process.env, outDir, minutes: 0.005 });
  assert.deepEqual(res, [{ label: 'slow', exit: null, errors: null, firstLine: null, notRun: 'stopped after 0.005 min' }]);
});

test('failedCheckLines lists only the failed checks with their command, and checksLine and checkText name each state', () => {
  const checks = [
    { label: 'lint', exit: 1, errors: 3, firstLine: 'src/a.ts:3:1 error no-x' },
    { label: 'build', exit: 0, errors: 0, firstLine: 'ok' },
    { label: 'db', exit: null, errors: null, firstLine: null, notRun: 'needs node db-up.mjs: exit 1' },
    { label: 'migrations', exit: null, errors: null, firstLine: null, skipped: 'no changed file matches' },
  ];
  assert.deepEqual(failedCheckLines(checks, [{ label: 'lint', command: ['pnpm', 'lint:check'] }]), ['- failed: lint (pnpm lint:check), exit 1, 3 errors: src/a.ts:3:1 error no-x']);
  assert.deepEqual(failedCheckLines(checks.slice(1)), []);
  assert.equal(checksLine(checks), 'checks 1 passed, 1 failed, 1 not run, 1 skipped');
  assert.equal(checksLine([checks[1]]), 'checks 1 passed, 0 failed');
  assert.deepEqual(checks.map(checkText), ['lint fail (exit 1, 3 errors)', 'build pass', 'db not run (needs node db-up.mjs: exit 1)', 'migrations skipped (no changed file matches)']);
});
