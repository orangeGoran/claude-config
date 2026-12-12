// The teardown wiring of test/dashboard-helpers.mjs (issue #209): cleanup() ends the chats that a
// test server left (their relays outlive the server) and waits for their end before it removes the
// test folder. The shared steps themselves are tested in test/teardown.test.mjs.
//
//   node --test apps/dashboard/test/dashboard-teardown-wiring.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmp, home, port, server, stop, setup, cleanup, waitFor } from './dashboard-helpers.mjs';

const RELAY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'chat-relay.mjs');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const killPid = (pid) => { try { if (pid) process.kill(pid, 'SIGKILL'); } catch {} };

test('cleanup() ends a chat that the test server left, then removes the test folder', async () => {
  await setup();
  const testDir = tmp;
  const work = path.join(testDir, 'chat-work');
  mkdirSync(work);
  const sock = `/tmp/tdw-${process.pid}.sock`;
  let relay = null, child = null;
  try {
    // the chats outlive the server on purpose: stop the server first, as a test that leaves a chat does
    await stop(server);
    // a chat child that writes into the test folder 800 ms after the relay kill line, and else runs on
    const owner = process.pid;
    const script = `trap 'trap "" TERM; sleep 0.8; : > late.txt; exit 0' TERM; echo $$ > pid; while kill -0 ${owner} 2>/dev/null; do sleep 0.05; done`;
    relay = spawn(process.execPath, [RELAY, sock, '/bin/sh', '-c', script], { cwd: work, detached: true, stdio: 'ignore' });
    await waitFor(() => existsSync(sock) && existsSync(path.join(work, 'pid')), 'the relay and its child');
    child = Number(readFileSync(path.join(work, 'pid'), 'utf8').trim());
    const chats = path.join(home, '.claude', 'pipeline-dashboard', 'chats', String(port));
    mkdirSync(chats, { recursive: true });
    writeFileSync(path.join(chats, 'c1.json'), JSON.stringify({ sock }));

    await cleanup(server);

    assert.equal(alive(child), false, 'the chat child has ended');
    assert.equal(existsSync(testDir), false, 'the test folder is removed');
  } finally {
    killPid(child); killPid(relay?.pid); rmSync(sock, { force: true });
  }
});
