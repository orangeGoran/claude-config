import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile, execFileSync } from 'node:child_process';
import {
  readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, realpathSync, readdirSync, unlinkSync, watch,
  renameSync, utimesSync, statSync, chmodSync,
} from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONDUCTOR_SLUG, FRESH_AT_DEFAULT, MESSAGE_MAX, SAVE_NOTES_TEXT, LEAD_SLUG, LEAD_SLUGS, leadSlug,
  conductorSettings, validBoard, needsFresh, eventLine, poAnswerNote, batchText, introText, runTimesText, leadIntroText, createdTickets, openedTickets, openedText, changedParents, TICKETS_LINE, PARENT_LINE, ownerDecisions, ownerQuestions, readLines, moveLines, noteEdit, writeIfUnchanged, addNote, noteRecover,
  conductorSkips, upgradeLine, contractsLine, poQuestions, parsePoQuestion, PO_BULLET_MAX,
} from './conductor.mjs';
import { stopServer, endRelay, endRelays, chatSocks, RM_RETRY } from '../../test/teardown.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';

const at = (h, m) => new Date(2026, 10, 29, h, m).toISOString();
const merged = (n, title = 'Title ' + n) => ({ at: at(14, 0), project: 'acme-api', type: 'pr-merged', number: n, title });
// an in-memory file API; `failAt` makes the n-th write throw (a crash between two writes)
const memIo = (files = {}, failAt = 0) => {
  let writes = 0;
  return {
    files,
    read: (f) => files[f] ?? '',
    write: (f, t) => { if (++writes === failAt) throw new Error('crash'); files[f] = t; },
    remove: (f) => { delete files[f]; },
    rename: (from, to) => { files[to] = files[from]; delete files[from]; },
    append: (f, t) => { files[f] = (files[f] ?? '') + t; },
    // a hard link fails when the target exists (EEXIST), as link(2) does
    link: (from, to) => { if (to in files) throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' }); files[to] = files[from]; },
    stat: (f) => (f in files ? { size: files[f].length, mtimeMs: 1 } : null),
  };
};
const jl = (...xs) => xs.map((x) => JSON.stringify(x) + '\n').join('');
// ---------- end to end: a real server, a fake gh and a fake claude ----------
// Every server runs with a throwaway HOME, throwaway repos and made-up groups (cd-*), so GitHub, the real
// registry and a real claude are never touched. Each test has its own group, so the tests do not share a chat.

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(APP, 'server.mjs'), DASH = path.join(APP, 'bin', 'dash.mjs');
const DASH_REPO = path.resolve(APP, '..', '..');
const DASH_RULE = 'Bash(node ' + DASH_REPO + '/apps/dashboard/dash.mjs:*)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the most a test waits for a server or a state: a busy machine (several runs of npm test at once) can take
// more than 15 s; a wait ends as soon as its condition is true, so a passing test does not wait longer
const WAIT_MS = 60000;
const TICK = 1000;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// a stand-in for gh: the PR list of a repo (the folder name of its cwd) from FAKE_GH_DIR/<repo>/list.json, and the
// board reads (`gh project field-list|item-list`) from field-list.json and item-list.json of that folder
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const dir = path.join(process.env.FAKE_GH_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
const read = (n, d) => fs.existsSync(path.join(dir, n)) ? fs.readFileSync(path.join(dir, n), 'utf8') : d;
// fail-list: the PR list cannot be read (a gh failure)
if (a[0] === 'api' && /\\/pulls\\?/.test(a[1]) && fs.existsSync(path.join(dir, 'fail-list'))) { process.stderr.write('HTTP 502\\n'); process.exit(1); }
if (a[0] === 'project') {
  // the board reads: each call goes to board-log.jsonl; a fail file makes it exit 1 with its text
  fs.appendFileSync(path.join(dir, 'board-log.jsonl'), JSON.stringify(a) + '\\n');
  if (fs.existsSync(path.join(dir, 'fail'))) { process.stderr.write(read('fail', 'failed')); process.exit(1); }
  process.stdout.write(read(a[1] === 'field-list' ? 'field-list.json' : 'item-list.json', '{}'));
} else if (a[0] === 'api' && /\\/pulls\\?/.test(a[1])) {
  const rows = JSON.parse(read('list.json', '[]'));
  const page = +((a[1].match(/[?&]page=(\\d+)/) || [])[1] || 1);
  process.stdout.write(JSON.stringify(rows.slice((page - 1) * 100, page * 100)));
} else if (a[0] === 'api' && /\\/pulls\\/\\d+$/.test(a[1])) {
  const n = a[1].match(/(\\d+)$/)[1];
  process.stdout.write(read('pr-' + n + '.json', JSON.stringify({ merged_at: null, baseRefName: 'main', headRefName: 'auto/x' })));
} else if (a[0] === 'api' && /\\/issues\\?/.test(a[1])) process.stdout.write('{"full":false,"items":[]}');
else process.stdout.write('{}');
`;
// a stand-in for claude in stream-json mode. Its folder is FAKE_CLAUDE_DIR/<the folder name of its cwd> (the group).
// It logs its argv and cwd at start, each user text and each control request to log.jsonl. Each start has its own
// session id (ses-<n>, or the --resume id). Marker files in its folder change what it does:
//   hold           a turn ends only when the file is removed, or on an interrupt; a message in the turn joins it
//   hold-own       the same, and a message that came during the turn gets a turn of its own 500 ms after the result
//   fail-next      the next result is error_during_execution (its text: how many results fail, empty = 1; the last one
//                  removes the file)
//   good-on-stop   an interrupt ends the turn with a good result
//   deaf-stop      an interrupt is answered, but the turn goes on
//   late-init      a turn says its session id (and starts) only 1.5 s after its first message
//   exit-at-start  claude exits at once
//   slow-context   get_context_usage answers after 2 s
//   ctx.txt        the totalTokens of get_context_usage (default 1000)
//   ask-tool       each turn asks one can_use_tool permission for Write, and ends only after its answer
//   ask-twice      with ask-tool: after that answer, the turn asks a second permission (Edit)
//   ask-bash       with ask-tool: the permission is for Bash (gh issue view 373), not for Write
//   reply.txt      the text of each result (default `ok <n>`)
//   slow-exit      at its start: a SIGTERM is logged ({ term: true }) and claude exits only 4 s later
//   bg-task        each turn starts one background task (task_started, is_backgrounded, task_id bg-<n>) before its result
//   bg-done        while no turn runs and a background task is open: the file is removed, each open task ends
//                  (task_notification), and claude starts a turn of its own
//   bg-quiet       with bg-done: the tasks end, but claude starts no turn of its own
//   bash.txt       each turn also runs each line of the file as one Bash tool call (only the tool_use, no result)
// A result says `result: 'ok <n>'` (the text of the turn) and a `uuid` of its own.
// the fake claude below ends when this test process ends (a cut-off run leaves no relay running)
process.env.FAKE_OWNER_PID = String(process.pid);
const FAKE_CLAUDE = `#!/usr/bin/env node
// a run that stops before after() leaves its relays: end with the test process that started this fake
if (process.env.FAKE_OWNER_PID) setInterval(() => { try { process.kill(+process.env.FAKE_OWNER_PID, 0); } catch { process.exit(0); } }, 2000).unref();
const fs = require('fs'), path = require('path');
const dir = path.join(process.env.FAKE_CLAUDE_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
const f = (n) => path.join(dir, n), has = (n) => fs.existsSync(f(n));
const log = (o) => fs.appendFileSync(f('log.jsonl'), JSON.stringify(o) + '\\n');
const a = process.argv.slice(2);
log({ start: a, cwd: process.cwd() });
if (has('exit-at-start')) process.exit(3);
if (has('slow-exit')) process.on('SIGTERM', () => { log({ term: true }); setTimeout(() => process.exit(0), 4000); });
let mode = a.includes('--permission-mode') ? a[a.indexOf('--permission-mode') + 1] : 'default';
const ri = a.indexOf('--resume');
let sid;
if (ri >= 0 && !a.includes('--fork-session')) sid = a[ri + 1];
else { const n = (has('count') ? +fs.readFileSync(f('count'), 'utf8') : 0) + 1; fs.writeFileSync(f('count'), String(n)); sid = 'ses-' + n; }
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const ctx = () => +(has('ctx.txt') ? fs.readFileSync(f('ctx.txt'), 'utf8').trim() : '1000') || 1000;
let turn = null, seq = 0;
// the open background tasks of bg-task; bg-done ends them while no turn runs (bg-quiet: with no own turn after)
const bgOpen = [];
setInterval(() => {
  if (turn || !bgOpen.length || !has('bg-done')) return;
  try { fs.unlinkSync(f('bg-done')); } catch {}
  for (const id of bgOpen.splice(0)) out({ type: 'system', subtype: 'task_notification', task_id: id, status: 'completed', session_id: sid });
  if (!has('bg-quiet')) startTurn();
}, 100).unref();
const endTurn = (ok) => {
  const t = turn;
  if (!t) return;
  clearInterval(t.timer);
  turn = null;
  let sub = ok ? 'success' : 'error_during_execution';
  if (has('fail-next')) {
    const left = (+fs.readFileSync(f('fail-next'), 'utf8') || 1) - 1;
    if (left > 0) fs.writeFileSync(f('fail-next'), String(left)); else try { fs.unlinkSync(f('fail-next')); } catch {}
    sub = 'error_during_execution';
  }
  // limit-next (its text: the reset time in Unix seconds): the turn ends as Claude Code ends a turn at a usage limit
  if (has('limit-next')) {
    const r = +fs.readFileSync(f('limit-next'), 'utf8');
    try { fs.unlinkSync(f('limit-next')); } catch {}
    out({ type: 'rate_limit_event', session_id: sid, rate_limit_info: { status: 'rejected', resetsAt: r, rateLimitType: 'five_hour' } });
    out({ type: 'result', subtype: 'success', is_error: true, session_id: sid, total_cost_usd: 0, result: "You've hit your 5-hour limit", uuid: 'r-' + sid + '-' + seq });
  } else
  out({ type: 'result', subtype: sub, is_error: sub !== 'success', session_id: sid, total_cost_usd: 0, result: has('reply.txt') ? fs.readFileSync(f('reply.txt'), 'utf8') : 'ok ' + seq, uuid: 'r-' + sid + '-' + seq });
  if (t.own && t.later) setTimeout(() => { if (!turn) startTurn(); }, 500);
};
const waiting = () => has('hold') || has('hold-own') || !!(turn && turn.ask);
const startTurn = () => {
  turn = { own: has('hold-own'), later: false, timer: null };
  if (has('late-init')) return setTimeout(turnLines, 1500);
  turnLines();
};
const turnLines = () => {
  out({ type: 'system', subtype: 'init', session_id: sid, permissionMode: mode });
  out({ type: 'stream_event', session_id: sid, parent_tool_use_id: null, event: { type: 'message_start' } });
  // bash.txt: the turn also runs each line of the file as one Bash tool call (the shadow compare reads them)
  const bash = has('bash.txt') ? fs.readFileSync(f('bash.txt'), 'utf8').split('\\n').filter(Boolean).map((command, i) => ({ type: 'tool_use', id: 'tu-' + seq + '-' + i, name: 'Bash', input: { command } })) : [];
  out({ type: 'assistant', session_id: sid, parent_tool_use_id: null, message: { id: 'm' + (++seq), role: 'assistant', content: [{ type: 'text', text: 'ok ' + seq }, ...bash] } });
  if (has('bg-task')) { const id = 'bg-' + seq; bgOpen.push(id); out({ type: 'system', subtype: 'task_started', is_backgrounded: true, task_id: id, session_id: sid }); }
  if (has('ask-tool')) {
    turn.ask = 'ask-' + sid + '-' + seq;
    out({ type: 'control_request', request_id: turn.ask, request: has('ask-bash')
      ? { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'gh issue view 373' } }
      : { subtype: 'can_use_tool', tool_name: 'Write', input: { file_path: 'x.md' } } });
  }
  if (!waiting()) return endTurn(true);
  turn.timer = setInterval(() => { if (!waiting()) endTurn(true); }, 100);
};
const handle = (j) => {
  if (j.type === 'control_response') {
    const id = j.response && j.response.request_id;
    log({ answer: id });
    if (turn && turn.ask === id) {
      turn.ask = null;
      // ask-twice: a second card in the same turn, after the answer to the first
      if (has('ask-twice') && !turn.second) {
        turn.second = true;
        turn.ask = id + '-b';
        out({ type: 'control_request', request_id: turn.ask, request: { subtype: 'can_use_tool', tool_name: 'Edit', input: { file_path: 'y.md' } } });
      }
    }
    return;
  }
  if (j.type === 'control_request') {
    const r = j.request || {};
    log({ control: r.subtype, mode: r.mode, model: r.model });
    if (r.subtype === 'set_permission_mode') mode = r.mode;
    const answer = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id, response } });
    if (r.subtype === 'get_context_usage') {
      const go = () => answer({ totalTokens: ctx(), maxTokens: 1000000 });
      return has('slow-context') ? setTimeout(go, 2000) : go();
    }
    if (r.subtype === 'interrupt') { answer({}); return has('deaf-stop') ? undefined : endTurn(has('good-on-stop')); }
    return answer(r.subtype === 'initialize' ? { commands: [], models: [] } : {});
  }
  if (j.type === 'user') {
    log({ user: (j.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\\n') });
    if (turn) { if (turn.own) turn.later = true; return; }
    startTurn();
  }
};
let buf = '';
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) handle(JSON.parse(l)); } });
process.stdin.on('end', () => process.exit(0));
`;

let tmp, bin, ghDir, claudeDir, home, port, server;
const servers = [];   // every server this file started, for after()
const homes = [];     // every HOME this file used, for after(): the relays of its chats
const testProjects = [];   // the projects the running test registered: { h, name, group }, for afterEach()
const killedSocks = new Set();   // every relay socket that cleanupTest() saw, for the last test

const envFor = (h, p, extra = {}) => ({
  ...process.env, HOME: h, DASH_CLAUDE_DIR: '', DASH_PORT: String(p), QA_REPORTS_PORT: '0', QA_HOME: '',
  CLAUDE_TMP: path.join(tmp, 'claude-tmp'), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', SCOUT_NO_NOTIFY: '1',
  PATH: bin + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, FAKE_CLAUDE_DIR: claudeDir, DASH_WATCH_MS: String(TICK),
  DASH_NO_NOTIFY: '1', DASH_NOTIFIER: '', DASH_STATE_CACHE_MS: '0',
  // no watcher timer: each test asks for its ticks (tick(), ticks(), settle())
  DASH_TEST_TICK: '1',
  // the test line budget of the gate: a throwaway pool, not the real one
  CHECK_SLOT_DIR: path.join(tmp, 'check-slots'), DASH_BRANCH_SUITE: '0',
  // a held in-between lead reply goes out late after 1.5 s of quiet, or after 4 s while a background task stays open
  DASH_LEAD_LATE_MS: '1500', DASH_LEAD_HOLD_MAX_MS: '4000', ...extra,
});
// starts a server and waits until it answers; out() is what it printed
const startServer = async (env) => {
  const child = spawn(process.execPath, [SCRIPT], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stdout.on('data', (c) => (text += c));
  child.stderr.on('data', (c) => (text += c));
  child.out = () => text;
  servers.push(child);
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error('server exited: ' + text);
    try { if ((await fetch(`http://127.0.0.1:${env.DASH_PORT}/api/state`)).ok) { if (env.HOME === home && String(env.DASH_PORT) === String(port)) server = child; return child; } } catch {}
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error('server never came up: ' + text);
};
// stops the server and its own children (not the detached ones), and waits for its exit (test/teardown.mjs)
const stop = stopServer;
const until = async (fn, what, ms = WAIT_MS) => {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(150);
  }
  throw new Error('timed out waiting for ' + what + (last instanceof Error ? ': ' + last.message : ''));
};
// ---- ticks on demand (DASH_TEST_TICK): the server runs a watcher tick only when a test asks ----
/** Asks the server on port p for one whole watcher tick. Gives { tick, ran }. */
const tick = async (p = port) => {
  const r = await call(p, '/api/test/tick', { method: 'POST', body: {} });
  assert.equal(r.status, 200, 'test tick on port ' + p);
  return r.body;
};
/** Asks for n ticks, one after another. It lets no time pass: a check that needs real time sleeps first. */
const ticks = async (n, p = port) => { for (let i = 0; i < n; i++) await tick(p); };
/** Like until(), with one tick on port p before each check: waits for watcher work. */
const settle = async (fn, what, ms = WAIT_MS, p = port) => {
  const deadline = Date.now() + ms;
  let last, asked = 0;
  let ran = null;
  while (Date.now() < deadline) {
    const t = await tick(p);
    ran = t.ran;
    asked += 1;
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(150);
  }
  throw new Error('timed out waiting for ' + what + ' (ticks asked: ' + asked + ', last tick ran: ' + ran + ')' + (last instanceof Error ? ': ' + last.message : ''));
};
/**
 * Asks ticks on port p until one answers ran: true (the server holds the watcher lock), for at most ms.
 * A server that never gets the lock fails with a clear reason, not with a 60 s wait in each later settle().
 * Example: await holdLock() in before(); holdLock(p2, 1000) on a second server in the same HOME times out.
 */
const holdLock = (p = port, ms = WAIT_MS) =>
  until(async () => (await tick(p)).ran, 'the test server on port ' + p + ' holds the watcher lock (POST /api/test/tick answers ran: true)', ms);
// the fake claude, the fake gh and the notifier write their logs in child processes: their lines come after the tick answers
const CHILD_MS = 1500;
/** Waits for the child processes of the last tick, before a check that something did not happen in their logs. */
const quiet = () => sleep(CHILD_MS);
/**
 * Stops the main server, starts it again on the same port, runs `ready` (a wait for a reattached chat), and asks
 * ticks with holdLock() until it holds the watcher lock again. A chat that lives across the restart is seen before the first tick.
 */
const restartMain = async (ready = null) => {
  await stop(server);
  server = await startServer(envFor(home, port));
  if (ready) await ready();
  await holdLock();
};
const newHome = (name) => {
  const h = path.join(tmp, name);
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  writeFileSync(path.join(h, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [] }));
  homes.push(h);
  return h;
};
/** Adds the entries to the registry of HOME h. The project leaves the registry at the end of the test (afterEach). */
const register = (entries, h = home) => {
  const f = path.join(h, '.claude', 'pipeline-projects.json');
  const old = JSON.parse(readFileSync(f, 'utf8')).projects;
  writeFileSync(f, JSON.stringify({ projects: [...old, ...entries] }));
  for (const e of entries) testProjects.push({ h, name: e.name, group: e.group || null });
};
const prRow = (n, state) => ({
  number: n, state, isDraft: false, title: 'Change ' + n, url: 'https://example.test/pull/' + n,
  headRefName: 'auto/pr-' + n, headRefOid: 'a'.repeat(40), baseRefName: 'main', baseRefOid: 'b'.repeat(40),
  mergedAt: state === 'MERGED' ? new Date().toISOString() : null, createdAt: new Date(Date.now() - 86400000).toISOString(),
  updatedAt: new Date().toISOString(),
});
const setPrs = (name, rows) => {
  const d = path.join(ghDir, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'list.json'), JSON.stringify(rows));
  for (const r of rows) writeFileSync(path.join(d, 'pr-' + r.number + '.json'),
    JSON.stringify({ merged_at: r.mergedAt, baseRefName: r.baseRefName, headRefName: r.headRefName }));
};
const call = async (p, pathname, { method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${p}${pathname}`, method === 'GET' ? { headers }
    : { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const t = await r.text();
  let j = t;
  try { j = JSON.parse(t); } catch {}
  return { status: r.status, body: j };
};
const groupDir = (g, h = home) => path.join(h, '.claude', 'pipeline-dashboard', 'groups', g);
// The server writes its JSON files in place (writeFileSync), so a read can catch a file that is half written:
// a file that exists but does not parse is read again, and only a file that stays bad for READ_JSON_MS gives null.
// The wait is by the clock, not by a count of reads: on a busy machine the server can stop between the truncate
// and the write for longer than many fast reads take.
const READ_JSON_MS = 2000;
const readJson = (f) => {
  const deadline = Date.now() + READ_JSON_MS;
  for (;;) {
    try { return JSON.parse(readFileSync(f, 'utf8')); } catch { if (!existsSync(f)) return null; }
    if (Date.now() >= deadline) return null;
    // a short sleep that keeps readJson synchronous (w.ask() is read inside plain assertions)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  }
};
const lineCount = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).length : 0);
// the relays of the chats of a group (or of every chat) of a server: their socket paths, from the chat meta files
// `who` instead of a group: the exact meta `project` (for example `lead:<project>`)
const relaySocks = (h, p, g = null, who = null) => {
  const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats', String(p));
  const out = [];
  for (const f of existsSync(d) ? readdirSync(d) : []) {
    const m = readJson(path.join(d, f));
    if (m && m.sock && (who ? m.project === who : !g || m.project === 'group:' + g)) out.push(m.sock);
  }
  return out;
};
// ends a relay as the dashboard does: {"relay":"kill"} to its socket (never a process name), and waits for its end (max 3 s);
// no start wait: relaySocks() also gives the sockets of ended chats, so a missing socket costs no time; a relay that is
// still starting gets no kill line here (the callers' until() loops wait for its end)
const killRelay = async (sock) => { await endRelay(sock, 3000, 0); };
/**
 * The chat meta files of HOME h (every port folder) whose owner `project` is in `owners` and that name a socket.
 * Gives { project, sock, young }: young is true when the meta file is less than 3 s old (a relay that is still starting).
 */
const ownerMetas = (h, owners) => {
  const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
  const out = [];
  for (const p of existsSync(d) ? readdirSync(d) : []) {
    const pd = path.join(d, p);
    try { if (!statSync(pd).isDirectory()) continue; } catch { continue; }
    for (const f of readdirSync(pd)) {
      const file = path.join(pd, f);
      const m = readJson(file);
      if (!m || !m.sock || !owners.has(m.project)) continue;
      let young = false;
      try { young = Date.now() - statSync(file).mtimeMs < 3000; } catch {}
      out.push({ project: m.project, sock: m.sock, young });
    }
  }
  return out;
};
/**
 * Removes the projects that the running test registered from their registries, then ends the chats of those projects
 * (conductor, lead and plan chats; through their sockets, never by process name) and waits until their sockets are gone.
 */
const cleanupTest = async () => {
  const byHome = new Map();
  for (const e of testProjects.splice(0)) {
    if (!byHome.has(e.h)) byHome.set(e.h, []);
    byHome.get(e.h).push(e);
  }
  for (const [h, entries] of byHome) {
    const names = new Set(entries.map((e) => e.name));
    const f = path.join(h, '.claude', 'pipeline-projects.json');
    // a missing or broken registry: skip only the write (the last test reads every registry and fails on it)
    let reg = null;
    try { reg = JSON.parse(readFileSync(f, 'utf8')); } catch {}
    if (reg && Array.isArray(reg.projects)) writeFileSync(f, JSON.stringify({ projects: reg.projects.filter((e) => !names.has(e.name)) }));
    const owners = new Set();
    for (const e of entries) {
      owners.add(e.name);
      owners.add('lead:' + e.name);
      if (e.group) owners.add('group:' + e.group);
    }
    await until(async () => {
      const live = ownerMetas(h, owners).filter((m) => existsSync(m.sock) || (m.young && !killedSocks.has(m.sock)));
      for (const m of live) killedSocks.add(m.sock);
      // the relays of one round end at the same time; a young relay with no socket yet gets the kill line when it listens
      // (a start wait of 3 s, the young window of ownerMetas(): a marked relay that starts late is still met in this round,
      // and the limit of 5 s gives it time to end after the kill line)
      await endRelays(live.map((m) => m.sock), 5000, 3000);
      if (live.length) throw new Error('still running: ' + live.map((m) => m.project).join(', '));
      return true;
    }, 'the end of the relays of the test', 10000);
  }
};

/**
 * A made-up group `g` with two repos `<g>-api` and `<g>-web` in the HOME `h` of the server on port `p`.
 * `<g>-api` has the open PRs 1 to 30. merge(n, …) merges them in one write and waits for the events.
 * With `origin`, each repo is a pipeline repo (as mpRepo(): auto-pipeline.sh with BASE_BRANCH="main", one commit on
 * main) with a local bare origin in the test folder (`<tmp>/origins/<name>.git`, main pushed), so a Confirm can push
 * sprint/<name>. `origin` and `github` both set the remote origin: together they throw.
 * Example: await world('acme', { origin: true }).
 */
const world = async (g, { h = home, p = port, plans = {}, github = false, origin = false } = {}) => {
  if (origin && github) throw new Error('world(): origin and github both set the remote origin');
  const api = g + '-api', web = g + '-web';
  const rows = Array.from({ length: 30 }, (_, i) => prRow(i + 1, 'OPEN'));
  for (const name of [api, web]) {
    const root = path.join(tmp, 'repos', name);
    mkdirSync(path.join(root, '.plans'), { recursive: true });
    if (name === api) for (const [slug, text] of Object.entries(plans)) writeFileSync(path.join(root, '.plans', slug + '.md'), text);
    // github: the repo gets a GitHub origin (example/<name>), so the dashboard knows its repo
    if (github) {
      execFileSync('git', ['init', '-q', root]);
      execFileSync('git', ['-C', root, 'remote', 'add', 'origin', 'https://github.com/example/' + name + '.git']);
    }
    // origin: a pipeline repo with a local bare origin, so the sprint branches are pushed there and never to GitHub
    if (origin) {
      mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
      writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), 'BASE_BRANCH="main"\nexit 0\n');
      const bare = path.join(tmp, 'origins', name + '.git');
      mkdirSync(bare, { recursive: true });
      const git = (...a) => execFileSync('git', a, { env: GIT_ENV, stdio: ['ignore', 'pipe', 'pipe'] });
      git('init', '-q', '--bare', '-b', 'main', bare);
      git('-C', root, 'init', '-q', '-b', 'main');
      git('-C', root, 'commit', '-q', '--allow-empty', '-m', 'start');
      git('-C', root, 'remote', 'add', 'origin', bare);
      git('-C', root, 'push', '-q', 'origin', 'main');
      git('-C', root, 'fetch', '-q', 'origin');
    }
    setPrs(name, name === api ? rows : []);
  }
  register([{ name: api, root: path.join(tmp, 'repos', api), group: g }, { name: web, root: path.join(tmp, 'repos', web), group: g }], h);
  const watch = path.join(h, '.claude', 'pipeline-dashboard', 'state', api, 'watch.json');
  await settle(() => readJson(watch)?.prs, 'the first tick of ' + api, WAIT_MS, p);
  const cdir = path.join(claudeDir, g);
  mkdirSync(cdir, { recursive: true });
  const log = () => (existsSync(path.join(cdir, 'log.jsonl')) ? readFileSync(path.join(cdir, 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const w = {
    g, api, web, cdir, log,
    starts: () => log().filter((x) => x.start),
    users: () => log().filter((x) => x.user != null).map((x) => x.user),
    mark: (name, on = true, text = '') => { if (on) writeFileSync(path.join(cdir, name), text); else rmSync(path.join(cdir, name), { force: true }); },
    // only writes the merged rows: a test that acts during the tick asks for the tick itself
    mergeRows: (...ns) => {
      for (const n of ns) rows[n - 1] = prRow(n, 'MERGED');
      setPrs(api, rows);
    },
    merge: async (...ns) => {
      w.mergeRows(...ns);
      await settle(async () => {
        const ev = (await call(p, '/api/events?project=' + api + '&limit=1000')).body.events;
        return ns.every((n) => ev.some((e) => e.type === 'pr-merged' && e.number === n));
      }, 'the pr-merged events of ' + ns.join(', '), 40000, p);
    },
    cond: async () => (await call(p, '/api/ledger?group=' + g)).body.conductor,
    chat: async () => (await call(p, '/api/chat?group=' + g + '&slug=conductor')).body,
    ask: () => readJson(path.join(groupDir(g, h), 'ask', 'conductor.json')) || {},
    send: (text, extra = {}) => call(p, '/api/chat/send', { method: 'POST', body: { group: g, slug: 'conductor', text, ...extra } }),
    on: (on, extra = {}) => call(p, '/api/conductor', { method: 'POST', body: { group: g, on, ...extra } }),
    queue: () => path.join(groupDir(g, h), 'conductor-queue.jsonl'),
    sending: () => path.join(groupDir(g, h), 'conductor-sending.jsonl'),
    idle: async () => until(async () => { const c = await w.chat(); return c.live && !c.busy; }, 'an idle open chat of ' + g),
    end: async () => {
      for (const s of relaySocks(h, p, g)) await killRelay(s);
      await until(async () => !(await w.chat()).live, 'the end of the chat of ' + g);
    },
    batches: (n) => w.users().filter((u) => u.includes('PR #' + n + ' merged')),
  };
  return w;
};

/**
 * The lead chat slot `slug` (default `lead`) of the `<g>-api` repo of the world `w` (conductor plan 3b, 3f). Its fake
 * claude folder is named after the repo folder (the cwd of a lead chat is the repo root), so all slots share one
 * folder: its log, its markers and its session count. send() names no slot (the server's default).
 */
const leadOf = (w, { h = home, p = port, slug = 'lead' } = {}) => {
  const cdir = path.join(claudeDir, w.api);
  mkdirSync(cdir, { recursive: true });
  const log = () => (existsSync(path.join(cdir, 'log.jsonl')) ? readFileSync(path.join(cdir, 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)) : []);
  const l = {
    cdir, log,
    root: path.join(tmp, 'repos', w.api),
    starts: () => log().filter((x) => x.start),
    users: () => log().filter((x) => x.user != null).map((x) => x.user),
    mark: (name, on = true) => { if (on) writeFileSync(path.join(cdir, name), ''); else rmSync(path.join(cdir, name), { force: true }); },
    send: (text, extra = {}, at = p) => call(at, '/api/lead/send', { method: 'POST', body: { project: w.api, text, ...extra } }),
    chat: async () => (await call(p, '/api/chat?lead=' + w.api + '&slug=' + slug)).body,
    idle: () => until(async () => { const c = await l.chat(); return c.live && !c.busy && !(c.waits || []).length; }, 'an idle ' + slug + ' chat of ' + w.api),
    file: () => path.join(h, '.claude', 'pipeline-dashboard', 'state', w.api, 'lead', 'ask', slug + '.json'),
    state: () => readJson(l.file()) || {},
    events: async (type) => (await call(p, '/api/events?project=' + w.api + '&limit=1000')).body.events.filter((e) => e.type === type),
    end: async () => {
      for (const s of relaySocks(h, p, null, 'lead:' + w.api)) await killRelay(s);
      await until(async () => !(await l.chat()).live, 'the end of the ' + slug + ' chat of ' + w.api);
    },
  };
  return l;
};
before(async () => {
  tmp = testTmpDir('conductor-test-');
  bin = path.join(tmp, 'bin');
  ghDir = path.join(tmp, 'gh');
  claudeDir = path.join(tmp, 'claude');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(bin, 'code'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  home = newHome('home');
  port = await freePort();
  server = await startServer(envFor(home, port));
  // the first tick takes the watcher lock: the main server owns the conductors from the start
  await holdLock();
});

after(async () => {
  for (const c of servers) await stop(c);
  // chats outlive the server on purpose (chat-relay.mjs): end the relays this file left, through their sockets, all at once
  const dirs = [];
  for (const h of homes) {
    const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
    for (const p of existsSync(d) ? readdirSync(d) : []) dirs.push(path.join(d, p));
  }
  await endRelays(chatSocks(dirs), 3000);
  if (tmp) rmSync(tmp, RM_RETRY);
});

// each test removes its projects and ends their chats: a project left in the registry makes every later tick slower (issue #69)
afterEach(async () => { await cleanupTest(); });
const dashAt = (p, ...args) => new Promise((resolve) => {
  execFile(process.execPath, [DASH, '--port', String(p), ...args], { env: { ...process.env, DASH_PORT: '' } },
    (e, stdout, stderr) => resolve({ code: e ? e.code : 0, stdout, stderr }));
});
const dash = (...args) => dashAt(port, ...args);
// the lead chat slots of the world `w`, and an end for all of them (the relays of all slots have the meta `lead:<project>`)
const slotsOf = (w) => ['lead', 'lead-2', 'lead-3'].map((slug) => leadOf(w, { slug }));
const endSlots = async (w, ls) => {
  for (const s of relaySocks(home, port, null, 'lead:' + w.api)) await killRelay(s);
  for (const l of ls) await until(async () => !(await l.chat()).live, 'the end of a lead slot of ' + w.api);
};
// the first line of a refresh, as server.mjs INTRO_CHANGED writes it
const REFRESH = 'The dashboard changed your rules. These rules replace the rules you got before; follow them from now on:\n';
// removes `introHash` from a chat state file, as in a session that started before plan 3e
const dropHash = (f) => { const a = readJson(f); delete a.introHash; writeFileSync(f, JSON.stringify(a)); };
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test' };
// a pipeline repo with one commit and plans; wt(slug) makes the run worktree of a plan where worktreeOf() looks for it
const mpRepo = (name, slugs) => {
  const root = path.join(tmp, 'repos', name);
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), 'BASE_BRANCH="main"\nexit 0\n');
  for (const s of slugs) writeFileSync(path.join(root, '.plans', s + '.md'), '# Plan: ' + s + '\n\n- **Base**: main\n\n## Goal\n\nx\n');
  const g = (...a) => execFileSync('git', ['-C', root, ...a], { env: GIT_ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'start');
  return { root, wt: (slug) => {
    const wt = path.join(tmp, 'repos', 'worktrees', name, slug);
    g('worktree', 'add', '-q', '-b', 'auto/' + slug, wt);
    // the session of the run: a plan chat continues it (the transcript folder of claude for the worktree)
    const t = path.join(home, '.claude', 'projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(t, { recursive: true });
    writeFileSync(path.join(t, 'run-1.jsonl'), '');
  } };
};
const two = (n) => String(n).padStart(2, '0');
/** The local time `YYYY-MM-DD HH:MM` of the Date `d`. */
const fmt = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
/** Tomorrow at `h`:00, local time. A test never waits for a real deadline. */
const tomorrow = (h) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return fmt(d); };
/** `min` minutes ago, local time (cut to the minute, so at least `min` minutes ago). */
const ago = (min) => fmt(new Date(Date.now() - min * 60000));
/** A plan of the sprint `sprint` with the ticket `#<n>` and the Base line `base` (default main; a sprint plan of a world with `origin` passes `sprint/<name>`). */
const sprintPlan = (sprint, n, base = 'main') => '# Plan: x\n\n- **Base**: ' + base + '\n- **Tickets**: #' + n + '\n' + (sprint ? '- **Sprint**: ' + sprint + '\n' : '') + '\n## Goal\n\nx\n';
/** The text of a sprint file, written by hand (as the owner does with ✎ Edit). */
const sprintFileText = ({ status = 'active', priority = 1, deadline = tomorrow(18), ee = 'waits', tickets = ['#41 Language'], checkpoints = [] } = {}) =>
  ['# Sprint', '', '- **Status**: ' + status, '- **Priority**: ' + priority, '- **Deadline**: ' + deadline, '- **Everything else**: ' + ee, '',
    '## Goal', '', 'Demo', '', '## Tickets', '', ...tickets.map((t, i) => (i + 1) + '. ' + t), '',
    '## Checkpoints', '', ...checkpoints.map((c) => '- ' + c), '', '## Holds', '', '## Cut rule', ''].join('\n');
const sprintsOf = (g, h = home) => path.join(groupDir(g, h), 'sprints');
const writeSprint = (g, name, text, h = home) => { mkdirSync(sprintsOf(g, h), { recursive: true }); writeFileSync(path.join(sprintsOf(g, h), name + '.md'), text); };
const groupEvents = async (p, g) => (await call(p, '/api/events?group=' + g + '&limit=1000')).body.events || [];
const countId = (evs, type, id) => evs.filter((e) => e.type === type && e.id === id).length;
const ledgerSprint = async (p, g, name) => ((await call(p, '/api/ledger?group=' + g)).body.sprints || []).find((s) => s.name === name);
const setStatus = (p, g, name, status) => call(p, '/api/sprint/status', { method: 'POST', body: { group: g, name, status } });
const BOARD_FIELDS = { fields: [
  { id: 'F1', name: 'Title', type: 'ProjectV2Field' },
  { id: 'F2', name: 'Status', type: 'ProjectV2SingleSelectField', options: [{ id: 'b', name: 'Backlog' }, { id: 'r', name: 'Ready' }, { id: 'd', name: 'Done' }] },
], totalCount: 2 };
const boardIssue = (repo, number, title, extra = {}) => ({ id: 'I' + number, title, ...extra, content: { type: 'Issue', number, repository: repo, title, url: 'https://github.com/' + repo + '/issues/' + number, body: '' } });
/** Writes the board answers of the world `w`: the three columns, and three issues and one PR in the column. */
const boardFixtures = (w, fields = BOARD_FIELDS) => {
  const d = path.join(ghDir, w.api);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'field-list.json'), JSON.stringify(fields));
  const items = [
    boardIssue('example/' + w.api, 41, 'Language support', { status: 'Ready', priority: 'P1', size: 'M' }),
    boardIssue('example/' + w.web, 42, 'Language picker', { status: 'Ready', priority: 'P2' }),
    boardIssue('example/other-lib', 7, 'Parser fix', { status: 'Ready' }),
    { id: 'P43', title: 'A pull request', status: 'Ready', content: { type: 'PullRequest', number: 43, repository: 'example/' + w.api, title: 'A pull request' } },
  ];
  writeFileSync(path.join(d, 'item-list.json'), JSON.stringify({ items, totalCount: items.length }));
};
/** The board calls of the fake gh in the world `w` (each one its argument list). */
const boardLog = (w) => {
  const f = path.join(ghDir, w.api, 'board-log.jsonl');
  return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const itemCalls = (w) => boardLog(w).filter((a) => a[1] === 'item-list');
const boardLines = (w, alsoIn41 = '') => [
  '  example/' + w.api + '#41 Language support [P1 · M] @' + w.api + alsoIn41,
  '  example/' + w.web + '#42 Language picker [P2] @' + w.web,
  '  example/other-lib#7 Parser fix — not a repo of this group',
];

export { assert, spawn, execFile, execFileSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, realpathSync, readdirSync, unlinkSync, watch, renameSync, utimesSync, statSync, chmodSync, net, http, os, path, fileURLToPath, CONDUCTOR_SLUG, FRESH_AT_DEFAULT, MESSAGE_MAX, SAVE_NOTES_TEXT, LEAD_SLUG, LEAD_SLUGS, leadSlug, conductorSettings, validBoard, needsFresh, eventLine, poAnswerNote, batchText, introText, runTimesText, leadIntroText, createdTickets, openedTickets, openedText, changedParents, TICKETS_LINE, PARENT_LINE, ownerDecisions, ownerQuestions, readLines, moveLines, noteEdit, writeIfUnchanged, addNote, noteRecover, conductorSkips, upgradeLine, contractsLine, poQuestions, parsePoQuestion, PO_BULLET_MAX, at, merged, memIo, jl, APP, SCRIPT, DASH, DASH_REPO, DASH_RULE, sleep, WAIT_MS, TICK, freePort, tmp, bin, ghDir, claudeDir, home, port, server, servers, homes, testProjects, killedSocks, envFor, startServer, stop, until, tick, ticks, settle, holdLock, CHILD_MS, quiet, restartMain, newHome, register, prRow, setPrs, call, groupDir, readJson, lineCount, relaySocks, killRelay, ownerMetas, cleanupTest, world, leadOf, dashAt, dash, slotsOf, endSlots, REFRESH, dropHash, GIT_ENV, mpRepo, two, fmt, tomorrow, ago, sprintPlan, sprintFileText, sprintsOf, writeSprint, groupEvents, countId, ledgerSprint, setStatus, BOARD_FIELDS, boardIssue, boardFixtures, boardLog, itemCalls, boardLines };
