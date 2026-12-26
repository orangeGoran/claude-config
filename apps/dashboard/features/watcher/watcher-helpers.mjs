// End-to-end tests of the dashboard's event watcher (apps/dashboard/server.mjs, "event watcher").
// Every server runs with a throwaway HOME, throwaway repos, a fake gh, a fake claude and a fake
// notifier, so GitHub, the real registry and real notifications are never touched.
//
//   node --test apps/dashboard/features/watcher/watcher-*.test.mjs
import { before, after } from 'node:test';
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
import { jumpSlug, planStamp } from '../contracts-jump/contracts-jump.mjs';
import { templatesHash } from '../../../../skills/bootstrap-project/scripts/render.mjs';
import { stopServer, endRelays, chatSocks, RM_RETRY } from '../../test/teardown.mjs';
import { FAKE_GH } from './fake-gh.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server.mjs');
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
  ...process.env, HOME: h, DASH_CLAUDE_DIR: '', DASH_PORT: String(p), QA_REPORTS_PORT: String(q), QA_HOME: '',
  CLAUDE_TMP: path.join(tmp, 'claude-tmp'), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', SCOUT_NO_NOTIFY: '1',
  PATH: bin + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, DASH_WATCH_MS: String(TICK),
  // no watcher or queue timer: each test asks for its ticks (tick(), ticks(), settle())
  DASH_TEST_TICK: '1',
  DASH_NO_NOTIFY: '1', DASH_NOTIFIER: '', CODE_LOG: path.join(tmp, 'code.log'),
  // each test reads the files it just wrote; the result cache has its own test
  DASH_STATE_CACHE_MS: '0',
  // the launch gate reads a test hold file (open unless a test closes it), with no gap and a check per tick
  DASH_GATE_HOLD_FILE: path.join(tmp, 'gate-hold.json'), DASH_LAUNCH_GAP_MS: '0', DASH_QUEUE_MS: String(TICK),
  // the fetch before a start: on a loaded machine a real git fetch can pass the default limit
  DASH_ORIGIN_FETCH_MS: '60000',
  // the test line budget of the gate: a throwaway pool, not a CHECK_SLOT_DIR of the parent shell
  CHECK_SLOT_DIR: path.join(tmp, 'check-slots'), DASH_BRANCH_SUITE: '0', ...extra,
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
// stops the server and its own children (not the detached ones), and waits for its exit (test/teardown.mjs)
const stop = stopServer;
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
  let ran = null;
  while (Date.now() < deadline) {
    const t = await tick(p);
    ran = t.ran;
    asked += 1;
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(100);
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
// writes the run report of `slug` with the Status line `status`; `extra` (optional) is added after the Status line
const report = (root, slug, status, extra = '') =>
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), '# Auto-run: ' + slug + '\n\n## Status: ' + status + '\n' + extra);
// the modify time of a fake run's report, for `touch -t` in a fake launcher
const AHEAD = '209901010000';
/**
 * Makes a fake run of `slug` that counts as running until the test writes its report again with report().
 * The launch gate stops counting a RUNNING report with no process 60 s after its last write (CRASH_FREE_MS), and a test
 * on a loaded computer takes longer, so the modify time of the report is far in the future.
 */
const fakeRun = (root, slug) => {
  report(root, slug, 'RUNNING');
  const at = new Date('2099-01-01T00:00:00Z');
  utimesSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), at, at);
};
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
// the launch gate: the test hold (DASH_GATE_HOLD_FILE) and the cap of runs (each test that changes them puts them back).
// setLoad(HIGH) closes the gate with the reason `test hold`; setLoad(CALM) opens it.
const CALM = {};
const setLoad = (o) => writeFileSync(path.join(tmp, 'gate-hold.json'), JSON.stringify(o));
const setCap = async (n, p = port) => assert.deepEqual(await postTo(p, '/api/launch-gate', { maxRuns: n }), { ok: true, maxRuns: n, quotaPct: 90 });
// with ?check=1 the answer has `gate`, a gate check now (gate.running, gate.open)
const gateInfo = async (p = port) => (await fetch(`http://127.0.0.1:${p}/api/launch-gate?check=1`)).json();
// the runs that the projects of earlier tests still count: a cap test adds its own runs on top
const runningNow = async (p = port) => (await gateInfo(p)).gate.running;
const queueDir = (h = home) => path.join(h, '.claude', 'pipeline-dashboard', 'launch-queue');
const itemPath = (name, slug, h = home) => path.join(queueDir(h), name, slug + '.json');
const readItemFile = (name, slug, h = home) => JSON.parse(readFileSync(itemPath(name, slug, h), 'utf8'));
// every queue test ends with an empty line, no test hold and the default cap
const resetGate = async () => { rmSync(queueDir(), { recursive: true, force: true }); setLoad(CALM); await setCap(6); };
// a PO question's comments are read again after QUESTION_TTL = 5 watcher ticks (server.mjs): a second read waits this long
const QUESTION_MS = 5 * TICK + 200;
/**
 * Stops the main server, starts it again on the same port with the env of mainEnv() and the values of `extra` (they win),
 * and asks ticks with holdLock() until it holds the watcher lock again.
 */
const restartMain = async (extra = {}) => {
  await stop(server);
  server = await startServer({ ...mainEnv(), ...extra });
  await holdLock();
};

before(async () => {
  tmp = testTmpDir('plans-watch-test-');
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
  await holdLock();   // the main server holds the watcher lock from the start
});

after(async () => {
  await stop(server);
  for (const c of extraServers) await stop(c);
  // chats outlive the server on purpose (chat-relay.mjs): end the ones this run left, by their socket path, and wait
  // for their end (all ports: the ask tests also chat on a second and a third server).
  // A before() that testTmpDir() refused set no home: then there is no chat to end.
  if (home) {
    const chatsRoot = path.join(home, '.claude', 'pipeline-dashboard', 'chats');
    await endRelays(chatSocks((existsSync(chatsRoot) ? readdirSync(chatsRoot) : []).map((d) => path.join(chatsRoot, d))));
  }
  if (tmp) rmSync(tmp, RM_RETRY);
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
// the conductor path (plan 3e D6, D9, D10): dash ledger, dash jump, dash push and dash launch of a jump plan
const jumpPushable = (web) => { git(web, 'config', 'user.name', 'Ana Example'); git(web, 'config', 'user.email', 'ana@example.test'); };
const jumpTrust = (name) => { try { return JSON.parse(readFileSync(path.join(stateDir(name), 'jump-plans.json'), 'utf8')); } catch { return null; } };

const SKILL_DIR = path.join(path.dirname(SCRIPT), '..', '..', 'skills', 'bootstrap-project');
const OLD_UPGRADE = '0000000000000000';
// the status file of an upgrade run whose draft PR #<n> is of the templates hash OLD_UPGRADE
const upgradeRunFile = (root, n, hash = OLD_UPGRADE) => writeFileSync(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json'),
  JSON.stringify({ state: 'pr', hash, branch: 'auto/bootstrap-upgrade-' + OLD_UPGRADE, pr: { number: n, url: 'https://github.com/o/r/pull/' + n } }));
const staleNotes = (name) => notes().filter((l) => l.includes(name + ' · upgrade PR stale'));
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
// ---- mute per project: the 🔔 of the project picker ----
// a POST that gives the status and the raw text (a 403 answer is plain text, so post() cannot read it)
const postRaw = async (p, data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  return { status: r.status, text: await r.text() };
};
const regEntry = (name) => registry().find((e) => e.name === name);
// ---- permission gaps: the chat of an open "to PR" run gets the rules of --chat-rules ----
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
// a stacked PR branch from origin/<from> (as prBranch); with from === branch it is a new head of that branch
let stackSeq = 0;
const stackedBranch = (w, branch, from, { version, lockVersion, deps, file, text } = {}) => {
  git(w.scratch, 'fetch', '-q', 'origin');
  git(w.scratch, 'checkout', '-q', '-B', branch, 'origin/' + from);
  if (version) writePkg(w.scratch, version, { lockVersion, deps });
  writeFileSync(path.join(w.scratch, file || branch.replace(/\//g, '-') + '.txt'), text ?? branch + ' ' + (++stackSeq) + '\n');
  git(w.scratch, 'add', '-A');
  git(w.scratch, 'commit', '-qm', 'work on ' + branch);
  git(w.scratch, 'push', '-q', 'origin', branch);
  return git(w.scratch, 'rev-parse', 'HEAD');
};
// pr-<n>.json in the jq shape of the stack step's single-PR reads (the fake runs no jq); call it after each setPrs()
const parentPr = (w, n, branch, { merged = false, base = 'main', state, headRepo } = {}) =>
  writeFileSync(path.join(ghData(w.name), 'pr-' + n + '.json'), JSON.stringify({
    merged_at: merged ? new Date().toISOString() : null, state: state || (merged ? 'closed' : 'open'), baseRefName: base,
    headRefName: branch, headRepo: headRepo || 'example/' + w.name, baseRepo: 'example/' + w.name,
  }));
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
// ---- the launch queue (docs/plans-dashboard.md, "Launch queue") ----
// like PIPE_SCRIPT, and each started plan gets a RUNNING report at once, so it counts toward the cap (its time as in
// fakeRun()). The report comes before the arguments line: a test that saw the line can write its end report, and a slow
// launcher does not write RUNNING over it
const RUNNING_SCRIPT = PIPE_SCRIPT.replace('echo "$*"', () =>
  `for a in "$@"; do case "$a" in *.md) printf '# Auto-run: x\\n\\n## Status: RUNNING\\n' > ".plans/auto-runs/$a"; touch -t ${AHEAD} ".plans/auto-runs/$a" ;; esac; done\necho "$*"`);
const HIGH = { hold: 'test hold' };
const launchOf = async (name, slug, p = port) => (await plan(name, slug, p)).launch;
const inLineWith = (name, slug, test, p = port) => settle(async () => {
  const l = await launchOf(name, slug, p);
  return l && l.state === 'queued' && test(l) && l;
}, name + '/' + slug + ' in line', WAIT_MS, p);
const queuePlans = (...slugs) => Object.fromEntries(slugs.map((s) => [s, '# Plan: ' + s + '\n']));
const launchIn = (name, slugs, mode = 'pr', p = port) =>
  postTo(p, '/api/launch', { project: name, items: slugs.map((slug) => ({ slug, mode })) });
// ---- dash launch: the conductor's go record, started by the watcher (conductor plan 3b, D1–D5) ----
const DASH = path.join(path.dirname(SCRIPT), 'bin', 'dash.mjs');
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
const fleetWorld = async (prefix, repos, { dirty = false, local = false, collect = path.join(tmp, prefix + '-collect') } = {}) => {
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

// ---------- sprints: the run slots and the dash launch refusals (conductor plan 3c) ----------

const two2 = (n) => String(n).padStart(2, '0');
const sprintTime = (d) => d.getFullYear() + '-' + two2(d.getMonth() + 1) + '-' + two2(d.getDate()) + ' ' + two2(d.getHours()) + ':' + two2(d.getMinutes());
const tomorrow18 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return sprintTime(d); };
// a sprint file of group `group`, written by hand (as the owner does with ✎ Edit); `kind` adds a Kind line
const writeSprint = (group, name, { status = 'active', deadline = tomorrow18(), ee = 'waits', tickets = ['#41 Language'], checkpoints = [], kind = '' } = {}) => {
  const d = path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'sprints');
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, name + '.md'), ['# Sprint', '', '- **Status**: ' + status, '- **Priority**: 1', '- **Deadline**: ' + deadline,
    '- **Everything else**: ' + ee, ...(kind ? ['- **Kind**: ' + kind] : []), '', '## Goal', '', 'Demo', '', '## Tickets', '', ...tickets.map((t, i) => (i + 1) + '. ' + t), '',
    '## Checkpoints', '', ...checkpoints.map((c) => '- ' + c), '', '## Holds', '', '## Cut rule', ''].join('\n'));
};
// the sprint issue (features/sprints/issue-sync.mjs) in the fake gh of repo `name`: issue n, and the issue lines of calls.log
const issueData = (name, n) => { const f = path.join(ghDir, name, 'issue-' + n + '.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; };
const issueCalls = (name) => ghCalls(name).split('\n').filter((l) => /^api (-X (POST|PATCH) )?repos\/[^/ ]+\/[^/ ]+\/issues(\?state=all|\/\d+ | )/.test(l));
const sprintPlanText = (waits, lines) =>
  '# Plan: test\n\n- **Base**: main\n' + lines.map((l) => l + '\n').join('') + waits.map((w) => '- **Waits for**: ' + w + '\n').join('') + '\n## Goal\n\nDo it.\n';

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
/**
 * Resumes plan `slug` of `project` and waits until the server accepts it (#399). While the launcher of the plan has
 * not exited, the server answers the busy text and starts nothing, so the helper asks again. Any other answer fails
 * the calling test at once, with the answer in the message.
 */
const resumeWhenFree = async (project, slug) => {
  let refused = null;
  await until(async () => {
    const r = await post('/api/resume', { project, slug });
    if (r.ok === true) return true;
    // RESUME_BUSY.resume of launchRoutes() in features/launch/routes.mjs (local to that function)
    if (r.output === 'a resume of this plan runs now') return false;
    refused = r;
    return true;
  }, 'the resume of ' + slug + ' starts');
  if (refused) assert.fail(JSON.stringify(refused));
};

// node:test runs the top-level tests of a file in file order, so this test runs last.
// It reads the file with no fallback: registry() gives [] for a missing or broken file.

export { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, holdLock, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, AHEAD, fakeRun, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, stackedBranch, parentPr, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, issueData, issueCalls, sprintPlanText, tickServer, tickRaw, metWorld, resumeWhenFree, bin, ghDir, home, port, qaPort, server, notifyLog };
