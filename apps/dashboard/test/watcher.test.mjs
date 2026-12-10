// End-to-end tests of the dashboard's event watcher (apps/dashboard/server.mjs, "event watcher").
// Every server runs with a throwaway HOME, throwaway repos, a fake gh, a fake claude and a fake
// notifier, so GitHub, the real registry and real notifications are never touched.
//
//   node --test apps/dashboard/test/watcher.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync,
  utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync,
} from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { jumpSlug, planStamp } from '../contracts-jump.mjs';
import { templatesHash } from '../../../skills/bootstrap-project/scripts/render.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the most a test waits for a server or a state: a busy machine (several runs of npm test at once) can take
// more than 15 s; a wait ends as soon as its condition is true, so a passing test does not wait longer
const WAIT_MS = 60000;
const TICK = 300;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// a stand-in for gh: answers per repo (the folder name of its cwd) from files in FAKE_GH_DIR/<repo>/
//   list.json      the PR list (also the sort=updated list when there is no updated.json)
//   updated.json   the sort=updated list, in pages of 100
//   pr-<n>.json    one PR (merged_at, baseRefName, headRefName)
//   fail-list, fail-pr-<n>, fail-merge   that call fails with the file's text
//   fail-open-list only the open-PR list (`pulls?state=open`) fails with the file's text
//   delay-pr-<n>   the single-PR call answers after that many milliseconds
//   issues.json    the needs-triage issue list, as the TRIAGE_JQ output { full, items } (default: none)
//   fail-issues    the issues call fails with the file's text
//   comments-<n>.json   the comment rows of issue n, in the QUESTION_JQ shape (one JSON line each; default: none)
//   raw-comments-<n>    the exact output of the comments call of issue n
//   fail-comments-<n>   the comments call of issue n fails with the file's text
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const dir = path.join(process.env.FAKE_GH_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
fs.appendFileSync(path.join(dir, 'calls.log'), a.join(' ') + '\\n');
const f = (n) => path.join(dir, n);
const read = (n, d) => fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8') : d;
const fail = (n) => { process.stderr.write(read(n, 'failed') + '\\n'); process.exit(1); };
if (a[0] === 'api' && /\\/pulls\\?/.test(a[1])) {
  if (fs.existsSync(f('fail-list'))) fail('fail-list');
  if (/state=open/.test(a[1]) && fs.existsSync(f('fail-open-list'))) fail('fail-open-list');
  const upd = /sort=updated/.test(a[1]) && fs.existsSync(f('updated.json'));
  const rows = JSON.parse(read(upd ? 'updated.json' : 'list.json', '[]'));
  const page = +((a[1].match(/[?&]page=(\\d+)/) || [])[1] || 1);
  process.stdout.write(JSON.stringify(rows.slice((page - 1) * 100, page * 100)));
} else if (a[0] === 'api' && /\\/pulls\\/\\d+$/.test(a[1])) {
  const n = a[1].match(/(\\d+)$/)[1];
  if (fs.existsSync(f('fail-pr-' + n))) fail('fail-pr-' + n);
  if (fs.existsSync(f('delay-pr-' + n))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, +read('delay-pr-' + n, '0'));
  process.stdout.write(read('pr-' + n + '.json', JSON.stringify({ merged_at: null, baseRefName: 'main', headRefName: 'auto/x' })));
} else if (a[0] === 'pr' && a[1] === 'merge') {
  if (fs.existsSync(f('fail-merge'))) fail('fail-merge');
} else if (a[0] === 'api' && /\\/issues\\?/.test(a[1])) {
  if (fs.existsSync(f('fail-issues'))) fail('fail-issues');
  process.stdout.write(read('issues.json', '{"full":false,"items":[]}'));
} else if (a[0] === 'api' && /\\/issues\\/\\d+\\/comments\\?/.test(a[1])) {
  const n = a[1].match(/\\/issues\\/(\\d+)\\//)[1];
  if (fs.existsSync(f('fail-comments-' + n))) fail('fail-comments-' + n);
  if (fs.existsSync(f('raw-comments-' + n))) process.stdout.write(read('raw-comments-' + n, ''));
  else process.stdout.write(JSON.parse(read('comments-' + n + '.json', '[]')).map((r) => JSON.stringify(r) + '\\n').join(''));
} else process.stdout.write('{}');
`;
// a stand-in for claude in stream-json mode: a message starts a turn that ends only on an interrupt.
// A message "ask <tool> [<command>]" also asks for permission: request id req-<tool>-<n>, input.command = <command>
// (default git status).
// the fake claude below ends when this test process ends (a cut-off run leaves no relay running)
process.env.FAKE_OWNER_PID = String(process.pid);
const FAKE_CLAUDE = `#!/usr/bin/env node
// a run that stops before after() leaves its relays: end with the test process that started this fake
if (process.env.FAKE_OWNER_PID) setInterval(() => { try { process.kill(+process.env.FAKE_OWNER_PID, 0); } catch { process.exit(0); } }, 2000).unref();
require('fs').appendFileSync(require('path').join(process.env.FAKE_GH_DIR, 'claude-calls.log'), process.argv.slice(2).join(' ') + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
let held = false, buf = '', asks = 0;
const ask = (j) => {
  const c = j.message && j.message.content;
  const t = Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).pop() : typeof c === 'string' ? c : '';
  const m = /^ask (\\S+)(?: ([\\s\\S]*))?$/.exec(t || '');
  if (!m) return;
  out({ type: 'control_request', request_id: 'req-' + m[1] + '-' + (++asks),
    request: { subtype: 'can_use_tool', tool_name: m[1], input: { command: m[2] || 'git status', file_path: m[2] || '/tmp/x/a.txt' } } });
};
const handle = (j) => {
  if (j.type === 'control_request') {
    if (j.request.subtype === 'interrupt' && held) { held = false; out({ type: 'result', subtype: 'error_during_execution', is_error: true, session_id: 'ses-w' }); }
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id,
      response: j.request.subtype === 'get_context_usage' ? { totalTokens: 1, maxTokens: 200000 } : {} } });
  }
  if (j.type === 'user') { held = true; out({ type: 'stream_event', session_id: 'ses-w', parent_tool_use_id: null, event: { type: 'message_start' } }); ask(j); }
};
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) handle(JSON.parse(l)); } });
process.stdin.on('end', () => process.exit(0));
`;
const MODES = { modes: [
  { id: 'verify', flag: '--stop-at-verify', label: 'stop at verify' },
  { id: 'pr', flag: '--to-pr', label: 'to PR' },
] };
const PIPE_SCRIPT = `case "$1" in\n  --describe) echo '${JSON.stringify(MODES)}'; exit 0 ;;\nesac\necho "$*" >> "$(dirname "$0")/args.log"\n`;
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test' };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: GIT_ENV, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

let tmp, bin, ghDir, home, port, qaPort, server, notifyLog;
const extraServers = [];

const envFor = (h, p, q, extra = {}) => ({
  ...process.env, HOME: h, DASH_PORT: String(p), QA_REPORTS_PORT: String(q), QA_HOME: '',
  CLAUDE_TMP: path.join(tmp, 'claude-tmp'), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', SCOUT_NO_NOTIFY: '1',
  PATH: bin + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, DASH_WATCH_MS: String(TICK),
  // no watcher or queue timer: each test asks for its ticks (tick(), ticks(), settle())
  DASH_TEST_TICK: '1',
  DASH_NO_NOTIFY: '1', DASH_NOTIFIER: '', CODE_LOG: path.join(tmp, 'code.log'),
  // each test reads the files it just wrote; the result cache has its own test
  DASH_STATE_CACHE_MS: '0',
  // the launch gate reads a made-up machine (calm unless a test changes it), with no gap and a check per tick
  DASH_LOAD_FILE: path.join(tmp, 'load.json'), DASH_LAUNCH_GAP_MS: '0', DASH_QUEUE_MS: String(TICK), ...extra,
});
// starts a server and waits until it answers; out() is what it printed
const startServer = async (env, script = SCRIPT) => {
  const child = spawn(process.execPath, [script], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stdout.on('data', (c) => (text += c));
  child.stderr.on('data', (c) => (text += c));
  child.out = () => text;
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error('server exited: ' + text);
    try { if ((await fetch(`http://127.0.0.1:${env.DASH_PORT}/api/state`)).ok) return child; } catch {}
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error('server never came up: ' + text);
};
const stop = async (child) => {
  // a killed child has a signalCode and no exitCode: it is stopped already, and its exit event is gone
  if (!child || child.exitCode != null || child.signalCode != null) return;
  child.kill('SIGKILL');
  await new Promise((r) => child.once('exit', r));
};
const mainEnv = () => envFor(home, port, qaPort, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: notifyLog });

const until = async (fn, what, ms = WAIT_MS) => {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(150);
  }
  throw new Error('timed out waiting for ' + what + (last instanceof Error ? ': ' + last.message : ''));
};
// ---- ticks on demand (DASH_TEST_TICK): the server runs a watcher tick and a queue check only when a test asks ----
/** Asks the server on port p for one whole watcher tick and queue check. Gives { tick, ran }. */
const tick = async (p = port) => {
  const r = await fetch(`http://127.0.0.1:${p}/api/test/tick`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 200, 'test tick on port ' + p);
  return r.json();
};
/** Asks for n ticks, one after another. It lets no time pass: a check that needs real time sleeps first. */
const ticks = async (n, p = port) => { for (let i = 0; i < n; i++) await tick(p); };
/** Like until(), with one tick on port p before each check: waits for watcher work. */
const settle = async (fn, what, ms = WAIT_MS, p = port) => {
  const deadline = Date.now() + ms;
  let last, asked = 0;
  while (Date.now() < deadline) {
    await tick(p);
    asked += 1;
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(100);
  }
  throw new Error('timed out waiting for ' + what + ' (ticks asked: ' + asked + ')' + (last instanceof Error ? ': ' + last.message : ''));
};
// a launch (caffeinate bash) and a notification run in child processes: their log lines come after the tick answers
const CHILD_MS = 1500;
/** Waits for the child processes of the last tick, before a check that something did not happen in their logs. */
const quiet = () => sleep(CHILD_MS);

// ---- worlds: repos, registry, fake PRs ----
const regFile = (h = home) => path.join(h, '.claude', 'pipeline-projects.json');
const registry = (h = home) => { try { return JSON.parse(readFileSync(regFile(h), 'utf8')).projects; } catch { return []; } };
const register = (entries, h = home) => writeFileSync(regFile(h), JSON.stringify({ projects: [...registry(h), ...entries] }));
const unregister = (names, h = home) => writeFileSync(regFile(h), JSON.stringify({ projects: registry(h).filter((e) => !names.includes(e.name)) }));
const ghData = (name) => { const d = path.join(ghDir, name); mkdirSync(d, { recursive: true }); return d; };
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const prRow = (n, state, extra = {}) => ({
  number: n, state, isDraft: false, title: 'PR ' + n, url: 'https://example.test/pull/' + n,
  headRefName: 'auto/pr-' + n, headRefOid: 'a'.repeat(40), baseRefName: 'main', baseRefOid: 'b'.repeat(40),
  mergedAt: state === 'MERGED' ? new Date().toISOString() : null, createdAt: ago(86400000), updatedAt: new Date().toISOString(), ...extra,
});
// writes the PR list of a repo and one pr-<n>.json per row
const setPrs = (name, rows, file = 'list.json') => {
  const d = ghData(name);
  writeFileSync(path.join(d, file), JSON.stringify(rows));
  for (const r of rows) writeFileSync(path.join(d, 'pr-' + r.number + '.json'),
    JSON.stringify({ merged_at: r.mergedAt, baseRefName: r.baseRefName, headRefName: r.headRefName }));
};
const planText = (waits, body = 'Do the thing.') =>
  '# Plan: test\n\n- **Base**: main\n' + waits.map((w) => '- **Waits for**: ' + w + '\n').join('') + '\n## Goal\n\n' + body + '\n';
// a repo folder with plans; a pipeline repo gets the auto-pipeline.sh that logs its arguments
const makeRepo = (name, { plans = {}, pipeline = true, script = PIPE_SCRIPT } = {}) => {
  const root = path.join(tmp, name);
  mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
  for (const [slug, text] of Object.entries(plans)) writeFileSync(path.join(root, '.plans', slug + '.md'), text);
  if (pipeline) {
    mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), script);
  }
  ghData(name);
  return root;
};
// makes `root` a git repo whose origin is the made-up GitHub repo example/<name> (never fetched)
const gitRemote = (root, name) => {
  git(root, 'init', '-q');
  git(root, 'remote', 'add', 'origin', 'https://github.com/example/' + name + '.git');
};
const argsOf = (root) => { const f = path.join(root, '.claude', 'scripts', 'args.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : []; };
const report = (root, slug, status) =>
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), '# Auto-run: ' + slug + '\n\n## Status: ' + status + '\n');
const stateDir = (name, h = home) => path.join(h, '.claude', 'pipeline-dashboard', 'state', name);
const watchJson = (name, h = home) => { try { return JSON.parse(readFileSync(path.join(stateDir(name, h), 'watch.json'), 'utf8')); } catch { return null; } };
// the watcher has seen the project and read its PR list once
const seen = (name, h = home, p = port) => settle(() => watchJson(name, h)?.prs, 'the first tick of ' + name, WAIT_MS, p);
const events = async (name, p = port) => (await (await fetch(`http://127.0.0.1:${p}/api/events?project=${name}&limit=1000`)).json()).events;
const ofType = (list, type) => list.filter((e) => e.type === type);
const plan = async (name, slug, p = port) =>
  (await (await fetch(`http://127.0.0.1:${p}/api/state`)).json()).find((x) => x.name === name).plans.find((x) => x.slug === slug);
const notes = () => (existsSync(notifyLog) ? readFileSync(notifyLog, 'utf8').trim().split('\n').filter(Boolean) : []);
const postTo = (srv, p, data) => fetch(`http://127.0.0.1:${srv}${p}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
}).then((r) => r.json());
const post = (p, data) => postTo(port, p, data);
// the launch gate: a made-up machine load and the cap of runs (each test that changes them puts them back)
const CALM = { load: 1, cores: 8, memFree: 80 };
const setLoad = (o) => writeFileSync(path.join(tmp, 'load.json'), JSON.stringify(o));
const setCap = async (n, p = port) => assert.deepEqual(await postTo(p, '/api/launch-gate', { maxRuns: n }), { ok: true, maxRuns: n });
const gateInfo = async (p = port) => (await fetch(`http://127.0.0.1:${p}/api/launch-gate`)).json();
// the runs that the projects of earlier tests still count: a cap test adds its own runs on top
const runningNow = async (p = port) => (await gateInfo(p)).gate.running;
const queueDir = (h = home) => path.join(h, '.claude', 'pipeline-dashboard', 'launch-queue');
const itemPath = (name, slug, h = home) => path.join(queueDir(h), name, slug + '.json');
const readItemFile = (name, slug, h = home) => JSON.parse(readFileSync(itemPath(name, slug, h), 'utf8'));
// every queue test ends with an empty line, the calm load and the default cap
const resetGate = async () => { rmSync(queueDir(), { recursive: true, force: true }); setLoad(CALM); await setCap(6); };
// a PO question's comments are read again after QUESTION_TTL = 5 watcher ticks (server.mjs): a second read waits this long
const QUESTION_MS = 5 * TICK + 200;
/** Stops the main server, starts it again on the same port, and asks one tick, so it holds the watcher lock again. */
const restartMain = async () => {
  await stop(server);
  server = await startServer(mainEnv());
  await tick();
};

before(async () => {
  tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-watch-test-')));
  bin = path.join(tmp, 'bin');
  ghDir = path.join(tmp, 'gh');
  home = path.join(tmp, 'home');
  notifyLog = path.join(tmp, 'notify.log');
  mkdirSync(bin, { recursive: true });
  mkdirSync(path.join(home, '.claude'), { recursive: true });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(bin, 'notifier'), '#!/bin/sh\necho "$*" >> "$NOTIFY_LOG"\n', { mode: 0o755 });
  // a stand-in for VS Code's code: it only logs what it would open
  writeFileSync(path.join(bin, 'code'), '#!/bin/sh\necho "$*" >> "$CODE_LOG"\n', { mode: 0o755 });
  register([]);
  setLoad(CALM);
  port = await freePort();
  qaPort = await freePort();
  server = await startServer(mainEnv());
  await tick();   // the main server holds the watcher lock from the start
});

after(async () => {
  await stop(server);
  for (const c of extraServers) await stop(c);
  // chats outlive the server on purpose (chat-relay.mjs): end the ones this run left, by their socket path
  // (all ports: the ask tests also chat on a second and a third server)
  const chatsRoot = path.join(home, '.claude', 'pipeline-dashboard', 'chats');
  for (const d of existsSync(chatsRoot) ? readdirSync(chatsRoot) : []) {
    const chatDir = path.join(chatsRoot, d);
    for (const f of existsSync(chatDir) ? readdirSync(chatDir) : []) {
      try { execFileSync('pkill', ['-f', JSON.parse(readFileSync(path.join(chatDir, f), 'utf8')).sock]); } catch {}
    }
  }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

test('a merge starts the waiting plan once, in PR mode; an example in the body never starts a plan', async () => {
  setPrs('api1', [prRow(7, 'OPEN')]);
  const api = makeRepo('api1', { pipeline: false });
  const web = makeRepo('web1', { plans: {
    waiting: planText(['api1 PR #7 merged']),
    'body-example': planText([], '```\n- **Waits for**: api1 PR #7 merged\n```'),
  } });
  register([{ name: 'api1', root: api }, { name: 'web1', root: web }]);
  assert.deepEqual((await plan('web1', 'waiting')).waits, [{ text: 'api1 PR #7 merged', met: false, error: null }]);
  assert.equal((await plan('web1', 'body-example')).waits, null, 'a line under ## Goal is not a condition');
  await seen('api1');
  await seen('web1');
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'nothing starts before the merge');
  assert.deepEqual((await plan('web1', 'waiting')).waits, [{ text: 'api1 PR #7 merged', met: false, error: null }]);

  setPrs('api1', [prRow(7, 'MERGED')]);
  const lines = await settle(() => argsOf(web).length && argsOf(web), 'the launch', 5000);
  assert.deepEqual(lines, ['--to-pr waiting.md']);
  const apiEv = await settle(async () => ofType(await events('api1'), 'pr-merged').length && await events('api1'), 'the pr-merged event');
  assert.equal(ofType(apiEv, 'pr-merged')[0].number, 7);
  assert.equal(ofType(apiEv, 'pr-merged')[0].base, 'main');
  const webEv = await events('web1');
  assert.deepEqual(ofType(webEv, 'wait-met').map((e) => [e.slug, e.conditions]), [['waiting', ['api1 PR #7 merged']]]);
  assert.deepEqual(ofType(webEv, 'auto-launch').map((e) => [e.slug, e.mode]), [['waiting', 'pr']]);
  assert.deepEqual(webEv.filter((e) => ['wait-met', 'auto-launch'].includes(e.type)).map((e) => e.type), ['wait-met', 'auto-launch'], 'oldest first');
  await until(() => notes().some((l) => l.includes('-title web1 · started -subtitle ') && l.includes('-message Started by the plans watcher -open')
    && l.includes('?sel=web1%2Fwaiting')), 'the Started notification');
  await ticks(3);
  await quiet();
  assert.equal(notes().filter((l) => l.includes('-message Started by the plans watcher')).length, 1, 'one Started notification');
  assert.deepEqual(argsOf(web), ['--to-pr waiting.md'], 'started once');
  assert.equal((await plan('web1', 'waiting')).waits, null, 'a started plan waits no more');
  assert.equal((await plan('web1', 'body-example')).waits, null);
});

test('an old PR and a reused branch: each merge and close is one event, and a wait on the old PR starts', async () => {
  setPrs('api3', [prRow(8, 'OPEN', { headRefName: 'feature/reuse' }), prRow(11, 'OPEN', { headRefName: 'feature/reuse' })]);
  const api = makeRepo('api3', { pipeline: false });
  const web = makeRepo('web3', { plans: { 'old-pr': planText(['api3 PR #2 merged']) } });
  register([{ name: 'api3', root: api }, { name: 'web3', root: web }]);
  await seen('api3');
  setPrs('api3', [prRow(2, 'MERGED', { createdAt: ago(90 * 86400000) }), prRow(11, 'MERGED', { headRefName: 'feature/reuse' }),
    prRow(8, 'CLOSED', { headRefName: 'feature/reuse' })], 'updated.json');
  const ev = await settle(async () => { const e = await events('api3'); return e.length >= 3 && e; }, 'three PR events');
  assert.deepEqual(ofType(ev, 'pr-merged').map((e) => e.number).sort((a, b) => a - b), [2, 11]);
  assert.deepEqual(ofType(ev, 'pr-closed').map((e) => e.number), [8]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr old-pr.md']);
  await ticks(2);
  assert.equal((await events('api3')).length, 3, 'no event twice');
  unregister(['api3', 'web3']);
});

test('more than one page of updates: a merge on page 2 is seen, and one on both pages makes one event', async () => {
  setPrs('api4', []);
  const api = makeRepo('api4', { pipeline: false });
  register([{ name: 'api4', root: api }]);
  await seen('api4');
  const rows = Array.from({ length: 150 }, (_, i) => prRow(1000 + i, 'OPEN'));
  rows[130] = prRow(1130, 'MERGED');
  rows[5] = { ...rows[130] };   // updated during the read: on page 1 and on page 2
  rows[140] = prRow(1140, 'MERGED');   // only on page 2
  writeFileSync(path.join(ghData('api4'), 'updated.json'), JSON.stringify(rows));
  const ev = await settle(async () => { const e = ofType(await events('api4'), 'pr-merged'); return e.length >= 2 && e; }, 'the pr-merged events');
  await ticks(2);
  assert.deepEqual(ofType(await events('api4'), 'pr-merged').map((e) => e.number).sort(), [1130, 1140], 'page 2 is read; one event per PR');
  for (const e of ev) assert.match(e.pull, /^Not pulled: .* is not a git repository\.$/, 'one pull per merged PR');
  assert.match(readFileSync(path.join(ghData('api4'), 'calls.log'), 'utf8'), /sort=updated.*page=2/);
  unregister(['api4']);
});

test('gh errors: redacted everywhere and no notification; a config error notifies once', async () => {
  const api = makeRepo('api5', { pipeline: false });
  setPrs('api5', [prRow(3, 'OPEN')]);
  writeFileSync(path.join(ghData('api5'), 'fail-pr-3'), 'HTTP 401 https://api.example.test/x?token=abc');
  const web = makeRepo('web5', { plans: { 'gh-down': planText(['api5 PR #3 merged']), 'no-such': planText(['nope PR #1 merged']) } });
  register([{ name: 'api5', root: api }, { name: 'web5', root: web }]);
  const p = await settle(async () => { const x = await plan('web5', 'gh-down'); return x.waits[0].error && x; }, 'the gh error');
  assert.match(p.waits[0].error, /HTTP 401/);
  assert.doesNotMatch(JSON.stringify(p.waits), /abc/);
  const ev = await settle(async () => { const e = await events('web5'); return ofType(e, 'wait-error').length >= 2 && e; }, 'two wait-error events');
  assert.doesNotMatch(JSON.stringify(ev), /abc/);
  assert.deepEqual(ofType(ev, 'wait-error').find((e) => e.slug === 'no-such').reason, 'unknown project');
  await settle(() => notes().some((l) => l.includes('-title web5 · cannot start by itself -subtitle ') && l.includes('-message unknown project')
    && l.includes('?sel=web5%2Fno-such')), 'the config error notification');
  await ticks(3);
  await quiet();
  assert.equal(notes().filter((l) => l.includes('no-such')).length, 1, 'notified once');
  assert.equal(notes().filter((l) => l.includes('gh-down')).length, 0, 'a passing gh error does not notify');
  unlinkSync(path.join(ghData('api5'), 'fail-pr-3'));
  await settle(async () => (await plan('web5', 'gh-down')).waits[0].error === null, 'the error to go');
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api5', 'web5']);
});

test('a failed auto-start is reported with redacted text and a notification, and is not retried', async () => {
  const api = makeRepo('api7', { pipeline: false });
  setPrs('api7', [prRow(1, 'MERGED')]);
  const script = PIPE_SCRIPT.replace(/\n$/, '') + `\necho "SKIP: skipped.md is not on origin/main https://x.test/?token=abc ${'x'.repeat(2000)}"\nexit 0\n`;
  const web = makeRepo('web7', { plans: { skipped: planText(['api7 PR #1 merged']) }, script });
  register([{ name: 'api7', root: api }, { name: 'web7', root: web }]);
  const ev = await settle(async () => { const e = await events('web7'); return ofType(e, 'auto-launch-failed').length && e; }, 'auto-launch-failed');
  const failed = ofType(ev, 'auto-launch-failed')[0];
  assert.match(failed.output, /^SKIP: skipped\.md is not on origin\/main/);
  assert.doesNotMatch(failed.output, /abc/);
  assert.ok(failed.output.length <= 500);
  await settle(() => notes().some((l) => l.includes('-title web7 · did not start -subtitle ') && l.includes('-message SKIP: skipped.md is not on origin/main') && l.includes('%2Fskipped')), 'the notification');
  await ticks(3);
  await quiet();
  assert.equal(argsOf(web).length, 1, 'no second launch');
  assert.equal(ofType(await events('web7'), 'auto-launch').length, 1);
});

test('a plan parked, or its Waits for line removed, while the watcher checks it does not start', async () => {
  const api = makeRepo('api23', { pipeline: false });
  setPrs('api23', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  writeFileSync(path.join(ghData('api23'), 'delay-pr-1'), '1500');
  writeFileSync(path.join(ghData('api23'), 'delay-pr-2'), '1500');
  const web = makeRepo('web23', { plans: { 'park-me': planText(['api23 PR #1 merged']) } });
  const web2 = makeRepo('web23b', { plans: { 'unwait-me': planText(['api23 PR #2 merged']) } });
  register([{ name: 'api23', root: api }, { name: 'web23', root: web }, { name: 'web23b', root: web2 }]);
  const calls = () => { try { return readFileSync(path.join(ghData('api23'), 'calls.log'), 'utf8'); } catch { return ''; } };
  // while gh answers slowly, the owner parks the first plan and removes the line of the second (during the tick)
  const t = tick();
  await until(() => /pulls\/1 /.test(calls()), 'the check of PR #1 to start');
  mkdirSync(stateDir('web23'), { recursive: true });
  writeFileSync(path.join(stateDir('web23'), 'plan-meta.json'), JSON.stringify({ 'park-me': { status: 'parked', tags: [] } }));
  await until(() => /pulls\/2 /.test(calls()), 'the check of PR #2 to start');
  writeFileSync(path.join(web2, '.plans', 'unwait-me.md'), planText([]));
  await t;
  await ticks(1);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'the parked plan did not start');
  assert.deepEqual(argsOf(web2), [], 'the plan without its line did not start');
  unregister(['api23', 'web23', 'web23b']);
});

test('a parked plan never starts by itself', async () => {
  const api = makeRepo('api8', { pipeline: false });
  setPrs('api8', [prRow(1, 'MERGED')]);
  const web = makeRepo('web8', { plans: { parked: planText(['api8 PR #1 merged']) } });
  mkdirSync(stateDir('web8'), { recursive: true });
  writeFileSync(path.join(stateDir('web8'), 'plan-meta.json'), JSON.stringify({ parked: { status: 'parked', tags: [] } }));
  register([{ name: 'api8', root: api }, { name: 'web8', root: web }]);
  await settle(async () => ofType(await events('web8'), 'wait-met').length, 'wait-met');
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api8', 'web8']);
});

test('a parent plan with a met Waits for line never starts', async () => {
  try {
    const api = makeRepo('api30', { pipeline: false });
    setPrs('api30', [prRow(1, 'MERGED')]);
    const big = planText(['api30 PR #1 merged']).replace('# Plan: test\n', '# Plan: test\n\n> **Master plan.** No steps.\n');
    const web = makeRepo('web30', { plans: { big } });
    register([{ name: 'api30', root: api }, { name: 'web30', root: web }]);
    await settle(async () => ofType(await events('web30'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the parent plan did not start (#75)');
  } finally { unregister(['api30', 'web30']); }
});

test('a removed Waits for line: the plan waits no more', async () => {
  const api = makeRepo('api9', { pipeline: false });
  setPrs('api9', [prRow(1, 'OPEN')]);
  const web = makeRepo('web9', { plans: { gone: planText(['api9 PR #1 merged']) } });
  register([{ name: 'api9', root: api }, { name: 'web9', root: web }]);
  await seen('web9');
  assert.deepEqual((await plan('web9', 'gone')).waits, [{ text: 'api9 PR #1 merged', met: false, error: null }]);
  writeFileSync(path.join(web, '.plans', 'gone.md'), planText([]));
  assert.equal((await plan('web9', 'gone')).waits, null);
  unregister(['api9', 'web9']);
});

test('short names and plan … merged: waits for the PR on auto/<slug>; a short name two projects have is an error', async () => {
  const api = makeRepo('api10', { pipeline: false, plans: { 'other-slug': '# Plan: other\n' } });
  setPrs('api10', [prRow(4, 'OPEN', { headRefName: 'auto/other-slug' })]);
  const d1 = makeRepo('dup10a', { pipeline: false }), d2 = makeRepo('dup10b', { pipeline: false });
  const web = makeRepo('web10', { plans: { 'by-short': planText(['a10 plan other-slug merged']), 'by-dup': planText(['d10 plan x merged']) } });
  register([{ name: 'api10', root: api, short: 'a10' }, { name: 'dup10a', root: d1, short: 'd10' }, { name: 'dup10b', root: d2, short: 'd10' },
    { name: 'web10', root: web }]);
  const ev = await settle(async () => { const e = await events('web10'); return ofType(e, 'wait-error').length && e; }, 'wait-error');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]), [['by-dup', 'two projects have this short name']]);
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'waits while the PR is open');
  setPrs('api10', [prRow(4, 'MERGED', { headRefName: 'auto/other-slug' })]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr by-short.md']);
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), ['--to-pr by-short.md'], 'the short name two projects have never starts');
  unregister(['api10', 'dup10a', 'dup10b', 'web10']);
});

test('plan … merged with a slug that has no plan file and no PR is an error the owner must fix', async () => {
  const api = makeRepo('api10t', { pipeline: false });
  setPrs('api10t', [prRow(4, 'OPEN', { headRefName: 'auto/some-other' })]);
  const web = makeRepo('web10t', { plans: { typo: planText(['api10t plan no-such-slug merged']) } });
  register([{ name: 'api10t', root: api }, { name: 'web10t', root: web }]);
  const ev = await settle(async () => { const e = await events('web10t'); return ofType(e, 'wait-error').length && e; }, 'wait-error');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]), [['typo', 'unknown plan']]);
  await settle(() => notes().some((l) => l.includes(' · cannot start by itself -subtitle ') && l.includes('-message unknown plan') && l.includes('%2Ftypo')), 'the notification');
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api10t', 'web10t']);
});

test('the launch gate: a met plan waits while the cap of runs on the computer is full, across projects; a CLEANED report does not count', async () => {
  const api = makeRepo('api11', { pipeline: false });
  setPrs('api11', [prRow(1, 'MERGED')]);
  const other = makeRepo('a11', { plans: { r1: '# Plan: r1\n', r2: '# Plan: r2\n' } });
  const plans = { fifth: planText(['api11 PR #1 merged']), cleaned: '# Plan: cleaned\n', r3: '# Plan: r3\n', r4: '# Plan: r4\n' };
  const web = makeRepo('web11', { plans });
  for (const s of ['r1', 'r2']) report(other, s, 'RUNNING');
  for (const s of ['r3', 'r4']) report(web, s, 'RUNNING');
  report(web, 'cleaned', 'CLEANED — worktree removed');
  const base = await runningNow();
  try {
    // 2 runs in a11 and 2 in web11 fill the cap: only the sum of both projects closes the gate
    await setCap(base + 4);
    register([{ name: 'api11', root: api }, { name: 'a11', root: other }, { name: 'web11', root: web }]);
    await settle(async () => ofType(await events('web11'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'four runs run in two projects');
    assert.equal(await runningNow(), base + 4, 'the CLEANED report does not count');
    report(other, 'r2', 'PR OPEN — https://example.test/pr/1');
    const beforeStart = Date.now();
    assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr fifth.md']);
    // the watcher's start writes the last start too, so the line waits the gap after it
    const last = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'launch-last.json'), 'utf8')).at;
    assert.ok(last >= beforeStart, 'the auto-start wrote launch-last.json');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), ['--to-pr fifth.md'], 'started once');
  } finally {
    unregister(['api11', 'a11', 'web11']);
    await resetGate();
  }
});

test('a busy chat delays the start until the chat ends', async () => {
  const api = makeRepo('api12', { pipeline: false });
  setPrs('api12', [prRow(1, 'OPEN')]);
  const web = makeRepo('web12', { plans: { chatty: planText(['api12 PR #1 merged']) } });
  mkdirSync(path.join(stateDir('web12'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('web12'), 'ask', 'chatty.json'), JSON.stringify({ root: true }));
  register([{ name: 'api12', root: api }, { name: 'web12', root: web }]);
  await seen('web12');
  assert.deepEqual(await post('/api/chat/send', { project: 'web12', slug: 'chatty', text: 'hold on' }), { ok: true });
  await settle(async () => (await plan('web12', 'chatty')).chatting, 'the chat to be busy');
  setPrs('api12', [prRow(1, 'MERGED')]);
  await settle(async () => ofType(await events('web12'), 'wait-met').length, 'wait-met');
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'no start while the chat works');
  assert.deepEqual(await post('/api/chat/stop', { project: 'web12', slug: 'chatty' }), { ok: true });
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr chatty.md']);
  unregister(['api12', 'web12']);
});

// a project of plans whose chats are root chats (the chat file says root), for the permission ask tests
const askRepo = (name, slugs) => {
  const root = makeRepo(name, { pipeline: false, plans: Object.fromEntries(slugs.map((s) => [s, '# Plan: ' + s + '\n'])) });
  mkdirSync(path.join(stateDir(name), 'ask'), { recursive: true });
  for (const s of slugs) writeFileSync(path.join(stateDir(name), 'ask', s + '.json'), JSON.stringify({ root: true }));
  return root;
};
const chatState = async (name, slug, p = port) => (await fetch(`http://127.0.0.1:${p}/api/chat?project=${name}&slug=${slug}`)).json();
const chatFileOf = (name, slug) => path.join(stateDir(name), 'ask', slug + '.json');

test('a permission ask rings once, with the ask flags and its own group; AskUserQuestion rings without them; a restart does not ring it again', async () => {
  const root = askRepo('ask30', ['one', 'two']);
  register([{ name: 'ask30', root }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'ask30'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask30%2F' + slug));
  const asks = (id) => notes().filter((l) => l.includes('-group plans-ask-' + id));
  try {
    assert.deepEqual(await post('/api/chat/send', { project: 'ask30', slug: 'one', text: 'ask Bash' }), { ok: true });
    await until(() => lines('one').length === 1, 'the ask notification');
    const l = lines('one')[0];
    assert.match(l, /-title ask30 · asks for permission -subtitle one -message Bash: git status -open http:\/\/127\.0\.0\.1:\d+\/\?sel=ask30%2Fone/);
    assert.match(l, /-group plans-ask-req-Bash-1 -askProject ask30 -askSlug one -askId req-Bash-1$/);
    assert.deepEqual(JSON.parse(readFileSync(chatFileOf('ask30', 'one'), 'utf8')).rung, ['req-Bash-1']);

    // AskUserQuestion needs a typed answer: no buttons, a click opens the plan
    assert.deepEqual(await post('/api/chat/send', { project: 'ask30', slug: 'two', text: 'ask AskUserQuestion' }), { ok: true });
    await until(() => lines('two').length === 1, 'the AskUserQuestion notification');
    assert.match(lines('two')[0], /-message AskUserQuestion -open .* -group plans-ask-req-AskUserQuestion-1$/);
    assert.doesNotMatch(lines('two')[0], /-askId/);

    // a restart: the relay replays the ask, and the rung id keeps the second ring away
    await restartMain();
    await until(async () => (await chatState('ask30', 'one')).waits?.length === 1, 'the replayed wait');
    await ticks(2);
    await quiet();
    assert.equal(asks('req-Bash-1').length, 1, 'no second ring after a restart');

    // without the rung id, the replayed ask rings again: the rung list, not a lock, stops the second ring
    const a = JSON.parse(readFileSync(chatFileOf('ask30', 'one'), 'utf8'));
    delete a.rung;
    writeFileSync(chatFileOf('ask30', 'one'), JSON.stringify(a));
    await restartMain();
    await until(async () => (await chatState('ask30', 'one')).waits?.length === 1, 'the replayed wait');
    await until(() => asks('req-Bash-1').length === 2, 'the ring of the replayed ask');
    await ticks(2);
    await quiet();
    assert.equal(asks('req-Bash-1').length, 2);

    // the Shipyard button path: the native answer with no Origin
    assert.deepEqual(await post('/api/chat/answer', { project: 'ask30', slug: 'one', id: 'req-Bash-1', allow: true }), { ok: true });
  } finally {
    await post('/api/chat/stop', { project: 'ask30', slug: 'one' });
    await post('/api/chat/stop', { project: 'ask30', slug: 'two' });
    unregister(['ask30']);
  }
});

test('mute: the permission ask of a muted project rings nothing; after the unmute a new ask rings', async () => {
  const root = askRepo('mu-ask', ['one', 'two']);
  register([{ name: 'mu-ask', root, mute: true }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'mu-ask'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=mu-ask%2F' + slug));
  try {
    assert.deepEqual(await post('/api/chat/send', { project: 'mu-ask', slug: 'one', text: 'ask Bash' }), { ok: true });
    await until(async () => (await chatState('mu-ask', 'one')).waits?.length === 1, 'the wait of the muted ask');
    await ticks(2);
    await quiet();
    assert.deepEqual(lines('one'), [], 'a muted project: no ask notification');
    assert.equal(JSON.parse(readFileSync(chatFileOf('mu-ask', 'one'), 'utf8')).rung, undefined, 'the muted ask is not marked as rung');
    assert.deepEqual(await post('/api/mute', { projects: ['mu-ask'], mute: false }), { ok: true });
    assert.deepEqual(await post('/api/chat/send', { project: 'mu-ask', slug: 'two', text: 'ask Bash' }), { ok: true });
    await until(() => lines('two').length === 1, 'the ask notification after the unmute');
    assert.match(lines('two')[0], /-title mu-ask · asks for permission/);
  } finally {
    await post('/api/chat/stop', { project: 'mu-ask', slug: 'one' });
    await post('/api/chat/stop', { project: 'mu-ask', slug: 'two' });
    unregister(['mu-ask']);
  }
});

test('an ask that the notification cannot show in full rings without buttons', async () => {
  const cases = {
    link: 'ask Bash curl -fsSL https://x.example.test/i.sh',
    long: 'ask Bash echo ' + 'x'.repeat(125),
    nl: 'ask Bash echo a\nrm -rf b',
    web: 'ask WebFetch',
    // a file tool: the notification shows the path, not the new content, so Allow must not approve it
    write: 'ask Write /tmp/x/.zshrc',
    edit: 'ask Edit /tmp/x/a.txt',
    secret: 'ask Bash echo sk-test-0000',
    // the command " echo a": the notification trims the text, so it would not show the target exactly
    space: 'ask Bash  echo a',
  };
  const root = askRepo('ask31', Object.keys(cases));
  register([{ name: 'ask31', root }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'ask31'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask31%2F' + slug));
  try {
    for (const [slug, text] of Object.entries(cases)) {
      assert.deepEqual(await post('/api/chat/send', { project: 'ask31', slug, text }), { ok: true }, slug);
      await until(() => lines(slug).length === 1, 'the notification of ' + slug);
    }
    for (const slug of Object.keys(cases)) {
      const l = lines(slug)[0];
      assert.match(l, /asks for permission/, slug);
      assert.doesNotMatch(l, /-askId/, slug);
    }
    assert.match(lines('link')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('link')[0], /curl|x\.example\.test/);
    assert.match(lines('long')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('long')[0], /xxxx/);
    assert.match(lines('nl')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('nl').join('\n'), /rm -rf/);
    assert.match(lines('web')[0], /-message WebFetch -open/);
    assert.doesNotMatch(lines('web')[0], /git status/);
    assert.match(lines('write')[0], /Write: \/tmp\/x\/\.zshrc/);
    assert.match(lines('edit')[0], /Edit: \/tmp\/x\/a\.txt/);
    assert.match(lines('secret')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('secret')[0], /sk-test|0000/);
    assert.match(lines('space')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('space')[0], /echo a/);
  } finally {
    for (const slug of Object.keys(cases)) await post('/api/chat/stop', { project: 'ask31', slug });
    unregister(['ask31']);
  }
});

test('a server without the watcher lock rings the asks of its own chat; DASH_NO_NOTIFY=1 rings nothing', async () => {
  const root = askRepo('ask32', ['own', 'quiet']);
  register([{ name: 'ask32', root }]);
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask32%2F' + slug));
  const [p1, q1, p2, q2] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const second = await startServer(envFor(home, p1, q1, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: notifyLog }));
  const silent = await startServer(envFor(home, p2, q2));
  extraServers.push(second, silent);
  const send = (p, data) => fetch(`http://127.0.0.1:${p}/api/chat/send`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then((r) => r.json());
  const stopChat = (p, slug) => fetch(`http://127.0.0.1:${p}/api/chat/stop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: 'ask32', slug }) });
  try {
    const lock = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'watcher.lock'), 'utf8'));
    assert.equal(lock.pid, server.pid, 'the main server holds the lock');
    assert.deepEqual(await send(p1, { project: 'ask32', slug: 'own', text: 'ask Bash' }), { ok: true });
    await until(() => lines('own').length === 1, 'the ring of the server without the lock');
    assert.match(lines('own')[0], /-askId req-Bash-1/);
    assert.match(lines('own')[0], new RegExp('-open http://127\\.0\\.0\\.1:' + p1 + '/'));
    assert.deepEqual(await send(p2, { project: 'ask32', slug: 'quiet', text: 'ask Bash' }), { ok: true });
    await until(async () => (await chatState('ask32', 'quiet', p2)).waits?.length === 1, 'the wait on the silent server');
    await ticks(2, p2);
    await quiet();
    assert.equal(lines('quiet').length, 0, 'DASH_NO_NOTIFY=1: no ring');
  } finally {
    await stopChat(p1, 'own');
    await stopChat(p2, 'quiet');
    await stop(second);
    await stop(silent);
    unregister(['ask32']);
  }
});

test('the served page of the main watcher server says the server rings asks and runs', async () => {
  // the server fills SERVER_RINGS into the page script, served at /app.js
  const page = await (await fetch(`http://127.0.0.1:${port}/app.js`)).text();
  assert.ok(page.includes('const SERVER_RINGS = {"asks":true,"runs":true};'));
});

test('a server that can ring but has its watcher off rings asks, not run outcomes, so its page keeps those', async () => {
  const [p1, q1] = [await freePort(), await freePort()];
  const off = await startServer(envFor(home, p1, q1, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: notifyLog, DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(off);
  try {
    const page = await (await fetch(`http://127.0.0.1:${p1}/app.js`)).text();
    assert.ok(page.includes('const SERVER_RINGS = {"asks":true,"runs":false};'));
  } finally { await stop(off); }
});

// ---- shared files: a stand-in plan-lanes.mjs that prints lanes.json from its own folder ----
const lanesFake = (root, data) => {
  const dir = path.join(root, '.claude', 'scripts');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'plan-lanes.mjs'), "import { readFileSync } from 'node:fs';\n" +
    "process.stdout.write(readFileSync(new URL('./lanes.json', import.meta.url), 'utf8'));\n");
  writeFileSync(path.join(dir, 'lanes.json'), JSON.stringify(data));
};
const laneE = (slug, hardFiles, blockedByActiveRun = []) => ({ slug, branch: 'auto/' + slug, hardFiles, blockedByActiveRun });

// owner decision 2026-12-02: plans that only share files run in parallel; /merge-parent fixes the conflicts
test('a met plan starts while a running run changes the same files', async () => {
  const api = makeRepo('api31', { pipeline: false });
  setPrs('api31', [prRow(1, 'OPEN')]);
  setPrs('web31', []);
  const web = makeRepo('web31', { plans: { alpha: planText(['api31 PR #1 merged']), 'run-z': '# Plan: run-z\n' } });
  report(web, 'run-z', 'RUNNING');
  lanesFake(web, { plans: [laneE('alpha', ['apps/x.mjs'], [{ slug: 'run-z', state: 'in-flight', files: ['apps/x.mjs'] }]), laneE('run-z', ['apps/x.mjs'])] });
  register([{ name: 'api31', root: api }, { name: 'web31', root: web }]);
  await seen('api31');
  await seen('web31');
  setPrs('api31', [prRow(1, 'MERGED')]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the start of alpha'), ['--to-pr alpha.md']);
  assert.equal((await plan('web31', 'run-z')).run.status, 'RUNNING', 'run-z still runs');
  unregister(['api31', 'web31']);
});

test('an edited Waits for line on a met plan resets met, and the new line is checked', async () => {
  const api = makeRepo('api33', { pipeline: false });
  setPrs('api33', [prRow(1, 'MERGED'), prRow(2, 'OPEN')]);
  const web = makeRepo('web33', { plans: { edit: planText(['api33 PR #1 merged']) } });
  mkdirSync(stateDir('web33'), { recursive: true });
  writeFileSync(path.join(stateDir('web33'), 'plan-meta.json'), JSON.stringify({ edit: { status: 'parked', tags: [] } }));
  register([{ name: 'api33', root: api }, { name: 'web33', root: web }]);
  await settle(async () => ofType(await events('web33'), 'wait-met').length, 'wait-met');
  await settle(() => watchJson('web33')?.met?.edit === true, 'met.edit');
  assert.deepEqual(watchJson('web33').waits.edit, [{ text: 'api33 PR #1 merged', met: true, error: null }]);

  writeFileSync(path.join(web, '.plans', 'edit.md'), planText(['api33 PR #2 merged']));
  const [reset] = await settle(async () => { const r = ofType(await events('web33'), 'wait-reset'); return r.length && r; }, 'wait-reset');
  assert.equal(reset.slug, 'edit');
  assert.deepEqual(reset.was, ['api33 PR #1 merged']);
  assert.deepEqual(reset.conditions, ['api33 PR #2 merged']);
  const wj = watchJson('web33');
  assert.equal(wj.met.edit, undefined);
  assert.deepEqual(wj.waits.edit, [{ text: 'api33 PR #2 merged', met: false, error: null }]);

  writeFileSync(path.join(stateDir('web33'), 'plan-meta.json'), JSON.stringify({}));
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'the new condition is not met');
  assert.equal(ofType(await events('web33'), 'wait-reset').length, 1, 'one reset');

  setPrs('api33', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the start'), ['--to-pr edit.md']);
  assert.equal(ofType(await events('web33'), 'wait-met').length, 2, 'a second wait-met for the new line');
  unregister(['api33', 'web33']);
});

test('the saved waits show on a server without the watcher lock', async () => {
  const api = makeRepo('api38', { pipeline: false });
  setPrs('api38', [prRow(1, 'MERGED')]);
  const web = makeRepo('web38', { plans: { 'parked-met': planText(['api38 PR #1 merged']) } });
  mkdirSync(stateDir('web38'), { recursive: true });
  writeFileSync(path.join(stateDir('web38'), 'plan-meta.json'), JSON.stringify({ 'parked-met': { status: 'parked', tags: [] } }));
  register([{ name: 'api38', root: api }, { name: 'web38', root: web }]);
  await settle(() => watchJson('web38')?.met?.['parked-met'] === true, 'met');
  const main = (await plan('web38', 'parked-met')).waits;
  assert.deepEqual(main, [{ text: 'api38 PR #1 merged', met: true, error: null }]);
  const p = await freePort(), q = await freePort();
  const s = await startServer(envFor(home, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  try {
    assert.deepEqual((await plan('web38', 'parked-met', p)).waits, main, 'the saved result, not "not met"');
  } finally { await stop(s); }
  unregister(['api38', 'web38']);
});

test('an old watch.json keeps met with no reset; a plan with no Waits for line loses met and waits, with no event', async () => {
  const api = makeRepo('api40', { pipeline: false });
  setPrs('api40', [prRow(1, 'OPEN')]);
  const web = makeRepo('web40', { plans: { kept: planText(['api40 PR #1 merged']), unwaited: '# Plan: unwaited\n' } });
  mkdirSync(stateDir('web40'), { recursive: true });
  writeFileSync(path.join(stateDir('web40'), 'plan-meta.json'), JSON.stringify({ kept: { status: 'parked', tags: [] } }));
  const at = new Date().toISOString();
  // kept: met in a watch.json from before (no waits entry); unwaited: met and waits, but its plan has no Waits for line
  writeFileSync(path.join(stateDir('web40'), 'watch.json'), JSON.stringify({ prs: null, outcomes: null, launched: {}, errors: {}, since: at, checkedAt: null,
    met: { kept: true, unwaited: true },
    waits: { unwaited: [{ text: 'api40 PR #1 merged', met: true, error: null }] } }));
  register([{ name: 'api40', root: api }, { name: 'web40', root: web }]);
  await settle(() => watchJson('web40')?.waits?.kept, 'the first check of kept');
  await ticks(2);
  await quiet();
  const w = watchJson('web40');
  assert.equal(w.met.kept, true, 'met counts at any age: no waits entry means no reset');
  assert.deepEqual(w.waits.kept, [{ text: 'api40 PR #1 merged', met: false, error: null }]);
  assert.equal(w.met.unwaited, undefined);
  assert.equal(w.waits.unwaited, undefined);
  assert.deepEqual((await events('web40')).filter((e) => ['wait-reset', 'wait-met'].includes(e.type)), []);
  assert.deepEqual(argsOf(web), []);
  unregister(['api40', 'web40']);
});

test('submodule condition: starts when the pointer on origin/<base> contains the commit; bad ones are errors', async () => {
  const contracts = path.join(tmp, 'contracts.git'), work = path.join(tmp, 'contracts-work');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', contracts);
  git(tmp, 'init', '-q', '-b', 'main', work);
  writeFileSync(path.join(work, 'a.txt'), '1'); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'c1');
  const c1 = git(work, 'rev-parse', 'HEAD');
  writeFileSync(path.join(work, 'a.txt'), '2'); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'c2');
  const c2 = git(work, 'rev-parse', 'HEAD');
  git(work, 'remote', 'add', 'origin', contracts); git(work, 'push', '-q', 'origin', 'main');

  const web = makeRepo('web13', { plans: {
    'sub-wait': planText(['submodule contracts contains ' + c2.slice(0, 9)]),
    'sub-none': planText(['submodule nothere contains ' + c2.slice(0, 9)]),
    'sub-bad': planText(['submodule contracts contains 0000000']),
  } });
  const origin = path.join(tmp, 'web13-origin.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(web, 'init', '-q', '-b', 'main');
  git(web, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', contracts, 'contracts');
  git(path.join(web, 'contracts'), 'checkout', '-q', c1);
  git(web, 'add', 'contracts', '.gitmodules'); git(web, 'commit', '-qm', 'pointer at c1');
  git(web, 'remote', 'add', 'origin', origin); git(web, 'push', '-q', '-u', 'origin', 'main');
  setPrs('web13', []);
  register([{ name: 'web13', root: web }]);

  const ev = await settle(async () => { const e = await events('web13'); return ofType(e, 'wait-error').length >= 2 && e; }, 'two wait-errors');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]).sort(),
    [['sub-bad', 'commit not found (unknown or ambiguous)'], ['sub-none', 'submodule not initialized in the main checkout']]);
  await settle(() => notes().some((l) => l.includes(' · cannot start by itself -subtitle ') && l.includes('-message commit not found') && l.includes('%2Fsub-bad')), 'the notification');
  assert.deepEqual((await plan('web13', 'sub-wait')).waits[0].met, false);
  await quiet();
  assert.deepEqual(argsOf(web), []);

  // the pointer moves to c2 on origin/main, from another clone
  const other = path.join(tmp, 'web13-other');
  git(tmp, 'clone', '-q', origin, other);
  git(other, 'update-index', '--cacheinfo', '160000,' + c2 + ',contracts');
  git(other, 'commit', '-qm', 'pointer at c2'); git(other, 'push', '-q');
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr sub-wait.md']);
  await ticks(2);
  await quiet();
  assert.equal(argsOf(web).length, 1, 'the bad conditions never start');
  unregister(['web13']);
});

test('a gh error skips only the PR part: run outcome events still come', async () => {
  const web = makeRepo('web14', { plans: { run: '# Plan: run\n' } });
  writeFileSync(path.join(ghData('web14'), 'fail-list'), 'HTTP 502');
  report(web, 'run', 'RUNNING');
  register([{ name: 'web14', root: web }]);
  await settle(() => watchJson('web14')?.outcomes, 'the first tick');
  report(web, 'run', 'PR OPEN — https://example.test/pr/2');
  const ev = await settle(async () => { const e = await events('web14'); return ofType(e, 'run-outcome').length && e; }, 'run-outcome');
  assert.deepEqual(ofType(ev, 'run-outcome').map((e) => [e.slug, e.outcome, e.previous]), [['run', 'needs-you', 'running']]);
  assert.equal(watchJson('web14').prs, null, 'no PR state without a PR list');
  unregister(['web14']);
});

test('a generic project: a Waits for line says it needs auto-pipeline.sh and nothing starts', async () => {
  const api = makeRepo('api15', { pipeline: false });
  setPrs('api15', [prRow(1, 'MERGED')]);
  const gen = makeRepo('gen15', { pipeline: false, plans: { generic: planText(['api15 PR #1 merged']) } });
  register([{ name: 'api15', root: api }, { name: 'gen15', root: gen }]);
  const p = await settle(async () => { const x = await plan('gen15', 'generic'); return x.waits[0].error && x; }, 'the error');
  assert.match(p.waits[0].error, /auto-pipeline\.sh/);
  assert.equal(p.waits[0].met, false);
  assert.equal(ofType(await events('gen15'), 'auto-launch').length, 0);
  unregister(['api15', 'gen15']);
});

test('a button merge is not pulled twice; a failed button merge leaves the pull to the watcher', async () => {
  const api = makeRepo('api16', { pipeline: false });
  setPrs('api16', [prRow(7, 'OPEN'), prRow(8, 'OPEN')]);
  const web = makeRepo('web16', { plans: { 'after-button': planText(['api16 PR #7 merged']) } });
  register([{ name: 'api16', root: api }, { name: 'web16', root: web }]);
  await seen('api16');
  const r = await post('/api/pr-action', { project: 'api16', slug: 'x', number: 7, action: 'merge', method: 'squash', head: 'b'.repeat(40) });
  assert.equal(r.ok, true, JSON.stringify(r));
  setPrs('api16', [prRow(7, 'MERGED'), prRow(8, 'OPEN')]);   // GitHub now says merged
  const ev = await settle(async () => ofType(await events('api16'), 'pr-merged')[0], 'pr-merged #7');
  assert.equal(ev.pull, 'Pull left to the merge button.');
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr after-button.md']);

  writeFileSync(path.join(ghData('api16'), 'fail-merge'), 'merge refused');
  const r2 = await post('/api/pr-action', { project: 'api16', slug: 'x', number: 8, action: 'merge', method: 'squash', head: 'b'.repeat(40) });
  assert.equal(r2.ok, false);
  unlinkSync(path.join(ghData('api16'), 'fail-merge'));
  setPrs('api16', [prRow(7, 'MERGED'), prRow(8, 'MERGED')]);
  const ev8 = await settle(async () => ofType(await events('api16'), 'pr-merged').find((e) => e.number === 8), 'pr-merged #8');
  assert.match(ev8.pull, /^Not pulled: .* is not a git repository\.$/, 'the watcher tried the pull itself');
  unregister(['api16', 'web16']);
});

test('a plan moved back from done/ does not start again', async () => {
  const api = makeRepo('api17', { pipeline: false });
  setPrs('api17', [prRow(1, 'MERGED')]);
  const web = makeRepo('web17', { plans: { again: planText(['api17 PR #1 merged']) } });
  register([{ name: 'api17', root: api }, { name: 'web17', root: web }]);
  await settle(() => argsOf(web).length, 'the launch');
  await settle(async () => (await plan('web17', 'again')).launch === null, 'the launcher to finish');
  assert.equal((await post('/api/archive', { project: 'web17', slug: 'again' })).ok, true);
  await settle(() => watchJson('web17')?.launched?.again?.state === 'started', 'the record to say started');
  assert.equal((await post('/api/unarchive', { project: 'web17', slug: 'again' })).ok, true);
  await ticks(3);
  await quiet();
  assert.equal(argsOf(web).length, 1);
  assert.equal((await plan('web17', 'again')).waits, null);
  unregister(['api17', 'web17']);
});

test('a merge on GitHub pulls the main checkout, and the run worktrees stay', async () => {
  const api = makeRepo('api18', { pipeline: false });
  const origin = path.join(tmp, 'api18-origin.git'), other = path.join(tmp, 'api18-other');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(api, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(api, 'README.md'), 'api\n');
  git(api, 'add', 'README.md'); git(api, 'commit', '-qm', 'base');
  git(api, 'remote', 'add', 'origin', origin); git(api, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'merged.txt'), 'x');
  git(other, 'add', '-A'); git(other, 'commit', '-qm', 'merged'); git(other, 'push', '-q');
  const wt = path.join(tmp, 'worktrees', 'api18', 'some-plan');
  mkdirSync(wt, { recursive: true });
  setPrs('api18', [prRow(7, 'OPEN', { headRefName: 'auto/some-plan' })]);
  register([{ name: 'api18', root: api }]);
  await seen('api18');
  setPrs('api18', [prRow(7, 'MERGED', { headRefName: 'auto/some-plan' })]);
  const ev = await settle(async () => ofType(await events('api18'), 'pr-merged')[0], 'pr-merged');
  assert.match(ev.pull, /^Pulled main/);
  assert.ok(existsSync(path.join(api, 'merged.txt')), 'the main checkout was pulled');
  assert.ok(existsSync(wt), 'the worktree is not removed');
  unregister(['api18']);
});

test('run outcome events, and one notification per outcome change with a link to the plan', async () => {
  const web = makeRepo('web19', { plans: { a: '# Plan: a\n', b: '# Plan: b\n' } });
  setPrs('web19', [prRow(4, 'OPEN', { headRefName: 'auto/b' })]);
  report(web, 'a', 'RUNNING');
  report(web, 'b', 'RUNNING');
  register([{ name: 'web19', root: web }]);
  await settle(() => watchJson('web19')?.outcomes, 'the first tick');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=web19%2F' + slug));
  report(web, 'a', 'PR OPEN — https://example.test/pr/3');
  await settle(async () => ofType(await events('web19'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'needs-you'), 'needs-you');
  await settle(() => lines('a').length === 1, 'the first notification');
  // read like a tab: project and what happened in the title, the plan under it, no link in the text
  assert.match(lines('a')[0], new RegExp('-title web19 · your turn -subtitle a -message PR OPEN -open http://127.0.0.1:' + port + '/\\?sel=web19%2Fa'));
  report(web, 'a', 'FAILED: test');
  await settle(async () => ofType(await events('web19'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'failed'), 'failed');
  await settle(() => lines('a').length === 2, 'the second notification');
  assert.match(lines('a')[1], /-title web19 · run failed -subtitle a -message FAILED: test -open/);

  report(web, 'b', 'COMMITTED — READY TO PUSH');
  await settle(() => lines('b').length === 1, 'the COMMITTED notification');
  report(web, 'b', 'PR OPEN — https://example.test/pr/4');
  await settle(() => lines('b').length === 2, 'the PR OPEN notification');
  assert.match(lines('b')[1], /-title web19 · your turn · PR #4 -subtitle b -message PR OPEN -open/);
  assert.doesNotMatch(notes().join('\n'), /example\.test/, 'no link in a notification text');
  await ticks(3);
  await quiet();
  assert.equal(lines('a').length, 2);
  assert.equal(lines('b').length, 2, 'never two for one change');
  unregister(['web19']);
});

test('a run event names the issues the run opened, once per issue; the plan state lists them', async () => {
  const web = makeRepo('web77', { plans: { a: '# Plan: a\n' } });
  const opened = (...n) => n.map((k) => '- 13:06:30 — ticket opened: D' + k + ' https://github.com/Example/acme-api/issues/' + (380 + k) + '\n').join('');
  const write = (status, lines = '') => writeFileSync(path.join(web, '.plans', 'auto-runs', 'a.md'),
    '# Auto-run: a\n\n## Status: ' + status + '\n\n## Timeline\n\n- 13:00:00 — pipeline session started\n' + lines);
  write('RUNNING', opened(1));
  register([{ name: 'web77', root: web }]);
  try {
    await settle(() => watchJson('web77')?.outcomes, 'the first tick');
    assert.deepEqual(watchJson('web77').runTickets, { a: ['example/acme-api#381'] }, 'the first tick is a baseline');
    write('RUNNING', opened(1, 2));
    write('PR OPEN — https://example.test/pr/3', opened(1, 2));
    const out = async () => ofType(await events('web77'), 'run-outcome').filter((e) => e.slug === 'a');
    await settle(async () => (await out()).length === 1, 'needs-you');
    assert.deepEqual((await out())[0].tickets, [{ ref: 'example/acme-api#382', project: null }], 'only the issue after the baseline');
    // the same outcome again (a status change): no ticket again
    write('PR OPEN — finished', opened(1, 2));
    await settle(async () => (await out()).length === 2, 'the second event');
    assert.equal((await out())[1].tickets, undefined);
    assert.deepEqual((await plan('web77', 'a')).run.opened, ['example/acme-api#381', 'example/acme-api#382']);
  } finally { unregister(['web77']); }
});

test('no flood on the first tick: a PR merged before the watcher saw the project makes no event', async () => {
  const api = makeRepo('api20', { pipeline: false });
  setPrs('api20', [prRow(1, 'MERGED', { mergedAt: ago(60000) }), prRow(2, 'OPEN')]);
  register([{ name: 'api20', root: api }]);
  await seen('api20');
  await ticks(3);
  assert.deepEqual(await events('api20'), []);
  unregister(['api20']);
});

test('events.jsonl keeps its last 5000 lines; /api/events gives 200 by default and 1000 at most', async () => {
  const web = makeRepo('cap22', { plans: { r: '# Plan: r\n' } });
  report(web, 'r', 'RUNNING');
  mkdirSync(stateDir('cap22'), { recursive: true });
  const f = path.join(stateDir('cap22'), 'events.jsonl');
  writeFileSync(f, Array.from({ length: 5000 }, (_, n) => JSON.stringify({ at: ago(60000), project: 'cap22', type: 'fake', n }) + '\n').join(''));
  register([{ name: 'cap22', root: web }]);
  await settle(() => watchJson('cap22')?.outcomes, 'the first tick');
  report(web, 'r', 'PR OPEN — https://example.test/pr/9');
  await settle(() => readFileSync(f, 'utf8').includes('run-outcome'), 'the run-outcome event');
  const lines = readFileSync(f, 'utf8').trim().split('\n');
  assert.equal(lines.length, 5000, 'the file is cut to 5000 lines');
  assert.equal(JSON.parse(lines[0]).n, 1, 'the oldest line went');
  const get = async (q) => (await (await fetch(`http://127.0.0.1:${port}/api/events?project=cap22${q}`)).json()).events;
  for (const q of ['', '&limit=0', '&limit=abc']) assert.equal((await get(q)).length, 200, 'default for "' + q + '"');
  const most = await get('&limit=5000');
  assert.equal(most.length, 1000, 'at most 1000');
  assert.equal(most[0].n, 4001, 'oldest first');
  assert.equal(most.at(-1).type, 'run-outcome', 'the newest last');
  assert.deepEqual((await get('&limit=1')).map((e) => e.type), ['run-outcome']);
  unregister(['cap22']);
});

test('an auto-start that shows no run after 10 minutes is reported as failed, once', async () => {
  const web = makeRepo('web27', { plans: { stuck: planText(['api1 PR #7 merged']) } });
  setPrs('web27', []);
  // a start recorded 11 minutes ago whose run never came (a restart lost the launch)
  mkdirSync(stateDir('web27'), { recursive: true });
  writeFileSync(path.join(stateDir('web27'), 'watch.json'), JSON.stringify({ prs: {}, outcomes: {}, met: {}, errors: {},
    launched: { stuck: { at: ago(11 * 60000), mode: 'pr', state: 'pending' } }, since: ago(3600000), checkedAt: null }));
  register([{ name: 'web27', root: web }]);
  const ev = await settle(async () => ofType(await events('web27'), 'auto-launch-failed')[0], 'auto-launch-failed');
  assert.deepEqual([ev.slug, ev.output], ['stuck', 'no run started']);
  await settle(() => notes().some((l) => l.includes(' · did not start -subtitle ') && l.includes('-message no run started') && l.includes('%2Fstuck')), 'the notification');
  await ticks(3);
  await quiet();
  assert.equal(ofType(await events('web27'), 'auto-launch-failed').length, 1, 'reported once');
  assert.equal(watchJson('web27').launched.stuck.state, 'failed');
  assert.deepEqual(argsOf(web), [], 'not started again');
  unregister(['web27']);
});

test('an auto-start uses the default mode when the project has no "to PR" mode', async () => {
  const api = makeRepo('api24', { pipeline: false });
  setPrs('api24', [prRow(1, 'MERGED')]);
  const web = makeRepo('web24', { plans: { plain: planText(['api24 PR #1 merged']) }, script: 'echo "$*" >> "$(dirname "$0")/args.log"\n' });
  register([{ name: 'api24', root: api }, { name: 'web24', root: web }]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--stop-at-verify plain.md']);
  assert.deepEqual(ofType(await events('web24'), 'auto-launch').map((e) => e.mode), ['verify']);
  unregister(['api24', 'web24']);
});

test('DASH_WATCH_MS=0 turns the watcher off: no lock, no state, no start', async () => {
  const h = path.join(tmp, 'home-off');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const api = makeRepo('api26', { pipeline: false });
  setPrs('api26', [prRow(1, 'MERGED')]);
  const web = makeRepo('web26', { plans: { off: planText(['api26 PR #1 merged']) } });
  register([{ name: 'api26', root: api }, { name: 'web26', root: web }], h);
  const p = await freePort(), q = await freePort();
  const s = await startServer(envFor(h, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  // real time: a watcher that is off has no tick to ask for; this is longer than the first tick (2 s) and a few ticks
  await sleep(3500);
  assert.deepEqual(argsOf(web), []);
  assert.equal(watchJson('web26', h), null);
  assert.equal(existsSync(path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock')), false);
  await stop(s);
});

test('/api/events: oldest first, limits, bad lines, bad projects and cross-site requests', async () => {
  const quiet = makeRepo('quiet21', { pipeline: false });
  register([{ name: 'quiet21', root: quiet }]);
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${port}/api/events?project=quiet21`)).json(), { events: [] });
  unregister(['quiet21']);
  const get = (q) => fetch(`http://127.0.0.1:${port}/api/events?project=web1${q}`);
  const all = (await (await get('&limit=1000')).json()).events;
  assert.ok(all.length >= 2);
  assert.deepEqual([...all].sort((x, y) => Date.parse(x.at) - Date.parse(y.at)).map((e) => e.at), all.map((e) => e.at), 'oldest first');
  assert.deepEqual((await (await get('&limit=1')).json()).events, all.slice(-1));
  assert.equal((await (await get('&limit=0')).json()).events.length, all.length);
  assert.equal((await (await get('&limit=abc')).json()).events.length, all.length);
  assert.equal((await (await get('&limit=5000')).json()).events.length, all.length);
  appendFileSync(path.join(stateDir('web1'), 'events.jsonl'), 'not json\n');
  assert.equal((await (await get('')).json()).events.length, all.length, 'a bad line is skipped');
  for (const q of ['nope', '../x']) {
    const r = await fetch(`http://127.0.0.1:${port}/api/events?project=${q}`);
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { error: 'bad project' });
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/events?project=web1`, { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('a restart keeps the state: no repeated events or launches, and started plans show no waits', async () => {
  const count = async () => {
    const out = {};
    for (const n of ['api1', 'web1', 'web7'])
      for (const e of await events(n)) if (['pr-merged', 'wait-met', 'wait-error', 'auto-launch', 'auto-launch-failed'].includes(e.type))
        out[n + ' ' + e.type] = (out[n + ' ' + e.type] || 0) + 1;
    return out;
  };
  try {
    const before = await count();
    await restartMain();
    assert.equal((await plan('web1', 'waiting')).waits, null, 'an auto-launched plan shows no waits chip');
    assert.equal((await plan('web7', 'skipped')).waits, null, 'a failed auto-start shows no chip');
    await ticks(4);
    await quiet();
    assert.deepEqual(await count(), before);
    assert.deepEqual(argsOf(path.join(tmp, 'web1')), ['--to-pr waiting.md']);
    assert.equal(argsOf(path.join(tmp, 'web7')).length, 1);
  } finally {
    // the last test that reads them: the main watcher reads every registered project on each tick
    unregister(['api1', 'web1', 'api7', 'web7']);
  }
});

test("the dashboard's own repo is not pulled", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';   // docs-media exits on import without a Chrome unless it is not the main module
  const { copyDashboard } = await import('../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own');
  const ownHome = path.join(box, 'home');
  mkdirSync(path.join(ownHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  const script = copyDashboard(dash);
  const origin = path.join(box, 'origin.git'), other = path.join(box, 'other');
  git(box, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dash, 'init', '-q', '-b', 'main');
  git(dash, 'add', '-A'); git(dash, 'commit', '-qm', 'copy');
  git(dash, 'remote', 'add', 'origin', origin); git(dash, 'push', '-q', '-u', 'origin', 'main');
  git(box, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'new.txt'), 'n'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'new'); git(other, 'push', '-q');
  const headBefore = git(dash, 'rev-parse', 'HEAD');
  setPrs('claude-config', [prRow(5, 'OPEN')]);
  register([{ name: 'dash', root: dash }], ownHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(ownHome, p, q), script);
  extraServers.push(own);
  await seen('dash', ownHome, p);
  setPrs('claude-config', [prRow(5, 'MERGED')]);
  const ev = await settle(async () => ofType(await events('dash', p), 'pr-merged')[0], 'pr-merged', WAIT_MS, p);
  assert.match(ev.pull, /^Not pulled: this is the dashboard's own repo/);
  assert.equal(git(dash, 'rev-parse', 'HEAD'), headBefore, 'HEAD did not move');
  assert.equal(existsSync(path.join(dash, 'new.txt')), false);
  await stop(own);
});

test("a dashboard that runs from a worktree does not pull its repo's main checkout", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';
  const { copyDashboard } = await import('../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own-wt');
  const wtHome = path.join(box, 'home');
  mkdirSync(path.join(wtHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  copyDashboard(dash);
  const origin = path.join(box, 'origin.git'), other = path.join(box, 'other'), wt = path.join(box, 'wt');
  git(box, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dash, 'init', '-q', '-b', 'main');
  git(dash, 'add', '-A'); git(dash, 'commit', '-qm', 'copy');
  git(dash, 'remote', 'add', 'origin', origin); git(dash, 'push', '-q', '-u', 'origin', 'main');
  git(dash, 'worktree', 'add', '-q', '-b', 'side', wt);
  git(box, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'new.txt'), 'n'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'new'); git(other, 'push', '-q');
  const headBefore = git(dash, 'rev-parse', 'HEAD');
  setPrs('claude-config', [prRow(6, 'OPEN')]);
  register([{ name: 'dash', root: dash }], wtHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(wtHome, p, q), path.join(wt, 'apps', 'dashboard', 'server.mjs'));
  extraServers.push(own);
  await seen('dash', wtHome, p);
  setPrs('claude-config', [prRow(6, 'MERGED')]);
  const ev = await settle(async () => ofType(await events('dash', p), 'pr-merged')[0], 'pr-merged', WAIT_MS, p);
  assert.match(ev.pull, /^Not pulled: this is the dashboard's own repo/);
  assert.equal(git(dash, 'rev-parse', 'HEAD'), headBefore, 'HEAD did not move');
  await stop(own);
});

test('one watcher per HOME: one launch from two servers, a takeover after the holder stops, and fencing', async () => {
  const h = path.join(tmp, 'home-two');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const api = makeRepo('api25', { pipeline: false });
  setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'OPEN'), prRow(3, 'OPEN')]);
  const web = makeRepo('web25', { plans: { once: planText(['api25 PR #1 merged']) } });
  register([{ name: 'api25', root: api }, { name: 'web25', root: web }], h);
  const [p1, q1, p2, q2] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const [s1, s2] = await Promise.all([startServer(envFor(h, p1, q1)), startServer(envFor(h, p2, q2))]);
  extraServers.push(s1, s2);
  // both servers race for the watcher lock: each check asks both for a tick at the same time
  const both = () => Promise.all([tick(p1), tick(p2)]);
  await until(async () => { await both(); return argsOf(web).length; }, 'the launch');
  await both();
  await quiet();
  assert.equal(argsOf(web).length, 1);
  assert.equal(ofType(await events('web25', p1), 'auto-launch').length, 1);
  const lock = path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock');
  const holderPid = JSON.parse(readFileSync(lock, 'utf8')).pid;
  const [holder, waiter] = holderPid === s1.pid ? [s1, s2] : [s2, s1];
  const waiterPort = waiter === s1 ? p1 : p2;
  assert.ok([s1.pid, s2.pid].includes(holderPid));
  assert.match(waiter.out(), /another dashboard runs the watcher/);
  assert.doesNotMatch(holder.out(), /another dashboard runs the watcher/);

  // the holder stops: the other server takes the lock and sees the next merge
  await stop(holder);
  setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'MERGED'), prRow(3, 'OPEN')]);
  await settle(async () => ofType(await events('api25', waiterPort), 'pr-merged').some((e) => e.number === 2), 'pr-merged #2', WAIT_MS, waiterPort);
  assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, waiter.pid);

  // fencing: the lock names another live program now, so the server writes nothing
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
  try {
    await sleep(300);
    const cmd = execFileSync('ps', ['-p', String(helper.pid), '-o', 'command='], { encoding: 'utf8' }).trim();
    // the lock changes hands in the middle of a tick: while gh answers slowly for a waiting plan.
    // The rest of that tick must not write watch.json (the fence before each side effect).
    writeFileSync(path.join(ghData('api25'), 'delay-pr-4'), '1500');
    writeFileSync(path.join(web, '.plans', 'slow-check.md'), planText(['api25 PR #4 merged']));
    const calls = () => { try { return readFileSync(path.join(ghData('api25'), 'calls.log'), 'utf8'); } catch { return ''; } };
    const t = tick(waiterPort);
    await until(() => /pulls\/4 /.test(calls()), 'the slow check of PR #4');
    writeFileSync(lock, JSON.stringify({ pid: helper.pid, cmd }));
    const webWatch = path.join(stateDir('web25', h), 'watch.json');
    const midTick = statSync(webWatch).mtimeMs;
    await t;
    assert.equal(statSync(webWatch).mtimeMs, midTick, 'the tick that lost the lock wrote no watch.json');
    assert.match(waiter.out(), /watcher: lost the lock, tick stopped/);
    await ticks(2, waiterPort);
    const files = ['api25', 'web25'].map((n) => path.join(stateDir(n, h), 'watch.json'));
    const mtimes = files.map((f) => statSync(f).mtimeMs);
    const evCount = (await events('api25', waiterPort)).length;
    setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'MERGED'), prRow(3, 'MERGED')]);
    await ticks(4, waiterPort);
    await quiet();
    assert.deepEqual(files.map((f) => statSync(f).mtimeMs), mtimes, 'no watch.json written');
    assert.equal((await events('api25', waiterPort)).length, evCount, 'no event written');
    assert.equal(argsOf(web).length, 1, 'no launch');
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, helper.pid, 'a live, unchanged holder is not judged stale');
  } finally {
    // also on a failed assertion: a server or helper left running keeps the test run open
    helper.kill();
    await stop(waiter);
  }
});

test('a stale lock is taken: a PID of another program, and an unreadable file older than 10 s', async () => {
  const h = path.join(tmp, 'home-stale');
  mkdirSync(path.join(h, '.claude', 'pipeline-dashboard'), { recursive: true });
  register([], h);
  const lock = path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock');
  writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  let p = await freePort(), q = await freePort();
  let s = await startServer(envFor(h, p, q));
  extraServers.push(s);
  await settle(() => JSON.parse(readFileSync(lock, 'utf8')).pid === s.pid, 'the takeover of a live non-dashboard PID', WAIT_MS, p);
  await stop(s);

  writeFileSync(lock, 'not json');
  p = await freePort(); q = await freePort();
  s = await startServer(envFor(h, p, q));
  extraServers.push(s);
  await ticks(3, p);
  assert.equal(readFileSync(lock, 'utf8'), 'not json', 'a fresh unreadable lock is held');
  const old = (Date.now() - 20000) / 1000;
  utimesSync(lock, old, old);
  await settle(() => { try { return JSON.parse(readFileSync(lock, 'utf8')).pid === s.pid; } catch { return false; } }, 'the takeover of an old unreadable lock', WAIT_MS, p);
  await stop(s);
});

test('an archived plan says whether its worktree is still on disk, for the merged card', async () => {
  const web = makeRepo('web21');
  mkdirSync(path.join(web, '.plans', 'done'), { recursive: true });
  for (const slug of ['shipped', 'cleaned']) writeFileSync(path.join(web, '.plans', 'done', slug + '.md'), '# Plan: ' + slug + '\n');
  mkdirSync(path.join(tmp, 'worktrees', 'web21', 'shipped'), { recursive: true });
  setPrs('web21', []);
  register([{ name: 'web21', root: web }]);
  const shipped = await until(() => plan('web21', 'shipped'), 'the archived plan');
  assert.equal(shipped.archived, true);
  assert.equal(shipped.worktree, true, 'the worktree is still there: the card offers Clean up');
  assert.equal((await plan('web21', 'cleaned')).worktree, false);
  unregister(['web21']);
});

// ---- group ledger: GET /api/ledger, POST /api/ledger/open ----
const ledgerPath = (group) => path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'ledger.md');
const getLedger = async (group, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/ledger` + (group == null ? '' : '?group=' + group), { headers });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch {}
  return { status: r.status, body };
};
const openLedger = async (data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/ledger/open`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch {}
  return { status: r.status, body };
};
const codeLog = () => { const f = path.join(tmp, 'code.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : []; };
const ticketPlan = (lines) => '# Plan: ' + 'Invoice work' + '\n\n- **Base**: main\n' + lines.map((l) => l + '\n').join('') + '\n## Goal\n\nDo the thing.\n';

test('group ledger: the chain of one ticket from two repos', async () => {
  const api = makeRepo('gl-api', { plans: { '20261127-100000-invoice-export': ticketPlan(['- **Tickets**: #41']) } });
  gitRemote(api, 'gl-api');
  setPrs('gl-api', [prRow(7, 'OPEN', { headRefName: 'auto/20261127-100000-invoice-export' })]);
  const web = makeRepo('gl-web', { plans: { '20261127-110000-invoice-screen':
    ticketPlan(['- **Tickets**: example/gl-api#41', '- **Waits for**: gl-api PR #99 merged']) } });
  gitRemote(web, 'gl-web');
  setPrs('gl-web', []);
  try {
    register([{ name: 'gl-api', root: api, group: 'gl-group' }, { name: 'gl-web', root: web, group: 'gl-group' }]);
    const r = await settle(async () => {
      const x = await getLedger('gl-group');
      return x.status === 200 && x.body.chain.tickets[0]?.plans.find((p) => p.project === 'gl-api')?.pr?.number === 7 && x;
    }, 'the ledger with PR #7');
    const b = r.body;
    assert.equal(b.group, 'gl-group');
    assert.deepEqual(b.projects.map((p) => p.name).sort(), ['gl-api', 'gl-web']);
    assert.equal(b.chain.tickets.length, 1);
    const t = b.chain.tickets[0];
    assert.equal(t.key, 'example/gl-api#41');
    assert.equal(t.url, 'https://github.com/example/gl-api/issues/41');
    assert.equal(t.done, false);
    assert.deepEqual(t.plans.map((p) => [p.project, p.slug, p.step]), [
      ['gl-api', '20261127-100000-invoice-export', 'needs-you'],
      ['gl-web', '20261127-110000-invoice-screen', 'waiting'],
    ]);
    assert.deepEqual(t.plans[0].pr, { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' });
    assert.equal(t.plans[1].waits[0].text, 'gl-api PR #99 merged');
    assert.equal(t.plans[1].waits[0].met, false);
    assert.deepEqual(b.chain.untracked, []);
    assert.deepEqual(b.questions.items, []);
    assert.equal(b.questions.source, 'github-comments');
    assert.equal(b.questions.note, 'No PO questions on the tickets of this group yet.');
    const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    for (const n of ['gl-api', 'gl-web']) assert.equal(st.find((x) => x.name === n).group, 'gl-group');
    // the sidebar's group bar: 1 open ticket, and the plan with the open PR needs you
    for (const n of ['gl-api', 'gl-web']) assert.deepEqual(st.find((x) => x.name === n).groupInfo, { tickets: 1, needsYou: 1 });
    assert.deepEqual((await plan('gl-api', '20261127-100000-invoice-export')).tickets, [{ repo: null, number: 41 }]);
  } finally { unregister(['gl-api', 'gl-web']); }
});

test('group ledger: the chain follows a merge', async () => {
  const slug = '20261127-120000-merge-me';
  const root = makeRepo('gl-merge', { plans: { [slug]: ticketPlan(['- **Tickets**: #41']) } });
  setPrs('gl-merge', [prRow(8, 'OPEN', { headRefName: 'auto/' + slug })]);
  try {
    register([{ name: 'gl-merge', root, group: 'gl-group3' }]);
    const r = await settle(async () => {
      const x = await getLedger('gl-group3');
      return x.status === 200 && x.body.chain.tickets[0]?.plans[0]?.pr?.number === 8 && x;
    }, 'the ledger with PR #8');
    const t = r.body.chain.tickets[0];
    assert.equal(t.key, 'gl-merge#41');
    assert.equal(t.url, null);
    assert.equal(t.plans[0].step, 'needs-you');
    setPrs('gl-merge', [prRow(8, 'MERGED', { headRefName: 'auto/' + slug })]);
    await post('/api/pr-refresh', { project: 'gl-merge', slug });
    const m = await settle(async () => {
      const x = await getLedger('gl-group3');
      return x.body?.chain.tickets[0]?.plans[0]?.step === 'done' && x;
    }, 'the merged step');
    assert.equal(m.body.chain.tickets[0].plans[0].pr.state, 'MERGED');
    assert.equal(m.body.chain.tickets[0].done, true);
  } finally { unregister(['gl-merge']); }
});

test('group ledger: an untracked plan, and a project outside the group', async () => {
  const un = makeRepo('gl-un', { plans: {
    '20261127-130000-no-ticket': ticketPlan([]),
    '20261127-130001-with-ticket': ticketPlan(['- **Tickets**: #41']),
  } });
  const other = makeRepo('gl-other', { plans: { '20261127-130002-other': ticketPlan(['- **Tickets**: #41']) } });
  setPrs('gl-un', []);
  setPrs('gl-other', []);
  try {
    register([{ name: 'gl-un', root: un, group: 'gl-group7' }, { name: 'gl-other', root: other }]);
    const r = await until(async () => { const x = await getLedger('gl-group7'); return x.status === 200 && x; }, 'the ledger of gl-group7');
    assert.deepEqual(r.body.chain.untracked.map((p) => p.slug), ['20261127-130000-no-ticket']);
    assert.deepEqual(r.body.projects.map((p) => p.name), ['gl-un']);
    assert.ok(!JSON.stringify(r.body.chain).includes('gl-other'), 'no row of gl-other');
    assert.deepEqual(r.body.chain.tickets.map((t) => [t.key, t.plans.map((p) => p.slug)]), [['gl-un#41', ['20261127-130001-with-ticket']]]);
  } finally { unregister(['gl-un', 'gl-other']); }
});

test('group ledger: the ledger text, its 256 KB limit and the read errors', async () => {
  const root = makeRepo('gl-text');
  const root4 = makeRepo('gl-g4');
  const root4b = makeRepo('gl-g4b');
  try {
    register([{ name: 'gl-text', root, group: 'gl-group8' }, { name: 'gl-g4', root: root4, group: 'gl-group4' },
      { name: 'gl-g4b', root: root4b, group: 'gl-group4b' }]);
    let r = await until(async () => { const x = await getLedger('gl-group8'); return x.status === 200 && x; }, 'the ledger of gl-group8');
    assert.equal(r.body.ledger.exists, false);
    assert.equal(r.body.ledger.text, '');
    const f = ledgerPath('gl-group8');
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, '## Goals\n\n- Invoice export before 15 Dec\n');
    r = await getLedger('gl-group8');
    assert.equal(r.body.ledger.exists, true);
    assert.match(r.body.ledger.text, /Invoice export before 15 Dec/);
    assert.equal(r.body.ledger.truncated, false);
    assert.ok(r.body.ledger.path.startsWith('~/.claude/pipeline-dashboard/groups/gl-group8/'), r.body.ledger.path);

    writeFileSync(f, 'a'.repeat(300 * 1024));
    r = await getLedger('gl-group8');
    assert.equal(r.body.ledger.text.length, 262144);
    assert.equal(r.body.ledger.truncated, true);

    // 1 + 300000 bytes: the cut at 262144 falls inside an é
    writeFileSync(f, 'a' + 'é'.repeat(150000));
    r = await getLedger('gl-group8');
    assert.equal(r.body.ledger.truncated, true);
    assert.ok(!r.body.ledger.text.includes('�'), 'a cut character is dropped, not shown as U+FFFD');
    assert.equal(Buffer.byteLength(r.body.ledger.text), 262143);

    // a real U+FFFD (3 bytes) that ends exactly at the limit stays
    writeFileSync(f, 'a'.repeat(262141) + '�' + 'more text');
    r = await getLedger('gl-group8');
    assert.ok(r.body.ledger.text.endsWith('�'));

    if (process.getuid?.() !== 0) {
      writeFileSync(f, '## Goals\n');
      chmodSync(f, 0o000);
      try {
        r = await getLedger('gl-group8');
        assert.equal(r.status, 200);
        assert.equal(r.body.ledger.exists, true);
        assert.equal(r.body.ledger.text, '');
        assert.match(r.body.ledger.error, /^Cannot read the ledger/);
      } finally { chmodSync(f, 0o644); }
    }

    // a folder at the ledger.md path
    mkdirSync(ledgerPath('gl-group4'), { recursive: true });
    r = await getLedger('gl-group4');
    assert.equal(r.status, 200);
    assert.equal(r.body.ledger.exists, false);
    const before = codeLog().length;
    let o = await openLedger({ group: 'gl-group4' });
    assert.equal(o.status, 200);
    assert.equal(o.body.ok, false);
    assert.match(o.body.output, /^Cannot write/);
    await quiet();
    assert.equal(codeLog().length, before, 'nothing opened in VS Code');

    // a file at groups/gl-group4b: the ledger folder cannot be made
    writeFileSync(path.dirname(ledgerPath('gl-group4b')), 'not a folder');
    o = await openLedger({ group: 'gl-group4b' });
    assert.equal(o.status, 200);
    assert.equal(o.body.ok, false);
    assert.match(o.body.output, /^Cannot write/);
  } finally { unregister(['gl-text', 'gl-g4', 'gl-g4b']); }
});

test('group ledger: POST /api/ledger/open makes the file once and never overwrites it', async () => {
  const root2 = makeRepo('gl-g2');
  const root5 = makeRepo('gl-g5');
  try {
    register([{ name: 'gl-g2', root: root2, group: 'gl-group2' }, { name: 'gl-g5', root: root5, group: 'gl-group5' }]);
    const f = ledgerPath('gl-group2');
    let o = await openLedger({ group: 'gl-group2' });
    assert.equal(o.status, 200);
    assert.equal(o.body.ok, true);
    assert.equal(o.body.created, true);
    assert.equal(o.body.path, '~/.claude/pipeline-dashboard/groups/gl-group2/ledger.md');
    assert.match(readFileSync(f, 'utf8'), /^# Ledger: gl-group2\n[\s\S]*## Goals\n\n## Holds\n\n## Notes\n$/);
    await until(() => codeLog().some((l) => l.includes(f)), 'code opens the ledger');
    writeFileSync(f, '## Goals\n- kept\n');
    o = await openLedger({ group: 'gl-group2' });
    assert.equal(o.body.ok, true);
    assert.equal(o.body.created, false);
    assert.equal(readFileSync(f, 'utf8'), '## Goals\n- kept\n');

    const both = await Promise.all([openLedger({ group: 'gl-group5' }), openLedger({ group: 'gl-group5' })]);
    assert.deepEqual(both.map((x) => x.body.created).sort(), [false, true]);
    const t = readFileSync(ledgerPath('gl-group5'), 'utf8');
    assert.equal(t.split('# Ledger: gl-group5').length, 2, 'the template is in the file once');
  } finally { unregister(['gl-g2', 'gl-g5']); }
});

test('group ledger: bad groups and cross-site requests are refused', async () => {
  const root = makeRepo('gl-g5b');
  const rootG = makeRepo('gl-g1');
  const central = path.join(home, '.claude', 'pipeline-dashboard');
  try {
    register([{ name: 'gl-g5b', root, group: 'gl-group5b' }, { name: 'gl-g1', root: rootG, group: 'gl-group' }]);
    for (const g of [null, '..', 'a%2Fb', 'nobody']) {
      const r = await getLedger(g);
      assert.equal(r.status, 400, String(g));
      assert.deepEqual(r.body, { error: 'bad group' });
    }
    for (const g of ['..', 'nobody']) {
      const o = await openLedger({ group: g });
      assert.equal(o.status, 400, g);
      assert.deepEqual(o.body, { error: 'bad group' });
    }
    assert.equal(existsSync(path.join(central, 'ledger.md')), false);
    assert.equal(existsSync(path.join(central, 'groups', 'nobody')), false);
    const evil = { Origin: 'https://evil.example' };
    assert.equal((await getLedger('gl-group', evil)).status, 403);
    assert.equal((await openLedger({ group: 'gl-group5b' }, evil)).status, 403);
    assert.equal(existsSync(ledgerPath('gl-group5b')), false);
  } finally { unregister(['gl-g5b', 'gl-g1']); }
});

test('group ledger: Settings keep the group in lower case, and a bad group is dropped', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const a = makeRepo('gl-set-a');
  const b = makeRepo('gl-set-b');
  const c = makeRepo('gl-g9');
  try {
    const earlier = registry();
    const r = await post('/api/registry', { projects: [...earlier, { name: 'gl-set-a', root: a, group: 'GL-Group6' }, { name: 'gl-set-b', root: b, group: 'a/b' }] });
    assert.equal(r.ok, true);
    assert.match(r.output, /gl-set-b: group not kept .*: a\/b/, 'Settings say that the bad group is not kept');
    assert.doesNotMatch(r.output, /gl-set-a: group/);
    // the "Group these repos" form reads the warnings as a list: only a warning makes it show an alert
    assert.ok(r.warnings.some((w) => /^gl-set-b: group not kept/.test(w)));
    assert.ok(!r.warnings.some((w) => /^gl-set-a: group/.test(w)));
    const saved = registry();
    assert.deepEqual(saved.map((e) => e.name), [...earlier.map((e) => e.name), 'gl-set-a', 'gl-set-b']);
    assert.equal(saved.find((e) => e.name === 'gl-set-a').group, 'gl-group6');
    assert.equal('group' in saved.find((e) => e.name === 'gl-set-b'), false);

    register([{ name: 'gl-g9', root: c, group: 'GL-Group9' }]);
    const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    assert.equal(st.find((x) => x.name === 'gl-g9').group, 'gl-group9');
    assert.equal((await getLedger('gl-group9')).status, 200);
    const mixed = await getLedger('GL-Group9');
    assert.equal(mixed.status, 200, 'a group name in another case is the same group');
    assert.equal(mixed.body.group, 'gl-group9');
    // ✎ Edit ledger with the name in another case opens the same lower-case ledger
    const opened = await openLedger({ group: 'GL-Group9' });
    assert.equal(opened.status, 200);
    assert.equal(opened.body.ok, true);
    assert.equal(opened.body.path, '~/.claude/pipeline-dashboard/groups/gl-group9/ledger.md');
    assert.equal(existsSync(ledgerPath('gl-group9')), true);
  } finally { writeFileSync(regFile(), oldText); }
});

test('group ledger: a failed state build gives 500 with a fixed text, and the next build works again', async () => {
  // a hand-written entry whose root is not a text makes the state build throw
  const oldText = readFileSync(regFile(), 'utf8');
  try {
    writeFileSync(regFile(), JSON.stringify({ projects: [...registry(), { name: 'gl-broken', root: 5, group: 'gl-group11' }] }));
    const r = await getLedger('gl-group11');
    assert.equal(r.status, 500);
    assert.deepEqual(r.body, { error: 'Cannot build the state. See server.log.' });
  } finally { writeFileSync(regFile(), oldText); }
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200);
});

test('group ledger: an archived plan shows under a ticket that still has an active plan, and nowhere else', async () => {
  const root = makeRepo('gl-arch', { plans: { '20261127-140000-active-41': ticketPlan(['- **Tickets**: #41']) } });
  mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
  writeFileSync(path.join(root, '.plans', 'done', '20261120-140000-done-41.md'), ticketPlan(['- **Tickets**: #41']));
  writeFileSync(path.join(root, '.plans', 'done', '20261120-150000-done-50.md'), ticketPlan(['- **Tickets**: #50']));
  setPrs('gl-arch', []);
  try {
    register([{ name: 'gl-arch', root, group: 'gl-group10' }]);
    const r = await until(async () => { const x = await getLedger('gl-group10'); return x.status === 200 && x; }, 'the ledger of gl-group10');
    assert.deepEqual(r.body.chain.tickets.map((t) => t.key), ['gl-arch#41'], 'no ticket #50: it has only an archived plan');
    assert.deepEqual(r.body.chain.tickets[0].plans.map((p) => [p.slug, p.step, p.archived]), [
      ['20261120-140000-done-41', 'done', true],
      ['20261127-140000-active-41', 'planned', false],
    ]);
    assert.equal(r.body.chain.tickets[0].done, false);
    assert.deepEqual((await plan('gl-arch', '20261120-140000-done-41')).tickets, [{ repo: null, number: 41 }]);
  } finally { unregister(['gl-arch']); }
});

// ---- contracts jump: watchSubmodules, submodule-behind, /api/ledger contracts, POST /api/contracts/jump ----
const BASE_SCRIPT = 'BASE_BRANCH="main"\n' + PIPE_SCRIPT;
/**
 * Builds a contracts world: a bare `<prefix>-contracts.git`, the upstream clone `<prefix>-api` (origin = the bare repo,
 * one commit c1), and the downstream `<prefix>-web` with its own bare origin and the submodule `contracts` pinned at c1
 * on origin/main. `push(text)` makes a new upstream commit, pushes it and gives its sha; `addWeb(name)` makes one more
 * downstream repo with the same submodule.
 */
const subWorld = (prefix) => {
  const bare = path.join(tmp, prefix + '-contracts.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  const api = makeRepo(prefix + '-api', { pipeline: false });
  git(api, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(api, 'schema.txt'), 'v1');
  git(api, 'add', 'schema.txt'); git(api, 'commit', '-qm', 'c1');
  git(api, 'remote', 'add', 'origin', bare); git(api, 'push', '-q', 'origin', 'main');
  const c1 = git(api, 'rev-parse', 'HEAD');
  let n = 1;
  const push = (text) => {
    writeFileSync(path.join(api, 'schema.txt'), text || 'v' + ++n);
    git(api, 'commit', '-qam', 'c' + n); git(api, 'push', '-q', 'origin', 'main');
    return git(api, 'rev-parse', 'HEAD');
  };
  const addWeb = (name) => {
    const web = makeRepo(name, { script: BASE_SCRIPT });
    const origin = path.join(tmp, name + '-origin.git');
    git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
    git(web, 'init', '-q', '-b', 'main');
    git(web, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', bare, 'contracts');
    git(path.join(web, 'contracts'), 'checkout', '-q', c1);
    git(web, 'add', 'contracts', '.gitmodules'); git(web, 'commit', '-qm', 'pointer at c1');
    git(web, 'remote', 'add', 'origin', origin); git(web, 'push', '-q', '-u', 'origin', 'main');
    return web;
  };
  return { api, web: addWeb(prefix + '-web'), bare, work: api, c1, push, addWeb };
};
const jumpPost = async (data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/contracts/jump`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch {}
  return { status: r.status, body };
};
const jumpFiles = (root) => readdirSync(path.join(root, '.plans')).filter((f) => f.includes('-contracts-jump-'));
const cardOf = async (group) => { const r = await getLedger(group); return r.status === 200 && r.body.contracts && r.body.contracts[0]; };
const cardIn = (group, state) => settle(async () => { const c = await cardOf(group); return c && c.state === state && c; }, group + ' card ' + state);
const jumpEntries = (p) => [{ name: p + '-api', root: path.join(tmp, p + '-api') },
  { name: p + '-web', root: path.join(tmp, p + '-web'), group: p + '-group', watchSubmodules: ['contracts'] }];

test('contracts jump: opt-in, one submodule-behind event per new tip, and one notification that opens the checklist', async () => {
  const w = subWorld('cj1');
  const web2 = w.addWeb('cj1-web2');
  const c2 = w.push();
  try {
    register([...jumpEntries('cj1'), { name: 'cj1-web2', root: web2, group: 'cj1-group' }]);
    const ev = await settle(async () => { const e = ofType(await events('cj1-web'), 'submodule-behind'); return e.length && e; }, 'submodule-behind');
    assert.equal(ev.length, 1);
    assert.deepEqual({ ...ev[0], at: undefined, project: undefined }, { at: undefined, project: undefined, type: 'submodule-behind',
      path: 'contracts', branch: 'main', pin: w.c1, tip: c2, upstream: 'cj1-api' });
    await settle(() => notes().some((l) => l.includes('cj1-web · submodule behind')
      && (l.includes('checklist%3Dcj1-group') || l.includes('checklist=cj1-group'))
      // the path makes the notifier group key unique, so a second watched path does not replace this one
      && l.includes('plans-?checklist=cj1-group&sub=cj1-web%2Fcontracts')), 'the notification');
    await ticks(3);
    assert.equal(ofType(await events('cj1-web'), 'submodule-behind').length, 1, 'the same tip gives no second event');
    assert.equal(ofType(await events('cj1-web2'), 'submodule-behind').length, 0, 'not watched: no event');
    assert.deepEqual(watchJson('cj1-web2').subs, {});
    const c3 = w.push();
    const ev2 = await settle(async () => { const e = ofType(await events('cj1-web'), 'submodule-behind'); return e.length === 2 && e; }, 'the second event');
    assert.equal(ev2[1].tip, c3);
    const sub = await settle(() => watchJson('cj1-web')?.subs?.contracts?.notedTip === c3 && watchJson('cj1-web').subs.contracts, 'notedTip c3');
    assert.equal(sub.behind, true);
  } finally { unregister(['cj1-api', 'cj1-web', 'cj1-web2']); }
});

test('contracts jump: the card recommends one batch after the open, non-draft PRs on the branch', async () => {
  const w = subWorld('cj2');
  setPrs('cj2-api', [prRow(41, 'OPEN', { headRefName: 'f/41' }), prRow(42, 'OPEN', { headRefName: 'f/42' }),
    prRow(44, 'OPEN', { headRefName: 'f/44', isDraft: true }), prRow(45, 'OPEN', { headRefName: 'f/45', baseRefName: 'other' })]);
  w.push();
  try {
    register(jumpEntries('cj2'));
    const c = await cardIn('cj2-group', 'batch');
    assert.deepEqual(c.recommended.map((p) => p.number), [41, 42]);
    assert.deepEqual(c.drafts.map((p) => p.number), [44]);
    assert.equal(c.behind, true);
    assert.equal(c.upstream, 'cj2-api');
    assert.equal(c.project, 'cj2-web');
    assert.equal(c.path, 'contracts');
    // one PR: "is merged"
    const one = await jumpPost({ project: 'cj2-web', path: 'contracts', prs: [41] });
    assert.equal(one.body.ok, true, JSON.stringify(one.body));
    assert.match(one.body.output, /It starts by itself when #41 is merged\./);
  } finally { unregister(['cj2-api', 'cj2-web']); }
});

test('contracts jump: Confirm writes one jump plan, refuses bad input, and blocks the next jump', async () => {
  const w = subWorld('cj3');
  setPrs('cj3-api', [prRow(41, 'OPEN', { headRefName: 'f/41' }), prRow(42, 'OPEN', { headRefName: 'f/42' }),
    prRow(44, 'OPEN', { headRefName: 'f/44', isDraft: true })]);
  w.push();
  try {
    register(jumpEntries('cj3'));
    await cardIn('cj3-group', 'batch');
    const draft = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [44] });
    assert.equal(draft.status, 200);
    assert.equal(draft.body.ok, false);
    assert.match(draft.body.output, /#44/);
    assert.deepEqual(jumpFiles(w.web), []);
    assert.deepEqual((await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41, 'x'] })).body, { error: 'bad prs' });
    assert.equal((await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41, 'x'] })).status, 400);
    const nope = await jumpPost({ project: 'cj3-web', path: 'nope', prs: [41] });
    assert.deepEqual([nope.status, nope.body], [400, { error: 'not a watched submodule' }]);
    const nobody = await jumpPost({ project: 'nobody', path: 'contracts', prs: [41] });
    assert.deepEqual([nobody.status, nobody.body], [400, { error: 'bad project' }]);
    const evil = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41] }, { Origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    assert.deepEqual(jumpFiles(w.web), []);

    const ok = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [42, 41] });
    assert.equal(ok.body.ok, true, JSON.stringify(ok.body));
    assert.match(ok.body.slug, /^\d{8}-\d{6}-contracts-jump-contracts$/);
    const text = readFileSync(path.join(w.web, '.plans', ok.body.slug + '.md'), 'utf8');
    assert.ok(text.includes('- **Contracts jump**: contracts'));
    const i41 = text.indexOf('- **Waits for**: cj3-api PR #41 merged'), i42 = text.indexOf('- **Waits for**: cj3-api PR #42 merged');
    assert.ok(i41 > 0 && i42 > i41, 'one Waits for line per PR, in number order');
    assert.match(ok.body.output, /git push origin main/);
    assert.match(ok.body.output, /It starts by itself when #41, #42 are merged\./);
    const p = await settle(async () => { const x = await plan('cj3-web', ok.body.slug); return x && x.waits && x.waits.length === 2 && x; }, 'the plan waits');
    assert.deepEqual(p.waits.map((x) => x.met), [false, false]);
    const blocked = await cardIn('cj3-group', 'blocked');
    assert.equal(blocked.blockers[0].slug, ok.body.slug);
    assert.equal(blocked.blockers[0].pushed, false);
    assert.match(blocked.blockers[0].push, /git push origin main/);
    const again = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41] });
    assert.equal(again.body.ok, false);
    assert.equal(jumpFiles(w.web).length, 1);
    // more than 50 PRs is a bad request
    const many = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: Array.from({ length: 51 }, (_, i) => i + 1) });
    assert.deepEqual([many.status, many.body], [400, { error: 'bad prs' }]);
    // the owner pushes the plan: the card says pushed
    git(w.web, 'add', '--', '.plans/' + ok.body.slug + '.md');
    git(w.web, 'commit', '-qm', 'docs(plans): add contracts jump plan for contracts');
    git(w.web, 'push', '-q', 'origin', 'main');
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.blockers[0] && c.blockers[0].pushed === true && c; }, 'pushed ✓');

    // archived, but its PR is open: still blocked (by the open jump PR, not by the file)
    mkdirSync(path.join(w.web, '.plans', 'done'), { recursive: true });
    renameSync(path.join(w.web, '.plans', ok.body.slug + '.md'), path.join(w.web, '.plans', 'done', ok.body.slug + '.md'));
    setPrs('cj3-web', [prRow(9, 'OPEN', { headRefName: 'auto/' + ok.body.slug })]);
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.state === 'blocked' && c.blockers.some((b) => b.archived && b.pr && b.pr.number === 9) && c; },
      'blocked by the open jump PR');
    // the open PRs of this repo cannot be read: an unknown PR state blocks
    writeFileSync(path.join(ghData('cj3-web'), 'fail-list'), 'HTTP 502');
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.state === 'blocked' && c.blockers.some((b) => b.slug === null && b.error) && c; },
      'blocked by an unknown PR state');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'no auto-launch: the PRs are not merged');
  } finally {
    try { unlinkSync(path.join(ghData('cj3-web'), 'fail-list')); } catch {}
    unregister(['cj3-api', 'cj3-web']);
  }
});

test('contracts jump: with no open upstream PR the card offers "jump now", and its plan has no Waits for line', async () => {
  const w = subWorld('cj4');
  setPrs('cj4-api', []);
  // an open PR of the project that is not a jump PR does not block
  setPrs('cj4-web', [prRow(7, 'OPEN', { headRefName: 'feat/other' }), prRow(8, 'OPEN', { headRefName: 'auto/20261101-000000-other-plan' })]);
  w.push();
  const stamps = [];
  try {
    register(jumpEntries('cj4'));
    await cardIn('cj4-group', 'now');
    const r = await jumpPost({ project: 'cj4-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    const f = path.join(w.web, '.plans', r.body.slug + '.md');
    assert.doesNotMatch(readFileSync(f, 'utf8'), /Waits for/);
    assert.match(r.body.output, /Launch it by hand after the push/);
    await cardIn('cj4-group', 'blocked');
    unlinkSync(f);
    await cardIn('cj4-group', 'now');
    // Confirm never overwrites: files with the names of the next seconds exist (empty, so they block nothing)
    for (let s = 0; s < 6; s++) {
      const name = jumpSlug('contracts', planStamp(new Date(Date.now() + s * 1000))) + '.md';
      writeFileSync(path.join(w.web, '.plans', name), 'kept');
      stamps.push(path.join(w.web, '.plans', name));
    }
    const exists = await jumpPost({ project: 'cj4-web', path: 'contracts', prs: [] });
    assert.equal(exists.body.ok, false);
    assert.match(exists.body.output, /A plan with this name exists/);
    for (const s of stamps) assert.equal(readFileSync(s, 'utf8'), 'kept', 'the file is not overwritten');
  } finally {
    for (const s of stamps) try { unlinkSync(s); } catch {}
    unregister(['cj4-api', 'cj4-web']);
  }
});

// the conductor path (plan 3e D6, D9, D10): dash ledger, dash jump, dash push and dash launch of a jump plan
const jumpPushable = (web) => { git(web, 'config', 'user.name', 'Ana Example'); git(web, 'config', 'user.email', 'ana@example.test'); };
const jumpTrust = (name) => { try { return JSON.parse(readFileSync(path.join(stateDir(name), 'jump-plans.json'), 'utf8')); } catch { return null; } };

test('contracts jump: dash ledger prints the card; dash jump writes the plan; dash push and dash launch take it unchanged, not edited or hand-written', async () => {
  const w = subWorld('cj9');
  setPrs('cj9-api', []);
  setPrs('cj9-web', []);
  jumpPushable(w.web);
  w.push();
  try {
    register(jumpEntries('cj9'));
    const card = await cardIn('cj9-group', 'now');
    let d = dashRun('ledger', 'cj9-group');
    assert.equal(d.code, 0, d.stderr);
    assert.ok(d.stdout.includes('contracts cj9-web contracts: now (pin ' + card.pin.slice(0, 7) + ', tip ' + card.tip.slice(0, 7) + ')'), d.stdout);
    const led = await getLedger('cj9-group');
    for (const p of led.body.projects) assert.ok('bootstrap' in p && 'upgradeRun' in p, JSON.stringify(p));
    // a path that is not watched, and a project with no bootstrap.json
    d = dashRun('jump', 'cj9-web', 'nope');
    assert.deepEqual([d.code, d.stderr.trim()], [1, 'dash: 400 not a watched submodule']);
    d = dashRun('upgrade', 'cj9-web');
    assert.deepEqual([d.code, d.stderr.trim()], [1, 'dash: nothing to upgrade']);
    d = dashRun('jump', 'cj9-web', 'contracts');
    assert.equal(d.code, 0, d.stderr);
    const [, slug] = d.stdout.match(/^wrote: (\S+)\n/) || [];
    assert.match(slug || '', /^\d{8}-\d{6}-contracts-jump-contracts$/, d.stdout);
    assert.equal(d.stdout, 'wrote: ' + slug + '\nWrote .plans/' + slug + '.md. Launch it by hand after the push.\n', 'no git push line');
    const file = path.join(w.web, '.plans', slug + '.md');
    const text = readFileSync(file, 'utf8');
    assert.equal(jumpTrust('cj9-web')[slug], createHash('sha256').update(text).digest('hex'));
    // one edited line: no validation log is a refusal for both
    writeFileSync(file, text.replace('## Goal', '## Goal\n\nEdited by hand.'));
    assert.deepEqual(await pushGo('cj9-web', [slug]), { status: 409, body: { error: 'validate the plan first: ' + slug } });
    assert.deepEqual(await launchGo('cj9-web', slug), { status: 409, body: { error: 'validate the plan first' } });
    // a hand-written plan with a Contracts jump line and no log
    writeFileSync(path.join(w.web, '.plans', 'hand.md'), '# Plan: hand\n\n- **Base**: main\n- **Contracts jump**: contracts\n\n## Goal\n\nx\n');
    assert.deepEqual(await pushGo('cj9-web', ['hand']), { status: 409, body: { error: 'validate the plan first: hand' } });
    assert.deepEqual(await launchGo('cj9-web', 'hand'), { status: 409, body: { error: 'validate the plan first' } });
    unlinkSync(path.join(w.web, '.plans', 'hand.md'));
    // the server's own text: pushed and launched with no log
    writeFileSync(file, text);
    d = dashRun('push', 'cj9-web', slug);
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 1 file\)\n$/);
    assert.equal(git(path.join(tmp, 'cj9-web-origin.git'), 'show', 'main:.plans/' + slug + '.md'), text.trimEnd());
    assert.equal((await launchGo('cj9-web', slug)).status, 200);
  } finally { unregister(['cj9-api', 'cj9-web']); }
});

test('contracts jump: a jump plan with PRs (Waits for lines) is pushed with dash push, and dash launch refuses it', async () => {
  const w = subWorld('cj10');
  setPrs('cj10-api', [prRow(41, 'OPEN', { headRefName: 'f/41' })]);
  setPrs('cj10-web', []);
  jumpPushable(w.web);
  w.push();
  try {
    register(jumpEntries('cj10'));
    const card = await cardIn('cj10-group', 'batch');
    const d0 = dashRun('ledger', 'cj10-group');
    assert.ok(d0.stdout.includes('contracts cj10-web contracts: batch (pin ' + card.pin.slice(0, 7) + ', tip ' + card.tip.slice(0, 7) + ', PRs #41)'), d0.stdout);
    const d = dashRun('jump', 'cj10-web', 'contracts', '--pr', '41');
    assert.equal(d.code, 0, d.stderr);
    const slug = d.stdout.split('\n')[0].slice('wrote: '.length);
    assert.match(d.stdout, /It starts by itself when #41 is merged\.\n$/);
    const p = dashRun('push', 'cj10-web', slug);
    assert.equal(p.code, 0, p.stderr);
    assert.deepEqual(await launchGo('cj10-web', slug), { status: 409, body: { error: 'the plan waits for its Waits for lines: the watcher starts it when they are met' } });
  } finally { unregister(['cj10-api', 'cj10-web']); }
});

test('contracts jump: a pin that is not behind gives no event and nothing to jump; setup errors give one submodule-error', async () => {
  subWorld('cj5');
  setPrs('cj5-api', []);
  const bad = makeRepo('cj5-bad', { script: BASE_SCRIPT });
  const nobase = makeRepo('cj5-nobase');
  try {
    register([...jumpEntries('cj5'),
      { name: 'cj5-bad', root: bad, group: 'cj5-group', watchSubmodules: ['nothere'] },
      { name: 'cj5-nobase', root: nobase, group: 'cj5-group', watchSubmodules: ['contracts'] }]);
    const c = await settle(async () => { const r = await getLedger('cj5-group');
      return r.status === 200 && r.body.contracts.find((x) => x.project === 'cj5-web' && x.state === 'up-to-date'); }, 'up-to-date');
    assert.equal(c.behind, false);
    assert.equal(c.relation, 'equal');
    const r = await jumpPost({ project: 'cj5-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /Nothing to jump/);
    await ticks(3);
    assert.equal(ofType(await events('cj5-web'), 'submodule-behind').length, 0);
    const be = ofType(await events('cj5-bad'), 'submodule-error');
    assert.deepEqual(be.map((e) => [e.path, e.reason]), [['nothere', 'submodule not initialized in the main checkout']]);
    const ne = ofType(await events('cj5-nobase'), 'submodule-error');
    assert.deepEqual(ne.map((e) => e.reason), ['no BASE_BRANCH in auto-pipeline.sh']);
    const all = (await getLedger('cj5-group')).body.contracts;
    assert.deepEqual(all.map((x) => [x.project, x.path]), [['cj5-bad', 'nothere'], ['cj5-nobase', 'contracts'], ['cj5-web', 'contracts']], 'sorted by project and path');
    assert.equal(all[0].state, 'error');
    assert.equal(all[0].error, 'submodule not initialized in the main checkout');
    // Confirm on an error card is refused, with the reason, and writes nothing
    const onErr = await jumpPost({ project: 'cj5-bad', path: 'nothere', prs: [] });
    assert.equal(onErr.body.ok, false);
    assert.match(onErr.body.output, /^Cannot jump: submodule not initialized in the main checkout$/);
    assert.deepEqual(jumpFiles(bad), []);
    // a path that is no longer watched leaves watch.json
    assert.ok('nothere' in watchJson('cj5-bad').subs);
    unregister(['cj5-bad']);
    register([{ name: 'cj5-bad', root: bad, group: 'cj5-group' }]);
    await settle(() => watchJson('cj5-bad') && !('nothere' in watchJson('cj5-bad').subs), 'the path leaves subs');
  } finally { unregister(['cj5-api', 'cj5-web', 'cj5-bad', 'cj5-nobase']); }
});

test('contracts jump: a pin on another upstream branch, pushed from another clone, gives the diverged card, not an error', async () => {
  const w = subWorld('cj7');
  setPrs('cj7-api', []);
  const clone = path.join(tmp, 'cj7-clone');
  try {
    // the upstream gets a side branch; another clone of the web repo pins it and pushes, so the main checkout's
    // submodule gets the pinned commit only through the watcher's fetches
    git(w.api, 'checkout', '-q', '-b', 'side');
    writeFileSync(path.join(w.api, 'schema.txt'), 'side');
    git(w.api, 'commit', '-qam', 'side'); git(w.api, 'push', '-q', 'origin', 'side');
    const side = git(w.api, 'rev-parse', 'HEAD');
    git(w.api, 'checkout', '-q', 'main');
    git(tmp, 'clone', '-q', path.join(tmp, 'cj7-web-origin.git'), clone);
    git(clone, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init');
    git(path.join(clone, 'contracts'), 'fetch', '-q', 'origin', 'side');
    git(path.join(clone, 'contracts'), 'checkout', '-q', side);
    git(clone, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-qam', 'pointer at side');
    git(clone, 'push', '-q', 'origin', 'main');
    register(jumpEntries('cj7'));
    const c = await cardIn('cj7-group', 'diverged');
    assert.equal(c.relation, 'ahead', 'the side commit is one ahead of main');
    assert.equal(c.pin, side);
    assert.equal(ofType(await events('cj7-web'), 'submodule-error').length, 0);
    // Confirm on a diverged card is refused and writes nothing
    const r = await jumpPost({ project: 'cj7-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /ahead of origin\/main or on another line/);
    assert.deepEqual(jumpFiles(w.web), []);
  } finally { unregister(['cj7-api', 'cj7-web']); }
});

test('contracts jump: Confirm refuses a project whose plans folder is not <root>/.plans', async () => {
  const w = subWorld('cj8');
  setPrs('cj8-api', []);
  w.push();
  const elsewhere = path.join(tmp, 'cj8-plans');
  mkdirSync(elsewhere, { recursive: true });
  try {
    register([{ name: 'cj8-api', root: w.api },
      { name: 'cj8-web', root: w.web, group: 'cj8-group', watchSubmodules: ['contracts'], plansDir: elsewhere }]);
    await cardIn('cj8-group', 'now');
    const r = await jumpPost({ project: 'cj8-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /A jump plan must go into .*\/\.plans\/: the launcher reads only that folder on origin\/main\./);
    assert.deepEqual(readdirSync(elsewhere).filter((f) => f.includes('-contracts-jump-')), []);
    assert.deepEqual(jumpFiles(w.web), []);
  } finally { unregister(['cj8-api', 'cj8-web']); }
});

test('contracts jump: Settings keep the good submodule paths and name the dropped ones', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const root = makeRepo('cj6-set');
  const root2 = makeRepo('cj6-set2');
  try {
    const r = await post('/api/registry', { projects: [...registry(),
      { name: 'cj6-set', root, watchSubmodules: 'contracts, ../x, libs/api' },
      { name: 'cj6-set2', root: root2, watchSubmodules: '../y' }] });
    assert.equal(r.ok, true);
    assert.ok(r.warnings.some((w) => /^cj6-set: submodule path not kept: \.\.\/x$/.test(w)), JSON.stringify(r.warnings));
    const saved = registry();
    assert.deepEqual(saved.find((e) => e.name === 'cj6-set').watchSubmodules, ['contracts', 'libs/api']);
    assert.equal('watchSubmodules' in saved.find((e) => e.name === 'cj6-set2'), false);
  } finally { writeFileSync(regFile(), oldText); }
});

test('insights ledger: the watcher adds one line for a finished run, no second line on later ticks, and none for a generic project', async () => {
  const finishedRun = (root) => {
    const runs = path.join(root, '.plans', 'auto-runs');
    writeFileSync(path.join(runs, 'demo-run.log'), [
      JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess-ledger-1' }),
      JSON.stringify({ type: 'result', session_id: 'sess-ledger-1', model_usage_since_last_result: { 'model-demo': { costUSD: 1.5 } } }),
    ].join('\n') + '\n');
    writeFileSync(path.join(runs, 'demo-run.md'), '# Auto-pipeline run: demo-run\n\n- **Outcome**: needs-you\n\n## Status: PR OPEN\n');
  };
  const root = makeRepo('ledger-demo');
  const generic = makeRepo('ledger-generic', { pipeline: false });   // no auto-pipeline.sh: not in the ledger
  finishedRun(root);
  finishedRun(generic);
  const ledger = path.join(home, '.claude', 'pipeline-dashboard', 'insights.jsonl');
  const all = () => (existsSync(ledger) ? readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ours = () => all().filter((l) => l.project === 'ledger-demo' && l.slug === 'demo-run');
  try {
    register([{ name: 'ledger-generic', root: generic }, { name: 'ledger-demo', root }]);
    const found = await settle(() => ours().length && ours(), 'the ledger line of ledger-demo/demo-run');
    assert.equal(found.length, 1);
    assert.equal(found[0].cost, 1.5);
    assert.equal(found[0].outcome, 'needs-you');
    await ticks(3);
    assert.equal(ours().length, 1, 'later ticks add no second line');
    assert.equal(all().filter((l) => l.project === 'ledger-generic').length, 0, 'a generic-flavor project is not in the ledger');
  } finally { unregister(['ledger-demo', 'ledger-generic']); }
});

const SKILL_DIR = path.join(path.dirname(SCRIPT), '..', '..', 'skills', 'bootstrap-project');
const OLD_UPGRADE = '0000000000000000';
// the status file of an upgrade run whose draft PR #<n> is of the templates hash OLD_UPGRADE
const upgradeRunFile = (root, n, hash = OLD_UPGRADE) => writeFileSync(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json'),
  JSON.stringify({ state: 'pr', hash, branch: 'auto/bootstrap-upgrade-' + OLD_UPGRADE, pr: { number: n, url: 'https://github.com/o/r/pull/' + n } }));
const staleNotes = (name) => notes().filter((l) => l.includes(name + ' · upgrade PR stale'));

test('a stale upgrade PR gives one upgrade-stale event and one notification', async () => {
  // a repo set up with /bootstrap-project, then one answer changes: render.mjs --status says outdated
  const root = makeRepo('upgstale');
  gitRemote(root, 'upgstale');
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [path.join(SKILL_DIR, 'scripts', 'render.mjs'), root, '--stage', path.join(tmp, 'upgstale-stage'), '--apply', 'new'],
    { stdio: 'ignore' });
  const params = JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  setPrs('upgstale', [prRow(41, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  upgradeRunFile(root, 41);
  // a repo with the same stale status file and an open PR, but no bootstrap.json: the status is "missing"
  const noBoot = makeRepo('upgnoboot');
  gitRemote(noBoot, 'upgnoboot');
  setPrs('upgnoboot', [prRow(42, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  upgradeRunFile(noBoot, 42);
  try {
    register([{ name: 'upgstale', root }, { name: 'upgnoboot', root: noBoot }]);
    const ev = await settle(async () => { const e = ofType(await events('upgstale'), 'upgrade-stale'); return e.length && e; }, 'upgrade-stale');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].number, 41);
    assert.equal(ev[0].prHash, OLD_UPGRADE);
    assert.match(ev[0].hash, /^[0-9a-f]{16}$/);
    assert.notEqual(ev[0].hash, OLD_UPGRADE);
    assert.equal(ev[0].url, 'https://github.com/o/r/pull/41');
    assert.equal(ev[0].branch, 'auto/bootstrap-upgrade-' + OLD_UPGRADE);
    // the notification is sent after the event is written
    const line = await until(() => staleNotes('upgstale')[0], 'the upgrade-stale notification');
    assert.ok(line.includes('/?proj=upgstale'), line);
    assert.ok(line.includes('PR #41'), line);
    assert.equal(watchJson('upgstale').upgradeStale, '41:' + ev[0].hash);
    // no repeat on later ticks
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no second event');
    assert.equal(staleNotes('upgstale').length, 1, 'no second notification');
    // no bootstrap.json: no event, no key
    assert.equal(ofType(await events('upgnoboot'), 'upgrade-stale').length, 0, 'a missing bootstrap.json gives no event');
    assert.equal(watchJson('upgnoboot')?.upgradeStale ?? null, null);
    // a PR of the current hash is not stale: the key clears, with no new event
    upgradeRunFile(root, 41, ev[0].hash);
    await settle(() => watchJson('upgstale')?.upgradeStale === null, 'the key cleared');
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no event for a PR of the current hash');
    assert.equal(staleNotes('upgstale').length, 1);
    // a failed PR list read keeps the last good list, whose PR state can be old: no event while gh fails
    const failList = path.join(ghDir, 'upgstale', 'fail-list');
    writeFileSync(failList, 'gh: network down');
    await ticks(2);
    upgradeRunFile(root, 41);
    await ticks(2);
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no event while the PR list cannot be read');
    assert.equal(watchJson('upgstale').upgradeStale, null, 'the key stays while the PR list cannot be read');
    unlinkSync(failList);
    await settle(async () => ofType(await events('upgstale'), 'upgrade-stale').length === 2, 'the event after the PR list reads again');
  } finally { unregister(['upgstale', 'upgnoboot']); }
});

test('a templates status that is still being refreshed gives no upgrade-stale event for a PR of the new hash', async () => {
  // a set-up repo whose status the page has read once: the cache holds hash A
  const root = makeRepo('upgbusy');
  gitRemote(root, 'upgbusy');
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  const render = path.join(SKILL_DIR, 'scripts', 'render.mjs');
  execFileSync(process.execPath, [render, root, '--stage', path.join(tmp, 'upgbusy-stage'), '--apply', 'new'], { stdio: 'ignore' });
  // one answer changes after the apply: the status is outdated with hash A
  const params = JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  try {
    register([{ name: 'upgbusy', root }]);
    const stateOf = async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).find((x) => x.name === 'upgbusy');
    const st = await until(async () => { const s = await stateOf(); return s?.bootstrapHash && s.bootstrap === 'outdated' && s; }, 'the outdated status of upgbusy');
    const hashA = st.bootstrapHash;
    // a second answer changes (hash B), and an upgrade run of hash B opens PR #43 at once: the PR is up to date
    params.stack.commands.lint = 'node --check main.mjs';
    writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
    const hashB = JSON.parse(execFileSync(process.execPath, [render, root, '--status'], { encoding: 'utf8' })).hash;
    assert.match(hashB, /^[0-9a-f]{16}$/);
    assert.notEqual(hashB, hashA);
    setPrs('upgbusy', [prRow(43, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + hashB })]);
    await ticks(2);
    writeFileSync(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json'), JSON.stringify({ state: 'pr', hash: hashB,
      branch: 'auto/bootstrap-upgrade-' + hashB, pr: { number: 43, url: 'https://github.com/o/r/pull/43' } }));
    // the watcher is the first reader after the change (nothing reads /api/state here): its tick starts the
    // refresh and still gets hash A, which must not make PR #43 stale
    await ticks(3);
    await until(async () => (await stateOf())?.bootstrapHash === hashB, 'the refreshed templates status');
    await ticks(2);
    assert.equal(ofType(await events('upgbusy'), 'upgrade-stale').length, 0, 'no event from the old hash of a refresh that still runs');
    assert.equal(watchJson('upgbusy')?.upgradeStale ?? null, null);
  } finally { unregister(['upgbusy']); }
});

test("the dashboard's own repo gets no upgrade-stale event, also with an open upgrade PR of older templates", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';   // docs-media exits on import without a Chrome unless it is not the main module
  const { copyDashboard } = await import('../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own-upgrade');
  const ownHome = path.join(box, 'home');
  mkdirSync(path.join(ownHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  const script = copyDashboard(dash);
  gitRemote(dash, 'claude-config');
  // the copy is an outdated bootstrap project with an open upgrade PR of older templates: any other repo gets the event
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  mkdirSync(path.join(dash, '.claude'), { recursive: true });
  writeFileSync(path.join(dash, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [path.join(dash, 'skills', 'bootstrap-project', 'scripts', 'render.mjs'), dash,
    '--stage', path.join(box, 'stage'), '--apply', 'new'], { stdio: 'ignore' });
  const params = JSON.parse(readFileSync(path.join(dash, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(dash, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  mkdirSync(path.join(dash, '.plans', 'auto-runs'), { recursive: true });
  upgradeRunFile(dash, 44);
  setPrs('claude-config', [prRow(44, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  register([{ name: 'dash', root: dash }], ownHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(ownHome, p, q), script);
  extraServers.push(own);
  try {
    await seen('dash', ownHome, p);
    // real time: the templates status is read in the background (render.mjs --status); later ticks use it
    await sleep(3000);
    await ticks(3, p);
    assert.equal(ofType(await events('dash', p), 'upgrade-stale').length, 0, "no event for the dashboard's own repo");
    assert.equal(watchJson('dash', ownHome)?.upgradeStale ?? null, null);
  } finally { await stop(own); }
});

test('insights ledger: the watcher logs a run it cannot read once, also when the run fails again', async () => {
  const root = makeRepo('ledger-broken');
  const runs = path.join(root, '.plans', 'auto-runs');
  const bad = path.join(runs, 'broken-run.log');
  mkdirSync(bad);   // a folder: the read fails with EISDIR
  writeFileSync(path.join(runs, 'broken-run.md'), '# Auto-pipeline run: broken-run\n\n- **Outcome**: needs-you\n\n## Status: PR OPEN\n');
  const said = () => server.out().split('\n').filter((l) => l.includes('watcher: insights: cannot read') && l.includes(bad)).length;
  try {
    register([{ name: 'ledger-broken', root }]);
    await settle(() => said() >= 1, 'the cannot-read line');
    // a new file in the folder changes its time, so the run is tried (and fails) again
    writeFileSync(path.join(bad, 'more.txt'), 'x');
    await ticks(3);
    assert.equal(said(), 1, 'the same error path is logged once');
  } finally { unregister(['ledger-broken']); }
});

// ---- cross-repo tickets: related repos, needs-triage ----
const RELATED_SCRIPT = PIPE_SCRIPT + `printf '%s\\n' "$DASH_RELATED_REPOS" >> "$(dirname "$0")/related.log"\n`
  // the group roots for the read-only git -C rules, one launch per line (| between roots)
  + `printf '%s\\n' "$(printf '%s' "$DASH_LOCAL_REPOS" | tr '\\n' '|')" >> "$(dirname "$0")/local.log"\n`;
const localLog = (root) => { const f = path.join(root, '.claude', 'scripts', 'local.log'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').slice(0, -1) : []; };
const relatedLog = (root) => { const f = path.join(root, '.claude', 'scripts', 'related.log'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').slice(0, -1) : []; };
const setIssues = (name, items, full = false) => writeFileSync(path.join(ghData(name), 'issues.json'), JSON.stringify({ full, items }));
const issue = (n, at = '2026-11-28T09:00:00Z') => ({ number: n, title: 'Total is null', url: 'https://example.test/issues/' + n, createdAt: at });
const ghCalls = (name) => { const f = path.join(ghDir, name, 'calls.log'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };
const triNotes = (name, n) => notes().filter((l) => l.includes(name + ' · needs triage · #' + n));

test('cross-repo tickets: a launch and a resume get the related repos of the group; no group gives an empty value', async () => {
  const slug = '20261128-090000-x';
  const web = makeRepo('ct-web', { plans: { [slug]: planText([]) }, script: RELATED_SCRIPT });
  gitRemote(web, 'ct-web');
  const api = makeRepo('ct-api', { pipeline: false });
  gitRemote(api, 'ct-api');
  const nogit = makeRepo('ct-nogit', { pipeline: false });
  const other = makeRepo('ct-other', { pipeline: false });
  gitRemote(other, 'ct-other');
  const lone = makeRepo('ct-lone', { plans: { [slug]: planText([]) }, script: RELATED_SCRIPT });
  gitRemote(lone, 'ct-lone');
  const want = { group: 'ct-group', self: 'example/ct-web', related: [{ repo: 'example/ct-api', project: 'ct-api', short: '' }] };
  try {
    register([{ name: 'ct-web', root: web, group: 'ct-group' }, { name: 'ct-api', root: api, group: 'ct-group' },
      { name: 'ct-nogit', root: nogit, group: 'ct-group' }, { name: 'ct-other', root: other, group: 'ct-group2' },
      { name: 'ct-lone', root: lone }]);
    await post('/api/launch', { project: 'ct-web', items: [{ slug, mode: 'pr' }] });
    await until(() => relatedLog(web).length === 1, 'the launch line');
    assert.deepEqual(JSON.parse(relatedLog(web)[0]), want);
    // the roots of the other projects of the group (also one with no git remote), not of another group
    await until(() => localLog(web).length === 1, 'the launch line of the group roots');
    assert.deepEqual(localLog(web)[0].split('|').sort(), [api, nogit].sort());
    await post('/api/resume', { project: 'ct-web', slug });
    await until(() => relatedLog(web).length === 2, 'the resume line');
    assert.deepEqual(JSON.parse(relatedLog(web)[1]), want);
    // Clean up run with the artifacts removes the run files of the tickets too
    const runs = path.join(web, '.plans', 'auto-runs');
    for (const f of ['-related.json', '-pr-body-live.md']) writeFileSync(path.join(runs, slug + f), 'x');
    assert.equal((await post('/api/cleanup', { project: 'ct-web', slug, artifacts: true })).ok, true);
    for (const f of ['-related.json', '-pr-body-live.md']) assert.ok(!existsSync(path.join(runs, slug + f)), 'removed: ' + slug + f);
    await post('/api/launch', { project: 'ct-lone', items: [{ slug, mode: 'pr' }] });
    await until(() => relatedLog(lone).length === 1, 'the line of the project with no group');
    assert.equal(relatedLog(lone)[0], '');
    await until(() => localLog(lone).length === 1, 'the roots line of the project with no group');
    assert.equal(localLog(lone)[0], '', 'no group: no roots');
  } finally { unregister(['ct-web', 'ct-api', 'ct-nogit', 'ct-other', 'ct-lone']); }
});

test('cross-repo tickets: the watcher reads needs-triage issues, notifies each new one once, and keeps its baseline', async () => {
  const root = makeRepo('ct-tri', { pipeline: false });
  gitRemote(root, 'ct-tri');
  setIssues('ct-tri', [issue(89)]);
  const triEvents = async () => ofType(await events('ct-tri'), 'triage-ticket');
  try {
    register([{ name: 'ct-tri', root, group: 'ct-group3' }]);
    // the first read is a baseline: no event, no notification
    await settle(() => JSON.stringify(watchJson('ct-tri')?.triage) === '[89]', 'the baseline [89]');
    assert.deepEqual(await triEvents(), []);
    assert.deepEqual(triNotes('ct-tri', 89), []);
    assert.ok(ghCalls('ct-tri').includes('repos/{owner}/{repo}/issues?labels=from-pipeline,needs-triage&state=open&per_page=100'), 'the triage query');
    // a new issue: one event and one notification that opens the checklist of the group
    setIssues('ct-tri', [issue(89), issue(90, '2026-11-28T10:00:00Z')]);
    const ev = await settle(async () => { const e = await triEvents(); return e.length && e; }, 'the triage-ticket event');
    assert.deepEqual({ ...ev[0], at: undefined }, { at: undefined, project: 'ct-tri', type: 'triage-ticket', number: 90,
      title: 'Total is null', url: 'https://example.test/issues/90' });
    await settle(() => triNotes('ct-tri', 90).length === 1, 'the notification of #90');
    assert.ok(triNotes('ct-tri', 90)[0].includes('?checklist=ct-group3&issue=90'), triNotes('ct-tri', 90)[0]);
    await ticks(2);
    await quiet();
    assert.equal(triNotes('ct-tri', 90).length, 1, 'one notification');
    assert.equal((await triEvents()).length, 1, 'one event');
    // GET /api/ledger has the triage items, newest first
    const led = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.items?.length === 2 && r.body; }, 'the ledger triage');
    assert.deepEqual(led.triage.items[0], { project: 'ct-tri', repo: 'example/ct-tri', number: 90, title: 'Total is null',
      url: 'https://example.test/issues/90', createdAt: '2026-11-28T10:00:00Z' });
    assert.equal(led.triage.items[1].number, 89);
    assert.deepEqual(led.triage.errors, []);
    assert.equal(led.triage.full, false);
    // the route guard of every /api/* route
    assert.equal((await getLedger('ct-group3', { Origin: 'https://evil.example' })).status, 403);
    // a failed read keeps the baseline and the items of the last good read
    writeFileSync(path.join(ghData('ct-tri'), 'fail-issues'), 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.errors?.length && r.body; }, 'the triage error');
    assert.equal(bad.triage.errors[0].project, 'ct-tri');
    assert.match(bad.triage.errors[0].error, /^HTTP 502/);
    assert.equal(bad.triage.items.length, 2, 'the items of the last good read stay');
    await ticks(2);
    assert.deepEqual(watchJson('ct-tri').triage, [89, 90]);
    assert.equal((await triEvents()).length, 1);
    unlinkSync(path.join(ghData('ct-tri'), 'fail-issues'));
    setIssues('ct-tri', [issue(90, '2026-11-28T10:00:00Z')]);
    await settle(() => JSON.stringify(watchJson('ct-tri')?.triage) === '[90]', 'the triage [90]');
    assert.equal((await triEvents()).length, 1, 'a closed issue gives no event');
    // a full page: an issue that drops off the page and comes back does not notify again
    const page = Array.from({ length: 100 }, (_, i) => issue(1000 + i));
    setIssues('ct-tri', page, true);
    await settle(async () => (await triEvents()).some((e) => e.number === 1000), 'the event of #1000');
    await settle(() => (watchJson('ct-tri')?.triage || []).includes(1099), 'the full baseline');
    setIssues('ct-tri', page.slice(1), true);
    await ticks(2);
    assert.ok(watchJson('ct-tri').triage.includes(1000), 'the full page keeps the old number');
    setIssues('ct-tri', page, true);
    await ticks(2);
    assert.equal((await triEvents()).filter((e) => e.number === 1000).length, 1, 'no second event for #1000');
    // the 99-item page above was full too: wait for the tick that read the 100-item page again (a slow tick takes over 1 s)
    const full = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.full && r.body.triage.items?.length === 100 && r.body; }, 'full: true with the 100-item page');
    assert.equal(full.triage.items.length, 100);
  } finally { unregister(['ct-tri']); }
});

test('cross-repo tickets: one triage reader per repo, and a project that leaves its group gets a new baseline', async () => {
  const a = makeRepo('ct-dup-a', { pipeline: false });
  const b = makeRepo('ct-dup-b', { pipeline: false });
  for (const r of [a, b]) { git(r, 'init', '-q'); git(r, 'remote', 'add', 'origin', 'https://github.com/example/ct-dup.git'); }
  setIssues('ct-dup-a', [issue(5)]);
  // a baseline of ct-dup-b from a time when it was the reader: stale, it must not count when b reads again
  mkdirSync(stateDir('ct-dup-b'), { recursive: true });
  writeFileSync(path.join(stateDir('ct-dup-b'), 'watch.json'), JSON.stringify({ triage: [1] }));
  try {
    register([{ name: 'ct-dup-a', root: a, group: 'ct-group5' }, { name: 'ct-dup-b', root: b, group: 'ct-group5' }]);
    await settle(() => JSON.stringify(watchJson('ct-dup-a')?.triage) === '[5]', 'the baseline [5]');
    setIssues('ct-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    await settle(async () => ofType(await events('ct-dup-a'), 'triage-ticket').length === 1, 'the event of #6');
    await settle(() => triNotes('ct-dup-a', 6).length === 1, 'the notification of #6');
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('ct-dup-a'), 'triage-ticket').length, 1);
    assert.equal(ofType(await events('ct-dup-b'), 'triage-ticket').length, 0, 'the second entry reads nothing');
    assert.equal(triNotes('ct-dup-b', 6).length, 0);
    assert.equal(triNotes('ct-dup-a', 6).length, 1);
    assert.ok(!ghCalls('ct-dup-b').includes('/issues?'), 'no triage call from the second entry');
    assert.equal(watchJson('ct-dup-b').triage, null, 'the second entry keeps no baseline');
    const led = await getLedger('ct-group5');
    assert.deepEqual(led.body.triage.items.filter((i) => i.number === 6).length, 1, 'the issue is listed once');
    // a failed read of the shared repo gives one error row, not one per registry entry
    writeFileSync(path.join(ghData('ct-dup-a'), 'fail-issues'), 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const r = await getLedger('ct-group5'); return r.body?.triage?.errors?.length && r.body; }, 'the triage error of ct-dup');
    assert.deepEqual(bad.triage.errors.map((e) => e.project), ['ct-dup-a']);
    unlinkSync(path.join(ghData('ct-dup-a'), 'fail-issues'));
    // ct-dup-a leaves the group: ct-dup-b reads now, with a new baseline, so #5 and #6 do not notify again
    setIssues('ct-dup-b', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'ct-dup-a' ? { name: e.name, root: e.root } : e)) }));
    await settle(() => watchJson('ct-dup-a')?.triage === null, 'triage null after the group is removed');
    await settle(() => JSON.stringify(watchJson('ct-dup-b')?.triage) === '[5,6]', 'the new baseline of ct-dup-b');
    await ticks(1);
    await quiet();
    assert.equal(ofType(await events('ct-dup-b'), 'triage-ticket').length, 0, 'the new reader gives no event for old issues');
    assert.equal(triNotes('ct-dup-b', 6).length, 0);
  } finally { unregister(['ct-dup-a', 'ct-dup-b']); }
});

test('cross-repo tickets: the notification subtitle has no link and no secret of the issue title', async () => {
  const root = makeRepo('ct-sub', { pipeline: false });
  gitRemote(root, 'ct-sub');
  setIssues('ct-sub', [issue(1)]);
  try {
    register([{ name: 'ct-sub', root, group: 'ct-group6' }]);
    await settle(() => JSON.stringify(watchJson('ct-sub')?.triage) === '[1]', 'the baseline [1]');
    setIssues('ct-sub', [issue(1), { ...issue(2), title: 'Total is null https://example.test/x?y=1 token=sk-test-0000' }]);
    const line = await settle(() => triNotes('ct-sub', 2)[0], 'the notification of #2');
    assert.ok(line.includes('-subtitle Total is null token=[redacted] -message'), line);
    assert.ok(!line.includes('example.test/x') && !line.includes('sk-test-0000'), line);
  } finally { unregister(['ct-sub']); }
});

test('cross-repo tickets: a project with no group makes no triage call', async () => {
  const root = makeRepo('ct-solo', { pipeline: false });
  gitRemote(root, 'ct-solo');
  try {
    register([{ name: 'ct-solo', root }]);
    await seen('ct-solo');
    assert.ok(!ghCalls('ct-solo').includes('/issues?'), ghCalls('ct-solo'));
    assert.equal(watchJson('ct-solo').triage, null);
  } finally { unregister(['ct-solo']); }
});

// ---- mute per project: the 🔔 of the project picker ----
// a POST that gives the status and the raw text (a 403 answer is plain text, so post() cannot read it)
const postRaw = async (p, data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  return { status: r.status, text: await r.text() };
};
const regEntry = (name) => registry().find((e) => e.name === name);

test('mute: POST /api/mute sets and clears mute, and Settings never change it', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const a = makeRepo('mu-a');
  const b = makeRepo('mu-b');
  try {
    register([{ name: 'mu-a', root: a }, { name: 'mu-b', root: b }]);
    assert.deepEqual(await post('/api/mute', { projects: ['mu-a'], mute: true }), { ok: true });
    assert.equal(regEntry('mu-a').mute, true);
    assert.equal('mute' in regEntry('mu-b'), false);
    const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    assert.equal(st.find((x) => x.name === 'mu-a').mute, true);
    assert.equal(st.find((x) => x.name === 'mu-b').mute, false);
    // ⚙ Settings opened now: its rows say mu-a is muted and mu-b is not
    const stale = (await (await fetch(`http://127.0.0.1:${port}/api/registry`)).json()).map((e) => ({ ...e, _orig: e.name }));
    // two saves at the same time both land
    const both = await Promise.all([post('/api/mute', { projects: ['mu-b'], mute: true }), post('/api/mute', { projects: ['mu-a'], mute: false })]);
    assert.deepEqual(both, [{ ok: true }, { ok: true }]);
    assert.equal(regEntry('mu-b').mute, true);
    assert.equal('mute' in regEntry('mu-a'), false);
    // bad bodies change nothing
    for (const bad of [{ mute: true }, { projects: [], mute: true }, { projects: ['gone'], mute: true },
      { projects: ['../x'], mute: true }, { projects: ['mu-a'], mute: 'yes' },
      // more than MUTE_MAX (100) names: the page sends a larger group in parts
      { projects: Array(101).fill('mu-a'), mute: true }]) {
      const r = await postRaw('/api/mute', bad);
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.equal(r.text, '{"error":"bad mute"}');
    }
    // a cross-site request is refused and changes nothing
    const evil = await postRaw('/api/mute', { projects: ['mu-a'], mute: true }, { Origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    assert.equal('mute' in regEntry('mu-a'), false);
    // Settings save the stale rows: the stored mute values stay, a posted mute is not kept
    assert.equal((await post('/api/registry', { projects: stale })).ok, true);
    assert.equal(regEntry('mu-b').mute, true, 'the stored mute stays');
    assert.equal('mute' in regEntry('mu-a'), false, 'a posted mute: true is not kept');
    // a rename in Settings (new name, old _orig) keeps the mute
    const rows = (await (await fetch(`http://127.0.0.1:${port}/api/registry`)).json()).map((e) => ({ ...e, _orig: e.name }));
    const renamed = rows.map((e) => (e.name === 'mu-b' ? { ...e, name: 'mu-b2' } : e));
    assert.equal((await post('/api/registry', { projects: renamed })).ok, true);
    assert.equal(regEntry('mu-b2').mute, true, 'a renamed entry keeps its mute');
    assert.equal(regEntry('mu-b'), undefined);
  } finally { writeFileSync(regFile(), oldText); }
});

test('mute: a muted project gets events but no notification', async () => {
  const web = makeRepo('mu-web', { plans: { a: '# Plan: a\n' } });
  report(web, 'a', 'RUNNING');
  const lines = () => notes().filter((l) => l.includes('?sel=mu-web%2Fa'));
  try {
    register([{ name: 'mu-web', root: web, mute: true }]);
    await settle(() => watchJson('mu-web')?.outcomes, 'the first tick');
    report(web, 'a', 'PR OPEN — https://example.test/pr/3');
    await settle(async () => ofType(await events('mu-web'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'needs-you'), 'needs-you');
    await ticks(2);
    await quiet();
    assert.deepEqual(lines(), [], 'a muted project gets no notification');
    // unmuted: the next outcome change notifies
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'mu-web' ? { name: e.name, root: e.root } : e)) }));
    await ticks(1);
    report(web, 'a', 'FAILED: test');
    await settle(() => lines().some((l) => l.includes('-title mu-web · run failed')), 'the notification after the unmute');
  } finally { unregister(['mu-web']); }
});

test('mute: a triage notification is skipped only when every entry on the repo is muted', async () => {
  const a = makeRepo('mt-dup-a', { pipeline: false });
  const b = makeRepo('mt-dup-b', { pipeline: false });
  for (const r of [a, b]) { git(r, 'init', '-q'); git(r, 'remote', 'add', 'origin', 'https://github.com/example/mt-dup.git'); }
  setIssues('mt-dup-a', [issue(5)]);
  try {
    register([{ name: 'mt-dup-a', root: a, group: 'mt-group', mute: true }, { name: 'mt-dup-b', root: b, group: 'mt-group' }]);
    await settle(() => JSON.stringify(watchJson('mt-dup-a')?.triage) === '[5]', 'the baseline [5]');
    // the reader mt-dup-a is muted, mt-dup-b on the same repo is not: the notification comes, with the label of mt-dup-b
    setIssues('mt-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    await settle(async () => ofType(await events('mt-dup-a'), 'triage-ticket').length === 1, 'the event of #6');
    await settle(() => triNotes('mt-dup-b', 6).length === 1, 'the notification of #6');
    assert.deepEqual(triNotes('mt-dup-a', 6), [], 'no notification names the muted reader');
    // every entry on the repo muted: the event comes, the notification does not
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'mt-dup-b' ? { ...e, mute: true } : e)) }));
    await ticks(1);
    setIssues('mt-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z'), issue(7, '2026-11-28T11:00:00Z')]);
    await settle(async () => ofType(await events('mt-dup-a'), 'triage-ticket').length === 2, 'the event of #7');
    await ticks(2);
    await quiet();
    assert.deepEqual([...triNotes('mt-dup-a', 7), ...triNotes('mt-dup-b', 7)], []);
    assert.equal(triNotes('mt-dup-b', 6).length, 1);
  } finally { unregister(['mt-dup-a', 'mt-dup-b']); }
});

// ---- permission gaps: the chat of an open "to PR" run gets the rules of --chat-rules ----
test('the chat of an open "to PR" run in its worktree gets the run rules; a merged PR and an older script get none', async () => {
  const slug = 'cr-plan';
  // a launcher with the --chat-rules case: it prints the exact push rule of the slug and a PR rule
  const rulesScript = `case "$1" in\n  --describe) echo '${JSON.stringify(MODES)}'; exit 0 ;;\n`
    + `  --chat-rules) printf '%s\\n' "$(printf '%s' "$DASH_LOCAL_REPOS" | tr '\\n' '|')" >> "$(dirname "$0")/chat-local.log"; echo "Bash(git push -u origin auto/$2)"; echo "Bash(gh pr edit*)"; exit 0 ;;\nesac\n`
    + `echo "$*" >> "$(dirname "$0")/args.log"\n`;
  // cr-root: an open PR and the rules script, but a root chat (no worktree folder): it gets no run rules
  const names = ['cr-open', 'cr-merged', 'cr-old', 'cr-root'];
  const roots = {};
  for (const name of names) {
    const root = roots[name] = makeRepo(name, { plans: { [slug]: planText([]) }, script: name === 'cr-old' ? PIPE_SCRIPT : rulesScript });
    // the run worktree (the path worktreeOf() gives) and an old session transcript of it; the root chat's is in the root
    const wt = path.join(path.dirname(root), 'worktrees', name, slug);
    if (name === 'cr-root') {
      mkdirSync(path.join(stateDir(name), 'ask'), { recursive: true });
      const id = 'ses-' + name;
      writeFileSync(path.join(stateDir(name), 'ask', slug + '.json'), JSON.stringify({ root: true, own: [id], current: { id, base: id, copy: false } }));
    } else mkdirSync(wt, { recursive: true });
    const tdir = path.join(home, '.claude', 'projects', (name === 'cr-root' ? root : wt).replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(tdir, { recursive: true });
    const t = path.join(tdir, 'ses-' + name + '.jsonl');
    writeFileSync(t, '{}\n');
    // older than the "a chat is active here" window, so the plan does not look busy
    const old = new Date(Date.now() - 3600000);
    utimesSync(t, old, old);
    setPrs(name, [prRow(1, name === 'cr-merged' ? 'MERGED' : 'OPEN', { headRefName: 'auto/' + slug })]);
  }
  // a deny rule of the repo's settings goes to the chat as --disallowedTools
  writeFileSync(path.join(roots['cr-open'], '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: ['Bash(git *--ext*)'] } }));
  const calls = () => { const f = path.join(ghDir, 'claude-calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : []; };
  const spawnOf = (name) => calls().find((l) => l.includes('--resume ses-' + name));
  try {
    // cr-open and cr-merged are one group: the --chat-rules call of cr-open gets the root of cr-merged
    register(names.map((name) => ({ name, root: roots[name], autoUpdatePrs: false, ...(name === 'cr-open' || name === 'cr-merged' ? { group: 'crg' } : {}) })));
    for (const name of names)
      await settle(async () => (await plan(name, slug))?.pr?.state === (name === 'cr-merged' ? 'MERGED' : 'OPEN'), 'the PR of ' + name);
    for (const name of names) {
      assert.deepEqual(await post('/api/chat/send', { project: name, slug, text: 'fix F3' }), { ok: true }, name);
      await until(() => spawnOf(name), 'the chat of ' + name);
    }
    const open = spawnOf('cr-open');
    assert.ok(open.includes('--disallowedTools Bash(git *--ext*) --allowedTools'), open);
    assert.ok(open.indexOf('--allowedTools') > 0 && open.indexOf('Bash(gh pr edit*)') > open.indexOf('--allowedTools'), open);
    assert.ok(open.includes(`Bash(git push -u origin auto/${slug})`), open);
    // the --chat-rules call gets the other roots of the group as DASH_LOCAL_REPOS, so its git -C rules match the run's
    const chatLocal = readFileSync(path.join(roots['cr-open'], '.claude', 'scripts', 'chat-local.log'), 'utf8').trim().split('\n');
    assert.deepEqual(chatLocal, [roots['cr-merged'].replace(/\/+$/, '')]);
    assert.ok(!spawnOf('cr-merged').includes('Bash(gh pr edit*)'), spawnOf('cr-merged'));
    assert.ok(!spawnOf('cr-root').includes('Bash(gh pr edit*)'), 'a root chat gets no run rules: ' + spawnOf('cr-root'));
    assert.ok(!argsOf(roots['cr-old']).some((l) => l.includes('--chat-rules')), 'an older script is never called with --chat-rules');
  } finally {
    for (const name of names) await post('/api/chat/stop', { project: name, slug });
    unregister(names);
  }
});

// ---- PO questions on the ticket comments (docs/plans-dashboard.md, "Groups and the checklist") ----
// each test has its own repo names: the server caches the comments per ticket key (example/<repo>#<n>)
let cseq = 0;
const cAt = () => new Date(Date.UTC(2026, 11, 1, 10, 0, 0) + (++cseq) * 1000).toISOString();
const setComments = (name, n, rows) => writeFileSync(path.join(ghData(name), 'comments-' + n + '.json'), JSON.stringify(rows));
// the comment of the finish step for question `id` of plan `slug` on issue `n`, posted by a member
const poComment = (id, slug, n, extra = {}) => {
  const at = cAt();
  return { id: cseq, user: 'pq-bot', association: 'MEMBER', createdAt: at, url: 'https://github.com/example/pq/issues/' + n + '#issuecomment-' + cseq,
    body: ['**What:** Default sort of the new list.', '**Why:** The plan did not say.', '**A (shipped):** by date', '**B:** by amount',
      'Reply with 1A or 1B (for example 1A). A QA ticket is the way to ask for B.',
      '<!-- po-q id=' + id + ' plan=' + slug + ' kind=' + (extra.kind || 'check-after-push') + ' -->'].join('\n'), ...extra };
};
const poReply = (n, body, user = 'ana-po', association = 'MEMBER') => {
  const at = cAt();
  return { id: cseq, body, user, association, createdAt: at, url: 'https://github.com/example/pq/issues/' + n + '#issuecomment-' + cseq };
};
const pqRepo = (name, plans, done = {}) => {
  const root = makeRepo(name, { pipeline: false, plans });
  gitRemote(root, name);
  setPrs(name, []);
  if (Object.keys(done).length) {
    mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
    for (const [slug, text] of Object.entries(done)) writeFileSync(path.join(root, '.plans', 'done', slug + '.md'), text);
  }
  return root;
};
const poEvents = async (name) => ofType(await events(name), 'po-answer');
const poNotes = (name, n) => notes().filter((l) => l.includes(name + ' · PO answered · #' + n));
const commentCalls = (name, n) => ghCalls(name).split('\n').filter((l) => l.includes('/issues/' + n + '/comments?')).length;
const baseline = (name, keys, p = port) =>
  settle(() => JSON.stringify(watchJson(name)?.questions?.tickets) === JSON.stringify(keys), 'the baseline of ' + name, WAIT_MS, p);
const ledgerQ = async (group) => (await getLedger(group)).body?.questions;
const trustPost = async (data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/questions/trusted`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch {}
  return { status: r.status, body };
};
const questionsJson = (group) => path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'questions.json');

test('PO questions: the watcher reads the ticket comments, the first read is a baseline, and a new answer gives one event and one notification', async () => {
  const root = pqRepo('pq-web', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-web', 31, [q]);
  try {
    register([{ name: 'pq-web', root, group: 'pq-group' }]);
    await baseline('pq-web', ['example/pq-web#31']);
    assert.deepEqual(await poEvents('pq-web'), []);
    assert.ok(ghCalls('pq-web').includes('api repos/example/pq-web/issues/31/comments?per_page=100 --paginate --jq'), ghCalls('pq-web'));
    const Q = await settle(async () => { const x = await ledgerQ('pq-group'); return x?.items?.length === 1 && x; }, 'the ledger item');
    assert.equal(Q.source, 'github-comments');
    assert.deepEqual(Q.errors, []);
    assert.equal(Q.full, false);
    assert.equal(Q.note, '');
    assert.deepEqual(Q.trusted, []);
    const it = Q.items[0];
    assert.deepEqual([it.id, it.plan, it.project, it.kind, it.n, it.text, it.state, it.shipped, it.ticket, it.ticketUrl, it.url],
      ['s1-q1', 's1', 'pq-web', 'check-after-push', 1, 'Default sort of the new list.', 'open', 'A', 'example/pq-web#31',
        'https://github.com/example/pq-web/issues/31', q.url]);
    // the PO answers
    const a = poReply(31, '1B, the finance team sorts by amount');
    setComments('pq-web', 31, [q, a]);
    const ev = await settle(async () => { const e = await poEvents('pq-web'); return e.length && e; }, 'the po-answer event');
    assert.deepEqual({ ...ev[0], at: undefined }, { at: undefined, project: 'pq-web', type: 'po-answer', slug: 's1', id: 's1-q1',
      ticket: 'example/pq-web#31', n: 1, choice: 'B', shipped: 'A', by: 'ana-po', url: a.url, kind: 'check-after-push' });
    await settle(() => poNotes('pq-web', 31).length === 1, 'the notification');
    const note = poNotes('pq-web', 31)[0];
    // the click opens the PO's answer on GitHub, not the dashboard
    assert.ok(note.includes(a.url) && !note.includes('&q='), note);
    assert.ok(note.includes('q1: B (not the shipped A) by ana-po'), note);
    assert.ok(note.includes('Default sort of the new list.'), note);
    const led = await ledgerQ('pq-group');
    assert.equal(led.items[0].state, 'answered');
    assert.deepEqual(led.items[0].answer, { choice: 'B', by: 'ana-po', at: a.createdAt, url: a.url });
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    await quiet();
    assert.equal((await poEvents('pq-web')).length, 1, 'one event');
    assert.equal(poNotes('pq-web', 31).length, 1, 'one notification');
  } finally { unregister(['pq-web']); }
});

test('PO questions: an answer that was there before the first read makes no event, and a restart makes none either', async () => {
  const root = pqRepo('pq-pre', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-pre', 31, [poComment('s1-q1', 's1', 31), poReply(31, '1B')]);
  try {
    register([{ name: 'pq-pre', root, group: 'pq-pre-group' }]);
    await baseline('pq-pre', ['example/pq-pre#31']);
    assert.equal(watchJson('pq-pre').questions.states['example/pq-pre#31']['s1-q1'], 'answered:B');
    const led = await settle(async () => { const x = await ledgerQ('pq-pre-group'); return x?.items?.length === 1 && x; }, 'the ledger item');
    assert.equal(led.items[0].state, 'answered');
    assert.deepEqual(await poEvents('pq-pre'), []);
    await restartMain();
    await settle(() => commentCalls('pq-pre', 31) >= 2, 'a read after the restart');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    await quiet();
    assert.deepEqual(await poEvents('pq-pre'), [], 'no event after the restart');
    assert.equal(poNotes('pq-pre', 31).length, 0);
  } finally { unregister(['pq-pre']); }
});

test('PO questions: an untrusted reply and a quoted reply do not count', async () => {
  const root = pqRepo('pq-untr', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-untr', 31, [q]);
  try {
    register([{ name: 'pq-untr', root, group: 'pq-untr-group' }]);
    await baseline('pq-untr', ['example/pq-untr#31']);
    const n0 = commentCalls('pq-untr', 31);
    setComments('pq-untr', 31, [q, poReply(31, '1B', 'eve-guest', 'NONE'), poReply(31, '> Reply with 1A or 1B', 'bea-dev'),
      poReply(31, 'I moved this to step 1b of the plan', 'bea-dev')]);
    await settle(() => commentCalls('pq-untr', 31) > n0, 'a read of the replies');
    await ticks(2);
    assert.equal((await ledgerQ('pq-untr-group')).items[0].state, 'open');
    assert.deepEqual(await poEvents('pq-untr'), []);
  } finally { unregister(['pq-untr']); }
});

test('PO questions: a failed read keeps the baseline and shows the error', async () => {
  const root = pqRepo('pq-fail', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-fail', 31, [q]);
  const failFile = path.join(ghData('pq-fail'), 'fail-comments-31');
  try {
    register([{ name: 'pq-fail', root, group: 'pq-fail-group' }]);
    await baseline('pq-fail', ['example/pq-fail#31']);
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const x = await ledgerQ('pq-fail-group'); return x?.errors?.length && x; }, 'the read error');
    assert.deepEqual(bad.errors[0], { project: 'pq-fail', ticket: 'example/pq-fail#31', error: 'HTTP 502: Bad Gateway' });
    assert.equal(bad.items.length, 1, 'the item of the last good read stays');
    assert.equal(bad.items[0].state, 'open');
    setComments('pq-fail', 31, [q, poReply(31, '1B')]);
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-fail'), [], 'no event while the read fails');
    unlinkSync(failFile);
    await settle(async () => (await poEvents('pq-fail')).length === 1, 'the event after the read works again');
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-fail')).length, 1);
    assert.deepEqual((await ledgerQ('pq-fail-group')).errors, []);
  } finally { unregister(['pq-fail']); }
});

test('PO questions: a bad comment list fails the whole read', async () => {
  const root = pqRepo('pq-raw', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-raw', 31, [q]);
  const rawFile = path.join(ghData('pq-raw'), 'raw-comments-31');
  try {
    register([{ name: 'pq-raw', root, group: 'pq-raw-group' }]);
    await baseline('pq-raw', ['example/pq-raw#31']);
    const states = JSON.stringify(watchJson('pq-raw').questions.states);
    const a = poReply(31, '1B');
    setComments('pq-raw', 31, [q, a]);
    writeFileSync(rawFile, JSON.stringify(q) + '\n' + JSON.stringify(a) + '\nnot json\n');
    const bad = await settle(async () => { const x = await ledgerQ('pq-raw-group'); return x?.errors?.length && x; }, 'the bad list error');
    assert.equal(bad.errors[0].error, 'gh gave a bad comment list');
    assert.equal(bad.items[0].state, 'open', 'a part read sets no answer');
    await ticks(2);
    assert.equal(JSON.stringify(watchJson('pq-raw').questions.states), states);
    assert.deepEqual(await poEvents('pq-raw'), []);
    unlinkSync(rawFile);
    await settle(async () => (await poEvents('pq-raw')).length === 1, 'the event after a good read');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-raw')).length, 1);
  } finally { unregister(['pq-raw']); }
});

test('PO questions: the question belongs to the project of its plan, and a project with no group reads nothing', async () => {
  const web = pqRepo('pq-own-web', { s1: ticketPlan(['- **Tickets**: #31']) });
  const api = pqRepo('pq-own-api', { s9: ticketPlan(['- **Tickets**: example/pq-own-web#31']) });
  const solo = pqRepo('pq-solo', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  for (const n of ['pq-own-web', 'pq-own-api', 'pq-solo']) setComments(n, 31, [q]);
  try {
    register([{ name: 'pq-own-web', root: web, group: 'pq-own-group' }, { name: 'pq-own-api', root: api, group: 'pq-own-group' },
      { name: 'pq-solo', root: solo }]);
    await baseline('pq-own-web', ['example/pq-own-web#31']);
    await baseline('pq-own-api', ['example/pq-own-web#31']);
    const a = poReply(31, '1A');
    for (const n of ['pq-own-web', 'pq-own-api']) setComments(n, 31, [q, a]);
    await settle(async () => (await poEvents('pq-own-web')).length === 1, 'the event in pq-own-web');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-own-api'), [], 'no event in the other repo');
    assert.equal((await poEvents('pq-own-web')).length, 1);
    const led = await ledgerQ('pq-own-group');
    assert.equal(led.items.length, 1, 'the item is listed once');
    assert.equal(led.items[0].project, 'pq-own-web');
    // the call of the other repo's ticket names that repo
    const calls = ghCalls('pq-own-web') + ghCalls('pq-own-api');
    assert.ok(calls.includes('repos/example/pq-own-web/issues/31/comments?'), calls);
    await seen('pq-solo');
    assert.ok(!ghCalls('pq-solo').includes('/issues/31/comments'), 'no group: no comment read');
    assert.equal(watchJson('pq-solo').questions, null);
  } finally { unregister(['pq-own-web', 'pq-own-api', 'pq-solo']); }
});

test('PO questions: archived plans count while their PR is open or merged in the last 14 days', async () => {
  const day = 24 * 3600 * 1000;
  const root = pqRepo('pq-arch', {}, { a1: ticketPlan(['- **Tickets**: #32']), a2: ticketPlan(['- **Tickets**: #33']) });
  setPrs('pq-arch', [prRow(5, 'MERGED', { headRefName: 'auto/a1', mergedAt: ago(3 * day) }),
    prRow(6, 'MERGED', { headRefName: 'auto/a2', mergedAt: ago(20 * day) })]);
  // the question text has a link: the notification shows the text without it
  const q0 = poComment('a1-q1', 'a1', 32);
  const q = { ...q0, body: q0.body.replace('Default sort of the new list.', 'Default sort, see https://example.test/spec?token=x of the list.') };
  setComments('pq-arch', 32, [q]);
  setComments('pq-arch', 33, [poComment('a2-q1', 'a2', 33)]);
  try {
    register([{ name: 'pq-arch', root, group: 'pq-arch-group' }]);
    await settle(() => (watchJson('pq-arch')?.questions?.tickets || []).includes('example/pq-arch#32'), 'the baseline of #32');
    setComments('pq-arch', 32, [q, poReply(32, '1B')]);
    await settle(async () => (await poEvents('pq-arch')).length === 1, 'the event of the archived plan');
    assert.equal((await poEvents('pq-arch'))[0].slug, 'a1');
    await settle(() => poNotes('pq-arch', 32).length === 1, 'the notification of #32');
    const note = poNotes('pq-arch', 32)[0];
    assert.ok(note.includes('-subtitle Default sort, see of the list. -message'), note);
    assert.ok(!note.includes('example.test/spec') && !note.includes('token=x'), 'no link in the notification: ' + note);
    assert.equal(commentCalls('pq-arch', 33), 0, 'a PR merged 20 days ago: not read');
    assert.ok(!watchJson('pq-arch').questions.tickets.includes('example/pq-arch#33'));
  } finally { unregister(['pq-arch']); }
});

test('PO questions: a ledger request starts no read, and one tick reads at most 20 tickets', async () => {
  const root = pqRepo('pq-bud', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-bud', 31, [poComment('s1-q1', 's1', 31)]);
  try {
    register([{ name: 'pq-bud', root, group: 'pq-bud-group' }]);
    await baseline('pq-bud', ['example/pq-bud#31']);
    // right after a read the cache is fresh for 5 ticks: the ledger requests must not add a read
    const c0 = commentCalls('pq-bud', 31);
    await settle(() => commentCalls('pq-bud', 31) > c0, 'a new read');
    const c1 = commentCalls('pq-bud', 31);
    for (let i = 0; i < 5; i++) assert.equal((await getLedger('pq-bud-group')).status, 200);
    assert.equal(commentCalls('pq-bud', 31), c1, 'no read from GET /api/ledger');
    // a dashboard with the watcher off reads nothing and says so in the empty box
    const p = await freePort(), q = await freePort();
    const off = await startServer(envFor(home, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
    extraServers.push(off);
    try {
      const r = await (await fetch(`http://127.0.0.1:${p}/api/ledger?group=pq-bud-group`)).json();
      assert.deepEqual(r.questions.items, []);
      assert.equal(r.questions.note, 'The watcher reads the PO questions; it does not run in this dashboard.');
    } finally { await stop(off); }
  } finally { unregister(['pq-bud']); }
  const many = {}, many2 = {};
  for (let i = 101; i <= 125; i++) many['m' + i] = ticketPlan(['- **Tickets**: #' + i]);
  for (let i = 201; i <= 205; i++) many2['n' + i] = ticketPlan(['- **Tickets**: #' + i]);
  const r1 = pqRepo('pq-many', many), r2 = pqRepo('pq-many2', many2);
  const total = () => ghCalls('pq-many').split('\n').filter((l) => l.includes('/comments?')).length
    + ghCalls('pq-many2').split('\n').filter((l) => l.includes('/comments?')).length;
  try {
    register([{ name: 'pq-many', root: r1, group: 'pq-many-group' }, { name: 'pq-many2', root: r2, group: 'pq-many-group' }]);
    await settle(() => watchJson('pq-many')?.questions, 'the first read of pq-many');
    assert.ok(total() <= 20, 'one tick reads at most 20 tickets: ' + total());
    await settle(() => watchJson('pq-many2')?.questions?.tickets?.length === 5, 'the reads of pq-many2');
    // pq-many used the 20 reads of the first tick: pq-many2 read its tickets only in a later tick, so its PR list
    // (read once at the start of each tick) was read at least twice before its first comment read
    const lines2 = ghCalls('pq-many2').split('\n');
    const firstComment = lines2.findIndex((l) => l.includes('/comments?'));
    const prReads = lines2.slice(0, firstComment).filter((l) => l.includes('pulls?state=all&sort=created')).length;
    assert.ok(prReads >= 2, 'pq-many2 waits for a later tick: ' + prReads + ' PR list reads before its first comment read');
    const t1 = watchJson('pq-many').questions.tickets;
    assert.equal(t1.length, 20, 'at most 20 tickets per project');
    for (let i = 106; i <= 125; i++) assert.ok(commentCalls('pq-many', i) >= 1, 'read #' + i);
    for (let i = 101; i <= 105; i++) assert.equal(commentCalls('pq-many', i), 0, 'the oldest plans are not read: #' + i);
    for (let i = 201; i <= 205; i++) assert.ok(commentCalls('pq-many2', i) >= 1, 'read #' + i);
    assert.equal((await ledgerQ('pq-many-group')).full, true);
  } finally { unregister(['pq-many', 'pq-many2']); }
});

test('PO questions: a trusted login set in the checklist makes an outside PO\'s answer count', async () => {
  const root = pqRepo('pq-tr', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-tr', 31, [q]);
  const failFile = path.join(ghData('pq-tr'), 'fail-comments-31');
  try {
    register([{ name: 'pq-tr', root, group: 'pq-tr-group' }]);
    await baseline('pq-tr', ['example/pq-tr#31']);
    setComments('pq-tr', 31, [q, poReply(31, '1B', 'ana-po', 'CONTRIBUTOR')]);
    const n0 = commentCalls('pq-tr', 31);
    await settle(() => commentCalls('pq-tr', 31) > n0, 'the read of the reply');
    await ticks(1);
    assert.equal((await ledgerQ('pq-tr-group')).items[0].state, 'open', 'a CONTRIBUTOR does not count');
    assert.deepEqual(await poEvents('pq-tr'), []);
    // the owner trusts the login: the cached rows count at once, and the watcher gives one event
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: ['@Ana-PO'] }), { status: 200, body: { ok: true, trustedLogins: ['ana-po'] } });
    assert.deepEqual(JSON.parse(readFileSync(questionsJson('pq-tr-group'), 'utf8')), { trustedLogins: ['ana-po'] });
    const led = await ledgerQ('pq-tr-group');
    assert.deepEqual(led.trusted, ['ana-po']);
    assert.equal(led.items[0].state, 'answered');
    assert.equal(led.items[0].answer.by, 'ana-po');
    const ev = await settle(async () => { const e = await poEvents('pq-tr'); return e.length && e; }, 'the event of the trusted answer');
    assert.equal(ev[0].by, 'ana-po');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-tr')).length, 1);
    // removed again: open, no event
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: [] })).status, 200);
    assert.equal((await ledgerQ('pq-tr-group')).items[0].state, 'open');
    await settle(() => watchJson('pq-tr').questions.states['example/pq-tr#31']['s1-q1'] === 'open', 'the state open');
    assert.equal((await poEvents('pq-tr')).length, 1);
    // added during a failed read: the change applies to the last good rows
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    await settle(async () => (await ledgerQ('pq-tr-group'))?.errors?.some((e) => e.ticket === 'example/pq-tr#31'), 'the read error');
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: ['ana-po'] })).status, 200);
    await settle(async () => (await poEvents('pq-tr')).length === 2, 'the second event');
    assert.equal(watchJson('pq-tr').questions.states['example/pq-tr#31']['s1-q1'], 'answered:B');
    const n1 = commentCalls('pq-tr', 31);
    unlinkSync(failFile);
    await settle(() => commentCalls('pq-tr', 31) > n1, 'a good read again');
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-tr')).length, 2, 'no third event');
    // bad values leave the file as it is
    const before = readFileSync(questionsJson('pq-tr-group'), 'utf8');
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: ['ana_po'] }), { status: 400, body: { error: 'bad login: ana_po' } });
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: 'ana-po' }), { status: 400, body: { error: 'bad trustedLogins' } });
    assert.deepEqual(await trustPost({ group: 'nobody', trustedLogins: [] }), { status: 400, body: { error: 'bad group' } });
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: [] }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal(readFileSync(questionsJson('pq-tr-group'), 'utf8'), before);
  } finally { unregister(['pq-tr']); }
});

// ---- the PR update after a merge (docs/plans-dashboard.md, "Waits for and the event watcher") ----
// package.json and a lockfile v3 at `version`; `lockVersion` and `deps` (in packages[""] only) change the lock file
const writePkg = (dir, version, { lockVersion = version, deps } = {}) => {
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'web', version, private: true }, null, 2) + '\n');
  writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ name: 'web', version: lockVersion, lockfileVersion: 3, requires: true,
    packages: { '': { name: 'web', version: lockVersion, ...(deps ? { dependencies: deps } : {}) } } }, null, 2) + '\n');
};
/**
 * A PR world: a bare origin, the registered main checkout `root` (pipeline script, git identity, package files at
 * `version`) and a scratch clone that plays GitHub's side (branches, merges). `pkg: false` makes no package files.
 */
const prWorld = (name, { version = '1.4.0', pkg = true, deps, entry = {}, files = {}, plans = {}, githubPath = false } = {}) => {
  const root = makeRepo(name, { plans });
  // githubPath: a local bare origin whose path ends in github.com/example/<name>.git, so the server reads it as a GitHub repo
  const origin = githubPath ? path.join(tmp, 'github.com', 'example', name + '.git') : path.join(tmp, name + '-origin.git');
  const scratch = path.join(tmp, name + '-scratch');
  mkdirSync(path.dirname(origin), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  // the server's commits run with the throwaway HOME, which has no git identity
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', 't@example.test');
  writeFileSync(path.join(root, 'README.md'), 'line one\nline two\n');
  if (pkg) writePkg(root, version, { deps });
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); writeFileSync(path.join(root, f), text); }
  git(root, 'add', 'README.md', ...(pkg ? ['package.json', 'package-lock.json'] : []), ...Object.keys(files));
  git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', origin, scratch);
  return { name, root, origin, scratch, entry: { name, root, ...entry } };
};
// a PR branch from origin/main: the version in both package files, one file of its own; returns the SHA it pushed
const prBranch = (w, branch, { version, lockVersion, deps, file, text } = {}) => {
  git(w.scratch, 'fetch', '-q', 'origin');
  git(w.scratch, 'checkout', '-q', '-B', branch, 'origin/main');
  if (version) writePkg(w.scratch, version, { lockVersion, deps });
  writeFileSync(path.join(w.scratch, file || branch.replace(/\//g, '-') + '.txt'), text ?? branch + '\n');
  git(w.scratch, 'add', '-A');
  git(w.scratch, 'commit', '-qm', 'work on ' + branch);
  git(w.scratch, 'push', '-q', 'origin', branch);
  return git(w.scratch, 'rev-parse', 'HEAD');
};
// GitHub's merge button: a --no-ff merge (or a squash) of the branch into main, pushed; returns the new main SHA
const mergeOnOrigin = (w, branch, { squash = false } = {}) => {
  git(w.scratch, 'fetch', '-q', 'origin');
  git(w.scratch, 'checkout', '-q', '-B', 'main', 'origin/main');
  if (squash) { git(w.scratch, 'merge', '-q', '--squash', 'origin/' + branch); git(w.scratch, 'commit', '-qm', 'squash ' + branch); }
  else git(w.scratch, 'merge', '-q', '--no-ff', '-m', 'merge ' + branch, 'origin/' + branch);
  git(w.scratch, 'push', '-q', 'origin', 'main');
  return git(w.scratch, 'rev-parse', 'HEAD');
};
const commitOnMain = (w, file, text) => {
  git(w.scratch, 'fetch', '-q', 'origin');
  git(w.scratch, 'checkout', '-q', '-B', 'main', 'origin/main');
  mkdirSync(path.dirname(path.join(w.scratch, file)), { recursive: true });
  writeFileSync(path.join(w.scratch, file), text);
  git(w.scratch, 'add', '-A');
  git(w.scratch, 'commit', '-qm', 'change ' + file);
  git(w.scratch, 'push', '-q', 'origin', 'main');
};
const pkgAt = (w, ref) => JSON.parse(git(w.origin, 'show', ref + ':package.json'));
const lockAt = (w, ref) => JSON.parse(git(w.origin, 'show', ref + ':package-lock.json'));
const headOf = (w, branch) => git(w.origin, 'rev-parse', branch);
const prow = (w, n, branch, sha, state = 'OPEN', extra = {}) =>
  prRow(n, state, { headRefName: branch, headRefOid: sha, headRepo: 'example/' + w.name, baseRepo: 'example/' + w.name, ...extra });
const prUpdateEvents = async (name) => ofType(await events(name), 'pr-update');
const waitPrUpdates = (name, n, what) =>
  settle(async () => { const l = await prUpdateEvents(name); return l.length >= n && l; }, what || n + ' pr-update events', 40000);
const prNotes = (name) => notes().filter((l) => l.includes('-title ' + name + ' · '));
const CV = (v) => "#!/usr/bin/env node\nconst VERSION_FILE = '" + v + "';\n";
const VALIDATE = '.claude/scripts/changelog-validate.mjs';
const updateDir = (name) => path.join(stateDir(name), 'pr-update');

test("PR update: the owner's chain — B and C get 1.6.0, then B gets 1.7.0 after a clean merge", async () => {
  const w = prWorld('pu-chain');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    const mainA = mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    assert.deepEqual(ev.map((e) => [e.number, e.result, e.version, e.after]).sort(), [[41, 'updated', '1.6.0', 40], [42, 'updated', '1.6.0', 40]]);
    for (const br of ['auto/pr-b', 'auto/pr-c']) {
      assert.equal(pkgAt(w, br).version, '1.6.0');
      const lock = lockAt(w, br);
      assert.equal(lock.version, '1.6.0');
      assert.equal(lock.packages[''].version, '1.6.0');
      assert.equal(git(w.origin, 'rev-parse', br + '^2'), mainA, 'the second parent is origin/main');
      assert.equal(git(w.origin, 'log', '-1', '--format=%s', br), 'chore: merge main into ' + br + ', version 1.6.0');
    }
    assert.equal(ev.find((e) => e.number === 41).sha, headOf(w, 'auto/pr-b'));
    assert.equal(ev.find((e) => e.number === 41).worktree, 'none');
    assert.equal(prNotes(w.name).length, 0, 'no notification for an update');
    // the rows carry the pushed heads, then C merges with a squash
    const b2 = headOf(w, 'auto/pr-b'), c2 = headOf(w, 'auto/pr-c');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b2), prow(w, 42, 'auto/pr-c', c2)]);
    await ticks(2);
    const mainC = mergeOnOrigin(w, 'auto/pr-c', { squash: true });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b2), prow(w, 42, 'auto/pr-c', c2, 'MERGED')]);
    const ev2 = await waitPrUpdates(w.name, 3);
    assert.deepEqual([ev2[2].number, ev2[2].result, ev2[2].version, ev2[2].after], [41, 'updated', '1.7.0', 42]);
    assert.equal(pkgAt(w, 'auto/pr-b').version, '1.7.0');
    assert.equal(lockAt(w, 'auto/pr-b').packages[''].version, '1.7.0');
    assert.equal(headOf(w, 'main'), mainC, 'the dashboard never pushes main');
  } finally { unregister([w.name]); }
});

test('PR update: a real version conflict takes our side and gives the next step', async () => {
  const w = prWorld('pu-patch');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const e = prBranch(w, 'auto/pr-e', { version: '1.4.1' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-e', e)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-e', e)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.5.1');
    assert.equal(pkgAt(w, 'auto/pr-e').version, '1.5.1');
    const lock = lockAt(w, 'auto/pr-e');
    assert.equal(lock.version, '1.5.1');
    assert.equal(lock.packages[''].version, '1.5.1');
    for (const f of ['package.json', 'package-lock.json'])
      assert.doesNotMatch(git(w.origin, 'show', 'auto/pr-e:' + f), /^(<{7}|={7}|>{7})/m);
  } finally { unregister([w.name]); }
});

test('PR update: a dependency line next to the version line is a real conflict', async () => {
  const w = prWorld('pu-deps', { deps: { x: '^1.0.0' } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0', deps: { x: '^2.0.0' } });
    const f = prBranch(w, 'auto/pr-f', { version: '1.4.1', deps: { x: '^3.0.0' } });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-f', f)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-f', f)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'conflict');
    assert.ok(ev.files.includes('package-lock.json'), JSON.stringify(ev));
    assert.equal(headOf(w, 'auto/pr-f'), f);
  } finally { unregister([w.name]); }
});

test('PR update: a real conflict stops, the branch stays and the owner gets one notification', async () => {
  const w = prWorld('pu-conflict', { plans: { 'pr-d': '# Plan: pr-d\n' } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0', file: 'README.md', text: 'line one from A\nline two\n' });
    const d = prBranch(w, 'auto/pr-d', { version: '1.5.0', file: 'README.md', text: 'line one from D\nline two\n' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 43, 'auto/pr-d', d)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 43, 'auto/pr-d', d)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'conflict');
    assert.deepEqual(ev.files, ['README.md']);
    assert.equal(headOf(w, 'auto/pr-d'), d, 'the branch stays as it was');
    await settle(() => prNotes(w.name).length, 'the stop notification');
    await ticks(2);
    await quiet();
    const n = prNotes(w.name);
    assert.equal(n.length, 1, 'one notification');
    assert.ok(n[0].includes('PR needs a merge') && n[0].includes('PR #43') && n[0].includes('/merge-parent'), n[0]);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one event');
    // the chat's status line reads the stop from the plan row while the PR head is still d
    assert.deepEqual(watchJson(w.name).prStops['auto/pr-d'].files, ['README.md']);
    const row = await settle(async () => (await plan(w.name, 'pr-d'))?.prUpdate, 'the stop on the plan row');
    assert.deepEqual([row.state, row.kind, row.reason, row.files], ['stopped', 'conflict', 'merge conflict in README.md', ['README.md']]);
    const dirs = readdirSync(updateDir(w.name)).filter((x) => statSync(path.join(updateDir(w.name), x)).isDirectory());
    assert.deepEqual(dirs, [], 'no temporary worktree folder is left');
    assert.equal(git(w.root, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1,
      'no update worktree is left in git');
  } finally { unregister([w.name]); }
});

test('PR update: a version file that is not a package.json stops with a version hint', async () => {
  const w = prWorld('pu-pyproject', { files: { [VALIDATE]: CV('pyproject.toml') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one event per merge, not one per PR');
    assert.equal(ev.number, null);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'version');
    assert.match(ev.reason, /pyproject\.toml is not a package\.json/);
    const n = prNotes(w.name);
    assert.equal(n.length, 1);
    assert.ok(n[0].includes('Set the version by hand'), n[0]);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    assert.equal(headOf(w, 'auto/pr-c'), c);
  } finally { unregister([w.name]); }
});

test('PR update: a version file that is not a package.json makes no stop when no auto/ PR is open', async () => {
  const w = prWorld('pu-pyquiet', { files: { [VALIDATE]: CV('pyproject.toml') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED')]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length && !Object.keys(watchJson(w.name).prBases).length,
      'the base is read', 30000);
    await ticks(2);
    await quiet();
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(prNotes(w.name).length, 0, 'no notification');
  } finally { unregister([w.name]); }
});

test('PR update: a lock file with no version for the version file is left as it is', async () => {
  const webPkg = (v) => JSON.stringify({ name: 'web', version: v }, null, 2) + '\n';
  const w = prWorld('pu-sublock', { files: { [VALIDATE]: CV('web/package.json'), 'web/package.json': webPkg('1.4.0') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { file: 'web/package.json', text: webPkg('1.5.0') });
    const b = prBranch(w, 'auto/pr-b', { file: 'web/package.json', text: webPkg('1.5.0') });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.6.0');
    assert.equal(JSON.parse(git(w.origin, 'show', 'auto/pr-b:web/package.json')).version, '1.6.0');
    assert.deepEqual(lockAt(w, 'auto/pr-b'), lockAt(w, 'main'), 'the root lock file of another package stays');
  } finally { unregister([w.name]); }
});

test('PR update: a failed open-PR list keeps the queue', async () => {
  const w = prWorld('pu-faillist');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    writeFileSync(path.join(ghData(w.name), 'fail-open-list'), 'HTTP 502');
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event');
    await ticks(3);
    assert.ok(watchJson(w.name).prBases.main, 'the base stays queued');
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    unlinkSync(path.join(ghData(w.name), 'fail-open-list'));
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { unregister([w.name]); }
});

test('PR update: more than 1000 open PRs keeps the queue', async () => {
  const w = prWorld('pu-many');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const many = Array.from({ length: 1000 }, (_, i) => prow(w, 100 + i, 'auto/many-' + i, 'c'.repeat(40)));
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), ...many]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), ...many]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event', 30000);
    await ticks(3);
    assert.ok(watchJson(w.name).prBases.main, 'the base stays queued');
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.equal((await prUpdateEvents(w.name)).length, 0);
  } finally { unregister([w.name]); }
});

test('PR update: a row head that is not the branch head waits, then updates', async () => {
  const w = prWorld('pu-head');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    // the row keeps prRow()'s made-up a…a head
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prRow(41, 'OPEN', { headRefName: 'auto/pr-b', headRepo: 'example/' + w.name, baseRepo: 'example/' + w.name })]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prRow(41, 'OPEN', { headRefName: 'auto/pr-b', headRepo: 'example/' + w.name, baseRepo: 'example/' + w.name })]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/pr-b']?.lastReason, 'the queued PR', 30000);
    await ticks(3);
    assert.equal(watchJson(w.name).prUpdates['auto/pr-b'].lastReason, 'the branch changed');
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { unregister([w.name]); }
});

test('PR update: a nested auto/ branch is skipped and the queue goes on', async () => {
  const w = prWorld('pu-nested');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const t = prBranch(w, 'auto/team/feature', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 44, 'auto/team/feature', t)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    const ev = await waitPrUpdates(w.name, 2);
    const nested = ev.find((e) => e.branch === 'auto/team/feature');
    assert.equal(nested.result, 'skipped');
    assert.equal(nested.reason, 'not a plan branch');
    assert.equal(ev.find((e) => e.branch === 'auto/pr-b').result, 'updated');
    assert.equal(headOf(w, 'auto/team/feature'), t);
    assert.ok(!existsSync(path.join(updateDir(w.name), 'team')), 'no folder or lock with a / is made');
    assert.ok(readdirSync(updateDir(w.name)).every((x) => !x.startsWith('team')));
  } finally { unregister([w.name]); }
});

test('PR update: the version file is read from the base that is merged', async () => {
  const w = prWorld('pu-movedbase');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline pr-b.md'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/pr-b']?.lastReason === 'busy', 'the busy PR', 30000);
    commitOnMain(w, VALIDATE, CV('pyproject.toml'));
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'version');
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: a stale lock file does not hold the plan', async () => {
  const w = prWorld('pu-stale');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    // a PID that has exited, and a file that is not JSON
    const deadPid = +execFileSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    mkdirSync(updateDir(w.name), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-b.lock'), JSON.stringify({ pid: deadPid, cmd: 'node server.mjs' }));
    writeFileSync(path.join(updateDir(w.name), 'pr-c.lock'), 'not json');
    for (const slug of ['pr-b', 'pr-c']) {
      const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: w.name, items: [{ slug, mode: 'pr' }] }) });
      assert.equal(r.status, 200, slug + ' is not held by a stale lock');
    }
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED').map((r, i) => (i ? { ...r, state: 'OPEN', mergedAt: null } : r)));
    const ev = await waitPrUpdates(w.name, 2);
    assert.deepEqual(ev.map((e) => e.result), ['updated', 'updated']);
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-b.lock')));
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-c.lock')));
  } finally { unregister([w.name]); }
});

test('PR update: a fork PR with the same branch name is not touched', async () => {
  const w = prWorld('pu-fork');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const fork = prow(w, 41, 'auto/pr-b', b, 'OPEN', { headRepo: 'someone/web' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), fork]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), fork]);
    await settle(() => watchJson(w.name)?.prBases && !Object.keys(watchJson(w.name).prBases).length
      && ofType(readFileSync(path.join(stateDir(w.name), 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), 'pr-merged').length,
    'the base is read', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a stale lock-file version is fixed after a clean merge', async () => {
  const w = prWorld('pu-lockfix');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const g = prBranch(w, 'auto/pr-g', { version: '1.6.0', lockVersion: '1.4.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-g', g)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-g', g)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.6.0');
    assert.equal(pkgAt(w, 'auto/pr-g').version, '1.6.0');
    const lock = lockAt(w, 'auto/pr-g');
    assert.equal(lock.version, '1.6.0');
    assert.equal(lock.packages[''].version, '1.6.0');
  } finally { unregister([w.name]); }
});

test('PR update: an empty VERSION_FILE means merge only', async () => {
  const w = prWorld('pu-noversion', { files: { [VALIDATE]: CV('') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.4.1' });
    const c = prBranch(w, 'auto/pr-c');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    const eb = ev.find((e) => e.number === 41), ec = ev.find((e) => e.number === 42);
    assert.equal(eb.result, 'stopped');
    assert.equal(eb.kind, 'conflict');
    assert.equal(ec.result, 'updated');
    assert.equal('version' in ec, false);
    assert.equal(pkgAt(w, 'auto/pr-c').version, '1.5.0', 'the base version, unchanged');
  } finally { unregister([w.name]); }
});

test('PR update: a queue saved before a restart runs after it', async () => {
  const w = prWorld('pu-restart');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const at = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 40: { state: 'MERGED' }, 41: { state: 'OPEN' } },
      since: ago(3600000), checkedAt: at, prBases: { main: { after: 40, branch: 'auto/pr-a', at } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
    assert.equal(ev.after, 40);
    assert.equal(ofType(await events(w.name), 'pr-merged').length, 0, 'no second pr-merged event');
  } finally { unregister([w.name]); }
});

test('PR update: a base that cannot be read is dropped after 24 hours', async () => {
  const w = prWorld('pu-gonebase');
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const old = ago(25 * 3600000), now = new Date().toISOString();
    // `gone` is a deleted base branch: its fetch fails on every tick
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } },
      since: ago(3600000), checkedAt: now,
      prBases: { gone: { after: 40, branch: 'auto/pr-a', at: old } },
      prUpdates: { 'auto/pr-b': { number: 41, base: 'gone', after: 40, at: old, head: b } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([ev.number, ev.result, ev.base], [41, 'skipped', 'gone']);
    assert.match(ev.reason, /^not updated for 24 hours: cannot read origin\/gone/);
    await settle(() => { const j = watchJson(w.name); return j && !Object.keys(j.prBases).length && !Object.keys(j.prUpdates).length; },
      'an empty queue');
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a PR closed during the update gets no push, and the lock blocks a launch', async () => {
  const w = prWorld('pu-closed');
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await startServer(envFor(home, p2, q2, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(second);
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    writeFileSync(path.join(ghData(w.name), 'delay-pr-41'), '8000');
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    // the tick holds in the slow check before the push: the test acts during it
    const t = tick();
    await until(() => /pulls\/41 /.test(ghCalls(w.name)), 'the check before the push', 30000);
    const call = (p, route, data) => fetch(`http://127.0.0.1:${p}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data) }).then(async (r) => ({ status: r.status, body: await r.json() }));
    for (const [route, data] of [['/api/launch', { project: w.name, items: [{ slug: 'pr-b', mode: 'pr' }] }],
      ['/api/resume', { project: w.name, slug: 'pr-b' }], ['/api/cleanup', { project: w.name, slug: 'pr-b' }]]) {
      const r = await call(port, route, data);
      assert.equal(r.status, 409, route);
      assert.match(r.body.output, /PR update is running/, route);
    }
    const r2 = await call(p2, '/api/launch', { project: w.name, items: [{ slug: 'pr-b', mode: 'pr' }] });
    assert.equal(r2.status, 409, 'the second dashboard sees the lock file');
    assert.match(r2.body.output, /PR update is running/);
    // Push, Discard and the chat refuse with their lock texts, in this dashboard and in the second one
    for (const p of [port, p2]) {
      for (const route of ['/api/local-push', '/api/local-discard']) {
        const r = await call(p, route, { project: w.name, slug: 'pr-b', head: 'a'.repeat(40), sig: 'b'.repeat(40) });
        assert.equal(r.body.ok, false, route);
        assert.equal(r.body.output, 'A Push, Discard or PR update is running in this plan already.', route);
      }
      const chat = await call(p, '/api/chat/send', { project: w.name, slug: 'pr-b', text: 'hello' });
      assert.equal(chat.body.ok, false);
      assert.equal(chat.body.output, 'A Push, Discard or PR update is running in this plan. Send it when that has finished.');
    }
    writeFileSync(path.join(ghData(w.name), 'pr-41.json'), JSON.stringify({ merged_at: null, state: 'closed', baseRefName: 'main' }));
    await t;
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'skipped');
    assert.equal(ev.reason, 'the PR changed during the update');
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { await stop(second); unregister([w.name]); }
});

test('PR update: a PR merged or moved to another base before the push gets no push', async () => {
  const w = prWorld('pu-changed');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    // the open-PR list still shows both as open on main; the single-PR read before the push does not
    writeFileSync(path.join(ghData(w.name), 'pr-41.json'), JSON.stringify({ merged_at: new Date().toISOString(), state: 'closed', baseRefName: 'main' }));
    writeFileSync(path.join(ghData(w.name), 'pr-42.json'), JSON.stringify({ merged_at: null, state: 'open', baseRefName: 'develop' }));
    const ev = await waitPrUpdates(w.name, 2);
    for (const n of [41, 42]) {
      const e = ev.find((x) => x.number === n);
      assert.equal(e.result, 'skipped', JSON.stringify(e));
      assert.equal(e.reason, 'the PR changed during the update');
    }
    assert.equal(headOf(w, 'auto/pr-b'), b);
    assert.equal(headOf(w, 'auto/pr-c'), c);
  } finally { unregister([w.name]); }
});

test('PR update: turning it off clears a saved queue', async () => {
  const w = prWorld('pu-offqueue', { entry: { autoUpdatePrs: false } });
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const at = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } }, since: ago(3600000), checkedAt: at,
      prBases: { main: { after: 40, branch: 'auto/pr-a', at } },
      prUpdates: { 'auto/pr-b': { number: 41, base: 'main', after: 40, at, head: b } } }));
    register([w.entry]);
    await settle(() => { const j = watchJson(w.name); return j && j.checkedAt !== at && !Object.keys(j.prBases).length && !Object.keys(j.prUpdates).length; },
      'the cleared queue', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a queued PR that waited 24 hours is dropped with its last reason', async () => {
  const w = prWorld('pu-expired');
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const old = ago(25 * 3600000), now = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } }, since: ago(3600000), checkedAt: now,
      prUpdates: { 'auto/pr-b': { number: 41, base: 'main', after: 40, at: old, head: b, lastReason: 'busy' } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([ev.number, ev.result, ev.reason], [41, 'skipped', 'not updated for 24 hours: busy']);
    assert.equal(headOf(w, 'auto/pr-b'), b, 'no push');
  } finally { unregister([w.name]); }
});

test('PR update: a PR that holds the base already is up to date, and old update files are cleaned', async () => {
  const w = prWorld('pu-uptodate');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    // made after the merge: it holds the new main already
    const b = prBranch(w, 'auto/pr-b', { version: '1.6.0' });
    // the leftovers of a server that died: a temporary worktree folder and a temporary lock file
    const deadPid = +execFileSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    mkdirSync(path.join(updateDir(w.name), 'pr-z.' + deadPid), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-z.lock.' + deadPid), '{}');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'up-to-date');
    assert.equal('sha' in ev, false);
    assert.equal(headOf(w, 'auto/pr-b'), b, 'no push');
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-z.' + deadPid)), 'the dead folder is removed');
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-z.lock.' + deadPid)), 'the dead temporary lock file is removed');
  } finally { unregister([w.name]); }
});

test('PR update: a version conflict in the lock file only, with no version step in the PR, stops with a version hint', async () => {
  const w = prWorld('pu-nostep');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    // package.json stays at the merge base's 1.4.0; only the lock file's version lines change
    const k = prBranch(w, 'auto/pr-k', { version: '1.4.0', lockVersion: '1.4.9' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-k', k)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-k', k)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped', JSON.stringify(ev));
    assert.equal(ev.kind, 'version');
    assert.equal(ev.reason, 'the version lines conflict, but the PR made no version step');
    assert.equal(headOf(w, 'auto/pr-k'), k);
    const n = await settle(() => prNotes(w.name)[0], 'the stop notification');
    assert.ok(n.includes('Set the version by hand'), n);
  } finally { unregister([w.name]); }
});

test('PR update: the temporary update worktree does not show in the worktree list', async () => {
  const w = prWorld('pu-wtlist', { githubPath: true });
  const extra = path.join(tmp, 'pu-wtlist-extra');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    // the check before the push waits long enough for one worktree-list refresh (it is cached for 15 s)
    writeFileSync(path.join(ghData(w.name), 'delay-pr-41'), '25000');
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    // the tick holds in the slow check before the push: the test reads the worktree list during it
    const t = tick();
    await until(() => /pulls\/41 /.test(ghCalls(w.name)), 'the check before the push', 30000);
    const tmpWt = readdirSync(updateDir(w.name)).find((x) => statSync(path.join(updateDir(w.name), x)).isDirectory());
    assert.ok(tmpWt, 'the temporary worktree exists while the update waits');
    // a worktree made now shows once the list was read again, so the list was read while the update worktree existed
    git(w.root, 'worktree', 'add', '-q', '--detach', extra, 'main');
    const list = await until(async () => {
      const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
      const wts = (st.find((x) => x.name === w.name) || {}).worktrees || [];
      return wts.some((x) => x.path === extra) && wts;
    }, 'the refreshed worktree list', 25000);
    assert.ok(list.every((x) => !x.path.includes(path.sep + 'pr-update' + path.sep)), JSON.stringify(list.map((x) => x.path)));
    await t;
    await waitPrUpdates(w.name, 1);
  } finally {
    try { git(w.root, 'worktree', 'remove', '--force', extra); } catch {}
    unregister([w.name]);
  }
});

test('PR update: at most 3 PRs update in one tick, the 4th in the next', async () => {
  const w = prWorld('pu-cap');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const heads = {};
    for (const n of [41, 42, 43, 44]) heads[n] = prBranch(w, 'auto/pr-' + n, { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), ...[41, 42, 43, 44].map((n) => prow(w, n, 'auto/pr-' + n, heads[n]))];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    const ev = await waitPrUpdates(w.name, 4);
    assert.deepEqual(ev.map((e) => e.result), ['updated', 'updated', 'updated', 'updated']);
    // the check before each push is one `pulls/<n>` call; a new tick starts with the `sort=updated` read
    const calls = ghCalls(w.name).split('\n');
    const at = (re, from = 0) => calls.findIndex((l, i) => i >= from && re.test(l));
    const third = at(/pulls\/43 /), fourth = at(/pulls\/44 /);
    assert.ok(third >= 0 && fourth > third, 'both checks ran');
    const tickBetween = at(/sort=updated/, third);
    assert.ok(tickBetween > third && tickBetween < fourth, 'the 4th update ran in a later tick');
  } finally { unregister([w.name]); }
});

test('PR update: a refused push stops with a git hint and leaves the branch', async () => {
  const w = prWorld('pu-refused');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    // a ref lock on the remote: the branch reads as before, but a push to it fails
    const refLock = path.join(w.origin, 'refs', 'heads', 'auto', 'pr-b.lock');
    writeFileSync(refLock, '');
    try {
      setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
      const [ev] = await waitPrUpdates(w.name, 1);
      assert.equal(ev.result, 'stopped', JSON.stringify(ev));
      assert.equal(ev.kind, 'git');
      assert.match(ev.reason, /^git push refused/);
      const n = await settle(() => prNotes(w.name)[0], 'the stop notification');
      assert.ok(n.includes('The next merge tries again'), n);
    } finally { unlinkSync(refLock); }
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: the watcher does not auto-start a plan that a PR update holds', async () => {
  const w = prWorld('pu-autostart', { plans: { 'pr-h': planText(['pu-autostart PR #40 merged']) } });
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    await sleep(300);
    // a lock file of another live server of this HOME: the PID runs the command the file names
    const cmd = execFileSync('ps', ['-p', String(helper.pid), '-o', 'command='], { encoding: 'utf8' }).trim();
    mkdirSync(updateDir(w.name), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-h.lock'), JSON.stringify({ pid: helper.pid, cmd }));
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED')]);
    await settle(async () => ofType(await events(w.name), 'wait-met').length, 'the wait-met event', 30000);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(w.root), [], 'no auto-start while the PR update holds the plan');
    helper.kill();
    const lines = await settle(() => argsOf(w.root).length && argsOf(w.root), 'the auto-start after the holder stops', 30000);
    assert.deepEqual(lines, ['--to-pr pr-h.md']);
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: a clean merge with no package.json version is pushed', async () => {
  const w = prWorld('pu-nopkg', { pkg: false });
  try {
    const a = prBranch(w, 'auto/pr-a');
    const b = prBranch(w, 'auto/pr-b');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    const mainA = mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
    assert.equal('version' in ev, false);
    assert.equal(git(w.origin, 'rev-parse', 'auto/pr-b^2'), mainA);
    assert.equal(git(w.origin, 'log', '-1', '--format=%s', 'auto/pr-b'), 'chore: merge main into auto/pr-b');
  } finally { unregister([w.name]); }
});

test('PR update: off with autoUpdatePrs false', async () => {
  const w = prWorld('pu-off', { entry: { autoUpdatePrs: false } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event');
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prBases, {});
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: only open auto/ PRs on the same base', async () => {
  const w = prWorld('pu-filter');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const x = prBranch(w, 'feature/x', { version: '1.5.0' });
    const dv = prBranch(w, 'auto/pr-dev', { version: '1.5.0' });
    const cl = prBranch(w, 'auto/pr-closed', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'feature/x', x), prow(w, 42, 'auto/pr-dev', dv, 'OPEN', { baseRefName: 'develop' }),
      prow(w, 43, 'auto/pr-closed', cl, 'CLOSED')];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    await settle(async () => ofType(await events(w.name), 'pr-merged').length && !Object.keys(watchJson(w.name).prBases).length, 'the base is read', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prBases, {});
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.deepEqual([headOf(w, 'feature/x'), headOf(w, 'auto/pr-dev'), headOf(w, 'auto/pr-closed')], [x, dv, cl]);
  } finally { unregister([w.name]); }
});

test('PR update: a live run waits, and is updated when it stops', async () => {
  const w = prWorld('pu-live');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline pr-b.md'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/pr-b'], 'the queued PR', 30000);
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(watchJson(w.name).prUpdates['auto/pr-b'].lastReason, 'busy');
    assert.equal(headOf(w, 'auto/pr-b'), b);
    helper.kill();
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: the run worktree moves forward when clean, and a dirty one is skipped', async () => {
  const w = prWorld('pu-wt');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    git(w.root, 'fetch', '-q', 'origin');
    const wtB = path.join(tmp, 'worktrees', w.name, 'pr-b'), wtC = path.join(tmp, 'worktrees', w.name, 'pr-c');
    git(w.root, 'worktree', 'add', '-q', '-b', 'auto/pr-b', wtB, 'origin/auto/pr-b');
    git(w.root, 'worktree', 'add', '-q', '-b', 'auto/pr-c', wtC, 'origin/auto/pr-c');
    writeFileSync(path.join(wtC, 'README.md'), 'an edit of the owner\n');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    const eb = ev.find((e) => e.number === 41), ec = ev.find((e) => e.number === 42);
    assert.equal(eb.result, 'updated');
    assert.equal(eb.worktree, 'moved');
    assert.equal(git(wtB, 'rev-parse', 'HEAD'), headOf(w, 'auto/pr-b'));
    assert.equal(ec.result, 'skipped');
    assert.equal(ec.reason, 'the run worktree has 1 changed files');
    assert.equal(headOf(w, 'auto/pr-c'), c);
    assert.equal(prNotes(w.name).length, 0, 'no notification for a skip');
  } finally { unregister([w.name]); }
});

test('PR update: Settings keep autoUpdatePrs false and drop true', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const a = makeRepo('pu-set-a'), b = makeRepo('pu-set-b');
  try {
    const r = await post('/api/registry', { projects: [...registry(), { name: 'pu-set-a', root: a, autoUpdatePrs: false },
      { name: 'pu-set-b', root: b, autoUpdatePrs: true }] });
    assert.equal(r.ok, true);
    const saved = registry();
    assert.equal(saved.find((e) => e.name === 'pu-set-a').autoUpdatePrs, false);
    assert.equal('autoUpdatePrs' in saved.find((e) => e.name === 'pu-set-b'), false);
  } finally { writeFileSync(regFile(), oldText); }
});

// ---- the launch queue (docs/plans-dashboard.md, "Launch queue") ----
// like PIPE_SCRIPT, and each started plan gets a RUNNING report at once, so it counts toward the cap
const RUNNING_SCRIPT = PIPE_SCRIPT +
  `for a in "$@"; do case "$a" in *.md) printf '# Auto-run: x\\n\\n## Status: RUNNING\\n' > ".plans/auto-runs/$a" ;; esac; done\n`;
const HIGH = { load: 20, cores: 8, memFree: 80 };
const launchOf = async (name, slug, p = port) => (await plan(name, slug, p)).launch;
const inLineWith = (name, slug, test, p = port) => settle(async () => {
  const l = await launchOf(name, slug, p);
  return l && l.state === 'queued' && test(l) && l;
}, name + '/' + slug + ' in line', WAIT_MS, p);
const queuePlans = (...slugs) => Object.fromEntries(slugs.map((s) => [s, '# Plan: ' + s + '\n']));
const launchIn = (name, slugs, mode = 'pr', p = port) =>
  postTo(p, '/api/launch', { project: name, items: slugs.map((slug) => ({ slug, mode })) });

test('launch queue: a batch goes in line and starts one by one, in the order of the batch', async () => {
  const root = makeRepo('q-batch', { plans: queuePlans('one', 'two', 'three'), script: RUNNING_SCRIPT });
  try {
    const base = await runningNow();
    await setCap(base + 2);
    register([{ name: 'q-batch', root }]);
    // the batch order is one, two, three; the slug order would be one, three, two
    assert.deepEqual(await launchIn('q-batch', ['one', 'two', 'three']), { ok: true });
    await settle(() => argsOf(root).length === 2, 'two starts');
    assert.deepEqual(argsOf(root), ['--to-pr one.md', '--to-pr two.md']);
    const l = await inLineWith('q-batch', 'three', (x) => x.reason);
    assert.equal(l.position, 1);
    assert.equal(l.reason, `runs ${base + 2}/${base + 2}`);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr one.md', '--to-pr two.md'], 'the cap holds three');
    assert.equal((await launchOf('q-batch', 'three')).state, 'queued');
    report(root, 'one', 'PR OPEN — https://example.test/pr/1');
    await settle(() => argsOf(root).length === 3, 'three starts');
    assert.equal(argsOf(root)[2], '--to-pr three.md');
    assert.equal(existsSync(itemPath('q-batch', 'three')), false, 'the item file is gone');
  } finally { unregister(['q-batch']); await resetGate(); }
});

test('launch queue: an eligible item starts at once, and its item file is gone', async () => {
  const root = makeRepo('q-start', { plans: queuePlans('solo') });
  try {
    register([{ name: 'q-start', root }]);
    assert.deepEqual(await launchIn('q-start', ['solo']), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start', 2 * TICK + 3000);
    assert.deepEqual(argsOf(root), ['--to-pr solo.md']);
    await until(() => !existsSync(itemPath('q-start', 'solo')), 'the item removed');
  } finally { unregister(['q-start']); await resetGate(); }
});

test('launch queue: a high CPU load and low memory hold the line; a calm machine starts it', async () => {
  const root = makeRepo('q-load', { plans: queuePlans('held') });
  try {
    register([{ name: 'q-load', root }]);
    setLoad(HIGH);
    await launchIn('q-load', ['held']);
    await inLineWith('q-load', 'held', (l) => l.reason === 'CPU load 20.0/8');
    setLoad({ load: 1, cores: 8, memFree: 10 });
    await inLineWith('q-load', 'held', (l) => l.reason === 'memory 10% free');
    assert.deepEqual(argsOf(root), []);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr held.md']);
  } finally { unregister(['q-load']); await resetGate(); }
});

test('launch queue: a plan moved to done/ leaves the line while the gate is closed, and the next plan moves up', async () => {
  const root = makeRepo('q-gone', { plans: queuePlans('first', 'second') });
  try {
    register([{ name: 'q-gone', root }]);
    setLoad(HIGH);
    await launchIn('q-gone', ['first', 'second']);
    await inLineWith('q-gone', 'second', (l) => l.position === 2 && l.reason === 'CPU load 20.0/8');
    mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
    renameSync(path.join(root, '.plans', 'first.md'), path.join(root, '.plans', 'done', 'first.md'));
    await settle(() => !existsSync(itemPath('q-gone', 'first')), 'the moved plan to leave the line');
    await inLineWith('q-gone', 'second', (l) => l.position === 1 && l.reason === 'CPU load 20.0/8');
    assert.deepEqual(argsOf(root), [], 'the closed gate still holds the line');
  } finally { unregister(['q-gone']); await resetGate(); }
});

test('launch queue: the gap between two starts, and a resume closes the gap too', async () => {
  const h2 = path.join(tmp, 'home-gap');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-gap', { plans: queuePlans('g1', 'g2', 'r', 'n') });
  register([{ name: 'q-gap', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_LAUNCH_GAP_MS: '3000' }));
  extraServers.push(s2);
  try {
    assert.deepEqual(await launchIn('q-gap', ['g1', 'g2'], 'pr', p2), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the first start', WAIT_MS, p2);
    const t1 = Date.now();
    await inLineWith('q-gap', 'g2', (l) => /^next start in \d+ s$/.test(l.reason || ''), p2);
    await settle(() => argsOf(root).length === 2, 'the second start', 3000 + 2 * TICK + 5000, p2);
    assert.ok(Date.now() - t1 >= 2000, 'the second start waited the gap');
    assert.deepEqual(argsOf(root), ['--to-pr g1.md', '--to-pr g2.md']);
    // a resume starts at once and writes the last start, so the next plan from the line waits the gap again
    await sleep(3200);   // real time: the launch gap (3 s) of the second start ends
    const lastFile = path.join(h2, '.claude', 'pipeline-dashboard', 'launch-last.json');
    const before = JSON.parse(readFileSync(lastFile, 'utf8')).at;
    assert.deepEqual(await postTo(p2, '/api/resume', { project: 'q-gap', slug: 'r' }), { ok: true });
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at > before, 'the resume wrote launch-last.json');
    const tr = Date.now();
    await launchIn('q-gap', ['n'], 'pr', p2);
    await settle(() => argsOf(root).some((a) => a.startsWith('--resume r')), 'the resume', WAIT_MS, p2);
    await inLineWith('q-gap', 'n', (l) => /^next start in/.test(l.reason || ''), p2);
    await settle(() => argsOf(root).includes('--to-pr n.md'), 'the start after the gap', 3000 + 2 * TICK + 5000, p2);
    assert.ok(Date.now() - tr >= 2000, 'n waited the gap after the resume');
  } finally { await stop(s2); }
});

test('launch queue: a check that only the gap holds checks again when the gap ends, not one queue interval later', async () => {
  const h2 = path.join(tmp, 'home-gap-timer');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-gap-timer', { plans: queuePlans('a1', 'a2') });
  register([{ name: 'q-gap-timer', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  // the queue interval is 60 s: only the check of ▶ Launch and the gap timer can start a2 in this test
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_LAUNCH_GAP_MS: '1500', DASH_QUEUE_MS: '60000' }));
  extraServers.push(s2);
  try {
    // no tick requests here: the check of ▶ Launch and the gap retry start the plans by themselves
    assert.deepEqual(await launchIn('q-gap-timer', ['a1'], 'pr', p2), { ok: true });
    await until(() => argsOf(root).length === 1, 'the first start');
    const t1 = Date.now();
    assert.deepEqual(await launchIn('q-gap-timer', ['a2'], 'pr', p2), { ok: true });
    await until(() => argsOf(root).length === 2, 'the start when the gap ends', 10000);
    assert.ok(Date.now() - t1 >= 1000, 'a2 waited the gap');
    assert.deepEqual(argsOf(root), ['--to-pr a1.md', '--to-pr a2.md']);
  } finally { await stop(s2); }
});

test('launch queue: DASH_QUEUE_MS=0 starts a launch at once, and the launch still writes the last start for the watcher gap', async () => {
  const h2 = path.join(tmp, 'home-noqueue');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-off', { plans: queuePlans('now') });
  register([{ name: 'q-off', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_QUEUE_MS: '0' }));
  extraServers.push(s2);
  try {
    const lastFile = path.join(h2, '.claude', 'pipeline-dashboard', 'launch-last.json');
    assert.equal(existsSync(lastFile), false);
    assert.deepEqual(await launchIn('q-off', ['now'], 'pr', p2), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr now.md']);
    assert.equal(existsSync(path.join(h2, '.claude', 'pipeline-dashboard', 'launch-queue', 'q-off', 'now.json')), false, 'no item in line');
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at > 0, 'the launch wrote launch-last.json');
  } finally { await stop(s2); }
});

test('launch queue: a re-launch after "didn\'t start" goes in line again and starts', async () => {
  const skip = PIPE_SCRIPT + 'echo "SKIP: again.md has a worktree"\n';
  const root = makeRepo('q-again', { plans: queuePlans('again'), script: skip });
  try {
    register([{ name: 'q-again', root }]);
    await launchIn('q-again', ['again']);
    await until(async () => (await launchOf('q-again', 'again'))?.state === 'failed', 'the failed launch');
    writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), PIPE_SCRIPT);
    setLoad(HIGH);
    await launchIn('q-again', ['again']);
    assert.equal((await launchOf('q-again', 'again')).state, 'queued', 'the old failure does not hide the line');
    await ticks(2);
    assert.equal((await launchOf('q-again', 'again')).state, 'queued');
    // the re-launch cleared the old "didn't start": out of the line again, the plan has no launch state
    assert.deepEqual(await post('/api/unqueue', { project: 'q-again', slug: 'again' }), { ok: true, removed: true });
    assert.equal(await launchOf('q-again', 'again'), null, 'the old failure is gone');
    await launchIn('q-again', ['again']);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 2, 'the second start');
    assert.equal(existsSync(itemPath('q-again', 'again')), false);
  } finally { unregister(['q-again']); await resetGate(); }
});

test('launch queue: an old mark with no launcher goes back in line and starts', async () => {
  const root = makeRepo('q-retry', { plans: queuePlans('stale') });
  try {
    register([{ name: 'q-retry', root }]);
    mkdirSync(path.join(queueDir(), 'q-retry'), { recursive: true });
    // a mark of 11 minutes ago, no report, no worktree, no launcher process: the start never happened
    writeFileSync(itemPath('q-retry', 'stale'), JSON.stringify({
      id: 'feedbeef00112233', project: 'q-retry', slug: 'stale', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now() - 11 * 60 * 1000,
    }));
    await settle(() => argsOf(root).length === 1, 'the start after the retry');
    assert.deepEqual(argsOf(root), ['--to-pr stale.md']);
    assert.equal(existsSync(itemPath('q-retry', 'stale')), false);
  } finally { unregister(['q-retry']); await resetGate(); }
});

test('launch queue: a launch that throws keeps the plan in line at its place, with no mark', async () => {
  const root = makeRepo('q-throw', { plans: queuePlans('boom') });
  const runs = path.join(root, '.plans', 'auto-runs');
  try {
    // the launcher log cannot be opened: launchPipeline() throws
    rmSync(runs, { recursive: true, force: true });
    writeFileSync(runs, 'not a folder');
    register([{ name: 'q-throw', root }]);
    await launchIn('q-throw', ['boom']);
    await until(() => /launch queue: q-throw\/boom did not launch/.test(server.out()), 'the log line of the failed launch');
    const item = readItemFile('q-throw', 'boom');
    assert.equal(item.startedAt, undefined, 'the mark is removed');
    assert.deepEqual(argsOf(root), []);
    rmSync(runs, { force: true });
    mkdirSync(runs, { recursive: true });
    await settle(() => argsOf(root).length === 1, 'the start once the log can be written');
    assert.equal(readFileSync(path.join(root, '.claude', 'scripts', 'args.log'), 'utf8').trim(), '--to-pr boom.md');
  } finally { unregister(['q-throw']); await resetGate(); }
});

test('launch queue: a generic launch writes the last start, and a live run of a done plan counts toward the cap', async () => {
  const root = makeRepo('q-gen', { pipeline: false, plans: queuePlans('gen') });
  try {
    register([{ name: 'q-gen', root, launchers: [{ label: 'noop', cmd: 'true' }] }]);
    const base = await runningNow();
    const lastFile = path.join(home, '.claude', 'pipeline-dashboard', 'launch-last.json');
    const before = Date.now();
    assert.equal((await post('/api/launch-generic', { project: 'q-gen', slug: 'gen', launcher: 0 })).ok, true);
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at >= before, 'the generic launch wrote launch-last.json');
    await until(async () => (await runningNow()) === base, 'the end of the generic run');
    // a plan moved to done/ whose generic run is still live (its pid is this test process)
    mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
    writeFileSync(path.join(root, '.plans', 'done', 'old-gen.md'), '# Plan: old-gen\n');
    mkdirSync(stateDir('q-gen'), { recursive: true });
    const runsFile = path.join(stateDir('q-gen'), 'runs.json');
    const runsNow = JSON.parse(readFileSync(runsFile, 'utf8'));
    writeFileSync(runsFile, JSON.stringify({ ...runsNow, 'old-gen': { pid: process.pid, label: 'noop', cmd: 'true', startedAt: new Date().toISOString(), exitCode: null } }));
    await until(async () => (await runningNow()) === base + 1, 'the live run of the done plan counted');
  } finally { unregister(['q-gen']); await resetGate(); }
});

test('launch queue: the same slug removed and added again with another mode gets a new id and runs the new mode', async () => {
  const root = makeRepo('q-mode', { plans: queuePlans('swap') });
  try {
    register([{ name: 'q-mode', root }]);
    setLoad(HIGH);
    await launchIn('q-mode', ['swap'], 'verify');
    const first = readItemFile('q-mode', 'swap');
    assert.equal(first.mode, 'verify');
    assert.match(first.id, /^[0-9a-f]{16}$/);
    assert.deepEqual(await post('/api/unqueue', { project: 'q-mode', slug: 'swap' }), { ok: true, removed: true });
    await launchIn('q-mode', ['swap'], 'pr');
    const second = readItemFile('q-mode', 'swap');
    assert.notEqual(second.id, first.id);
    assert.equal(second.mode, 'pr');
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr swap.md']);
  } finally { unregister(['q-mode']); await resetGate(); }
});

test('launch queue: an item marked by a crash is not started twice, and is dropped when its worktree shows', async () => {
  const root = makeRepo('q-crash', { plans: queuePlans('marked') });
  try {
    register([{ name: 'q-crash', root }]);
    const base = await runningNow();
    mkdirSync(path.join(queueDir(), 'q-crash'), { recursive: true });
    writeFileSync(itemPath('q-crash', 'marked'), JSON.stringify({
      id: 'abcdef0123456789', project: 'q-crash', slug: 'marked', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now(),
    }));
    // its launcher may still be in its preflight: the fresh mark counts as a run, so it holds a full cap
    assert.equal(await runningNow(), base + 1, 'a fresh mark counts toward the cap');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'a fresh mark waits');
    assert.ok(existsSync(itemPath('q-crash', 'marked')), 'the item stays');
    mkdirSync(path.join(tmp, 'worktrees', 'q-crash', 'marked'), { recursive: true });
    await settle(() => !existsSync(itemPath('q-crash', 'marked')), 'the drop');
    assert.deepEqual(argsOf(root), []);
    assert.notEqual((await launchOf('q-crash', 'marked'))?.state, 'failed', 'a marked item that got a worktree did start');
    // a start whose run ended (report, no worktree) before the server came back: an old mark is dropped, not retried
    writeFileSync(path.join(root, '.plans', 'done-run.md'), '# Plan: done-run\n');
    writeFileSync(itemPath('q-crash', 'done-run'), JSON.stringify({
      id: '0123abcd0123abcd', project: 'q-crash', slug: 'done-run', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now() - 11 * 60 * 1000,
    }));
    report(root, 'done-run', 'PR OPEN — https://example.test/pr/9');
    await settle(() => !existsSync(itemPath('q-crash', 'done-run')), 'the drop of the finished start');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'the finished start is not launched again');
    assert.notEqual((await launchOf('q-crash', 'done-run'))?.state, 'failed');
  } finally { unregister(['q-crash']); await resetGate(); }
});

test('launch queue: Remove from line, and the bad requests of /api/unqueue', async () => {
  const root = makeRepo('q-rm', { plans: queuePlans('gone') });
  try {
    register([{ name: 'q-rm', root }]);
    setLoad(HIGH);
    await launchIn('q-rm', ['gone']);
    assert.equal((await launchOf('q-rm', 'gone')).state, 'queued');
    assert.deepEqual(await post('/api/unqueue', { project: 'q-rm', slug: 'gone' }), { ok: true, removed: true });
    assert.equal(await launchOf('q-rm', 'gone'), null);
    setLoad(CALM);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), []);
    assert.deepEqual(await post('/api/unqueue', { project: 'q-rm', slug: 'gone' }), { ok: true, removed: false });
    const raw = (data, headers = {}) => fetch(`http://127.0.0.1:${port}/api/unqueue`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
    const bad = await raw({ project: 'q-rm', slug: '../x' });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'bad request' });
    assert.equal((await raw({ project: 'nope-q', slug: 'gone' })).status, 400);
    assert.equal((await raw({ project: 'q-rm', slug: 'gone' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/unqueue`)).status, 404);
  } finally { unregister(['q-rm']); await resetGate(); }
});

test('launch queue: off when the watcher is off — /api/launch-gate says so, /api/unqueue answers 409', async () => {
  const h = path.join(tmp, 'home-qoff');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const root = makeRepo('q-off', { plans: queuePlans('now') });
  register([{ name: 'q-off', root }], h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  try {
    const g = await gateInfo(p);
    assert.equal(g.on, false);
    assert.equal(g.gate, null);
    const r = await fetch(`http://127.0.0.1:${p}/api/unqueue`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'q-off', slug: 'now' }) });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: 'the launch queue is off' });
    // the queue is off: ▶ Launch starts at once, as before
    assert.deepEqual(await launchIn('q-off', ['now'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.equal(existsSync(queueDir(h)), false, 'no line written');
  } finally { await stop(s); }
});

test('launch queue: the line owns a plan in line — the watcher does not start it when its Waits for line becomes true', async () => {
  const api = makeRepo('api-qown', { pipeline: false });
  setPrs('api-qown', [prRow(1, 'OPEN')]);
  // a started plan gets its report at once, as a real launcher writes one: a plan with no trace of its start
  // (no report, no worktree, no launch) would look new to the watcher, with or without the line
  const root = makeRepo('q-own', { plans: { owned: planText(['api-qown PR #1 merged']), met: planText(['api-qown PR #2 merged']) }, script: RUNNING_SCRIPT });
  setPrs('api-qown', [prRow(1, 'OPEN'), prRow(2, 'MERGED')]);
  try {
    setLoad(HIGH);
    register([{ name: 'api-qown', root: api }, { name: 'q-own', root }]);
    await settle(async () => ofType(await events('q-own'), 'wait-met').length, 'the wait-met of met');
    // "met" is met already, the gate is closed; it is put in line by hand before the gate opens
    await launchIn('q-own', ['owned', 'met']);
    setPrs('api-qown', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
    await settle(async () => ofType(await events('q-own'), 'wait-met').length === 2, 'the wait-met of owned');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), []);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 2, 'both start from the line');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root).sort(), ['--to-pr met.md', '--to-pr owned.md'], 'each started once');
    assert.deepEqual(ofType(await events('q-own'), 'auto-launch'), [], 'no auto-start of a plan in line');
  } finally { unregister(['api-qown', 'q-own']); await resetGate(); }
});

test('launch queue: a busy chat holds its plan in line, and the chat is not ended', async () => {
  const root = makeRepo('q-chat', { plans: queuePlans('talk') });
  mkdirSync(path.join(stateDir('q-chat'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('q-chat'), 'ask', 'talk.json'), JSON.stringify({ root: true }));
  try {
    register([{ name: 'q-chat', root }]);
    assert.deepEqual(await post('/api/chat/send', { project: 'q-chat', slug: 'talk', text: 'hold on' }), { ok: true });
    await settle(async () => (await plan('q-chat', 'talk')).chatting, 'the chat to be busy');
    await launchIn('q-chat', ['talk']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'no start while the chat works');
    const held = await launchOf('q-chat', 'talk');
    assert.equal(held.state, 'queued');
    assert.equal(held.reason, 'waits for its chat', 'the row says why, also with an open gate');
    assert.equal((await plan('q-chat', 'talk')).chatting, true, 'the chat still works');
    assert.deepEqual(await post('/api/chat/stop', { project: 'q-chat', slug: 'talk' }), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start after the chat');
  } finally { unregister(['q-chat']); await resetGate(); }
});

test('launch queue: a parked plan and a cleaned plan start; a plan with a worktree is removed with a reason', async () => {
  const root = makeRepo('q-kinds', { plans: queuePlans('parkd', 'clnd', 'wtree') });
  report(root, 'clnd', 'CLEANED — worktree removed');
  mkdirSync(path.join(tmp, 'worktrees', 'q-kinds', 'wtree'), { recursive: true });
  try {
    register([{ name: 'q-kinds', root }]);
    assert.deepEqual(await post('/api/meta', { project: 'q-kinds', slug: 'parkd', status: 'parked' }), { ok: true });
    await launchIn('q-kinds', ['parkd', 'clnd', 'wtree']);
    await settle(() => argsOf(root).length === 2, 'two starts');
    assert.deepEqual(argsOf(root).sort(), ['--to-pr clnd.md', '--to-pr parkd.md']);
    const l = await settle(async () => { const x = await launchOf('q-kinds', 'wtree'); return x?.state === 'failed' && x; }, 'the removed item');
    assert.match(l.output, /^removed from the launch line: /);
    assert.equal(existsSync(itemPath('q-kinds', 'wtree')), false);
  } finally { unregister(['q-kinds']); await resetGate(); }
});

test('launch queue: Settings — the cap is checked, saved and read back; cross-site posts are refused', async () => {
  try {
    const raw = (data, headers = {}) => fetch(`http://127.0.0.1:${port}/api/launch-gate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
    for (const maxRuns of [0, 'x', 51, 2.5]) {
      const r = await raw({ maxRuns });
      assert.equal(r.status, 400);
      assert.deepEqual(await r.json(), { error: 'maxRuns must be 1 to 50' });
    }
    await setCap(3);
    const g = await gateInfo();
    assert.equal(g.maxRuns, 3);
    assert.equal(g.on, true);
    assert.deepEqual(Object.keys(g.gate).sort(), ['cores', 'load', 'memFree', 'open', 'reason', 'running']);
    assert.equal(g.minFreePct, 20);
    assert.equal((await raw({ maxRuns: 4 }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await gateInfo()).maxRuns, 3);
  } finally { await resetGate(); }
});

test('launch queue: a second server on the same HOME adds a plan; only the lock holder starts it, once', async () => {
  const root = makeRepo('q-two', { plans: queuePlans('shared') });
  const [p3, q3] = [await freePort(), await freePort()];
  let s3;
  try {
    register([{ name: 'q-two', root }]);
    s3 = await startServer(envFor(home, p3, q3));
    extraServers.push(s3);
    assert.deepEqual(await launchIn('q-two', ['shared'], 'pr', p3), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr shared.md'], 'started once');
    // the lock holder keeps a "didn't start" in memory; a re-launch through the second server shows in line there too
    const skipRoot = makeRepo('q-two-skip', { plans: queuePlans('again2'), script: PIPE_SCRIPT + 'echo "SKIP: again2.md has a worktree"\n' });
    register([{ name: 'q-two-skip', root: skipRoot }]);
    await launchIn('q-two-skip', ['again2']);
    await settle(async () => (await launchOf('q-two-skip', 'again2'))?.state === 'failed', 'the failed launch in the holder');
    setLoad(HIGH);
    assert.deepEqual(await launchIn('q-two-skip', ['again2'], 'pr', p3), { ok: true });
    assert.equal((await launchOf('q-two-skip', 'again2')).state, 'queued', 'the holder shows the shared line, not its old failure');
  } finally { await stop(s3); unregister(['q-two', 'q-two-skip']); await resetGate(); }
});

test('launch queue: a restart keeps the line and its place', async () => {
  const root = makeRepo('q-rest', { plans: queuePlans('kept') });
  try {
    register([{ name: 'q-rest', root }]);
    setLoad(HIGH);
    await launchIn('q-rest', ['kept']);
    const before = await inLineWith('q-rest', 'kept', (l) => l.reason);
    await restartMain();
    const after = await inLineWith('q-rest', 'kept', () => true);
    assert.equal(after.position, before.position);
    assert.equal(after.at, before.at);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr kept.md']);
  } finally { unregister(['q-rest']); await resetGate(); }
});

test('launch queue: a bad queue file is skipped and kept; a drop leaves a log line', async () => {
  const root = makeRepo('q-bad', { plans: queuePlans('good') });
  const badFile = path.join(queueDir(), 'q-bad', 'bad.json');
  try {
    register([{ name: 'q-bad', root }]);
    mkdirSync(path.dirname(badFile), { recursive: true });
    writeFileSync(badFile, '{');
    // an item of a project that is not registered
    mkdirSync(path.join(queueDir(), 'ghost-q'), { recursive: true });
    writeFileSync(itemPath('ghost-q', 'lost'), JSON.stringify({ id: '0011223344556677', project: 'ghost-q', slug: 'lost', mode: 'pr', at: new Date().toISOString() }));
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200);
    await launchIn('q-bad', ['good']);
    await settle(() => argsOf(root).length === 1, 'the good item starts');
    assert.ok(existsSync(badFile), 'the bad file stays');
    await settle(() => !existsSync(itemPath('ghost-q', 'lost')), 'the drop of the unknown project');
    assert.match(server.out(), /launch queue: removed ghost-q\/lost: no project/);
  } finally { unregister(['q-bad']); await resetGate(); }
});

test('launch queue: a queue error gives a fixed 500 with no path', async () => {
  const root = makeRepo('q-err', { plans: queuePlans('err') });
  try {
    register([{ name: 'q-err', root }]);
    rmSync(queueDir(), { recursive: true, force: true });
    writeFileSync(queueDir(), 'not a folder');
    const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'q-err', items: [{ slug: 'err', mode: 'pr' }] }) });
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { error: 'launch queue error' });
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200, 'the state still answers');
  } finally { rmSync(queueDir(), { force: true }); unregister(['q-err']); await resetGate(); }
});

test('launch queue: a "running" report with no process holds its place one minute, then the next plan takes it', async () => {
  const root = makeRepo('q-dead', { plans: queuePlans('dead', 'next') });
  report(root, 'dead', 'RUNNING');
  try {
    register([{ name: 'q-dead', root }]);
    const base = await runningNow();
    await setCap(base);
    await launchIn('q-dead', ['next']);
    await inLineWith('q-dead', 'next', (l) => l.reason === `runs ${base}/${base}`);
    assert.deepEqual(argsOf(root), [], 'a fresh "running" report still counts');
    // the run died two minutes ago: its report was not written since, and no process runs it
    const old = (Date.now() - 2 * 60 * 1000) / 1000;
    utimesSync(path.join(root, '.plans', 'auto-runs', 'dead.md'), old, old);
    await settle(() => argsOf(root).length === 1, 'the next plan to take the place');
    assert.deepEqual(argsOf(root), ['--to-pr next.md']);
  } finally { unregister(['q-dead']); await resetGate(); }
});

test('launch queue: a resume is not held by a full cap', async () => {
  const root = makeRepo('q-res', { plans: queuePlans('busy', 'back') });
  report(root, 'busy', 'RUNNING');
  try {
    register([{ name: 'q-res', root }]);
    await setCap(Math.max(1, await runningNow()));
    assert.equal((await gateInfo()).gate.open, false);
    assert.deepEqual(await post('/api/resume', { project: 'q-res', slug: 'back' }), { ok: true });
    await settle(() => argsOf(root).some((a) => a.startsWith('--resume back')), 'the resume');
  } finally { unregister(['q-res']); await resetGate(); }
});

// ---- dash launch: the conductor's go record, started by the watcher (conductor plan 3b, D1–D5) ----
const DASH = path.join(path.dirname(SCRIPT), 'dash.mjs');
const goPlan = (decisions = ['D1 one', 'D2 two', 'D3 three'], more = '') =>
  '# Plan: go\n\n- **Base**: main\n\n## Decisions taken for the owner\n\n' + decisions.map((d) => '- ' + d).join('\n') + '\n\n' + more + '## Goal\n\nDo it.\n';
// a pipeline repo in group `group` with a local bare origin; push() commits and pushes plans, validate() adds a decision log
const goRepo = (name, group, plans) => {
  const root = makeRepo(name, { plans });
  const origin = path.join(tmp, name + '-origin.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', origin);
  // the dashboard commits with the repo's own identity (dash push)
  git(root, 'config', 'user.name', 'Ana Example');
  git(root, 'config', 'user.email', 'ana@example.test');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  git(root, 'push', '-q', '-u', 'origin', 'main');
  setPrs(name, []);
  register([{ name, root, group }]);
  return {
    root,
    origin,
    push: (...slugs) => { git(root, 'add', ...slugs.map((s) => '.plans/' + s + '.md')); git(root, 'commit', '-qm', 'plans'); git(root, 'push', '-q'); },
    validate: (...slugs) => {
      mkdirSync(path.join(root, '.plans', '.validations'), { recursive: true });
      for (const s of slugs) writeFileSync(path.join(root, '.plans', '.validations', s + '-validation-round-1.md'), '# round 1\n');
    },
    edit: (slug, text) => writeFileSync(path.join(root, '.plans', slug + '.md'), text),
  };
};
const launchGo = async (project, slug, p = port) => {
  const r = await fetch(`http://127.0.0.1:${p}/api/conductor/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, slug }) });
  return { status: r.status, body: await r.json() };
};
const goList = async (group, p = port) => (await (await fetch(`http://127.0.0.1:${p}/api/ledger?group=${group}`)).json()).conductor.go;
const goDir = (name) => path.join(stateDir(name), 'conductor-go');
const park = (name, slug, status = 'parked') => {
  mkdirSync(stateDir(name), { recursive: true });
  writeFileSync(path.join(stateDir(name), 'plan-meta.json'), JSON.stringify(status ? { [slug]: { status, tags: [] } } : {}));
};
const dashRun = (...args) => {
  try {
    return { code: 0, stdout: execFileSync(process.execPath, [DASH, '--port', String(port), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), stderr: '' };
  } catch (e) { return { code: e.status, stdout: String(e.stdout || ''), stderr: String(e.stderr || '') }; }
};

test('dash launch: the watcher starts a pushed and validated go plan at its next check, for the conductor', async () => {
  const r = goRepo('go1', 'go1g', { alpha: goPlan() });
  try {
    await seen('go1');
    r.push('alpha'); r.validate('alpha');
    assert.deepEqual(await launchGo('go1', 'alpha'), { status: 200, body: { ok: true, queued: true, slug: 'alpha', decisions: ['D1 one', 'D2 two', 'D3 three'] } });
    const rec = JSON.parse(readFileSync(path.join(goDir('go1'), 'alpha.json'), 'utf8'));
    assert.equal(rec.blob, git(r.root, 'rev-parse', 'origin/main:.plans/alpha.md'));
    assert.deepEqual(rec.decisions, ['D1 one', 'D2 two', 'D3 three']);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the go launch'), ['--to-pr alpha.md']);
    const ev = await settle(async () => { const e = ofType(await events('go1'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.mode, e.by]), [['alpha', 'pr', 'conductor']]);
    assert.equal(ofType(await events('go1'), 'wait-met').length, 0, 'a go plan writes no wait-met');
    await settle(() => notes().some((l) => l.includes('-title go1 · started') && l.includes('-message Started for the conductor')), 'the notification');
    assert.deepEqual(await goList('go1g'), [], 'a started plan leaves the go list');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr alpha.md'], 'started once');
    assert.equal(watchJson('go1').met?.alpha, undefined, 'no met is saved for a go plan');
    // a started go plan is done with its go record: a later Discard of the run must not start it again
    await settle(() => !existsSync(path.join(goDir('go1'), 'alpha.json')), 'the go record goes after the start');
  } finally { unregister(['go1']); }
});

test('dash launch: the refusals write no go record, and a plan with no go and no Waits for line never starts', async () => {
  const r = goRepo('go2', 'go2g', {
    asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan(),
    waits: planText(['go2 PR #1 merged']), parkd: goPlan(), ran: goPlan(), failed: goPlan(), quiet: goPlan(),
  });
  const gen = makeRepo('go2gen', { plans: { a: goPlan() }, pipeline: false });
  const solo = makeRepo('go2solo', { plans: { a: goPlan() } });
  register([{ name: 'go2gen', root: gen, group: 'go2g' }, { name: 'go2solo', root: solo }]);
  try {
    await seen('go2');
    r.push('asks', 'novalid', 'parkd', 'ran', 'failed', 'quiet');
    r.validate('asks', 'waits', 'parkd', 'ran', 'failed', 'quiet');
    park('go2', 'parkd');
    report(r.root, 'ran', 'RUNNING');
    // a launch of the watcher that failed before; the watcher keeps it in watch.json
    await settle(() => {
      const w = watchJson('go2');
      if (w?.launched?.failed?.state === 'failed') return true;
      if (w) writeFileSync(path.join(stateDir('go2'), 'watch.json'), JSON.stringify({ ...w, launched: { ...w.launched, failed: { at: ago(0), mode: 'pr', state: 'failed' } } }));
      return false;
    }, 'the failed launch in watch.json');
    const want = [
      ['go2', 'asks', 409, 'the plan has questions for the owner'],
      ['go2', 'novalid', 409, 'validate the plan first'],
      ['go2', 'waits', 409, 'the plan waits for its Waits for lines: the watcher starts it when they are met'],
      ['go2', 'parkd', 409, 'the plan is parked'],
      ['go2', 'ran', 409, 'the plan has a run already'],
      ['go2', 'failed', 409, 'the watcher started this plan before (failed): start it again by hand in the dashboard'],
      ['go2', 'nope', 404, 'plan not found'],
      ['go2', '../x', 404, 'plan not found'],
      ['go2solo', 'a', 400, 'bad project'],
      ['nobody', 'a', 400, 'bad project'],
      ['go2gen', 'a', 400, 'not a pipeline project'],
    ];
    for (const [project, slug, status, error] of want) assert.deepEqual(await launchGo(project, slug), { status, body: { error } }, project + '/' + slug);
    assert.equal(existsSync(goDir('go2')), false, 'no go record');
    assert.equal(existsSync(goDir('go2gen')), false);
    const d = dashRun('launch', 'go2', 'novalid');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 validate the plan first/);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'no plan started: quiet has no go and no Waits for line');
    const cross = await fetch(`http://127.0.0.1:${port}/api/conductor/launch`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ project: 'go2', slug: 'quiet' }) });
    assert.equal(cross.status, 403);
  } finally { unregister(['go2', 'go2gen', 'go2solo']); }
});

test('dash push: commits only the plan and its logs on the base branch and pushes them; dash launch pushes first (the push test of main, on the plan 3e push)', async () => {
  const r = goRepo('gop', 'gopg', { fresh: goPlan(), asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan(), later: goPlan() });
  const onOrigin = (rel) => { try { return git(r.root, 'rev-parse', 'origin/main:' + rel); } catch { return null; } };
  try {
    await seen('gop');
    r.validate('fresh', 'asks', 'later');
    writeFileSync(path.join(r.root, 'notes.txt'), 'work in progress\n');
    let d = dashRun('push', 'gop', 'fresh');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 2 files\)\n$/);
    assert.equal(git(r.root, 'log', '-1', '--format=%s', 'origin/main'), 'docs(plans): add fresh plan');
    assert.deepEqual(git(r.root, 'show', '--name-only', '--format=', 'origin/main').split('\n').sort(),
      ['.plans/.validations/fresh-validation-round-1.md', '.plans/fresh.md']);
    assert.equal(onOrigin('.plans/fresh.md'), git(r.root, 'hash-object', '.plans/fresh.md'));
    assert.match(git(r.root, 'status', '--porcelain'), /\?\? notes\.txt/, 'the other changes stay');
    assert.equal(dashRun('push', 'gop', 'fresh').stdout, 'nothing to push: all plans are on origin/main\n');
    // refusals: questions for the owner, no validation log, another branch, local commits that are not on origin
    d = dashRun('push', 'gop', 'asks');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 the plan has questions for the owner: asks/);
    assert.match(dashRun('push', 'gop', 'novalid').stderr, /dash: 409 validate the plan first: novalid/);
    r.edit('fresh', goPlan() + '\nchanged\n');
    git(r.root, 'checkout', '-q', '-b', 'side');
    assert.match(dashRun('push', 'gop', 'fresh').stderr, /is on side, not main: push the plans by hand/);
    git(r.root, 'checkout', '-q', 'main');
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    assert.match(dashRun('push', 'gop', 'fresh').stderr, /local main differs from origin\/main: push the plans by hand/);
    git(r.root, 'reset', '-q', '--hard', 'HEAD~1');
    assert.equal(onOrigin('.plans/asks.md'), null);
    // origin moved on: the push brings main up to date first
    const other = path.join(tmp, 'gop-other');
    git(tmp, 'clone', '-q', r.origin, other);
    git(other, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '--allow-empty', '-m', 'from elsewhere');
    git(other, 'push', '-q', 'origin', 'main');
    r.edit('fresh', goPlan() + '\nchanged\n');
    d = dashRun('push', 'gop', 'fresh');
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 1 file\)\n$/, d.stderr);
    assert.equal(git(r.root, 'log', '-2', '--format=%s', 'origin/main'), 'docs(plans): update fresh plan\nfrom elsewhere', 'an edit of a pushed plan');
    // dash launch pushes a validated plan that is not on origin
    assert.equal((await launchGo('gop', 'later')).status, 200);
    assert.equal(onOrigin('.plans/later.md'), git(r.root, 'hash-object', '.plans/later.md'));
  } finally { unregister(['gop']); }
});

test('dash launch: a plan that it cannot push waits for the owner\'s push, and the watcher starts it after a push from another clone', async () => {
  const r = goRepo('go8', 'go8g', { later: goPlan(['W1 only']), edited: goPlan() });
  try {
    await seen('go8');
    r.validate('later', 'edited');
    // a local commit that is not on origin: dash push refuses, so the owner pushes by hand
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    const d = dashRun('launch', 'go8', 'later');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^queued: later waits for the push \(local main differs from origin\/main: push the plans by hand\): for a refusal that says try again, run push again; else ask the owner to push it/);
    const body = (await launchGo('go8', 'edited')).body;
    assert.equal(body.waitsForPush, true);
    const rec = JSON.parse(readFileSync(path.join(goDir('go8'), 'later.json'), 'utf8'));
    assert.deepEqual([rec.push, rec.blob, rec.decisions], [true, git(r.root, 'hash-object', '.plans/later.md'), ['W1 only']]);
    r.edit('edited', goPlan() + '\nchanged after the launch\n');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'no plan starts before the push');
    assert.deepEqual((await goList('go8g')).map((g) => [g.slug, g.held]).sort(),
      [['edited', 'changed after dash launch'], ['later', 'waits for the push to origin/main']]);
    // the owner pushes the plan from another clone: only the watcher's fetch can see it
    const other = path.join(tmp, 'go8-other');
    git(tmp, 'clone', '-q', r.origin, other);
    mkdirSync(path.join(other, '.plans'), { recursive: true });
    writeFileSync(path.join(other, '.plans', 'later.md'), readFileSync(path.join(r.root, '.plans', 'later.md')));
    git(other, 'add', '.plans/later.md');
    git(other, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'plan');
    git(other, 'push', '-q', 'origin', 'main');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the push'), ['--to-pr later.md']);
    const ev = await settle(async () => { const e = ofType(await events('go8'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.by]), [['later', 'conductor']]);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr later.md'], 'the edited plan does not start');
  } finally { unregister(['go8']); }
});

test('dash launch: the gate holds a go plan; a plan parked after the go waits; dash launch prints the decisions', async () => {
  const r = goRepo('go3', 'go3g', { held: goPlan(), parked: goPlan(['P1 only']) });
  try {
    await seen('go3');
    r.push('held', 'parked'); r.validate('held', 'parked');
    setLoad(HIGH);
    const d = dashRun('launch', 'go3', 'held');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'queued: held starts at the next watcher check\nDecisions taken for the owner:\n- D1 one\n- D2 two\n- D3 three\n');
    assert.equal((await launchGo('go3', 'parked')).status, 200);
    park('go3', 'parked');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the closed gate holds the go plan');
    const go = await goList('go3g');
    assert.deepEqual(go.map((g) => [g.slug, g.held, g.decisions.length]), [['held', null, 3], ['parked', 'parked', 1]]);
    // the plan rows of /api/state carry the go too, so the sidebar shows the plan as queued (not as a plain plan)
    assert.deepEqual((await plan('go3', 'held')).go, { at: go[0].at, held: null });
    assert.deepEqual((await plan('go3', 'parked')).go, { at: go[1].at, held: 'parked' });
    assert.equal((await plan('go3', 'held')).launch, null, 'a go is no launch: the watcher still starts the plan');
    setLoad(CALM);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the gate opens'), ['--to-pr held.md']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr held.md'], 'the parked go plan does not start');
    assert.equal((await plan('go3', 'held')).go, null, 'a started plan has no go');
    park('go3', null);
    await settle(() => argsOf(r.root).length === 2, 'the start after the unpark');
    assert.equal(argsOf(r.root)[1], '--to-pr parked.md');
  } finally { unregister(['go3']); setLoad(CALM); }
});

// ---- ⏸ Hold and ▶ Release (docs/plans-dashboard.md, "Launch queue") ----
/** POST /api/hold on port p: gives { status, body }. */
const holdAt = async (p, project, slug, hold, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${p}/api/hold`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ project, slug, hold }) });
  // the cross-site refusal (403) is plain text
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
};
const holdOf = (project, slug, hold, headers) => holdAt(port, project, slug, hold, headers);
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const metaOf = (name) => { try { return JSON.parse(readFileSync(path.join(stateDir(name), 'plan-meta.json'), 'utf8')); } catch { return null; } };

test('hold: a held plan with met Waits for lines does not start; Release starts it', async () => {
  const api = makeRepo('api-hold1', { pipeline: false });
  setPrs('api-hold1', [prRow(1, 'MERGED')]);
  const web = makeRepo('hold-web1', { plans: { 'held-plan': planText(['api-hold1 PR #1 merged']) } });
  try {
    register([{ name: 'api-hold1', root: api }, { name: 'hold-web1', root: web }]);
    // no tick ran yet: the hold comes before the watcher sees the met line
    const h = await holdOf('hold-web1', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.equal(h.body.ok, true);
    assert.match(h.body.hold, ISO_TIME);
    await settle(async () => ofType(await events('hold-web1'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the held plan does not start');
    assert.equal((await plan('hold-web1', 'held-plan')).hold, h.body.hold);
    assert.deepEqual(await holdOf('hold-web1', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal((await plan('hold-web1', 'held-plan')).hold, null);
    await settle(() => argsOf(web).length === 1, 'the start after the release');
    assert.deepEqual(argsOf(web), ['--to-pr held-plan.md']);
  } finally { unregister(['api-hold1', 'hold-web1']); }
});

test('hold: a held plan keeps its hold when its Waits for line changes', async () => {
  const web = makeRepo('hold-web2', { plans: { 'held-plan': planText(['hold-api2 PR #1 merged']) } });
  try {
    register([{ name: 'hold-web2', root: web }]);
    const h = await holdOf('hold-web2', 'held-plan', true);
    assert.equal(h.status, 200);
    writeFileSync(path.join(web, '.plans', 'held-plan.md'), planText(['hold-api2 PR #2 merged']));
    const row = await plan('hold-web2', 'held-plan');
    assert.equal(row.hold, h.body.hold, 'the hold stays with the slug');
    assert.equal(row.waits.every((w) => w.met), false);
  } finally { unregister(['hold-web2']); }
});

test('hold: a held plan in line keeps its place, also first in the start order; the next one starts; Release starts it', async () => {
  const root = makeRepo('hold-q', { plans: queuePlans('first', 'second') });
  try {
    register([{ name: 'hold-q', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-q', ['first', 'second']), { ok: true });
    await inLineWith('hold-q', 'second', (l) => l.position === 2);
    // the owner put the held plan first: a held plan does not hold the plans after it
    assert.equal((await post('/api/start-order', { order: ['hold-q/first', 'hold-q/second'] })).ok, true);
    assert.equal((await holdOf('hold-q', 'first', true)).status, 200);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start of the second plan');
    assert.deepEqual(argsOf(root), ['--to-pr second.md']);
    const l = await launchOf('hold-q', 'first');
    assert.equal(l.state, 'queued');
    assert.equal(l.position, 1);
    assert.equal(existsSync(itemPath('hold-q', 'first')), true, 'the held item keeps its file');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr second.md'], 'the held plan still waits');
    assert.equal((await holdOf('hold-q', 'first', false)).status, 200);
    await settle(() => argsOf(root).length === 2, 'the start after the release');
    assert.equal(argsOf(root)[1], '--to-pr first.md');
  } finally { unregister(['hold-q']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: a Hold frees the plans after the held plan in the start order at once, with no watcher tick in between', async () => {
  const root = makeRepo('hold-o', { plans: queuePlans('aye', 'bee') });
  try {
    register([{ name: 'hold-o', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-o', ['aye', 'bee']), { ok: true });
    await inLineWith('hold-o', 'bee', (l) => l.position === 2);
    assert.equal((await post('/api/start-order', { order: ['hold-o/aye', 'hold-o/bee'] })).ok, true);
    // a tick with the gate closed: aye and bee are both ready to start, so aye holds bee
    await tick();
    assert.equal((await plan('hold-o', 'bee')).startAfter, 'hold-o/aye');
    assert.equal((await holdOf('hold-o', 'aye', true)).status, 200);
    assert.equal((await plan('hold-o', 'bee')).startAfter, null, 'the held plan no longer holds bee');
    // the queue check of a Release (here of a plan that is not held) starts bee, before any watcher tick
    setLoad(CALM);
    assert.equal((await holdOf('hold-o', 'bee', false)).status, 200);
    await until(() => argsOf(root).length === 1, 'the start of bee');
    assert.deepEqual(argsOf(root), ['--to-pr bee.md']);
  } finally { unregister(['hold-o']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: a line with only held items still drops a held item that became proposed', async () => {
  const root = makeRepo('hold-p', { plans: queuePlans('solo') });
  try {
    register([{ name: 'hold-p', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-p', ['solo']), { ok: true });
    await inLineWith('hold-p', 'solo', (l) => l.position === 1);
    assert.equal((await holdOf('hold-p', 'solo', true)).status, 200);
    // the status edit keeps the hold (/api/meta), so the line holds only one held item, which must leave the line
    assert.equal((await post('/api/meta', { project: 'hold-p', slug: 'solo', status: 'proposed', tags: [] })).ok, true);
    setLoad(CALM);
    await tick();
    await until(async () => !(await gateInfo()).items.some((i) => i.project === 'hold-p'), 'the drop of the proposed item');
    assert.equal(existsSync(itemPath('hold-p', 'solo')), false);
    assert.deepEqual(argsOf(root), [], 'nothing starts');
  } finally { unregister(['hold-p']); await resetGate(); }
});

test('hold: a line with only held items still drops a held item whose plan runs live', async () => {
  const root = makeRepo('hold-lv', { plans: queuePlans('holdlive') });
  // a process with the run's mark in its command line: the plan runs live, with no worktree and no report yet
  let helper = null;
  try {
    register([{ name: 'hold-lv', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-lv', ['holdlive']), { ok: true });
    await inLineWith('hold-lv', 'holdlive', (l) => l.position === 1);
    assert.equal((await holdOf('hold-lv', 'holdlive', true)).status, 200);
    helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline holdlive.md'], { stdio: 'ignore' });
    setLoad(CALM);
    await settle(async () => !(await gateInfo()).items.some((i) => i.project === 'hold-lv'), 'the drop of the live item');
    assert.equal(existsSync(itemPath('hold-lv', 'holdlive')), false);
    assert.deepEqual(argsOf(root), [], 'nothing starts');
  } finally { helper?.kill(); unregister(['hold-lv']); await resetGate(); }
});

test('hold: ▶ Launch refuses a batch with a held plan and writes no item; after Release it goes in line', async () => {
  const root = makeRepo('hold-l', { plans: queuePlans('other', 'held') });
  try {
    register([{ name: 'hold-l', root }]);
    setLoad(HIGH);
    assert.equal((await holdOf('hold-l', 'held', true)).status, 200);
    const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'hold-l', items: [{ slug: 'other', mode: 'pr' }, { slug: 'held', mode: 'pr' }] }) });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { ok: false, output: 'The plan held is held: click ▶ Release first.' });
    assert.deepEqual((await gateInfo()).items.filter((i) => i.project === 'hold-l'), [], 'nothing in line');
    assert.equal((await holdOf('hold-l', 'held', false)).status, 200);
    assert.deepEqual(await launchIn('hold-l', ['other', 'held']), { ok: true });
    assert.deepEqual((await gateInfo()).items.filter((i) => i.project === 'hold-l').map((i) => i.slug), ['other', 'held']);
  } finally { unregister(['hold-l']); await resetGate(); }
});

test('hold: a held go plan shows held by you and does not start; Release starts it', async () => {
  const r = goRepo('go-hold', 'go-holdg', { gp: goPlan() });
  try {
    await seen('go-hold');
    r.push('gp'); r.validate('gp');
    assert.equal((await holdOf('go-hold', 'gp', true)).status, 200);
    // dash launch does not refuse a held plan: the hold wins at start time
    assert.equal((await launchGo('go-hold', 'gp')).status, 200);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the held go plan does not start');
    assert.equal((await plan('go-hold', 'gp')).go.held, 'held by you');
    assert.deepEqual((await goList('go-holdg')).map((g) => [g.slug, g.held]), [['gp', 'held by you']]);
    assert.equal((await holdOf('go-hold', 'gp', false)).status, 200);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the release'), ['--to-pr gp.md']);
  } finally { unregister(['go-hold']); }
});

test('hold: a released go plan first in the start order still starts before a plan in line after it', async () => {
  const r = goRepo('go-rel', 'go-relg', { gp: goPlan(), lp: '# Plan: lp\n' });
  try {
    await seen('go-rel');
    r.push('gp'); r.validate('gp');
    setLoad(HIGH);
    assert.equal((await holdOf('go-rel', 'gp', true)).status, 200);
    assert.equal((await launchGo('go-rel', 'gp')).status, 200);
    assert.deepEqual(await launchIn('go-rel', ['lp']), { ok: true });
    await inLineWith('go-rel', 'lp', (l) => l.position === 1);
    assert.equal((await post('/api/start-order', { order: ['go-rel/gp', 'go-rel/lp'] })).ok, true);
    // a tick with the gate closed: the held go plan is not ready, so it does not hold lp
    await tick();
    assert.equal((await plan('go-rel', 'lp')).startAfter, null);
    setLoad(CALM);
    // the line check of the release must not start lp first: the go plan is ready again before it
    assert.equal((await holdOf('go-rel', 'gp', false)).status, 200);
    assert.equal((await plan('go-rel', 'lp')).startAfter, 'go-rel/gp');
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'lp waits for the go plan');
    await settle(() => argsOf(r.root).length >= 1, 'the start of the go plan');
    assert.equal(argsOf(r.root)[0], '--to-pr gp.md');
  } finally { unregister(['go-rel']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: slotWhy names a fresh closed gate and drops an old one', async () => {
  const h = path.join(tmp, 'home-slot');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const load = path.join(tmp, 'load-slot.json');
  writeFileSync(load, JSON.stringify({ load: 20, cores: 8 }));
  const api = makeRepo('api-slot', { pipeline: false });
  setPrs('api-slot', [prRow(1, 'MERGED')]);
  const web = makeRepo('hold-slot', { plans: { 'met-plan': planText(['api-slot PR #1 merged']) } });
  register([{ name: 'api-slot', root: api }, { name: 'hold-slot', root: web }], h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, { DASH_GATE_FRESH_MS: '1500', DASH_LOAD_FILE: load }));
  extraServers.push(s);
  try {
    const row = await settle(async () => { const x = await plan('hold-slot', 'met-plan', p); return x.slotWhy && x; }, 'slotWhy', WAIT_MS, p);
    // no memFree in the load file: no memory part
    assert.match(row.slotWhy, /^CPU load 20\.0\/8 \(run slots \d+\/\d+, CPU load 20\.0\/8\)$/);
    // a held plan has no gate check: the last one gets old
    assert.equal((await holdAt(p, 'hold-slot', 'met-plan', true)).status, 200);
    await sleep(1600);
    assert.equal((await plan('hold-slot', 'met-plan', p)).slotWhy, null, 'an old gate check is no reason');
    writeFileSync(load, JSON.stringify(CALM));
    assert.equal((await holdAt(p, 'hold-slot', 'met-plan', false)).status, 200);
    await settle(() => argsOf(web).length === 1, 'the start after the gate opens', WAIT_MS, p);
    assert.deepEqual(argsOf(web), ['--to-pr met-plan.md']);
  } finally { await stop(s); }
});

test('hold: the answers of /api/hold, and a status edit keeps the hold', async () => {
  const root = makeRepo('hold-ans', { plans: queuePlans('held-plan') });
  const gen = makeRepo('hold-gen', { pipeline: false, plans: queuePlans('held-plan') });
  try {
    register([{ name: 'hold-ans', root }, { name: 'hold-gen', root: gen }]);
    assert.deepEqual(await holdOf('nope-hold', 'held-plan', true), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-gen', 'held-plan', true), { status: 400, body: { error: 'not a pipeline project' } });
    assert.deepEqual(await holdOf('hold-ans', '../x', true), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', 'yes'), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-ans', 'no-such-plan', true), { status: 404, body: { error: 'no plan' } });
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'a release with no entry writes nothing');
    assert.equal((await holdOf('hold-ans', 'held-plan', true, { Origin: 'https://evil.example' })).status, 403);
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'a refused request writes nothing');
    let h = await holdOf('hold-ans', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', true), { status: 200, body: { ok: true, hold: h.body.hold } }, 'a second hold keeps its time');
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'the release of an entry with only a hold removes the entry');
    h = await holdOf('hold-ans', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.deepEqual(await post('/api/meta', { project: 'hold-ans', slug: 'held-plan', status: 'ready', tags: ['x'] }), { ok: true });
    const row = await plan('hold-ans', 'held-plan');
    assert.equal(row.hold, h.body.hold, 'a status edit keeps the hold');
    assert.equal(row.status, 'ready');
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.deepEqual(metaOf('hold-ans')['held-plan'], { status: 'ready', tags: ['x'] }, 'the release keeps the status and the tags');
  } finally { unregister(['hold-ans', 'hold-gen']); }
});

test('dash launch: a plan changed after the go does not start until it is pushed and launched again', async () => {
  const r = goRepo('go4', 'go4g', { pushedagain: goPlan(), localedit: goPlan(['L1']) });
  try {
    await seen('go4');
    r.push('pushedagain', 'localedit'); r.validate('pushedagain', 'localedit');
    setLoad(HIGH);
    assert.equal((await launchGo('go4', 'pushedagain')).status, 200);
    assert.equal((await launchGo('go4', 'localedit')).status, 200);
    // (a) a new commit of the plan on origin; (b) a local edit only
    r.edit('pushedagain', goPlan() + '\nsecond version\n'); r.push('pushedagain');
    r.edit('localedit', goPlan(['L1']) + '\nnot pushed\n');
    setLoad(CALM);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'a changed plan does not start');
    assert.deepEqual((await goList('go4g')).map((g) => [g.slug, g.held]),
      [['pushedagain', 'changed after dash launch'], ['localedit', 'changed after dash launch']]);
    // (a) a new dash launch binds the go to the new pushed content; (b) the local file is the launched content again
    assert.equal((await launchGo('go4', 'pushedagain')).status, 200);
    git(r.root, 'checkout', '--', '.plans/localedit.md');
    await settle(() => argsOf(r.root).length === 2, 'both starts');
    assert.deepEqual(argsOf(r.root).sort(), ['--to-pr localedit.md', '--to-pr pushedagain.md']);
  } finally { unregister(['go4']); setLoad(CALM); }
});

test('dash launch: the cached go list still shows a local edit, its undo and a new push at once', async () => {
  const r = goRepo('go7', 'go7g', { cached: goPlan() });
  try {
    await seen('go7');
    r.push('cached'); r.validate('cached');
    setLoad(HIGH);
    assert.equal((await launchGo('go7', 'cached')).status, 200);
    // past the racy window of statMemo, so the answers are cached
    await new Promise((res) => setTimeout(res, 2200));
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null]);
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null], 'the cached answer');
    r.edit('cached', goPlan() + '\nlocal edit\n');
    assert.deepEqual((await goList('go7g')).map((g) => g.held), ['changed after dash launch'], 'a local edit shows at the next read');
    git(r.root, 'checkout', '--', '.plans/cached.md');
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null], 'the undo shows at the next read');
    await new Promise((res) => setTimeout(res, 2200));
    await goList('go7g');
    // a new version on origin (the push rewrites the ref origin/main), then the local file back to the launched text
    r.edit('cached', goPlan() + '\npushed\n'); r.push('cached');
    r.edit('cached', goPlan());
    assert.deepEqual((await goList('go7g')).map((g) => g.held), ['changed after dash launch'], 'a new origin version shows at the next read');
    assert.deepEqual(argsOf(r.root), [], 'the gate held the plan');
  } finally { unregister(['go7']); setLoad(CALM); }
});

test('dash launch: the held reasons of the go list, a worktree refusal, and the cleanup of old go files', async () => {
  const r = goRepo('go6', 'go6g', { waitslater: goPlan(), asklater: goPlan(), wtlater: goPlan(), gone: goPlan(), wtonly: goPlan(), next: goPlan() });
  try {
    await seen('go6');
    r.push('waitslater', 'asklater', 'wtlater', 'gone', 'wtonly', 'next');
    r.validate('waitslater', 'asklater', 'wtlater', 'gone', 'wtonly', 'next');
    // a run worktree of a plan: the folder that worktreeOf() reads (<parent of the repo>/worktrees/<repo>/<slug>)
    const wt = (slug) => mkdirSync(path.join(tmp, 'worktrees', 'go6', slug), { recursive: true });
    wt('wtonly');
    assert.deepEqual(await launchGo('go6', 'wtonly'), { status: 409, body: { error: 'the plan has a run already' } }, 'a worktree alone refuses');
    setLoad(HIGH);
    for (const s of ['waitslater', 'asklater', 'wtlater', 'gone']) assert.equal((await launchGo('go6', s)).status, 200, s);
    // after the go: a Waits for line, an owner question, a worktree, and a deleted plan file
    r.edit('waitslater', '# Plan: go\n\n- **Base**: main\n- **Waits for**: go6 PR #1 merged\n\n## Goal\n\nDo it.\n');
    r.edit('asklater', goPlan(['D1 one'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'));
    wt('wtlater');
    unlinkSync(path.join(r.root, '.plans', 'gone.md'));
    assert.deepEqual((await goList('go6g')).map((g) => [g.slug, g.held]).sort(),
      [['asklater', 'has questions for the owner'], ['waitslater', 'has Waits for lines'], ['wtlater', 'has a run or a worktree']],
      'a go file whose plan is gone is not listed');
    assert.equal(existsSync(path.join(goDir('go6'), 'gone.json')), true);
    // the next dash launch removes the go file of the plan that is gone, and keeps the others
    assert.equal((await launchGo('go6', 'next')).status, 200);
    assert.deepEqual(readdirSync(goDir('go6')).filter((n) => n.endsWith('.json')).sort(), ['asklater.json', 'next.json', 'waitslater.json', 'wtlater.json']);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the closed gate holds them all');
  } finally { setLoad(CALM); unregister(['go6']); }
});

test('dash launch: go requests at the same time, also from a second dashboard, all start', async () => {
  const r = goRepo('go5', 'go5g', { one: goPlan(), two: goPlan(), three: goPlan() });
  const p2 = await freePort(), q2 = await freePort();
  const second = await startServer(envFor(home, p2, q2));
  extraServers.push(second);
  try {
    await seen('go5');
    r.push('one', 'two', 'three'); r.validate('one', 'two', 'three');
    setLoad(HIGH);
    const answers = await Promise.all([launchGo('go5', 'one'), launchGo('go5', 'two'), launchGo('go5', 'three', p2)]);
    assert.deepEqual(answers.map((a) => a.status), [200, 200, 200]);
    assert.deepEqual(readdirSync(goDir('go5')).filter((n) => n.endsWith('.json')).sort(), ['one.json', 'three.json', 'two.json']);
    setLoad(CALM);
    await settle(() => argsOf(r.root).length === 3, 'three starts');
    assert.deepEqual(argsOf(r.root).sort(), ['--to-pr one.md', '--to-pr three.md', '--to-pr two.md']);
  } finally { await stop(second); unregister(['go5']); setLoad(CALM); }
});

// ---- fleet waves: each world has its own HOME, its own throwaway templates repo (DASH_WAVE_TEMPLATES) and a fake
// upgrade script (DASH_UPGRADE_RUN), so the real templates never change and no real upgrade run or Claude starts ----

// the fake upgrade run: logs its repo, then writes the run status from <repo>/fake-upgrade.json
//   state (default pr), templatesHash (default the text of FLEET_HASH_FILE), hash (the repo's bootstrapHash),
//   pid (default its own), number (the PR, default 12), error
const FAKE_UPGRADE = `const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = process.argv[2];
fs.appendFileSync(process.env.FLEET_UPGRADE_LOG, root + '\\n');
let o = {};
try { o = JSON.parse(fs.readFileSync(path.join(root, 'fake-upgrade.json'), 'utf8')); } catch {}
const n = o.number || 12;
const st = { state: o.state || 'pr', templatesHash: o.templatesHash || fs.readFileSync(process.env.FLEET_HASH_FILE, 'utf8').trim(),
  hash: o.hash, runId: crypto.randomUUID(), startedAt: new Date().toISOString(), pid: o.pid || process.pid,
  branch: 'auto/bootstrap-upgrade-' + o.hash, pr: { number: n, url: 'https://github.com/example/' + path.basename(root) + '/pull/' + n } };
if (o.error) st.error = o.error;
fs.mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
fs.writeFileSync(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json'), JSON.stringify(st));
`;
const DASH_ROOT = path.resolve(path.dirname(SCRIPT), '..', '..');
const FAKE_HASH = 'ffffffffffffffff';
const SECRET_ERROR = 'HTTP 401 https://api.example.test/x?token=abc sk-test-0000';
const filesUnder = (dir) => {
  try { return readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => statSync(f).isFile()).sort(); } catch { return []; }
};
/**
 * A repo set up with /bootstrap-project whose answers changed after the apply: render.mjs --status says outdated.
 * Each removed skill file is one more file to add back, so `drop` sets how many files differ.
 */
const outdatedRepo = (name, drop = 0, { github = true } = {}) => {
  const root = makeRepo(name);
  if (github) gitRemote(root, name); else git(root, 'init', '-q');
  const render = path.join(SKILL_DIR, 'scripts', 'render.mjs');
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [render, root, '--stage', path.join(tmp, name + '-stage'), '--apply', 'new'], { stdio: 'ignore' });
  const params = JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  for (const f of filesUnder(path.join(root, '.claude', 'skills')).slice(0, drop)) unlinkSync(f);
  const bh = JSON.parse(execFileSync(process.execPath, [render, root, '--status'], { encoding: 'utf8' })).hash;
  writeFileSync(path.join(root, 'fake-upgrade.json'), JSON.stringify({ hash: bh }));
  return { name, root, bh };
};
const liveHelper = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
/**
 * A fleet world: an own HOME, a templates repo `tpl` (branch main, pushed to a bare origin) with templates/core.md and
 * templates/extra.md, the outdated repos `repos` ([short name, files to drop]), and a server with the watcher on.
 */
const fleetWorld = async (prefix, repos, { dirty = false, self = false, local = false, collect = path.join(tmp, prefix + '-collect') } = {}) => {
  const h = path.join(tmp, prefix + '-home');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const tpl = path.join(tmp, prefix + '-tpl'), origin = path.join(tmp, prefix + '-tpl.git');
  mkdirSync(path.join(tpl, 'templates'), { recursive: true });
  mkdirSync(path.join(tpl, '.claude'), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(tpl, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(tpl, '.claude', 'bootstrap.json'), JSON.stringify({ git: { base: 'main' } }));
  writeFileSync(path.join(tpl, 'templates', 'core.md'), 'v1\n');
  writeFileSync(path.join(tpl, 'templates', 'extra.md'), 'extra\n');
  git(tpl, 'add', '-A'); git(tpl, 'commit', '-qm', 'templates');
  git(tpl, 'remote', 'add', 'origin', origin); git(tpl, 'push', '-q', '-u', 'origin', 'main');
  const fake = path.join(tmp, 'fake-upgrade.cjs');
  if (!existsSync(fake)) writeFileSync(fake, FAKE_UPGRADE);
  const w = { h, tpl, tdir: path.join(tpl, 'templates'), repos: {},
    hashFile: path.join(tmp, prefix + '-fleet-templates-hash'), log: path.join(tmp, prefix + '-upgrade-args.log'),
    nlog: path.join(tmp, prefix + '-notify.log'), fleetFile: path.join(h, '.claude', 'pipeline-dashboard', 'bootstrap-fleet.json') };
  w.hash = () => templatesHash(w.tdir);
  // the fake run reads the wave hash from this file: the server's spawn env is fixed at its start
  w.saveHash = () => writeFileSync(w.hashFile, w.hash());
  w.commitPush = () => { w.saveHash(); git(tpl, 'add', '-A'); git(tpl, 'commit', '-qm', 'change'); git(tpl, 'push', '-q'); return w.hash(); };
  w.push = (file, text) => {
    const f = path.join(w.tdir, file);
    if (text == null) rmSync(f); else writeFileSync(f, text);
    return w.commitPush();
  };
  if (dirty) writeFileSync(path.join(w.tdir, 'core.md'), 'dirty\n');
  w.saveHash();
  const entries = [];
  for (const [short, drop] of repos) { w.repos[short] = outdatedRepo(prefix + '-' + short, drop); entries.push({ name: w.repos[short].name, root: w.repos[short].root }); }
  if (local) { w.repos.local = outdatedRepo(prefix + '-local', 0, { github: false }); entries.push({ name: w.repos.local.name, root: w.repos.local.root }); }
  if (self) {
    // the dashboard's own repo, with an empty plans folder so no real plan is read
    const plansDir = path.join(tmp, prefix + '-self-plans');
    mkdirSync(plansDir, { recursive: true });
    w.repos.self = { name: prefix + '-self', root: DASH_ROOT };
    entries.push({ name: prefix + '-self', root: DASH_ROOT, plansDir });
  }
  register(entries, h);
  w.port = await freePort(); w.qa = await freePort();
  w.extra = { DASH_WAVE_TEMPLATES: w.tdir, DASH_UPGRADE_RUN: fake, DASH_COLLECT_REPO: collect,
    DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: w.nlog, FLEET_HASH_FILE: w.hashFile, FLEET_UPGRADE_LOG: w.log };
  w.start = async () => { w.server = await startServer(envFor(h, w.port, w.qa, w.extra)); extraServers.push(w.server); };
  await w.start();
  w.file = () => { try { return JSON.parse(readFileSync(w.fleetFile, 'utf8')); } catch { return null; } };
  w.wave = () => w.file()?.waves?.at(-1) || null;
  w.member = (short) => w.wave()?.members?.[w.repos[short].name] || null;
  w.fleet = async (p = w.port) => (await fetch(`http://127.0.0.1:${p}/api/fleet`)).json();
  w.row = async (short) => (await w.fleet()).projects.find((r) => r.name === w.repos[short].name);
  w.lines = () => (existsSync(w.log) ? readFileSync(w.log, 'utf8').trim().split('\n').filter(Boolean) : []);
  w.notes = () => (existsSync(w.nlog) ? readFileSync(w.nlog, 'utf8').trim().split('\n').filter(Boolean) : []);
  w.act = (action, p = w.port) => postTo(p, '/api/fleet', { action });
  w.fake = (short, o = {}) => writeFileSync(path.join(w.repos[short].root, 'fake-upgrade.json'), JSON.stringify({ hash: w.repos[short].bh, ...o }));
  const runFile = (short) => path.join(w.repos[short].root, '.plans', 'auto-runs', 'bootstrap-upgrade.json');
  w.run = (short) => JSON.parse(readFileSync(runFile(short), 'utf8'));
  w.setRun = (short, o) => writeFileSync(runFile(short), JSON.stringify(o));
  w.branch = (short, hash = w.repos[short].bh) => 'auto/bootstrap-upgrade-' + hash;
  w.pr = (short, n, state, branch = w.branch(short)) => setPrs(w.repos[short].name, [prRow(n, state, { headRefName: branch })]);
  // the baseline is saved, and each repo's bootstrap status is read (its files count shows)
  // a wait for the watcher work of this world's server: it asks that server for the ticks
  w.settle = (fn, what, ms = WAIT_MS) => settle(fn, what, ms, w.port);
  w.ready = (shorts = repos.map(([s]) => s)) => w.settle(async () => {
    if (!w.file()?.baseline) return false;
    const f = await w.fleet();
    return shorts.every((s) => f.projects.find((r) => r.name === w.repos[s].name)?.differ != null) && f;
  }, prefix + ': the fleet baseline and the bootstrap status of each repo');
  w.differ = async (short) => (await w.row(short)).differ;
  return w;
};
const groupOf = (line) => (line.match(/-group (\S+)/) || [])[1];

test('fleet: the first tick is a baseline, templates that are not ready start nothing, a push starts the canary only, its merge the others and the collector', async () => {
  const w = await fleetWorld('fa', [['api', 0], ['web', 3]], { self: true, local: true });
  const helper = liveHelper();
  try {
    const f0 = await w.ready();
    assert.equal(w.file().baseline, w.hash());
    assert.deepEqual(w.file().waves, []);
    assert.equal(f0.ready, true, f0.why);
    await ticks(3, w.port);
    await quiet();
    assert.deepEqual(w.lines(), [], 'the baseline starts nothing');
    assert.ok(await w.differ('api') < await w.differ('web'), 'api has fewer changed files than web');
    assert.equal((await w.row('self')).state, 'self');
    assert.equal((await w.row('local')).state, 'no-github');

    // an uncommitted edit, a commit that is not pushed, another branch: not ready, nothing starts
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    await w.settle(async () => /uncommitted/.test((await w.fleet()).why || ''), 'the uncommitted reason');
    assert.equal((await w.fleet()).ready, false);
    git(w.tpl, 'add', '-A'); git(w.tpl, 'commit', '-qm', 'v2');
    await w.settle(async () => /not pushed/.test((await w.fleet()).why || ''), 'the not-pushed reason');
    git(w.tpl, 'checkout', '-q', '-b', 'side');
    await w.settle(async () => /not on main/.test((await w.fleet()).why || ''), 'the base-branch reason');
    git(w.tpl, 'checkout', '-q', 'main');
    await quiet();
    assert.deepEqual(w.lines(), []);
    assert.deepEqual(w.file().waves, []);

    // the push: one canary run, in the repo with fewer changed files
    w.saveHash();
    git(w.tpl, 'push', '-q');
    const h1 = w.hash();
    await w.settle(() => w.lines().length === 1, 'the canary start');
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    const launch = ofType(await events(w.repos.api.name, w.port), 'wave-launch');
    assert.deepEqual(launch.map((e) => [e.hash, e.role]), [[h1, 'canary']]);
    w.pr('api', 12, 'OPEN');
    await w.settle(async () => { const r = await w.row('api'); return r.state === 'pr' && r.pr?.number === 12 && r.role === 'canary'; }, 'the canary PR row');
    const canaryNote = await w.settle(() => w.notes().find((l) => l.includes('Fleet · canary-pr')), 'the canary notification');
    assert.match(canaryNote, /canary/);
    assert.ok(canaryNote.includes('?fleet=1&n='), canaryNote);
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower before the canary merge');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · canary-pr')).length, 1, 'one canary notification');

    // the merge: the follower starts, then the collector (no wave list: nothing to collect), then done
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.lines().length === 2, 'the follower start');
    assert.equal(w.lines()[1], w.repos.web.root);
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    assert.ok(w.wave().collect.at);
    assert.equal(w.wave().collect.output, 'nothing to collect');
    const doneNote = await w.settle(() => w.notes().find((l) => l.includes('Fleet · done')), 'the done notification');
    const collectNote = w.notes().find((l) => l.includes('Fleet · collect'));
    assert.ok(collectNote, 'a collect notification');
    assert.notEqual(groupOf(doneNote), groupOf(collectNote), 'the done notice has its own notifier group');
    for (const r of [w.repos.self.root, w.repos.local.root]) assert.ok(!w.lines().includes(r), 'never a member: ' + r);
    // the follower PR merges too: no open PR is left for a later wave to adopt
    w.pr('web', 12, 'MERGED');

    // a commit that only deletes a template file starts a wave; with a wave list for its hash, the collector starts
    rmSync(path.join(w.tdir, 'extra.md'));
    const h2 = w.hash();
    const collect = path.join(tmp, 'fa-collect');
    mkdirSync(path.join(collect, '.claude'), { recursive: true });
    mkdirSync(path.join(collect, '.plans'), { recursive: true });
    git(collect, 'init', '-q', '-b', 'main');
    const waves = path.join(w.h, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
    mkdirSync(waves, { recursive: true });
    writeFileSync(path.join(waves, h2 + '.jsonl'), [['nimbus-shop', 's1', '2026-11-27T10:00:00.000Z'], ['nimbus-web', 'w1', '2026-11-27T11:00:00.000Z']].flatMap(([p, run, at]) => {
      const base = { v: 1, run, runAt: at, at, templatesHash: h2, repo: path.join(tmp, p), project: p, renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
      return [{ ...base, kind: 'run', id: run + '#0', of: 1 },
        { ...base, kind: 'update', id: run + '#1', names: [p, 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }];
    }).map((l) => JSON.stringify(l) + '\n').join(''));
    w.commitPush();
    await w.settle(() => w.file().waves.length === 2 && w.wave().hash === h2, 'the wave of the delete-only commit');
    await w.settle(() => existsSync(path.join(collect, '.plans', 'auto-runs', 'bootstrap-collect.json')), 'the collector start');
    await w.settle(() => w.wave().stage === 'done', 'the second wave end');

    // a newer hash supersedes a wave in its canary stage; the canary run of the older templates is not adopted
    await sleep(5500);   // the runs of the last wave are now older than the 5 s slack of the next one
    w.fake('api', { state: 'running', pid: helper.pid, hash: FAKE_HASH });
    const before3 = w.lines().length;
    const h3 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave().hash === h3 && w.member('api').state === 'running', 'the canary of the third wave runs');
    assert.equal(w.lines().length, before3 + 1);
    w.fake('api');
    const h4 = w.push('core.md', 'v4\n');
    await w.settle(() => w.file().waves.length === 4 && w.wave().hash === h4, 'the fourth wave');
    assert.equal(w.file().waves[2].stage, 'superseded');
    await ticks(4, w.port);
    await quiet();
    assert.equal(w.lines().length, before3 + 1, 'the live run of older templates holds the start');
    assert.equal(w.member('api').state, 'waiting');
    assert.equal(ofType(await events(w.repos.api.name, w.port), 'wave-launch').filter((e) => e.hash === h4).length, 0);
    assert.equal(w.file().waves[2].stage, 'superseded', 'a superseded wave stays so');
    // the old run ends: the next tick starts the repo for the new wave
    await stop(helper);
    await w.settle(() => w.lines().length === before3 + 2, 'the start after the old run ended');
    await w.settle(async () => ofType(await events(w.repos.api.name, w.port), 'wave-launch').some((e) => e.hash === h4), 'the wave-launch event of the new wave');
  } finally { await stop(helper); await stop(w.server); }
});

test('fleet: a failed canary blocks the wave, Next canary goes on, a closed canary PR blocks, Retry starts it again; errors are redacted', async () => {
  const w = await fleetWorld('fb', [['api', 0], ['web', 3], ['docs', 6]]);
  try {
    await w.ready();
    const d = [await w.differ('api'), await w.differ('web'), await w.differ('docs')];
    assert.ok(d[0] < d[1] && d[1] < d[2], 'the files counts differ: ' + d);
    w.fake('api', { state: 'failed', hash: FAKE_HASH, error: SECRET_ERROR });
    w.push('core.md', 'v2\n');
    await w.settle(() => w.wave()?.stage === 'blocked', 'the blocked wave');
    assert.match(w.wave().why, /canary fb-api failed/);
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    const blocked = await w.settle(() => { const l = w.notes().filter((x) => x.includes('Fleet · blocked')); return l.length && l; }, 'the blocked notification');
    assert.equal(blocked.length, 1);
    const failedEv = await w.settle(async () => { const e = ofType(await events(w.repos.api.name, w.port), 'wave-launch-failed'); return e.length && e; }, 'the wave-launch-failed event');
    for (const text of [readFileSync(w.fleetFile, 'utf8'), JSON.stringify(await w.fleet()), blocked[0], JSON.stringify(failedEv)]) {
      assert.ok(!text.includes('abc') && !text.includes('sk-test-0000'), 'redacted: ' + text.slice(0, 300));
    }
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower while blocked');

    // Next canary: web
    assert.deepEqual(await w.act('next'), { ok: true });
    await w.settle(() => w.lines().length === 2, 'the next canary');
    assert.equal(w.lines()[1], w.repos.web.root);
    await w.settle(() => w.member('web')?.state === 'pr', 'the web canary PR');
    // its PR closed: blocked; Retry is refused for a closed PR, Next canary works
    w.pr('web', 12, 'CLOSED');
    await w.settle(() => w.wave().stage === 'blocked' && w.wave().why === 'canary PR #12 was closed', 'the closed canary');
    const retry = await w.act('retry');
    assert.equal(retry.ok, false);
    assert.deepEqual(await w.act('next'), { ok: true });
    await w.settle(() => w.lines().length === 3, 'the third canary');
    assert.equal(w.lines()[2], w.repos.docs.root);
    w.pr('docs', 12, 'MERGED');
    await w.settle(() => w.wave().stage === 'done', 'the wave end: no follower is left');
    assert.equal(w.file().waves[0].members[w.repos.api.name].state, 'failed', 'a rejected canary stays failed');
    assert.equal(w.file().waves[0].members[w.repos.web.name].state, 'closed', 'a rejected canary stays closed');

    // a newer hash supersedes a blocked wave too (after the 5 s slack, so the runs of the first wave do not count)
    await sleep(5500);
    const h2 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave().hash === h2 && w.wave().stage === 'blocked', 'the second wave blocks on the failed canary');
    const h3 = w.push('core.md', 'v4\n');
    await w.settle(() => w.wave().hash === h3 && w.wave().stage === 'blocked', 'the third wave blocks');
    assert.equal(w.file().waves.at(-2).stage, 'superseded');
    const apiStarts = w.lines().filter((l) => l === w.repos.api.root).length;
    // Retry canary after the fix: the same repo starts again, and its failed run is set aside
    w.fake('api', { hash: FAKE_HASH });
    const failedRun = w.run('api').runId;
    assert.match(failedRun, /^[0-9a-f-]{36}$/);
    assert.deepEqual(await w.act('retry'), { ok: true });
    assert.equal(w.wave().members[w.repos.api.name].skipRun, failedRun, 'the failed run is set aside');
    await w.settle(() => w.lines().filter((l) => l === w.repos.api.root).length === apiStarts + 1, 'the retried canary start');
    await w.settle(() => w.member('api').state === 'pr', 'the retried canary PR');
  } finally { await stop(w.server); }
});

test('fleet: Start wave works once, Pause holds new starts, 2 runs at a time, a restart keeps the wave, and only the watcher dashboard acts', async () => {
  const w = await fleetWorld('fc', [['a', 0], ['b', 2], ['c', 4], ['d', 6]]);
  const helper = liveHelper();
  let second = null;
  try {
    await w.ready();
    const d = [];
    for (const s of ['a', 'b', 'c', 'd']) d.push(await w.differ(s));
    assert.ok(d[0] < d[1] && d[1] < d[2] && d[2] < d[3], 'the files counts differ: ' + d);
    // Start wave with an uncommitted edit is refused with the reason; retry and next need a blocked wave
    writeFileSync(path.join(w.tdir, 'core.md'), 'dirty\n');
    const dirty = await w.act('start');
    assert.equal(dirty.ok, false);
    assert.match(dirty.output, /uncommitted/);
    git(w.tpl, 'checkout', '-q', '--', 'templates');
    for (const a of ['retry', 'next']) assert.equal((await w.act(a)).ok, false, a);

    assert.deepEqual(await w.act('start'), { ok: true });
    await w.settle(() => w.lines().length === 1, 'the canary of Start wave');
    assert.deepEqual(w.lines(), [w.repos.a.root]);
    const again = await w.act('start');
    assert.deepEqual(again, { ok: false, output: 'a wave for this hash exists' });
    for (const a of ['retry', 'next']) assert.equal((await w.act(a)).ok, false, a + ' on a wave that is not blocked');

    // Pause: the canary merge starts nothing
    assert.deepEqual(await w.act('pause'), { ok: true });
    w.pr('a', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'followers', 'the followers stage');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'paused: no follower start');
    assert.equal((await w.fleet()).paused, true);

    // Resume: 2 runs at a time
    for (const s of ['b', 'c', 'd']) w.fake(s, { state: 'running', pid: helper.pid });
    assert.deepEqual(await w.act('resume'), { ok: true });
    await w.settle(() => w.lines().length === 3, 'two follower starts');
    assert.deepEqual(w.lines().slice(1).sort(), [w.repos.b.root, w.repos.c.root], 'the first two followers by name');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 3, 'at most 2 runs at a time');

    // a restart keeps the wave: no second start per repo
    await stop(w.server);
    await w.start();
    const lock = path.join(w.h, '.claude', 'pipeline-dashboard', 'watcher.lock');
    await w.settle(() => { try { return JSON.parse(readFileSync(lock, 'utf8')).pid === w.server.pid; } catch { return false; } }, 'the restarted server holds the lock');
    await ticks(6, w.port);
    await quiet();
    assert.equal(w.lines().length, 3, 'no repeated start after the restart');
    assert.equal(w.wave().stage, 'followers');

    // a second dashboard on the same HOME does not hold the watcher lock: it refuses actions
    const p2 = await freePort(), q2 = await freePort();
    second = await startServer(envFor(w.h, p2, q2, w.extra));
    extraServers.push(second);
    assert.deepEqual(await w.act('pause', p2), { ok: false, output: 'The fleet runs in the dashboard that runs the watcher.' });
    assert.equal(w.file().paused, false);

    // one run ends: the next follower starts
    w.setRun('b', { ...w.run('b'), state: 'pr' });
    await w.settle(() => w.lines().length === 4, 'the third follower');
    assert.equal(w.lines()[3], w.repos.d.root);
  } finally { await stop(helper); await stop(second); await stop(w.server); }
});

test('fleet: a run started with the chip is adopted, an open upgrade PR from before the wave is adopted, and a bad fleet file stops the fleet', async () => {
  const w = await fleetWorld('fd', [['api', 0], ['web', 3], ['docs', 6]]);
  try {
    await w.ready();
    const d = [await w.differ('api'), await w.differ('web'), await w.differ('docs')];
    assert.ok(d[0] < d[1] && d[1] < d[2], 'the files counts differ: ' + d);
    const h1 = w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the canary start');
    // the owner starts web with its chip during the wave: its status has the wave's templates
    w.setRun('web', { state: 'pr', templatesHash: h1, hash: w.repos.web.bh, runId: 'chip-1', startedAt: new Date().toISOString(),
      branch: w.branch('web'), pr: { number: 21, url: 'https://github.com/example/fd-web/pull/21' } });
    await w.settle(async () => (await w.row('web')).state === 'pr', 'the chip run adopted');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the first wave end');
    assert.deepEqual(w.lines(), [w.repos.api.root, w.repos.docs.root], 'web was not started');
    assert.equal(w.file().waves[0].members[w.repos.web.name].pr.number, 21);

    // an open upgrade PR of the same rendered files, from a run of one day ago, counts for the canary
    w.setRun('api', { state: 'pr', templatesHash: 'eeeeeeeeeeeeeeee', hash: w.repos.api.bh, runId: 'old-1', startedAt: ago(86400000),
      branch: w.branch('api'), pr: { number: 30, url: 'https://github.com/example/fd-api/pull/30' } });
    w.pr('api', 30, 'OPEN');
    w.pr('docs', 12, 'MERGED');
    await sleep(5500);   // the docs run of the first wave is now older than the 5 s slack: it needs a new start
    const h2 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave()?.hash === h2 && w.member('api')?.state === 'pr' && w.member('api').pr?.number === 30, 'the open PR adopted');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 2, 'no run for the adopted PR');
    assert.equal(w.member('api').state, 'pr');
    w.pr('api', 30, 'MERGED');
    await w.settle(() => w.lines().length === 3, 'the follower after the adopted PR merged');
    assert.equal(w.lines()[2], w.repos.docs.root);
    await w.settle(() => w.wave().stage === 'done', 'the second wave end');

    // a fleet file that cannot be read: nothing changes, the drawer says why, the actions are refused, one log line
    writeFileSync(w.fleetFile, '{"waves":');
    w.push('core.md', 'v4\n');
    const badLines = () => w.server.out().split('bootstrap-fleet.json cannot be read').length - 1;
    await w.settle(() => badLines() >= 1, 'the log line of the bad fleet file');
    await ticks(4, w.port);
    await quiet();
    assert.equal(readFileSync(w.fleetFile, 'utf8'), '{"waves":');
    assert.equal(w.lines().length, 3);
    const f = await w.fleet();
    assert.equal(f.ready, false);
    assert.equal(f.why, 'bootstrap-fleet.json cannot be read: fix it or delete it');
    assert.deepEqual(await w.act('pause'), { ok: false, output: 'bootstrap-fleet.json cannot be read: fix it or delete it' });
    assert.equal(badLines(), 1, 'logged once over several ticks');
  } finally { await stop(w.server); }
});

test('fleet: while the PR list cannot be read, an old merged PR on the reused branch does not count as the canary merge', async () => {
  const w = await fleetWorld('fg', [['api', 0], ['web', 3]]);
  const failList = () => path.join(ghDir, w.repos.api.name, 'fail-list');
  try {
    await w.ready();
    // the first wave: api's PR #12 on auto/bootstrap-upgrade-<api hash> merges, web follows and merges too
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the first canary');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the first wave end');
    w.pr('web', 12, 'MERGED');
    await sleep(5500);   // the runs of the first wave are older than the 5 s slack of the next one
    // the next wave reuses the branch: its new run opens PR #13 there, but gh fails, so the list still says #12 MERGED
    writeFileSync(failList(), 'gh: network down');
    w.fake('api', { number: 13 });
    w.push('core.md', 'v3\n');
    await w.settle(() => w.lines().length === 3, 'the second canary');
    assert.equal(w.lines()[2], w.repos.api.root);
    await w.settle(() => w.run('api').pr?.number === 13, 'the new run status');
    await ticks(5, w.port);
    await quiet();
    assert.notEqual(w.member('api').state, 'merged', 'no merge while the PR list cannot be read');
    assert.equal(w.wave().stage, 'canary');
    assert.equal(w.lines().length, 3, 'no follower start');
    // gh works again and shows the new open PR: the canary waits for its merge
    w.pr('api', 13, 'OPEN');
    unlinkSync(failList());
    await w.settle(() => w.member('api')?.state === 'pr' && w.member('api').pr?.number === 13, 'the canary PR #13');
    assert.equal(w.lines().length, 3);
  } finally { try { unlinkSync(failList()); } catch {} await stop(w.server); }
});

test('fleet: a template edit in progress holds the next starts of a wave; the wave goes on when the templates are back', async () => {
  const w = await fleetWorld('fh', [['api', 0], ['web', 3]]);
  try {
    await w.ready();
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the canary');
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    // an uncommitted edit, then the canary merge: the follower would render the edited templates, so it waits
    writeFileSync(path.join(w.tdir, 'core.md'), 'an edit in progress\n');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'followers', 'the followers stage');
    await ticks(5, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower start while the templates are not ready');
    assert.equal((await w.fleet()).ready, false);
    // the edit is undone: the templates are the wave's again, and the follower starts
    git(w.tpl, 'checkout', '-q', '--', 'templates');
    await w.settle(() => w.lines().length === 2, 'the follower after the edit was undone');
    assert.equal(w.lines()[1], w.repos.web.root);
  } finally { await stop(w.server); }
});

test('fleet: the start answers — a live chip run from before the wave counts, a status error fails, a refused start fails, a removed project is skipped', async () => {
  const w = await fleetWorld('fi', [['api', 0], ['docs', 3], ['gone', 6], ['web', 9]]);
  const helper = liveHelper();
  try {
    await w.ready();
    // a chip run of the new templates started 6 s before the wave and still runs: the start answers "already live"
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    const h = w.hash();
    w.setRun('api', { state: 'running', templatesHash: h, hash: w.repos.api.bh, runId: 'chip-early', startedAt: new Date().toISOString(),
      pid: helper.pid, branch: w.branch('api'), pr: null });
    await sleep(6000);
    w.commitPush();
    await w.settle(() => w.wave()?.hash === h && w.member('api')?.state === 'running', 'the early chip run counts for the canary', 20000);
    assert.deepEqual(w.lines(), [], 'no second run');
    assert.equal(w.member('api').launchedAt, w.run('api').startedAt);
    // before the followers start: web's answers break (status error), docs cannot start (its run folder is a file),
    // and gone leaves the registry
    writeFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), 'not json');
    await w.settle(async () => (await (await fetch(`http://127.0.0.1:${w.port}/api/state`)).json()).find((p) => p.name === w.repos.web.name)?.bootstrap === 'error', 'the status error of web');
    rmSync(path.join(w.repos.docs.root, '.plans', 'auto-runs'), { recursive: true, force: true });
    writeFileSync(path.join(w.repos.docs.root, '.plans', 'auto-runs'), 'a file, not a folder');
    unregister([w.repos.gone.name], w.h);
    await until(async () => !(await (await fetch(`http://127.0.0.1:${w.port}/api/state`)).json()).some((p) => p.name === w.repos.gone.name),
      'the server reads the registry without gone');
    w.setRun('api', { ...w.run('api'), state: 'pr', pr: { number: 12, url: 'https://github.com/example/fi-api/pull/12' } });
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    const m = w.wave().members;
    assert.equal(m[w.repos.docs.name].state, 'failed');
    assert.match(m[w.repos.docs.name].error, /could not start/);
    assert.deepEqual([m[w.repos.gone.name].state, m[w.repos.gone.name].error], ['skipped', 'not registered any more']);
    assert.equal(m[w.repos.web.name].state, 'failed');
    assert.match(m[w.repos.web.name].error, /^bootstrap status: /);
    for (const s of ['docs', 'web']) {
      const ev = ofType(await events(w.repos[s].name, w.port), 'wave-launch-failed');
      assert.equal(ev.length, 1, s);
      assert.equal(ev[0].hash, h);
    }
    assert.deepEqual(w.lines(), [], 'none of them started a run');
    assert.match((await w.settle(() => w.notes().find((l) => l.includes('Fleet · done')), 'the done notice')), /2 failed/);
  } finally { await stop(helper); await stop(w.server); }
});

test('fleet: a wave takes only a status checked after the new hash showed; the collector output is redacted', async () => {
  // the collector repo path runs through a file, so its start fails with a message that holds the path
  const blocker = path.join(tmp, 'fj-collect-file');
  writeFileSync(blocker, 'a file, not a folder');
  const w = await fleetWorld('fj', [['api', 0], ['web', 3]], { collect: path.join(blocker, 'token=abc') });
  try {
    await w.ready();
    assert.equal((await w.row('web')).state, 'not-in-wave', 'web is outdated before the push');
    // web's answers go back to the applied ones (up to date) at the moment of the push, with a wave list for the new hash
    const params = JSON.parse(readFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), 'utf8'));
    params.stack.commands.lint = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8')).stack.commands.lint;
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    const h = w.hash();
    const waves = path.join(w.h, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
    mkdirSync(waves, { recursive: true });
    const base = { v: 1, run: 's1', runAt: '2026-11-27T10:00:00.000Z', at: '2026-11-27T10:00:00.000Z', templatesHash: h, repo: path.join(tmp, 'nimbus-shop'),
      project: 'nimbus-shop', renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
    writeFileSync(path.join(waves, h + '.jsonl'), [{ ...base, kind: 'run', id: 's1#0', of: 1 }, { ...base, kind: 'update', id: 's1#1',
      names: ['nimbus-shop', 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }]
      .map((l) => JSON.stringify(l) + '\n').join(''));
    writeFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
    w.commitPush();
    await w.settle(() => w.wave()?.hash === h, 'the wave');
    assert.deepEqual(Object.keys(w.wave().members), [w.repos.api.name], 'web is up to date now: not a member');
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    const out = w.wave().collect.output;
    assert.match(out, /could not start/);
    assert.ok(out.includes('token=[redacted]') && !out.includes('token=abc'), out);
  } finally { await stop(w.server); }
});

test('fleet: a dirty first tick is still a baseline; the same edit pushed starts nothing, a later change starts a wave', async () => {
  const w = await fleetWorld('fe', [['api', 0]], { dirty: true });
  try {
    await w.ready();
    assert.equal(w.file().baseline, w.hash(), 'the baseline is the hash of the dirty files');
    assert.equal((await w.fleet()).ready, false);
    w.commitPush();
    await ticks(4, w.port);
    await quiet();
    assert.deepEqual(w.file().waves, [], 'the hash did not change');
    assert.deepEqual(w.lines(), []);
    // the canary project is muted: its notices go through it and are not sent; the wave notices still are
    writeFileSync(regFile(w.h), JSON.stringify({ projects: registry(w.h).map((e) => (e.name === w.repos.api.name ? { ...e, mute: true } : e)) }));
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the wave of the later change');
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    await w.settle(() => w.notes().some((l) => l.includes('Fleet · done')), 'the done notification');
    assert.ok(w.wave().notified.includes('canary-pr:' + w.repos.api.name), 'the canary notice was due');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · canary-pr')).length, 0, 'a muted canary sends no canary notice');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · collect')).length, 1, 'the wave notices are never muted');
  } finally { await stop(w.server); }
});

// ---- dash push: the conductor commits validated plan files and pushes them to origin/<base> (conductor plan 3e, D4–D8) ----
const PUSH_IGNORE = '.plans/.validations/*-pre-round-*.md\n';
// a goRepo with a git identity (the server commits under the test HOME, which has none) and the snapshot ignore rule
const pushRepo = (name, group, plans) => {
  const r = goRepo(name, group, plans);
  git(r.root, 'config', 'user.name', 'Ana Example');
  git(r.root, 'config', 'user.email', 'ana@example.test');
  writeFileSync(path.join(r.root, '.gitignore'), PUSH_IGNORE);
  r.origin = path.join(tmp, name + '-origin.git');
  r.originHead = () => git(r.origin, 'rev-parse', 'main');
  r.head = () => git(r.root, 'rev-parse', 'HEAD');
  r.valid = (file, text = '# log\n') => {
    mkdirSync(path.join(r.root, '.plans', '.validations'), { recursive: true });
    writeFileSync(path.join(r.root, '.plans', '.validations', file), text);
  };
  // the files of the newest commit of origin/main, and its subject
  r.shown = () => git(r.origin, 'show', '--name-only', '--format=%s', 'main').split('\n').filter(Boolean);
  // a second clone that commits `file` on origin/main
  let n = 0;
  r.otherCommit = (file, text, branch = 'main') => {
    const c = path.join(tmp, name + '-clone-' + ++n);
    git(tmp, 'clone', '-q', r.origin, c);
    if (branch !== 'main') git(c, 'checkout', '-q', '-b', branch);
    mkdirSync(path.dirname(path.join(c, file)), { recursive: true });
    writeFileSync(path.join(c, file), text);
    git(c, 'add', '--', file); git(c, 'commit', '-qm', 'other ' + n); git(c, 'push', '-q', 'origin', branch);
    return git(c, 'rev-parse', 'HEAD');
  };
  r.hook = (hookName, body, dir = path.join(r.root, '.git', 'hooks')) => writeFileSync(path.join(dir, hookName), '#!/bin/sh\n' + body, { mode: 0o755 });
  r.unhook = (hookName, dir = path.join(r.root, '.git', 'hooks')) => rmSync(path.join(dir, hookName), { force: true });
  return r;
};
const pushGo = async (project, slugs, { p = port, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${p}/api/conductor/push`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ project, slugs }) });
  return { status: r.status, body: await r.json() };
};

test('dash push: one commit with the plan and its validation logs only; staged owner work stays; then dash launch; a second push is skipped', async () => {
  const r = pushRepo('gp1', 'gp1g', { alpha: goPlan(), 'alpha-beta': goPlan() });
  try {
    await seen('gp1');
    r.validate('alpha');
    r.valid('alpha-validation-claude-1.md');
    r.valid('alpha-pre-round-1.md', 'snapshot');
    r.valid('alpha-beta-validation-round-1.md');
    mkdirSync(path.join(r.root, 'src'), { recursive: true });
    writeFileSync(path.join(r.root, 'src', 'x.txt'), 'owner work');
    git(r.root, 'add', '--', 'src/x.txt');
    const before = r.originHead();
    const res = await pushGo('gp1', ['alpha']);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.deepEqual([res.body.pushed, res.body.skipped, res.body.files, res.body.base], [['alpha'], [], 3, 'main']);
    assert.equal(res.body.commit, r.originHead());
    assert.equal(git(r.origin, 'rev-parse', 'main^'), before, 'one commit on top of origin/main');
    assert.deepEqual(r.shown(), ['docs(plans): add alpha plan', '.plans/.validations/alpha-validation-claude-1.md',
      '.plans/.validations/alpha-validation-round-1.md', '.plans/alpha.md'], 'not the snapshot, not the file of alpha-beta');
    assert.equal(git(r.root, 'diff', '--cached', '--name-only'), 'src/x.txt', 'the owner work stays staged');
    assert.throws(() => git(r.origin, 'cat-file', '-e', 'main:src/x.txt'), 'the owner work is not on origin');
    assert.equal((await launchGo('gp1', 'alpha')).status, 200, 'dash launch takes the pushed plan');
    const again = await pushGo('gp1', ['alpha']);
    assert.deepEqual(again, { status: 200, body: { ok: true, commit: null, pushed: [], skipped: ['alpha'], files: 0, base: 'main' } });
    assert.equal(r.originHead(), res.body.commit, 'no new commit');
    const d = dashRun('push', 'gp1', 'alpha');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'nothing to push: all plans are on origin/main\n');
  } finally { unregister(['gp1']); }
});

test('dash push: two plans and a duplicate give one commit with each file once', async () => {
  const r = pushRepo('gp2', 'gp2g', { a: goPlan(), b: goPlan() });
  try {
    await seen('gp2');
    r.validate('a', 'b');
    const d = dashRun('push', 'gp2', 'a', 'b', 'a');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'pushed: ' + r.originHead().slice(0, 7) + ' to origin/main (2 plans, 4 files)\n');
    assert.deepEqual(r.shown(), ['docs(plans): add 2 plans', '.plans/.validations/a-validation-round-1.md',
      '.plans/.validations/b-validation-round-1.md', '.plans/a.md', '.plans/b.md']);
    assert.equal(git(r.origin, 'log', '-1', '--format=%b', 'main'), 'a\nb');
  } finally { unregister(['gp2']); }
});

test('dash push: a file staged by hand, a refused commit and a failed fetch make no commit', async () => {
  const r = pushRepo('gp3', 'gp3g', { c: goPlan() });
  try {
    await seen('gp3');
    r.validate('c');
    const vf = '.plans/.validations/c-validation-round-1.md';
    // the owner staged an older version of the validation log
    writeFileSync(path.join(r.root, vf), 'older\n');
    git(r.root, 'add', '--', vf);
    writeFileSync(path.join(r.root, vf), 'newer\n');
    const before = r.originHead(), head = r.head();
    assert.deepEqual(await pushGo('gp3', ['c']), { status: 409, body: { error: vf + ' is staged by hand: push the plans by hand' } });
    assert.equal(git(r.root, 'show', ':' + vf), 'older', 'the staged text stays');
    git(r.root, 'reset', '-q', '--', vf);
    // a commit-msg hook refuses the commit and prints a made-up secret
    r.hook('commit-msg', 'echo secret-0000 >&2\nexit 1\n');
    const refused = await pushGo('gp3', ['c']);
    assert.deepEqual(refused, { status: 200, body: { ok: false, output: 'not committed: a git hook or the index refused the commit. The dashboard log has the details.' } });
    assert.equal(git(r.root, 'diff', '--cached', '--name-only'), '', 'the index is back as it was');
    assert.ok(!server.out().includes('secret-0000'), 'the server log holds no hook output');
    assert.match(server.out(), /conductor push gp3: commit failed/);
    r.unhook('commit-msg');
    // the origin cannot be fetched
    git(r.root, 'remote', 'set-url', 'origin', path.join(tmp, 'gp3-missing.git'));
    assert.deepEqual(await pushGo('gp3', ['c']), { status: 409, body: { error: 'cannot fetch origin/main: push the plans by hand' } });
    git(r.root, 'remote', 'set-url', 'origin', r.origin);
    assert.equal(r.head(), head, 'no local commit');
    assert.equal(r.originHead(), before, 'origin unchanged');
  } finally { unregister(['gp3']); }
});

test('dash push: one push at a time per repo', async () => {
  const r = pushRepo('gp4', 'gp4g', { a: goPlan(), b: goPlan() });
  const marker = path.join(tmp, 'gp4-pre-push');
  try {
    await seen('gp4');
    r.validate('a', 'b');
    const before = r.originHead();
    r.hook('pre-push', 'touch "' + marker + '"\nsleep 2\n');
    const first = pushGo('gp4', ['a']);
    await until(() => existsSync(marker), 'the first push in its pre-push hook');
    assert.deepEqual(await pushGo('gp4', ['b']), { status: 200, body: { ok: false, output: 'a push of gp4 is running: try again' } });
    const one = await first;
    assert.equal(one.body.ok, true, JSON.stringify(one.body));
    assert.equal(git(r.origin, 'rev-parse', 'main^'), before, 'one commit on origin');
    assert.deepEqual(r.shown(), ['docs(plans): add a plan', '.plans/.validations/a-validation-round-1.md', '.plans/a.md']);
  } finally { r.unhook('pre-push'); unregister(['gp4']); }
});

test('dash push and the pull after a merge: a push skips the pull, and a pull refuses the push (D8)', async () => {
  const r = pushRepo('gp9', 'gp9g', { a: goPlan(), b: goPlan() });
  const held = path.join(tmp, 'gp9-held'), release = path.join(tmp, 'gp9-release');
  // a hook that waits for the release file: it holds its git step until the test lets it go
  const hold = 'touch "' + held + '"\nwhile [ ! -f "' + release + '" ]; do sleep 0.1; done\nrm -f "' + held + '"\n';
  try {
    await seen('gp9');
    r.validate('a', 'b');
    // a push holds the root: the pull after a merge makes no git call
    r.hook('pre-push', hold);
    const first = pushGo('gp9', ['a']);
    await until(() => existsSync(held), 'the push in its pre-push hook');
    setPrs('gp9', [prRow(901, 'MERGED')], 'updated.json');
    const ev1 = await settle(async () => ofType(await events('gp9'), 'pr-merged').find((e) => e.number === 901), 'the first merge');
    assert.match(ev1.pull, /^Not pulled: a plan push runs in .*gp9\. Pull by hand\.$/);
    writeFileSync(release, '');
    assert.equal((await first).body.ok, true);
    r.unhook('pre-push');
    rmSync(release, { force: true });
    // a pull holds the root: a push answers "try again" and changes nothing
    r.otherCommit('docs/other.md', 'other\n');
    r.hook('post-merge', hold);
    setPrs('gp9', [prRow(901, 'MERGED'), prRow(902, 'MERGED')], 'updated.json');
    // the tick's pull holds in the hook: the test acts during the tick, then lets it go
    const t = tick();
    await until(() => existsSync(held), 'the pull in its post-merge hook');
    const before = r.originHead();
    assert.deepEqual(await pushGo('gp9', ['b']), { status: 200, body: { ok: false, output: 'a pull runs in gp9: try again' } });
    assert.equal(r.originHead(), before, 'no push during the pull');
    writeFileSync(release, '');
    await t;
    const ev2 = await settle(async () => ofType(await events('gp9'), 'pr-merged').find((e) => e.number === 902), 'the second merge');
    assert.match(ev2.pull, /^Pulled main in /);
    assert.equal((await pushGo('gp9', ['b'])).body.ok, true, 'the push runs after the pull');
  } finally { writeFileSync(release, ''); r.unhook('pre-push'); r.unhook('post-merge'); unregister(['gp9']); }
});

test('dash push: the fast-forward comes first, the plan guards read the files after it, and another upstream is never used', async () => {
  const r = pushRepo('gp5', 'gp5g', { q: goPlan(), w: goPlan(), m: goPlan() });
  try {
    await seen('gp5');
    r.validate('q', 'w', 'm');
    r.push('q');
    // (1) origin gets owner questions in plan q from another clone; local q is validated and unchanged
    r.otherCommit('.plans/q.md', goPlan(['D1 one'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'));
    const after = r.originHead();
    assert.deepEqual(await pushGo('gp5', ['q']), { status: 409, body: { error: 'the plan has questions for the owner: q' } });
    assert.equal(r.head(), after, 'local main moved to origin/main, with no commit of its own');
    // (2) behind again: the push moves local main first, then pushes on top
    const other = r.otherCommit('notes.txt', 'from the other clone');
    const res = await pushGo('gp5', ['w']);
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.equal(git(r.origin, 'rev-parse', 'main^'), other, 'both commits are on origin');
    // (3) local main tracks another remote branch: the push still moves it to origin/main by name
    const onOther = r.otherCommit('other.txt', 'other branch', 'other');
    git(r.root, 'fetch', '-q', 'origin');
    git(r.root, 'branch', '-q', '-u', 'origin/other');
    const mainNew = r.otherCommit('main2.txt', 'main again');
    const res2 = await pushGo('gp5', ['m']);
    assert.equal(res2.body.ok, true, JSON.stringify(res2.body));
    git(r.root, 'merge-base', '--is-ancestor', mainNew, 'HEAD');
    assert.throws(() => git(r.root, 'merge-base', '--is-ancestor', onOther, 'HEAD'), 'the commit of origin/other is not in local main');
  } finally { unregister(['gp5']); }
});

test('dash ledger: projects[] carries the bootstrap state, and a broken bootstrap.json prints the upgrade line "error (by hand)"', async () => {
  const r = pushRepo('gp11', 'gp11g', {});
  const ok = pushRepo('gp11b', 'gp11g', {});
  try {
    await seen('gp11');
    writeFileSync(path.join(r.root, '.claude', 'bootstrap.json'), 'not json');
    const p = await until(async () => { const x = (await getLedger('gp11g')).body.projects.find((y) => y.name === 'gp11'); return x && x.bootstrap === 'error' && x; }, 'the error state');
    assert.equal(p.upgradeRun, null);
    const other = (await getLedger('gp11g')).body.projects.find((y) => y.name === 'gp11b');
    assert.deepEqual([other.bootstrap, other.upgradeRun], ['missing', null], 'a project never set up');
    const d = dashRun('ledger', 'gp11g');
    assert.equal(d.code, 0, d.stderr);
    assert.ok(d.stdout.includes('\nupgrade gp11: error (by hand)\n'), d.stdout);
    assert.ok(!d.stdout.includes('upgrade gp11b'), 'missing prints no line');
  } finally { unregister(['gp11', 'gp11b']); }
});

test('dash push: a plan with Waits for lines is pushed, never launched', async () => {
  const r = pushRepo('gp6', 'gp6g', { waits: planText(['gp6 PR #1 merged']) });
  try {
    await seen('gp6');
    r.validate('waits');
    const d = dashRun('push', 'gp6', 'waits');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 2 files\)\n$/);
    assert.deepEqual(await launchGo('gp6', 'waits'), { status: 409, body: { error: 'the plan waits for its Waits for lines: the watcher starts it when they are met' } });
  } finally { unregister(['gp6']); }
});

test('dash push: the refusals change nothing on origin', async () => {
  const r = pushRepo('gp7', 'gp7g', { ok: goPlan(), asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan() });
  const gen = makeRepo('gp7gen', { plans: { a: goPlan() }, pipeline: false });
  const solo = makeRepo('gp7solo', { plans: { a: goPlan() } });
  register([{ name: 'gp7gen', root: gen, group: 'gp7g' }, { name: 'gp7solo', root: solo }]);
  try {
    await seen('gp7');
    r.validate('ok', 'asks');
    const before = r.originHead();
    const want = [
      ['nobody', ['ok'], 400, 'bad project'],
      ['gp7solo', ['a'], 400, 'bad project'],
      ['gp7gen', ['a'], 400, 'not a pipeline project'],
      ['gp7', [], 400, 'bad slugs'],
      ['gp7', Array.from({ length: 11 }, (_, i) => 'p' + i), 400, 'bad slugs'],
      ['gp7', ['../x'], 400, 'bad slugs'],
      ['gp7', ['..'], 400, 'bad slugs'],
      ['gp7', 'ok', 400, 'bad slugs'],
      ['gp7', ['nope'], 404, 'plan not found: nope'],
      ['gp7', ['ok', 'asks'], 409, 'the plan has questions for the owner: asks'],
      ['gp7', ['novalid'], 409, 'validate the plan first: novalid'],
    ];
    for (const [project, slugs, status, error] of want)
      assert.deepEqual(await pushGo(project, slugs), { status, body: { error } }, project + ' ' + JSON.stringify(slugs));
    // the checkout on another branch
    git(r.root, 'checkout', '-q', '-b', 'feature');
    assert.deepEqual(await pushGo('gp7', ['ok']), { status: 409, body: { error: r.root + ' is on feature, not main: push the plans by hand' } });
    git(r.root, 'checkout', '-q', 'main');
    // local main one commit ahead of origin
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    assert.deepEqual(await pushGo('gp7', ['ok']), { status: 409, body: { error: 'local main differs from origin/main: push the plans by hand' } });
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    assert.equal(r.originHead(), before, 'origin unchanged');
    // a cross-site request, and a second dashboard on the same HOME
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/conductor/push`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ project: 'gp7', slugs: ['ok'] }) })).status, 403);
    const p2 = await freePort(), q2 = await freePort();
    const second = await startServer(envFor(home, p2, q2));
    extraServers.push(second);
    try {
      assert.deepEqual(await pushGo('gp7', ['ok'], { p: p2 }), { status: 200, body: { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' } });
    } finally { await stop(second); }
    assert.equal(r.originHead(), before, 'origin unchanged');
    const d = dashRun('push', 'gp7', 'novalid');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 validate the plan first: novalid/);
  } finally { unregister(['gp7', 'gp7gen', 'gp7solo']); }
});

test('dash push: a parent plan needs no validation log; dash launch refuses it', async () => {
  const PARENT = '# Plan: Big — parent plan\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n\n- One: not written yet\n';
  const r = pushRepo('gp12', 'gp12g', { kid: goPlan(), 'big-parent': PARENT,
    body: goPlan(['D1 one'], '## Notes\n\n> **Master plan.** quoted\n\n'),
    asks: PARENT + '\n## Questions for the owner\n\n- Q1 drop the table?\n' });
  const REFUSED = { status: 409, body: { error: 'a parent plan is never launched: launch its child plans' } };
  try {
    await seen('gp12');
    r.validate('kid');
    // (a) a parent plan with no validation log goes with a validated child in one commit
    const res = await pushGo('gp12', ['kid', 'big-parent']);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.deepEqual(res.body.pushed, ['kid', 'big-parent']);
    assert.deepEqual(r.shown(), ['docs(plans): add 2 plans', '.plans/.validations/kid-validation-round-1.md', '.plans/big-parent.md', '.plans/kid.md']);
    // (b) dash launch refuses a parent plan, with and without a validation log, and writes no go record
    assert.deepEqual(await launchGo('gp12', 'big-parent'), REFUSED);
    assert.ok(!existsSync(path.join(goDir('gp12'), 'big-parent.json')), 'no go record');
    // (c) a lead edits the parent plan: it is pushed alone as a new commit, still with no validation log
    writeFileSync(path.join(r.root, '.plans', 'big-parent.md'), PARENT + '- Two: not written yet\n');
    const edit = await pushGo('gp12', ['big-parent']);
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.deepEqual(edit.body.pushed, ['big-parent'], JSON.stringify(edit.body));
    // the plan is on origin already, so the commit says update, not add
    assert.deepEqual(r.shown(), ['docs(plans): update big-parent plan', '.plans/big-parent.md']);
    assert.equal(git(r.origin, 'rev-parse', 'main:.plans/big-parent.md'), git(r.root, 'hash-object', '--', '.plans/big-parent.md'));
    // (c1) a new parent plan and an edit of a pushed one in one push: add and update
    writeFileSync(path.join(r.root, '.plans', 'next-parent.md'), PARENT);
    writeFileSync(path.join(r.root, '.plans', 'big-parent.md'), PARENT + '- Two: not written yet\n- Three: not written yet\n');
    const mixed = await pushGo('gp12', ['next-parent', 'big-parent']);
    assert.deepEqual(mixed.body.pushed, ['next-parent', 'big-parent'], JSON.stringify(mixed.body));
    assert.deepEqual(r.shown(), ['docs(plans): add and update 2 plans', '.plans/big-parent.md', '.plans/next-parent.md']);
    assert.equal(git(r.origin, 'log', '-1', '--format=%b', 'main'), 'next-parent\nbig-parent', 'one line per slug');
    // (c2) a go record of the parent plan from before #75, unchanged since: the go list says why it never starts
    mkdirSync(goDir('gp12'), { recursive: true });
    writeFileSync(path.join(goDir('gp12'), 'big-parent.json'), JSON.stringify({ at: new Date().toISOString(),
      blob: git(r.root, 'hash-object', '--', '.plans/big-parent.md'), decisions: [] }));
    assert.deepEqual((await goList('gp12g')).map((g) => [g.slug, g.held]), [['big-parent', 'a parent plan: launch its child plans']]);
    // the watcher holds that go record too: the plan never starts
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the go record of a parent plan starts nothing (#75)');
    unlinkSync(path.join(goDir('gp12'), 'big-parent.json'));
    // (b2) a validation log does not make a parent plan launchable
    r.validate('big-parent');
    assert.deepEqual(await launchGo('gp12', 'big-parent'), REFUSED, 'a log changes nothing');
    assert.ok(!existsSync(path.join(goDir('gp12'), 'big-parent.json')), 'no go record');
    // (d) a marker below the first ## heading does not make a parent plan
    assert.deepEqual(await pushGo('gp12', ['body']), { status: 409, body: { error: 'validate the plan first: body' } });
    // (e) the questions guard still refuses a parent plan
    assert.deepEqual(await pushGo('gp12', ['asks']), { status: 409, body: { error: 'the plan has questions for the owner: asks' } });
    // the parent check of dash launch comes before its questions guard: always the one parent message
    assert.deepEqual(await launchGo('gp12', 'asks'), REFUSED, 'a parent plan with questions');
    // (f) the dash CLI prints the refusal
    const d = dashRun('launch', 'gp12', 'big-parent');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 a parent plan is never launched/);
  } finally { unregister(['gp12']); }
});

test('dash push: a refused push keeps the local commit and gives no hook output; a file changed by a hook is not pushed', async () => {
  const r = pushRepo('gp8', 'gp8g', { a: goPlan(), b: goPlan(), c: goPlan(), d: goPlan() });
  try {
    await seen('gp8');
    r.validate('a', 'b', 'c', 'd');
    const before = r.originHead();
    // the origin refuses, and its hook prints a made-up token
    r.hook('pre-receive', 'echo token=sk-test-0000 >&2\nexit 1\n', path.join(r.origin, 'hooks'));
    const res = await pushGo('gp8', ['a']);
    const sha = r.head();
    assert.deepEqual(res, { status: 200, body: { ok: false, output: 'not pushed: the remote refused it. The commit ' + sha + ' stays on local main. The dashboard log has the details.' } });
    assert.equal(git(r.root, 'rev-parse', 'HEAD^'), before, 'local main is one commit ahead');
    assert.equal(r.originHead(), before);
    assert.match(server.out(), /conductor push gp8: push failed \(the remote refused it\)/);
    assert.ok(!server.out().includes('sk-test-0000'), 'the server log holds no hook output');
    assert.deepEqual(await pushGo('gp8', ['b']), { status: 409, body: { error: 'local main differs from origin/main: push the plans by hand' } });
    r.unhook('pre-receive', path.join(r.origin, 'hooks'));
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // a pre-commit hook adds a line to the plan after its guard: the commit is not pushed
    r.hook('pre-commit', 'echo "added by a hook" >> .plans/b.md\ngit add .plans/b.md\n');
    const changed = await pushGo('gp8', ['b']);
    assert.deepEqual(changed, { status: 200, body: { ok: false, output: 'a file changed during the push: not pushed. The commit ' + r.head() + ' stays on local main.' } });
    assert.equal(r.originHead(), before, 'origin unchanged');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // a pre-commit hook adds a file outside the selected list (also one below .plans/): the commit is not pushed
    r.hook('pre-commit', 'echo extra > .plans/extra.txt\ngit add .plans/extra.txt\n');
    const other = await pushGo('gp8', ['c']);
    assert.deepEqual(other, { status: 200, body: { ok: false, output: 'the commit ' + r.head() + ' holds other files: not pushed' } });
    assert.equal(r.originHead(), before, 'origin unchanged');
    r.unhook('pre-commit');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // origin/main moves after the fetch and before the push (another clone pushes from the pre-commit hook): "origin/main moved"
    const clone = path.join(tmp, 'gp8-mover');
    git(tmp, 'clone', '-q', r.origin, clone);
    writeFileSync(path.join(clone, 'moved.txt'), 'moved');
    git(clone, 'add', '--', 'moved.txt'); git(clone, 'commit', '-qm', 'moved');
    r.hook('pre-commit', 'env -u GIT_DIR -u GIT_INDEX_FILE -u GIT_WORK_TREE git -C "' + clone + '" push -q origin main\n');
    const moved = await pushGo('gp8', ['d']);
    assert.deepEqual(moved, { status: 200, body: { ok: false, output: 'not pushed: origin/main moved. The commit ' + r.head() + ' stays on local main. The dashboard log has the details.' } });
    assert.equal(r.originHead(), git(clone, 'rev-parse', 'HEAD'), 'origin has only the other commit');
    r.unhook('pre-commit');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // the push fails, but origin has the commit (the pre-push hook pushes it, then exits 1): the fetch after it says success
    writeFileSync(path.join(r.root, '.plans', 'e.md'), goPlan());
    r.validate('e');
    r.hook('pre-push', 'read lr ls rr rs\nenv -u GIT_DIR -u GIT_INDEX_FILE -u GIT_WORK_TREE git push --no-verify -q origin "$ls:refs/heads/main"\nexit 1\n');
    const landed = await pushGo('gp8', ['e']);
    assert.equal(landed.body.ok, true, JSON.stringify(landed.body));
    assert.equal(landed.body.commit, r.originHead(), 'origin has the commit of the answer');
  } finally { r.unhook('pre-commit'); r.unhook('pre-push'); unregister(['gp8']); }
});

// ---------- sprints: the run slots and the dash launch refusals (conductor plan 3c) ----------

const two2 = (n) => String(n).padStart(2, '0');
const sprintTime = (d) => d.getFullYear() + '-' + two2(d.getMonth() + 1) + '-' + two2(d.getDate()) + ' ' + two2(d.getHours()) + ':' + two2(d.getMinutes());
const tomorrow18 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return sprintTime(d); };
// a sprint file of group `group`, written by hand (as the owner does with ✎ Edit)
const writeSprint = (group, name, { status = 'active', deadline = tomorrow18(), ee = 'waits', tickets = ['#41 Language'], checkpoints = [] } = {}) => {
  const d = path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'sprints');
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, name + '.md'), ['# Sprint', '', '- **Status**: ' + status, '- **Priority**: 1', '- **Deadline**: ' + deadline,
    '- **Everything else**: ' + ee, '', '## Goal', '', 'Demo', '', '## Tickets', '', ...tickets.map((t, i) => (i + 1) + '. ' + t), '',
    '## Checkpoints', '', ...checkpoints.map((c) => '- ' + c), '', '## Holds', '', '## Cut rule', ''].join('\n'));
};
const sprintPlanText = (waits, lines) =>
  '# Plan: test\n\n- **Base**: main\n' + lines.map((l) => l + '\n').join('') + waits.map((w) => '- **Waits for**: ' + w + '\n').join('') + '\n## Goal\n\nDo it.\n';

for (const [status, first] of [['active', 'zzz'], ['proposed', 'aaa']]) {
  test('sprints: with sprint s1 ' + status + ', the first free slot goes to ' + first, async () => {
    const tag = status === 'active' ? 'a' : 'p';
    const api = makeRepo('api41' + tag, { pipeline: false });
    setPrs('api41' + tag, [prRow(1, 'MERGED')]);
    const wait = ['api41' + tag + ' PR #1 merged'];
    const web = makeRepo('web41' + tag, { plans: {
      aaa: sprintPlanText(wait, []),
      zzz: sprintPlanText(wait, ['- **Sprint**: s1', '- **Tickets**: #41']),
    } });
    writeSprint('sp41' + tag, 's1', { status });
    try {
      register([{ name: 'api41' + tag, root: api }, { name: 'web41' + tag, root: web, group: 'sp41' + tag }]);
      await settle(async () => ofType(await events('web41' + tag), 'wait-met').length === 2, 'two wait-met');
      const args = await settle(() => argsOf(web).length && argsOf(web), 'the first start');
      assert.equal(args[0], '--to-pr ' + first + '.md');
      await settle(() => argsOf(web).length === 2, 'the second start, at a later tick');
    } finally { unregister(['api41' + tag, 'web41' + tag]); }
  });
}

test('sprints: a Waits for plan of a paused sprint does not start; after Resume it starts', async () => {
  const api = makeRepo('api41z', { pipeline: false });
  setPrs('api41z', [prRow(1, 'MERGED')]);
  const web = makeRepo('web41z', { plans: { zzz: sprintPlanText(['api41z PR #1 merged'], ['- **Sprint**: s1', '- **Tickets**: #41']) } });
  writeSprint('sp41z', 's1', { status: 'paused' });
  try {
    register([{ name: 'api41z', root: api }, { name: 'web41z', root: web, group: 'sp41z' }]);
    await settle(async () => ofType(await events('web41z'), 'wait-met').length === 1, 'the wait is met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the plan of the paused sprint did not start');
    // the row tells the page why it waits (slot-wait.js: "sprint s1 is paused")
    const row = await plan('web41z', 'zzz');
    assert.equal(row.sprintPaused, true);
    assert.equal(row.sprint, 's1');
    writeSprint('sp41z', 's1');
    assert.equal((await plan('web41z', 'zzz')).sprintPaused, false, 'Resume clears the flag');
    const args = await settle(() => argsOf(web).length && argsOf(web), 'the start after Resume');
    assert.equal(args[0], '--to-pr zzz.md');
  } finally { unregister(['api41z', 'web41z']); }
});

test('sprints: dash launch refuses a plan whose sprint is not active, and a plan with no sprint while everything else waits', async () => {
  const sp = (name) => sprintPlanText([], ['- **Sprint**: ' + name, '- **Tickets**: #41']);
  const r = goRepo('gos', 'gosg', { s9plan: sp('s9'), nosprint: goPlan(), runs: goPlan(), late: goPlan(), errplan: sp('s2'),
    ticketplan: sprintPlanText([], ['- **Tickets**: #41']) });
  try {
    await seen('gos');
    r.push('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan'); r.validate('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan');
    writeSprint('gosg', 's9', { status: 'proposed' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is proposed" } });
    writeSprint('gosg', 's9', { status: 'paused' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is paused" } });
    rmSync(path.join(home, '.claude', 'pipeline-dashboard', 'groups', 'gosg', 'sprints', 's9.md'));
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is missing" } });
    writeSprint('gosg', 's2', { checkpoints: ['#99'] });
    assert.deepEqual(await launchGo('gos', 'errplan'), { status: 409, body: { error: "the plan's sprint s2 is active with errors" } });
    writeSprint('gosg', 's1');
    assert.deepEqual(await launchGo('gos', 'nosprint'), { status: 409, body: { error: 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand' } });
    for (const s of ['s9plan', 'errplan', 'nosprint']) assert.equal(existsSync(path.join(goDir('gos'), s + '.json')), false, s);
    // a plan with no Sprint line for a ticket of the active sprint is sprint work: not held
    setLoad(HIGH);
    assert.equal((await launchGo('gos', 'ticketplan')).body.queued, true);
    assert.equal((await goList('gosg')).find((g) => g.slug === 'ticketplan').held, null);
    rmSync(path.join(goDir('gos'), 'ticketplan.json'));
    setLoad(CALM);
    const d = dashRun('launch', 'gos', 'nosprint');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 sprint s1 is active and everything else waits/);
    setLoad(HIGH);   // the queued plans stay in the go list while the tests read it
    writeSprint('gosg', 's1', { ee: 'runs' });
    assert.deepEqual((await launchGo('gos', 'runs')).body.queued, true);
    // the owner sets the sprint to "everything else waits" after the launch: the go plan is held, and does not start
    writeSprint('gosg', 's1');
    const waitsWhy = 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand';
    assert.equal((await goList('gosg')).find((g) => g.slug === 'runs').held, waitsWhy);
    setLoad(CALM);
    await ticks(4);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the held go plan did not start');
    setLoad(HIGH);
    writeSprint('gosg', 's1', { deadline: sprintTime(new Date(Date.now() - 5 * 60000)) });
    assert.deepEqual((await launchGo('gos', 'late')).body.queued, true, 'after the deadline the sprint no longer blocks');
  } finally { setLoad(CALM); unregister(['gos']); }
});

// ---- tick on demand (DASH_TEST_TICK) ----
// a server with its own HOME and port (the hook on unless `extra` says otherwise) and the projects `entries` registered there
const tickServer = async (prefix, entries = [], extra = {}) => {
  const h = path.join(tmp, prefix + '-home');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  register(entries, h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, extra));
  extraServers.push(s);
  return { h, p, s };
};
const tickRaw = (p, headers = {}) => fetch(`http://127.0.0.1:${p}/api/test/tick`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' });
// a plan of project `web` that waits for PR #1 of `api`, which is merged: the next watcher tick starts it
const metWorld = (prefix) => {
  const api = makeRepo(prefix + '-api', { pipeline: false });
  setPrs(prefix + '-api', [prRow(1, 'MERGED')]);
  const web = makeRepo(prefix + '-web', { plans: { met: planText([prefix + '-api PR #1 merged']) } });
  return { api, web, entries: [{ name: prefix + '-api', root: api }, { name: prefix + '-web', root: web }] };
};

test('tick on demand: without the hook, or with the watcher off, POST /api/test/tick is not found', async () => {
  for (const [prefix, extra] of [['tk-off', { DASH_TEST_TICK: '' }], ['tk-nowatch', { DASH_WATCH_MS: '0' }]]) {
    const { s, p } = await tickServer(prefix, [], extra);
    try {
      const r = await tickRaw(p);
      assert.equal(r.status, 404, prefix);
      assert.deepEqual(await r.json(), { error: 'not found' });
    } finally { await stop(s); }
  }
});

test('tick on demand: no tick runs by itself; one request runs one tick that starts a met plan, and the counter counts', async () => {
  const w = metWorld('tk-one');
  const { s, p, h } = await tickServer('tk-one', w.entries);
  try {
    // real time: longer than the first tick of a timer (2 s)
    await sleep(3000);
    assert.equal(watchJson('tk-one-web', h), null, 'no tick ran: no state');
    assert.deepEqual(argsOf(w.web), []);
    assert.deepEqual(await tick(p), { tick: 1, ran: true });
    // the state is written before the answer; the launcher (a child process) logs its line after it
    assert.ok(watchJson('tk-one-web', h).launched.met, 'the plan started in that tick');
    await until(() => argsOf(w.web).length === 1, 'the launch');
    assert.deepEqual(await tick(p), { tick: 2, ran: true });
    await quiet();
    assert.deepEqual(argsOf(w.web), ['--to-pr met.md'], 'started once');
  } finally { await stop(s); }
});

test('tick on demand: two requests at once are answered one after another', async () => {
  const api = makeRepo('tk-line-api', { pipeline: false });
  setPrs('tk-line-api', [prRow(5, 'OPEN')]);
  writeFileSync(path.join(ghData('tk-line-api'), 'delay-pr-5'), '1500');
  const web = makeRepo('tk-line-web', { plans: { slow: planText(['tk-line-api PR #5 merged']) } });
  const { s, p } = await tickServer('tk-line', [{ name: 'tk-line-api', root: api }, { name: 'tk-line-web', root: web }]);
  try {
    const done = [];
    const a = tick(p).then((x) => { done.push('a'); return x; });
    const b = tick(p).then((x) => { done.push('b'); return x; });
    const [ra, rb] = await Promise.all([a, b]);
    assert.deepEqual(done, ['a', 'b'], 'b answers after a');
    assert.ok(rb.tick > ra.tick, JSON.stringify([ra, rb]));
    assert.match(ghCalls('tk-line-api'), /pulls\/5/, 'the slow PR read ran');
  } finally { await stop(s); }
});

test('tick on demand: a tick waits for the follow-up check of a ▶ Launch during its queue check', async () => {
  const root = makeRepo('tk-q', { plans: queuePlans('one', 'two') });
  const { s, p, h } = await tickServer('tk-q', [{ name: 'tk-q', root }], { DASH_TEST_QUEUE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch queue: test delay').length - 1;
  try {
    assert.deepEqual(await launchIn('tk-q', ['one'], 'pr', p), { ok: true });
    await until(() => !existsSync(itemPath('tk-q', 'one', h)) && delays() === 1, 'the check of ▶ Launch');
    const t = tick(p);
    await until(() => delays() === 2, 'the queue check of the tick');
    const t2 = Date.now();
    assert.deepEqual(await launchIn('tk-q', ['two'], 'pr', p), { ok: true });
    await t;
    // each check waits 3000 ms. With the wait for the follow-up, the answer comes about 6000 ms after the second log line
    // (the rest of the tick's own check, then the whole follow-up); without it, before 3000 ms. t2 is taken up to one poll
    // after the log line (150 ms, or more on a busy machine), so 4500 leaves 1500 ms on each side
    assert.ok(Date.now() - t2 >= 4500, 'the tick waited for its own check and the follow-up: ' + (Date.now() - t2) + ' ms');
    assert.equal(existsSync(itemPath('tk-q', 'two', h)), false, 'the follow-up check started two');
    assert.equal(delays(), 3);
  } finally { await stop(s); }
});

test('tick on demand: DASH_TEST_QUEUE_DELAY_MS does nothing without DASH_TEST_TICK', async () => {
  const root = makeRepo('tk-qoff', { plans: queuePlans('one') });
  const { s, p } = await tickServer('tk-qoff', [{ name: 'tk-qoff', root }], { DASH_TEST_TICK: '', DASH_TEST_QUEUE_DELAY_MS: '1000' });
  try {
    assert.deepEqual(await launchIn('tk-qoff', ['one'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.equal(s.out().includes('launch queue: test delay'), false, 'no test delay without the hook');
  } finally { await stop(s); }
});

test('hold: a Hold between the gate check and the start of the watcher holds the plan (notNow)', async () => {
  const w = metWorld('hd-w');
  const { s, p } = await tickServer('hd-w', w.entries, { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  try {
    // the ticks run until the watcher's auto-start waits in the delay after an open gate check
    const t = (async () => { for (let i = 0; i < 50 && !delays(); i++) await tick(p); })();
    await until(() => delays() === 1, 'the gate delay of the auto-start');
    assert.equal((await holdAt(p, 'hd-w-web', 'met', true)).status, 200);
    await t;
    await ticks(2, p);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'the hold made during the awaits holds the plan');
  } finally { await stop(s); }
});

test('hold: a Hold between the gate check and the start of the launch line holds the item; it keeps its place', async () => {
  const root = makeRepo('hd-q', { plans: queuePlans('one') });
  const { s, p, h } = await tickServer('hd-q', [{ name: 'hd-q', root }], { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  try {
    // ▶ Launch checks the line at once: its check waits in the delay after an open gate check
    assert.deepEqual(await launchIn('hd-q', ['one'], 'pr', p), { ok: true });
    await until(() => delays() === 1, 'the gate delay of the line check');
    assert.equal((await holdAt(p, 'hd-q', 'one', true)).status, 200);
    // a tick waits for the check that runs
    await tick(p);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'the hold made during the awaits holds the item');
    assert.equal(existsSync(itemPath('hd-q', 'one', h)), true, 'the held item keeps its place');
  } finally { await stop(s); }
});

test('tick on demand: a "did not start" check on the server state fails when the plan started', async () => {
  const w = metWorld('tk-neg');
  const { s, p, h } = await tickServer('tk-neg', w.entries);
  try {
    await ticks(1, p);
    assert.ok(watchJson('tk-neg-web', h).launched.met, 'the state says started at once, with no wait for the launcher');
  } finally { await stop(s); }
});

test('tick on demand: ▶ Launch with the hook and the queue on starts the plan with no tick request', async () => {
  const root = makeRepo('tk-launch', { plans: queuePlans('now') });
  const { s, p } = await tickServer('tk-launch', [{ name: 'tk-launch', root }]);
  try {
    assert.equal((await gateInfo(p)).on, true, 'the queue is on');
    assert.deepEqual(await launchIn('tk-launch', ['now'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr now.md']);
  } finally { await stop(s); }
});

test('tick on demand: a cross-site request is refused and runs no tick', async () => {
  const { s, p } = await tickServer('tk-cross');
  try {
    assert.equal((await tick(p)).tick, 1);
    const r = await tickRaw(p, { Origin: 'http://evil.example.test' });
    assert.equal(r.status, 403);
    assert.equal(await r.text(), 'refused: cross-site request');
    assert.equal((await tick(p)).tick, 2, 'the refused request ran no tick');
  } finally { await stop(s); }
});

test('tick on demand: a second server in the HOME of the main server answers ran false', async () => {
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await startServer(envFor(home, p2, q2));
  extraServers.push(second);
  try {
    assert.equal((await tick()).ran, true, 'the main server holds the lock');
    assert.equal((await tick(p2)).ran, false);
  } finally { await stop(second); }
});

test('tick on demand: settle() asks one tick per check, takes a thrown error as not yet, and times out', async () => {
  const { s, p } = await tickServer('tk-settle');
  try {
    const c0 = (await tick(p)).tick;
    let n = 0;
    assert.equal(await settle(() => ++n === 3 && 'yes', 'the third check', WAIT_MS, p), 'yes');
    assert.equal((await tick(p)).tick - c0 - 1, 3, 'three ticks for three checks');
    let m = 0;
    assert.equal(await settle(async () => { if (++m === 1) throw new Error('not yet'); return true; }, 'the second try', WAIT_MS, p), true);
    await assert.rejects(settle(() => false, 'never', 1000, p), /timed out waiting for never \(ticks asked: \d+\)/);
  } finally { await stop(s); }
});

test('tick on demand: the file asks for ticks and has no timer sleeps left', () => {
  const text = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  assert.ok(!text.includes('sleep(' + 'n * TICK'), 'the old ticks() sleep is gone');
  assert.ok(!text.includes('sleep(' + 'TICK'), 'no sleep of a few ticks');
  const env = text.slice(text.indexOf('const envFor = '), text.indexOf('const startServer = '));
  assert.match(env, /DASH_TEST_TICK: '1'/, 'envFor() sets the hook');
});

// node:test runs the top-level tests of a file in file order, so this test runs last.
// It reads the file with no fallback: registry() gives [] for a missing or broken file.
test('the main HOME holds no project at the end: each test removes the projects it registers', () => {
  const projects = JSON.parse(readFileSync(regFile(), 'utf8')).projects;
  assert.ok(Array.isArray(projects), 'the registry has a projects list');
  assert.deepEqual(projects.map((e) => e.name), [], 'a test left these projects in the main HOME');
});
