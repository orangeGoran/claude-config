// Unit tests of apps/dashboard/core/env.mjs (envMs: an env value as a number of ms, with a default; claudeDir: the dashboard's own folder).
//
//   node --test apps/dashboard/test/env.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { envMs, claudeDir } from '../core/env.mjs';

const NAME = 'DASH_TEST_ENV_MS';

/** Runs `fn` with process.env[NAME] set to `value` (undefined: not set), then puts the old value back. */
function withEnv(value, fn) {
  const old = process.env[NAME];
  if (value === undefined) delete process.env[NAME]; else process.env[NAME] = value;
  try { return fn(); } finally {
    if (old === undefined) delete process.env[NAME]; else process.env[NAME] = old;
  }
}

test('envMs: "0" stays 0, a number with spaces is read, a valid value at the limit is kept', () => {
  assert.equal(withEnv('0', () => envMs(NAME, 3000)), 0);
  assert.equal(withEnv(' 250 ', () => envMs(NAME, 3000)), 250);
  assert.equal(withEnv('600000', () => envMs(NAME, 3000, 600000)), 600000);
});

test('envMs: unset, empty, not a number or below 0 gives the default', () => {
  assert.equal(withEnv(undefined, () => envMs(NAME, 3000)), 3000);
  assert.equal(withEnv('', () => envMs(NAME, 3000)), 3000);
  assert.equal(withEnv('   ', () => envMs(NAME, 3000)), 3000);
  assert.equal(withEnv('abc', () => envMs(NAME, 3000)), 3000);
  assert.equal(withEnv('-1', () => envMs(NAME, 3000)), 3000);
  assert.equal(withEnv('Infinity', () => envMs(NAME, 3000)), 3000);
});

test('envMs: a value over the limit gives the default; with no limit a big value is kept', () => {
  assert.equal(withEnv('600001', () => envMs(NAME, 3000, 600000)), 3000);
  assert.equal(withEnv('9999999999', () => envMs(NAME, 3000, 600000)), 3000);
  assert.equal(withEnv('9999999999', () => envMs(NAME, 3000)), 9999999999);
});

test('claudeDir: DASH_CLAUDE_DIR sets the folder; unset or empty gives ~/.claude', () => {
  const old = process.env.DASH_CLAUDE_DIR;
  try {
    process.env.DASH_CLAUDE_DIR = ' /tmp/run/browser-home/claude ';
    assert.equal(claudeDir(), '/tmp/run/browser-home/claude');
    process.env.DASH_CLAUDE_DIR = 'rel/claude';
    assert.equal(claudeDir(), path.resolve('rel/claude'));
    process.env.DASH_CLAUDE_DIR = '  ';
    assert.equal(claudeDir(), path.join(os.homedir(), '.claude'));
    delete process.env.DASH_CLAUDE_DIR;
    assert.equal(claudeDir(), path.join(os.homedir(), '.claude'));
  } finally {
    if (old === undefined) delete process.env.DASH_CLAUDE_DIR; else process.env.DASH_CLAUDE_DIR = old;
  }
});
