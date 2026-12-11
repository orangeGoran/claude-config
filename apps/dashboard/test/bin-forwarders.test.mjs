import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isMain } from '../bin/restart.mjs';

for (const name of ['dash', 'state-load']) {
  test(`${name} forwarder runs the same command`, () => {
    const run = (file) => spawnSync(process.execPath, [fileURLToPath(new URL(file, import.meta.url))], { encoding: 'utf8' });
    const old = run(`../${name}.mjs`);
    const moved = run(`../bin/${name}.mjs`);
    assert.equal(old.status, moved.status);
    assert.equal(old.stdout, moved.stdout);
    assert.equal(old.stderr, moved.stderr);
  });
}

test('restart main guard accepts the command and forwarder', () => {
  for (const file of ['../restart.mjs', '../bin/restart.mjs']) assert.equal(isMain(fileURLToPath(new URL(file, import.meta.url))), true);
  assert.equal(isMain(fileURLToPath(import.meta.url)), false);
});
