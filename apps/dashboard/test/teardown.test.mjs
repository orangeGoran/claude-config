// Tests of the shared server-test teardown (test/teardown.mjs, issue #209), with real processes and the
// real chat relay (chat-relay.mjs). No dashboard server runs here.
//
//   node --test apps/dashboard/test/teardown.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, statSync, rmSync, realpathSync, utimesSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RM_RETRY, sameGroupChildren, stopServer, endRelay, endRelays, chatSocks } from './teardown.mjs';

const RELAY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'chat-relay.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let socks = 0;
// a short socket path under /tmp, as CHAT_SOCKS of the dashboard (the macOS limit is about 104 bytes)
const newSock = () => `/tmp/td-${process.pid}-${++socks}.sock`;
const newDir = () => realpathSync(mkdtempSync(path.join(os.tmpdir(), 'teardown-test-')));
const waitFor = async (fn, what, ms = 5000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) { if (fn()) return; await sleep(20); }
  throw new Error('timed out waiting for ' + what);
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const killPid = (pid) => { try { if (pid) process.kill(pid, 'SIGKILL'); } catch {} };

// The children of the relay: shell loops that end with this test process (a cut-off run leaves none).
// Each writes its PID to `pid` and then `ready`, after it set its TERM trap.
const OWNER = process.pid;
const LOOP = `while kill -0 ${OWNER} 2>/dev/null; do sleep 0.05; done`;
// on the first TERM: wait `s` seconds, write late.txt, exit (a second TERM is ignored)
const slowAfterTerm = (s) => `trap 'trap "" TERM; sleep ${s}; : > late.txt; exit 0' TERM; echo $$ > pid; : > ready; ${LOOP}`;
const SLOW = slowAfterTerm(0.8);
// ignores TERM: only the time limit ends the wait
const DEAF = `trap "" TERM; echo $$ > pid; : > ready; ${LOOP}`;
// starts the real relay on `sock` with a child that runs `script` in `dir`
const startRelay = (sock, dir, script) => spawn(process.execPath, [RELAY, sock, '/bin/sh', '-c', script], { cwd: dir, detached: true, stdio: 'ignore' });
const readyRelay = async (sock, dir) => {
  await waitFor(() => existsSync(sock) && existsSync(path.join(dir, 'ready')), 'the relay and its child');
  return Number(readFileSync(path.join(dir, 'pid'), 'utf8').trim());
};
const childPid = (dir) => { try { return Number(readFileSync(path.join(dir, 'pid'), 'utf8').trim()) || null; } catch { return null; } };

test('sameGroupChildren() gives only the descendants in the server group, parents first', () => {
  const ps = [
    '  105   101    50',   // a grandchild in the same group (listed before its parent)
    '  100     1    50',   // the server
    '  101   100    50',   // a child in the same group
    '  102   100   102',   // a detached child: it leads its own group
    '  106   102   102',   // a child of the detached child
    '  103   100    77',   // a child in another group that it does not lead
    '  104     1    50',   // another parent in group 50
    '  107   104    50',   // a child of the other parent
    '',
  ].join('\n');
  assert.deepEqual(sameGroupChildren(ps, 100), [101, 105]);
  assert.deepEqual(sameGroupChildren('  101   100    50\n', 100), [], 'no server row');
});

test('RM_RETRY retries the removal of a test folder (the values of plan decision D4)', () => {
  assert.deepEqual({ ...RM_RETRY }, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  assert.ok(Object.isFrozen(RM_RETRY));
});

test('chatSocks() gives the sockets of the chats that can still run: a socket file, or a meta file under 3 s old', () => {
  const dir = newDir();
  try {
    const a = path.join(dir, 'a'), b = path.join(dir, 'b');
    mkdirSync(a); mkdirSync(b);
    const live = path.join(dir, 'live.sock');
    writeFileSync(live, '');                                                     // stands for a socket file that exists
    writeFileSync(path.join(a, 'live.json'), JSON.stringify({ sock: live }));
    writeFileSync(path.join(b, 'young.json'), JSON.stringify({ sock: '/tmp/td-none-young.sock' }));
    const old = path.join(a, 'old.json');
    writeFileSync(old, JSON.stringify({ sock: '/tmp/td-none-old.sock' }));
    const past = new Date(Date.now() - 10000);
    utimesSync(old, past, past);                                                 // an ended chat of 10 s ago
    writeFileSync(path.join(a, 'bad.json'), '{not json');
    writeFileSync(path.join(b, 'nosock.json'), JSON.stringify({ project: 'acme' }));
    assert.deepEqual(chatSocks([a, b, path.join(dir, 'missing')]).sort(), [live, '/tmp/td-none-young.sock'].sort());
  } finally {
    rmSync(dir, RM_RETRY);
  }
});

// a small "server": one normal child that appends to tick.log every 50 ms, one detached child; writes both PIDs
const SERVER = `
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const dir = process.argv[1], owner = ${OWNER};
const keep = "setInterval(() => { try { process.kill(" + owner + ", 0); } catch { process.exit(0); } }, 200);";
const normal = spawn(process.execPath, ['-e', keep + "setInterval(() => require('fs').appendFileSync(" + JSON.stringify(path.join(dir, 'tick.log')) + ", 'x'), 50);"], { stdio: 'ignore' });
const detached = spawn(process.execPath, ['-e', keep], { stdio: 'ignore', detached: true });
detached.unref();
fs.writeFileSync(path.join(dir, 'pids.json'), JSON.stringify({ normal: normal.pid, detached: detached.pid }));
setInterval(() => {}, 1000);
`;

test('stopServer() kills the children in the server group and keeps the detached ones', async () => {
  const dir = newDir();
  let pids = {};
  const server = spawn(process.execPath, ['-e', SERVER, dir], { stdio: 'ignore' });
  try {
    const tick = path.join(dir, 'tick.log');
    await waitFor(() => existsSync(path.join(dir, 'pids.json')) && existsSync(tick), 'the server children');
    pids = JSON.parse(readFileSync(path.join(dir, 'pids.json'), 'utf8'));
    await stopServer(server);
    assert.ok(server.exitCode != null || server.signalCode != null, 'the server has exited');
    const size = statSync(tick).size;
    await sleep(300);
    assert.equal(statSync(tick).size, size, 'the normal child writes no more');
    await waitFor(() => !alive(pids.normal), 'the end of the normal child', 1000);
    assert.ok(alive(pids.detached), 'the detached child lives');
  } finally {
    killPid(server.pid); killPid(pids.normal); killPid(pids.detached);
    rmSync(dir, RM_RETRY);
  }
});

test('stopServer() guards: no child, an ended child, a child that ends by itself', async () => {
  await stopServer(undefined);
  await stopServer(null);
  const ended = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' });
  await new Promise((r) => ended.once('exit', r));
  await stopServer(ended);
  const quick = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' });
  const t0 = Date.now();
  await stopServer(quick);
  assert.ok(Date.now() - t0 < 2000, 'resolves within 2000 ms');
  assert.ok(quick.exitCode != null || quick.signalCode != null, 'the child has exited');
  assert.equal(alive(quick.pid), false, 'no stopped process is left');
});

test('endRelay() waits until claude ended, not a fixed time', async () => {
  const dir = newDir(), sock = newSock();
  const relay = startRelay(sock, dir, SLOW);
  try {
    const pid = await readyRelay(sock, dir);
    const r = await endRelay(sock);
    assert.deepEqual(r, { pid, ended: true });
    assert.ok(existsSync(path.join(dir, 'late.txt')), 'the child wrote late.txt before the end');
  } finally {
    killPid(childPid(dir)); killPid(relay.pid); rmSync(sock, { force: true });
    rmSync(dir, RM_RETRY);
  }
});

test('endRelay(): a connection that a newer one replaced is not an end', async () => {
  const dir = newDir(), sock = newSock();
  const relay = startRelay(sock, dir, SLOW);
  let other = null;
  try {
    const pid = await readyRelay(sock, dir);
    const p = endRelay(sock);
    await sleep(200);
    // the relay keeps one client: this connection drops the one of endRelay()
    other = net.connect(sock);
    other.on('error', () => {});
    const r = await p;
    assert.deepEqual(r, { pid, ended: true });
    assert.ok(existsSync(path.join(dir, 'late.txt')), 'resolved only after the child ended');
  } finally {
    other?.destroy();
    killPid(childPid(dir)); killPid(relay.pid); rmSync(sock, { force: true });
    rmSync(dir, RM_RETRY);
  }
});

test('endRelay(): a relay that is still starting gets the kill line when it listens', async () => {
  const dir = newDir(), sock = newSock();
  let relay = null;
  try {
    // a long start time: a busy machine can need more than a second to start node
    const p = endRelay(sock, 15000, 10000);
    await sleep(300);
    relay = startRelay(sock, dir, SLOW);
    const r = await p;
    assert.equal(r.ended, true);
    // the relay listens right after it starts the child: on a busy machine the kill line can come
    // before the shell set its TERM trap, so late.txt is not sure; the child is gone in both cases
    assert.ok(Number.isInteger(r.pid), 'the p frame gave the child PID');
    assert.equal(alive(r.pid), false, 'resolved only after the child ended');
  } finally {
    killPid(childPid(dir)); killPid(relay?.pid); rmSync(sock, { force: true });
    rmSync(dir, RM_RETRY);
  }
});

test('endRelay(): no relay on the socket resolves after the start time', async () => {
  const t0 = Date.now();
  const r = await endRelay(newSock(), 5000, 300);
  const took = Date.now() - t0;
  assert.deepEqual(r, { pid: null, ended: true });
  // under the default start wait of 1500 ms: the startMs argument is used (room for a loaded machine)
  assert.ok(took >= 250 && took < 1400, 'took ' + took + ' ms');
});

test('endRelays() passes its start wait to each endRelay()', async () => {
  // cleanupTest() of conductor-helpers.mjs waits the whole young window (3 s) for a relay that is still starting
  const t0 = Date.now();
  const r = await endRelays([newSock(), newSock()], 5000, 2500);
  const took = Date.now() - t0;
  assert.deepEqual(r, [{ pid: null, ended: true }, { pid: null, ended: true }]);
  assert.ok(took >= 2400 && took < 4000, 'took ' + took + ' ms');
});

test('endRelay(): the time limit gives ended false', async () => {
  const dir = newDir(), sock = newSock();
  const relay = startRelay(sock, dir, DEAF);
  try {
    const pid = await readyRelay(sock, dir);
    const t0 = Date.now();
    const r = await endRelay(sock, 500);
    const took = Date.now() - t0;
    assert.deepEqual(r, { pid, ended: false });
    assert.ok(took >= 400 && took < 2000, 'took ' + took + ' ms');
  } finally {
    killPid(childPid(dir)); killPid(relay.pid); rmSync(sock, { force: true });
    rmSync(dir, RM_RETRY);
  }
});

test('endRelays() ends all relays at the same time', async () => {
  // 1.5 s per relay: in parallel about 1.5 s, one after the other 4.5 s or more, so a busy machine has about 2.5 s of room
  const runs = [0, 1, 2].map(() => { const dir = newDir(), sock = newSock(); return { dir, sock, relay: startRelay(sock, dir, slowAfterTerm(1.5)) }; });
  try {
    for (const x of runs) await readyRelay(x.sock, x.dir);
    const t0 = Date.now();
    const rs = await endRelays(runs.map((x) => x.sock), 8000);
    const took = Date.now() - t0;
    assert.ok(rs.every((r) => r.ended), 'all ended');
    assert.ok(took >= 1400 && took < 4000, 'took ' + took + ' ms (three relays of 1500 ms each: one after the other takes 4500 ms or more)');
    for (const x of runs) assert.ok(existsSync(path.join(x.dir, 'late.txt')), 'late.txt of each relay');
  } finally {
    for (const x of runs) { killPid(childPid(x.dir)); killPid(x.relay.pid); rmSync(x.sock, { force: true }); rmSync(x.dir, RM_RETRY); }
  }
});
