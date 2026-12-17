// test-worker: macos-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseCpuTime, parsePs, startSampler } from '../sampler.mjs';
import { folder } from './ab-helpers.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('parseCpuTime reads ps times', () => {
  assert.equal(parseCpuTime('0:01.50'), 1.5);
  assert.equal(parseCpuTime('12:03.00'), 723);
  assert.equal(parseCpuTime('1:02:03'), 3723);
  assert.equal(parseCpuTime('x'), null);
});

test('parsePs keeps only the lines with the exact mark', () => {
  const text = '  11 0:01.50 node x AB_RUN=t1 HOME=/h\n  12 0:09.00 node y AB_RUN=t10\n  13 0:02.00 node z AB_RUN=t1\n';
  assert.deepEqual(parsePs(text, 't1'), [{ pid: 11, cpuSec: 1.5 }, { pid: 13, cpuSec: 2 }]);
});

test('a real sampler measures a busy child with the mark', async (t) => {
  const mark = 'smp-' + randomBytes(4).toString('hex');
  const child = spawn(process.execPath, ['-e', 'const end = Date.now() + 3000; while (Date.now() < end) {}'], { env: { ...process.env, AB_RUN: mark }, stdio: 'ignore' });
  t.after(() => { try { child.kill('SIGKILL'); } catch { /* ended */ } });
  const s = startSampler({ mark, sandbox: folder(t), poolDir: folder(t), everyMs: 100 });
  await sleep(2000);
  const r = s.stop();
  assert.ok(r.cpuSec > 0, JSON.stringify(r));
  assert.ok(r.samples > 0);
});

test('the sampler counts only the tickets of the sandbox', async (t) => {
  const base = folder(t);
  const sandbox = path.join(base, '9001');
  mkdirSync(path.join(sandbox, 'runs/b-1/tree'), { recursive: true });
  const pool = folder(t);
  const ticket = (n, root) => writeFileSync(path.join(pool, `ticket-${String(n).padStart(12, '0')}.lock`), JSON.stringify({ pid: 1, state: 'run', cores: 2, root }));
  ticket(1, path.join(sandbox, 'runs/b-1/tree'));
  ticket(2, path.join(base, 'other'));
  ticket(3, sandbox + '0');
  const s = startSampler({ mark: 'none-' + randomBytes(4).toString('hex'), sandbox, poolDir: pool, everyMs: 50, ps: () => '' });
  await sleep(300);
  const r = s.stop();
  assert.deepEqual(r.tickets, [{ number: 1, cores: 2 }]);
  assert.ok(r.ticketCoreSec > 0);
});

test('a ps that throws counts as missed and stop still gives numbers', async (t) => {
  const s = startSampler({ mark: 'x', sandbox: folder(t), poolDir: folder(t), everyMs: 20, ps: () => { throw new Error('no ps'); } });
  await sleep(200);
  const r = s.stop();
  assert.ok(r.missed > 0);
  assert.equal(r.cpuSec, 0);
  assert.equal(r.workerJobs, 0);
});
