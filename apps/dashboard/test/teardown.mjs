// The shared teardown of the dashboard server tests (test/dashboard-helpers.mjs,
// features/watcher/watcher-helpers.mjs, features/conductor/conductor-helpers.mjs).
//
// Issue #209: a test file failed in its teardown with ENOTEMPTY from rmSync. A process wrote a file
// into the test folder while rmSync removed it: a child of the killed server (a SIGKILL does not
// reach the children), or a chat whose claude needed more than the old fixed 300 ms to end.
//
// Example: a test opens a chat, and a page read makes the server start the fake gh. cleanup() calls
// stopServer(server): the server is frozen, the running fake gh (a child in the server's group) is
// killed by its PID, then the server. endRelays([<sock>]) sends the kill line and resolves when the
// relay sends x\t{"code":null,"signal":"SIGTERM",…}. rmSync(tmp, RM_RETRY) then removes the folder.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The rmSync options of a test folder. The retries remove a file that a late writer makes while
 * the folder is removed (ENOTEMPTY, issue #209): a detached child of the server, or a chat that
 * did not end in time. The same values as RM of test/bootstrap-upgrade-run.test.mjs.
 */
export const RM_RETRY = Object.freeze({ recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

/**
 * Gives the PIDs of the descendants of serverPid (children, their children, …) that are in the
 * server's own process group, parents before their children. psText is the output of
 * `ps -A -o pid=,ppid=,pgid=`. A child that the server started detached leads its own group, so
 * it and its descendants are not in the result. No server row gives [].
 * Example: rows "100 1 50", "101 100 50", "105 101 50", "102 100 102" and serverPid 100 give [101, 105].
 */
export const sameGroupChildren = (psText, serverPid) => {
  const rows = [];
  for (const line of String(psText).split('\n')) {
    const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
    if (Number.isInteger(pid) && Number.isInteger(ppid) && Number.isInteger(pgid)) rows.push({ pid, ppid, pgid });
  }
  const own = rows.find((r) => r.pid === serverPid);
  if (!own) return [];
  const out = [];
  const seen = new Set([serverPid]);
  for (let i = -1; i < out.length; i++) {
    const parent = i < 0 ? serverPid : out[i];
    for (const r of rows) if (r.ppid === parent && r.pgid === own.pgid && !seen.has(r.pid)) { seen.add(r.pid); out.push(r.pid); }
  }
  return out;
};

// true when ps shows the process as stopped (state T) within 1000 ms; false when it is gone or never stops
const frozen = async (pid) => {
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    let stat;
    try { stat = execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).trim(); } catch { return false; }
    if (stat.startsWith('T')) return true;
    await sleep(20);
  }
  return false;
};

/**
 * Stops a test server and its descendants in its own process group, and waits for the server's exit.
 * Steps: freeze the server (SIGSTOP, so it starts no new child), kill each descendant in its
 * group by PID (SIGKILL, parents first), kill the server (SIGKILL). Detached children (chat relays, Shipyard
 * builds, pipeline runs) are kept: they outlive a server restart on purpose. Never uses a process name.
 * No child, or a child that ended already, resolves at once. A failed ps call kills only the server.
 */
export const stopServer = async (child) => {
  // a killed child has a signalCode and no exitCode: it is stopped already, and its exit event is gone
  if (!child || child.exitCode != null || child.signalCode != null) return;
  const exited = new Promise((r) => child.once('exit', r));
  let paused = false;
  try { process.kill(child.pid, 'SIGSTOP'); paused = true; } catch {}
  if (paused && await frozen(child.pid)) {
    let kids = [];
    try { kids = sameGroupChildren(execFileSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='], { encoding: 'utf8' }), child.pid); } catch {}
    for (const pid of kids) { try { process.kill(pid, 'SIGKILL'); } catch {} }
  }
  try { child.kill('SIGKILL'); } catch {}
  await exited;
};

/**
 * Ends one chat relay (apps/dashboard/chat-relay.mjs) through its socket and waits for the end of its claude.
 * It sends {"relay":"kill"} and resolves { pid, ended: true } on the relay's x frame. A close with no
 * x frame (a newer connection replaced this one) connects again after 100 ms. When no relay listens,
 * the relay ended (it removes its socket), or it is still starting: it tries again for the first
 * startMs, then resolves { pid, ended: true }. At the limit ms it resolves { pid, ended: false }.
 * pid is claude's PID from the relay's p frame, or null.
 * Example: endRelay('/tmp/plans-chat-501/ab12.sock') → { pid: 4242, ended: true } when claude exited.
 */
export const endRelay = (sock, ms = 5000, startMs = 1500) => new Promise((resolve) => {
  const t0 = Date.now();
  let pid = null, done = false, everConnected = false, s = null, retry = null;
  const finish = (ended) => {
    if (done) return;
    done = true;
    clearTimeout(limit);
    clearTimeout(retry);
    if (s) s.destroy();
    resolve({ pid, ended });
  };
  const limit = setTimeout(() => finish(false), ms);
  const connect = () => {
    if (done) return;
    let buf = '', code = null, connected = false;
    const c = s = net.connect(sock);
    c.on('connect', () => { connected = everConnected = true; c.write('{"relay":"kill"}\n'); });
    c.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (line.startsWith('p\t') && pid == null) pid = Number(line.slice(2)) || null;
        else if (line.startsWith('x\t')) return finish(true);
      }
    });
    c.on('error', (e) => { code = e.code; });
    c.on('close', () => {
      if (done || s !== c) return;
      // no listener: a relay that was here is gone; one that never was may still be starting
      if (!connected && (code === 'ENOENT' || code === 'ECONNREFUSED') && (everConnected || Date.now() - t0 >= startMs)) return finish(true);
      retry = setTimeout(connect, 100);
    });
  };
  connect();
});

/**
 * Ends all relays at the same time (endRelay() for each socket), so a teardown takes the time of
 * the slowest relay, not the sum. Gives the results in the order of socks. startMs is the start wait of endRelay().
 */
export const endRelays = (socks, ms = 5000, startMs = 1500) => Promise.all(socks.map((sock) => endRelay(sock, ms, startMs)));

/**
 * Gives the relay sockets of the chat meta files in the folders dirs that can still run: the socket
 * file exists, or the meta file is less than 3 s old (a relay that is still starting). A missing
 * folder or a bad file is skipped. A chat that ended long ago costs no start wait in endRelays().
 */
export const chatSocks = (dirs) => {
  const out = [];
  for (const d of dirs) {
    let names = [];
    try { names = readdirSync(d); } catch { continue; }
    for (const f of names) {
      const file = path.join(d, f);
      try {
        const sock = JSON.parse(readFileSync(file, 'utf8')).sock;
        if (sock && (existsSync(sock) || Date.now() - statSync(file).mtimeMs < 3000)) out.push(sock);
      } catch {}
    }
  }
  return out;
};
