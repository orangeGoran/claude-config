// Tests of session.mjs: runSession() with small sh scripts in temp folders: the time cap, the quota stops, the exit code
// text, the stdout file, the missing-reading note and the stop of a process that the session leaves in its group.
// Made-up data only ("Ana Example"); they never start the real claude or codex.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { runSession } from '../session.mjs';
import { folder } from './ab-helpers.mjs';

const go = async () => ({ go: true });
/** A quota answer that says go on the first call and then `later` on every call; counts the calls. */
const quotaThen = (later) => {
  let n = 0;
  const q = async () => (++n === 1 ? { go: true } : later);
  q.calls = () => n;
  return q;
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sh = (script) => ({ cmd: 'sh', args: ['-c', script] });

test('runSession stops the group at the time cap: stopped: time', async (t) => {
  const dir = folder(t);
  const started = Date.now();
  const r = await runSession({ ...sh('sleep 60'), cwd: dir, quota: go, maxMinutes: 0.005, killWaitMs: 500 });
  assert.equal(r.status, 'stopped: time');
  assert.ok(Date.now() - started < 20000);
});

test('runSession stops the group at a quota hold, and a hold before the start starts nothing', async (t) => {
  const dir = folder(t);
  const q = quotaThen({ go: false, reason: 'Ana is at 95 %' });
  const r = await runSession({ ...sh('sleep 60'), cwd: dir, quota: q, quotaEveryMs: 50, maxMinutes: 1, killWaitMs: 500 });
  assert.equal(r.status, 'stopped: quota');
  assert.ok(r.notes.includes('quota stop: Ana is at 95 %'), r.notes.join('; '));
  const mark = path.join(dir, 'started.txt');
  const before = await runSession({ ...sh(`echo x > ${mark}`), cwd: dir, quota: async () => ({ go: false, reason: 'Ana waits' }), maxMinutes: 1 });
  assert.equal(before.status, 'stopped: quota');
  assert.deepEqual(before.notes, ['quota: Ana waits']);
  assert.equal(existsSync(mark), false);
});

test('runSession gives failed: exit 3 for a script that exits 3, with its code and stderr', async (t) => {
  const dir = folder(t);
  const r = await runSession({ ...sh('echo "Ana failed" >&2; exit 3'), cwd: dir, quota: go, maxMinutes: 1 });
  assert.equal(r.status, 'failed: exit 3');
  assert.equal(r.code, 3);
  assert.match(r.stderr, /Ana failed/);
});

test('runSession writes stdout to the given file and passes the stdin text', async (t) => {
  const dir = folder(t);
  const out = path.join(dir, 'out.jsonl');
  const r = await runSession({ cmd: 'cat', args: [], cwd: dir, stdin: 'Ana Example says hello\n', stdout: out, quota: go, maxMinutes: 1 });
  assert.equal(r.status, 'done');
  assert.equal(readFileSync(out, 'utf8'), 'Ana Example says hello\n');
});

test('runSession adds one note for a missing quota reading and does not stop', async (t) => {
  const dir = folder(t);
  const q = quotaThen({ go: false, reason: 'no quota reading (the dashboard did not answer)' });
  const r = await runSession({ ...sh('sleep 0.6'), cwd: dir, quota: q, quotaEveryMs: 50, maxMinutes: 1 });
  assert.equal(r.status, 'done');
  assert.ok(q.calls() > 2, `quota calls: ${q.calls()}`);
  assert.deepEqual(r.notes.filter((n) => n.startsWith('quota')), ['quota: no quota reading (the dashboard did not answer)']);
});

test('runSession checks the quota at the start with the default tries and during the run with tries 1', async (t) => {
  const dir = folder(t);
  const calls = [];
  const q = async (opts) => { calls.push(opts); return { go: true }; };
  const r = await runSession({ ...sh('sleep 0.4'), cwd: dir, quota: q, quotaEveryMs: 50, maxMinutes: 1, port: 4911 });
  assert.equal(r.status, 'done');
  assert.ok(calls.length > 2, `quota calls: ${calls.length}`);
  assert.deepEqual(calls[0], { port: 4911 });
  for (const c of calls.slice(1)) assert.deepEqual(c, { port: 4911, tries: 1 });
});

test('runSession stops a background child that the session leaves in its group after exit 0', async (t) => {
  const dir = folder(t);
  const pidFile = path.join(dir, 'child.pid');
  const r = await runSession({ ...sh(`sleep 60 & echo $! > ${pidFile}; exit 0`), cwd: dir, quota: go, maxMinutes: 1, killWaitMs: 1000 });
  assert.equal(r.status, 'done');
  assert.ok(r.notes.includes('stopped the processes left in the run group'), r.notes.join('; '));
  const pid = Number(readFileSync(pidFile, 'utf8').trim());
  assert.ok(pid > 0);
  assert.equal(alive(pid), false);
});
