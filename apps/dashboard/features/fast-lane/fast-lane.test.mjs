// Unit tests of apps/dashboard/features/fast-lane/fast-lane.mjs: the lane line readers, the launcher test and the --fast rule.
//
//   node --test apps/dashboard/features/fast-lane/fast-lane.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fastLaneValue, planLane, reportLane, launcherFast, fastLaunchOf, fastLaunchArg } from './fast-lane.mjs';

const plan = (...head) => ['# Plan: demo', '', ...head, '', '## Goal', '', 'Text.'].join('\n');

test('planLane: fast, full with a reason, a nested reason, a trailing CR and an unknown value', () => {
  assert.deepEqual(planLane(plan('- **Lane**: fast')), { value: 'fast', why: null, text: 'fast' });
  assert.deepEqual(planLane(plan('- **Lane**: full (R6 risky path: src/auth/jwt.ts)')),
    { value: 'full', why: 'R6 risky path: src/auth/jwt.ts', text: 'full (R6 risky path: src/auth/jwt.ts)' });
  assert.equal(planLane(plan('- **Lane**: full (off: pipeline.fastLane is not set)')).why, 'off: pipeline.fastLane is not set');
  assert.deepEqual(planLane(plan('- **Lane**: fast  \r')), { value: 'fast', why: null, text: 'fast' });
  assert.deepEqual(planLane(plan('- **Lane**: fast (x)')), { value: 'full', why: 'lane line: fast (x)', text: 'fast (x)' });
  assert.equal(planLane(plan('- **Lane**: full (plan lane: full (R6 risky path: src/auth/token.ts))')).why,
    'plan lane: full (R6 risky path: src/auth/token.ts)');
  assert.deepEqual(planLane(plan('- **Lane**: full')), { value: 'full', why: null, text: 'full' });
});

test('planLane: no line, a line after the first ## line, a * bullet and an indented line give null; two lines give the first', () => {
  assert.equal(planLane(plan('- **Base**: main')), null);
  assert.equal(planLane('# Plan: demo\n\n## Goal\n\n- **Lane**: fast\n'), null);
  assert.equal(planLane(plan('* **Lane**: fast')), null);
  assert.equal(planLane(plan('  - **Lane**: fast')), null);
  assert.equal(planLane(plan('- **Lane**: full (R1)', '- **Lane**: fast')).value, 'full');
  assert.equal(planLane(plan('- **Lane**: fast', '- **Lane**: full (R1)')).value, 'fast');
  assert.equal(planLane(plan('- **Lane**:')), null);
  assert.equal(planLane(''), null);
});

test('fastLaneValue: a long unknown value is cut to 120 characters in why', () => {
  const v = fastLaneValue('x'.repeat(200));
  assert.equal(v.value, 'full');
  assert.equal(v.why, 'lane line: ' + 'x'.repeat(120));
  assert.equal(fastLaneValue('   '), null);
});

test('reportLane: a guard reason, the plan lane none, and no line', () => {
  const r = '# Auto-pipeline run: demo\n\n- **Mode**: pr\n- **Lane**: full (guard: R6 risky path: src/auth/token.ts)\n\n## Status: RUNNING\n';
  assert.deepEqual(reportLane(r),
    { value: 'full', why: 'guard: R6 risky path: src/auth/token.ts', text: 'full (guard: R6 risky path: src/auth/token.ts)' });
  assert.equal(reportLane('- **Lane**: full (plan lane: none)\n').why, 'plan lane: none');
  assert.deepEqual(reportLane('- **Lane**: fast\r\n'), { value: 'fast', why: null, text: 'fast' });
  assert.equal(reportLane('# Auto-pipeline run: demo\n\n- **Mode**: pr\n'), null);
});

test('launcherFast: only a --fast) case line counts', () => {
  assert.equal(launcherFast('for arg in "$@"; do\n  case "$arg" in\n    --fast) FAST="yes" ;;\n  esac\ndone\n'), true);
  assert.equal(launcherFast('# pass --fast for a fast plan\necho "--fast"\n'), false);
  assert.equal(launcherFast('  --describe) describe ;;\n'), false);
});

test('fastLaunchOf: reads the launcher, follows a changed file, and gives false for a missing file', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fast-lane-'));
  try {
    const f = path.join(dir, 'auto-pipeline.sh');
    writeFileSync(f, 'case "$arg" in\n  --fast) FAST="yes" ;;\nesac\n');
    assert.equal(fastLaunchOf(f), true);
    writeFileSync(f, 'case "$arg" in\n  --describe) ;;\nesac\n');
    const later = new Date(Date.now() + 60000);
    utimesSync(f, later, later);
    assert.equal(fastLaunchOf(f), false);
    assert.equal(fastLaunchOf(path.join(dir, 'missing.sh')), false);
    assert.equal(fastLaunchOf(undefined), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fastLaunchArg: --fast only for a launcher with --fast, a fast plan and no full pick', () => {
  const fast = plan('- **Lane**: fast');
  assert.equal(fastLaunchArg({ supports: true, planText: fast }), '--fast');
  assert.equal(fastLaunchArg({ supports: true, planText: fast, pick: 'full' }), null);
  assert.equal(fastLaunchArg({ supports: true, planText: plan('- **Lane**: full (R6 risky path: src/auth/jwt.ts)') }), null);
  assert.equal(fastLaunchArg({ supports: true, planText: plan() }), null);
  assert.equal(fastLaunchArg({ supports: false, planText: fast }), null);
});
