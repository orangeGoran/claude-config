// The id file of a worker home (worker-id.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { workerId } from '../worker-id.mjs';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'worker-id-'));
const newHome = () => mkdtempSync(path.join(tmp, 'home-'));

after(() => rmSync(tmp, { recursive: true, force: true }));

test('a new home: the id is a lower-case UUID, the file holds it, and a second call gives the same id', () => {
  const home = newHome();
  const id = workerId(home);
  assert.match(id, UUID);
  assert.equal(readFileSync(path.join(home, 'worker-id'), 'utf8'), id + '\n');
  assert.equal(workerId(home), id);
  assert.notEqual(workerId(newHome()), id, 'another home has another id');
});

test('a file with bad text: a new id, and the file is replaced', () => {
  for (const bad of ['', 'mini\n', '3F0C1A2B-0000-4000-8000-00000000000A\n']) {
    const home = newHome();
    const file = path.join(home, 'worker-id');
    writeFileSync(file, bad);
    const id = workerId(home);
    assert.match(id, UUID);
    assert.equal(readFileSync(file, 'utf8'), id + '\n');
  }
});

test('a file that cannot be written: the call gives a UUID and does not throw', () => {
  const home = newHome();
  mkdirSync(path.join(home, 'worker-id'));
  assert.match(workerId(home), UUID);
  assert.ok(statSync(path.join(home, 'worker-id')).isDirectory());
});
