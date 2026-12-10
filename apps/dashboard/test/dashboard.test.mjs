// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';
import { planStamp } from '../contracts-jump.mjs';
import { LEAD_SLUG, EVENTS_HEAD, batchText } from '../conductor.mjs';
import { SCOUT_NEEDS } from '../routes/scout.mjs';
import { FLEET_NEEDS } from '../routes/fleet.mjs';
import { SPRINTS_NEEDS } from '../routes/sprints.mjs';
import { taskLines, GITHUB_NEEDS } from '../routes/github.mjs';
import { LAUNCH_NEEDS } from '../routes/launch.mjs';
import { FAST_LANE_NEEDS } from '../routes/fast-lane.mjs';
import * as insM from '../page/js/insights-math.js';
import * as textM from '../page/js/text.js';
import * as mdM from '../page/js/markdown.js';
import { slotWaiting } from '../page/js/slot-wait.js';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

let tmp, home, repo, plansDir, port, qaPort, server, ghDir, usageApi;

// a stand-in for the gh CLI: answers from files in ghDir and logs every call, so no
// test ever talks to GitHub
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_GH_DIR, a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'calls.log'), a.join(' ') + '\\n');
const body = path.join(dir, 'body.md');
if (a[0] === 'api' && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\?/.test(a[1])) process.stdout.write(fs.existsSync(path.join(dir, 'list.json')) ? fs.readFileSync(path.join(dir, 'list.json')) : '[]');
else if (a[1] === 'view' || (a[0] === 'api' && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\/\\d+$/.test(a[1]))) process.stdout.write(JSON.stringify({ body: fs.existsSync(body) ? fs.readFileSync(body, 'utf8') : '',
  baseRefName: 'main', headRefName: 'auto/demo-plan' }));
else if (a[1] === 'edit') fs.writeFileSync(body, fs.readFileSync(0));
else if (a[0] === 'api' && a[2] === 'Accept: application/vnd.github.html+json') {
  if (/pulls\\/99$/.test(a[3] || '')) { process.stderr.write('HTTP 502: Bad Gateway'); process.exit(1); }
  const html = path.join(dir, 'body-' + ((a[3] || '').match(/pulls\\/(\\d+)/) || [])[1] + '.html');
  if (fs.existsSync(html)) process.stdout.write(fs.readFileSync(html));
}
else if (a[0] === 'api' && /\\/contents\\/docs\\/shot\\.png\\?/.test(a[3] || '')) process.stdout.write(fs.readFileSync(path.join(dir, 'shot.png')));
else if (a[0] === 'api' && /\\/contents\\/docs\\/big\\.png\\?/.test(a[3] || '')) process.stdout.write(fs.readFileSync(path.join(dir, 'big.png')));
else if (a[0] === 'api' && /\\/contents\\/demo\\/docs\\/shot\\.png\\?ref=auto$/.test(a[3] || '')) { process.stderr.write('HTTP 404: Not Found'); process.exit(1); }
else if (a[0] === 'api') process.stdout.write('whole file\\n');
`;

// stands in for `claude -p` in stream-json mode: answers the protocol's first question, then
// each message, writes its own transcript, and asks permission before `git merge`
// the fake claude below ends when this test process ends (a cut-off run leaves no relay running)
process.env.FAKE_OWNER_PID = String(process.pid);
const FAKE_CLAUDE = `#!/usr/bin/env node
// a run that stops before after() leaves its relays: end with the test process that started this fake
if (process.env.FAKE_OWNER_PID) setInterval(() => { try { process.kill(+process.env.FAKE_OWNER_PID, 0); } catch { process.exit(0); } }, 2000).unref();
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const note = (l) => fs.appendFileSync(path.join(process.env.FAKE_GH_DIR, 'claude-calls.log'), l + '\\n');
note(a.join(' '));
const r = a.indexOf('--resume');
const id = r < 0 ? 'ses-probe' : a.includes('--fork-session') ? 'ses-copy' : a[r + 1];
const dir = path.join(process.env.HOME, '.claude', 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const log = (o) => { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, id + '.jsonl'), JSON.stringify(o) + '\\n'); };
let q = '', slow = null, held = null, contextUsed = 150000;
let mode =a.includes('--permission-mode') ? a[a.indexOf('--permission-mode') + 1] : 'default';
const answer = (text) => {
  out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'message_start' } });
  out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }],
    usage: { input_tokens: 2, cache_creation_input_tokens: 8, cache_read_input_tokens: 139990, output_tokens: 10000 } } });
  out({ type: 'assistant', session_id: id, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
  out({ type: 'result', subtype: 'success', is_error: false, session_id: id, total_cost_usd: 0.01 });
};
const handle = (j) => {
  if (j.type === 'control_request' && j.request.subtype === 'initialize')
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id, response: {
      commands: [{ name: 'code-review', description: 'Review the diff', argumentHint: '[level]' }],
      models: [{ value: 'default', displayName: 'Default' }, { value: 'haiku', displayName: 'Haiku' }] } } });
  // like claude, an interrupt ends the turn, and the messages queued in it start the next turn at once
  if (j.type === 'control_request' && j.request.subtype === 'interrupt' && held) {
    const queued = held;
    held = null;
    out({ type: 'result', subtype: 'error_during_execution', is_error: true, session_id: id });
    out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'message_start' } });
    setTimeout(() => answer('answer: ' + queued.join(' + ')), 9500);
  }
  // like claude: a running call moves to the background; a call it does not know stays where it is
  if (j.type === 'control_request' && j.request.subtype === 'background_tasks') {
    note('control background_tasks ' + j.request.tool_use_id);
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id,
      response: { backgrounded: j.request.tool_use_id === 'tl1' } } });
  }
  if (j.type === 'control_request') {
    note('control ' + j.request.subtype + ' ' + (j.request.mode || j.request.model || ''));
    if (j.request.subtype === 'set_permission_mode') mode = j.request.mode;
    return out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id,
      response: j.request.subtype === 'get_context_usage' ? { totalTokens: contextUsed, maxTokens: 200000 } : {} } });
  }
  if (j.type === 'control_response') {
    const res = j.response.response, ok = res.behavior === 'allow';
    note('answer ' + res.behavior + ' ' + JSON.stringify(res.updatedPermissions || null));
    if (j.response.request_id === 'perm-3') { if (ok) mode = 'default'; return answer('answer: ' + q + (ok ? ' (approved)' : '')); }
    log({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: ok ? 'merged' : 'refused', is_error: !ok }] } });
    return answer('answer: ' + q + (ok ? ' (merged)' : ' (not merged)'));
  }
  if (j.type === 'user') {
    const c = j.message.content;
    // like claude, a message that comes during a turn is answered in that turn: one result for both
    if (slow) { slow.push(c[c.length - 1].text); return; }
    if (held) { held.push(c[c.length - 1].text); return; }
    q = c[c.length - 1].text;
    if (/^hold/.test(q)) { held = []; return; }
    if (/^hang/.test(q)) return;   // a turn that never ends, even on an interrupt
    // a long shell command: its tool call is in the transcript and the turn runs on
    if (/^longbash/.test(q)) {
      log({ type: 'user', message: { role: 'user', content: c } });
      return log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tl1', name: 'Bash', input: { command: 'sleep 600' } }] } });
    }
    // like claude with a background agent: the turn ends while the task runs, and its end starts a new turn
    if (/^background/.test(q)) {
      out({ type: 'system', subtype: 'task_started', task_id: 'bg-1', tool_use_id: 'tb1', is_backgrounded: true, session_id: id });
      out({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'bg-1', task_type: 'local_agent' }], session_id: id });
      answer('started');
      return setTimeout(() => {
        out({ type: 'system', subtype: 'task_notification', task_id: 'bg-1', tool_use_id: 'tb1', status: 'completed', session_id: id });
        out({ type: 'system', subtype: 'background_tasks_changed', tasks: [], session_id: id });
        answer('finished');
      }, 2500);
    }
    // a new step starts streaming and nothing else happens for a while
    if (/^step/.test(q)) {
      out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'message_start' } });
      return setTimeout(() => out({ type: 'result', subtype: 'success', is_error: false, session_id: id, total_cost_usd: 0.01 }), 2000);
    }
    out({ type: 'system', subtype: 'init', session_id: id, permissionMode: mode });
    // like claude: every request reports the plan limit
    const resetsAt = Math.floor(Date.now() / 1000) + 86400;
    out({ type: 'rate_limit_event', session_id: id, rate_limit_info: { status: 'allowed', rateLimitType: 'seven_day', utilization: 0.42, resetsAt,
      unifiedWindows: { seven_day: { utilization: 0.42, resetsAt, status: 'allowed' } } } });
    if (q === '/compact') {
      contextUsed = 30000;
      log({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual', preTokens: 150000, postTokens: 8000 } });
      log({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 'The summary' } });
      return out({ type: 'result', subtype: 'success', is_error: false, session_id: id, total_cost_usd: 0.01 });
    }
    // like claude after a long tool input: stdout says the text at once, the log has it later
    if (/late/.test(q)) {
      const text = 'answer: ' + q, msg = { id: 'msg-late', role: 'assistant', content: [{ type: 'text', text }] };
      log({ type: 'user', message: { role: 'user', content: c } });
      out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'message_start' } });
      out({ type: 'stream_event', session_id: id, parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
      out({ type: 'assistant', session_id: id, parent_tool_use_id: null, message: msg });
      setTimeout(() => log({ type: 'assistant', message: msg }), 1500);
      return setTimeout(() => out({ type: 'result', subtype: 'success', is_error: false, session_id: id, total_cost_usd: 0.01 }), 2500);
    }
    if (/slow/.test(q)) {
      slow = [q];
      return setTimeout(() => { const all = slow; slow = null; log({ type: 'user', message: { role: 'user', content: c } }); answer('answer: ' + all.join(' + ')); }, 700);
    }
    if (/plan/.test(q))
      return out({ type: 'control_request', request_id: 'perm-3', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode',
        input: { plan: '# Plan\\n1. edit a.txt' }, permission_suggestions: [] } });
    log({ type: 'user', message: { role: 'user', content: c }, timestamp: new Date().toISOString() });
    if (/edit/.test(q))
      return out({ type: 'control_request', request_id: 'perm-2', request: { subtype: 'can_use_tool', tool_name: 'Edit',
        input: { file_path: process.cwd() + '/a.txt', old_string: 'a', new_string: 'b' }, description: 'a.txt',
        permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] } });
    if (!/merge/.test(q)) return answer('answer: ' + q);
    log({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'git merge main' } }] } });
    out({ type: 'control_request', request_id: 'perm-1', request: { subtype: 'can_use_tool', tool_name: 'Bash',
      input: { command: 'git merge main' }, permission_suggestions: [{ type: 'addRules',
        rules: [{ toolName: 'Bash', ruleContent: 'git merge main' }], behavior: 'allow', destination: 'localSettings' }] } });
  }
};
let buf = '';
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) handle(JSON.parse(l)); }
});
process.stdin.on('end', () => process.exit(0));
`;

// starts a server on `p` (default: the main port); the Shipyard build tests start a second one on another port
const start = async (p = port, q = qaPort) => {
  const child = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, HOME: home, DASH_PORT: String(p), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1',
           QA_REPORTS_PORT: String(q), QA_HOME: '', CLAUDE_TMP: path.join(tmp, 'claude-tmp'),
           // Build and install runs the fake build program (fakeBuild below), never the real swiftc build
           DASH_BUILD_APP: path.join(ghDir, 'bin', 'fake-build'),
           // the collector repo: a throwaway repo, never the real checkout
           DASH_COLLECT_REPO: path.join(tmp, 'collect-repo'),
           PATH: path.join(ghDir, 'bin') + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, SCOUT_NO_NOTIFY: '1',
           // the watcher has its own test (watcher.test.mjs): its gh calls would change the counts here
           DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1',
           // each test reads the files it just wrote; the result cache has its own test
           DASH_STATE_CACHE_MS: '0',
           // the Claude usage API is a fake here (usageApi), read on each /api/usage call
           DASH_USAGE_URL: `http://127.0.0.1:${usageApi.address().port}/api/oauth/usage`, DASH_USAGE_API_MS: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (c) => (err += c));
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error('server exited: ' + err);
    try { if ((await fetch(`http://127.0.0.1:${p}/api/state`)).ok) return child; } catch {}
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error('server never came up: ' + err);
};
// a stand-in for `npm run build-app`: logs one line per call, then acts by the file <ghDir>/build-mode
//   ok    building…, 0.5 s, done, exit 0     fail  error: swiftc failed, exit 1
//   slow  building…, 3 s, done, exit 0       long  300 lines of 40 characters, then error: the last line, exit 1
const FAKE_BUILD = `#!/bin/sh
echo "$$" >> "$FAKE_GH_DIR/build-calls.log"
mode=$(cat "$FAKE_GH_DIR/build-mode" 2>/dev/null || echo ok)
case "$mode" in
  fail) echo "error: swiftc failed"; exit 1 ;;
  slow) echo "building…"; sleep 3; echo "done"; exit 0 ;;
  long) i=0; while [ $i -lt 300 ]; do echo "line $i ................................"; i=$((i+1)); done; echo "error: the last line"; exit 1 ;;
  secret) echo "signing with token=sk-test-0000"; echo "done"; exit 0 ;;
  *) echo "building…"; sleep 0.5; echo "done"; exit 0 ;;
esac
`;
const stop = async (child) => {
  // a killed child has a signalCode and no exitCode: it is stopped already, and its exit event is gone
  if (!child || child.exitCode != null || child.signalCode != null) return;
  child.kill('SIGKILL');
  await new Promise((r) => child.once('exit', r));
};

const get = async (p) => fetch(`http://127.0.0.1:${port}${p}`);
// what the browser gets: the page shell, then the page script served at /app.js (the order of the inlined page of before)
const pageText = async () => (await (await get('/')).text()) + '\n' + (await (await get('/app.js')).text());
const post = (p, data) => fetch(`http://127.0.0.1:${port}${p}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
}).then((r) => r.json());
const state = async () => (await get('/api/state')).json();
const onlyPlan = async () => (await state())[0].plans[0];

before(async () => {
  // the real path (/private/var on macOS): the fake claude names its transcript folder after its cwd
  tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-test-')));
  home = path.join(tmp, 'home');
  repo = path.join(tmp, 'repo');
  plansDir = path.join(repo, '.plans');
  ghDir = path.join(tmp, 'gh');
  mkdirSync(path.join(ghDir, 'bin'), { recursive: true });
  writeFileSync(path.join(ghDir, 'bin', 'gh'), FAKE_GH, { mode: 0o755 });
  writeFileSync(path.join(ghDir, 'bin', 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(ghDir, 'bin', 'fake-build'), FAKE_BUILD, { mode: 0o755 });
  // written before the server starts: it caches the PR list for a minute
  writeFileSync(path.join(ghDir, 'list.json'), JSON.stringify([
    { number: 7, headRefName: 'auto/demo-plan', headRefOid: 'abc', isDraft: true, state: 'OPEN', title: 'Demo', url: 'https://github.com/o/r/pull/7', createdAt: '2026-11-20T10:00:00Z' },
    { number: 3, headRefName: 'auto/demo-plan', headRefOid: 'old', isDraft: false, state: 'CLOSED', title: 'Older', url: 'https://github.com/o/r/pull/3' },
    { number: 9, headRefName: 'feature/x', headRefOid: 'x', isDraft: false, state: 'OPEN', title: 'By hand', url: 'https://github.com/o/r/pull/9' },
  ]));  mkdirSync(path.join(home, '.claude'), { recursive: true });
  mkdirSync(plansDir, { recursive: true });
  writeFileSync(path.join(plansDir, 'demo-plan.md'), '# Plan: Demo the dashboard\n\nDo the thing.\n');
  writeFileSync(path.join(home, '.claude', 'pipeline-projects.json'), JSON.stringify({
    projects: [{ name: 'demo', client: 'Test', root: repo, plansDir, launchers: [] }],
  }));
  port = await freePort();
  qaPort = await freePort();
  usageApi = http.createServer((req, res) => {
    usageApi.calls.push(req.headers.authorization);
    res.writeHead(usageApi.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(usageApi.body));
  });
  Object.assign(usageApi, { calls: [], status: 200, body: {} });
  await new Promise((r) => usageApi.listen(0, '127.0.0.1', r));
  server = await start();
});

after(async () => {
  await stop(server);
  usageApi?.close();
  // chats outlive the server on purpose (apps/dashboard/chat-relay.mjs): end the ones this run left
  const chatDir = path.join(home, '.claude', 'pipeline-dashboard', 'chats', String(port));
  for (const f of existsSync(chatDir) ? readdirSync(chatDir) : []) {
    try { execFileSync('pkill', ['-f', JSON.parse(readFileSync(path.join(chatDir, f), 'utf8')).sock]); } catch {}
  }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

test('keeps idle connections open longer than the Caddy proxy does, so a proxied POST never gets a 502', async () => {
  const res = await new Promise((resolve, reject) =>
    http.get({ host: '127.0.0.1', port, path: '/api/state', agent: new http.Agent({ keepAlive: true }) }, resolve).on('error', reject));
  res.resume();
  // Caddy keeps an idle upstream connection for 120 s; the server must keep it longer
  const timeout = +(/timeout=(\d+)/.exec(res.headers['keep-alive'] || '') || [])[1];
  assert.ok(timeout > 120, `keep-alive timeout is ${timeout} s`);
});

test('lists the registered project and parses the plan title', async () => {
  const s = await state();
  assert.equal(s.length, 1);
  assert.equal(s[0].name, 'demo');
  assert.equal(s[0].client, 'Test');
  assert.equal(s[0].hasPipeline, false);          // no auto-pipeline.sh in the fixture
  assert.equal(s[0].plans.length, 1);
  assert.equal(s[0].plans[0].slug, 'demo-plan');
  assert.equal(s[0].plans[0].title, 'Demo the dashboard');
  // DASH_STATE_CACHE_MS=0 keeps no answer: each request is its own build
  const buildNo = async () => { const r = await get('/api/state'); await r.text(); return r.headers.get('x-state-build'); };
  const n1 = await buildNo();
  const n2 = await buildNo();
  assert.match(n1, /^\d+$/);
  assert.match(n2, /^\d+$/);
  assert.notEqual(n1, n2);
});

test('a repo without bootstrap.json shows "needs bootstrap"; a broken one shows the render error', async () => {
  assert.equal((await state())[0].bootstrap, 'missing');
  assert.match((await state())[0].bootstrapPrompt, /^Run \/bootstrap-project in this repository\./);
  const ws = path.join(tmp, 'bootstrap-ws');
  const plain = path.join(ws, 'plain'), broken = path.join(ws, 'broken');
  for (const d of [path.join(plain, '.git'), path.join(broken, '.git'), path.join(broken, '.claude')]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(broken, '.claude', 'bootstrap.json'), '{"version": 1}');
  const checks = async () => Object.fromEntries((await (await get('/api/scan?dir=' + encodeURIComponent(ws))).json())
    .candidates.map((c) => [path.basename(c.root), c.checks.find((k) => k.id === 'bootstrap')]));
  // render.mjs --status runs in the background: until it ends, the broken repo has no bootstrap check
  let c = await checks();
  for (let i = 0; i < 50 && !c.broken; i++) { await sleep(100); c = await checks(); }
  assert.equal(c.plain.state, 'missing');
  assert.match(c.plain.fixPrompt, /^Run \/bootstrap-project in this repository\./);
  assert.equal(c.broken.state, 'error');
  assert.match(c.broken.detail, /^render\.mjs --status failed: .*project\.name/);
  assert.match(c.broken.fixPrompt, /--upgrade/);
  rmSync(ws, { recursive: true, force: true });
});

test('the all-projects batch is refused with a fix prompt until every project has a lane checker', async () => {
  const r = await get('/api/lanes-all');
  assert.equal(r.status, 409);
  const d = await r.json();
  assert.deepEqual(d.missing.map((m) => m.name), ['demo']);
  assert.match(d.prompt, /create \.claude\/scripts\/plan-lanes\.mjs/);
  assert.ok(d.prompt.includes(repo), 'the prompt names the repo to fix');
  // the checker it asks for gives the same validation shape as the bootstrap template
  assert.match(d.prompt, /validation: \{ claude, codex, rounds \}/);

  const lanes = path.join(repo, '.claude', 'scripts', 'plan-lanes.mjs');
  mkdirSync(path.dirname(lanes), { recursive: true });
  writeFileSync(lanes, 'console.log(JSON.stringify({ schedulableCount: 1, laneCount: 1, maxParallel: 1,' +
    ' recommendedBatch: [{ slug: "demo-plan" }], lanes: [], inFlight: [] }));\n');
  try {
    const ok = await get('/api/lanes-all');
    assert.equal(ok.status, 200);
    const all = await ok.json();
    assert.equal(all.projects.length, 1);
    assert.equal(all.projects[0].name, 'demo');
    assert.deepEqual(all.projects[0].recommendedBatch.map((p) => p.slug), ['demo-plan']);
    // a checker that prints valid JSON that is not an object: an error, not a crash
    writeFileSync(lanes, 'console.log("null");\n');
    const bad = await get('/api/lanes?project=demo');
    assert.equal(bad.status, 500);
    assert.deepEqual(await bad.json(), { error: 'analyzer returned invalid JSON' });
  } finally { rmSync(path.join(repo, '.claude', 'scripts'), { recursive: true, force: true }); }
});

test('serves plan markdown and rejects slugs that are not plain names', async () => {
  assert.match(await (await get('/api/plan?project=demo&slug=demo-plan')).text(), /Do the thing/);
  assert.equal((await get('/api/plan?project=demo&slug=../../etc/passwd')).status, 400);
  assert.equal((await get('/api/plan?project=nope&slug=demo-plan')).status, 400);
});

test('the tab icon is the Shipyard icon, cut to its square, and the header has no logo', async () => {
  const page = await pageText();
  assert.doesNotMatch(page, /\{\{ICON\}\}/, 'every icon mark is filled');
  const fav = /<link rel="icon" id="favicon" href="([^"]+)">/.exec(page);
  assert.ok(fav, 'the page has the favicon link');
  assert.ok(fav[1].startsWith('data:image/svg+xml,'));
  assert.match(decodeURIComponent(fav[1].slice('data:image/svg+xml,'.length)), /viewBox="100 100 824 824"/);
  assert.match(page, /<div class="hdl"><h1 id="home" class="pagetabs"><a /, 'no icon before the page switch: Mac apps show none there, and the tab has it');
});

// the page's pure functions between two marker lines, run outside the page
const pageBlock = (page, from, to) => {
  const a = page.indexOf(from), b = page.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `the page has ${from} … ${to}`);
  return page.slice(a, b);
};
// the real BT and esc of the page (page/js/text.js), as source text for a harness that builds a new Function
const TEXT_SRC = { BT: 'const BT = ' + JSON.stringify(textM.BT) + ';', esc: 'const esc = ' + textM.esc + ';' };

test('session tabs: open, close, number, step, prune, load and the closed stack', async () => {
  const page = await pageText();
  const t = new Function(pageBlock(page, '// --- session tabs ---', '// --- end session tabs ---') +
    'return { tabsOpen, tabsPreview, tabsClose, tabAt, tabStep, tabsPrune, tabsShown, tabsLoad, closedPush, tabsMove, mruTouch, tabsByUse, switchStart, viewsLoad };')();
  // a dragged tab goes before or after the tab it is dropped on
  const abcd = ['a', 'b', 'c', 'd'];
  assert.deepEqual(t.tabsMove(abcd, 'd', 'a', false), ['d', 'a', 'b', 'c'], 'tab 4 to the first place');
  assert.deepEqual(t.tabsMove(abcd, 'a', 'c', true), ['b', 'c', 'a', 'd']);
  assert.deepEqual(t.tabsMove(abcd, 'a', 'c', false), ['b', 'a', 'c', 'd']);
  assert.deepEqual(t.tabsMove(abcd, 'b', 'd', true), ['a', 'c', 'd', 'b'], 'to the end');
  assert.equal(t.tabsMove(abcd, 'b', 'b', true), abcd, 'onto itself: no change');
  assert.equal(t.tabsMove(abcd, 'x', 'a', false), abcd, 'unknown key: no change');

  const ab = ['a', 'b'];
  // browsing the list reuses one preview tab; a kept tab or an open key changes nothing
  assert.deepEqual(t.tabsPreview(ab, null, 'c'), { tabs: ['a', 'b', 'c'], preview: 'c' });
  assert.deepEqual(t.tabsPreview(['a', 'c', 'b'], 'c', 'd'), { tabs: ['a', 'd', 'b'], preview: 'd' }, 'the next look takes the preview place');
  const same = t.tabsPreview(ab, 'b', 'a');
  assert.equal(same.tabs, ab, 'a key in the list keeps the same list');
  assert.equal(same.preview, 'b');
  assert.deepEqual(t.tabsPreview(ab, 'gone', 'c'), { tabs: ['a', 'b', 'c'], preview: 'c' }, 'a closed preview: the key goes at the end');
  assert.deepEqual(t.tabsOpen(ab, 'c'), ['a', 'b', 'c']);
  assert.equal(t.tabsOpen(ab, 'a'), ab, 'a key in the list keeps the same list');
  assert.deepEqual(t.tabsOpen(['b', 'a'], 'b'), ['b', 'a'], 'no reorder');

  assert.deepEqual(t.tabsClose(['a', 'b', 'c'], 'b'), { tabs: ['a', 'c'], next: 'c' });
  assert.deepEqual(t.tabsClose(['a', 'b', 'c'], 'c'), { tabs: ['a', 'b'], next: 'b' });
  assert.deepEqual(t.tabsClose(['a'], 'a'), { tabs: [], next: null });
  assert.deepEqual(t.tabsClose(ab, 'x'), { tabs: ab, next: null });

  assert.equal(t.tabAt(['a', 'b', 'c'], 2), 'b');
  assert.equal(t.tabAt(['a', 'b', 'c'], 9), 'c');
  assert.equal(t.tabAt(ab, 5), null);
  assert.equal(t.tabAt([], 1), null);
  assert.equal(t.tabAt([], 9), null);

  assert.equal(t.tabStep(['a', 'b', 'c'], 'c', 1), 'a');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'a', -1), 'c');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'a', 1), 'b');
  assert.equal(t.tabStep(['a', 'b', 'c'], 'gone', 1), 'a');
  assert.equal(t.tabStep([], 'a', 1), null);

  const known = new Set(['demo/a', 'demo/b']);
  assert.deepEqual(t.tabsPrune(['demo/gone', 'old/x', 'demo/a'], (k) => known.has(k), ['demo']), ['old/x', 'demo/a']);

  const shown = t.tabsShown(['old/x', 'demo/a', 'demo/b'], (k) => known.has(k));
  assert.deepEqual(shown, ['demo/a', 'demo/b']);
  assert.equal(t.tabAt(shown, 1), 'demo/a', 'a hidden key gets no number');
  assert.equal(t.tabsClose(shown, 'demo/a').next, 'demo/b');

  assert.deepEqual(t.closedPush(['a', 'b'], 'a'), ['b', 'a']);
  const many = Array.from({ length: 12 }, (_, i) => 'k' + i).reduce(t.closedPush, []);
  assert.deepEqual(many, Array.from({ length: 10 }, (_, i) => 'k' + (i + 2)), 'the newest 10 keys');

  assert.deepEqual(t.tabsLoad('["a","b","a",3]'), ['a', 'b']);
  for (const bad of ['{"a":1}', 'nope', null]) assert.deepEqual(t.tabsLoad(bad), [], String(bad));
});

test('Ctrl+Tab switcher and tab menu: order of last use, start row, saved views, close others in the pick', async () => {
  const page = await pageText();
  const t = new Function(pageBlock(page, '// --- session tabs ---', '// --- end session tabs ---') +
    'return { mruTouch, tabsByUse, switchStart, viewsLoad, tabsCloseMany };')();
  // the last opened tab goes first, an older copy goes away, the list keeps 50 keys
  assert.deepEqual(t.mruTouch(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
  const same = ['a', 'b'];
  assert.equal(t.mruTouch(same, 'a'), same, 'the first key keeps the same list, so nothing is saved');
  const fifty = Array.from({ length: 60 }, (_, i) => 'k' + i).reduce(t.mruTouch, []);
  assert.equal(fifty.length, 50);
  assert.equal(fifty[0], 'k59');

  // the strip is a, b, c, d; you opened c, then a: Ctrl+Tab lists a, c, then the never-opened b, d
  const list = t.tabsByUse(['a', 'b', 'c', 'd'], ['a', 'c', 'gone']);
  assert.deepEqual(list, ['a', 'c', 'b', 'd'], 'a closed tab in the recent list does not show');
  assert.equal(t.switchStart(list, 'a', false), 1, 'one Ctrl+Tab goes back to the tab you had before');
  assert.equal(t.switchStart(list, 'a', true), 3, 'Ctrl+Shift+Tab starts at the oldest tab');
  assert.equal(t.switchStart(list, null, false), 0, 'with no tab open, the newest tab');
  assert.equal(t.switchStart(['a'], 'a', false), 0, 'one tab: it stays');
  assert.equal(t.switchStart([], 'a', false), -1);

  // each tab keeps its Plan or Files view and its open file; closed tabs and bad entries go away
  const raw = JSON.stringify({ 'demo/a': { tab: 'files', file: 'src/app.js' }, 'demo/b': { tab: 'plan', file: 7 },
    'demo/gone': { tab: 'files', file: 'x' }, 'demo/c': { file: 'y' } });
  assert.deepEqual(t.viewsLoad(raw, ['demo/a', 'demo/b', 'demo/c']),
    { 'demo/a': { tab: 'files', file: 'src/app.js' }, 'demo/b': { tab: 'plan', file: null } });
  for (const bad of ['nope', '[1]', 'null', null]) assert.deepEqual(t.viewsLoad(bad, ['demo/a']), {}, String(bad));

  // right-click > Close others: only the tabs of the project pick close; the "+N other" tabs (old/x) stay
  const all = ['demo/a', 'old/x', 'demo/b', 'demo/c'], pick = ['demo/a', 'demo/b', 'demo/c'];
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/b', 'others'), { tabs: ['old/x', 'demo/b'], closed: ['demo/a', 'demo/c'] });
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/a', 'right'), { tabs: ['demo/a', 'old/x'], closed: ['demo/b', 'demo/c'] });
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/c', 'right').closed, [], 'the last tab has nothing to its right');
  assert.deepEqual(t.tabsCloseMany(all, pick, 'demo/a', 'all').tabs, ['old/x']);
  assert.deepEqual(t.tabsCloseMany(all, pick, 'old/x', 'others'), { tabs: all, closed: [] }, 'a hidden tab closes nothing');
});

test('project scope: the pick holds projects and groups, follows the URL and switches to an opened plan', async () => {
  const page = await pageText();
  const s = new Function(pageBlock(page, '// --- project scope ---', '// --- end project scope ---') +
    'return { scopeHas, scopeFor, scopeValid, scopeMenu, scopeFromUrl, scopeToUrl, scopeOpenSwitch, scopeRecentAdd, scopeRecentShown };')();
  const projects = [{ name: 'acme-web', group: 'acme-product', client: 'Example Co' }, { name: 'demo', client: 'Example Co' },
    { name: 'acme-api', group: 'acme-product', client: 'Example Co' }];

  for (const p of ['acme-web', 'demo', 'acme-api']) assert.equal(s.scopeHas('', p, projects), true, 'all projects has ' + p);
  assert.equal(s.scopeHas('acme-web', 'acme-web', projects), true);
  assert.equal(s.scopeHas('acme-web', 'acme-api', projects), false);
  assert.equal(s.scopeHas('group:acme-product', 'acme-web', projects), true);
  assert.equal(s.scopeHas('group:acme-product', 'acme-api', projects), true);
  assert.equal(s.scopeHas('group:acme-product', 'demo', projects), false);
  assert.equal(s.scopeHas('group:acme-product', 'unknown', projects), false, 'an unknown project is in no group');

  assert.equal(s.scopeFor('group:acme-product', 'acme-api', projects), 'group:acme-product', 'the group keeps its repo');
  assert.equal(s.scopeFor('acme-web', 'demo', projects), 'demo');
  assert.equal(s.scopeFor('', 'demo', projects), '');

  assert.equal(s.scopeValid('gone', projects), '', 'a removed project');
  assert.equal(s.scopeValid('group:gone', projects), '', 'a removed group');
  assert.equal(s.scopeValid('demo', projects), 'demo');
  assert.equal(s.scopeValid('group:acme-product', projects), 'group:acme-product');
  assert.equal(s.scopeValid('', projects), '');

  // sidebar order: the group row at the place of its first project, then its repos; not the registry order
  assert.deepEqual(s.scopeMenu(projects), [
    { kind: 'all', value: '' },
    { kind: 'client', label: 'Example Co' },
    { kind: 'group', value: 'group:acme-product', label: 'acme-product', repos: 2 },
    { kind: 'project', value: 'acme-web', label: 'acme-web', indent: true },
    { kind: 'project', value: 'acme-api', label: 'acme-api', indent: true },
    { kind: 'project', value: 'demo', label: 'demo', indent: false },
  ]);

  assert.equal(s.scopeFromUrl('demo', 'acme-web', false), 'demo');
  assert.equal(s.scopeFromUrl('*', 'acme-web', true), '', 'a reload of an explicit "All projects" entry ignores the stored pick');
  assert.equal(s.scopeFromUrl(null, 'acme-web', true), 'acme-web', 'page start with no proj: the stored pick');
  assert.equal(s.scopeFromUrl(null, 'acme-web', false), '', 'Back to an old entry with no proj: all projects');

  assert.equal(s.scopeToUrl(''), '*');
  assert.equal(s.scopeToUrl('group:acme-product'), 'group:acme-product');
  assert.equal(s.scopeToUrl('demo'), 'demo');

  for (const sc of ['', 'demo', 'group:acme-product'])
    assert.equal(s.scopeOpenSwitch(sc, 'acme-web/p1', 'acme-web/p1', 'acme-web', projects), null, 'the same key never switches: ' + sc);
  assert.equal(s.scopeOpenSwitch('acme-web', 'acme-web/p1', 'demo/p2', 'demo', projects), 'demo');
  assert.equal(s.scopeOpenSwitch('group:acme-product', null, 'acme-api/p3', 'acme-api', projects), null);
  assert.equal(s.scopeOpenSwitch('', null, 'demo/p2', 'demo', projects), null);

  // recent picks: newest first, no doubles, no "all projects", at most 4
  let r = [];
  for (const v of ['demo', 'group:acme-product', '', 'demo', 'acme-web', 'acme-api', 'group:acme-product']) r = s.scopeRecentAdd(r, v);
  assert.deepEqual(r, ['group:acme-product', 'acme-api', 'acme-web', 'demo']);
  // the chips: not the current pick, not a gone project or group, at most 2; the first is the Ctrl+` target
  assert.deepEqual(s.scopeRecentShown(['group:acme-product', 'gone', 'demo', 'acme-web'], 'group:acme-product', projects), ['demo', 'acme-web']);
  assert.deepEqual(s.scopeRecentShown(['demo', 'group:acme-product'], 'group:acme-product', projects, 1), ['demo'], 'swap back to the previous pick');
  assert.deepEqual(s.scopeRecentShown(['demo'], '', projects), ['demo'], 'from all projects, the last pick');
  assert.deepEqual(s.scopeRecentShown([], 'demo', projects), []);
});

test('mute: the picker bell, the alert guard and the server callers', async () => {
  const page = await pageText();
  const m = new Function(pageBlock(page, '// --- project scope ---', '// --- end project scope ---') +
    'return { muteNames, scopeMuted, alertMuted, applyMuteLocal };')();
  const projects = [{ name: 'acme-web', group: 'acme-product', client: 'Example Co', mute: true }, { name: 'demo', client: 'Example Co' },
    { name: 'acme-api', group: 'acme-product', client: 'Example Co' }];
  assert.deepEqual(m.muteNames('', projects), [], 'All projects has no bell');
  assert.deepEqual(m.muteNames('group:acme-product', projects), ['acme-web', 'acme-api']);
  assert.deepEqual(m.muteNames('demo', projects), ['demo']);
  assert.deepEqual(m.muteNames('gone', projects), []);
  assert.equal(m.scopeMuted('acme-web', projects), true);
  assert.equal(m.scopeMuted('demo', projects), false);
  assert.equal(m.scopeMuted('group:acme-product', projects), false, 'one repo of the group is not muted');
  const allMuted = projects.map((p) => (p.name === 'acme-api' ? { ...p, mute: true } : p));
  assert.equal(m.scopeMuted('group:acme-product', allMuted), true);
  assert.equal(m.scopeMuted('', allMuted), false);
  assert.equal(m.scopeMuted('gone', allMuted), false);

  // the alert guard: the item's project, or the project in the key when the item left the lists
  assert.equal(m.alertMuted({ project: 'acme-web' }, 'acme-web/p1', projects), true);
  assert.equal(m.alertMuted({ project: 'demo' }, 'demo/p2', projects), false);
  assert.equal(m.alertMuted(null, 'acme-web/p1', projects), true, 'a gone item: the project from the key');
  assert.equal(m.alertMuted(null, 'demo/p2', projects), false);
  assert.equal(m.alertMuted(null, 'nokey', projects), false);
  // the alertUser() guard comes right after the await, so a mute that lands while it waits counts
  assert.match(pageBlock(page, 'async function alertUser(', '\n}\n'),
    /if \(!await ringsHere\(key\)\) return;\n\s*(\/\/[^\n]*\n\s*)*if \(alertMuted\(find\(key\), key, state\)\) return;/);

  // a state answer that started before a bell save does not bring back the old value, for 15 s at most
  const fresh = () => [{ name: 'acme-web', mute: true }, { name: 'demo' }, { name: 'acme-api' }];
  let st = fresh(), local = { 'acme-web': { on: false, at: 1000 }, demo: { on: true, at: 1000 } };
  m.applyMuteLocal(st, local, 5000);
  assert.equal('mute' in st[0], false, 'the unmute of acme-web wins over the old answer');
  assert.equal(st[1].mute, true, 'the mute of demo wins over the old answer');
  assert.deepEqual(Object.keys(local).sort(), ['acme-web', 'demo'], 'kept while the server does not agree');
  st = [{ name: 'acme-web' }, { name: 'demo', mute: true }, { name: 'acme-api' }];
  m.applyMuteLocal(st, local, 6000);
  assert.deepEqual(local, {}, 'dropped once the server agrees');
  st = fresh(); local = { 'acme-web': { on: false, at: 1000 }, gone: { on: true, at: 1000 } };
  m.applyMuteLocal(st, local, 16001);
  assert.equal(st[0].mute, true, 'after 15 s the server value stays');
  assert.deepEqual(local, {}, 'an old save and a gone project are dropped');
  const ro = pageBlock(page, 'async function refreshOnce(', '\n}\n');
  assert.match(ro, /state = next;\n\s*(\/\/[^\n]*\n\s*)*applyMuteLocal\(state, muteLocal, Date\.now\(\)\);/);

  // the 🔕 of a muted project's sidebar header unmutes it, and its click does not fold the card
  const side = pageBlock(page, 'function renderList(', '\n}\n');
  assert.match(side, /sp\.mute \? '<button class="pbtn" data-unmute="/);
  assert.match(side, /querySelectorAll\('\[data-unmute\]'\)\.forEach\(\(el\) =>\n\s*el\.addEventListener\('click', \(e\) => \{\n\s*e\.stopPropagation\(\);\n\s*muteSave\(\[el\.dataset\.unmute\], false\);/);

  // muteSave(): one save at a time, the bells disabled while it runs, parts of MUTE_MAX, the state at once, an error alert
  const save = (fetchImpl) => {
    const btns = [{ disabled: false, dataset: { mute: 'group:g' }, focus() {} }, { disabled: false, dataset: { unmute: 'p0' }, focus() {} }];
    const calls = { posts: [], disabledDuring: [], alerts: [], renders: 0, timers: 0 };
    const st = Array.from({ length: 250 }, (_, i) => ({ name: 'p' + i, group: 'g' }));
    const doc = { activeElement: null, querySelectorAll: () => btns };
    const fetchStub = async (url, o) => {
      calls.disabledDuring.push(btns.every((b) => b.disabled));
      calls.posts.push(JSON.parse(o.body));
      return fetchImpl(calls.posts.length);
    };
    const f = new Function('document', 'fetch', 'answer', 'state', 'selectionLive', 'renderList', 'byId', 'drawScopeMenu', 'alert', 'refresh', 'setTimeout',
      pageBlock(page, 'const MUTE_MAX = ', '// drag a project header') + 'return { muteSave, local: () => muteLocal };')(
      doc, fetchStub, async (r) => r, st, () => false, () => { calls.renders++; }, () => ({ matches: () => false }), () => {},
      (t) => calls.alerts.push(t), () => {}, () => { calls.timers++; });
    return { f, calls, btns, st };
  };
  const ok = save(async () => ({ ok: true }));
  const first = ok.f.muteSave(ok.st.map((s) => s.name), true);
  await ok.f.muteSave(['p0'], false);   // a second click while the first save runs does nothing
  await first;
  assert.deepEqual(ok.calls.posts.map((b) => [b.projects.length, b.mute]), [[100, true], [100, true], [50, true]], 'parts of 100, one save only');
  assert.deepEqual(ok.calls.disabledDuring, [true, true, true], 'every bell and 🔕 is disabled while it saves');
  assert.ok(ok.btns.every((b) => !b.disabled), 'enabled again after the save');
  assert.ok(ok.st.every((s) => s.mute === true), 'the page state changes at once');
  assert.equal(Object.keys(ok.f.local()).length, 250);
  assert.equal(ok.calls.renders, 1);
  assert.equal(ok.calls.timers, 1, 'a refresh is asked for');
  assert.deepEqual(ok.calls.alerts, []);
  const bad = save(async (n) => { if (n === 2) throw new Error('Failed to fetch'); return { ok: true }; });
  await bad.f.muteSave(bad.st.map((s) => s.name), true);
  assert.equal(bad.calls.posts.length, 2, 'no part after a failed part');
  assert.deepEqual(bad.calls.alerts, ['⚠️ Cannot save the mute: Failed to fetch']);
  assert.equal(bad.st.filter((s) => s.mute === true).length, 100, 'only the saved part shows as muted');
  assert.ok(bad.btns.every((b) => !b.disabled), 'enabled again after an error');
  const refused = save(async () => ({ error: 'bad mute' }));
  await refused.f.muteSave(['p0'], true);
  assert.deepEqual(refused.calls.alerts, ['⚠️ bad mute']);
  assert.equal(refused.st[0].mute, undefined, 'a refused save changes nothing');
  // the bell of each row, and its click branch before the row pick
  const dm = pageBlock(page, 'function drawScopeMenu(', '\n}\n');
  assert.ok(dm.includes('data-mute=') && dm.includes('scopeMuted(r.value, state)'));
  const click = pageBlock(page, "byId('scopemenu').addEventListener('click'", '\n});');
  const bell = click.indexOf("closest('[data-mute]')"), row = click.indexOf("closest('[data-scope]')");
  assert.ok(bell >= 0 && row > bell, 'the bell branch comes first');
  // the arrow keys from a focused bell start at the bell's own row, not at the top of the list
  const keys = pageBlock(page, "byId('scopemenu').addEventListener('keydown'", '\n});');
  assert.match(keys, /rows\.indexOf\(act && act\.matches\('\[data-mute\]'\) \? act\.closest\('\.scopeline'\)\?\.querySelector\('\[data-scope\]'\) : act\)/);

  // every server notification passes the project, so the mute guard sees it
  const server = readFileSync(SCRIPT, 'utf8');
  // a group larger than the server limit is saved in parts of the same size
  assert.match(server, /names\.length <= MUTE_MAX/, 'the /api/mute handler uses MUTE_MAX');
  const limit = /const MUTE_MAX = (\d+);/.exec(server);
  assert.ok(limit, 'the server names its /api/mute limit');
  assert.match(page, new RegExp('const MUTE_MAX = ' + limit[1] + ';'), 'the page batch size is the server limit');
  assert.match(pageBlock(page, 'async function muteSave(', '\n}\n'), /names\.slice\(i, i \+ MUTE_MAX\)/);
  // the route modules of routes/ send notifications too (the fleet notice): the guard reads them with the server
  const routesDir = path.join(path.dirname(SCRIPT), 'routes');
  const callers = [server, ...readdirSync(routesDir).filter((f) => f.endsWith('.mjs')).map((f) => readFileSync(path.join(routesDir, f), 'utf8'))].join('\n');
  assert.ok(callers.match(/notifyMac\(/g).length >= 3);
  assert.doesNotMatch(callers, /notifyMac\((?!proj, |voice, )/);
  assert.ok(server.includes('const mutedNow = (name) =>'));
});

test('the Scout and Fleet code lives in routes/: server.mjs only spreads their rows into ROUTES', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const scoutStatus\b/);
  assert.doesNotMatch(server, /const fleetTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/scout/);
  assert.doesNotMatch(server, /path: '\/api\/fleet'/);
  assert.ok(server.includes('...scout.routes'));
  assert.ok(server.includes('...fleet.routes'));
});

test('the sprints code lives in routes/sprints.mjs: server.mjs spreads its rows and calls it through the module object', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const loadSprints\b/);
  assert.doesNotMatch(server, /const sprintTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/sprint/);
  // a call left at one of the six outside call sites would fail only at request or watcher time
  assert.doesNotMatch(server, /\b(loadSprints|activeSprints|sprintTick|sprintsState)\(/);
  for (const s of ['...sprints.routes', 'sprints.tick(', 'sprints.state(', 'sprints.load(', 'sprints.active(']) assert.ok(server.includes(s), s);
});

test('CTX names every key that the route modules need, and a missing key stops the server at startup', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  const m = /const CTX = Object\.freeze\(\{([^}]*)\}\);/.exec(server);
  assert.ok(m, 'server.mjs builds CTX with Object.freeze({ … })');
  // a key with a value (`sprintsLoad: (group) => …`) counts by its name
  const keys = m[1].split(',').map((k) => k.split(':')[0].trim()).filter(Boolean);
  assert.deepEqual([...SCOUT_NEEDS, ...FLEET_NEEDS, ...SPRINTS_NEEDS, ...GITHUB_NEEDS, ...LAUNCH_NEEDS, ...FAST_LANE_NEEDS].filter((k) => !keys.includes(k)), []);
  // the check runs before the modules are built, and it exits
  assert.ok(server.includes("contextProblems(CTX, SCOUT_NEEDS, 'scout')"), 'the check reads SCOUT_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, FLEET_NEEDS, 'fleet')"), 'the check reads FLEET_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, SPRINTS_NEEDS, 'sprints')"), 'the check reads SPRINTS_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, GITHUB_NEEDS, 'github')"), 'the check reads GITHUB_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, LAUNCH_NEEDS, 'launch')"), 'the check reads LAUNCH_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, FAST_LANE_NEEDS, 'fast-lane')"), 'the check reads FAST_LANE_NEEDS');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const fastLane = fastLaneRoutes(CTX);'));
  assert.ok(server.includes('...fastLane.routes,'), 'the fast-lane row is in ROUTES');
  assert.ok(server.includes("if (ctxErrs.length) { console.error('Bad server context:\\n' + ctxErrs.join('\\n')); process.exit(1); }"),
    'a missing key prints "Bad server context" and exits with code 1');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const scout = scoutRoutes(CTX);'));
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const launch = launchRoutes(CTX);'));
});

test('project scope on the page: Stats keeps a pick, a hidden preview tab stays, the queue names hidden plans', async () => {
  const page = await pageText();
  const scope = new Function(pageBlock(page, '// --- project scope ---', '// --- end project scope ---') + 'return scopeHas;')();
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  // a pick made on Stats goes into the Dashboard query that Ship opens again, and drops a waiting plan outside the pick
  const set = fn('scopeSet');
  assert.match(set, /if \(pageNow === 'insights'\) \{[\s\S]*q\.set\('proj', scopeToUrl\(v\)\);[\s\S]*q\.delete\(k\);[\s\S]*dashSearch = '\?' \+ q;/);
  assert.match(fn('setProjScope'), /if \(v\.startsWith\('group:'\) && !boardOn && pageNow !== 'insights'\) return showChecklist/, 'a group pick on Stats stays on Stats');
  assert.match(fn('renderDetail'), /if \(look && pv && !scopeHas\(projScope, pv\.project, state\)\) previewTab = null;\n\s*if \(look\) \(\{ tabs: sessionTabs, preview: previewTab \} = tabsPreview/, 'a hidden preview tab is kept, not replaced');
  // a state load that leaves the open plan outside the pick (its project left the group) switches the pick to the plan
  assert.match(pageBlock(page, 'async function refreshOnce(', '\n}\n'), /if \(sp && !scopeHas\(projScope, sp\.name, state\)\) \{ projScope = scopeFor\(projScope, sp\.name, state\); saveScope\(\); \}/);
  // the narrow checklist (the drawer) also clears the closed plan's view, chat and header switch
  assert.match(fn('showChecklist'), /renderChecklist\(true\);\n[^\n]*\n\s*markDetailProject\(null\); syncChat\(null\); drawHdTabs\(null\);[\s\S]*byId\('detail'\)\.innerHTML = '<span class="dim">Select a plan on the left\.<\/span>';\n\s*syncUrl\(\);\n\s*return;/);
  // the queue count: run queuedLabel with made-up plans
  const queuedLabel = new Function('picked', 'find', 'scopeHas', 'projScope', 'state', fn('queuedLabel') + '\n}\nreturn queuedLabel();');
  const projects = [{ name: 'acme-web' }, { name: 'demo' }];
  const find = (k) => ({ project: k.split('/')[0] });
  assert.equal(queuedLabel(new Set(['acme-web/a', 'acme-web/b', 'demo/c']), find, scope, 'demo', projects), '3 queued (2 in other projects)');
  assert.equal(queuedLabel(new Set(['demo/c']), find, scope, 'demo', projects), '1 queued');
  assert.equal(queuedLabel(new Set(['acme-web/a']), find, scope, '', projects), '1 queued', 'all projects hide nothing');
  assert.match(page, /<span class="dim" id="bqcount">' \+ esc\(queuedLabel\(\)\) \+ '<\/span>/, 'the Board toolbar uses the same count');
  // the picker label names the project, not only its short tag
  assert.match(fn('drawScopeBtn'), /: projPill\(s\) \+ ' ' \+ esc\(s\);/);
  // an open picker list follows the state, and its redraw keeps the focused row
  assert.match(page, /if \(byId\('scopemenu'\)\.matches\(':popover-open'\)\) drawScopeMenu\(\);/);
  assert.match(fn('drawScopeMenu'), /const had = [^\n]*\n[^\n]*list\.innerHTML = [^\n]*\n\s*if \(had != null\)[^\n]*\.focus\(\);/);
  // a ?checklist= link acts once: it leaves the URL before the pick is set, so a reload keeps a later pick
  const ck = pageBlock(page, 'const checkWhenPainted = () => {', '\n    };');
  assert.ok(ck.indexOf("u.delete('checklist')") >= 0 && ck.indexOf('history.replaceState') < ck.indexOf("scopeSet('group:' + ckq)"));
  // the checklist has no Questions fold: a "PO answered" notification opens the answer on GitHub
  assert.ok(!ck.includes("u.get('q')") && !page.includes("ckFolds.set('questions'"));
});

test('project scope wiring: each view checks the pick where it draws, and the URL and the checklist follow it', async () => {
  const page = await pageText();
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  // sidebar: plans, archived matches, worktrees (all only for revealInSide) and the project heads
  assert.match(fn('visiblePlans'), /&& scopeHas\(projScope, p\.project, state\)\);/);
  assert.match(fn('archivedMatches'), /&& scopeHas\(projScope, p\.project, state\)\)/);
  assert.match(fn('visibleWts'), /\(all \|\| scopeHas\(projScope, w\.project, state\)\)/);
  assert.match(fn('revealInSide'), /visibleWts\(true\)/, 'an alert of another project keeps the search box');
  const list = fn('renderList');
  assert.match(list, /const shownProjs = state\.filter\(\(s\) => scopeHas\(projScope, s\.name, state\) &&/);
  // run strip and header counters count the pick; the tab icon counts every project
  assert.match(list, /setMood\(\{ live: plans\.filter\(\(p\) => p\.live\)\.length, inflight: plans\.filter\(isInflight\)\.length,\n\s*bad: plans\.filter\(isBad\)\.length, ready: plans\.filter\(isReady\)\.length \}\);/);
  assert.match(list, /const inPick = plans\.filter\(\(p\) => scopeHas\(projScope, p\.project, state\)\);\n\s*const live = inPick\.filter/);
  assert.match(list, /const ready = inPick\.filter\(isReady\);/);
  assert.match(list, /const ckOn = !selected && !boardOn \? \(projScope\.startsWith\('group:'\) \? projScope\.slice\(6\) : projScope \? null : ckPick\(ckGroups\(state\)\)\) : null;/);
  // tabs: only the pick's tabs get a number; "+N other" shows also when every open tab is hidden
  assert.match(page, /const shownTabs = \(\) => tabsShown\(sessionTabs, \(k\) => !!find\(k\) && scopeHas\(projScope, find\(k\)\.project, state\)\);/);
  const tabs = fn('drawSessionTabs');
  assert.match(tabs, /S\.hidden = !list\.length && !hidden\.length;/);
  assert.match(tabs, /addEventListener\('click', \(\) => setProjScope\(''\)\)/);
  // Board: the cards of the pick
  assert.match(fn('renderBoard'), /const base = plans\.filter\(\(p\) => scopeHas\(projScope, p\.project, state\) && shownArch\(p\)/);
  assert.match(fn('boardWithTag'), /scopeSet\(''\);\n\s*closeLog\(\); openBoard\(\);/, 'every proposal: all projects');
  // open plan: the same key never switches the pick (scopeKey), a new key outside the pick does
  assert.match(fn('renderDetail'), /const sw = p \? scopeOpenSwitch\(projScope, scopeKey, p\.key, p\.project, state\) : null;\n\s*scopeKey = p \? p\.key : null;/);
  // URL: proj is always written; an owner pick pushes, a following pick replaces, a start link replaces everything
  const sync = fn('syncUrl');
  assert.match(sync, /proj: scopeToUrl\(projScope\) \};/);
  assert.match(sync, /same\('view'\) && same\('proj'\)\) return;/);
  assert.match(sync, /\|\| \(pickPush && !same\('proj'\)\);/);
  assert.match(sync, /push && !replaceAll \? history\.pushState/);
  assert.match(fn('readUrl'), /projScope = scopeFromUrl\(q\.get\('proj'\), projScope, atStart\);/);
  // a state load drops a pick that is gone
  assert.match(pageBlock(page, 'async function refreshOnce(', '\n}\n'), /const sv = scopeValid\(projScope, state\);\n\s*if \(sv !== projScope\) \{ projScope = sv; saveScope\(\); \}/);
  // owner pick: a history entry; an open plan outside the pick closes (Board: the panel; else the first tab of the pick)
  const set = fn('setProjScope');
  assert.match(set, /^function setProjScope\(v\) \{\n  scopePush = true;/);
  assert.match(set, /selected = boardOn \? null : tabsShown\(sessionTabs, \(k\) => !!find\(k\) && scopeHas\(v, find\(k\)\.project, state\)\)\[0\] \|\| null;/);
  // checklist: the pick's own group first, and a single-project or other-group pick becomes the shown group
  const ck = fn('showChecklist');
  assert.match(ck, /const g = groups\.includes\(group\) \? group : groups\.includes\(own\) \? own : ckPick\(groups\);/);
  assert.match(ck, /if \(g && projScope && projScope !== 'group:' \+ g\) scopeSet\('group:' \+ g\);/);
  // empty area: a single-project pick shows no checklist, a group pick shows its own
  const empty = fn('renderEmptyDetail');
  assert.match(empty, /if \(pickGroup\) checkGroup = pickGroup;\n\s*const checklist = !boardOn && ckGroups\(state\)\.length && \(!projScope \|\| pickGroup\);/);
  assert.match(empty, /\n\s*if \(checklist\) \{/);
  assert.match(fn('drawHdTabs'), /: '<div class="prtabs off" title="No plan open"><button disabled>Plan<\/button><button disabled>Files<\/button><\/div>';/, 'no plan: the switch shows greyed');
  // ?checklist= start link: only a group that exists, and no new history entry
  assert.match(page, /urlReplaceNext = true;\n\s*if \(ckGroups\(state\)\.includes\(ckq\)\) scopeSet\('group:' \+ ckq\);/);
  // ⚡: a project pick asks for its own batch; ⚡ All stays busy until its own request ends
  assert.match(page, /if \(projScope && !projScope\.startsWith\('group:'\)\) openLanes\(projScope\);\n\s*else if \(!lanesAllBusy\) openLanes\('\*'\);/);
  assert.match(fn('openLanes'), /if \(scope === '\*'\) \{ lanesAllBusy = true; drawScopeBtn\(\); \}/);
  assert.match(fn('openLanes'), /finally \{ if \(scope === '\*'\) lanesAllBusy = false; drawScopeBtn\(\); \}/);
  // Esc with the picker open closes only the picker
  assert.match(page, /if \(byId\('scopemenu'\)\.matches\(':popover-open'\)\) return;/);
});

test('the Board filters load drops the old project filter', async () => {
  const page = await pageText();
  const m = /^function boardFLoad\(text\) \{[\s\S]*?\n\}$/m.exec(page);
  assert.ok(m, 'the page has boardFLoad');
  const boardFLoad = new Function(m[0] + '\nreturn boardFLoad;')();
  assert.deepEqual(boardFLoad('{"project":"p:demo","tag":"security","archived":true}'), { tag: 'security', archived: true });
  for (const bad of ['nope', 'null', '{"tag":3,"archived":"yes"}', '[]'])
    assert.deepEqual(boardFLoad(bad), { tag: '', archived: false }, bad);
});

test('the run strip shows bootstrap upgrade runs: running, failed or waiting on you (upgradeStripOf)', async () => {
  const page = await pageText();
  const m = /^function upgradeStripOf\(sp\) \{[\s\S]*?\n\}$/m.exec(page);
  assert.ok(m, 'the page has upgradeStripOf');
  const of = new Function(m[0] + '\nreturn upgradeStripOf;')();
  const h = 'aaaaaaaaaaaaaaaa', pr = { number: 7, url: 'https://github.test/x/pull/7' };
  assert.equal(of({ bootstrap: 'outdated' }), null);
  assert.equal(of({ bootstrapRun: { state: 'running', step: 'render' } }).group, 'live', 'running shows also when up to date');
  assert.equal(of({ bootstrap: 'outdated', bootstrapRun: { state: 'failed', error: 'boom' } }).group, 'bad');
  assert.equal(of({ bootstrap: null, bootstrapRun: { state: 'failed' } }), null, 'an old failed run of an up-to-date project hides');
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } }).group, 'ok');
  assert.match(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'MERGED' } }).sub, /pull/);
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'CLOSED' } }), null);
  // an open PR of older templates is STALE in the bad group (a new run closes it)
  const nh = 'b'.repeat(16);
  const stale = of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } });
  assert.equal(stale.group, 'bad');
  assert.equal(stale.stale, true);
  assert.match(stale.sub, /^STALE — the templates or the answers changed since PR #7\./);
  for (const prState of ['CLOSED', 'MERGED', undefined])
    assert.equal(of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', hash: h, pr, prState } }), null, 'older PR ' + prState);
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: null, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } }), null,
    'a missing current hash is never STALE');
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', pr, prState: 'OPEN' } }), null,
    'a run with no hash is never STALE');
  // the stale row shows its PR chip, like an ok row
  assert.match(page, /\(pr && \(u\.group === 'ok' \|\| u\.stale\) \? prNumChip\(pr\) : ''\)/);
  // renderList adds the upgrade rows to the groups of the pick
  assert.match(page, /stripGroup\('', '● Running now', sLive, [^\n]*, uLive\)/);
  assert.match(page, /stripGroup\('bc', '✕ Stopped, blocked or failed', sBad, doneRow\('bad'\), uBad\)/);
  assert.match(page, /stripGroup\('okc', '✓ Waiting on you', sReady, doneRow\('ok'\), uReady\)/);
  assert.match(page, /const ups = state\.filter\(\(s\) => scopeHas\(projScope, s\.name, state\)\)/);
});

test('the header switch starts at the plan list\'s right edge and keeps its x in Files changed', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  const css = readFileSync(path.join(dir, 'app.css'), 'utf8'), js = readFileSync(path.join(dir, 'app.js'), 'utf8');
  assert.match(css, /\.mainhd \.hdl \{[^}]*width:max-content;/, 'the group fits its content');
  // alignHeaderSwitch with made-up boxes: the switch (group right edge + gap) lands on the plan list's right edge
  const src = pageBlock(js, 'function alignHeaderSwitch(', '\n}\n') + '\n}\nreturn alignHeaderSwitch;';
  const run = (hdlLeft, sideRight, sideW, winW, review = false) => {
    const hdl = { style: { minWidth: review ? '382px' : '' }, parentElement: {}, getBoundingClientRect: () => ({ left: hdlLeft }) };
    const side = { offsetWidth: sideW, getBoundingClientRect: () => ({ right: sideRight }) };
    const document = { body: { classList: { contains: (c) => c === 'review' && review } }, querySelector: (q) => (q === 'aside' ? side : hdl) };
    new Function('document', 'getComputedStyle', 'window', src)(document, () => ({ columnGap: '10px' }), { innerWidth: winW })();
    return hdl.style.minWidth;
  };
  assert.equal(run(14, 406, 400, 1400), '382px', 'browser: 14px header padding');
  assert.equal(run(80, 406, 400, 1400), '316px', 'Shipyard: 80px room for the window buttons');
  assert.equal(run(14, 406, 0, 1400), '', 'plan list hidden (Board): the group fits its content');
  assert.equal(run(14, 406, 400, 500), '', 'narrow window: the header wraps');
  assert.equal(run(500, 406, 400, 1400), '', 'no room: the group fits its content');
  assert.match(css, /#dashCodeBtn \{ background:transparent; border-color:transparent; \}/, 'Code has no fill');
  assert.equal(run(14, 406, 0, 1400, true), '382px', 'Files changed with no edge measured yet: the width stays');
  // one page: Plan measures the edge, then Files changed hides the plan list and the header padding changes
  const box = { left: 80, review: false, sideW: 400, winW: 1400 };
  const hdl = { style: { minWidth: '' }, parentElement: {}, getBoundingClientRect: () => ({ left: box.left }) };
  const side = { get offsetWidth() { return box.sideW; }, getBoundingClientRect: () => ({ right: box.sideW ? 406 : 0 }) };
  const doc = { body: { classList: { contains: (c) => c === 'review' && box.review } }, querySelector: (q) => (q === 'aside' ? side : hdl) };
  const win = { get innerWidth() { return box.winW; } };
  const align = new Function('document', 'getComputedStyle', 'window', src)(doc, () => ({ columnGap: '10px' }), win);
  align();
  assert.equal(hdl.style.minWidth, '316px', 'Shipyard Plan: 80px room for the window buttons');
  Object.assign(box, { review: true, sideW: 0 });
  align();
  assert.equal(hdl.style.minWidth, '316px', 'Files changed hides the plan list: the switch keeps its x');
  box.left = 14;
  align();
  assert.equal(hdl.style.minWidth, '382px', 'Files changed, full screen (14px padding): the switch still ends at the old plan list edge');
  box.winW = 500;
  align();
  assert.equal(hdl.style.minWidth, '', 'Files changed, narrow window: the header wraps');
  Object.assign(box, { review: false, sideW: 400, winW: 1400, left: 80 });
  align();
  assert.equal(hdl.style.minWidth, '316px', 'back to Plan: measured again');
  // Files changed keeps the main header (switch, usage) and its bar has no second switch
  assert.ok(!/body\.review > header/.test(css), 'the header stays in Files changed');
  assert.ok(!/class="rsw"/.test(js), 'the Files bar has no switch of its own');
  assert.match(js, /drawHdTabs\(p, tab\);/, 'the header switch shows the open tab');
  assert.match(js, /prTabs\(p, tab === 'files' \? 'files' : 'plan', 'hd'\)/);
  // the branch status line sits right above the chat box, under the waits
  const bind = pageBlock(js, 'function chatBind(', '\n}\n');
  assert.ok(bind.indexOf('id="cwaits"') < bind.indexOf('id="csyncl"') && bind.indexOf('id="csyncl"') < bind.indexOf('class="cbox"'), 'sync line above the box');
});

test('the header has the project picker between Code and the switch, the title is Shipyard, Code is an icon', async () => {
  const page = await pageText();
  assert.match(page, /<title>Shipyard<\/title>/);
  const hdl = pageBlock(page, '<div class="hdl">', '<div id="hdtabs">');
  assert.ok(hdl.indexOf('id="dashCodeBtn"') >= 0 && hdl.indexOf('id="dashCodeBtn"') < hdl.indexOf('id="scopeBtn"'), 'the picker comes after Code, inside .hdl');
  assert.match(hdl, /<button id="dashCodeBtn" class="hdbtn" title="[^"]+" aria-label="Open this dashboard's code in VS Code"><svg [^]*?<\/svg><\/button>/, 'Code is an icon only');
  assert.match(page, /<div id="scopemenu" class="hdmenu scopemenu" popover/);
  assert.match(page, /<h1 id="onbtitle"[^>]*>Shipyard<\/h1>/);
  assert.doesNotMatch(page, /id="bfProj"/, 'the Board has no Project dropdown');
  assert.match(page, /baseTitle = 'Shipyard'/);
});

test('the palette finds actions and plans, open tabs first, archived last, at most 50 plans', async () => {
  const page = await pageText();
  const match = new Function('const projLook = () => ({ short: "" });\n' +
    pageBlock(page, 'const squash =', 'function visiblePlans() {') +
    pageBlock(page, '// --- command palette ---', '// --- end palette match ---') + 'return paletteMatch;')();
  const plan = (slug, more = {}) => ({ key: 'demo/' + slug, file: slug + '.md', title: 'Plan ' + slug, project: 'demo',
    client: 'Example Co', slug, tags: [], archived: false, ...more });
  const plans = [
    plan('20260101-000000-alpha'),
    plan('20260101-000001-beta', { pr: { number: 12, title: 'Fix login', url: 'https://github.com/example/demo/pull/12' } }),
    plan('20250101-000000-old-alpha', { archived: true }),
    plan('20250601-000000-newer-alpha', { archived: true }),
    plan('20260101-000002-gamma'),
    { key: 'demo/wt.side-fix', kind: 'wt', file: 'side-fix', title: 'side branch', project: 'demo', client: 'Example Co',
      slug: 'wt.side-fix', branch: 'claude/quick-patch', tags: [], pr: null },
  ];
  const actions = [{ id: 'board', label: 'Board' }, { id: 'scout', label: 'Scout' }, { id: 'theme', label: 'Theme light/dark' }];
  const keys = (rows) => rows.map((r) => r.kind === 'plan' ? r.key : '!' + r.id);

  assert.deepEqual(keys(match('boa', plans, actions, [])), ['!board']);
  assert.deepEqual(keys(match('gamma', plans, actions, [])), ['demo/20260101-000002-gamma']);
  assert.deepEqual(keys(match('#12', plans, actions, [])), ['demo/20260101-000001-beta']);
  // a typed PR number puts that PR first, before an open tab and before a file name with the same digits
  const nums = [plan('20260101-000012-twelve'), ...plans];
  assert.deepEqual(keys(match('12', nums, actions, ['demo/20260101-000012-twelve'])), ['demo/20260101-000001-beta', 'demo/20260101-000012-twelve']);
  assert.deepEqual(keys(match('pr 12', nums, actions, [])), ['demo/20260101-000001-beta']);
  // a pasted PR link finds exactly that PR: not #120, not the same number in another repo
  const more = [...plans, plan('20260101-000003-delta', { pr: { number: 120, title: 'Other', url: 'https://github.com/example/demo/pull/120' } })];
  assert.deepEqual(keys(match('https://github.com/example/demo/pull/12', more, actions, [])), ['demo/20260101-000001-beta']);
  assert.deepEqual(keys(match('https://github.com/example/demo/pull/12/files#diff-1', more, actions, [])), ['demo/20260101-000001-beta']);
  assert.deepEqual(keys(match('https://github.com/example/other/pull/12', more, actions, [])), []);
  // "demo" is only in the project name: every item matches, not archived first (list order), then archived newest first
  assert.deepEqual(keys(match('demo', plans, actions, [])), ['demo/20260101-000000-alpha', 'demo/20260101-000001-beta',
    'demo/20260101-000002-gamma', 'demo/wt.side-fix', 'demo/20250601-000000-newer-alpha', 'demo/20250101-000000-old-alpha'],
  'a plan matches by its project');
  assert.deepEqual(keys(match('side fix', plans, actions, [])), ['demo/wt.side-fix'], 'a worktree item matches by its file');
  assert.deepEqual(keys(match('quick patch', plans, actions, [])), ['demo/wt.side-fix'], 'a worktree item matches by its branch');
  // open tabs first, then not archived, then archived newest first
  assert.deepEqual(keys(match('alpha', plans, actions, ['demo/20250101-000000-old-alpha'])),
    ['demo/20250101-000000-old-alpha', 'demo/20260101-000000-alpha']
      .concat(['demo/20250601-000000-newer-alpha']));
  assert.deepEqual(keys(match('alpha', plans, actions, [])),
    ['demo/20260101-000000-alpha', 'demo/20250601-000000-newer-alpha', 'demo/20250101-000000-old-alpha']);
  // an empty query: the open tabs in tab order (a stale key is skipped), then every action
  assert.deepEqual(keys(match('', plans, actions, ['demo/20260101-000002-gamma', 'demo/gone', 'demo/20260101-000000-alpha'])),
    ['demo/20260101-000002-gamma', 'demo/20260101-000000-alpha', '!board', '!scout', '!theme']);
  const sixty = Array.from({ length: 60 }, (_, i) => plan('20260201-0000' + String(i).padStart(2, '0') + '-p'));
  const rows = match('', sixty, actions, sixty.map((p) => p.key));
  assert.equal(rows.filter((r) => r.kind === 'plan').length, 50);
  assert.equal(rows.filter((r) => r.kind === 'action').length, actions.length);
  const found = match('p', sixty, [{ id: 'prefs', label: 'Prefs' }], []);
  assert.equal(found.filter((r) => r.kind === 'plan').length, 50, 'the cap counts plan rows only');
  assert.equal(found.filter((r) => r.kind === 'action').length, 1);
});

test('the palette tells chats from plans: chat words, the 💬 Chats list and the sections', async () => {
  const page = await pageText();
  const [match, sections] = new Function('const projLook = () => ({ short: "" });\n' +
    pageBlock(page, 'const squash =', 'function visiblePlans() {') +
    pageBlock(page, '// --- command palette ---', '// --- end palette match ---') + 'return [paletteMatch, paletteSections];')();
  const plan = (slug, more = {}) => ({ key: 'demo/' + slug, file: slug + '.md', title: 'Plan ' + slug, project: 'demo',
    client: 'Example Co', slug, tags: [], archived: false, ...more });
  const chat = (stamp, more = {}) => ({ key: 'demo/chat-' + stamp, kind: 'chat', file: 'chat-' + stamp, slug: 'chat-' + stamp,
    title: 'Where do the invoice fonts come from?', type: 'ask', project: 'demo', client: 'Example Co', tags: [], archived: false, ...more });
  const items = [plan('20260101-000000-invoice-fonts'), chat('20260102-000000'), chat('20260101-000000', { type: 'plan', title: 'Plan the invoice export' }),
    chat('20251201-000000', { archived: true, title: 'Old question' }),
    { key: 'demo/wt.side-fix', kind: 'wt', file: 'side-fix', title: 'side branch', project: 'demo', client: 'Example Co', slug: 'wt.side-fix', tags: [], pr: null }];
  const keys = (rows) => rows.map((r) => r.kind === 'plan' ? r.key : '!' + r.id);
  const actions = [{ id: 'board', label: 'Board' }];
  // a chat matches the word "chat" and its type; a plan does not
  assert.deepEqual(keys(match('chat', items, actions, [])), ['demo/chat-20260102-000000', 'demo/chat-20260101-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('question', items, actions, [])), ['demo/chat-20260102-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('new plan', items, actions, [])), ['demo/chat-20260101-000000']);
  // the 💬 Chats list: an empty query gives every chat, not archived first, and no actions
  const chats = items.filter((p) => p.kind === 'chat');
  assert.deepEqual(keys(match('', chats, [], [], 'chat')), ['demo/chat-20260102-000000', 'demo/chat-20260101-000000', 'demo/chat-20251201-000000']);
  assert.deepEqual(keys(match('', chats, [], [])), [], 'without the chat mode an empty query lists only open tabs and actions');
  // the 💬 Chats list puts the latest active chat first, also when it started earlier
  const active = [chat('20260102-000000', { lastActive: '2026-01-02T10:00:00Z' }), chat('20260101-000000', { lastActive: '2026-01-05T10:00:00Z' }),
    chat('20251230-000000', { createdAt: '2026-01-03T10:00:00Z' }), chat('20251201-000000', { archived: true, lastActive: '2026-02-01T10:00:00Z' })];
  assert.deepEqual(keys(match('', active, [], [], 'chat')),
    ['demo/chat-20260101-000000', 'demo/chat-20251230-000000', 'demo/chat-20260102-000000', 'demo/chat-20251201-000000'], 'archived stays last');
  // sections: a typed query groups the rows by kind, archived last, the actions first
  const byKey = new Map(items.map((p) => [p.key, p]));
  const secs = (q, tabs) => sections(match(q, items, actions, tabs), byKey, tabs, q).map((x) => [x.title, keys(x.rows)]);
  assert.deepEqual(secs('o', ['demo/chat-20260101-000000']), [
    ['Actions', ['!board']],
    ['Open tabs', ['demo/chat-20260101-000000']],
    ['Plans', ['demo/20260101-000000-invoice-fonts']],
    ['Chats', ['demo/chat-20260102-000000']],
    ['Worktrees', ['demo/wt.side-fix']],
    ['Archived', ['demo/chat-20251201-000000']],
  ]);
  assert.deepEqual(secs('side', []), [['Worktrees', ['demo/wt.side-fix']]]);
  // an empty query: the open tabs, then the actions
  assert.deepEqual(secs('', ['demo/20260101-000000-invoice-fonts']), [['Open tabs', ['demo/20260101-000000-invoice-fonts']], ['Actions', ['!board']]]);
  // the New chat row: first in the 💬 Chats list, last after a typed query
  const withNew = (q, mode) => sections([...match(q, mode ? chats : items, mode ? [] : actions, [], mode), { kind: 'new' }], byKey, [], q).map((x) => x.title);
  assert.deepEqual(withNew('', 'chat'), ['New chat', 'Chats', 'Archived']);
  assert.deepEqual(withNew('side'), ['Worktrees', 'New chat']);
  assert.deepEqual(withNew('zzz'), ['New chat'], 'no match leaves only the New chat row');
});

test('the page has the tab strip, the palette and the window.dashboard hooks', async () => {
  const page = await pageText();
  assert.match(page, /<nav id="stabs"[^>]* hidden><\/nav>/);
  assert.match(page, /id="palette"[^>]* hidden/);
  assert.match(page, /#stabs\[hidden\], #palette\[hidden\] \{ display:none; \}/);
  // the window never scrolls sideways: each pane scrolls inside itself
  assert.match(page, /html, body \{ overflow:hidden; \}/);
  assert.ok(!/body\.review #stabs \{ display:none; \}/.test(page), 'Files changed keeps the open-plan tabs');
  const hooks = /window\.dashboard = \{([^}]*)\}/.exec(page);
  assert.ok(hooks, 'window.dashboard = { … }');
  // each hook calls its own function, and each goes through the gate that the keyboard path uses
  const body = hooks[1].replace(/\s+/g, ' ');
  for (const [name, target] of [['switchSession', 'tabHook(switchSession)'], ['nextSession', 'tabHook(nextSession)'],
    ['closeSession', 'tabHook(() => closeSession())'], ['reopenSession', 'tabHook(reopenSession)'], ['openSearch', 'searchHook'],
    ['focusChat', 'tabHook(focusChat)'], ['toggleBoard', 'tabHook(toggleBoard)'], ['openSettings', 'tabHook(() => openSettings())']])
    assert.ok(body.includes(name + ': ' + target), `${name}: ${target}`);
  // Shipyard's status poll reads appStatus with no gate: it only reads
  assert.match(body, /(?:^|,)\s*appStatus\s*(?:,|$)/);
  assert.match(page, /function appStatus\(\) \{/);
  // the Mac app's ⌘L uses the one focusChat() of the page (a second declaration would replace it); ⌘B works as the Board button
  assert.equal((page.match(/function focusChat\(/g) || []).length, 1, 'one focusChat()');
  assert.match(page, /function focusChat\(\) \{\s*syncChat\(find\(selected\)\);\s*if \(byId\('cin'\)\) byId\('cin'\)\.focus\(\);\s*\}/);
  assert.match(page, /function toggleBoard\(\) \{ byId\('boardBtn'\)\.click\(\); \}/);
  // ⌘, (and the ⚙ button) on an open settings form with unsaved edits keeps the form; the dirty check is the one "＋ Add project" uses
  assert.match(page, /async function openSettings\(\) \{\s*if \(byId\('logpane'\)\.classList\.contains\('open'\) && byId\('saveReg'\) && settingsDirty\(\)\) return;/);
  // the launch queue's "Runs at the same time" field counts as an edit too
  assert.match(page, /settingsDirty = \(\) => JSON\.stringify\(rows\) !== savedRows \|\| gateMax !== gateSaved;/);
  assert.match(page, /if \(settingsDirty\(\) && !confirm\('Leave settings without saving your changes\?'\)\) return;/);
  // the gates: tab hooks do nothing under an overlay or the open palette; the palette hook only under an overlay
  assert.match(page, /const tabHook = \(f\) => \(\.\.\.a\) => \{ if \(!keysOwned\(\) && !paletteOpen\(\)\) f\(\.\.\.a\); \};/);
  assert.match(page, /const searchHook = \(\) => \{ if \(!keysOwned\(\)\) openSearch\(\); \};/);
  // Ctrl+Tab opens the next tab and Ctrl+Shift+Tab the previous one, in the gated global key listener
  assert.match(page, /if \(e\.ctrlKey && !e\.metaKey && !e\.altKey && e\.key === 'Tab'\) \{ e\.preventDefault\(\); return tabSwStep\(e\.shiftKey\); \}/);
  assert.match(page, /if \(tabSw && e\.key === 'Control'\) tabSwEnd\(true\)/, 'letting go of Ctrl opens the highlighted tab');
  assert.match(page, /<div id="tabmenu" class="hdmenu" popover="manual" role="menu"/, 'the right-click menu of a tab: manual, so the mouse up of the right-click does not close it');
  // a tab or palette pick shows the plan in the side list, as an alert does (folded project, hiding search)
  assert.match(page, /function openSession\(key\) \{[^}]*revealInSide\(key\); renderList\(\); renderDetail\(true\); scrollToSelected\(\);/);
});

test('the page: an event message of a conductor chat gets its own colour (isEventMsg)', async () => {
  const page = await pageText();
  const pick = (re) => { const m = page.match(re); assert.ok(m, 'found ' + re); return m[0]; };
  const t = new Function(pick(/^const EVENTS_HEAD = .*$/m) + '\n' + pick(/^const isEventMsg = .*$/m) + '\nreturn { isEventMsg };')();
  const ev = batchText([{ at: Date.UTC(2026, 11, 7, 14), type: 'pr-merged', project: 'acme-api', pr: 7, title: 'Title 7' }]).text;
  assert.ok(ev.startsWith(EVENTS_HEAD), ev);
  const group = { group: 'acme', slug: 'conductor' };
  assert.equal(t.isEventMsg(group, ev), true, 'an event batch of the conductor');
  assert.equal(t.isEventMsg(group, 'You are the conductor of acme.\n\n' + ev), true, 'the intro of a fresh session with its events');
  assert.equal(t.isEventMsg(group, 'what is the status?'), false, 'a message of the owner');
  assert.equal(t.isEventMsg(group, 'look at the ' + ev), false, 'the head in the middle of a line is not an event message');
  assert.equal(t.isEventMsg({ lead: 'acme-api', slug: 'lead' }, ev), false, 'a lead chat gets no event messages');
  assert.equal(t.isEventMsg({ project: 'acme-api', slug: 'chat-1' }, ev), false);
  assert.equal(t.isEventMsg(group, undefined), false, 'a message with only images');
  assert.match(page, /\(isEventMsg\(c\.p, it\.text\) \? '<div class="amsg you event"/, 'the "you" bubble takes the event class');
});

test('the page: the new-session sheet functions (sheetProjects, newKeyOf, submitKeyOf, waitForItem)', async () => {
  const page = await pageText();
  const t = new Function(pageBlock(page, '// --- new session sheet ---', '// --- end new session sheet ---') +
    '; return { sheetProjects, newKeyOf, submitKeyOf, waitForItem };')();
  // sheetProjects: the projects of the pick (the open project first when it is in the pick), then the other projects
  const st = [{ name: 'acme-api', group: 'acme' }, { name: 'solo' }, { name: 'acme-web', group: 'acme' }];
  const has = (scope, name, projects) => !scope || scope === name || (scope.startsWith('group:') && projects.find((p) => p.name === name)?.group === scope.slice(6));
  assert.deepEqual(t.sheetProjects(st, 'group:acme', 'acme-web', has), { pick: ['acme-web', 'acme-api'], other: ['solo'] });
  assert.deepEqual(t.sheetProjects(st, 'group:acme', 'solo', has), { pick: ['acme-api', 'acme-web'], other: ['solo'] }, 'an open project outside the pick stays in other');
  assert.deepEqual(t.sheetProjects(st, '', null, has), { pick: ['acme-api', 'solo', 'acme-web'], other: [] }, 'all projects keep the state order');
  // newKeyOf: ⌃N on macOS, Alt+N elsewhere
  const k = (o) => ({ code: 'KeyN', key: 'n', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
  assert.equal(t.newKeyOf(k({ ctrlKey: true }), true), true);
  assert.equal(t.newKeyOf(k({ metaKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, shiftKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ altKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ altKey: true }), false), true);
  assert.equal(t.newKeyOf(k({ ctrlKey: true }), false), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, code: 'KeyM' }), true), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, altKey: true }), true), false, 'Ctrl+Alt+N is not ⌃N');
  assert.equal(t.newKeyOf(k({ ctrlKey: true, altKey: true }), false), false, 'Ctrl+Alt+N is not Alt+N');
  // submitKeyOf: Enter (and ⌘Enter on macOS, Ctrl+Enter elsewhere), never Shift+Enter or while an input method builds a word
  const e = (o) => ({ key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...o });
  assert.equal(t.submitKeyOf(e({ metaKey: true }), true), true);
  assert.equal(t.submitKeyOf(e({ ctrlKey: true }), true), false);
  assert.equal(t.submitKeyOf(e({ metaKey: true, isComposing: true }), true), false);
  assert.equal(t.submitKeyOf(e({ metaKey: true, shiftKey: true }), true), false);
  assert.equal(t.submitKeyOf(e({ ctrlKey: true }), false), true);
  assert.equal(t.submitKeyOf(e({ metaKey: true }), false), false);
  assert.equal(t.submitKeyOf(e({}), true), true, 'a plain Enter starts');
  assert.equal(t.submitKeyOf(e({}), false), true);
  assert.equal(t.submitKeyOf(e({ shiftKey: true }), true), false, 'Shift+Enter is a new line');
  assert.equal(t.submitKeyOf(e({ isComposing: true }), true), false);
  assert.equal(t.submitKeyOf(e({ altKey: true }), true), false);
  // waitForItem: one refresh is not trusted
  let n = 0;
  assert.equal(await t.waitForItem('demo/chat-1', async () => { n++; }, () => n >= 3, async () => {}), true);
  assert.equal(n, 3);
  n = 0;
  assert.equal(await t.waitForItem('demo/chat-1', async () => { n++; }, () => false, async () => {}), false);
  assert.equal(n, 21);
});

test('the page: the new-session sheet wiring (keys, hook, palette, project chat items and start)', async () => {
  const page = await pageText();
  const hooks = /window\.dashboard = \{([^}]*)\}/.exec(page)[1].replace(/\s+/g, ' ');
  assert.ok(hooks.includes('newSession: newHook'), 'window.dashboard.newSession');
  assert.match(page, /const newHook = \(\) => \{ if \(!keysOwned\(\)\) openNewSession\(\); \};/);
  assert.match(page, /const keysOwned = [^;]*byId\('newdlg'\)\.open/);
  assert.match(page, /const keysOwned = [^;]*byId\('boarddlg'\)\.open/, 'the board form owns the keys');
  assert.match(page, /if \(newKeyOf\(e, IS_MAC\)\) \{ e\.preventDefault\(\); return openNewSession\(\); \}/);
  assert.match(page, /const PALETTE_ACTIONS = \[\s*\{ id: 'new', /);
  assert.match(page, /const find = [^;]*pcs\.find\(/);
  assert.match(page, /const hasChat = [^;]*p\.kind === 'chat'/);
  assert.match(page, /if \(p\.kind === 'chat'\) \{ lastPrDraw = null; return renderProjectChatDetail\(p\); \}/);
  assert.match(page, /const items = onlyChats \? pcs : \[\.\.\.pcs, \.\.\.plans, \.\.\.wts\];/);
  assert.match(page, /const rows = paletteMatch\(inp\.value\.toLowerCase\(\), items, acts, tabs, paletteMode\);[\s\S]*?paletteSections\(rows, /);
  // the 💬 Chats header button opens the palette with only the chats
  assert.match(page, /<button id="chatsBtn" class="hdbtn"[^>]*aria-label="All chats">💬<span id="chatsN"/);
  assert.match(page, /byId\('chatsBtn'\)\.addEventListener\('click', \(\) => openSearch\('chat'\)\);/);
  assert.match(page, /\{ id: 'chats', label: 'Chats: show all', run: \(\) => openSearch\('chat'\) \}/);
  assert.match(page, /const acts = onlyChats \? \[\] :/);
  // every palette row starts with its kind
  assert.match(page, /return '<span class="palk">' \+ kindName\(p\) \+ '<\/span><div class="palp">/);
  assert.match(page, /function checkAlerts\(\) \{[^}]*for \(const p of \[\.\.\.plans, \.\.\.pcs\]\)/);
  // archived project chats are only in the 💬 list, not in the sidebar's 📦 Archived
  assert.match(page, /return \[\.\.\.plans, \.\.\.ups\]\.filter\(\(p\) => p\.archived/);
  // the start: no mode in the body, one start at a time, the dialog emptied, the item waited for before it opens
  const start = page.slice(page.indexOf('async function sheetStart('), page.indexOf('async function sheetLaunch('));
  assert.match(start, /if \(sheetBusy\) return;/);
  // a start that answers after the sheet was closed and opened again does not close or empty the new sheet
  assert.match(page, /if \(!D\.open\) \{ sheetDraft = \{ text: '', proj: '', imgs: \[\] \}; sheetGen\+\+; if \(text\) sheetDraft\.text = text; \}/);
  assert.match(start, /gen = sheetGen;/);
  assert.ok(start.indexOf('if (!same) { refresh(); return; }') >= 0 && start.indexOf('if (!same) { refresh(); return; }') < start.indexOf("D.close(); D.innerHTML = '';"),
    'a stale start returns before it closes and empties the sheet');
  assert.match(start, /post\('\/api\/project-chat', \{ project, type, text, images, mode: chatMode, model: chatModel \|\| 'default' \}\)/, 'a project chat starts in the mode the page last used');
  assert.match(start, /D\.close\(\); D\.innerHTML = '';/);
  assert.ok(start.indexOf('await waitForItem(key, refresh, find,') >= 0 && start.indexOf('await waitForItem(key, refresh, find,') < start.indexOf('openSession(key)'));
  // the textarea has its own key listener: the global one returns while the sheet owns the keys
  assert.match(page, /ta\.addEventListener\('keydown', \(e\) => \{ if \(submitKeyOf\(e, IS_MAC\)\) \{ e\.preventDefault\(\); sheetStart\(pick\); \} \}\);/);
  // the sheet offers only Ask and New plan: a ready plan launches from the board or the plan view
  assert.match(page, /const NEW_CHOICES = \[\['ask', 'Ask about the project'\], \['plan', 'New plan'\]\];/);
  assert.doesNotMatch(page, /sheetLaunch|readyToLaunch/);
  // the Archive button of a project chat's detail: archived from data-arch, and the tab closes only on an archive
  const det = page.slice(page.indexOf('function renderProjectChatDetail('), page.indexOf('function upgradeStripOf('));
  assert.match(det, /const archived = byId\('pcArch'\)\.dataset\.arch === '1';/);
  assert.match(det, /post\('\/api\/project-chat\/archive', \{ project: p\.project, slug: p\.slug, archived \}\)/);
  assert.match(det, /if \(!r \|\| !r\.ok\) return;\s*if \(archived\) closeSession\(p\.key\);\s*refresh\(\);/);
  assert.match(det, /\$\{p\.archived\s*\? '<button id="pcArch" data-arch="0"[^\n]*↩ Unarchive<\/button>'\s*: '<button id="pcArch" data-arch="1"[^\n]*📦 Archive chat<\/button>'\}/);
  // the sidebar holds no project chats (2A): no Chats section, and revealInSide leaves a chat alone
  assert.doesNotMatch(page, /pchatSectionHtml|pchatItemHtml|visibleChats|data-chatfold/);
  assert.match(page, /if \(!p \|\| p\.kind === 'chat'\) return;/);
  assert.match(page, /arch\.map\(\(p\) => itemHtml\(p, true\)\)/);
  // a project chat's tab: working, answered or idle (no run words), and its dot follows the chat only
  assert.match(page, /if \(p\.kind === 'chat'\) return p\.chatting \? \['live', 'working'\] : chatAnswered\.has\(p\.key\) \? \['ok', 'answered'\] : \['', 'idle'\];/);
  assert.match(page, /: p\.kind === 'upgrade' \|\| p\.kind === 'chat' \? \(p\.chatting \? 'live' : ''\) : dotClass\(p\);/);
  assert.match(page, /\(s\.chats \|\| \[\]\)\.some\(\(c\) => s\.name \+ '\/' \+ c\.slug === selected\)/, 'the pick follows an open project chat');
  // a switch of the choice keeps the typed text and the picked project; a new open starts empty
  const open = page.slice(page.indexOf('function openNewSession('), page.indexOf('async function sheetStart('));
  assert.match(open, /if \(!D\.open\) \{ sheetDraft = \{ text: '', proj: '', imgs: \[\] \}; sheetGen\+\+; if \(text\) sheetDraft\.text = text; \}/);
  assert.match(open, /ta\.value = sheetDraft\.text;/);
  assert.match(open, /ta\.addEventListener\('input', \(\) => \{ sheetDraft\.text = ta\.value; \}\);/);
  // a pasted or dropped picture goes into the sheet's draft and with the start
  assert.match(open, /ta\.addEventListener\('paste', [\s\S]*?sheetAddImgs\(fs\);/);
  assert.match(open, /form\.addEventListener\('drop', [\s\S]*?sheetAddImgs\(fs\);/);
  assert.match(start, /const images = sheetDraft\.imgs\.map\(\(x\) => \(\{ media_type: x\.media_type, data: x\.data \}\)\);/);
  // the palette's New chat row opens the sheet on Ask with the typed words
  assert.match(page, /if \(onlyChats \|\| inp\.value\.trim\(\)\) rows\.push\(\{ kind: 'new' \}\);/);
  assert.match(page, /if \(r\.kind === 'new'\) return openNewSession\('ask', q\);/);
  // the sheet closes only on a click that starts and ends on the backdrop, not in its padding or after a drag
  assert.match(page, /const out = e\.target === e\.currentTarget && newDownOut && outsideOf\(e\.currentTarget, e\);/);
  assert.match(page, /byId\('newdlg'\)\.addEventListener\('mousedown', \(e\) => \{ newDownOut = e\.target === e\.currentTarget && outsideOf\(e\.currentTarget, e\); \}\);/);
  // Esc in an open dialog closes only the dialog: the page's Esc handler does not also close the plan, the log or Files changed
  const esc = page.slice(page.indexOf("if (e.key !== 'Escape') return;"), page.indexOf('// nothing else is open: Esc closes the open plan'));
  assert.ok(esc.indexOf("if (document.querySelector('dialog[open]')) return;") >= 0 &&
    esc.indexOf("if (document.querySelector('dialog[open]')) return;") < esc.indexOf("classList.contains('review')"), 'the dialog check comes first');
  // the browser tab title of a project chat is its title, not its slug
  assert.match(page, /p\.kind === 'chat' \? p\.title \|\| p\.slug/);
  assert.match(page, /<button id="newBtn" class="hdbtn"/);
  assert.match(page, /<dialog id="newdlg" aria-labelledby="newdlgt"><\/dialog>/);
  // a project chat title is a sentence: the row and the detail title wrap between words, not inside them
  // (.item .name and h2.fname use word-break:break-all for file names: "fonts" broke into "f onts")
  assert.match(page, /<h2 class="fname pctitle">\$\{esc\(p\.title\)\}<\/h2>/);
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.match(css, /h2\.fname\.pctitle \{ word-break:normal; overflow-wrap:anywhere; \}/);
  assert.ok(css.indexOf('h2.fname.pctitle {') > css.indexOf('.item .name {'), 'the rule comes after .item .name, so it wins');
});

test('stores status and tags', async () => {
  assert.deepEqual(await post('/api/meta', { project: 'demo', slug: 'demo-plan', status: 'in review', tags: ['api', 'api'] }), { ok: true });
  const p = await onlyPlan();
  assert.equal(p.status, 'in review');
  assert.deepEqual(p.tags, ['api', 'api']);
});

test('the validated count is the number of rounds, with old and new report names', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const reports = ['demo-plan-validation-claude-1.md', 'demo-plan-validation-codex-1.md', 'demo-plan-validation-round-1.md',
    'demo-plan-validation-2.md', 'demo-plan-codex-raw-2.md', 'demo-plan-round-2.md', 'demo-plan-pre-round-3.md',
    'demo-plan-external-1.md',
    // rounds with one report form each (6, 7, 8), and round 9 with only a decision log
    'demo-plan-validation-claude-6.md', 'demo-plan-validation-codex-7.md', 'demo-plan-validation-8.md', 'demo-plan-validation-round-9.md',
    'demo-plan-validation-codex-raw-5.md'];
  const empties = ['demo-plan-validation-codex-10.md', 'demo-plan-validation-claude-11.md'];
  const secondPlan = path.join(plansDir, 'demo-plan-validation.md');
  const bySlug = async (slug) => (await state())[0].plans.find((p) => p.slug === slug);
  try {
    for (const f of reports.slice(0, -1)) writeFileSync(path.join(vdir, f), '# report\n');
    // empty reports (a Codex run that stopped early, or only blank lines) do not count
    writeFileSync(path.join(vdir, empties[0]), '');
    writeFileSync(path.join(vdir, empties[1]), '\n  \n');
    assert.equal((await bySlug('demo-plan')).validations, 5, 'rounds 1, 2, 6, 7 and 8; logs, snapshot, external and empty reports do not count');
    // one owner per name: -validation-codex-1 stays with demo-plan, -codex-raw-5 belongs to demo-plan-validation
    writeFileSync(secondPlan, '# Plan: Demo validation\n');
    writeFileSync(path.join(vdir, reports.at(-1)), '# report\n');
    assert.equal((await bySlug('demo-plan')).validations, 5);
    assert.equal((await bySlug('demo-plan-validation')).validations, 1);
    // the text check keys on each file's mtime and size, not on the folder: the folder mtime does not change here
    writeFileSync(path.join(vdir, 'demo-plan-validation-claude-6.md'), '');
    assert.equal((await bySlug('demo-plan')).validations, 4, 'a report that loses its text stops counting');
    writeFileSync(path.join(vdir, empties[0]), '# report\n');
    assert.equal((await bySlug('demo-plan')).validations, 5, 'a report that gets text counts again');
    // the folder index follows a deleted file
    rmSync(path.join(vdir, 'demo-plan-validation-8.md'));
    assert.equal((await bySlug('demo-plan')).validations, 4, 'a deleted report stops counting');
  } finally {
    for (const f of [...reports, ...empties]) rmSync(path.join(vdir, f), { force: true });
    rmSync(secondPlan, { force: true });
  }
});

test('/api/state gives each plan its parent and each parent its done/total count', async () => {
  const doneDir = path.join(plansDir, 'done');
  mkdirSync(doneDir, { recursive: true });
  const P = '20260101-000000-demo-parent';
  const files = [path.join(plansDir, P + '.md'), path.join(plansDir, '20260101-000001-demo-child-a.md'),
    path.join(doneDir, '20260101-000002-demo-child-b.md')];
  try {
    writeFileSync(files[0], '# Plan: Demo parent\n\n> **Master plan.**\n');
    writeFileSync(files[1], '# Plan: Child a\n\n- **Base**: main\n- **Parent**: `.plans/' + P + '.md`\n\n## Goal\n');
    writeFileSync(files[2], '# Plan: Child b\n\n- **Parent**: .plans/' + P + '.md (phase 2)\n\n## Goal\n');
    const rows = (await state())[0].plans;
    const row = (s) => rows.find((p) => p.slug === s);
    assert.deepEqual(row(P).kids, { done: 1, total: 2 });
    assert.equal(row(P).parent, null);
    assert.equal(row('20260101-000001-demo-child-a').parent, P);
    assert.equal(row('20260101-000002-demo-child-b').parent, P);
    assert.equal(row('20260101-000002-demo-child-b').archived, true);
    assert.equal(row('20260101-000001-demo-child-a').kids, undefined);
  } finally {
    for (const f of files) rmSync(f, { force: true });
  }
});

test('plan tree: children nest under a folded parent, the open plan and what a fold hides show', async () => {
  const page = await pageText();
  const { planRows, kidChips, treeGuides } = new Function(
    'const esc = (x) => String(x || "").replace(/[&<>]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));\n' +
    'const escA = (x) => esc(x).replace(/"/g, "&quot;");\n' +
    pageBlock(page, '// --- plan tree ---', '// --- end plan tree ---') + '\nreturn { planRows, kidChips, treeGuides };')();
  const it = (slug, parent, more = {}) => ({ slug, key: 'demo/' + slug, parent: parent || null, ...more });
  const items = [it('top'), it('mid', 'top'), it('c2', 'mid', { live: true }), it('c1', 'mid', { chatWaits: 1 }),
    it('d', 'top'), it('orphan', 'gone'), it('x', 'y'), it('y', 'x'), it('self', 'self')];
  const view = (rows) => rows.map((r) => r.p.slug + ':' + r.depth);
  const none = new Set();
  const all = new Set(['demo/top', 'demo/mid']);
  // folded: the top rows only; cycle and self rows stay as top rows, nothing disappears
  const folded = planRows(items, all, null, false, new Set(['demo/d']));
  assert.deepEqual(view(folded), ['top:0', 'orphan:0', 'x:0', 'y:0', 'self:0']);
  assert.equal(folded[0].shown, 2);
  assert.deepEqual(folded[0].hidden, { running: 1, asks: 1, queued: 1 }, 'grandchildren and the queue count');
  // open top only: its children in slug order, mid stays folded
  const one = planRows(items, new Set(['demo/mid']), null, false, none);
  assert.deepEqual(view(one), ['top:0', 'd:1', 'mid:1', 'orphan:0', 'x:0', 'y:0', 'self:0']);
  assert.equal(one[0].hidden, null);
  assert.deepEqual(one[2].hidden, { running: 1, asks: 1, queued: 0 });
  // both open: grandchildren at depth 2, with the guide lines of each level (├ = true, └ = false)
  // open is the default: nothing folded shows every row
  const both = planRows(items, none, null, false, none);
  assert.deepEqual(view(both).slice(0, 5), ['top:0', 'd:1', 'mid:1', 'c1:2', 'c2:2']);
  assert.deepEqual(both.slice(0, 5).map((r) => r.rails), [[], [true], [false], [false, true], [false, false]]);
  assert.deepEqual(both.slice(0, 5).map((r) => r.drawn), [2, 0, 2, 0, 0]);
  assert.equal(treeGuides(both[0]), '');
  assert.match(treeGuides(both[1]), /^<span class="tree" aria-hidden="true"><i class="tg-t" style="--lv:0"><\/i><\/span>$/);
  assert.match(treeGuides(both[3]), /class="tg-n" style="--lv:0".*class="tg-t" style="--lv:1"/);
  assert.match(treeGuides(both[4]), /class="tg-l" style="--lv:1"/);
  // the open plan shows under folded parents, with its parents; it is not counted as hidden
  const sel = planRows(items, all, 'demo/c1', false, none);
  assert.deepEqual(view(sel).slice(0, 3), ['top:0', 'mid:1', 'c1:2']);
  assert.deepEqual(sel[1].hidden, { running: 1, asks: 0, queued: 0 });
  // a search: flat, in list order
  assert.deepEqual(view(planRows(items, none, null, true, none)), items.map((p) => p.slug + ':0'));
  // chips
  const p = { key: 'demo/top', kids: { done: 3, total: 7 } };
  const closed = kidChips(p, { shown: 2, hidden: { running: 1, asks: 1, queued: 2 } }, false);
  assert.match(closed, /data-kidfold="demo\/top" aria-expanded="false" aria-label="Show the child plans">▸/);
  assert.match(closed, /width:43%/);
  assert.match(closed, /3\/7 done/);
  assert.match(closed, /● 1 running/);
  assert.match(closed, /🔐 asks you/);
  assert.match(closed, /☑ 2 queued/);
  const opened = kidChips(p, { shown: 2, hidden: null }, true);
  assert.match(opened, /aria-label="Hide the child plans">▾/);
  assert.doesNotMatch(opened, /running|asks you|queued/);
  // all children done (none drawn): the chip and no button
  const allDone = kidChips({ key: 'demo/top', kids: { done: 3, total: 3 } }, { shown: 0, hidden: null }, false);
  assert.match(allDone, /3\/3 done/);
  assert.doesNotMatch(allDone, /kidfold/);
  assert.equal(kidChips({ key: 'demo/a' }, { shown: 0, hidden: null }, false), '');
  // wiring: the fold state is kept per browser, and the fold click does not open the parent plan
  assert.match(page, /localStorage\.getItem\('dash-folded-parents'/);
  assert.match(page, /querySelectorAll\('\[data-kidfold\]'\)[^]{0,120}e\.stopPropagation\(\)[^]{0,200}saveFoldedParents\(\)/);
  assert.match(page, /planRows\(items, foldedParents, selected, !!filtering, picked\)/);
});

test('an archived plan counts its validation rounds from the same index', async () => {
  const vdir = path.join(plansDir, '.validations'), doneDir = path.join(plansDir, 'done');
  const files = [path.join(doneDir, 'arch-plan.md'),
    path.join(vdir, 'arch-plan-validation-claude-1.md'), path.join(vdir, 'arch-plan-validation-codex-2.md')];
  mkdirSync(vdir, { recursive: true });
  mkdirSync(doneDir, { recursive: true });
  try {
    writeFileSync(files[0], '# Plan: Archived plan\n\n- **Lane**: fast\n');
    writeFileSync(files[1], '# report\n');
    writeFileSync(files[2], '# report\n');
    const row = (await state())[0].plans.find((p) => p.slug === 'arch-plan');
    assert.equal(row.archived, true);
    assert.equal(row.validations, 2);
    // an archived row reads the lane line of its plan in done/, with no owner pick
    assert.deepEqual([row.planLane, row.fastLanePick], [{ value: 'fast', why: null, text: 'fast' }, null]);
  } finally {
    for (const f of files) rmSync(f, { force: true });
  }
});

test('two changes with the same mtime both show: a cache keeps only an mtime that is 2 s old or more', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const one = path.join(vdir, 'demo-plan-validation-claude-1.md'), two = path.join(vdir, 'demo-plan-validation-codex-2.md');
  const count = async () => (await state())[0].plans.find((p) => p.slug === 'demo-plan').validations;
  // a file system with a coarse clock gives the same mtime to two changes close in time: utimesSync makes that here
  const tick = new Date();
  try {
    writeFileSync(one, '# report\n');
    utimesSync(vdir, tick, tick);
    assert.equal(await count(), 1);
    writeFileSync(two, '# report\n');
    utimesSync(vdir, tick, tick);
    assert.equal(await count(), 2, 'a new report in the same folder mtime counts');
    // the same size and the same mtime: only a new read of the file sees the change
    writeFileSync(two, '#\n');
    utimesSync(two, tick, tick);
    assert.equal(await count(), 2);
    writeFileSync(two, '\n\n');
    utimesSync(two, tick, tick);
    assert.equal(await count(), 1, 'a report that loses its text in the same mtime and size stops counting');
  } finally {
    for (const f of [one, two]) rmSync(f, { force: true });
  }
});

test('a settled cache follows a change: a new size of a report, a new folder mtime for a new report', async () => {
  const vdir = path.join(plansDir, '.validations');
  mkdirSync(vdir, { recursive: true });
  const one = path.join(vdir, 'demo-plan-validation-claude-1.md'), two = path.join(vdir, 'demo-plan-validation-codex-2.md');
  const count = async () => (await state())[0].plans.find((p) => p.slug === 'demo-plan').validations;
  // mtimes 10 s and 5 s in the past: the caches keep these entries (they are settled)
  const old = new Date(Date.now() - 10000), later = new Date(Date.now() - 5000);
  try {
    writeFileSync(one, '# report\n');
    utimesSync(one, old, old);
    utimesSync(vdir, old, old);
    assert.equal(await count(), 1);
    assert.equal(await count(), 1, 'the second read comes from the caches');
    // the same mtime, a new size: the text cache reads the file again
    writeFileSync(one, '\n');
    utimesSync(one, old, old);
    assert.equal(await count(), 0, 'a report that loses its text stops counting, though its mtime is the same');
    // a new report changes the folder mtime: the folder index reads the folder again
    writeFileSync(two, '# report\n');
    utimesSync(two, old, old);
    utimesSync(vdir, later, later);
    assert.equal(await count(), 1, 'a new report counts when the folder mtime changes');
  } finally {
    for (const f of [one, two]) rmSync(f, { force: true });
  }
});

test('the docs demo writes validation reports with the new names, one round for split-inventory-reads', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'docs-media.mjs'), 'utf8');
  const reports = [...src.matchAll(/'\.plans\/\.validations\/([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(reports, ['checkout-idempotency-keys-validation-claude-1.md',
    'split-inventory-reads-validation-claude-1.md', 'split-inventory-reads-validation-codex-1.md']);
});

test('records a generic run exit code, and keeps it after a restart', async () => {
  assert.deepEqual(await post('/api/launchers', {
    project: 'demo', launchers: [{ label: 'fails on purpose', cmd: 'exit 3' }],
  }), { ok: true });
  assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });

  const deadline = Date.now() + 20000;
  let p;
  do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
  assert.equal(p.run.status, 'FAILED: exit 3', 'exit code observed while the server was up');

  // A restart drops the in-memory exit listener — the old failure mode was every
  // in-flight run degrading to "outcome unknown". Reproduce that by clearing the
  // record the listener wrote; the on-disk .exit file must still answer.
  const runsFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'runs.json');
  const runs = JSON.parse(readFileSync(runsFile, 'utf8'));
  assert.ok(existsSync(path.join(path.dirname(runsFile), 'demo-plan.exit')), '.exit file was written');
  delete runs['demo-plan'].exitCode;
  delete runs['demo-plan'].finishedAt;
  writeFileSync(runsFile, JSON.stringify(runs));

  await stop(server);
  server = await start();
  const after = await onlyPlan();
  assert.equal(after.run.status, 'FAILED: exit 3', 'exit code survived the restart');
  assert.equal(after.live, false);
});

test('the log serves a run as chat rows: tools, errors, subagents, plain output, pages', async () => {
  const dir = path.join(home, '.claude', 'pipeline-dashboard', 'logs', 'demo');
  mkdirSync(dir, { recursive: true });
  const cwd = '/work/tree';
  const call = (id, command, parent = null) => JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const done = (id, content, extra = {}, parent = null) => JSON.stringify({ type: 'user', parent_tool_use_id: parent, message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...extra }] } });
  const file = path.join(dir, 'log-demo.log');
  writeFileSync(file, [
    'Packages: +962',
    'Done in 7.1s',
    JSON.stringify({ type: 'system', subtype: 'init', model: 'opus', cwd }),
    JSON.stringify({ type: 'system', subtype: 'task_progress' }),
    JSON.stringify({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Running **tests**' }, { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: cwd + '/src/a.ts' } }] } }),
    done('r1', 'line one\nline two'),
    call('b1', 'grep x', null),
    done('b1', 'This command requires approval', { is_error: true }),
    JSON.stringify({ type: 'user', parent_tool_use_id: null, isSynthetic: true, message: { content: [{ type: 'text', text: 'Base directory for this skill: /s/review' }] } }),
    JSON.stringify({ type: 'user', parent_tool_use_id: 'task1', message: { content: [{ type: 'text', text: 'You are reviewing' }] } }),
    JSON.stringify({ type: 'assistant', parent_tool_use_id: 'task1', message: { content: [{ type: 'text', text: 'Subagent words' }] } }),
    call('s1', 'ls', 'task1'),
    done('s1', 'a.ts', {}, 'task1'),
    call('open', 'sleep 60'),
    JSON.stringify({ type: 'result', subtype: 'success', result: 'All done', is_error: false }),
    'no line end yet',
  ].join('\n'));
  const q = 'project=demo&slug=log-demo';
  const r = await (await get('/api/log?' + q)).json();
  const items = r.items;
  assert.deepEqual(items.map((it) => it.k), ['raw', 'note', 'agent', 'tool', 'tool', 'note', 'note', 'tool', 'tool', 'note', 'raw']);
  assert.equal(items[0].text, 'Packages: +962\nDone in 7.1s');
  assert.equal(items[3].sum, 'src/a.ts', 'paths are relative to the run folder');
  assert.equal(items[3].out, 'line one\nline two', 'output keeps its line breaks');
  assert.equal(items[4].err, true);
  assert.match(items[5].text, /^Skill loaded: review/);
  assert.equal(items[6].sub, true);
  assert.equal(items[6].body, 'Subagent words');
  assert.equal(items[7].sub, true);
  assert.equal(items[7].out, 'a.ts');
  assert.equal(items[8].done, false, 'a call without a result is still running');
  assert.equal(items[9].body, 'All done');
  assert.equal(items.at(-1).text, 'no line end yet', 'output without its line end still shows');
  assert.ok(!JSON.stringify(items).includes('You are reviewing'), "a subagent's prompt is left out");

  // pages: the end first, then what comes before it
  const page = await (await get('/api/log?' + q + '&limit=4')).json();
  assert.deepEqual([page.total, page.first, page.items.length], [11, 7, 4]);
  const older = await (await get('/api/log?' + q + '&before=7&limit=4')).json();
  assert.deepEqual([older.first, older.items[0].i], [3, 3]);

  // what the run writes next is read on the next look
  writeFileSync(file, readFileSync(file, 'utf8') + ' and now it has\n');
  assert.equal((await (await get('/api/log?' + q + '&from=10')).json()).items[0].text, 'no line end yet and now it has');
  assert.deepEqual(await (await get('/api/log?project=demo&slug=no-such-run')).json(), { total: 0, first: 0, items: [] });
});

test('a launcher can report its own status, outcome and links via $PLAN_REPORT', async () => {
  const run = async (cmd) => {
    assert.deepEqual(await post('/api/launchers', { project: 'demo', launchers: [{ label: 'reports', cmd }] }), { ok: true });
    assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });
    const deadline = Date.now() + 20000;
    let p;
    do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
    return p.run;
  };
  const pr = await run(`printf '## Status: PR OPEN — 2 DECISIONS WAITING\\n- **Outcome**: needs-you\\n` +
    `- **Link**: Open PR | https://github.com/acme/api/pull/7\\n' > "$PLAN_REPORT"`);
  assert.equal(pr.status, 'PR OPEN — 2 DECISIONS WAITING');
  assert.equal(pr.outcome, 'needs-you');
  assert.deepEqual(pr.links, [{ label: 'Open PR', url: 'https://github.com/acme/api/pull/7' }]);

  // a run that dies after writing "running" is judged by its exit code; a new run
  // also starts without the last run's report
  const died = await run(`echo '- **Outcome**: running' > "$PLAN_REPORT"; exit 4`);
  assert.equal(died.status, 'FAILED: exit 4');
  assert.equal(died.outcome, 'failed');
  assert.deepEqual(died.links, []);

  // no report at all: as before
  const plain = await run('true');
  assert.equal(plain.status, 'FINISHED — review the result');
  assert.equal(plain.outcome, 'needs-you');
  assert.equal((await post('/api/clear-run', { project: 'demo', slug: 'demo-plan' })).ok, true);
});

test("counts only the plan's own sessions, not every session in the repo", async () => {
  // claude writes transcripts to one dir per working directory, shared by every plan
  // in a generic project — the plan's own captured log is what tells them apart
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(transcripts, { recursive: true });
  writeFileSync(path.join(transcripts, 'ses-unrelated.jsonl'), '{}\n');
  writeFileSync(path.join(transcripts, 'ses-mine.jsonl'), '{}\n');

  assert.deepEqual(await post('/api/launchers', {
    project: 'demo',
    launchers: [{ label: 'emits a session id', cmd: `echo '{"type":"system","session_id":"ses-mine"}'` }],
  }), { ok: true });
  assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });

  const deadline = Date.now() + 20000;
  let p;
  do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
  assert.deepEqual(p.sessions.map((x) => x.id), ['ses-mine'], 'the unrelated session is not attributed to this plan');
});

test('the chat follows its session to the VS Code copy once the copy is continued', async () => {
  const q = 'project=demo&slug=demo-plan';
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const index = path.join(transcripts, '.vscode-copies.json');
  const copy = path.join(transcripts, 'ses-copy.jsonl');
  mkdirSync(path.dirname(askFile), { recursive: true });
  const pinned = { current: { id: 'ses-mine', base: 'ses-mine', copy: false } };
  writeFileSync(askFile, JSON.stringify(pinned));
  writeFileSync(index, JSON.stringify({ 'ses-mine': 'ses-copy' }));
  try {
    // a copy older than the pinned session was not continued: the pin stays
    writeFileSync(copy, '{}\n');
    const old = new Date(Date.now() - 60000);
    utimesSync(copy, old, old);
    assert.equal((await (await get('/api/chat?' + q)).json()).session, 'ses-mine');
    // a new copy as vscode-session-copy.mjs writes it, just after the run: newer, but nobody
    // continued it (its last record is the script's title), so the pin stays
    const title = JSON.stringify({ type: 'ai-title', aiTitle: 'Auto-pipeline: demo-plan (2026-11-29 22:00)', sessionId: 'ses-copy' }) + '\n';
    writeFileSync(copy, '{}\n' + title);
    utimesSync(copy, new Date(), new Date(Date.now() + 60000));
    assert.equal((await (await get('/api/chat?' + q)).json()).session, 'ses-mine', 'a new copy is not followed');
    // continued in VS Code: a message after the title, the copy is newer, and the panel and the pin move to it
    // (a record with no chat text: a later test reads a new ses-copy and must not see a message from here)
    writeFileSync(copy, '{}\n' + title + '{"type":"system"}\n');
    utimesSync(copy, new Date(), new Date(Date.now() + 60000));
    const st = await (await get('/api/chat?' + q)).json();
    assert.equal(st.session, 'ses-copy');
    assert.deepEqual(st.current, { id: 'ses-copy', base: 'ses-mine', copy: false });
    assert.equal((await (await get('/api/chat/history?' + q)).json()).session, 'ses-copy');
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).current.id, 'ses-copy');
    // the VS Code copy keeps its tab after a switch away (the old chat file has no bases)
    const tabs = async () => (await (await get('/api/chat?' + q)).json()).tabs.map((t) => [t.id, t.kind]);
    assert.deepEqual(await tabs(), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
    assert.deepEqual(await post('/api/chat/switch', { project: 'demo', slug: 'demo-plan', id: 'ses-mine' }), { ok: true });
    const saved = JSON.parse(readFileSync(askFile, 'utf8'));
    assert.deepEqual([saved.copies, saved.bases], [['ses-copy'], { 'ses-copy': 'ses-mine' }]);
    assert.deepEqual(await tabs(), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
  } finally {
    for (const f of [askFile, index, copy]) rmSync(f, { force: true });
  }
});

test("the chat continues the plan's session live: history, permission prompts, selected lines, fork", async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const calls = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n');
  const spawns = () => calls().filter((l) => l.startsWith('-p ') && l.includes('--resume'));
  const send = (data) => post('/api/chat/send', { ...who, ...data });

  // the / menu and the model picker come from the protocol's first answer; pages asking at
  // the same time share one lookup
  const [meta, meta2] = await Promise.all([1, 2].map(async () => (await get('/api/chat/meta?' + q)).json()));
  assert.deepEqual(meta2, meta);
  assert.equal(calls().filter((l) => l.startsWith('-p ') && !l.includes('--resume')).length, 1, 'one lookup for both pages');
  assert.deepEqual(meta.commands, [{ name: 'code-review', description: 'Review the diff', hint: '[level]' }]);
  assert.deepEqual(meta.models.map((m) => m.value), ['default', 'haiku']);
  assert.equal(meta.contextMax, 200000, 'the window size is known before the first message');
  const ev = await get('/api/chat/events?' + q);
  const reader = ev.body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /^event: state\ndata: \{"live":false/);
  await reader.cancel();

  assert.deepEqual(await send({ text: 'why the service?',
    selection: { file: 'src/a.ts', side: 'new', start: 3, end: 4, text: 'x\ny' } }), { ok: true });
  let h = await until(async () => { const r = await history(); return r.items.some((i) => i.k === 'agent') && r; }, 'the answer');
  assert.equal(h.session, 'ses-mine');
  assert.deepEqual(h.items.map((i) => i.k + ':' + i.text), ['you:why the service?', 'agent:answer: why the service?']);
  assert.deepEqual(h.items[0].sel, ['a.ts:3-4']);
  assert.deepEqual(h.items[0].selText, ['x\ny'], 'the chip can show the text that went with the message');
  assert.equal((await chat()).startedAt, h.items[0].at, 'the header shows when the session started');
  assert.match(readFileSync(path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-mine.jsonl'), 'utf8'),
    /<ide_selection>The user selected the lines 3 to 4 from [^:]*\/src\/a\.ts:\\nx\\ny/);
  assert.equal(spawns().length, 1);
  assert.match(spawns()[0], /--setting-sources user,project,local --permission-prompt-tool stdio --permission-mode default --resume ses-mine$/);

  // the same claude answers the next message, and asks before the merge
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).live, true, 'the session stays open between messages');
  // the open session reports its own context size
  await until(async () => (await chat()).context?.used === 150000, 'the context size');
  assert.deepEqual((await chat()).context, { used: 150000, max: 200000 });
  // a finished answer stays in the live area until the log has it, and the log's copy comes by itself
  const events = [];
  const stream = (await get('/api/chat/events?' + q)).body.getReader();
  (async () => { for (;;) { const { value, done } = await stream.read(); if (done) return;
    for (const m of new TextDecoder().decode(value).matchAll(/^event: (\w+)\ndata: (.*)$/gm)) events.push([m[1], JSON.parse(m[2]), Date.now()]); } })().catch(() => {});
  assert.deepEqual(await send({ text: 'late answer' }), { ok: true });
  const waiting = await until(async () => { const s = await chat(); return s.landing.length && s; }, 'the finished answer');
  const sentAt = Date.now(), lateItem = (r) => r.items.find((i) => i.text === 'answer: late answer');
  assert.deepEqual([waiting.partial, waiting.landing[0].text], ['', 'answer: late answer']);
  const early = await history();
  assert.ok(!lateItem(early) && early.landed < waiting.landing[0].id, 'not in the log yet');
  assert.ok(events.some(([e, d]) => e === 'delta' && d.reset && d.landing?.[0]?.text === 'answer: late answer'));
  await until(async () => events.some(([e, , at]) => e === 'history' && at - sentAt > 1200), 'a look at the log once it has the answer');
  const landed = await history();
  assert.ok(lateItem(landed) && landed.landed >= waiting.landing[0].id, 'in the log, out of the live area');
  assert.ok((await chat()).busy, 'the log told the page before the turn ended');
  assert.deepEqual((await chat()).landing, []);
  await until(async () => !(await chat()).busy, 'the end of the turn');
  await stream.cancel();
  assert.deepEqual(await send({ text: 'merge main please', mode: 'acceptEdits' }), { ok: true });
  let st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the permission card');
  assert.deepEqual(st.waits.map((w) => [w.tool, w.what, w.always]), [['Bash', 'git merge main', true]]);
  assert.equal((await onlyPlan()).chatWaits, 1);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true, always: true }), { ok: true });
  h = await until(async () => { const r = await history(); return r.items.some((i) => i.text === 'answer: merge main please (merged)') && r; }, 'the merge');
  assert.deepEqual(h.items.filter((i) => i.k === 'tool').map((i) => [i.name, i.sum, i.done, i.out]), [['Bash', 'git merge main', true, 'merged']]);
  assert.equal(spawns().length, 1, 'one claude for the whole chat');
  assert.ok(calls().includes('control set_permission_mode acceptEdits'));
  // "for this chat" keeps the rule in the session, never in the repo's settings
  assert.ok(calls().some((l) => l.startsWith('answer allow') && l.includes('"destination":"session"')));
  assert.equal((await post('/api/chat/answer', { ...who, id: 'perm-1', allow: true })).ok, false);

  // an edit can be allowed for the whole chat: the session switches to acceptEdits
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await send({ text: 'edit a.txt', mode: 'default' }), { ok: true });
  st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the edit card');
  assert.deepEqual(st.waits.map((w) => [w.tool, w.edits, w.always]), [['Edit', true, false]]);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true, edits: true }), { ok: true });
  assert.equal((await chat()).mode, 'acceptEdits');
  await until(async () => calls().some((l) => l === 'answer allow [{"type":"setMode","mode":"acceptEdits","destination":"session"}]'), 'the setMode answer');
  await until(async () => !(await chat()).busy, 'the end of the turn');

  // a message sent while the agent works can share its turn and its one result; the chat
  // must still end up idle
  assert.deepEqual(await send({ text: 'slow one', mode: 'acceptEdits' }), { ok: true });
  assert.deepEqual(await send({ text: 'and two', mode: 'acceptEdits' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: slow one + and two'), 'the shared answer');
  await until(async () => !(await chat()).busy, 'idle after one result for two messages');
  assert.equal((await onlyPlan()).chatting, false);

  // an approved plan ends Plan mode; picking Plan mode again is sent again
  assert.deepEqual(await send({ text: 'plan it', mode: 'plan' }), { ok: true });
  st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the plan card');
  assert.deepEqual(st.waits.map((w) => [w.plan, w.detail]), [[true, '# Plan\n1. edit a.txt']]);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true }), { ok: true });
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).mode, 'default');
  const sets = () => calls().filter((l) => l === 'control set_permission_mode plan').length;
  const before = sets();
  assert.deepEqual(await post('/api/chat/mode', { ...who, mode: 'plan', model: 'default' }), { ok: true });
  await until(async () => sets() === before + 1, 'Plan mode sent again');
  // the next turn reports the mode claude is in, and the page follows it
  assert.deepEqual(await send({ text: 'what now?', mode: 'plan' }), { ok: true });
  await until(async () => !(await chat()).busy && (await history()).items.some((i) => i.text === 'answer: what now?'), 'the answer');
  assert.equal((await chat()).mode, 'plan');

  // Closed, the size comes from the transcript's last answer; a compact makes that out of date,
  // so the size claude reported after the compact is what stays
  await until(async () => !(await chat()).busy, 'the end of the turn');
  await post('/api/chat/fork', who);
  await post('/api/chat/new', who);
  assert.deepEqual((await chat()).context, { used: 150000, max: 200000 });
  assert.deepEqual(await send({ text: '/compact' }), { ok: true });
  await until(async () => (await chat()).context?.used === 30000, 'the size after the compact');
  await post('/api/chat/new', who);
  st = await chat();
  assert.deepEqual([st.live, st.context], [false, { used: 30000, max: 200000 }]);
  assert.ok((await history()).items.some((i) => i.text === 'The earlier conversation was compacted'));

  // Fork: the next message goes on in a copy, which is not one of the plan's sessions
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.equal((await chat()).live, false);
  assert.deepEqual(await send({ text: 'and in a copy?' }), { ok: true });
  h = await until(async () => { const r = await history(); return r.session === 'ses-copy' && r.items.some((i) => i.text === 'answer: and in a copy?') && r; }, 'the copy');
  assert.match(spawns().at(-1), /--resume ses-mine --fork-session$/);
  st = await chat();
  assert.deepEqual([st.current, st.fork], [{ id: 'ses-copy', base: 'ses-mine', copy: true }, false]);
  assert.deepEqual((await onlyPlan()).sessions.map((s) => s.id), ['ses-mine']);

  // New chat: back to the run's latest session
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
  st = await chat();
  assert.deepEqual([st.live, st.session], [false, 'ses-mine']);
  assert.equal((await onlyPlan()).asked, true);
  assert.equal((await send({ text: '  ' })).ok, false);

  // Session tabs: the run's latest session and the copy, each one a click away
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const ask = () => JSON.parse(readFileSync(askFile, 'utf8'));
  assert.deepEqual((await chat()).tabs.map((t) => [t.id, t.kind]), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
  assert.deepEqual(ask().bases, { 'ses-copy': 'ses-mine' }, 'the base of the copy is recorded');
  // a click on the open tab cancels a pending Fork
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.equal((await chat()).fork, true);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.fork, st.session], [false, 'ses-mine']);
  // switch to the copy: the panel shows it, and the next message continues it, not a new fork
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  // the pin keeps the time of the click (at): a VS Code copy older than the click is not followed
  const pin = (c) => c && { id: c.id, base: c.base, copy: c.copy };
  st = await chat();
  assert.deepEqual(pin(st.current), { id: 'ses-copy', base: 'ses-mine', copy: true });
  assert.ok(Math.abs(st.current.at - Date.now()) < 10000, 'at is the time of the click');
  assert.equal((await history()).session, 'ses-copy');
  assert.deepEqual(await send({ text: 'back in the copy' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: back in the copy'), 'the answer in the copy');
  assert.match(spawns().at(-1), /--resume ses-copy$/);
  assert.equal((await chat()).tabs.find((t) => t.id === 'ses-copy').last, 'back in the copy');
  // a click on the open tab keeps the open claude
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).live, true);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  assert.equal((await chat()).live, true, 'the open tab does not close claude');
  // a switch while the agent works: the copy's claude goes on in its tab, and the run tab gets a claude of its own
  assert.deepEqual(await send({ text: 'step one' }), { ok: true });
  await until(async () => (await chat()).busy, 'the agent at work');
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.session, st.live, st.busy], ['ses-mine', false, false], 'the run tab is open, with no claude yet');
  assert.deepEqual(st.tabs.map((t) => [t.id, t.working]), [['ses-mine', false], ['ses-copy', true]], 'the copy tab still works');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while a tab that is not open works');
  const spawned = spawns().length;
  assert.deepEqual(await send({ text: 'while the copy works' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: while the copy works'), 'the answer in the run tab');
  assert.equal(spawns().length, spawned + 1, 'the run tab has its own claude');
  assert.match(spawns().at(-1), /--resume ses-mine$/);
  await until(async () => !(await chat()).tabs.find((t) => t.id === 'ses-copy').working, 'the end of the step in the copy tab');
  assert.equal((await history()).items.some((i) => /step one/.test(i.text || '')), false, 'the copy tab never wrote into the run tab');
  await until(async () => !(await chat()).busy, 'the end of the turn in the run tab');
  // back to the run tab (open already): the copy is still not a run session
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.session, pin(st.current)], ['ses-mine', { id: 'ses-mine', base: 'ses-mine', copy: false }]);
  assert.deepEqual((await onlyPlan()).sessions.map((s) => s.id), ['ses-mine']);
  // a switch to another tab cancels a pending Fork, and the copy's base comes from bases
  writeFileSync(askFile, JSON.stringify({ ...ask(), bases: { 'ses-copy': 'ses-other' } }));
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.fork, pin(st.current)], [false, { id: 'ses-copy', base: 'ses-other', copy: true }]);
  writeFileSync(askFile, JSON.stringify({ ...ask(), bases: { 'ses-copy': 'ses-mine' } }));
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  // a copy with no transcript gets no tab, and an id that is not a tab is refused
  writeFileSync(askFile, JSON.stringify({ ...ask(), copies: [...ask().copies, 'ses-gone'] }));
  assert.deepEqual((await chat()).tabs.map((t) => t.id), ['ses-mine', 'ses-copy']);
  for (const id of ['ses-gone', 'ses-nope'])
    assert.equal((await post('/api/chat/switch', { ...who, id })).ok, false, id);
  assert.equal((await chat()).session, 'ses-mine');
  // an open copy whose transcript is gone can still go back to the run
  writeFileSync(askFile, JSON.stringify({ ...ask(), current: { id: 'ses-gone', base: 'ses-mine', copy: true } }));
  assert.deepEqual((await chat()).tabs.map((t) => t.id), ['ses-mine', 'ses-copy']);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  assert.deepEqual(pin((await chat()).current), { id: 'ses-mine', base: 'ses-mine', copy: false });
  writeFileSync(askFile, JSON.stringify({ ...ask(), copies: ask().copies.filter((id) => id !== 'ses-gone') }));
  // × closes a copy tab: the run tab cannot be closed; an open copy goes back to the run tab first
  assert.deepEqual(await post('/api/chat/close-tab', { ...who, id: 'ses-mine' }), { ok: false, output: 'The run tab cannot be closed.' });
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  const kept = { copies: ask().copies, bases: ask().bases };
  assert.deepEqual(await post('/api/chat/close-tab', { ...who, id: 'ses-copy' }), { ok: true });
  st = await chat();
  assert.deepEqual(st.tabs.map((t) => t.id), ['ses-mine'], 'the copy tab is gone');
  assert.deepEqual([st.session, pin(st.current)], ['ses-mine', { id: 'ses-mine', base: 'ses-mine', copy: false }]);
  assert.equal(ask().copies.includes('ses-copy'), false);
  assert.equal((await post('/api/chat/close-tab', { ...who, id: 'ses-copy' })).ok, false, 'a closed tab is no tab any more');
  writeFileSync(askFile, JSON.stringify({ ...ask(), ...kept }));
});

test('Stop ends the running turn only: the turn its queued messages start stays alive', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };

  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'hold this turn' }), { ok: true });
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'queued note' }), { ok: true });
  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await sleep(8500);   // past the wait for a turn that does not end on the interrupt
  const st = await chat();
  assert.deepEqual([st.live, st.busy, st.error], [true, true, ''], 'the new turn is still working');
  await until(async () => (await history()).items.some((i) => i.text === 'answer: queued note'), 'the answer to the queued message');
  await until(async () => !(await chat()).busy, 'the end of the turn');

  // a turn that ignores the interrupt still ends with the process
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'hang here' }), { ok: true });
  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await until(async () => !(await chat()).live, 'the process to be closed');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('Run in background moves a running call of the chat to the background', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const calls = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8');
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };

  assert.deepEqual(await post('/api/chat/background', { ...who, id: 'tl1' }),
    { ok: false, output: 'Nothing runs in this chat now.' }, 'an idle chat has nothing to move');
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'longbash please' }), { ok: true });
  const tool = await until(async () => (await history()).items.find((i) => i.k === 'tool' && /sleep 600/.test((i.sum || '') + (i.input || ''))), 'the running Bash row');
  assert.deepEqual([tool.id, tool.done], ['tl1', false], 'the row carries its tool call id for the button');
  assert.equal((await chat()).busy, true);
  assert.equal((await post('/api/chat/background', { ...who, id: 'a b' })).output, 'bad tool call');
  assert.deepEqual(await post('/api/chat/background', { ...who, id: 'tl1' }), { ok: true });
  assert.match(calls(), /control background_tasks tl1/, 'claude got the control request with the tool call id');
  const gone = await post('/api/chat/background', { ...who, id: 'tl-gone' });
  assert.equal(gone.ok, false, 'a call claude did not move is reported');
  assert.match(gone.output, /may have just finished/);

  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await until(async () => !(await chat()).live, 'the process to be closed');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('a chat with a background task still running counts as working, not as your turn', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'background check' }), { ok: true });
  const mid = await until(async () => { const st = await chat(); return !st.busy && st.bg === 1 && st; }, 'the end of the first turn');
  assert.equal(mid.bg, 1, 'the turn ended, the background task runs');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while the task runs');
  await until(async () => { const st = await chat(); return !st.busy && st.bg === 0; }, 'the end of the background task');
  assert.equal((await onlyPlan()).chatting, false, 'done: the plan is idle again');
  // a Fork while a background task runs: the claude goes on in its tab with the task, it is not closed
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'background again' }), { ok: true });
  const open = await until(async () => { const st = await chat(); return !st.busy && st.bg === 1 && st; }, 'the second background task');
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  let st = await chat();
  assert.deepEqual([st.live, st.fork], [false, true], 'the next message forks');
  assert.equal(st.tabs.find((t) => t.id === open.session)?.working, true, 'the tab of the task still works');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while the task runs');
  await until(async () => (await onlyPlan()).chatting === false, 'the end of the task in its tab');
  st = await chat();
  assert.equal(st.tabs.some((t) => t.working), false, 'no tab works any more');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('the header usage shows the Claude limit from a chat and the Codex limit from its newest session file', async () => {
  const who = { project: 'demo', slug: 'demo-plan' };
  const day = path.join(home, '.codex', 'sessions', '2026', '11', '20');
  mkdirSync(day, { recursive: true });
  const resets = Math.floor(Date.now() / 1000) + 3600;
  const tc = (primary, limitId = 'codex') => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: {
    limit_id: limitId, primary, secondary: { used_percent: 9, window_minutes: 10080, resets_at: resets }, plan_type: 'prolite' } } });
  writeFileSync(path.join(day, 'rollout-a.jsonl'), [
    tc({ used_percent: 10, window_minutes: 300, resets_at: resets }),
    tc({ used_percent: 31.6, window_minutes: 300, resets_at: resets }),
    tc({ used_percent: 99, window_minutes: 300, resets_at: resets }, 'other-model'),   // another limit: skipped
    '{"type":"event_msg","payload":{"type":"agent_message"}}',
  ].join('\n') + '\n');
  try {
    let u = await (await get('/api/usage')).json();
    assert.deepEqual(u.codex.windows.map((w) => [w.name, w.pct]), [['five_hour', 32], ['seven_day', 9]]);
    assert.equal(u.codex.plan, 'prolite');

    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'usage check' }), { ok: true });
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !(u = await (await get('/api/usage')).json()).claude.windows.length) await sleep(100);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['seven_day', 42]]);
    assert.ok(u.claude.windows[0].resetsAt > Date.now());
  } finally {
    rmSync(path.join(home, '.codex'), { recursive: true, force: true });
    // let the turn end before the next test, like the other chat tests
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && (await (await get('/api/chat?project=demo&slug=demo-plan')).json()).busy) await sleep(100);
    await sleep(1500);
    await post('/api/chat/new', who);
  }
});

test('the header usage reads the Claude limits from the usage API with the login token, and keeps the last reading when it fails', async () => {
  const creds = path.join(home, '.claude', '.credentials.json');
  const usageFile = path.join(home, '.claude', 'pipeline-dashboard', 'usage-claude.json');
  const login = (expiresAt) => writeFileSync(creds, JSON.stringify({ claudeAiOauth: { accessToken: 'sk-test-0000', expiresAt } }));
  const resets = new Date(Date.now() + 3600 * 1000).toISOString();
  rmSync(usageFile, { force: true });
  usageApi.calls.length = 0;
  try {
    // no login: no call, no reading
    let u = await (await get('/api/usage')).json();
    assert.deepEqual(usageApi.calls, []);
    assert.deepEqual(u.claude.windows, []);

    // the API gives utilization in percent
    login(Date.now() + 3600 * 1000);
    usageApi.body = { five_hour: { utilization: 46.0, resets_at: resets }, seven_day: { utilization: 61.0, resets_at: resets }, seven_day_opus: null };
    u = await (await get('/api/usage')).json();
    assert.deepEqual(usageApi.calls, ['Bearer sk-test-0000']);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['five_hour', 46], ['seven_day', 61]]);
    assert.equal(u.claude.windows[0].resetsAt, Date.parse(resets));

    // a failure keeps the last reading
    usageApi.status = 500;
    u = await (await get('/api/usage')).json();
    assert.equal(usageApi.calls.length, 2);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['five_hour', 46], ['seven_day', 61]]);

    // an expired token is not sent (Claude Code renews it, not the dashboard)
    login(Date.now() - 1000);
    await get('/api/usage');
    assert.equal(usageApi.calls.length, 2);
  } finally {
    Object.assign(usageApi, { status: 200, body: {} });
    rmSync(creds, { force: true });
    rmSync(usageFile, { force: true });
  }
});

test('a chat outlives a server restart: the new server shows its question and the same claude answers', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const spawns = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n')
    .filter((l) => l.startsWith('-p ') && l.includes('--resume')).length;

  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'merge main after the restart' }), { ok: true });
  await until(async () => (await chat()).waits.length, 'the permission card');
  const before = spawns();

  // launchctl kickstart -k ends the server at once, as SIGKILL does here
  await stop(server);
  server = await start();
  const st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the question after the restart');
  assert.deepEqual([st.live, st.busy, st.waits.map((w) => w.what)], [true, true, ['git merge main']]);
  assert.equal((await onlyPlan()).chatWaits, 1);

  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: merge main after the restart (merged)'), 'the answer');
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal(spawns(), before, 'the same claude went on: none was started again');

  // a second restart after the answer: the question does not come back
  await stop(server);
  server = await start();
  await until(async () => (await chat()).live, 'the chat after the second restart');
  assert.deepEqual([(await chat()).busy, (await chat()).waits], [false, []]);
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test("a root chat's run tab resumes its own session", async () => {
  const slug = '20261127-000000-root-plan', q = 'project=demo&slug=' + slug, who = { project: 'demo', slug };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const spawns = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n')
    .filter((l) => l.startsWith('-p ') && l.includes('--resume'));
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', slug + '.json');
  const files = [path.join(plansDir, slug + '.md'), path.join(transcripts, 'ses-root.jsonl'), path.join(transcripts, 'ses-rootcopy.jsonl'), askFile];
  writeFileSync(files[0], '# Root plan\n');
  writeFileSync(files[1], '{}\n');
  writeFileSync(files[2], '{}\n');
  mkdirSync(path.dirname(askFile), { recursive: true });
  writeFileSync(askFile, JSON.stringify({ root: true, own: ['ses-root'], current: { id: 'ses-rootcopy', base: 'ses-root', copy: true },
    copies: ['ses-rootcopy'], bases: { 'ses-rootcopy': 'ses-root' } }));
  try {
    assert.deepEqual((await chat()).tabs.map((t) => [t.id, t.kind]), [['ses-root', 'run'], ['ses-rootcopy', 'copy']]);
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-root' }), { ok: true });
    assert.deepEqual({ ...(await chat()).current, at: 0 }, { id: 'ses-root', base: 'ses-root', copy: false, at: 0 }, 'pinned, so the next message resumes it');
    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'home again' }), { ok: true });
    await until(async () => (await history()).items.some((i) => i.text === 'answer: home again'), 'the answer');
    await until(async () => !(await chat()).busy, 'the end of the turn');
    assert.match(spawns().at(-1), /--resume ses-root$/);
  } finally {
    // a failed assertion can leave the fake claude busy, and New chat refuses a busy chat
    await post('/api/chat/stop', who);
    for (let i = 0; i < 100 && (await chat()).busy; i++) await sleep(100);
    await post('/api/chat/new', who);
    for (const f of files) rmSync(f, { force: true });
  }
});

test('a fork of a VS Code copy keeps the copy it came from as a tab', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const vsc = path.join(transcripts, 'ses-vsc.jsonl'), saved = readFileSync(askFile, 'utf8');
  writeFileSync(vsc, '{}\n');
  // the chat followed a VS Code copy: pinned to it, but the copy is not in copies
  writeFileSync(askFile, JSON.stringify({ ...JSON.parse(saved), current: { id: 'ses-vsc', base: 'ses-mine', copy: false }, copies: [], bases: {}, fork: false }));
  try {
    assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
    // a long message: the tab's last text is cut to 120 characters
    const text = 'fork the vs code copy ' + 'a'.repeat(130);
    assert.deepEqual(await post('/api/chat/send', { ...who, text }), { ok: true });
    await until(async () => (await chat()).current?.id === 'ses-copy', 'the new copy');
    await until(async () => !(await chat()).busy, 'the end of the turn');
    const st = await chat();
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-mine', 'run'], ['ses-vsc', 'copy'], ['ses-copy', 'copy']]);
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).bases['ses-vsc'], 'ses-mine');
    const tab = st.tabs.find((t) => t.id === 'ses-copy');
    assert.equal(tab.last, text.slice(0, 120));
    assert.equal(tab.at, statSync(path.join(transcripts, 'ses-copy.jsonl')).mtimeMs, 'at is the transcript mtime');
  } finally {
    await post('/api/chat/stop', who);
    for (let i = 0; i < 100 && (await chat()).busy; i++) await sleep(100);
    await post('/api/chat/new', who);
    writeFileSync(askFile, saved);
    rmSync(vsc, { force: true });
  }
});

test('a pipeline run continued in VS Code: the run tab is the run session, and a click on it stays there', async () => {
  const root = path.join(tmp, 'vscpipe'), slug = '20261129-000000-vsc-pipe', q = 'project=vscpipe&slug=' + slug;
  const who = { project: 'vscpipe', slug };
  const wt = path.join(tmp, 'worktrees', 'vscpipe', slug);
  const dir = path.join(home, '.claude', 'projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  mkdirSync(wt, { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(path.join(root, '.plans', slug + '.md'), '# VS Code pipe\n');
  const you = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, timestamp: '2026-11-29T10:00:00Z' }) + '\n';
  const run = path.join(dir, 'ses-run.jsonl'), vsc = path.join(dir, 'ses-vsc.jsonl');
  writeFileSync(run, you('run the plan'));
  // a long copy: its last message is far before the end, so the tab text reads more than the end
  const filler = (JSON.stringify({ type: 'progress', data: 'x'.repeat(1000) }) + '\n').repeat(300);
  writeFileSync(vsc, you('go on in vs code') + filler);
  const old = new Date(Date.now() - 120000), mid = new Date(Date.now() - 60000);
  utimesSync(run, old, old);
  utimesSync(vsc, mid, mid);
  writeFileSync(path.join(dir, '.vscode-copies.json'), JSON.stringify({ 'ses-run': 'ses-vsc' }));
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'vscpipe', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'vscpipe', 'ask', slug + '.json');
  const chat = async () => (await get('/api/chat?' + q)).json();
  try {
    let st = await chat();
    // no tab picked: the chat opens the VS Code copy, as before, and the run session has the run tab
    assert.equal(st.latest, 'ses-vsc');
    assert.equal(st.session, 'ses-vsc');
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-run', 'run'], ['ses-vsc', 'copy']]);
    assert.equal(st.tabs[1].last, 'go on in vs code', 'found before the last 256 KB');
    assert.equal(st.tabs[0].last, 'run the plan');
    // a click on the run tab stays on the run session, though its VS Code copy is newer
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-run' }), { ok: true });
    st = await chat();
    assert.equal(st.current.id, 'ses-run');
    assert.equal(st.session, 'ses-run');
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-run', 'run'], ['ses-vsc', 'copy']], 'the copy keeps its tab');
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).bases['ses-vsc'], 'ses-run');
    // back to the copy, then to the run again: the run tab still wins
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-vsc' }), { ok: true });
    assert.equal((await chat()).current.id, 'ses-vsc');
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-run' }), { ok: true });
    assert.equal((await chat()).current.id, 'ses-run');
    // you go on in the VS Code copy after the click: the chat follows it again
    const later = new Date(Date.now() + 60000);
    utimesSync(vsc, later, later);
    assert.equal((await chat()).current.id, 'ses-vsc');
  } finally {
    writeFileSync(reg, was);
    rmSync(askFile, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a new step refreshes the log, so a queued message the agent has read moves above the step', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  await sleep(1500);   // the last turn's own late history events are over
  const ctl = new AbortController();
  const ev = await fetch(`http://127.0.0.1:${port}/api/chat/events?${q}`, { signal: ctl.signal });
  let text = '';
  const read = (async () => { for await (const c of ev.body) text += Buffer.from(c).toString(); })().catch(() => {});
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'step only' }), { ok: true });
  const afterStep = () => { const at = text.indexOf('"reset":true'); return at < 0 ? '' : text.slice(at); };
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline && !afterStep().includes('event: history')) await sleep(50);
  ctl.abort();
  await read;
  assert.match(afterStep(), /event: history/);
  const until = Date.now() + 5000;
  while (Date.now() < until && (await (await get('/api/chat?' + q)).json()).busy) await sleep(100);
});

test('an open chat gets a history event when another program writes its transcript', async () => {
  const q = 'project=demo&slug=demo-plan';
  await sleep(1500);   // the last turn's own late history events are over
  const { session, busy } = await (await get('/api/chat?' + q)).json();
  assert.equal(busy, false);
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const ctl = new AbortController();
  const ev = await fetch(`http://127.0.0.1:${port}/api/chat/events?${q}`, { signal: ctl.signal });
  let text = '';
  const read = (async () => { for await (const c of ev.body) text += Buffer.from(c).toString(); })().catch(() => {});
  // no change: the check sends nothing
  await sleep(2500);
  const quiet = text;
  assert.doesNotMatch(quiet, /event: history/, 'no history event without a change');
  // a VS Code copy or a terminal session writes the transcript
  appendFileSync(file, JSON.stringify({ type: 'user', message: { content: 'typed in VS Code' }, timestamp: new Date().toISOString() }) + '\n');
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !text.slice(quiet.length).includes('event: history')) await sleep(50);
  ctl.abort();
  await read;
  const after = text.slice(quiet.length);
  assert.match(after, /event: history/);
  assert.match(after, /event: state/, 'the header and tabs get the new state too');
  const h = await (await get('/api/chat/history?' + q)).json();
  assert.ok(h.items.some((it) => it.text === 'typed in VS Code'));
});

test("the chat shows a subagent's report as one folded row, whichever way it arrived", async () => {
  const q = 'project=demo&slug=demo-plan';
  const { session } = await (await get('/api/chat?' + q)).json();
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const frame = (title) => '<agent-message from="a13bf">\n[Subagent hand-back] It is model output. The report follows:\n  ## ' + title + '\n  \n  **Verdict:** GAPS\n    - nested\n</agent-message>';
  const before = (await (await get('/api/chat/history?' + q)).json()).total;
  appendFileSync(file, [
    { type: 'attachment', attachment: { type: 'queued_command', prompt: frame('Queued review') } },
    { type: 'user', isMeta: true, message: { content: 'Another Claude session sent a message:\n' + frame('Idle review') + '\n\nThat "other Claude session" is an agent.' } },
    { type: 'attachment', attachment: { type: 'queued_command', prompt: '<agent-message from="a13bf">\na typed note' } },
  ].map((o) => JSON.stringify(o) + '\n').join(''));

  const items = (await (await get('/api/chat/history?' + q)).json()).items.filter((it) => it.i >= before);
  assert.deepEqual(items.map((it) => [it.k, it.text]), [
    ['note', 'Subagent report: Queued review'],
    ['note', 'Subagent report: Idle review'],
    ['you', '<agent-message from="a13bf">\na typed note'],
  ]);
  assert.equal(items[0].body, '## Queued review\n\n**Verdict:** GAPS\n  - nested', 'the frame and the added indent are gone');
  assert.equal(items[1].report, true);
  assert.ok(!items[1].body.includes('other Claude session'), 'what the harness adds after the report is left out');
});

test('the chat shows the picture that a Read of an image gave back', async () => {
  const q = 'project=demo&slug=demo-plan';
  const { session } = await (await get('/api/chat?' + q)).json();
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), line = '0000000a-0000-4000-8000-00000000000a';
  const before = (await (await get('/api/chat/history?' + q)).json()).total;
  appendFileSync(file, [
    { type: 'assistant', message: { id: 'm-img', content: [{ type: 'tool_use', id: 'toolu_img1', name: 'Read', input: { file_path: '/tmp/shot.png' } }] } },
    { type: 'user', uuid: line, message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_img1',
      content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }] }] } },
  ].map((o) => JSON.stringify(o) + '\n').join(''));

  const [tool] = (await (await get('/api/chat/history?' + q)).json()).items.filter((it) => it.i >= before);
  assert.deepEqual([tool.k, tool.out, tool.img, tool.imgs, tool.imgTool], ['tool', '[image]', line, 1, 'toolu_img1']);
  const res = await get('/api/chat/image?' + q + '&uuid=' + line + '&tool=toolu_img1&n=0');
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  assert.equal((await get('/api/chat/image?' + q + '&uuid=' + line + '&tool=toolu_other&n=0')).status, 404, 'only the named call');
  assert.equal((await get('/api/chat/image?' + q + '&uuid=' + line + '&n=0')).status, 404, 'not a picture of the message itself');
});

test('archives a plan and puts it back', async () => {
  assert.equal((await post('/api/clear-run', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal((await post('/api/archive', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal(existsSync(path.join(plansDir, 'done', 'demo-plan.md')), true);
  assert.equal((await onlyPlan()).archived, true);

  assert.equal((await post('/api/unarchive', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal(existsSync(path.join(plansDir, 'demo-plan.md')), true);
  assert.equal((await onlyPlan()).archived, undefined);
});

test('scan suggests unregistered repos with a readiness level and a fix for each gap', async () => {
  const ws = path.join(tmp, 'ws');
  const ready = path.join(ws, 'acme', 'ready-repo');           // grouped → client "Acme"
  for (const d of ['.git', '.plans', '.claude/scripts', '.claude/skills/implement'])
    mkdirSync(path.join(ready, d), { recursive: true });
  writeFileSync(path.join(ready, '.plans', 'first.md'), '# Plan: First\n');
  writeFileSync(path.join(ready, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(npm test)'] } }));
  writeFileSync(path.join(ready, '.claude', 'scripts', 'run-skill.sh'), '#!/usr/bin/env bash\n');
  writeFileSync(path.join(ready, '.claude', 'skills', 'implement', 'SKILL.md'), '---\nname: implement\n---\n');
  writeFileSync(path.join(ready, 'CLAUDE.md'), '# Rules\n');
  const bare = path.join(ws, 'bare-repo');
  mkdirSync(path.join(bare, '.git'), { recursive: true });
  mkdirSync(path.join(bare, 'node_modules', 'dep', '.git'), { recursive: true }); // never descended into

  const scan = await (await get('/api/scan?dir=' + encodeURIComponent(ws))).json();
  const byName = Object.fromEntries(scan.candidates.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(byName).sort(), ['bare-repo', 'ready-repo']);
  // ready to launch; the one tip left is that it was set up by hand, not with /bootstrap-project
  assert.equal(byName['ready-repo'].level, 'amber');
  assert.deepEqual(byName['ready-repo'].checks.filter((c) => !c.ok).map((c) => c.id), ['bootstrap']);
  assert.equal(byName['ready-repo'].client, 'Acme');
  const b = byName['bare-repo'];
  assert.equal(b.level, 'red');
  const failing = b.checks.filter((c) => !c.ok).map((c) => c.id).sort();
  assert.deepEqual(failing, ['allow', 'bootstrap', 'claudemd', 'launch', 'plans', 'plansDir', 'skills']);
  assert.ok(b.checks.filter((c) => !c.ok).every((c) => c.fixPrompt || c.fixCmd), 'every gap has a fix');
  assert.match(b.fixAll, /^Get this repository ready/);

  // the already-registered fixture repo is not suggested again
  const again = await (await get('/api/scan?dir=' + encodeURIComponent(tmp))).json();
  assert.ok(!again.candidates.some((c) => c.root === repo));
  assert.equal((await get('/api/scan?dir=' + encodeURIComponent(path.join(tmp, 'nope')))).status, 400);
});

test('adding a project keeps existing entries and registers the wrapper launcher', async () => {
  const ready = path.join(tmp, 'ws', 'acme', 'ready-repo');
  const r = await post('/api/add-project', { root: ready, name: 'ready-repo', client: 'Acme', plansDir: path.join(ready, '.plans') });
  assert.equal(r.ok, true);
  assert.equal((await post('/api/add-project', { root: ready, name: 'other' })).ok, false, 'same root twice');
  assert.equal((await post('/api/add-project', { root: path.join(tmp, 'ws', 'bare-repo'), name: 'demo' })).ok, false, 'name taken');

  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.deepEqual(reg.map((e) => e.name), ['demo', 'ready-repo']);
  assert.deepEqual(reg[1].launchers, [{ label: 'Implement', cmd: 'bash .claude/scripts/run-skill.sh implement {plan}' }]);

  const s = await state();
  assert.equal(s.find((p) => p.name === 'ready-repo').setupLevel, 'amber');  // only the bootstrap tip
  assert.equal(s.find((p) => p.name === 'ready-repo').bootstrap, 'missing');
  assert.equal(s.find((p) => p.name === 'demo').setupLevel, 'red');  // fixture has no .git, no launcher
});

// fetch() forbids setting Host, so raw http.request plays the hostile browser here
const raw = (method, p, headers, data, toPort = port) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port: toPort, method, path: p, headers }, (res) => {
    res.resume(); res.on('end', () => resolve(res.statusCode));
  });
  r.on('error', reject);
  r.end(data);
});

test('refuses requests from other websites and from unknown host names', async () => {
  const self = `127.0.0.1:${port}`;
  const launchers = JSON.stringify({ project: 'demo', launchers: [{ label: 'x', cmd: 'touch pwned' }] });
  const registry = async () => (await get('/api/registry')).text();
  const before = await registry();
  // a page on another site POSTing a launcher (text/plain → no CORS preflight)
  assert.equal(await raw('POST', '/api/launchers', { Host: self, Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, launchers), 403);
  assert.equal(await raw('POST', '/api/launchers', { Host: self, Origin: 'null' }, launchers), 403);
  assert.equal(await raw('GET', '/api/state', { Host: self, 'Sec-Fetch-Site': 'cross-site' }), 403);
  // DNS rebinding: a public name resolving to 127.0.0.1
  assert.equal(await raw('GET', '/api/state', { Host: `evil.example:${port}` }), 403);
  assert.equal(await registry(), before, 'nothing was saved');

  // the dashboard's own page, under every local name it is served on
  assert.equal(await raw('GET', '/api/state', { Host: self, 'Sec-Fetch-Site': 'same-origin' }), 200);
  assert.equal(await raw('GET', '/api/state', { Host: `localhost:${port}` }), 200);
  assert.equal(await raw('GET', '/', { Host: `shipyard.localhost:${port}`, 'Sec-Fetch-Site': 'none' }), 200);
  assert.equal(await raw('POST', '/api/meta', { Host: self, Origin: `http://${self}`, 'Content-Type': 'application/json' },
    JSON.stringify({ project: 'demo', slug: 'demo-plan', status: 'todo', tags: [] })), 200);
});

// ---- the route table (server.mjs ROUTES, router.mjs findRoute()): one row per method and exact path ----
const rtSend = (method, p, bodyText) => fetch(`http://127.0.0.1:${port}${p}`, {
  method, headers: { 'Content-Type': 'application/json' }, body: bodyText,
});
const rtAnswer = async (r) => ({ status: r.status, body: await r.json() });

test('route table: a GET-only row takes no POST, and an unknown path is 404 for each method', async () => {
  assert.equal((await get('/api/scout')).status, 200);
  // changed: a POST to a GET-only path was a 400 `bad request` (the body had no project and slug)
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/scout', '{}')), { status: 404, body: { error: 'not found' } });
  // changed: an unknown POST path was a 400 `bad request`; this case fails on the old if-chain
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/nope', '{}')), { status: 404, body: { error: 'not found' } });
  // changed: a JSON null body was a 500 (b.project of null); the body of an unknown path is not read now
  assert.equal((await rtSend('POST', '/api/nope', 'null')).status, 404);
  assert.deepEqual(await rtAnswer(await get('/api/nope')),{ status: 404, body: { error: 'not found' } });
  // changed: a GET chat path with no row was a 400 `bad request` (the startsWith('/api/chat') block)
  assert.equal((await get('/api/chat/nope')).status, 404);
});

test('route table: a * row takes any method and does not read the body', async () => {
  const r = await rtSend('POST', '/api/state', '{}');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(await r.json()), 'POST /api/state gives the plan list');
  assert.equal((await rtSend('POST', '/api/state', 'null')).status, 200);
  assert.equal(await raw('HEAD', '/api/state', { Host: `127.0.0.1:${port}` }), 200);
});

test('route table: one path with a GET row and a POST row', async () => {
  assert.equal((await get('/api/launch-gate')).status, 200);
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/launch-gate', JSON.stringify({ maxRuns: 0 }))),
    { status: 400, body: { error: 'maxRuns must be 1 to 50' } });
});

test('start order: POST /api/start-order saves the order and /api/state gives each plan its place', async () => {
  const f = path.join(home, '.claude', 'pipeline-dashboard', 'start-order.json');
  try {
    assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/start-order', JSON.stringify({ order: 'x/y' }))),
      { status: 400, body: { error: 'order must be a list of <project>/<slug>' } });
    assert.equal((await rtSend('POST', '/api/start-order', JSON.stringify({ order: ['../x', 'a/b'] }))).status, 400);
    assert.equal((await rtSend('POST', '/api/start-order', JSON.stringify({ order: ['a/b', 'a/b'] }))).status, 400);
    assert.ok(!existsSync(f), 'a bad order writes no file');
    const p = await onlyPlan();
    const order = ['other-proj/first-plan', p.key];
    assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/start-order', JSON.stringify({ order }))),
      { status: 200, body: { ok: true, order } });
    assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { order });
    const after = await onlyPlan();
    assert.equal(after.startRank, 1);
    // the watcher is off here: no plan is known to be ready, so nothing holds the plan
    assert.equal(after.startAfter, null);
  } finally { rmSync(f, { force: true }); }
});

test('route table: planPost() and chatPost() check the body before the handler', async () => {
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/archive', JSON.stringify({ project: 'nope', slug: 'x' }))),
    { status: 400, body: { error: 'bad request' } });
  // a body that is not JSON: body() gives {}, so the planPost() check answers
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/archive', 'not json')), { status: 400, body: { error: 'bad request' } });
  // a JSON null body on a POST row: as before the table, b.project of null is a 500 (plan step 7 keeps it)
  assert.equal((await rtSend('POST', '/api/archive', 'null')).status, 500);
  // the chatKind() branch of chatPost(): an unknown group
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/chat/send', JSON.stringify({ group: 'nope', slug: 'conductor', text: 'hi' }))),
    { status: 400, body: { error: 'bad request' } });
});

test('route table: the cross-site check stays before the route lookup', async () => {
  const h = { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example', 'Content-Type': 'text/plain' };
  assert.equal(await raw('POST', '/api/nope', h, '{}'), 403);
  assert.equal(await raw('POST', '/api/launchers', h, '{}'), 403);
  assert.equal(await raw('POST', '/api/pr-action', h, '{}'), 403);
  assert.equal(await raw('POST', '/api/local-push', h, '{}'), 403);
});

// the rows that no other test calls over HTTP (the route inventory of the run report): a read gets a status code,
// a row that writes gets a bad request that writes nothing
test('route table: the rows with no other HTTP test answer through the table', async () => {
  assert.equal((await get('/api/onboarding')).status, 200);
  assert.equal((await get('/api/discover?project=nope')).status, 400);
  assert.deepEqual(await rtAnswer(await get('/api/report?project=demo&slug=a%20b')), { status: 400, body: { error: 'bad request' } });
  assert.equal((await get('/api/pr?project=demo&number=x')).status, 400);
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/vscode-project', JSON.stringify({ project: 'nope' }))),
    { status: 400, body: { error: 'bad project' } });
  assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/vscode', JSON.stringify({ project: 'nope', slug: 'x' }))),
    { status: 400, body: { error: 'bad request' } });
});

test('route table: no handler reads the path (the if-chain is gone)', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(src, /url\.pathname ===/);
  assert.match(src, /const ROUTES = \[/);
  assert.match(src, /const routeErrs = routeProblems\(ROUTES\);\nif \(routeErrs\.length\) \{ console\.error\('Bad route table:\\n' \+ routeErrs\.join\('\\n'\)\); process\.exit\(1\); \}/,
    'the server checks its own table at startup and exits 1 on a problem');
  // the old chain picked push or discard in one line; each row now calls its own function (a swap would push on Discard)
  const github = readFileSync(path.join(path.dirname(SCRIPT), 'routes', 'github.mjs'), 'utf8');
  const row = (p) => pageBlock(github, "path: '" + p + "'", '}) },');
  assert.match(row('/api/local-push'), /await localPush\(proj, b\.slug, b\)/);
  assert.doesNotMatch(row('/api/local-push'), /localDiscard/);
  assert.match(row('/api/local-discard'), /await localDiscard\(proj, b\.slug, b\)/);
  assert.doesNotMatch(row('/api/local-discard'), /localPush/);
});

test('route table: the PR, board and local changes rows live in routes/github.mjs, not in server.mjs', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  for (const name of ['readBoard', 'prDetail', 'runPrAction', 'localFor']) assert.doesNotMatch(src, new RegExp('const ' + name + ' '), name);
  for (const p of ['/api/pr', '/api/pr-diff', '/api/pr-image', '/api/pr-file', '/api/local', '/api/local-file', '/api/board',
    '/api/pr-refresh', '/api/pr-action', '/api/local-push', '/api/local-discard', '/api/questions/trusted'])
    assert.ok(!src.includes("path: '" + p + "'"), p);
  assert.ok(src.includes('...github.routes'));
  assert.ok(src.includes('githubRoutes(CTX)'));
});

test('the launch queue and the run actions live in routes/launch.mjs: server.mjs only calls launch.*', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  for (const decl of ['const startFromLine', 'const runLauncher', 'const launchGeneric', 'const cleanup =', 'const runLanes'])
    assert.ok(!src.includes(decl), decl);
  for (const p of ['/api/launch', '/api/unqueue', '/api/resume', '/api/cleanup', '/api/lanes'])
    assert.ok(!src.includes("path: '" + p + "'"), p);
  for (const call of ['...launch.routes', 'launch.queueTick', 'launch.withStartLock(', 'launch.busy()'])
    assert.ok(src.includes(call), call);
  assert.match(src, /^const planWaits = /m, 'planWaits() stays in server.mjs');
  assert.match(src, /^const runTestTick = /m, 'the test tick stays in server.mjs');
});

// ---- Shipyard: GET /api/app and POST /api/app/build (the fake build program, FAKE_BUILD) ----
const PLANS_MAC = path.join(path.dirname(SCRIPT), '..', 'plans-mac');
const appBuildFile = (ext) => path.join(home, '.claude', 'pipeline-dashboard', 'app-build.' + ext);
const appState = async (p = port) => (await fetch(`http://127.0.0.1:${p}/api/app`)).json();
const buildPost = (p = port) => fetch(`http://127.0.0.1:${p}/api/app/build`, { method: 'POST' }).then((r) => r.json());
const buildMode = (m) => writeFileSync(path.join(ghDir, 'build-mode'), m);
const buildCalls = () => { try { return readFileSync(path.join(ghDir, 'build-calls.log'), 'utf8').trim().split('\n').filter(Boolean).length; } catch { return 0; } };
const waitFor = async (fn, what, ms = 15000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
  throw new Error('timed out waiting for ' + what);
};
const buildEnd = () => waitFor(async () => { const b = (await appState()).build; return b && b.state !== 'running' && b; }, 'the build to end');
// deadPid() (the bootstrap upgrade tests below) gives the PID of a process that has ended
const clearBuildFiles = () => { for (const e of ['json', 'log', 'exit', 'lock']) rmSync(appBuildFile(e), { force: true }); };

test('GET /api/app gives the boot id, the hash of the shell source and no build; the page carries the boot id', async () => {
  const { shellHash } = await import('../../plans-mac/build.mjs');
  const a = await appState();
  assert.equal(typeof a.boot, 'string');
  assert.ok(a.boot.length > 0);
  assert.equal(a.shellHash, shellHash(PLANS_MAC));
  assert.match(a.shellHash, /^[0-9a-f]{64}$/);
  assert.equal(a.build, null);
  const page = await pageText();
  assert.ok(page.includes('const PAGE_BOOT = ' + JSON.stringify(a.boot) + ';'), 'the page has the boot of its server');
  // the test server has DASH_NO_NOTIFY=1 and the watcher off: the page keeps its own notifications
  assert.ok(page.includes('const SERVER_RINGS = {"asks":false,"runs":false};'));
  // the slug of lead chat slot 1 comes from conductor.mjs (plan 3f D6)
  assert.ok(page.includes('const LEAD_SLUG = ' + JSON.stringify(LEAD_SLUG) + ';'), 'the page has the server LEAD_SLUG');
  assert.ok(page.includes('const EVENTS_HEAD = ' + JSON.stringify(EVENTS_HEAD) + ';'), 'the page has the server EVENTS_HEAD');
  await stop(server);
  server = await start();
  const b = await appState();
  assert.notEqual(b.boot, a.boot, 'a restart gives a new boot id');
  assert.ok((await pageText()).includes('const PAGE_BOOT = ' + JSON.stringify(b.boot) + ';'));
  // only GET and POST /api/app/build exist
  assert.equal((await get('/api/app/build')).status, 404);
});

test('POST /api/app/build runs one build: a second POST is refused, the lock holds the build PID, and the state goes running → done', async () => {
  clearBuildFiles();
  buildMode('slow');
  const calls = buildCalls();
  assert.deepEqual(await buildPost(), { ok: true });
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  const pid = await waitFor(() => { try { const t = readFileSync(appBuildFile('lock'), 'utf8'); return /^\d+$/.test(t) && +t; } catch { return false; } }, 'the PID in the lock');
  assert.doesNotThrow(() => process.kill(pid, 0), 'the lock PID lives');
  assert.match(execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }), /^app-build/);
  const running = (await appState()).build;
  assert.equal(running.state, 'running');
  assert.equal(running.endedAt, null);
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /building…/);
  assert.match(b.output, /done/);
  const { shellHash } = await import('../../plans-mac/build.mjs');
  assert.equal(b.hash, shellHash(PLANS_MAC));
  assert.ok(b.startedAt && b.endedAt);
  assert.equal(readFileSync(appBuildFile('exit'), 'utf8'), '0');
  assert.ok(!existsSync(appBuildFile('lock')), 'the build removed its lock');
  assert.equal(buildCalls(), calls + 1);
});

test('POST /api/app/build on two servers at the same time starts one build', async () => {
  buildMode('slow');
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await start(p2, q2);
  try {
    const calls = buildCalls();
    const r = await Promise.all([buildPost(port), buildPost(p2)]);
    assert.equal(r.filter((x) => x.ok).length, 1, JSON.stringify(r));
    assert.deepEqual(r.find((x) => !x.ok), { ok: false, output: 'A build is already running.' });
    await buildEnd();
    assert.equal(buildCalls(), calls + 1);

    // a stale lock (its PID is gone) and two POSTs at the same time: one moves it away and builds, the other is refused
    writeFileSync(appBuildFile('lock'), String(await deadPid()));
    const r2 = await Promise.all([buildPost(port), buildPost(p2)]);
    assert.equal(r2.filter((x) => x.ok).length, 1, JSON.stringify(r2));
    assert.equal((await buildEnd()).state, 'done');
    assert.equal(buildCalls(), calls + 2);
  } finally {
    await stop(second);
  }
});

test('build state files: bad JSON reads as none, and stale locks (old and empty, a PID of another program, a gone PID) do not block', async () => {
  buildMode('ok');
  clearBuildFiles();
  writeFileSync(appBuildFile('json'), 'not json');
  const a = await get('/api/app');
  assert.equal(a.status, 200);
  assert.equal((await a.json()).build, null);
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // an empty lock older than 60 s: the shell never started
  writeFileSync(appBuildFile('lock'), '');
  const old = new Date(Date.now() - 120000);
  utimesSync(appBuildFile('lock'), old, old);
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // a young empty lock: the shell may still start, so it holds
  writeFileSync(appBuildFile('lock'), '');
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  rmSync(appBuildFile('lock'));

  // a live PID of a program that is not a build (this test process)
  writeFileSync(appBuildFile('lock'), String(process.pid));
  assert.notEqual((await appState()).build.state, 'running');
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // the build PID is gone and it wrote no exit file
  writeFileSync(appBuildFile('json'), JSON.stringify({ startedAt: new Date().toISOString(), hash: 'abc' }));
  rmSync(appBuildFile('exit'), { force: true });
  writeFileSync(appBuildFile('lock'), String(await deadPid()));
  const b = (await appState()).build;
  assert.equal(b.state, 'failed');
  assert.match(b.output, /The build stopped\.$/);
  assert.equal(b.hash, 'abc');
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');
});

test('a failed build shows its error, and a long output keeps its last 4000 characters', async () => {
  buildMode('fail');
  assert.deepEqual(await buildPost(), { ok: true });
  const f = await buildEnd();
  assert.equal(f.state, 'failed');
  assert.match(f.output, /error: swiftc failed/);
  assert.equal(readFileSync(appBuildFile('exit'), 'utf8'), '1');
  buildMode('long');
  assert.deepEqual(await buildPost(), { ok: true }, 'a failed build does not block the next one');
  const l = await buildEnd();
  assert.equal(l.state, 'failed');
  assert.match(l.output, /error: the last line\n?$/);
  assert.ok(l.output.length <= 4000, 'at most 4000 characters, got ' + l.output.length);
  assert.doesNotMatch(l.output, /line 0 \./, 'the start of the output is cut');
});

test('GET /api/app hides a secret that the build printed (redact() on each line)', async () => {
  buildMode('secret');
  assert.deepEqual(await buildPost(), { ok: true });
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /signing with token=\[redacted\]/);
  assert.doesNotMatch(b.output, /sk-test-0000/);
});

test('a server restart during a build: the new server refuses a second build and then reads the end state', async () => {
  buildMode('slow');
  const calls = buildCalls();
  assert.deepEqual(await buildPost(), { ok: true });
  await stop(server);
  server = await start();
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /building…\ndone/);
  assert.equal(buildCalls(), calls + 1);
});

test('the build endpoints refuse other websites, and the server refuses a build off macOS', async () => {
  const self = `127.0.0.1:${port}`;
  const calls = buildCalls();
  assert.equal(await raw('POST', '/api/app/build', { Host: self, Origin: 'https://evil.example.test' }), 403);
  assert.equal(await raw('POST', '/api/app/build', { Host: self, 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await raw('GET', '/api/app', { Host: self, Origin: 'https://evil.example.test' }), 403);
  assert.equal(await raw('GET', '/api/app', { Host: self, 'Sec-Fetch-Site': 'cross-site' }), 403);
  await sleep(300);
  assert.equal(buildCalls(), calls, 'no build started');
  // the test servers always have DASH_BUILD_APP, so the off-macOS refusal is read from the source
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /const appBuildStart = \(\) => \{\s*if \(process\.platform !== 'darwin' && !process\.env\.DASH_BUILD_APP\) return \{ ok: false, output: 'Shipyard builds only on macOS\.' \};/);
});

test('a conductor or lead chat ask rings without Allow / Deny and opens its group checklist (source check: the conductor harness has no notifier)', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  const fn = src.slice(src.indexOf('const noteAsk = '), src.indexOf('\n};\n', src.indexOf('const noteAsk = ')));
  assert.ok(fn.length > 0, 'server.mjs has noteAsk');
  // POST /api/chat/answer takes a conductor answer only with `group` and a lead answer only with `lead`, so the buttons would always fail
  assert.match(fn, /const extra = full && ASK_BUTTONS\.has\(tool\) && !proj\.isGroup && !proj\.isLead \? \['-askProject'/);
  // ?sel=group:<name>/conductor and ?sel=lead:<name>/lead find no plan; ?checklist=<group> opens the checklist (the conductor chat, the lead line with Open)
  assert.match(fn, /const query = proj\.isGroup \|\| proj\.isLead \? '\?checklist=' \+ encodeURIComponent\(proj\.group\) : selQuery\(proj, slug\);/);
  assert.match(fn, /notifySend\([^\n]*, query, \{ extra, group: 'plans-ask-' \+ id \}\)/);
  const page = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(page, /const ckq = q\.get\('checklist'\);/, 'the page opens ?checklist=<group>');
  // the start runs the link actions of its own URL; a notification click in Shipyard runs them through openUrl()
  assert.match(page, /\nlinkActions\(location\.search\);\n/);
  assert.match(page, /function openUrl\(href\) \{[\s\S]*?history\.pushState[\s\S]*?linkActions\(u\.search\);\n\s*return true;/);
  assert.match(page, /appStatus, openUrl \};/, 'openUrl is a window.dashboard hook');
});

test('notifierArgsFor: only Shipyard and a custom DASH_NOTIFIER get the ask flags, never terminal-notifier', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  const m = src.match(/^const notifierArgsFor = .*;$/m);
  assert.ok(m, 'server.mjs has notifierArgsFor');
  const SHIP = '/home-x/Applications/Shipyard.app/Contents/MacOS/Shipyard';
  const forFile = new Function('SHIPYARD_NOTIFIER', m[0] + '\nreturn notifierArgsFor;')(SHIP);
  const args = ['-title', 't', '-message', 'm'], extra = ['-askProject', 'acme', '-askSlug', 'one', '-askId', 'req-test-1'];
  assert.deepEqual(forFile(SHIP, args, extra, undefined), [...args, ...extra]);
  assert.deepEqual(forFile('/opt/homebrew/bin/terminal-notifier', args, extra, undefined), args);
  assert.deepEqual(forFile('/usr/local/bin/terminal-notifier', args, extra, undefined), args);
  assert.deepEqual(forFile('/x/notifier', args, extra, '/x/notifier'), [...args, ...extra], 'a custom DASH_NOTIFIER');
  assert.deepEqual(forFile('/usr/local/bin/terminal-notifier', args, extra, ''), args, 'no custom notifier: an empty value matches nothing');
  // notifySend gives notifyFirst this selector
  assert.match(src, /notifyFirst\(custom \? \[custom\] : NOTIFIERS, \(f\) => notifierArgsFor\(f, args, extra, custom\)\)/);
});

test('moveStaleBuildLock: moves the stale lock away, and puts back a lock that another server made in between', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  const m = src.match(/^const moveStaleBuildLock = \(old\) => \{[\s\S]*?\n\};$/m);
  assert.ok(m, 'server.mjs has moveStaleBuildLock');
  const dir = mkdtempSync(path.join(tmp, 'lock-'));
  const APP_BUILD = { lock: path.join(dir, 'app-build.lock') };
  const fs = { renameSync, readFileSync, statSync, linkSync, unlinkSync };
  const move = new Function('APP_BUILD', 'renameSync', 'readFileSync', 'statSync', 'linkSync', 'unlinkSync', m[0] + '\nreturn moveStaleBuildLock;')(
    APP_BUILD, fs.renameSync, fs.readFileSync, fs.statSync, fs.linkSync, fs.unlinkSync);
  const judge = () => ({ text: readFileSync(APP_BUILD.lock, 'utf8').trim(), mtimeMs: statSync(APP_BUILD.lock).mtimeMs });
  // the lock is the one judged stale: it goes, and no moved copy stays
  writeFileSync(APP_BUILD.lock, '99999');
  assert.equal(move(judge()), true);
  assert.ok(!existsSync(APP_BUILD.lock));
  assert.deepEqual(readdirSync(dir), []);
  // another server replaced it after the check (new text): it comes back, and the caller refuses
  writeFileSync(APP_BUILD.lock, '99999');
  const old = judge();
  writeFileSync(APP_BUILD.lock, '');
  assert.equal(move(old), false);
  assert.equal(readFileSync(APP_BUILD.lock, 'utf8'), '', 'the new lock is back in place');
  assert.deepEqual(readdirSync(dir), ['app-build.lock']);
  // no lock any more (another server moved it first): refuse
  rmSync(APP_BUILD.lock);
  assert.equal(move(old), false);
  rmSync(dir, { recursive: true, force: true });
});

test('GET /api/app reads only the end of a big build log', async () => {
  clearBuildFiles();
  mkdirSync(path.dirname(appBuildFile('json')), { recursive: true });
  writeFileSync(appBuildFile('json'), JSON.stringify({ startedAt: new Date().toISOString(), hash: 'abc' }));
  // 200 KB of old lines, then the last line; the exit file says the build failed
  writeFileSync(appBuildFile('log'), ('old line ' + 'x'.repeat(90) + '\n').repeat(2000) + 'error: the very last line\n');
  writeFileSync(appBuildFile('exit'), '1');
  const b = (await appState()).build;
  assert.equal(b.state, 'failed');
  assert.match(b.output, /error: the very last line\n?$/);
  assert.ok(b.output.length <= 4000);
  // the 4000-character cut can start in a line; every line after the first is a whole line of the log
  for (const l of b.output.split('\n').slice(1).filter(Boolean)) assert.match(l, /^(old line x{90}|error: the very last line)$/);
  clearBuildFiles();
});

test('a pipeline launch shows as starting, then as failed with the launcher output', async () => {
  const pipe = path.join(tmp, 'pipe-repo');
  mkdirSync(path.join(pipe, '.plans'), { recursive: true });
  mkdirSync(path.join(pipe, '.claude', 'scripts'), { recursive: true });
  writeFileSync(path.join(pipe, '.plans', 'pipe-plan.md'), '# Plan: Pipe\n');
  // stands in for the repo's auto-pipeline.sh stopping during its own setup
  writeFileSync(path.join(pipe, '.claude', 'scripts', 'auto-pipeline.sh'),
    'sleep 1\necho "FATAL: pnpm is not runnable"\nexit 1\n');
  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.equal((await post('/api/registry', { projects: [...reg, { name: 'pipe', root: pipe, launchers: [] }] })).ok, true);
  const pipePlan = async () => (await state()).find((p) => p.name === 'pipe').plans[0];

  assert.deepEqual(await post('/api/launch', { project: 'pipe', items: [{ slug: 'pipe-plan', mode: 'verify' }] }), { ok: true });
  assert.equal((await pipePlan()).launch.state, 'starting', 'shown before the launcher has done anything');

  const deadline = Date.now() + 10000;
  let p;
  do { await sleep(200); p = await pipePlan(); } while (Date.now() < deadline && p.launch.state === 'starting');
  assert.equal(p.launch.state, 'failed');
  assert.match(p.launch.output, /FATAL: pnpm is not runnable/);
});

// a pipeline repo whose auto-pipeline.sh only records the arguments it was given;
// `describe` is the JSON its --describe case prints, or null for a script without one
const pipeRepo = async (name, describe, plans) => {
  const root = path.join(tmp, name);
  mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  for (const slug of plans) writeFileSync(path.join(root, '.plans', slug + '.md'), '# Plan: ' + slug + '\n');
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'),
    (describe ? `case "$1" in\n  --describe) echo '${JSON.stringify(describe)}'; exit 0 ;;\nesac\n` : '') +
    'echo "$*" >> "$(dirname "$0")/args.log"\n');
  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.equal((await post('/api/registry', { projects: [...reg, { name, root, launchers: [] }] })).ok, true);
  return root;
};
const report = (root, slug, lines) =>
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), '# Auto-run: ' + slug + '\n\n' + lines.join('\n') + '\n');

test('a run gives the start of its last pipeline session, else its Launched line, as local time', async () => {
  const root = await pipeRepo('since-pipe', null, ['relaunched', 'launched-only', 'no-start']);
  report(root, 'relaunched', ['- **Launched**: 2026-12-01 08:00:00', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 2026-12-01 08:00:01 — pipeline session started (pid 11)', '- 08:30:00 — phase 1 Implement starts',
    '- 2026-12-01 09:15:30 — pipeline session started (pid 22)']);
  report(root, 'launched-only', ['- **Launched**: 2026-12-02 10:20:30', '', '## Status: RUNNING']);
  report(root, 'no-start', ['## Status: RUNNING']);
  const plans = (await projState('since-pipe')).plans;
  const at = (slug) => plans.find((p) => p.slug === slug).run.startedAt;
  assert.equal(at('relaunched'), new Date(2026, 11, 1, 9, 15, 30).toISOString(), 'the last session wins');
  assert.equal(at('launched-only'), new Date(2026, 11, 2, 10, 20, 30).toISOString());
  assert.equal(at('no-start'), null);
});

test('a pipeline run gives its phase from the status chain, and a later "starts" line of a resumed run wins', async () => {
  const root = await pipeRepo('phase-pipe', null, ['fresh', 'tested', 'resumed', 'verify-mode', 'shipping', 'status-lines', 'finishing']);
  // a resumed run with no "starts" line: the furthest "status <X>" line of the timeline counts
  report(root, 'status-lines', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 12:20:16 — Step 0 preflight passed; status RUNNING', '- 12:49:59 — status IMPLEMENTED', '- 13:21:07 — status TESTED']);
  // the finish step runs after the PR is open and sets the status back to RUNNING
  report(root, 'finishing', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 12:49:59 — status IMPLEMENTED', '- 14:40:00 — draft PR https://example.test/pull/1; status PR OPEN', '- 14:44:00 — finish part 1: started']);
  report(root, 'fresh', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING']);
  report(root, 'tested', ['- **Mode**: pr (to PR)', '', '## Status: TESTED']);
  // a resume sets the status back to RUNNING; the timeline still says where the run is
  report(root, 'resumed', ['- **Mode**: commit (full)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 10:00:00 — phase 1 Implement starts', '- 11:00:00 — Implement done; phase 2 Test starts']);
  report(root, 'verify-mode', ['- **Mode**: verify (stop at verify)', '', '## Status: VERIFIED — AWAITING REVIEW']);
  report(root, 'shipping', ['- **Mode**: pr (to PR)', '', '## Status: DOCUMENTED', '', '## Timeline', '', '- 12:00:00 — Commit abc; item 7 Ship starts']);
  const plans = (await projState('phase-pipe')).plans;
  const ph = (slug) => plans.find((p) => p.slug === slug).run.phase;
  assert.deepEqual(ph('fresh'), { name: 'Implement', n: 1, of: 5 });
  assert.deepEqual(ph('tested'), { name: 'Verify', n: 3, of: 5 });
  assert.deepEqual(ph('resumed'), { name: 'Test', n: 2, of: 5 });
  assert.deepEqual(ph('verify-mode'), { name: 'Verify', n: 3, of: 3 }, 'the last phase of the mode, not past it');
  assert.deepEqual(ph('shipping'), { name: 'Ship', n: 5, of: 5 });
  assert.deepEqual(ph('status-lines'), { name: 'Verify', n: 3, of: 5 });
  assert.deepEqual(ph('finishing'), { name: 'Finish', n: 5, of: 5 });
});

test('a plan the launcher skips shows as failed with the reason, though the launcher exits 0', async () => {
  const root = await pipeRepo('skip-pipe', null, ['skip-me', 'skip-me-too']);
  // older output with multi-byte characters must not push the new output out of the slice
  writeFileSync(path.join(root, '.plans', 'auto-runs', '_dashboard.log'), 'old — line\n'.repeat(200));
  const reason = 'SKIP: plan not on origin/develop: .plans/skip-me-too.md — push it first';
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), `echo "${reason}"\nexit 0\n`);
  const plans = async () => (await state()).find((p) => p.name === 'skip-pipe').plans;

  assert.deepEqual(await post('/api/launch', { project: 'skip-pipe',
    items: [{ slug: 'skip-me', mode: 'verify' }, { slug: 'skip-me-too', mode: 'verify' }] }), { ok: true });
  const deadline = Date.now() + 10000;
  let ps;
  do { await sleep(100); ps = await plans(); } while (Date.now() < deadline && ps.some((p) => p.launch?.state === 'starting'));

  const skipped = ps.find((p) => p.slug === 'skip-me-too');
  assert.equal(skipped.launch.state, 'failed');
  assert.equal(skipped.launch.output, reason);
  assert.equal(ps.find((p) => p.slug === 'skip-me').launch, null, 'the other plan in the batch was not skipped');
});
// waits until the script has recorded `n` calls
const argsLog = async (root, n) => {
  const f = path.join(root, '.claude', 'scripts', 'args.log');
  const deadline = Date.now() + 10000;
  let lines = [];
  while (Date.now() < deadline) {
    lines = existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : [];
    if (lines.length >= n) return lines;
    await sleep(100);
  }
  return lines;
};
const projState = async (name) => (await state()).find((p) => p.name === name);
const PR_MODES = { modes: [
  { id: 'verify', flag: '--stop-at-verify', label: 'stop at verify' },
  { id: 'commit', flag: '--full', label: 'full' },
  { id: 'pr', flag: '--to-pr', label: 'to PR — draft PR with a decision sheet' },
] };

test('a script without --describe gets the two default modes; one with it lists its own', async () => {
  const plain = await pipeRepo('plain-pipe', null, ['one']);
  const pr = await pipeRepo('pr-pipe', PR_MODES, ['one']);
  assert.deepEqual((await projState('plain-pipe')).modes.map((m) => m.id), ['verify', 'commit']);
  assert.deepEqual((await projState('pr-pipe')).modes.map((m) => m.id), ['verify', 'commit', 'pr']);
  assert.equal((await projState('pr-pipe')).modes[2].label, 'to PR — draft PR with a decision sheet');
  assert.ok(!(await projState('pr-pipe')).modes[0].flag, 'flags stay on the server');
  // --describe was never passed to the script that has no case for it
  assert.ok(!existsSync(path.join(plain, '.claude', 'scripts', 'args.log')));
  assert.ok(!existsSync(path.join(pr, '.claude', 'scripts', 'args.log')));
});

test('launch passes the flag of the picked mode, and the default flags still work', async () => {
  const pr = path.join(tmp, 'pr-pipe');
  assert.deepEqual(await post('/api/launch', { project: 'pr-pipe', items: [{ slug: 'one', mode: 'pr' }] }), { ok: true });
  assert.deepEqual(await argsLog(pr, 1), ['--to-pr one.md']);

  const plain = path.join(tmp, 'plain-pipe');
  assert.deepEqual(await post('/api/launch', { project: 'plain-pipe', items: [{ slug: 'one', mode: 'commit' }] }), { ok: true });
  assert.deepEqual(await post('/api/launch', { project: 'plain-pipe', items: [{ slug: 'one', mode: 'pr' }] }), { ok: true });
  // 'pr' is not a mode of this script: it falls back to the first mode
  assert.deepEqual((await argsLog(plain, 2)).sort(), ['--full one.md', '--stop-at-verify one.md']);
});

test('classifies runs by the Outcome line, else by the status words, and reads Mode and Link', async () => {
  const root = await pipeRepo('outcome-pipe', PR_MODES, ['pr-open', 'pr-verified', 'old-verified', 'old-blocked', 'old-running']);
  report(root, 'pr-open', ['- **Mode**: pr (to PR)', '## Status: PR OPEN — 3 DECISIONS WAITING', '- **Outcome**: needs-you',
    '- **Link**: Open PR | https://github.com/acme/api/pull/42', '- **Link**: no url here']);
  report(root, 'pr-verified', ['- **Mode**: pr (to PR)', '## Status: VERIFIED', '- **Outcome**: running']);
  report(root, 'old-verified', ['- **Mode**: verify (stop at verify)', '## Status: VERIFIED']);
  report(root, 'old-blocked', ['## Status: BLOCKED: tests fail']);
  report(root, 'old-running', ['## Status: IMPLEMENTED']);
  const runs = Object.fromEntries((await projState('outcome-pipe')).plans.map((p) => [p.slug, p.run]));

  assert.equal(runs['pr-open'].outcome, 'needs-you');
  assert.equal(runs['pr-open'].status, 'PR OPEN — 3 DECISIONS WAITING');
  assert.equal(runs['pr-open'].mode, 'pr');
  assert.deepEqual(runs['pr-open'].links, [{ label: 'Open PR', url: 'https://github.com/acme/api/pull/42' }]);
  assert.equal(runs['pr-verified'].outcome, 'running', 'VERIFIED is not the end of a pr run');
  assert.equal(runs['old-verified'].outcome, 'needs-you');
  assert.equal(runs['old-verified'].mode, 'verify');
  assert.equal(runs['old-blocked'].outcome, 'failed');
  assert.equal(runs['old-blocked'].mode, null);
  assert.deepEqual(runs['old-blocked'].links, []);
  assert.equal(runs['old-running'].outcome, 'running');
});

test('resume continues in the mode the run was launched with', async () => {
  const root = await pipeRepo('resume-pipe', PR_MODES, ['pr-run', 'commit-run', 'no-mode']);
  report(root, 'pr-run', ['- **Mode**: pr (to PR)', '## Status: BLOCKED: gate failed', '- **Outcome**: failed']);
  report(root, 'commit-run', ['- **Mode**: commit (full)', '## Status: FAILED: test']);
  report(root, 'no-mode', ['## Status: BLOCKED: x']);

  await post('/api/resume', { project: 'resume-pipe', slug: 'pr-run' });
  assert.deepEqual(await argsLog(root, 1), ['--resume pr-run --to-pr']);
  await post('/api/resume', { project: 'resume-pipe', slug: 'commit-run' });
  assert.deepEqual((await argsLog(root, 2))[1], '--resume commit-run --full');
  // a mode the user picked wins over the report
  await post('/api/resume', { project: 'resume-pipe', slug: 'pr-run', mode: 'verify' });
  assert.deepEqual((await argsLog(root, 3))[2], '--resume pr-run --stop-at-verify');
  // no Mode line and no pick: the first mode, as before
  await post('/api/resume', { project: 'resume-pipe', slug: 'no-mode' });
  assert.deepEqual((await argsLog(root, 4))[3], '--resume no-mode --stop-at-verify');
});

// a pipeline repo whose plans carry lane lines; `fast` adds a `--fast)` case to the recording launcher
const LANE_FULL = '- **Lane**: full (R6 risky path: src/auth/jwt.ts)';
const laneRepo = async (name, fast, plans) => {
  const root = await pipeRepo(name, PR_MODES, Object.keys(plans));
  for (const [slug, line] of Object.entries(plans))
    writeFileSync(path.join(root, '.plans', slug + '.md'), '# Plan: ' + slug + '\n\n' + (line ? line + '\n' : '') + '\n## Steps\n');
  const script = path.join(root, '.claude', 'scripts', 'auto-pipeline.sh');
  writeFileSync(script, `case "$1" in\n  --describe) echo '${JSON.stringify(PR_MODES)}'; exit 0 ;;\n` +
    (fast ? '  --fast) ;;\n' : '') + 'esac\necho "$*" >> "$(dirname "$0")/args.log"\n');
  // the server caches the launcher check by mtimeMs: a new time makes it read the new text
  const t = new Date(Date.now() + 5000);
  utimesSync(script, t, t);
  return root;
};
const postStatus = async (p, data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

test('launch adds --fast for a fast plan only when the launcher has it and the owner did not pick full', async () => {
  const root = await laneRepo('fast-pipe', true, { 'fast-one': '- **Lane**: fast', 'fast-two': '- **Lane**: fast', 'full-one': LANE_FULL });
  assert.deepEqual(await post('/api/launch', { project: 'fast-pipe',
    items: [{ slug: 'fast-one', mode: 'pr' }, { slug: 'full-one', mode: 'pr' }] }), { ok: true });
  assert.deepEqual((await argsLog(root, 2)).sort(), ['--to-pr --fast fast-one.md', '--to-pr full-one.md']);

  assert.deepEqual(await post('/api/fast-lane', { project: 'fast-pipe', slug: 'fast-two', lane: 'full' }), { ok: true, lane: 'full' });
  assert.deepEqual(await post('/api/launch', { project: 'fast-pipe', items: [{ slug: 'fast-two', mode: 'pr' }] }), { ok: true });
  assert.equal((await argsLog(root, 3))[2], '--to-pr fast-two.md', 'the owner picked full: no --fast');

  // a launcher with no --fast) case never gets the flag
  const plain = await laneRepo('nofast-pipe', false, { 'fast-plan': '- **Lane**: fast' });
  assert.deepEqual(await post('/api/launch', { project: 'nofast-pipe', items: [{ slug: 'fast-plan', mode: 'pr' }] }), { ok: true });
  assert.deepEqual(await argsLog(plain, 1), ['--to-pr fast-plan.md']);
});

test('state gives the lane of each plan, the owner pick, the run lane and whether the launcher has --fast', async () => {
  const root = path.join(tmp, 'fast-pipe');
  report(root, 'full-one', ['- **Mode**: pr (to PR)', '- **Lane**: full (guard: R6 risky path: src/auth/token.ts)', '## Status: RUNNING']);
  const p = await projState('fast-pipe');
  assert.equal(p.fastLaunch, true);
  const row = (slug) => p.plans.find((x) => x.slug === slug);
  assert.deepEqual(row('fast-one').planLane, { value: 'fast', why: null, text: 'fast' });
  assert.deepEqual(row('full-one').planLane, { value: 'full', why: 'R6 risky path: src/auth/jwt.ts', text: 'full (R6 risky path: src/auth/jwt.ts)' });
  assert.equal(row('fast-one').fastLanePick, null);
  assert.equal(row('fast-two').fastLanePick, 'full', 'the /api/fast-lane pick of the launch test');
  assert.deepEqual(row('full-one').run.lane,
    { value: 'full', why: 'guard: R6 risky path: src/auth/token.ts', text: 'full (guard: R6 risky path: src/auth/token.ts)' });
  assert.equal((await projState('nofast-pipe')).fastLaunch, false);
});

test('/api/fast-lane goes through planPost and the cross-site check; /api/meta keeps the pick', async () => {
  await laneRepo('pick-pipe', true, { 'fast-a': '- **Lane**: fast', 'full-a': LANE_FULL });
  const body = (slug, lane) => ({ project: 'pick-pipe', slug, lane });
  assert.equal((await postStatus('/api/fast-lane', body('fast-a', 'full'))).status, 200);
  const conflict = await postStatus('/api/fast-lane', body('full-a', 'fast'));
  assert.equal(conflict.status, 409);
  assert.match(conflict.body.output, /not fast: full \(R6 risky path: src\/auth\/jwt\.ts\)/);
  assert.equal((await postStatus('/api/fast-lane', body('fast-a', 'quick'))).status, 400);
  assert.equal((await postStatus('/api/fast-lane', body('../x', 'full'))).status, 400);
  assert.equal((await postStatus('/api/fast-lane', body('no-such-plan', 'full'))).status, 404);
  assert.equal(await raw('POST', '/api/fast-lane', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    JSON.stringify(body('fast-a', 'fast'))), 403);

  // a status or tag edit keeps the pick
  assert.deepEqual(await post('/api/meta', { project: 'pick-pipe', slug: 'fast-a', status: 'ready', tags: ['x'] }), { ok: true });
  const row = (await projState('pick-pipe')).plans.find((x) => x.slug === 'fast-a');
  assert.equal(row.fastLanePick, 'full');
  assert.deepEqual(row.tags, ['x']);
  assert.equal(row.status, 'ready');
});

test('resume of a fast plan passes no --fast: the launcher reads the report', async () => {
  const root = await laneRepo('fast-resume-pipe', true, { 'fast-r': '- **Lane**: fast' });
  report(root, 'fast-r', ['- **Mode**: pr (to PR)', '- **Lane**: fast', '## Status: BLOCKED: gate failed']);
  await post('/api/resume', { project: 'fast-resume-pipe', slug: 'fast-r' });
  assert.deepEqual(await argsLog(root, 1), ['--resume fast-r --to-pr']);
});

test('the guide suggests --describe for a pipeline script that lacks it', async () => {
  const check = async (name) => {
    const scan = await (await get('/api/scan?dir=' + encodeURIComponent(tmp))).json();
    return (scan.candidates.find((c) => c.name === name) || { checks: [] }).checks.find((c) => c.id === 'modes');
  };
  for (const [name, script] of [['tip-old', 'echo hi\n'], ['tip-new', 'case "$1" in\n  --describe) echo {} ;;\nesac\n']]) {
    mkdirSync(path.join(tmp, name, '.git'), { recursive: true });
    mkdirSync(path.join(tmp, name, '.plans'), { recursive: true });
    mkdirSync(path.join(tmp, name, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(tmp, name, '.claude', 'scripts', 'auto-pipeline.sh'), script);
  }
  const old = await check('tip-old');
  assert.equal(old.ok, false);
  assert.equal(old.required, false, 'a tip, not a blocker');
  assert.match(old.fixPrompt, /--describe/);
  assert.equal((await check('tip-new')).ok, true);
  assert.equal(await check('bare-repo'), undefined, 'generic projects get no such check');
});

test('the project default mode comes from --describe and is used when no mode is sent', async () => {
  const root = await pipeRepo('default-pipe', { ...PR_MODES, default: 'pr' }, ['one']);
  assert.deepEqual((await projState('default-pipe')).modes.filter((m) => m.default).map((m) => m.id), ['pr']);
  assert.deepEqual(await post('/api/launch', { project: 'default-pipe', items: [{ slug: 'one' }] }), { ok: true });
  assert.deepEqual(await argsLog(root, 1), ['--to-pr one.md']);
  // without "default", the first mode is the default; an unknown default is ignored
  assert.deepEqual((await projState('pr-pipe')).modes.filter((m) => m.default).map((m) => m.id), ['verify']);
  await pipeRepo('bad-default-pipe', { ...PR_MODES, default: 'nope' }, ['one']);
  assert.deepEqual((await projState('bad-default-pipe')).modes.filter((m) => m.default).map((m) => m.id), ['verify']);
  assert.deepEqual((await projState('plain-pipe')).modes.filter((m) => m.default).map((m) => m.id), ['verify']);
});

test("shows the PR on the plan's auto/<slug> branch and acts on it through gh", async () => {

  // the list loads in the background on the first /api/state, so it may take a tick
  const deadline = Date.now() + 10000;
  let p;
  while (!(p = await onlyPlan()).pr && Date.now() < deadline) await sleep(200);
  assert.deepEqual(p.pr, { number: 7, state: 'OPEN', isDraft: true, title: 'Demo', url: 'https://github.com/o/r/pull/7', head: 'abc', mergedAt: null, createdAt: '2026-11-20T10:00:00Z' });

  const act = (b) => post('/api/pr-action', { project: 'demo', slug: 'demo-plan', number: 7, ...b });
  const calls = () => readFileSync(path.join(ghDir, 'calls.log'), 'utf8');
  assert.deepEqual(await act({ action: 'ready' }), { ok: true });
  // the list is read again before the answer: the plan never shows without its PR in between
  assert.equal((await onlyPlan()).pr?.number, 7, 'the PR stays on the plan right after an action');
  assert.match(calls().split('\n').slice(-3).join('\n'), /^api repos\/\{owner\}\/\{repo\}\/pulls\?state=all/m, 'the action re-reads the PR list');
  assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true });
  assert.match(calls(), /^pr ready 7$/m);
  assert.match(calls(), /^pr close 7 --delete-branch$/m);
  assert.equal((await act({ action: 'ready', number: '7 --admin' })).ok, false);

  // the whole-file view reads one file at the head commit; odd paths and commits are refused
  const sha = 'a'.repeat(40);
  const file = await (await get('/api/pr-file?project=demo&sha=' + sha + '&path=src/a%20b.ts')).json();
  assert.deepEqual(file, { ok: true, text: 'whole file\n' });
  assert.match(calls(), new RegExp('^api -H Accept: application/vnd.github.raw repos/\\{owner\\}/\\{repo\\}/contents/src/a%20b.ts\\?ref=' + sha + '$', 'm'));
  assert.equal((await get('/api/pr-file?project=demo&sha=' + sha + '&path=src/../../x')).status, 400);
  assert.equal((await get('/api/pr-file?project=demo&sha=HEAD&path=src/a.ts')).status, 400);

  // task boxes: counted outside code fences, written back one at a time
  const body = path.join(ghDir, 'body.md');
  writeFileSync(body, '## Decide\n- [ ] one\n```\n- [ ] not a box\n```\n1. [x] two\n');
  assert.deepEqual(await act({ action: 'task', index: 1, count: 2, was: true }), { ok: true });
  assert.deepEqual(await act({ action: 'task', index: 0, count: 2, was: false }), { ok: true });
  assert.equal(readFileSync(body, 'utf8'), '## Decide\n- [x] one\n```\n- [ ] not a box\n```\n1. [ ] two\n');
  // a page that shows an older body is refused, and nothing is written
  const stale = await act({ action: 'task', index: 0, count: 2, was: false });
  assert.equal(stale.ok, false);
  assert.match(stale.output, /changed on GitHub/);
  assert.equal(readFileSync(body, 'utf8'), '## Decide\n- [x] one\n```\n- [ ] not a box\n```\n1. [ ] two\n');

  // a box inside an HTML comment is not drawn by the page, so the server does not count it either
  const hidden = '<!-- - [ ] 0. hidden -->\n<!--\n- [ ] 1. hidden\n-->\n';
  writeFileSync(body, hidden + '- [ ] 2. shown\n');
  const many = await act({ action: 'task', index: 0, count: 3, was: false });
  assert.equal(many.ok, false);
  assert.equal(readFileSync(body, 'utf8'), hidden + '- [ ] 2. shown\n');
  assert.deepEqual(await act({ action: 'task', index: 0, count: 1, was: false }), { ok: true });
  assert.equal(readFileSync(body, 'utf8'), hidden + '- [x] 2. shown\n');
  // the text after the --> that closes a multi-line comment is visible on the page, so its box counts too
  writeFileSync(body, hidden + '- [x] 2. shown\n<!-- note\nstill hidden\n--> - [ ] 3. after\n');
  assert.equal((await act({ action: 'task', index: 1, count: 1, was: false })).ok, false);
  assert.deepEqual(await act({ action: 'task', index: 1, count: 2, was: false }), { ok: true });
  assert.equal(readFileSync(body, 'utf8'), hidden + '- [x] 2. shown\n<!-- note\nstill hidden\n--> - [x] 3. after\n');
  // a hidden box on the same line as the visible one: the tick reads and changes only the visible box
  writeFileSync(body, '<!-- - [x] hidden --> - [ ] 4. visible\n<!-- - [ ] hidden --> - [x] 5. visible\n');
  assert.deepEqual(await act({ action: 'task', index: 0, count: 2, was: false }), { ok: true });
  assert.deepEqual(await act({ action: 'task', index: 1, count: 2, was: true }), { ok: true });
  assert.equal(readFileSync(body, 'utf8'), '<!-- - [x] hidden --> - [x] 4. visible\n<!-- - [ ] hidden --> - [ ] 5. visible\n');
});

test('/api/pr-image: bad requests, the PR membership check first, the 60 s body_html cache and the own-repo picture', async () => {
  const ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001', ASSET = 'https://github.com/user-attachments/assets/' + ID;
  // the log is shared by the whole file; run alone, this test can be the first to call gh
  const calls = () => existsSync(path.join(ghDir, 'calls.log')) ? readFileSync(path.join(ghDir, 'calls.log'), 'utf8') : '';
  const htmlCalls = (n) => calls().split('\n').filter((l) => l.startsWith('api -H Accept: application/vnd.github.html+json repos/{owner}/{repo}/pulls/' + (n ?? ''))).length;
  const img = (q) => get('/api/pr-image?' + q);
  // bad requests: refused before any gh call
  const before = htmlCalls();
  for (const q of ['project=demo&number=7&src=' + encodeURIComponent('https://evil.example/a.png'),
    'project=demo&number=7x&src=' + encodeURIComponent(ASSET), 'project=../x&number=7&src=' + encodeURIComponent(ASSET),
    'project=demo&number=7']) {
    const r = await img(q);
    assert.equal(r.status, 400, q);
    assert.deepEqual(await r.json(), { error: 'bad request' });
  }
  assert.equal(htmlCalls(), before, 'no body_html read for a bad request');

  // an attachment that is not in the PR: 404, one body_html read, kept for 60 s
  writeFileSync(path.join(ghDir, 'body-17.html'), '<p>No pictures here.</p>');
  let r = await img('project=demo&number=17&src=' + encodeURIComponent(ASSET));
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'image not found' });
  assert.ok(calls().split('\n').includes('api -H Accept: application/vnd.github.html+json repos/{owner}/{repo}/pulls/17 --jq .body_html // ""'));
  assert.equal(htmlCalls(17), 1);
  assert.equal((await img('project=demo&number=17&src=' + encodeURIComponent(ASSET))).status, 404);
  assert.equal(htmlCalls(17), 1, 'the second request uses the kept body_html');

  // membership per PR: the id only as text and in a link is not a picture of the PR; another PR reads its own body
  writeFileSync(path.join(ghDir, 'body-27.html'), '<p>' + ID + ' <a href="' + ASSET + '">a</a></p>');
  assert.equal((await img('project=demo&number=27&src=' + encodeURIComponent(ASSET))).status, 404);
  assert.equal(htmlCalls(27), 1);
  assert.equal((await img('project=demo&number=28&src=' + encodeURIComponent(ASSET))).status, 404);
  assert.equal(htmlCalls(28), 1);
  // a failed body_html read is not kept: the next request reads again
  assert.equal((await img('project=demo&number=99&src=' + encodeURIComponent(ASSET))).status, 404);
  assert.equal((await img('project=demo&number=99&src=' + encodeURIComponent(ASSET))).status, 404);
  assert.equal(htmlCalls(99), 2, 'a failed read is read again');

  // an own-repo picture: a project whose origin is acme/web
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' });
  const root = path.join(tmp, 'acme-web');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', 'git@github.com:acme/web.git');
  // a 1-pixel PNG (fixed bytes)
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a0b5c0e50000000049454e44ae426082', 'hex');
  writeFileSync(path.join(ghDir, 'shot.png'), PNG);
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'acme-web', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    const good = 'project=acme-web&number=40&src=' + encodeURIComponent('https://github.com/acme/web/raw/main/docs/shot.png');
    r = await img(good);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('cache-control'), 'private, no-cache');
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
    assert.ok(calls().split('\n').includes('api -H Accept: application/vnd.github.raw repos/acme/web/contents/docs/shot.png?ref=main'),
      'the owner and repo come from the checked address');
    // a branch with '/' (auto/demo): one lookup only, ref "auto" and path "demo/docs/shot.png" (plan decision); no file → 404
    const slashCalls = () => calls().split('\n').filter((l) => l.includes('repos/acme/web/contents/') && l.includes('ref=auto')).length;
    const s0 = slashCalls();
    r = await img('project=acme-web&number=40&src=' + encodeURIComponent('https://github.com/acme/web/blob/auto/demo/docs/shot.png?raw=true'));
    assert.equal(r.status, 404);
    assert.ok(calls().split('\n').includes('api -H Accept: application/vnd.github.raw repos/acme/web/contents/demo/docs/shot.png?ref=auto'));
    assert.equal(slashCalls() - s0, 1, 'one gh call, no fallback over longer refs');
    // a short address is refused (400), never a server error
    for (const s of ['https://github.com/acme', 'https://raw.githubusercontent.com/acme'])
      assert.equal((await img('project=acme-web&number=40&src=' + encodeURIComponent(s))).status, 400, s);
    // a real picture over the 10 MB limit: 404
    writeFileSync(path.join(ghDir, 'big.png'), Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]));
    assert.equal((await img('project=acme-web&number=40&src=' + encodeURIComponent('https://github.com/acme/web/raw/main/docs/big.png'))).status, 404);
    // the fake gives text for another file: not a picture
    assert.equal((await img('project=acme-web&number=40&src=' + encodeURIComponent('https://github.com/acme/web/raw/main/docs/other.png'))).status, 404);
    assert.equal((await img('project=acme-web&number=40&src=' + encodeURIComponent('https://github.com/other/repo/raw/main/docs/shot.png'))).status, 400);
    // the shared guard refuses another site
    assert.equal(await raw('GET', '/api/pr-image?' + good, { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'cross-site' }), 403);
  } finally { writeFileSync(reg, was); }
});

test('merge runs gh pr merge on the reviewed commit, deletes the remote branch, then pulls the main checkout', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const act = (b) => post('/api/pr-action', { project: 'demo', slug: 'demo-plan', number: 7, ...b });
  const calls = () => readFileSync(path.join(ghDir, 'calls.log'), 'utf8');
  // the repo's main checkout, and the merge landing on origin
  const origin = path.join(tmp, 'origin.git'), other = path.join(tmp, 'other');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'base');
  git(repo, 'remote', 'add', 'origin', origin); git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'merged.txt'), 'x');
  git(other, 'add', '-A'); git(other, 'commit', '-qm', 'merged'); git(other, 'push', '-q');

  const head = 'b'.repeat(40);
  const r = await act({ action: 'merge', method: 'squash', deleteBranch: true, head });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(calls(), new RegExp('^pr merge 7 --squash --match-head-commit ' + head + '$', 'm'));
  assert.match(calls(), /^api -X DELETE repos\/\{owner\}\/\{repo\}\/git\/refs\/heads\/auto\/demo-plan$/m);
  assert.ok(existsSync(path.join(repo, 'merged.txt')), 'the main checkout was pulled');
  assert.match(r.notes.join(' '), /Pulled main/);

  // a checkout on another branch is left alone, and says why
  git(repo, 'checkout', '-q', '-b', 'side');
  const r2 = await act({ action: 'merge', method: 'merge', head });
  assert.match(r2.notes.join(' '), /is on side, not main/);
  assert.doesNotMatch(calls().split('\n').filter((l) => l.startsWith('api -X DELETE')).join('\n'), /\n/, 'no branch delete when not asked');

  assert.equal((await act({ action: 'merge', method: 'octopus', head })).ok, false);
  assert.equal((await act({ action: 'merge', method: 'merge', head: 'HEAD' })).ok, false);

  git(repo, 'checkout', '-q', 'main');

  // a local commit that GitHub does not have: the merge still counts, the pull refuses and says what to do
  writeFileSync(path.join(repo, 'local.txt'), 'l');
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'local plan commit');
  writeFileSync(path.join(other, 'remote.txt'), 'r');
  git(other, 'add', '-A'); git(other, 'commit', '-qm', 'remote'); git(other, 'push', '-q');
  const localHead = git(repo, 'rev-parse', 'HEAD');
  const r3 = await act({ action: 'merge', method: 'merge', head });
  assert.equal(r3.ok, true, JSON.stringify(r3));
  assert.match(r3.notes.join(' '), /^Not pulled: git pull --ff-only failed in .* Pull by hand\.$/);
  assert.doesNotMatch(r3.notes.join(' '), /hint:|origin\/main/, 'only the reason, no hints or fetch progress');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), localHead, 'a refused pull leaves the checkout alone');

  // Files changed reads the PR from the local repo when its commits are here: no GitHub call
  const listFile = path.join(ghDir, 'list.json'), list = readFileSync(listFile, 'utf8');
  const baseSha = git(repo, 'rev-parse', 'HEAD~1').trim(), prHead = localHead.trim();
  writeFileSync(listFile, JSON.stringify([{ number: 7, headRefName: 'auto/demo-plan', headRefOid: prHead, baseRefName: 'main',
    baseRefOid: baseSha, isDraft: false, state: 'OPEN', title: 'Demo', url: 'https://github.com/o/r/pull/7' }]));
  await act({ action: 'ready' });   // re-reads the PR list
  const before = calls().length;
  const d = await (await get('/api/pr-diff?project=demo&number=7')).json();
  assert.equal(d.local, true, JSON.stringify(d));
  assert.match(d.diff, /^diff --git a\/local\.txt b\/local\.txt$/m);
  assert.doesNotMatch(d.diff, /remote\.txt|later\.txt/, 'only the PR\'s own changes, not the base\'s');
  const f = await (await get('/api/pr-file?project=demo&sha=' + prHead + '&path=local.txt')).json();
  assert.deepEqual(f, { ok: true, text: 'l', local: true });
  assert.equal(calls().length, before, 'gh was not called for the diff or the file');

  // a PR merged with a merge commit: origin/main now holds its head, and Files changed still lists its files
  git(repo, 'fetch', '-q'); git(repo, 'merge', '-q', '--no-edit', 'origin/main'); git(repo, 'push', '-q', 'origin', 'HEAD:main');
  writeFileSync(listFile, JSON.stringify([{ number: 7, headRefName: 'auto/demo-plan', headRefOid: prHead, baseRefName: 'main',
    baseRefOid: baseSha, isDraft: false, state: 'MERGED', title: 'Demo', url: 'https://github.com/o/r/pull/7' }]));
  await act({ action: 'ready' });
  const m = await (await get('/api/pr-diff?project=demo&number=7')).json();
  assert.equal(m.local, true, JSON.stringify(m));
  assert.match(m.diff, /^diff --git a\/local\.txt b\/local\.txt$/m, 'a merged PR still shows its files');
  assert.doesNotMatch(m.diff, /remote\.txt/);
  writeFileSync(listFile, list);
  await act({ action: 'ready' });

  git(repo, 'fetch', '-q'); git(repo, 'reset', '-q', '--hard', 'origin/main');
});

test('serves browser-usability-test reports read-only on their own port, with a list', async () => {
  const dir = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver');
  mkdirSync(path.join(dir, 'reports'), { recursive: true });
  writeFileSync(path.join(dir, 'reports', '2026-11-01-cases-report.html'), '<!doctype html><title>D4 &#34;Confirmed by&#34; works</title><p>report</p>');
  writeFileSync(path.join(dir, 'accounts.json'), '{"secret":true}');
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);

  const list = await (await qa('/')).text();
  assert.match(list, /href="\/solver\/2026-11-01-cases-report\.html"[^>]*>D4 &quot;Confirmed by&quot; works</, 'the list links each report by its title');
  assert.match(list, /href="\/solver\/2026-11-01-cases-report\.html\?download" download="2026-11-01-cases-report\.html"/, 'each report has a Download button');
  assert.ok(list.includes(`data-path="${path.join(dir, 'reports', '2026-11-01-cases-report.html')}"`), 'each report has Copy path with its full path');
  assert.ok(list.includes(`<link rel="icon" href="${QA_ICON_URI}">`), 'the list has the QA reports icon (the skill\'s qa-icon.svg)');
  const icon = await qa('/favicon.ico');
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml', 'older reports without an icon of their own get one');
  const iconSvg = await icon.text();
  assert.equal(iconSvg, QA_ICON, '/favicon.ico gives the QA reports icon');
  assert.match(iconSvg, /viewBox="100 100 824 824"/, 'cut to its square, as the Shipyard tab icon');
  const page = await qa('/solver/2026-11-01-cases-report.html');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store', 'an updated report shows at once');
  for (const p of ['/solver/accounts.json', '/solver/reports/2026-11-01-cases-report.html', '/solver/..%2Faccounts.json', '/.x/a.html', '/solver/nope.html'])
    assert.equal((await qa(p)).status, 404, p);
  // fetch drops a Host header, so this one goes through http.request
  const rebound = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: qaPort, path: '/', headers: { Host: 'evil.example' } },
    (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(rebound, 403, 'a rebound public name is refused');
  assert.equal((await get('/solver/2026-11-01-cases-report.html')).status, 404, 'the dashboard port does not serve reports');
  assert.match(await pageText(), new RegExp(`href="http://localhost:${qaPort}/"`), 'the header links the list');
});

test('a saved page keeps its link across days and serves its older versions', async () => {
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);
  const reports = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver', 'reports');
  const first = path.join(reports, '2026-11-01-d4-report.html');
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, '2026-11-01-other-d4-report.html'), '<!doctype html><title>Other</title>');
  assert.equal(writeVersioned(first, '<!doctype html><title>D4</title><body>morning</body>'), 1);
  assert.equal(writeVersioned(first, '<!doctype html><title>D4</title><body>morning</body>'), 1, 'the same bytes add no version');
  const once = await (await qa('/solver/2026-11-01-d4-report.html')).text();
  assert.doesNotMatch(once, /id="qa-ver"/, 'a page with one version has no menu');
  assert.match(once, /id="qa-dl"/, 'and still has Download');

  const next = path.join(reports, sameNameIn(reports, '2026-11-02-d4-report.html'));
  assert.equal(next, first, 'a later day on the same route updates the same file');
  assert.equal(sameNameIn(reports, '2026-11-02-new-report.html'), '2026-11-02-new-report.html', 'a new route starts its own file');
  assert.equal(writeVersioned(next, '<!doctype html><title>D4</title><body>evening</body>'), 2);

  const latest = await (await qa('/solver/2026-11-01-d4-report.html')).text();
  assert.match(latest, /evening/, 'the link shows the newest version');
  assert.match(latest, /v2 \(latest\) ▾/, 'the menu names the version shown');
  assert.match(latest, /href="\/solver\/2026-11-01-d4-report\.html\?v=1"/, 'the menu links the older version');
  assert.doesNotMatch(latest, /id="qa-old"/, 'the newest version has no old-version notice');

  const old = await (await qa('/solver/2026-11-01-d4-report.html?v=1')).text();
  assert.match(old, /morning/, '?v=1 shows the page as it was');
  assert.match(old, /id="qa-old" href="\/solver\/2026-11-01-d4-report\.html"/, 'an old version links back to the latest');
  assert.match(old, /href="\?v=1&amp;download"/, 'Download on an old version gives that version');

  const dl = await qa('/solver/2026-11-01-d4-report.html?v=1&download');
  assert.match(dl.headers.get('content-disposition'), /2026-11-01-d4-report-v1\.html/, 'the download names its version');
  assert.doesNotMatch(await dl.text(), /qa-bar/, 'a download is the file as saved');
  for (const v of ['2', '9', '../v1', '1.html', ''])
    assert.equal((await qa(`/solver/2026-11-01-d4-report.html?v=${encodeURIComponent(v)}`)).status, v ? 404 : 200, `v=${v}`);
  assert.equal((await qa('/solver/.versions/2026-11-01-d4-report/v1.html')).status, 404, 'version files have no route of their own');

  const list = await (await qa('/')).text();
  assert.match(list, /2026-11-01-d4-report\.html<\/span> <span class="tk">2 versions</, 'the list has one row with its version count');
  assert.doesNotMatch(list, /v1\.html/, 'older versions have no rows');
});

test('the QA list shows ticket numbers, saved Claude artifacts and scratchpad drafts', async () => {
  const qa = (p) => fetch(`http://127.0.0.1:${qaPort}${p}`);
  const reports = path.join(home, '.claude', 'browser-usability-test', 'projects', 'solver', 'reports');
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, '2026-11-01-fs2-report.html'),
    '<!doctype html><title>FS2 works</title><meta name="qa:issues" content="https://github.com/acme/SolveR/issues/435"><p>r</p>');
  const projects = path.join(home, '.claude', 'browser-usability-test', 'projects');
  mkdirSync(path.join(projects, 'solver', 'artifacts'), { recursive: true });
  mkdirSync(path.join(projects, '_other', 'artifacts'), { recursive: true });
  writeFileSync(path.join(projects, 'solver', 'artifacts', '2026-10-29-fs2.html'), '<!doctype html><meta name="qa:title" content="FS2 Before and After">\n'
    + '<meta name="qa:updated" content="2026-10-29">\n<meta name="qa:source" content="https://claude.ai/artifact/abc">\n<meta name="qa:issues" content="#435">\n<p>page');
  writeFileSync(path.join(projects, '_other', 'artifacts', '2026-10-25-sow.html'), '<!doctype html><meta name="qa:title" content="Statement of Work">\n'
    + '<meta name="qa:updated" content="2026-10-25">\n<meta name="qa:source" content="https://claude.ai/artifact/doc">\n<meta name="qa:remote-only" content="1">\n<p>stub');
  const sp = path.join(tmp, 'claude-tmp', '-Users-me-Workspace-shop', 'sess-1', 'scratchpad', 'ba');
  mkdirSync(path.join(sp, 'img'), { recursive: true });
  writeFileSync(path.join(sp, 'img', 'a.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  writeFileSync(path.join(sp, 'page.html'), '<title>Draft for #440</title><img src="img/a.png">');
  writeFileSync(path.join(tmp, 'claude-tmp', 'outside.html'), 'secret');

  const list = await (await qa('/')).text();
  assert.match(list, /class="tk" href="https:\/\/github\.com\/acme\/SolveR\/issues\/435"[^>]*>SolveR#435</, 'a report shows its ticket as a link');
  assert.match(list, /data-search="[^"]*solver#435/i, 'the ticket number is searchable');
  assert.match(list, /href="\/solver\/artifacts\/2026-10-29-fs2\.html"[^>]*>FS2 Before and After</, 'a saved artifact opens locally');
  assert.match(list, /href="https:\/\/claude\.ai\/artifact\/doc"[^>]*>Statement of Work ↗</, 'a Docs artifact links to claude.ai');
  const solver = list.indexOf('data-key="solver"'), other = list.indexOf('data-key="_other"');
  const solverArts = list.indexOf('<h2>Artifacts ', solver);
  assert.ok(solver >= 0 && list.indexOf('<h2>Reports ', solver) < solverArts && solverArts < other,
    "a project's artifacts come right after its reports, inside its fold; the rest at the end");
  assert.match(list, /href="\/drafts\/-Users-me-Workspace-shop\/sess-1\/scratchpad\/ba\/page\.html"[^>]*>Draft for #440</, 'a scratchpad draft is listed');
  assert.equal((await qa('/solver/artifacts/2026-10-29-fs2.html')).status, 200);
  const draft = await (await qa('/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/ba/page.html')).text();
  assert.match(draft, /src="data:image\/png;base64,/, 'a draft comes back as one file with its images inside');
  for (const p of ['/drafts/outside.html', '/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/..%2F..%2F..%2Foutside.html',
    '/drafts/-Users-me-Workspace-shop/sess-1/scratchpad/ba/img/a.png', '/solver/artifacts/..%2Freports%2Fx.html', '/solver/artifacts/nope.html'])
    assert.equal((await qa(p)).status, 404, p);
});

test('the worktrees section lists a worktree a session made, with its PR and the session that worked in it', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const root = path.join(tmp, 'wtrepo'), wt = path.join(root, '.claude', 'worktrees', 'feat-x');
  mkdirSync(root, { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(root, 'a.txt'), 'a');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', 'git@github.com:o/r.git');   // only a GitHub repo has the section
  git(root, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  git(root, 'worktree', 'add', '-q', '-b', 'auto/some-plan', path.join(tmp, 'wt-auto'));   // a plan's run: not listed
  writeFileSync(path.join(wt, 'b.txt'), 'b');
  // sessions run in the root; one of them moved into the worktree
  const tdir = path.join(home, '.claude', 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(tdir, { recursive: true });
  writeFileSync(path.join(tdir, 'sess-in.jsonl'), JSON.stringify({ type: 'user', cwd: root }) + '\n' + JSON.stringify({ type: 'user', cwd: wt }) + '\n');
  writeFileSync(path.join(tdir, 'sess-out.jsonl'), JSON.stringify({ type: 'user', cwd: root }) + '\n');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'wtdemo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    let w, list;
    for (const end = Date.now() + 8000; Date.now() < end; await sleep(200)) {
      list = ((await state()).find((p) => p.name === 'wtdemo') || {}).worktrees || [];
      w = list.find((x) => x.name === 'feat-x');
      if (w && w.pr) break;
    }
    assert.ok(w && w.pr, 'the worktree shows with its PR: ' + JSON.stringify(list));
    assert.equal(list.length, 1, 'the main checkout and the auto/ run are not listed');
    assert.equal(w.slug, 'wt.feat-x');
    assert.equal(w.branch, 'feature/x');
    assert.equal(w.pr.number, 9);
    assert.equal(w.subject, 'base');
    assert.equal(w.dirty, 1);
    assert.deepEqual(w.sessions.map((s) => s.id), ['sess-in']);
    assert.equal(w.agent, 'working');
    // the local-changes view finds the worktree by its slug: the fake PR head is not a real commit here
    assert.equal((await (await get('/api/local?project=wtdemo&slug=wt.feat-x')).json()).none, true);
  } finally { writeFileSync(reg, was); }
});

test('Files of a run with no PR yet: the worktree against the base of auto-pipeline.sh, read only', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const root = path.join(tmp, 'nopr'), origin = path.join(tmp, 'nopr-origin.git'), slug = '20261129-120000-no-pr-yet';
  const wt = path.join(tmp, 'worktrees', 'nopr', slug);
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  git(tmp, 'init', '-q', '--bare', origin);
  git(root, 'init', '-q', '-b', 'develop');
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nBASE_BRANCH="develop"\nexit 0\n', { mode: 0o755 });
  writeFileSync(path.join(root, 'a.txt'), 'a\n');
  writeFileSync(path.join(root, '.plans', slug + '.md'), '# No PR yet\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', 'origin', 'develop');
  git(root, 'worktree', 'add', '-q', '-b', 'auto/' + slug, wt, 'origin/develop');
  // the run: one commit, one edit not committed, one new file
  writeFileSync(path.join(wt, 'b.txt'), 'b\n');
  git(wt, 'add', 'b.txt'); git(wt, 'commit', '-qm', 'step 1');
  writeFileSync(path.join(wt, 'a.txt'), 'a changed\n');
  writeFileSync(path.join(wt, 'c.txt'), 'c\n');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'noprdemo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    const r = await (await get('/api/local?project=noprdemo&slug=' + slug)).json();
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.noPr, true);
    assert.equal(r.base, 'develop', 'the base comes from BASE_BRANCH in auto-pipeline.sh');
    assert.equal(r.branch, 'auto/' + slug);
    assert.equal(r.ahead, 1);
    assert.equal(r.dirty, 2);
    assert.equal(r.vsPr, '');
    for (const f of ['a.txt', 'b.txt', 'c.txt']) assert.match(r.vsBase, new RegExp('\\+\\+\\+ b/' + f.replace('.', '\\.')), f + ' is in the diff');
    // the whole file of a local change is read from the worktree
    assert.deepEqual(await (await get('/api/local-file?project=noprdemo&slug=' + slug + '&path=a.txt')).json(), { ok: true, text: 'a changed\n' });
    // nothing to push without a PR
    const push = await post('/api/local-push', { project: 'noprdemo', slug, head: r.head, sig: r.sig });
    assert.equal(push.ok, false);
    assert.match(push.output, /no worktree with an open PR/);
    // a head or a sig that is not 40 hex characters: 400 before any git command, on both rows
    for (const p of ['/api/local-push', '/api/local-discard']) {
      assert.deepEqual(await rtAnswer(await rtSend('POST', p, JSON.stringify({ project: 'noprdemo', slug, head: 'x', sig: r.sig }))),
        { status: 400, body: { error: 'bad request' } }, p + ' bad head');
      assert.deepEqual(await rtAnswer(await rtSend('POST', p, JSON.stringify({ project: 'noprdemo', slug, head: r.head, sig: 'y' }))),
        { status: 400, body: { error: 'bad request' } }, p + ' bad sig');
    }
  } finally { writeFileSync(reg, was); }
});

test("a plan that names its branch shows that branch's PR, and its worktree leaves the worktrees section", async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const root = path.join(tmp, 'branchrepo'), wt = path.join(root, '.claude', 'worktrees', 'feat-x');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(root, 'a.txt'), 'a');
  git(root, 'add', 'a.txt'); git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', 'git@github.com:o/r.git');
  git(root, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  // the PR on feature/x (#9 in the fake list) was opened before this plan was written
  writeFileSync(path.join(root, '.plans', '20261109-120000-feat-x.md'),
    '# Feature X\n\n- **Type**: ticket\n- **Branch**: feature/x\n\nDone by hand.\n');
  writeFileSync(path.join(root, '.plans', '20261111-120000-new-work.md'),
    '# New work\n\n- **Branch**: auto/20261111-120000-new-work\n');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'branchdemo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    let proj, plan;
    for (const end = Date.now() + 8000; Date.now() < end; await sleep(200)) {
      proj = (await state()).find((p) => p.name === 'branchdemo') || {};
      plan = (proj.plans || []).find((p) => p.slug === '20261109-120000-feat-x');
      if (plan && plan.pr) break;
    }
    assert.equal(plan?.pr?.number, 9, 'the plan shows the PR of the branch it names: ' + JSON.stringify(plan));
    assert.equal((proj.plans.find((p) => p.slug === '20261111-120000-new-work') || {}).pr, null,
      'a plan on its own auto/<slug> branch is looked up as before');
    assert.deepEqual(proj.worktrees, [], 'the worktree shows as the plan, not twice');
    // the local-changes view finds the worktree through the plan's branch
    assert.equal((await (await get('/api/local?project=branchdemo&slug=20261109-120000-feat-x')).json()).none, true);
  } finally { writeFileSync(reg, was); }
});

test('a scout proposal: Confirm starts /skill-1-plan in a new chat in the repo root, Dismiss archives it', async () => {
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const log = path.join(ghDir, 'claude-calls.log');
  const calls = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  const before = calls().length;
  for (const s of ['20261120-070000-scout-ci-red-fix-ci', '20261120-070001-scout-flaky-e2e']) {
    writeFileSync(path.join(plansDir, s + '.md'), '# Scout: ' + s + '\n\n## Summary\n\nCI is red.\n');
    assert.deepEqual(await post('/api/meta', { project: 'demo', slug: s, status: 'proposed', tags: ['scout'] }), { ok: true });
  }
  const plan = async (s) => (await state())[0].plans.find((p) => p.slug === s);
  try {
    // only a proposal can be confirmed
    assert.equal((await post('/api/scout/confirm', { project: 'demo', slug: 'demo-plan' })).ok, false);

    const a = '20261120-070000-scout-ci-red-fix-ci';
    assert.deepEqual(await post('/api/scout/confirm', { project: 'demo', slug: a }), { ok: true });
    const start = await until(() => calls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.doesNotMatch(start, /--resume/, 'a new session, not one of the repo root');
    const chat = await until(async () => { const c = await (await get('/api/chat?project=demo&slug=' + a)).json(); return c.current && c; }, 'the session id');
    assert.equal(chat.current.id, 'ses-probe');
    const p = await plan(a);
    assert.equal(p.status, null, 'the proposal leaves the Proposed column');
    assert.equal(p.asked, true, 'the plan has a chat now');
    const sent = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', a + '.json'), 'utf8'));
    assert.equal(sent.root, true);
    assert.deepEqual(sent.own, ['ses-probe']);
    await post('/api/chat/stop', { project: 'demo', slug: a });

    const b = '20261120-070001-scout-flaky-e2e';
    assert.deepEqual(await post('/api/scout/dismiss', { project: 'demo', slug: b }), { ok: true });
    assert.equal(existsSync(path.join(plansDir, 'done', b + '.md')), true);
    assert.equal((await plan(b)).status, 'dismissed');
    assert.equal((await post('/api/scout/dismiss', { project: 'demo', slug: b })).ok, false, 'twice is refused');
  } finally {
    for (const f of [path.join(plansDir, '20261120-070000-scout-ci-red-fix-ci.md'), path.join(plansDir, 'done', '20261120-070001-scout-flaky-e2e.md')])
      rmSync(f, { force: true });
  }
});

// --- project chats (the ⌘N sheet): a chat in the repo root with no plan file ---
const pcUntil = async (fn, what, ms = 12000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
  assert.fail('timed out waiting for ' + what);
};
const pcAskDir = () => path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask');
const pcChatFiles = () => existsSync(pcAskDir()) ? readdirSync(pcAskDir()).filter((f) => /^chat-/.test(f)).sort() : [];
const pcCalls = () => { const f = path.join(ghDir, 'claude-calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : []; };
const pcChat = async (slug) => (await get('/api/chat?project=demo&slug=' + slug)).json();
const pcHistory = async (slug) => (await (await get('/api/chat/history?project=demo&slug=' + slug)).json()).items || [];
const pcDemo = async () => (await state()).find((p) => p.name === 'demo');
// a live chat saves its file late: close each chat a test started (the open claude ends in chatRestart), then remove its file
const pcClose = async (slug) => {
  await post('/api/chat/stop', { project: 'demo', slug });
  await pcUntil(async () => { const c = await pcChat(slug); return !c.busy && !c.bg; }, 'the chat to stop', 15000);
  assert.deepEqual(await post('/api/chat/new', { project: 'demo', slug }), { ok: true });
};

test('a project chat: Ask starts a chat in the repo root, the chat routes work for it, and it is no plan', async () => {
  const before = pcCalls().length, filesBefore = pcChatFiles();
  const transcript = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-probe.jsonl');
  const linesBefore = existsSync(transcript) ? readFileSync(transcript, 'utf8') : '';
  const plansBefore = (await pcDemo()).plans.map((p) => p.slug);
  const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?\nsecond line' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.slug, /^chat-\d{8}-\d{6}$/);
  const slug = r.slug;
  try {
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.doesNotMatch(startLine, /--resume/, 'a new session');
    const chat = await pcUntil(async () => { const c = await pcChat(slug); return c.current && c; }, 'the session id');
    assert.equal(chat.current.id, 'ses-probe');
    const file = JSON.parse(readFileSync(path.join(pcAskDir(), slug + '.json'), 'utf8'));
    assert.equal(file.root, true);
    assert.equal(file.chat, 'ask');
    assert.equal(file.title, 'Where does the invoice PDF get its fonts?');
    assert.deepEqual(file.own, ['ses-probe']);
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)), 'createdAt is a date');
    // claude ran in the repo root: the new answer is in the transcript folder of the root
    await pcUntil(() => existsSync(transcript) && readFileSync(transcript, 'utf8').slice(linesBefore.length)
      .includes('answer: Where does the invoice PDF get its fonts?'), 'the answer in the transcript of the repo root');
    await pcUntil(async () => (await pcHistory(slug)).some((i) => String(i.text).startsWith('answer: Where does the invoice PDF get its fonts?')), 'the answer in the history');
    const demo = await pcDemo();
    const entry = demo.chats.find((c) => c.slug === slug);
    assert.deepEqual({ ...entry, chatting: undefined, createdAt: undefined, lastActive: undefined },
      { slug, type: 'ask', title: 'Where does the invoice PDF get its fonts?', archived: false, chatting: undefined, chatWaits: 0, createdAt: undefined, lastActive: undefined });
    // lastActive is the last write of the session's transcript, so it is not before the start
    assert.ok(Date.parse(entry.lastActive) >= Date.parse(entry.createdAt) - 1000, 'lastActive comes from the transcript');
    assert.deepEqual(demo.plans.map((p) => p.slug), plansBefore, 'a project chat is no plan');

    // the other chat routes take the chat's slug as they are
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the end of the first turn');
    assert.deepEqual(await post('/api/chat/send', { project: 'demo', slug, text: 'and the logo?' }), { ok: true });
    await pcUntil(async () => (await pcHistory(slug)).some((i) => i.text === 'answer: and the logo?'), 'the second answer');
    assert.deepEqual(await post('/api/chat/stop', { project: 'demo', slug }), { ok: true });
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the stop');
    assert.deepEqual(await post('/api/chat/new', { project: 'demo', slug }), { ok: true });
    const n = pcCalls().length;
    assert.deepEqual(await post('/api/chat/send', { project: 'demo', slug, text: 'a new start' }), { ok: true });
    const again = await pcUntil(() => pcCalls().slice(n).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the new session');
    assert.doesNotMatch(again, /--resume/, 'New chat starts a new session in the root');
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the last answer');
  } finally {
    await pcClose(slug);
    rmSync(path.join(pcAskDir(), slug + '.json'), { force: true });
  }
  assert.deepEqual(pcChatFiles(), filesBefore);
  // a plan chat still works as before
  assert.equal((await get('/api/chat?project=demo&slug=demo-plan')).status, 200);
  assert.deepEqual((await pcDemo()).plans.map((p) => p.slug), plansBefore);
});

test('a project chat: New plan sends /skill-1-plan once, starts in the picked mode, and needs the skill', async () => {
  const skill = path.join(repo, '.claude', 'skills', 'skill-1-plan', 'SKILL.md');
  // without the skill: refused, and no chat file
  assert.equal((await pcDemo()).hasPlanSkill, false);
  const filesBefore = pcChatFiles();
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'plan', text: 'Add a CSV export' }),
    { ok: false, output: 'This project has no /skill-1-plan. Set it up with /bootstrap-project first.' });
  assert.deepEqual(pcChatFiles(), filesBefore);

  mkdirSync(path.dirname(skill), { recursive: true });
  writeFileSync(skill, '# skill-1-plan\n');
  let slug = null;
  try {
    assert.equal((await pcDemo()).hasPlanSkill, true);
    const before = pcCalls().length;
    // the owner typed the command out of habit (it is sent once), and the page's last mode was acceptEdits (the chat starts in it)
    const r = await post('/api/project-chat', { project: 'demo', type: 'plan', text: '/skill-1-plan Add a CSV export', mode: 'acceptEdits' });
    assert.equal(r.ok, true, JSON.stringify(r));
    slug = r.slug;
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.match(startLine, /--permission-mode acceptEdits( |$)/, 'a project chat starts in the mode the page last used');
    const st = await pcUntil(async () => { const c = await pcChat(slug); return c.waits && c.waits.length && c; }, 'the plan card');
    assert.equal(st.waits[0].id, 'perm-3');
    // the state tells the page that the chat asks (the sidebar 🔐, the tab dot and the alert read it)
    assert.equal((await pcDemo()).chats.find((c) => c.slug === slug).chatWaits, 1);
    assert.deepEqual(await post('/api/chat/answer', { project: 'demo', slug, id: 'perm-3', allow: true }), { ok: true });
    const items = await pcUntil(async () => { const h = await pcHistory(slug); return h.some((i) => i.text === 'answer: /skill-1-plan Add a CSV export (approved)') && h; }, 'the answer');
    assert.ok(!items.some((i) => String(i.text).includes('/skill-1-plan /skill-1-plan')), 'the command is sent once');
    const file = JSON.parse(readFileSync(path.join(pcAskDir(), slug + '.json'), 'utf8'));
    assert.equal(file.chat, 'plan');
    assert.equal(file.title, 'Add a CSV export');
    assert.equal((await pcDemo()).chats.find((c) => c.slug === slug).type, 'plan');
  } finally {
    if (slug) { await pcClose(slug); rmSync(path.join(pcAskDir(), slug + '.json'), { force: true }); }
  }
  // only the whole command is taken out (/skill-1-planner stays), and the title is cut to 80 characters
  let slug2 = null;
  try {
    await sleep(1100);   // the next second: a new name
    const text = '/skill-1-planner ' + 'A'.repeat(100);
    const before = pcCalls().length;
    // an unknown mode gives "Ask before edits"
    const r = await post('/api/project-chat', { project: 'demo', type: 'plan', text, mode: 'bypassPermissions' });
    assert.equal(r.ok, true, JSON.stringify(r));
    slug2 = r.slug;
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.match(startLine, /--permission-mode default( |$)/, 'an unknown mode starts in "Ask before edits"');
    const file = JSON.parse(readFileSync(path.join(pcAskDir(), slug2 + '.json'), 'utf8'));
    assert.equal(file.title, text.slice(0, 80));
    assert.equal(file.title.length, 80);
    await pcUntil(async () => { const c = await pcChat(slug2); return c.waits && c.waits.length; }, 'the plan card');
    assert.deepEqual(await post('/api/chat/answer', { project: 'demo', slug: slug2, id: 'perm-3', allow: false }), { ok: true });
    await pcUntil(async () => (await pcHistory(slug2)).some((i) => i.text === 'answer: /skill-1-plan ' + text), 'the answer to the whole text');
  } finally {
    if (slug2) { await pcClose(slug2); rmSync(path.join(pcAskDir(), slug2 + '.json'), { force: true }); }
    rmSync(path.dirname(skill), { recursive: true, force: true });
  }
});

test('a project chat: a pasted image goes with the first message; a question can be only an image, a new plan cannot', async () => {
  const transcript = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-probe.jsonl');
  const linesBefore = existsSync(transcript) ? readFileSync(transcript, 'utf8') : '';
  const filesBefore = pcChatFiles();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  // a new plan needs words; a bad image is refused; neither leaves a chat file
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'plan', text: ' ', images: [{ media_type: 'image/png', data: png }] }),
    { ok: false, output: 'Type a message first.' });
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'x', images: [{ media_type: 'text/html', data: png }] }),
    { ok: false, output: 'An image is not a PNG, JPEG, GIF or WebP picture.' });
  assert.deepEqual(pcChatFiles(), filesBefore);
  const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: '', images: [{ media_type: 'image/png', data: png }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  try {
    assert.equal(JSON.parse(readFileSync(path.join(pcAskDir(), r.slug + '.json'), 'utf8')).title, 'Question about an image');
    // the image block reached claude in the first message
    await pcUntil(() => existsSync(transcript) && readFileSync(transcript, 'utf8').slice(linesBefore.length).includes(png), 'the image in the transcript');
    await pcUntil(async () => !(await pcChat(r.slug)).busy, 'the end of the turn');
  } finally {
    await pcClose(r.slug);
    rmSync(path.join(pcAskDir(), r.slug + '.json'), { force: true });
  }
});

test('a project chat: bad requests, another site, an empty text and a name taken in the same second', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/project-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'nobody', type: 'ask', text: 'x' }) })).status, 400);
  assert.deepEqual(await post('/api/project-chat', { project: 'nobody', type: 'ask', text: 'x' }), { error: 'bad project' });
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'other', text: 'x' }), { error: 'bad type' });
  const filesBefore = pcChatFiles();
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: '  ' }), { ok: false, output: 'Type a message first.' });
  assert.deepEqual(pcChatFiles(), filesBefore);
  const self = `127.0.0.1:${port}`;
  for (const p of ['/api/project-chat', '/api/project-chat/archive'])
    assert.equal(await raw('POST', p, { Host: self, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      JSON.stringify({ project: 'demo', type: 'ask', text: 'x', slug: 'chat-20261130-141502', archived: true })), 403, p);
  assert.deepEqual(pcChatFiles(), filesBefore, 'another site starts no chat');

  // the names of now and the next seconds are taken: the start is refused and the old file stays
  mkdirSync(pcAskDir(), { recursive: true });
  const now = Date.now(), taken = [0, 1000, 2000].map((d) => 'chat-' + planStamp(new Date(now + d)));
  const old = JSON.stringify({ root: true, chat: 'ask', title: 'Old question' });
  for (const s of taken) writeFileSync(path.join(pcAskDir(), s + '.json'), old);
  try {
    assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?' }),
      { ok: false, output: 'A chat with this name exists. Try again in one second.' });
    for (const s of taken) assert.equal(readFileSync(path.join(pcAskDir(), s + '.json'), 'utf8'), old);
  } finally { for (const s of taken) rmSync(path.join(pcAskDir(), s + '.json'), { force: true }); }
});

test('a project chat whose send fails leaves no chat file', async () => {
  const root = path.join(tmp, 'gone-repo');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'gone-demo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    rmSync(root, { recursive: true, force: true });
    const r = await post('/api/project-chat', { project: 'gone-demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?' });
    assert.equal(r.ok, false);
    assert.match(r.output, /is gone/);
    const dir = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'gone-demo', 'ask');
    assert.deepEqual(existsSync(dir) ? readdirSync(dir).filter((f) => /^chat-/.test(f)) : [], []);
  } finally { writeFileSync(reg, was); }
});

test('a project chat: Archive waits for the agent (a turn or a background task), and every archived chat is listed', async () => {
  // bad requests
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'demo-plan', archived: true }), { error: 'bad request' });
  // Copy image of a sprint table: a body that is not a PNG never reaches the clipboard
  for (const png of [undefined, 42, '', Buffer.from('not a png at all').toString('base64')])
    assert.deepEqual(await post('/api/clipboard-image', { png }), { error: 'bad png' });
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'chat-20990101-000000', archived: 'yes' }), { error: 'bad request' });
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/project-chat/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'demo', slug: 'chat-20990101-000000', archived: true }) })).status, 404);
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'chat-20990101-000000', archived: true }), { error: 'not a project chat' });

  const busyText = 'The agent is still working. Stop it or wait for the answer first.';
  const made = [];
  try {
    // a turn that runs
    const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'hold on' });
    assert.equal(r.ok, true, JSON.stringify(r));
    made.push(r.slug);
    await pcUntil(async () => (await pcChat(r.slug)).busy, 'the turn');
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).chatting, true, 'the state shows the chat working');
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: true }), { ok: false, output: busyText });
    await post('/api/chat/stop', { project: 'demo', slug: r.slug });
    await pcUntil(async () => { const c = await pcChat(r.slug); return !c.busy && !c.bg; }, 'the end of the turn', 15000);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: true }), { ok: true });
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).archived, true);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: false }), { ok: true });
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).archived, false);
    await pcClose(r.slug);

    // a background task that runs after the turn ended
    await sleep(1100);   // the next second: a new name
    const b = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'background job' });
    assert.equal(b.ok, true, JSON.stringify(b));
    made.push(b.slug);
    await pcUntil(async () => { const c = await pcChat(b.slug); return !c.busy && c.bg === 1; }, 'the background task');
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: b.slug, archived: true }), { ok: false, output: busyText });
    await pcClose(b.slug);
  } finally {
    for (const s of made) rmSync(path.join(pcAskDir(), s + '.json'), { force: true });
  }

  // every archived chat is in the state, with no cap
  const old = ['chat-20200101-000000', 'chat-20200101-000001', 'chat-20200101-000002'];
  for (const s of old) writeFileSync(path.join(pcAskDir(), s + '.json'), JSON.stringify({ root: true, chat: 'ask', title: 'Old question', archived: true }));
  // a chat file with a chat- name but no `chat` kind is not a project chat: not listed, and its archive gives 404
  const noKind = 'chat-20200101-000003';
  writeFileSync(path.join(pcAskDir(), noKind + '.json'), JSON.stringify({ root: true }));
  try {
    const chats = (await pcDemo()).chats.filter((c) => old.includes(c.slug));
    assert.deepEqual(chats.map((c) => [c.slug, c.archived, c.title]), old.slice().reverse().map((s) => [s, true, 'Old question']));
    assert.equal((await pcDemo()).chats.some((c) => c.slug === noKind), false);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: noKind, archived: true }), { error: 'not a project chat' });
    assert.deepEqual(JSON.parse(readFileSync(path.join(pcAskDir(), noKind + '.json'), 'utf8')), { root: true }, 'not archived');
  } finally { for (const s of [...old, noKind]) rmSync(path.join(pcAskDir(), s + '.json'), { force: true }); }
});

test('the server: a project chat start that throws answers with the error code only and logs through redact()', async () => {
  const src = readFileSync(SCRIPT, 'utf8');
  const fn = src.slice(src.indexOf('const projectChatStart = '), src.indexOf('const projectChatArchive = '));
  const c = fn.slice(fn.indexOf('} catch (e) {', fn.indexOf('await chatMessage(')));
  const body = c.slice(0, c.indexOf('\n  }\n'));
  assert.match(body, /redact\(String\(e\.message \|\| e\)\)/);
  assert.match(body, /output: 'The chat could not start \(' \+ \(\(e && e\.code\) \|\| 'error'\) \+ '\)\. The server log has the details\.'/);
  assert.doesNotMatch(body.replace(/console\.log\([^\n]*\n/g, ''), /e\.message/, 'no message text goes to the page');
  assert.match(body, /rmSync\(file, \{ force: true \}\)/, 'the chat file goes');
});

test('the Scout drawer lists the missing setup steps, runs the scout and shows its last run and log', async () => {
  const scoutState = async () => (await get('/api/scout')).json();
  let s = await scoutState();
  assert.equal(s.config, false);
  assert.equal(s.installed, false);
  assert.equal((await post('/api/scout/run', {})).ok, false, 'no config, no run');

  writeFileSync(path.join(home, '.claude', 'scout.json'), JSON.stringify({ projects: {
    demo: { base: 'main', checks: ['stuck-prs'], aws: { profile: 'demo-scout', region: 'eu-west-1', logGroups: ['/x'] } },
    ghost: { checks: ['stuck-prs'] } } }));
  s = await scoutState();
  assert.equal(s.config, true);
  assert.deepEqual(s.projects.map((p) => [p.name, p.registered, p.aws && p.aws.ok]), [['demo', true, false], ['ghost', false, null]]);
  mkdirSync(path.join(home, '.aws'), { recursive: true });
  writeFileSync(path.join(home, '.aws', 'config'), '[profile demo-scout]\nregion = eu-west-1\n');
  assert.equal((await scoutState()).projects[0].aws.ok, true, 'the profile is found by name, no key is read');

  // a run of the one project on the dashboard: its failed check shows in the log and in the last run
  writeFileSync(path.join(home, '.claude', 'scout.json'), JSON.stringify({ projects: { demo: { base: 'main', checks: ['stuck-prs'] } } }));
  assert.equal((await post('/api/scout/run', {})).ok, true);
  const deadline = Date.now() + 20000;
  do { await sleep(200); s = await scoutState(); } while (Date.now() < deadline && s.running);
  assert.equal(s.running, false);
  assert.match(s.log, /demo: 0 finding\(s\), 0 new proposal\(s\)/);
  assert.ok(s.projects[0].lastRun, 'the last run is shown');
  assert.match(s.projects[0].lastRun.warnings.join(' '), /gh pr list/, 'the fake gh answers no JSON, so the check is reported as failed');
});

test('the Scout drawer names the scout script and its docs in this checkout, and both files exist', async () => {
  const s = await (await get('/api/scout')).json();
  const real = (p) => p.replace(/^~(?=\/|$)/, home);
  assert.match(s.script, /\/apps\/scout\/scout\.mjs$/);
  assert.match(s.docs, /\/docs\/scout\.md$/);
  assert.ok(existsSync(real(s.script)), `${s.script} exists`);
  assert.ok(existsSync(real(s.docs)), `${s.docs} exists`);
});

test('the Scout drawer counts the daily job as installed only while the script of its plist exists', async () => {
  const plist = path.join(home, 'Library', 'LaunchAgents', 'com.plans-dashboard.scout.plist');
  const xml = (script) => '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>Label</key>\n\t<string>com.plans-dashboard.scout</string>\n'
    + `\t<key>ProgramArguments</key>\n\t<array>\n\t\t<string>${process.execPath}</string>\n\t\t<string>${script}</string>\n\t</array>\n</dict>\n</plist>\n`;
  mkdirSync(path.dirname(plist), { recursive: true });
  try {
    writeFileSync(plist, xml(path.join(home, 'Workspace', 'claude-config', 'moved-away', 'scout.mjs')));
    assert.equal((await (await get('/api/scout')).json()).installed, false, 'a plist from before the move shows the --install step again');
    writeFileSync(plist, xml(path.join(path.dirname(SCRIPT), '..', 'scout', 'scout.mjs')));
    assert.equal((await (await get('/api/scout')).json()).installed, true);
    // a plist the dashboard cannot read a script from is still an installed job
    writeFileSync(plist, '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>com.plans-dashboard.scout</string></dict></plist>\n');
    assert.equal((await (await get('/api/scout')).json()).installed, true, 'a plist without ProgramArguments counts as installed');
    rmSync(plist);
    assert.equal((await (await get('/api/scout')).json()).installed, false, 'no plist, no job');
  } finally {
    rmSync(plist, { force: true });
  }
});

test('Unmute lets the scout count a muted check or finding again from now', async () => {
  const f = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'scout.json');
  writeFileSync(f, JSON.stringify({ findings: {}, learn: { mutedChecks: { 'stuck-prs': 'you dismissed its last 5 proposals' },
    mutedKeys: { 'ci-red:CI': { title: 'Fix CI', why: 'proposed 3 times, never confirmed' } }, stats: {} }, checkRuns: { 'stuck-prs': { runs: 9, found: 9, quiet: 0 } } }));
  let s = await (await get('/api/scout')).json();
  assert.ok(s.projects.find((p) => p.name === 'demo').learn.mutedChecks['stuck-prs']);
  assert.deepEqual(await post('/api/scout/unmute', { project: 'demo', check: 'stuck-prs' }), { ok: true });
  assert.deepEqual(await post('/api/scout/unmute', { project: 'demo', key: 'ci-red:CI' }), { ok: true });
  assert.equal((await post('/api/scout/unmute', { project: 'nope', check: 'x' })).ok, false);
  const st = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual(Object.keys(st.unmuted).sort(), ['check:stuck-prs', 'key:ci-red:CI']);
  assert.deepEqual(st.learn.mutedChecks, {});
  assert.deepEqual(st.learn.mutedKeys, {});
  s = await (await get('/api/scout')).json();
  assert.equal(s.projects.find((p) => p.name === 'demo').checkRuns['stuck-prs'].runs, 9);
});

test('docs-media copies a dashboard that starts and serves the page, without the test folders', async () => {
  // a dynamic import after CHROME is set: without the IS_MAIN guard the import exits the test run
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';
  const { copyDashboard } = await import('../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;

  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-copy-')));
  // a node_modules/ folder in the source (git ignores it) must not reach the copy
  const nodeModules = path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'node_modules');
  const madeNodeModules = !existsSync(nodeModules);
  if (madeNodeModules) { mkdirSync(nodeModules); writeFileSync(path.join(nodeModules, 'marker.txt'), 'test'); }
  let child;
  try {
    const dash = path.join(box, 'Workspace', 'claude-config');
    const script = copyDashboard(dash);
    assert.equal(existsSync(path.join(dash, 'scripts', 'node_modules')), false, 'scripts/node_modules is not copied');
    assert.equal(script, path.join(dash, 'apps', 'dashboard', 'server.mjs'));
    for (const f of ['apps/dashboard/server.mjs', 'apps/dashboard/page/app.js', 'apps/dashboard/chat-relay.mjs',
      'scripts/artifact-copies.mjs', 'scripts/page-versions.mjs', 'skills/bootstrap-project/scripts/render.mjs',
      '.claude/scripts/run-usage.mjs'])
      assert.ok(existsSync(path.join(dash, f)), `${f} is copied`);
    for (const app of readdirSync(path.join(dash, 'apps')))
      assert.equal(existsSync(path.join(dash, 'apps', app, 'test')), false, `apps/${app}/test is not copied`);

    const copyHome = path.join(box, 'home');
    mkdirSync(path.join(copyHome, '.claude'), { recursive: true });
    const copyPort = await freePort(), copyQaPort = await freePort();
    child = spawn(process.execPath, [script], {
      env: { ...process.env, HOME: copyHome, DASH_PORT: String(copyPort), QA_REPORTS_PORT: String(copyQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    let res;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { res = await fetch(`http://127.0.0.1:${copyPort}/`); break; } catch {}
    }
    assert.ok(res, 'the copied server answers: ' + err);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /id="stabs"/, 'the copy serves the page of this checkout');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
    if (madeNodeModules) rmSync(nodeModules, { recursive: true, force: true });
  }
});

test('/api/state: one build for requests that come together, a result cache, and a POST clears it', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-cache-')));
  let child;
  try {
    const cacheHome = path.join(box, 'home'), cacheRepo = path.join(box, 'repo'), cachePlans = path.join(cacheRepo, '.plans');
    mkdirSync(path.join(cacheHome, '.claude'), { recursive: true });
    mkdirSync(cachePlans, { recursive: true });
    // a pipeline project: each build awaits pipelineLive(), a ps child process
    mkdirSync(path.join(cacheRepo, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(cacheRepo, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(path.join(cachePlans, 'cache-plan.md'), '# Plan: Cache plan\n');
    writeFileSync(path.join(cacheHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'cache', client: 'Test', root: cacheRepo, plansDir: cachePlans, launchers: [] }],
    }));
    // a slow ps: each build waits 0.5 s, so the parallel requests always come while the first build runs (ps -p still answers)
    mkdirSync(path.join(box, 'bin'));
    writeFileSync(path.join(box, 'bin', 'ps'), '#!/bin/sh\ncase "$1" in -axww) sleep 0.5; exit 0;; esac\nexec /bin/ps "$@"\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    const cachePort = await freePort(), cacheQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: cacheHome, DASH_PORT: String(cachePort), QA_REPORTS_PORT: String(cacheQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '60000',
             PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
             FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p, init) => fetch(`http://127.0.0.1:${cachePort}${p}`, init);
    // the start probe is /api/usage, so no state build runs before the first request below
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the cache server answers: ' + err);
    const read = async () => {
      const r = await at('/api/state');
      assert.equal(r.status, 200);
      return { n: r.headers.get('x-state-build'), body: await r.text() };
    };
    const five = await Promise.all([read(), read(), read(), read(), read()]);
    for (const r of five) assert.match(r.n, /^\d+$/);
    assert.equal(new Set(five.map((r) => r.n)).size, 1, 'requests that come together share one build');
    assert.equal(new Set(five.map((r) => r.body)).size, 1, 'and get the same bytes');
    const slugs = (r) => JSON.parse(r.body)[0].plans.map((p) => p.slug);

    // the result cache: a new plan file does not show while the build is less than 60 s old
    writeFileSync(path.join(cachePlans, 'cache-two.md'), '# Plan: Cache two\n');
    const cached = await read();
    assert.equal(cached.n, five[0].n);
    assert.ok(!slugs(cached).includes('cache-two'));

    // a POST clears the cache: the next GET is a new build with the new file and the new status
    const meta = await at('/api/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'cache', slug: 'cache-plan', status: 'in review' }) });
    assert.deepEqual(await meta.json(), { ok: true });
    const fresh = await read();
    assert.equal(+fresh.n, +five[0].n + 1);
    assert.ok(slugs(fresh).includes('cache-two'));
    assert.equal(JSON.parse(fresh.body)[0].plans.find((p) => p.slug === 'cache-plan').status, 'in review');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

test('/api/ledger builds only its group, and a state build reads the process list once for all plans', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-group-')));
  let child;
  try {
    const gHome = path.join(box, 'home'), psLog = path.join(box, 'ps.log');
    mkdirSync(path.join(gHome, '.claude'), { recursive: true });
    // two pipeline projects: alpha (group alpha, three active plans) and bravo (group bravo)
    const repo = (name) => {
      const root = path.join(box, name), plans = path.join(root, '.plans');
      mkdirSync(plans, { recursive: true });
      mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
      writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      return { name, client: 'Test', group: name, root, plansDir: plans, launchers: [] };
    };
    const alpha = repo('alpha'), bravo = repo('bravo');
    for (const s of ['a-one', 'a-two', 'a-three']) writeFileSync(path.join(alpha.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    // a folder named like a plan: reading bravo's plans fails, so a build that reads bravo fails
    mkdirSync(path.join(bravo.plansDir, 'broken.md'));
    writeFileSync(path.join(gHome, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [alpha, bravo] }));
    // ps writes one log line for each process-list read; ps -p still answers
    mkdirSync(path.join(box, 'bin'));
    writeFileSync(path.join(box, 'bin', 'ps'), '#!/bin/sh\ncase "$1" in -axww) echo read >> "$PS_LOG"; exit 0;; esac\nexec /bin/ps "$@"\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    const gPort = await freePort(), gQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: gHome, DASH_PORT: String(gPort), QA_REPORTS_PORT: String(gQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '0', PS_LOG: psLog,
             PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
             FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p) => fetch(`http://127.0.0.1:${gPort}${p}`);
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the server answers: ' + err);
    const reads = () => (existsSync(psLog) ? readFileSync(psLog, 'utf8').split('\n').filter(Boolean).length : 0);

    // the alpha ledger does not read bravo: it answers, while the full state fails on bravo's broken plan
    const before = reads();
    const r = await at('/api/ledger?group=alpha');
    assert.equal(r.status, 200, 'the alpha ledger does not build bravo: ' + err);
    const d = await r.json();
    assert.deepEqual(d.projects.map((p) => p.name), ['alpha']);
    assert.equal(reads() - before, 1, 'the three alpha plans share one process-list read');
    assert.equal((await at('/api/ledger?group=bravo')).status, 500);
    assert.equal((await at('/api/state')).status, 500, 'a full build reads bravo');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

test('/api/insights: the runs and the plan counts, a cache that a run-log change or a POST clears, the access rules and the page routes', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-insights-')));
  let child;
  try {
    const insHome = path.join(box, 'home'), insRepo = path.join(box, 'repo'), insPlans = path.join(insRepo, '.plans');
    mkdirSync(path.join(insHome, '.claude'), { recursive: true });
    mkdirSync(path.join(insPlans, 'done'), { recursive: true });
    writeFileSync(path.join(insPlans, 'a.md'), '# Plan: A\n\n- **Parent**: .plans/b-parent.md\n\n## Goal\n');
    writeFileSync(path.join(insPlans, 'b-parent.md'), '# Demo work\n\n> **Master plan.** No steps.\n\n## Plans\n');
    writeFileSync(path.join(insPlans, 'done', '20261120-101500-c.md'), '# Plan: C\n');
    writeFileSync(path.join(insHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'insights-demo', client: 'Test', root: insRepo, plansDir: insPlans, launchers: [] }],
    }));
    mkdirSync(path.join(box, 'gh'));
    const insPort = await freePort(), insQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: insHome, DASH_PORT: String(insPort), QA_REPORTS_PORT: String(insQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1',
             PATH: path.join(ghDir, 'bin') + ':' + process.env.PATH, FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p, init) => fetch(`http://127.0.0.1:${insPort}${p}`, init);
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the insights server answers: ' + err);
    const read = async () => {
      const r = await at('/api/insights');
      assert.equal(r.status, 200);
      const text = await r.text();
      return { text, ...JSON.parse(text) };
    };

    // an empty run log: no runs, the plan counts of the registry entry, no local paths
    const empty = await read();
    assert.deepEqual(empty.runs, []);
    // created: the stamps of the plan file names; prs: [] (the demo repo has no GitHub remote)
    assert.deepEqual(empty.projects, [{ name: 'insights-demo', group: null, plans: { open: 2, parent: 1, done: 1 }, created: ['20261120-101500'], prs: [] }]);
    assert.ok(Number.isInteger(empty.build));
    assert.doesNotMatch(empty.text, /plansDir|"src"/);
    assert.ok(!empty.text.includes(insHome) && !empty.text.includes(box), 'the body has no local path');

    // runs: the last line of a pair, a project that is only in the run log, an unparsable line skipped
    const logFile = path.join(insHome, '.claude', 'pipeline-dashboard', 'insights.jsonl');
    mkdirSync(path.dirname(logFile), { recursive: true });
    const src = { logSize: 10, logMtimeMs: 1, reportSize: 5, reportMtimeMs: 1 };
    const line = (project, slug, cost, day) => JSON.stringify({ v: 1, project, slug, src, launched: `2026-11-${day}T10:00:00.000Z`,
      ended: `2026-11-${day}T11:00:00.000Z`, mode: 'pr', outcome: 'needs-you', status: 'PR OPEN', pr: null, results: 1, cost,
      costSource: 'total', tokens: null, phases: {}, minutes: 20 }) + '\n';
    writeFileSync(logFile, line('insights-demo', 'run-one', 1, 20) + line('insights-demo', 'run-one', 2, 20)
      + line('gone-demo', 'run-two', 3, 22) + '{ not json\n');
    const full = await read();
    assert.equal(full.runs.length, 2);
    assert.equal(full.runs.find((r) => r.slug === 'run-one').cost, 2, 'the last line of the pair');
    assert.ok(full.runs.some((r) => r.project === 'gone-demo'));
    assert.ok(full.build > empty.build, 'a new build');
    assert.doesNotMatch(full.text, /"src"|"costSource"|"status"/);

    // the cache: a new plan file does not show; a new run-log line clears it
    writeFileSync(path.join(insPlans, 'd.md'), '# Plan: D\n');
    const cached = await read();
    assert.equal(cached.build, full.build);
    assert.equal(cached.projects[0].plans.open, 2);
    appendFileSync(logFile, line('insights-demo', 'run-three', 4, 24));
    const grown = await read();
    assert.ok(grown.build > full.build);
    assert.equal(grown.projects[0].plans.open, 3);
    assert.equal(grown.runs.length, 3);

    // a v: 2 line passes its quality fields; a v: 1 line has them as null
    appendFileSync(logFile, JSON.stringify({ ...JSON.parse(line('insights-demo', 'run-four', 5, 25)), v: 2, rounds: 2,
      findings: { fixed: 1, deferred: 0, decided: 0, other: 0 }, revert: { killed: 3, survived: 0, invalid: 0 } }) + '\n');
    const q = await read();
    assert.equal(q.runs.length, 4);
    const four = q.runs.find((r) => r.slug === 'run-four');
    assert.equal(four.rounds, 2);
    assert.deepEqual(four.findings, { fixed: 1, deferred: 0, decided: 0, other: 0 });
    assert.deepEqual(four.revert, { killed: 3, survived: 0, invalid: 0 });
    const one = q.runs.find((r) => r.slug === 'run-one');
    for (const k of ['rounds', 'findings', 'revert']) assert.equal(one[k], null, 'a v: 1 run has no ' + k);

    // a request that is not a GET clears it
    writeFileSync(path.join(insPlans, 'e.md'), '# Plan: E\n');
    const meta = await at('/api/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'insights-demo', slug: 'a', status: 'ready' }) });
    assert.equal(meta.status, 200);
    const posted = await read();
    assert.ok(posted.build > grown.build);
    assert.equal(posted.projects[0].plans.open, 4);
    // the chat usage log: its entries come as chats, and a change of it makes a new body (also a cache key)
    assert.deepEqual(empty.chats, []);
    writeFileSync(path.join(insHome, '.claude', 'pipeline-dashboard', 'insights-chats.jsonl'), JSON.stringify({ v: 1, at: '2026-11-21T10:00:00.000Z',
      key: 'res-demo', project: 'insights-demo', group: null, kind: 'project', slug: 'chat-20261121-100000', session: 'sess-demo', cost: 0.5,
      tokens: { input: 1, cacheWrite: 2, cacheRead: 3, output: 4 } }) + '\n');
    const withChat = await read();
    assert.ok(withChat.build > posted.build);
    assert.deepEqual(withChat.chats.map((c) => [c.kind, c.project, c.turns, c.cost]), [['project', 'insights-demo', 1, 0.5]]);

    // access (13A): the same checks as every other route
    const self = `127.0.0.1:${insPort}`;
    assert.equal(await raw('GET', '/api/insights', { Host: self, 'Sec-Fetch-Site': 'cross-site' }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: `evil.example:${insPort}` }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: self, Origin: 'https://evil.example' }, undefined, insPort), 403);
    assert.equal(await raw('GET', '/api/insights', { Host: self, 'Sec-Fetch-Site': 'same-origin' }, undefined, insPort), 200);

    // a read error: a folder in place of the run log gives no runs or a clean 500, and the server keeps answering
    rmSync(logFile);
    mkdirSync(logFile);
    const bad = await at('/api/insights');
    const badText = await bad.text();
    if (bad.status === 200) assert.deepEqual(JSON.parse(badText).runs, []);
    else {
      assert.equal(bad.status, 500);
      assert.equal(badText, '{"error":"Cannot read the run log or the plan files. See the server log."}');
    }
    assert.equal((await at('/api/state')).status, 200);
    rmSync(logFile, { recursive: true, force: true });

    // the page routes
    const rootPage = await (await at('/')).text();
    for (const p of ['/insights', '/dashboard']) {
      const r = await at(p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers.get('content-type'), /^text\/html/);
      assert.equal(await r.text(), rootPage, p + ' serves the page');
    }
    assert.equal((await at('/insightsx')).status, 404);
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

// a fixed local "now" and made-up runs for the insights tests that also read the page (the others are in test/insights-math.test.mjs)
const INS_NOW = new Date(2026, 10, 26, 23, 59).getTime();
const insRun = (o) => ({ project: 'demo-api', slug: 'run', launched: null, ended: null, mode: 'pr', outcome: 'needs-you',
  pr: null, results: 1, cost: 1, phases: {}, minutes: 10, ...o });

test('the page: insWeekStart and insBuckets give local days, Monday weeks and months, empty ones too', async () => {
  const m = insM;
  const page = await pageText();
  assert.equal(m.insWeekStart(new Date(2026, 10, 22, 18, 0).getTime()), new Date(2026, 10, 16, 0, 0).getTime(), 'a Sunday');
  assert.equal(m.insWeekStart(new Date(2026, 10, 16, 0, 30).getTime()), new Date(2026, 10, 16, 0, 0).getTime(), 'a Monday 00:30');
  // across the daylight-saving change of late October (in time zones that have one)
  const long = m.insBuckets([insRun({ launched: new Date(2026, 9, 14, 12).toISOString() })], 'week', null, INS_NOW);
  assert.ok(long.length >= 7);
  for (const w of long) {
    const d = new Date(w.start);
    assert.equal(d.getDay(), 1, d.toString());
    assert.equal(d.getHours(), 0, d.toString());
    assert.equal(d.getMinutes(), 0, d.toString());
  }
  const weeks = m.insBuckets([
    insRun({ launched: new Date(2026, 10, 4, 12).toISOString(), cost: 1 }),
    insRun({ launched: new Date(2026, 10, 17, 12).toISOString(), cost: 2 }),
    insRun({ project: 'demo-web', launched: new Date(2026, 10, 19, 12).toISOString(), cost: 0.5 }),
    insRun({ project: 'demo-web', launched: new Date(2026, 10, 20, 12).toISOString(), cost: null }),
  ], 'week', null, INS_NOW);
  assert.deepEqual(weeks.map((w) => w.start), [2, 9, 16, 23].map((d) => new Date(2026, 10, d).getTime()));
  assert.equal(weeks[1].runs, 0, 'the empty week 2026-11-09');
  assert.deepEqual(weeks[2].by, { 'demo-api': 2, 'demo-web': 0.5 });
  assert.equal(weeks[2].total, 2.5);
  assert.equal(weeks[2].runs, 3);
  assert.equal(weeks[3].runs, 0, 'the week of now');
  assert.deepEqual(m.insBuckets([], 'week', null, INS_NOW), []);
  // days: every day of the period, empty ones too, across the daylight-saving change
  const days = m.insBuckets([insRun({ launched: new Date(2026, 10, 24, 9).toISOString(), cost: 3 })], 'day', new Date(2026, 9, 20).getTime(), INS_NOW);
  assert.equal(days.length, 38, '20 Oct to 26 Nov');
  assert.ok(days.every((d) => new Date(d.start).getHours() === 0));
  assert.deepEqual(days.filter((d) => d.runs).map((d) => [d.start, d.total]), [[new Date(2026, 10, 24).getTime(), 3]]);
  // months
  const months = m.insBuckets([insRun({ launched: new Date(2026, 0, 31, 23).toISOString() })], 'month', null, INS_NOW);
  assert.deepEqual(months.map((x) => new Date(x.start).getMonth()), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(months[0].runs, 1);
  assert.equal(m.insStep(new Date(2026, 0, 31).getTime(), 'month', 1), new Date(2026, 1, 1).getTime(), 'the month after 31 Jan is February');
  // the step follows the length of the period
  assert.equal(m.insUnit(7), 'day');
  assert.equal(m.insUnit(31), 'day');
  assert.equal(m.insUnit(32), 'week');
  assert.equal(m.insUnit(183), 'week');
  assert.equal(m.insUnit(184), 'month');
  assert.match(page, /const unit = insUnit\(Math\.round\(\(end - \(span \? span\.from : firstRun\)\) \/ INS_DAY\)\);/, 'whole days: October (31 days and 1 hour) is per day');
});

test('the page: a project that is only in the run log gets a hue that no registered project has (insFreeHue, insLook)', async () => {
  const m = insM;
  const page = await pageText();
  const projHues = JSON.parse(/const PROJ_HUES = (\[[^\]]*\])/.exec(page)[1]);
  assert.deepEqual(m.INS_EXTRA_HUES.slice(0, projHues.length), projHues, 'the list starts with the six project hues');
  assert.equal(new Set(m.INS_EXTRA_HUES).size, m.INS_EXTRA_HUES.length, 'no hue twice');
  // 2 registered projects: the first run-log-only project takes the third project hue
  assert.equal(m.insFreeHue([205, 320], 0), 25);
  // 7 registered projects use all six hues (the 7th repeats 205): the run-log-only ones get hues between them
  const six = projHues;
  assert.equal(m.insFreeHue([...six, 205], 0), 185);
  assert.equal(m.insFreeHue([...six, 205], 1), 235);
  for (let k = 0; k < 8; k++) assert.ok(!six.includes(m.insFreeHue(six, k)), 'run-log-only project ' + k + ' has a hue of its own');
  // every hue in use: it starts the list again
  assert.equal(m.insFreeHue(m.INS_EXTRA_HUES, 0), 205);
  // the page uses it for the run-log-only projects
  const look = pageBlock(page, 'function insLook(', '\n}\n');
  assert.match(look, /insFreeHue\(used, i - reg\)/);
  assert.doesNotMatch(look, /PROJ_HUES\[i %/);
});

test('the page: the quality panels draw their bars, the note and the empty texts', async () => {
  const page = await pageText();
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n') + '\n}\n';
  // the panel functions read the math of page/js/insights-math.js: it comes in as parameters
  const p = new Function('insRounds', 'insFindings', 'insReverts', 'insHave',
    "const esc = (x) => String(x ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);" +
    "const insEmpty = '<p class=\"dim insnone\">No runs in this period.</p>';" +
    pageBlock(page, 'const insQBar = ', ';\n') + ';\n' +
    fn('insQualityNone') + fn('insRoundPanel') + fn('insFindPanel') + fn('insRevertPanel') +
    'return { insRounds, insFindings, insReverts, insRoundPanel, insFindPanel, insRevertPanel };')(insM.insRounds, insM.insFindings, insM.insReverts, insM.insHave);
  // no run, then runs with no data
  for (const [panel, sum] of [['insRoundPanel', 'insRounds'], ['insFindPanel', 'insFindings'], ['insRevertPanel', 'insReverts']]) {
    assert.match(p[panel](p[sum]([])), /No runs in this period\./, panel);
    assert.match(p[panel](p[sum]([insRun({})])), /No run in this period has this data\./, panel);
  }
  const r = p.insRoundPanel(p.insRounds([insRun({ rounds: 1 }), insRun({ rounds: 2 }), insRun({ rounds: 2 })]));
  assert.match(r, /1 round<\/span>.*width:50\.0%.*1 run<\/span>/);
  assert.match(r, /2 rounds<\/span>.*width:100\.0%.*2 runs<\/span>/);
  const f = p.insFindPanel(p.insFindings([insRun({ findings: { fixed: 3, deferred: 1, decided: 0, other: 0 } })]));
  assert.match(f, /Fixed<\/span>.*3 · 75%/);
  assert.match(f, /class="inshb warn"><span class="n">Deferred<\/span>.*1 · 25%/);
  assert.match(f, /Invalid or other<\/span>.*0 · 0%/);
  const z = p.insFindPanel(p.insFindings([insRun({ findings: { fixed: 0, deferred: 0, decided: 0, other: 0 } })]));
  assert.doesNotMatch(z, /NaN|%<\/span>/, 'all zero: no share, no NaN');
  assert.match(z, /width:0\.0%/);
  const v = p.insRevertPanel(p.insReverts([insRun({ revert: { killed: 4, survived: 1, invalid: 0 } })]));
  assert.match(v, /class="inshb bad"><span class="n">Survived<\/span>/);
  assert.match(v, /80% of the valid checks killed \(4 of 5\)/);
  assert.doesNotMatch(p.insRevertPanel(p.insReverts([insRun({ revert: { killed: 0, survived: 0, invalid: 2 } })])), /valid checks killed/, 'no note when nothing is valid');
});

test('the page: the Ship | Stats switch, the Insights section and the page switch wiring', async () => {
  const page = await pageText();
  const server = readFileSync(SCRIPT, 'utf8');
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  // one click switches the page: two links side by side in the header, no dropdown
  const sw = pageBlock(page, '<h1 id="home" class="pagetabs">', '</h1>');
  assert.match(sw, /<a class="pagetab" id="pageDash" href="\/dashboard"[^>]*>Ship<\/a>/);
  assert.match(sw, /<a class="pagetab" id="pageIns" href="\/insights"[^>]*>Stats<\/a>/);
  assert.doesNotMatch(page, /pagemenu|popovertarget="pagemenu"/);
  assert.match(page, /<section id="insights" hidden/);
  const tools = pageBlock(page, '<div id="hdmenu"', '</div>');
  for (const id of ['boardBtn', 'scoutBtn', 'noteBtn', 'qaLink', 'guidebtn', 'settingsbtn', 'alertBtn', 'themeBtn'])
    assert.match(tools, new RegExp('id="' + id + '"'), id + ' stays in the ⋯ menu');

  const applyPage = fn('applyPage');
  assert.match(applyPage, /try \{ localStorage\.setItem\('dash-page', pageNow\); \} catch \{\}/);
  assert.match(applyPage, /if \(ins\) loadInsights\(\)/);
  const readUrl = fn('readUrl');
  assert.match(readUrl, /try \{ stored = localStorage\.getItem\('dash-page'\); \} catch \{\}/);
  assert.match(readUrl, /dashSearch = location\.search;\n  const q/, 'a Dashboard path sets dashSearch');
  const api = pageBlock(server, "path: '/api/insights'", 'return res.end(body)');
  assert.ok(api.indexOf('insightsBody()') >= 0 && api.indexOf('insightsBody()') < api.indexOf('res.writeHead'), 'the body is built before the headers');
  // the read error: the end-to-end test cannot force a throw (readLedger and planCounts catch their own), so the branch is checked here
  assert.match(api, /try \{ body = insightsBody\(\); \} catch \(e\) \{\n\s+console\.log\('insights: ' \+ redact\(String\(e\.message \|\| e\)\)\);\n\s+return json\(res, 500, \{ error: 'Cannot read the run log or the plan files\. See the server log\.' \}\);/,
    'a read error is a 500 with a fixed message; the message with a path stays in the server log');
  const render = fn('renderInsights');
  assert.match(render, /if \(!insData\) \{\n    el\.innerHTML = insErr \? '<div class="insmsg">Cannot load Insights: ' \+ esc\(insErr\) \+ '<\/div>' : '<div class="insmsg dim">loading…<\/div>';/);
  assert.match(render, /if \(focusSel\) el\.querySelector\(focusSel\)\?\.focus\(/, 'a redraw keeps the focus on the period, chip or Table button');
  const load = pageBlock(page, 'async function loadInsights(', '\n}\n');
  assert.match(load, /if \(pageNow === 'insights' && !insData\) renderInsights\(\);/, 'a failed reload keeps the numbers that are on the page');
  assert.doesNotMatch(load, /byId\('insights'\)\.innerHTML/);
  assert.equal(load.split('if (n !== insReq) return;').length - 1, 2, 'an answer of an older request is dropped, on success and on error');
  assert.match(fn('insWeekPanel'), /for \(const f of top \? \[0, 0\.5, 1\] : \[0\]\)/, 'no spend: only the $0.00 line');
  assert.match(page, /\.pagetab:not\(\[aria-current="page"\]\) \{[^}]*transform:translate3d\(/, 'the other page floats behind the current one');
  assert.match(page, /\.pagetabs\.anim \.pagetab\[aria-current="page"\] \{ animation:pt-in /, 'the swap animates only after a click');
  // the period: one button that opens the popover of presets and the range calendar; the popover is outside #insights,
  // so the 60-second redraw does not close it
  assert.match(render, /<button id="insPerBtn" class="insperbtn" popovertarget="insperpop"/);
  assert.match(page, /<div id="insperpop" class="insperpop" popover/);
  assert.doesNotMatch(page, /type="date"|data-range=/, 'no native date fields');
  assert.match(page, /\.insd\.a, \.insd\.b \{[^}]*background:var\(--accent\);[^}]*color:var\(--accentfg\);/, 'the range ends take the primary colours');
  const pop = pageBlock(page, "byId('insperpop').addEventListener('click'", '\n});');
  assert.match(pop, /if \(insCal\.pending == null\) \{ insCal\.pending = insDayStart\(day\.dataset\.day\); renderInsPeriod\(\); return; \}/, 'the first click is the first day');
  assert.match(pop, /setInsPeriod\(\{ days: 'custom', from: first <= day\.dataset\.day \? first : day\.dataset\.day/, 'the second click applies the range, in order');
  assert.match(page, /if \(byId\('insperpop'\)\.matches\(':popover-open'\)\) return;/, 'Esc closes only the popover');

  const detail = pageBlock(page, 'async function renderDetail(', 'syncUrl();');
  // the page switches before syncUrl(); the project scope check sits between them, so the URL holds the new pick
  assert.match(detail, /if \(selected && pageNow !== 'dashboard'\) setPage\('dashboard'\);\n[\s\S]*if \(sw !== null\) scopeSet\(sw\);\s*$/);
  const show = fn('showInsights');
  assert.ok(show.indexOf('dashSearch = location.search') < show.indexOf('selected = null; boardOn = false'));
  assert.match(show, /if \(logKey\) closeLog\(\);/, 'the run log of the open plan closes with the plan');
  assert.match(readUrl, /selected = null; boardOn = false;\n    if \(logKey\) closeLog\(\);/, 'Back to /insights closes the run log too');
  assert.ok(show.indexOf("setPage('insights')") < show.indexOf('renderEmptyDetail()'));
  const sync = fn('syncUrl');
  assert.match(sync, /^function syncUrl\(\) \{\n  if \(pageNow === 'insights'\) return;/);
  assert.match(sync, /location\.pathname === '\/dashboard'/);
  assert.match(sync, /const push = !here \|\|/, 'a new path (/insights?sel=x → /dashboard?sel=x) is a new history entry');
  assert.match(sync, /const url = '\/dashboard' \+/);
  assert.doesNotMatch(sync, /location\.pathname \+/);
  assert.match(fn('openBoard'), /^function openBoard\(\) \{\n  setPage\('dashboard'\);/);
  // the checklist paints in the big right area of the Dashboard, which Insights hides
  assert.match(fn('showChecklist'), /setPage\('dashboard'\);[^\n]*\n  byId\('detail'\)\._ck = null;\n  renderEmptyDetail\(true\);/);
  // a state tick draws Insights again only when the project colours change, so the week tooltip stays
  assert.match(page, /if \(pageNow === 'insights'\) \{ projLook\(''\); if \(projLookKey !== insLookDrawn \|\| insPrKey\(\) !== insPrDrawn\) renderInsights\(\); \}/);
  assert.match(render, /projLook\(''\); insLookDrawn = projLookKey; insPrDrawn = insPrKey\(\);/);
  const tour = fn('startTour');
  assert.match(tour, /^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);/);
  assert.ok(page.indexOf('// --- Insights drawing') < page.indexOf('\nreadUrl(true);\ndrawScopeBtn();'), 'the drawing block comes before the init lines');
  assert.match(pageBlock(page, "window.addEventListener('popstate'", '});'), /applyView\(\); applyPage\(\);/);
  assert.match(page, /body\.insightsview #note, body\.insightsview #notefab \{ display:none; \}/, 'Stats hides the sticky note');
  assert.match(page, /try \{ insF = insFilter\(localStorage\.getItem\('dash-insights'\)\); \} catch \{\}/);
  assert.match(page, /insF\.off = \[\.\.\.insOffOutside\(names\), \.\.\.insToggle\(insF\.off, names, c\.dataset\.proj\)\];/, 'a chip click uses the chip rules on the chips that show');
  assert.match(page, /insF\.off = \[\.\.\.insOffOutside\(names\), \.\.\.\(insGroupOn\(/, 'a group click keeps the hidden chips outside the pick');
  // a chip click inside a pick keeps the chips that the pick hides (and that still exist) hidden
  const outside = new Function('insF', 'insNames', 'return ' + /const insOffOutside = (\(names\) => \{[^\n]*\});/.exec(page)[1])(
    { off: ['demo-api', 'demo-web', 'gone'] }, () => ['demo-api', 'demo-web', 'demo-ops']);
  assert.deepEqual(outside(['demo-api', 'demo-ops']), ['demo-web']);
  assert.match(render, /const off = insOff\(insF\.off, names\);/);
  // the address: `/` becomes /insights or /dashboard + its query, so a reload and Back keep the page
  assert.match(readUrl, /if \(location\.pathname !== '\/insights'\) history\.replaceState\(null, '', '\/insights'\);/);
  assert.match(readUrl, /if \(location\.pathname !== '\/dashboard'\) history\.replaceState\(null, '', '\/dashboard' \+ location\.search\);/);
  // the empty states
  assert.match(render, /runs\.length \? '' : '<p class="insmsg">The run log is empty\. Run <code>node apps\/dashboard\/insights\.mjs --migrate<\/code> once to add the old runs\.<\/p>'/);
  assert.match(page, /const insEmpty = '<p class="dim insnone">No runs in this period\.<\/p>';/);
  for (const panel of ['insWeekPanel', 'insPhasePanel', 'insProjPanel']) assert.match(fn(panel), /return insEmpty;/, panel + ' says "No runs in this period."');
  // one click on either label goes to the other page
  const sw2 = pageBlock(page, "byId('home').addEventListener('click'", '});');
  assert.doesNotMatch(sw2, /if \(!e\.target\.closest\('a'\) \|\| !plainClick/, 'a click on the box (the label behind lies behind it in 3D) switches too');
  assert.match(sw2, /open\(pageNow === 'insights' \? '\/dashboard' : '\/insights', '_blank'\)/);
  assert.match(sw2, /byId\('home'\)\.classList\.add\('anim'\);\n  pageNow === 'insights' \? showDashboard\(\) : showInsights\(\);/);
  assert.match(page, /const plainClick = \(e\) => !\(e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.button\);/, '⌘, Ctrl or Shift opens the page in a new tab');
  assert.match(page, /const saveInsF = \(\) => \{ try \{ localStorage\.setItem\('dash-insights'/);
});

test('the page: the run panels of Insights, the project picker on Insights and the PR open time', async () => {
  const page = await pageText();
  const server = readFileSync(SCRIPT, 'utf8');
  const fn = (name) => pageBlock(page, 'function ' + name + '(', '\n}\n');
  const render = fn('renderInsights');
  // the panels after the top row: Most expensive runs and Speed side by side, then the three quality panels
  assert.match(render, /panel\('w6', 'Most expensive runs'/);
  assert.match(render, /panel\('w6', 'Speed'/);
  for (const t of ['Plans pipeline', 'Run outcomes', 'Quota and forecast', 'Waiting for you', 'Scout']) assert.doesNotMatch(render, new RegExp("'" + t + "'"), t + ' is gone');
  const titles = ['Most expensive runs', 'Speed', 'Review rounds', 'Findings', 'Revert checks'];
  const at = titles.map((t) => render.indexOf("'" + t + "'"));
  assert.ok(at.every((i) => i > 0), 'every panel is drawn: ' + at.join(', '));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'in order');
  // the quality panels: their sub line is the insHave() text, and the bar colours exist
  assert.ok(render.includes('const qr = insRounds(rs), qf = insFindings(rs), qv = insReverts(rs);'), 'the quality sums count rs: the period, the chips and the picker');
  assert.match(server, /if \(r\.upgraded > 0\) console\.log\(`watcher: insights: \$\{r\.upgraded\} runs upgraded to the new line format`\);/);
  assert.match(render, /const sub = \(q\) => '<span class="dim">' \+ esc\(insHave\(q\.have, q\.of\)\) \+ '<\/span>';/);
  for (const [t, f, q] of [['Review rounds', 'insRoundPanel', 'qr'], ['Findings', 'insFindPanel', 'qf'], ['Revert checks', 'insRevertPanel', 'qv']])
    assert.ok(render.includes("panel('w4', '" + t + "', " + f + '(' + q + '), sub(' + q + '))'), t);
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.match(css, /\.inshb\.warn \.bar i \{ background:var\(--warn\); \}/);
  assert.match(css, /\.inshb\.bad \.bar i \{ background:var\(--bad\); \}/);
  // the header project picker: the chips are the names of the pick, and every sum leaves out the names outside it
  assert.match(page, /const insChipNames = \(\) => insNames\(\)\.filter\(\(n\) => scopeHas\(projScope, n, state\)\);/);
  assert.match(render, /const all = insNames\(\), names = insChipNames\(\);/);
  assert.match(render, /insHidden = \[\.\.\.off, \.\.\.all\.filter\(\(n\) => !names\.includes\(n\)\)\];/);
  assert.match(render, /insPick\(runs, \{ span, off: insHidden \}\)/);
  assert.match(render, /look = \(n\) => insLook\(n, all\)/);
  // the PR panels show only the projects that have a chip: a project that /api/state has before the next /api/insights answer is left out
  assert.match(render, /const pickPlans = plans\.filter\(\(p\) => names\.includes\(p\.project\)\);/);
  assert.match(render, /insPrToMerge\(pickPlans, \{ span, off: insHidden \}\)/);
  const click = pageBlock(page, "byId('insights').addEventListener('click'", '\n});');
  assert.equal(click.split('insChipNames()').length - 1, 2, 'both chip branches use the chips that show');
  assert.doesNotMatch(click, /insNames\(\)/);
  assert.match(fn('scopeSet'), /if \(pageNow === 'insights' && insData\) renderInsights\(\);/);
  // a PR that opens or merges, or a new pick, draws Insights again
  const key = pageBlock(page, 'const insPrKey = () =>', ';\n');
  for (const k of ['projScope', 'archived', 'isDraft', 'createdAt', 'mergedAt']) assert.match(key, new RegExp(k), 'insPrKey holds ' + k);
  // a project that joins or leaves the picked group changes the chips, so the group of each project is in the key too
  assert.match(key, /state\.map\(\(s\) => s\.name \+ ':' \+ \(s\.group \|\| ''\)\)/);
  // the server: the plan PR has the time it opened; PR_JQ reads it once, the watcher adds only the change time
  assert.match(pageBlock(server, 'const PR_JQ', 'const listPrs'), /createdAt: \.created_at/);
  assert.match(pageBlock(server, 'const refreshPrList', 'const prsFor'), /createdAt: p\.createdAt \|\| null \};/);
  assert.doesNotMatch(/^const WATCH_PR_JQ = .*$/m.exec(server)[0], /createdAt/);
});

test('two state builds that overlap: an archived plan that names its branch still hides its worktree', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-overlap-')));
  let child;
  try {
    const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
    const oHome = path.join(box, 'home'), oRepo = path.join(box, 'repo'), oPlans = path.join(oRepo, '.plans');
    mkdirSync(path.join(oHome, '.claude'), { recursive: true });
    mkdirSync(path.join(oPlans, 'done'), { recursive: true });
    mkdirSync(path.join(oRepo, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(oRepo, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    git(oRepo, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(oRepo, 'a.txt'), 'a');
    git(oRepo, 'add', 'a.txt'); git(oRepo, 'commit', '-qm', 'base');
    git(oRepo, 'remote', 'add', 'origin', 'git@github.com:o/r.git');
    git(oRepo, 'worktree', 'add', '-q', '-b', 'feature/x', path.join(oRepo, '.claude', 'worktrees', 'feat-x'));
    // feat-y: no plan names its branch, so it always shows; it tells the test that the worktree list is loaded
    git(oRepo, 'worktree', 'add', '-q', '-b', 'feature/y', path.join(oRepo, '.claude', 'worktrees', 'feat-y'));
    // an active plan (its row awaits ps) and an archived plan that names feature/x
    writeFileSync(path.join(oPlans, 'live-plan.md'), '# Plan: Live plan\n');
    writeFileSync(path.join(oPlans, 'done', 'old-x.md'), '# Plan: Old x\n\n- **Branch**: feature/x\n');
    writeFileSync(path.join(oHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'overlap', client: 'Test', root: oRepo, plansDir: oPlans, launchers: [] }],
    }));
    mkdirSync(path.join(box, 'bin'));
    // a slow process list (the live-run check of each build); ps -p still answers
    writeFileSync(path.join(box, 'bin', 'ps'), '#!/bin/sh\ncase "$1" in -axww) sleep 0.5; exit 0;; esac\nexec /bin/ps "$@"\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    const oPort = await freePort(), oQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: oHome, DASH_PORT: String(oPort), QA_REPORTS_PORT: String(oQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '0',
             PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
             FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p, init) => fetch(`http://127.0.0.1:${oPort}${p}`, init);
    const names = async (r) => ((await r.json())[0].worktrees || []).map((w) => w.branch).sort();
    let seen = [];
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(200)) {
      try { seen = await names(await at('/api/state')); } catch {}
      if (seen.includes('feature/y')) break;
    }
    assert.deepEqual(seen, ['feature/y'], 'the worktree list is loaded and feat-x shows as its plan: ' + err);
    // build 1 waits for ps; build 2 starts while build 1 runs, and starts a new branch map
    const first = at('/api/state');
    await sleep(150);
    const second = at('/api/state');
    const [one, two] = await Promise.all([first.then(names), second.then(names)]);
    assert.deepEqual(one, ['feature/y'], 'the first build does not read the map of the second build');
    assert.deepEqual(two, ['feature/y']);
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

test('DASH_STATE_CACHE_MS that is not a number gives 1000 ms, and compare fails on other project names without naming them', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-env-')));
  let child;
  try {
    const envHome = path.join(box, 'home');
    mkdirSync(path.join(envHome, '.claude'), { recursive: true });
    writeFileSync(path.join(envHome, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [] }));
    const envPort = await freePort(), envQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: envHome, DASH_PORT: String(envPort), QA_REPORTS_PORT: String(envQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: 'abc' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p) => fetch(`http://127.0.0.1:${envPort}${p}`);
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the env server answers: ' + err);
    const r1 = await at('/api/state'); await r1.text();
    const r2 = await at('/api/state'); await r2.text();
    assert.equal(r1.headers.get('content-type'), 'application/json');
    assert.equal(r1.headers.get('x-state-build'), r2.headers.get('x-state-build'), "'abc' is the 1000 ms default, not 0");

    // compare: the main test server has the project "demo", this one has no project
    let code = 0, out = '';
    try {
      out = execFileSync(process.execPath, [path.join(path.dirname(SCRIPT), 'state-load.mjs'), 'compare', String(port), String(envPort)],
        { encoding: 'utf8', timeout: 60000, stdio: 'pipe' });
    } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
    assert.equal(code, 1, out);
    assert.match(out, /FAIL: project names differ/);
    assert.doesNotMatch(out, /\bdemo\b/, 'the output does not name the project');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

test('state-load.mjs compares two answers and checks the limits', async () => {
  const script = path.join(path.dirname(SCRIPT), 'state-load.mjs');
  // the exit code and the output; a time limit, so a hang cannot stop npm test
  const run = (...args) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 60000, stdio: 'pipe' }) };
    } catch (e) {
      return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') };
    }
  };
  const p = String(port);
  const cmp = run('compare', p, p);
  assert.equal(cmp.code, 0, cmp.out);
  // no slug, no project name and no path of the fixture in the output
  assert.doesNotMatch(cmp.out, /demo-plan/);
  assert.doesNotMatch(cmp.out, /\bdemo\b/);
  assert.ok(!cmp.out.includes(tmp), 'the output has no temp folder path');

  const ok = run('load', p, '2', '3', '--max-state-ms=60000', '--max-usage-ms=60000');
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /\/api\/state: count [1-9]\d*/);
  assert.match(ok.out, /\/api\/usage: count [1-9]\d*/);

  const slow = run('load', p, '1', '1', '--max-state-ms=0', '--max-usage-ms=60000');
  assert.equal(slow.code, 1, slow.out);
  assert.match(slow.out, /FAIL: \/api\/state max \d+ ms is at or over the limit 0 ms/);

  assert.equal(run('load', p, '0', '3').code, 2, 'clients must be 1 or more');
  assert.equal(run('load', p, '1', '1', '--max-state-ms').code, 2, 'a limit flag with no value is not the default');
  assert.equal(run('load').code, 2, 'a port is necessary');
  const noServer = run('load', String(await freePort()), '1', '1');
  assert.equal(noServer.code, 1, 'a failed request is not a fast answer: ' + noServer.out);
});

// ---------- the unattended bootstrap upgrade (skills/bootstrap-project/scripts/upgrade-run.mjs) ----------

const deadPid = async () => {
  const c = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => c.once('exit', r));
  return c.pid;
};
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('the upgrade run status shows in /api/state, and a running run whose PID is gone shows as failed', async () => {
  const runs = path.join(repo, '.plans', 'auto-runs'), file = path.join(runs, 'bootstrap-upgrade.json');
  mkdirSync(runs, { recursive: true });
  try {
    writeFileSync(file, JSON.stringify({ state: 'pr', hash: 'abc', branch: 'auto/bootstrap-upgrade-abc',
      pr: { number: 41, url: 'https://github.com/o/r/pull/41' } }));
    const demo = (await state()).find((p) => p.name === 'demo');
    assert.equal(demo.bootstrapRun.pr.number, 41);
    assert.equal(demo.bootstrapRun.state, 'pr');
    assert.ok('bootstrapHash' in demo);
    const pid = await deadPid();
    writeFileSync(file, JSON.stringify({ state: 'running', step: 'claude', pid }));
    const run = (await state()).find((p) => p.name === 'demo').bootstrapRun;
    assert.equal(run.state, 'failed');
    assert.match(run.error, new RegExp(`pid ${pid} is gone`));
    // a live PID in a run that started 3 hours ago is another process that reused the number
    writeFileSync(file, JSON.stringify({ state: 'running', step: 'claude', pid: process.pid, startedAt: new Date(Date.now() - 3 * 3600e3).toISOString() }));
    const old = (await state()).find((p) => p.name === 'demo').bootstrapRun;
    assert.equal(old.state, 'failed');
    assert.match(old.error, /more than 2 hours ago/);
    writeFileSync(file, JSON.stringify({ state: 'running', step: 'claude', pid: process.pid, startedAt: new Date().toISOString() }));
    assert.equal((await state()).find((p) => p.name === 'demo').bootstrapRun.state, 'running');
    // the demo repo is shared with other tests: remove only the status file
  } finally { rmSync(file, { force: true }); }
});

test('the upgrade chat continues the last upgrade run session in its run folder, and edits its worktree', async () => {
  const runs = path.join(repo, '.plans', 'auto-runs'), file = path.join(runs, 'bootstrap-upgrade.json');
  const hash = '0123456789abcdef', slug = 'bootstrap-upgrade-' + hash, id = '11111111-2222-3333-4444-555555555555';
  const runDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-run-')));
  const wt = path.join(tmp, 'upgrade-wt');
  const transcripts = path.join(home, '.claude', 'projects', runDir.replace(/[^a-zA-Z0-9]/g, '-'));
  const q = 'project=demo&slug=' + slug;
  mkdirSync(runs, { recursive: true });
  mkdirSync(transcripts, { recursive: true });
  mkdirSync(wt, { recursive: true });
  writeFileSync(path.join(transcripts, id + '.jsonl'), JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(),
    message: { role: 'assistant', content: [{ type: 'text', text: 'I wrote decisions for all 3 changed files.' }] } }) + '\n');
  const status = (session) => writeFileSync(file, JSON.stringify({ state: 'pr', hash, branch: 'auto/' + slug, worktree: wt,
    pr: { number: 41, url: 'https://github.com/o/r/pull/41' }, session }));
  const upChat = async () => (await state()).find((p) => p.name === 'demo').upgradeChat;
  try {
    // no session in the status file: no chat
    status(null);
    assert.equal(await upChat(), null);
    // a run folder outside the temp folder is never used (the status file could name any folder)
    status({ id, runDir: path.join(tmp, 'bootstrap-upgrade-run-abcdef'), hash });
    assert.equal(await upChat(), null);
    status({ id, runDir, hash });
    const up = await upChat();
    assert.deepEqual([up.slug, up.session, up.runDir, up.worktree, up.pr.number, up.runFolderGone, up.archived], [slug, id, runDir, wt, 41, false, false]);
    const st = await (await get('/api/chat?' + q)).json();
    assert.equal(st.session, id);
    const h = await (await get('/api/chat/history?' + q)).json();
    assert.deepEqual(h.items.map((i) => i.k + ':' + i.text), ['agent:I wrote decisions for all 3 changed files.']);
    // the OS cleaned the run folder: the chat makes it again, resumes the session there and may edit the worktree
    rmSync(runDir, { recursive: true, force: true });
    assert.equal((await upChat()).runFolderGone, true);
    assert.deepEqual(await post('/api/chat/send', { project: 'demo', slug, text: 'why keep the lint script?' }), { ok: true });
    const deadline = Date.now() + 10000;
    let items = [];
    while (Date.now() < deadline && !items.some((i) => i.k === 'agent' && /why keep/.test(i.text))) {
      await sleep(100);
      items = (await (await get('/api/chat/history?' + q)).json()).items;
    }
    assert.ok(items.some((i) => i.k === 'agent' && i.text === 'answer: why keep the lint script?'), JSON.stringify(items));
    assert.ok(existsSync(runDir), 'the run folder is made again');
    const call = readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n').reverse().find((l) => l.includes('--resume ' + id));
    assert.match(call, new RegExp(`--resume ${id} --add-dir ${wt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    // the upgrade PR is merged: the chat is archived, with the PR from the list (state, base) for the PR view
    const listFile = path.join(ghDir, 'list.json'), list = readFileSync(listFile, 'utf8');
    try {
      writeFileSync(listFile, JSON.stringify([...JSON.parse(list), { number: 41, headRefName: 'auto/' + slug, headRefOid: 'u1', baseRefName: 'main',
        isDraft: false, state: 'MERGED', title: 'chore(claude): upgrade', url: 'https://github.com/o/r/pull/41', mergedAt: '2026-11-29T10:00:00Z' }]));
      assert.deepEqual(await post('/api/pr-refresh', { project: 'demo', slug: 'demo-plan' }), { ok: true });
      const merged = await upChat();
      assert.deepEqual([merged.archived, merged.pr.state, merged.pr.base], [true, 'MERGED', 'main']);
      assert.equal((await (await get('/api/chat?' + q)).json()).session, id, 'an archived chat still opens');
    } finally {
      writeFileSync(listFile, list);
      await post('/api/pr-refresh', { project: 'demo', slug: 'demo-plan' });
    }
    // another slug of the same shape (an older hash) is not an upgrade chat
    assert.equal((await (await get('/api/chat?project=demo&slug=bootstrap-upgrade-fedcba9876543210')).json()).session, null);
  } finally {
    await post('/api/chat/stop', { project: 'demo', slug }).catch(() => {});
    for (const f of [file, runDir, transcripts, wt, path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', slug + '.json')])
      rmSync(f, { recursive: true, force: true });
  }
});

test('POST /api/bootstrap-upgrade refuses a project with nothing to upgrade, an unknown project and another site', async () => {
  const r = await post('/api/bootstrap-upgrade', { project: 'demo' });
  assert.equal(r.ok, false);
  assert.match(r.output, /nothing to upgrade/);
  const unknown = await fetch(`http://127.0.0.1:${port}/api/bootstrap-upgrade`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: 'no-such-project' }) });
  assert.equal(unknown.status, 400);
  assert.equal(await raw('POST', '/api/bootstrap-upgrade', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
    'Content-Type': 'text/plain' }, JSON.stringify({ project: 'demo' })), 403);
});

test('POST /api/chat/switch refuses another site and a bad request', async () => {
  assert.equal(await raw('POST', '/api/chat/switch', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
    'Content-Type': 'text/plain' }, JSON.stringify({ project: 'demo', slug: 'demo-plan', id: 'ses-mine' })), 403);
  for (const body of [{ project: 'no-such-project', slug: 'demo-plan', id: 'x' }, { project: 'demo', slug: '../x', id: 'x' }]) {
    const r = await fetch(`http://127.0.0.1:${port}/api/chat/switch`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
});

test('POST /api/bootstrap-upgrade starts a run, removes a stale lock and refuses a live one', async () => {
  const root = path.join(tmp, 'upgrade-repo');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'acme-api', private: true }));
  const example = JSON.parse(readFileSync(path.join(path.dirname(SCRIPT), '../../skills/bootstrap-project/references/bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude/bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [path.join(path.dirname(SCRIPT), '../../skills/bootstrap-project/scripts/render.mjs'), root,
    '--stage', path.join(tmp, 'upgrade-stage'), '--apply', 'new'], { stdio: 'ignore' });
  // one answer changes after the apply: the saved hash no longer matches
  const params = JSON.parse(readFileSync(path.join(root, '.claude/bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude/bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  const runs = path.join(root, '.plans', 'auto-runs');
  const lock = path.join(runs, 'bootstrap-upgrade.lock'), file = path.join(runs, 'bootstrap-upgrade.json');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'upgdemo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  // the project has no origin, so each run fails at the fetch and ends at once
  const ran = async (prev) => {
    for (const end = Date.now() + 10000; Date.now() < end; await sleep(100)) {
      let s = null;
      try { s = JSON.parse(readFileSync(file, 'utf8')); } catch {}
      if (s && s.pid && s.pid !== prev && !pidAlive(s.pid) && s.state !== 'running') return s;
    }
    assert.fail('the upgrade run did not end in 10 s');
  };
  try {
    let p;
    for (const end = Date.now() + 15000; Date.now() < end; await sleep(200)) {
      p = (await state()).find((x) => x.name === 'upgdemo');
      if (p && p.bootstrap === 'outdated') break;
    }
    assert.equal(p.bootstrap, 'outdated');
    assert.match(p.bootstrapHash, /^[0-9a-f]{16}$/);
    assert.equal(existsSync(runs), false, 'no auto-runs folder before the first run');
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    let s = await ran(null);
    assert.equal(s.state, 'failed');
    assert.equal(existsSync(path.join(runs, 'bootstrap-upgrade.log')), true);

    // a lock with a dead PID is stale: removed, and the run starts
    writeFileSync(lock, String(await deadPid()));
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    s = await ran(s.pid);
    // a lock of a live process, and an empty young lock, are live
    writeFileSync(lock, String(process.pid));
    assert.match((await post('/api/bootstrap-upgrade', { project: 'upgdemo' })).output, /already live/);
    writeFileSync(lock, '');
    assert.match((await post('/api/bootstrap-upgrade', { project: 'upgdemo' })).output, /already live/);
    // an empty lock older than 60 s is stale
    const old = (Date.now() - 120000) / 1000;
    utimesSync(lock, old, old);
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    s = await ran(s.pid);
    // a live PID in a lock older than 2 hours is a reused number: stale
    writeFileSync(lock, String(process.pid));
    const veryOld = (Date.now() - 3 * 3600e3) / 1000;
    utimesSync(lock, veryOld, veryOld);
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    s = await ran(s.pid);
    // two clicks at once, before the child takes its lock: only one starts a run
    const both = await Promise.all([post('/api/bootstrap-upgrade', { project: 'upgdemo' }), post('/api/bootstrap-upgrade', { project: 'upgdemo' })]);
    assert.equal(both.filter((x) => x.ok).length, 1, JSON.stringify(both));
    assert.match(both.find((x) => !x.ok).output, /already live/);
    s = await ran(s.pid);
    // after the child exits, a click starts a run again
    for (const end = Date.now() + 5000; Date.now() < end; await sleep(100)) {
      const r = await post('/api/bootstrap-upgrade', { project: 'upgdemo' });
      if (r.ok) break;
    }
    s = await ran(s.pid);
    // a running status with a live PID refuses a second run
    writeFileSync(file, JSON.stringify({ state: 'running', step: 'claude', pid: process.pid }));
    assert.equal(existsSync(lock), false);
    const r = await post('/api/bootstrap-upgrade', { project: 'upgdemo' });
    assert.equal(r.ok, false);
    assert.match(r.output, /already live/);
    assert.equal((await state()).find((x) => x.name === 'upgdemo').bootstrapRun.state, 'running');
    // the refusal came from the status file: the same status, failed, lets a click start a run
    writeFileSync(file, JSON.stringify({ state: 'failed', step: 'claude', pid: process.pid }));
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    s = await ran(process.pid);
    // an open upgrade PR for the hash the templates make now refuses a new run
    writeFileSync(file, JSON.stringify({ state: 'pr', hash: p.bootstrapHash, branch: `auto/bootstrap-upgrade-${p.bootstrapHash}`,
      pr: { number: 41, url: 'https://github.com/o/r/pull/41' } }));
    const open = await post('/api/bootstrap-upgrade', { project: 'upgdemo' });
    assert.equal(open.ok, false);
    assert.match(open.output, /upgrade PR #41 is open/);
    // a PR for an older hash does not: the templates changed since
    writeFileSync(file, JSON.stringify({ state: 'pr', hash: '0000000000000000', branch: 'auto/bootstrap-upgrade-0000000000000000',
      pr: { number: 40, url: 'https://github.com/o/r/pull/40' } }));
    assert.deepEqual(await post('/api/bootstrap-upgrade', { project: 'upgdemo' }), { ok: true });
    await ran(process.pid);
  } finally { writeFileSync(reg, was); }
});

test("the dashboard's own repo gets its bootstrap status, like any project", async () => {
  // reads the state only: a POST here would start a real upgrade run of this repo
  const root = path.resolve(path.dirname(SCRIPT), '..', '..');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'dashself', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    let p;
    for (const end = Date.now() + 15000; Date.now() < end; await sleep(200)) {
      p = (await state()).find((x) => x.name === 'dashself');
      if (p && p.bootstrapHash) break;
    }
    assert.match(p.bootstrapHash, /^[0-9a-f]{16}$/, 'the own repo has the hash of its templates status');
  } finally { writeFileSync(reg, was); }
});

test('GET and POST /api/fleet with the watcher off: a baseline, pause, refusals and access', async () => {
  const file = path.join(home, '.claude', 'pipeline-dashboard', 'bootstrap-fleet.json');
  rmSync(file, { force: true });
  try {
    const f0 = await (await get('/api/fleet')).json();
    assert.equal(f0.wave, null);
    assert.match(f0.templatesHash, /^[0-9a-f]{16}$/);
    assert.ok(Array.isArray(f0.projects));
    assert.equal(f0.projects.find((r) => r.name === 'demo').role, null);
    const bad = await fetch(`http://127.0.0.1:${port}/api/fleet`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'x' }) });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'bad action' });
    assert.equal(existsSync(file), false, 'a bad action writes nothing');
    assert.deepEqual(await post('/api/fleet', { action: 'pause' }), { ok: true });
    const f1 = await (await get('/api/fleet')).json();
    assert.equal(f1.paused, true);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(saved.baseline, f0.templatesHash);
    assert.deepEqual(saved.waves, []);
    for (const action of ['retry', 'next']) {
      const r = await post('/api/fleet', { action });
      assert.equal(r.ok, false, action);
      assert.match(r.output, /blocks the wave|is blocked/);
    }
    assert.deepEqual(await post('/api/fleet', { action: 'resume' }), { ok: true });
    assert.equal((await (await get('/api/fleet')).json()).paused, false);
    assert.equal(await raw('POST', '/api/fleet', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
      'Content-Type': 'text/plain' }, JSON.stringify({ action: 'pause' })), 403);
    assert.equal(await raw('POST', '/api/fleet', { Host: 'evil.example', 'Content-Type': 'application/json' },
      JSON.stringify({ action: 'pause' })), 403);
    assert.equal(await raw('GET', '/api/fleet', { Host: 'evil.example' }), 403);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).paused, false, 'the refused requests changed nothing');
  } finally { rmSync(file, { force: true }); }
});

test('the Fleet drawer: buttons by state, the picker filter, escaped text, one reload timer, and its ways in', async () => {
  const page = await pageText();
  // the drawer code of the served page, run with a made-up page: the side pane shows the drawer, fetch gives `answer`
  const code = TEXT_SRC.esc + '\n' + pageBlock(page, 'const escA = ', '\n') + '\n' +
    pageBlock(page, '// --- project scope ---', '// --- end project scope ---') +
    pageBlock(page, "const FLEET_TITLE = '", "byId('fleetBtn').addEventListener") + 'return renderFleet;';
  const drawer = (answer, projScope) => {
    const body = { innerHTML: '', querySelectorAll: () => [] };
    const els = { logpane: { classList: { contains: () => true, add() {} } }, logtitle: { textContent: '🚢 fleet' }, logbody: body };
    const live = new Set();
    let next = 1;
    const render = new Function('byId', 'fetch', 'setTimeout', 'clearTimeout', 'projScope', 'state', 'closeLog', 'setBack', 'post', 'alert', code)(
      (id) => els[id], async () => ({ json: async () => answer }),
      () => { const t = next++; live.add(t); return t; }, (t) => live.delete(t),
      projScope, [{ name: 'api' }, { name: 'web' }], () => {}, () => {}, async () => ({}), () => {});
    return { render, body, live };
  };
  const blocked = { templatesHash: '3f9c0a11d2e4b876', ready: true, why: null, paused: false, baseline: '0000000000000000',
    wave: { hash: '1111222233334444', stage: 'blocked', canary: 'api', why: 'canary api failed: <b>boom</b>', collect: null,
      members: { api: { state: 'failed' }, web: { state: 'waiting' } } },
    projects: [{ name: 'api', role: 'canary', state: 'failed', pr: { number: 12, url: 'https://example.test/pull/12' }, differ: 4, error: '<img src=x onerror=1>' },
      { name: 'web', role: 'follower', state: 'waiting', pr: null, differ: 9, error: null }] };
  const d = drawer(blocked, 'api');
  await d.render();
  const h = d.body.innerHTML;
  for (const a of ['pause', 'start', 'retry', 'next']) assert.match(h, new RegExp('data-fleet="' + a + '"'), a);
  assert.doesNotMatch(h, /data-fleet="resume"/);
  assert.ok(!h.includes('<img') && !h.includes('<b>boom'), 'the texts are escaped');
  assert.match(h, /&lt;img src=x onerror=1&gt;/);
  assert.match(h, /<a href="https:\/\/example\.test\/pull\/12" target="_blank" rel="noopener">#12<\/a>/);
  assert.equal((h.match(/<tr><td>/g) || []).length, 1, 'the picker shows api only');
  assert.match(h, /1 project hidden by the picker/);
  // a second draw leaves one reload timer
  await d.render();
  assert.equal(d.live.size, 1, 'one timer');
  // the wave of the current hash, paused, all projects: Resume, no Start wave, no Retry or Next
  const running = { ...blocked, paused: true, wave: { ...blocked.wave, hash: blocked.templatesHash, stage: 'canary', why: null } };
  const r = drawer(running, '');
  await r.render();
  assert.match(r.body.innerHTML, /data-fleet="resume"/);
  for (const a of ['start', 'retry', 'next', 'pause']) assert.doesNotMatch(r.body.innerHTML, new RegExp('data-fleet="' + a + '"'), a);
  assert.equal((r.body.innerHTML.match(/<tr><td>/g) || []).length, 2);
  assert.doesNotMatch(r.body.innerHTML, /hidden by the picker/);
  // an error answer (HTTP 500 { error }) draws the "no answer" text, not a broken table
  const e = drawer({ error: 'fleet error' }, '');
  await e.render();
  assert.match(e.body.innerHTML, /did not answer/);
  // the ways in: the ⋯ menu button, the palette entry, and the ?fleet=1 start link
  assert.match(pageBlock(page, '<div id="hdmenu"', '</div>'), /id="fleetBtn"[^>]*>🚢 Fleet</);
  assert.match(page, /\{ id: 'fleet', label: 'Fleet', run: \(\) => byId\('fleetBtn'\)\.click\(\) \}/);
  assert.match(page, /get\('fleet'\)\) \{\n\s*const fleetWhenPainted = \(\) => \(firstPaint \? openFleet\(\) : setTimeout\(fleetWhenPainted, 200\)\);/);
});

test('POST /api/fleet keeps the newest 20 waves of the fleet file', async () => {
  const file = path.join(home, '.claude', 'pipeline-dashboard', 'bootstrap-fleet.json');
  const hash = (i) => String(i).padStart(16, '0');
  const waves = Array.from({ length: 21 }, (_, i) => ({ hash: hash(i), startedAt: '2026-11-30T10:00:00.000Z', endedAt: '2026-11-30T10:00:00.000Z',
    stage: 'done', canary: null, retry: null, why: null, collect: null, notified: [], members: {} }));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ v: 1, baseline: hash(0), paused: false, seen: null, force: null, waves }));
  try {
    assert.deepEqual(await post('/api/fleet', { action: 'pause' }), { ok: true });
    const kept = JSON.parse(readFileSync(file, 'utf8')).waves.map((w) => w.hash);
    assert.equal(kept.length, 20);
    assert.equal(kept[0], hash(1), 'the oldest wave is dropped');
    assert.equal(kept[19], hash(20), 'the newest wave stays');
  } finally { rmSync(file, { force: true }); }
});

test('GET /api/fleet redacts the bootstrap status error of a project row', async () => {
  // a broken answers file: render.mjs --status fails, and its JSON error quotes the start of the file
  const root = path.join(tmp, 'fleet-bad-answers');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/example/fleet-bad-answers.git'], { cwd: root });
  writeFileSync(path.join(root, '.claude/bootstrap.json'), 'token=abc sk-test-0000');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'fleetbad', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    let row;
    for (const end = Date.now() + 15000; Date.now() < end; await sleep(200)) {
      row = (await (await get('/api/fleet')).json()).projects.find((r) => r.name === 'fleetbad');
      if (row?.state === 'status-error') break;
    }
    assert.equal(row.state, 'status-error');
    assert.match(row.error, /\[redacted\]/, row.error);
    assert.ok(!row.error.includes('sk-test-0000') && !row.error.includes('token=abc'), row.error);
  } finally { writeFileSync(reg, was); rmSync(root, { recursive: true, force: true }); }
});

// --- the template updates collector: DASH_COLLECT_REPO is <tmp>/collect-repo, the waves are in the test HOME

const WAVE_HASH = 'feedc0de00000001';
const wavesFolder = () => path.join(home, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
/** Writes a wave of two made-up projects that found the same feature. */
const writeTestWave = () => {
  mkdirSync(wavesFolder(), { recursive: true });
  const lines = [['nimbus-shop', 's1', '2026-11-27T10:00:00.000Z'], ['nimbus-web', 'w1', '2026-11-27T11:00:00.000Z']].flatMap(([p, run, at]) => {
    const base = { v: 1, run, runAt: at, at, templatesHash: WAVE_HASH, repo: path.join(tmp, p), project: p, renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
    return [{ ...base, kind: 'run', id: run + '#0', of: 1 },
      { ...base, kind: 'update', id: run + '#1', names: [p, 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }];
  });
  writeFileSync(path.join(wavesFolder(), WAVE_HASH + '.jsonl'), lines.map((l) => JSON.stringify(l) + '\n').join(''));
};
const collectAll = () => appendFileSync(path.join(wavesFolder(), WAVE_HASH + '.jsonl'), JSON.stringify({ v: 1, kind: 'collected', at: new Date().toISOString(),
  templatesHash: WAVE_HASH, round: 1, branch: 'auto/bootstrap-collect-' + WAVE_HASH, collectId: 'c1', pr: null, ids: ['s1#1', 'w1#1'] }) + '\n');
/** Makes the throwaway collector repo (no origin: a run fails at the fetch) and registers it as the project "collector". */
const collectRepo = () => {
  const root = path.join(tmp, 'collect-repo');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  const example = JSON.parse(readFileSync(path.join(path.dirname(SCRIPT), '../../skills/bootstrap-project/references/bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude/bootstrap.json'), JSON.stringify(example, null, 2));
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'collector', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] },
    { name: 'gone', client: 'Test', root: path.join(tmp, 'gone-repo'), plansDir: path.join(tmp, 'gone-repo', '.plans'), launchers: [] }] }));
  return { root, runs: path.join(root, '.plans', 'auto-runs'), restore: () => { writeFileSync(reg, was); rmSync(root, { recursive: true, force: true }); rmSync(wavesFolder(), { recursive: true, force: true }); } };
};

test('GET /api/state: the collector repo card has the newest pending wave; other cards have null', async () => {
  const c = collectRepo();
  try {
    writeTestWave();
    const all = await state();
    const p = all.find((x) => x.name === 'collector');
    assert.deepEqual(p.bootstrapCollect.wave, { hash: WAVE_HASH, updates: 2, projects: 2, at: '2026-11-27T11:00:00.000Z', round: 1 });
    assert.equal(p.bootstrapCollect.run, null);
    assert.equal(all.find((x) => x.name === 'demo').bootstrapCollect, null);
    assert.equal(all.find((x) => x.name === 'gone').bootstrapCollect, null, 'a missing folder does not break the state');
    collectAll();
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.wave, null);
    // a committed run whose branch has no collected line needs a resume; one with a line does not
    mkdirSync(c.runs, { recursive: true });
    const status = (branch) => writeFileSync(path.join(c.runs, 'bootstrap-collect.json'), JSON.stringify({ state: 'committed', hash: WAVE_HASH, branch }));
    status(`auto/bootstrap-collect-${WAVE_HASH}-2`);
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.resume, true);
    status(`auto/bootstrap-collect-${WAVE_HASH}`);
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.resume, false);
  } finally { c.restore(); }
});

test('POST /api/bootstrap-collect starts a run, refuses a bad hash, another site, nothing to collect and a live run', async () => {
  const c = collectRepo();
  const file = path.join(c.runs, 'bootstrap-collect.json'), lock = path.join(c.runs, 'bootstrap-collect.lock');
  const ran = async (prev) => {
    for (const end = Date.now() + 10000; Date.now() < end; await sleep(100)) {
      let s = null;
      try { s = JSON.parse(readFileSync(file, 'utf8')); } catch {}
      if (s && s.pid && s.pid !== prev && !pidAlive(s.pid) && s.state !== 'running') return s;
    }
    assert.fail('the collect run did not end in 10 s');
  };
  try {
    const none = await post('/api/bootstrap-collect', {});
    assert.deepEqual(none, { ok: false, output: 'nothing to collect' });
    const bad = await fetch(`http://127.0.0.1:${port}/api/bootstrap-collect`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hash: 'zz' }) });
    assert.equal(bad.status, 400);
    assert.equal(await raw('POST', '/api/bootstrap-collect', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, '{}'), 403);
    assert.equal(await raw('POST', '/api/bootstrap-collect', { Host: 'evil.example', 'Content-Type': 'application/json' }, '{}'), 403);
    writeTestWave();
    // an unknown hash: nothing to collect
    assert.deepEqual(await post('/api/bootstrap-collect', { hash: '0000000000000000' }), { ok: false, output: 'nothing to collect' });
    assert.deepEqual(await post('/api/bootstrap-collect', { hash: WAVE_HASH }), { ok: true });
    let s = await ran(null);
    assert.equal(s.state, 'failed');
    assert.match(s.error, /fetch origin failed/);
    assert.ok(existsSync(path.join(c.runs, 'bootstrap-collect.log')));
    // a run that failed before it picked its branch still has its report (the 📄 button opens it)
    assert.equal(s.hash, WAVE_HASH);
    assert.match(readFileSync(path.join(c.runs, `bootstrap-collect-${WAVE_HASH}.md`), 'utf8'), /- \*\*Result\*\*: failed at step `prepare`/);
    const p = (await state()).find((x) => x.name === 'collector');
    assert.equal(p.bootstrapCollect.run.state, 'failed');
    // a failed last run can be started again, also with no pending wave; a requested wave stays the run's wave
    collectAll();
    assert.deepEqual(await post('/api/bootstrap-collect', { hash: '0000000000000000' }), { ok: true });
    s = await ran(s.pid);
    assert.equal(s.hash, '0000000000000000', 'the run gets --hash of the request, not the wave of the last run');
    // a run that ended well, with no pending wave: nothing to collect
    writeFileSync(file, JSON.stringify({ state: 'same', pid: s.pid }));
    assert.deepEqual(await post('/api/bootstrap-collect', {}), { ok: false, output: 'nothing to collect' });
    writeTestWave();
    // a lock of a live process is live; a lock with a dead PID is stale: removed, and the run starts
    writeFileSync(lock, String(process.pid));
    assert.match((await post('/api/bootstrap-collect', {})).output, /already live/);
    writeFileSync(lock, String(await deadPid()));
    assert.deepEqual(await post('/api/bootstrap-collect', {}), { ok: true });
    s = await ran(s.pid);
    // two clicks at once: only one starts a run
    const both = await Promise.all([post('/api/bootstrap-collect', {}), post('/api/bootstrap-collect', {})]);
    assert.equal(both.filter((x) => x.ok).length, 1, JSON.stringify(both));
    assert.match(both.find((x) => !x.ok).output, /already live/);
    await ran(s.pid);
  } finally { c.restore(); }
});

test('the page: a NEEDS DECISION run shows Resume in its waiting-on-you buttons', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^const waitsForAnswer = .*$/m);
  assert.ok(m, 'app.js has waitsForAnswer(p)');
  const waits = new Function(m[0] + '\nreturn waitsForAnswer;')();
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'NEEDS DECISION — 1 questions' } }), true);
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'PR OPEN — https://example.test/pr/1' } }), false);
  assert.equal(waits({ run: { outcome: 'needs-you', status: 'COMMITTED — READY TO PUSH' } }), false);
  assert.equal(waits({ run: null }), false);
  const review = src.slice(src.indexOf("} else if (stt === 'review') {"), src.indexOf("} else if (stt === 'stuck') {"));
  assert.match(review, /if \(waitsForAnswer\(p\)\) btn\('⟳ Resume', \(\) => post\('\/api\/resume'/);
});

test('the page: openUpgradeReport fetches the report of its kind and names it in the pane title', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^async function openUpgradeReport\(project, hash, kind = 'bootstrap-upgrade'\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has openUpgradeReport(project, hash, kind)');
  const els = {}, urls = [];
  const byId = (id) => (els[id] ||= { textContent: '', innerHTML: '', classList: { add() {} }, prepend() {} });
  const fetchStub = async (u) => { urls.push(u); return { text: async () => '# report' }; };
  const open = new Function('byId', 'fetch', 'md', 'setBack', 'addCopyRow', 'document',
    'let logKey;\n' + m[0] + '\nreturn openUpgradeReport;')(byId, fetchStub, (t) => t, () => {}, () => {}, { createElement: () => ({ style: {} }) });
  await open('acme', '0123456789abcdef');
  assert.equal(els.logtitle.textContent, 'upgrade report: [acme] 0123456789abcdef');
  await open('cc', '0123456789abcdef-2', 'bootstrap-collect');
  assert.equal(els.logtitle.textContent, 'collector report: [cc] 0123456789abcdef-2');
  assert.deepEqual(urls, ['/api/report?project=acme&slug=bootstrap-upgrade-0123456789abcdef',
    '/api/report?project=cc&slug=bootstrap-collect-0123456789abcdef-2']);
});

// the page's bootstrapCollectChip() from app.js, with its escape helpers
const collectChip = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  return new Function([TEXT_SRC.esc, pick(/^const escA = .*$/m),
    pick(/^function bootstrapCollectChip\(project, sp\) \{[\s\S]*?\n\}$/m)].join('\n') + '\nreturn bootstrapCollectChip;')();
})();

test('the page: the collect chip shows the pending wave, the run, its PR and a failed run; the 📄 button opens the collector report', () => {
  const H = '0123456789abcdef', wave = { hash: H, updates: 3, projects: 2 };
  const sp = (run, w = wave) => ({ bootstrapCollect: { wave: w, run } });
  assert.equal(collectChip('cc', { bootstrapCollect: null }), '');
  assert.match(collectChip('cc', sp(null)), /data-bscollect="0123456789abcdef"[^>]*>Collect template updates \(3\) ▶</);
  assert.equal(collectChip('cc', sp(null, null)), '');
  assert.match(collectChip('cc', sp({ state: 'running', step: 'claude' })), />collecting…</);
  const pr = { state: 'pr', branch: 'auto/bootstrap-collect-' + H + '-2', pr: { number: 77, url: 'https://github.com/o/r/pull/77' } };
  const open = collectChip('cc', sp(pr));
  assert.match(open, /href="https:\/\/github\.com\/o\/r\/pull\/77"[^>]*>collect PR #77</);
  assert.match(open, /data-bsreport="cc" data-hash="0123456789abcdef-2" data-kind="bootstrap-collect"/);
  assert.match(collectChip('cc', sp({ ...pr, prState: 'MERGED' })), />Collect template updates \(3\) ▶</);
  const failed = collectChip('cc', sp({ state: 'failed', branch: 'auto/bootstrap-collect-' + H, error: 'git fetch failed' }, null));
  assert.match(failed, /data-bscollect=""[^>]*>collect failed</);
  assert.match(failed, /data-hash="0123456789abcdef" data-kind="bootstrap-collect"/);
  // failed before it picked its branch: the report of the wave's round-1 slug
  assert.match(collectChip('cc', sp({ state: 'failed', branch: null, hash: H, error: 'x' })), /data-hash="0123456789abcdef" data-kind="bootstrap-collect"[^>]*>📄</);
  assert.ok(!/data-bsreport/.test(collectChip('cc', sp({ state: 'running', hash: H }))), 'a live run has no report button');
  // a retry repeats the wave of the failed run, not the newest pending wave
  assert.match(collectChip('cc', sp({ state: 'failed', hash: 'aaaaaaaaaaaaaaaa', error: 'x' })), /data-bscollect="aaaaaaaaaaaaaaaa"[^>]*>collect failed</);
  // a committed run with no pending wave: the start control resumes it
  const resume = collectChip('cc', { bootstrapCollect: { wave: null, resume: true, run: { state: 'committed', hash: H, branch: 'auto/bootstrap-collect-' + H } } });
  assert.match(resume, /data-bscollect=""[^>]*>resume collect ▶</);
  assert.match(resume, /data-kind="bootstrap-collect"[^>]*>📄/);
});

// the page's bootstrapUpgradeChip() from app.js, with its escape helpers
const upgradeChip = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, pick(/^const escA = .*$/m),
    pick(/^function bootstrapUpgradeChip\(project, sp\) \{[\s\S]*?\n\}$/m),
    pick(/^function bootstrapRunChip\(project, sp, run\) \{[\s\S]*?\n\}$/m),
    pick(/^function bootstrapRunButtons\(project, sp\) \{[\s\S]*?\n\}$/m)].join('\n');
  return new Function(body + '\nreturn bootstrapUpgradeChip;')();
})();
// the page's bootstrapRunButtons(): 📄 and 💬 of the last upgrade run, on the project row
const runButtons = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  return new Function([TEXT_SRC.esc, pick(/^const escA = .*$/m),
    pick(/^function bootstrapRunButtons\(project, sp\) \{[\s\S]*?\n\}$/m)].join('\n') + '\nreturn bootstrapRunButtons;')();
})();

test('the page: the upgrade chip shows the run state, and only an open PR for the current hash', () => {
  const sp = (run) => ({ bootstrap: 'outdated', bootstrapHash: 'abc', bootstrapRun: run });
  const pr = (extra) => ({ state: 'pr', hash: 'abc', pr: { number: 41, url: 'https://github.com/o/r/pull/41' }, ...extra });
  assert.match(upgradeChip('acme', sp(null)), /data-bsupgrade="acme"[^>]*>bootstrap update ▶</);
  assert.match(upgradeChip('acme', sp({ state: 'running', step: 'claude' })), />upgrading…</);
  assert.ok(!/data-bsupgrade/.test(upgradeChip('acme', sp({ state: 'running' }))), 'a live run has no click');
  const open = upgradeChip('acme', sp(pr()));
  assert.match(open, /href="https:\/\/github\.com\/o\/r\/pull\/41"[^>]*>upgrade PR #41</);
  // with a chat of the same run, the chip opens that chat (its PR view and the Claude session), not GitHub
  const up = { slug: 'bootstrap-upgrade-abc', hash: 'abc' };
  const withChat = upgradeChip('acme', { ...sp(pr()), upgradeChat: up });
  assert.match(withChat, /data-upchat="acme\/bootstrap-upgrade-abc"[^>]*>upgrade PR #41</);
  assert.ok(!/href=/.test(withChat), 'no GitHub link when the chat exists');
  for (const other of [{ ...up, archived: true }, { ...up, hash: 'old' }])
    assert.match(upgradeChip('acme', { ...sp(pr()), upgradeChat: other }), /href="https:\/\/github\.com\/o\/r\/pull\/41"/, JSON.stringify(other));
  for (const other of [pr({ prState: 'CLOSED' }), pr({ hash: 'old' }), pr({ hash: 'old', prState: 'MERGED' })])
    assert.match(upgradeChip('acme', sp(other)), />bootstrap update ▶</, JSON.stringify(other));
  // merged on GitHub but not pulled yet: no click, a run would fail at the answers check
  const merged = upgradeChip('acme', sp(pr({ prState: 'MERGED' })));
  assert.match(merged, />upgrade merged — pull</);
  assert.ok(!/data-bsupgrade/.test(merged), 'no click before the pull');
  const failed = upgradeChip('acme', sp({ state: 'failed', error: 'git fetch "origin" <failed>' }));
  assert.match(failed, /data-bsupgrade="acme"[^>]*>upgrade failed</);
  assert.match(failed, /title="git fetch &quot;origin&quot; &lt;failed&gt; — click to start again"/);
});

test('the page: an ended upgrade run gets a report button; a live run or a run with no hash has none', () => {
  const H = '0123456789abcdef';
  // the buttons show also when the project is up to date (no chip)
  const sp = (run) => ({ bootstrap: '', bootstrapHash: H, bootstrapRun: run });
  const button = /<button class="pbtn" data-bsreport="acme" data-hash="0123456789abcdef"[^>]*>📄<\/button>/;
  for (const run of [{ state: 'pr', hash: H, pr: { number: 41, url: 'https://github.com/o/r/pull/41' } },
    { state: 'committed', hash: H }, { state: 'failed', hash: H, error: 'x' }])
    assert.match(runButtons('acme', sp(run)), button, run.state);
  for (const run of [null, { state: 'running', hash: H }, { state: 'failed', hash: null, error: 'x' }, { state: 'same', hash: H },
    { state: 'failed', hash: '"><img src=x>', error: 'x' }])
    assert.ok(!/data-bsreport/.test(runButtons('acme', sp(run))), JSON.stringify(run));
  // the chip itself has no report button any more
  assert.ok(!/data-bsreport/.test(upgradeChip('acme', { ...sp({ state: 'pr', hash: H }), bootstrap: 'outdated' })));
});

test('the page: an upgrade run with a session gets the chat button, after the report button', () => {
  const H = '0123456789abcdef';
  const up = { slug: 'bootstrap-upgrade-' + H, hash: H, chatting: false };
  const h = runButtons('acme', { bootstrapRun: { state: 'pr', hash: H }, upgradeChat: up });
  assert.match(h, /<button class="pbtn" data-upchat="acme\/bootstrap-upgrade-0123456789abcdef"[^>]*>💬<\/button>/);
  assert.ok(h.indexOf('data-bsreport') < h.indexOf('data-upchat'));
  assert.match(runButtons('acme', { bootstrapRun: null, upgradeChat: { ...up, chatting: true } }), /class="pbtn live" data-upchat=/);
  assert.ok(!/data-upchat/.test(runButtons('acme', { bootstrapRun: { state: 'pr', hash: H }, upgradeChat: null })));
  // a merged or closed upgrade PR: the chat is archived, only the report button stays
  const arch = runButtons('acme', { bootstrapRun: { state: 'pr', hash: H }, upgradeChat: { ...up, archived: true } });
  assert.ok(!/data-upchat/.test(arch) && /data-bsreport/.test(arch), arch);
});

test('the page: a sent slash command with args on new lines leaves the live area when the log has it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function sentLanded\(s, it\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has sentLanded');
  const sentLanded = new Function(m[0] + '\nreturn sentLanded;')();
  const sent = { text: '/merge-parent\n\nFix findings from the report.', from: 10 };
  // the server writes a command as "<command-name> <command-args>"
  assert.equal(sentLanded(sent, { i: 12, text: '/merge-parent Fix findings from the report.' }), true);
  assert.equal(sentLanded({ text: 'plain text', from: 3 }, { i: 3, text: 'plain text\n' }), true);
  assert.equal(sentLanded(sent, { i: 9, text: '/merge-parent Fix findings from the report.' }), false, 'an older message with the same text');
  assert.equal(sentLanded(sent, { i: 12, text: '/merge-parent Something else' }), false);
});

test("the page: the chat's session tabs", () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function chatTabsHtml\(tabs, on, busy, runWord = 'run'\) \{[\s\S]*?\n\}$/m);
  const ea = src.match(/^const escA = .*$/m);
  assert.ok(m && ea, 'app.js has chatTabsHtml and escA');
  const chatTabsHtml = new Function(TEXT_SRC.esc + '\n' + ea[0] + '\n' + m[0] + '\nreturn chatTabsHtml;')();
  const run = { id: 'ses-mine', kind: 'run', at: 0, last: '' }, copy = { id: 'ses-copy', kind: 'copy', at: 0, last: '<b>x</b>' };
  assert.equal(chatTabsHtml([run], 'ses-mine', false), '', 'one open tab: the row stays hidden');
  assert.equal((chatTabsHtml([run], 'ses-gone', false).match(/class="ctab/g) || []).length, 1, 'the way back to the run');
  const html = chatTabsHtml([run, copy], 'ses-copy', false);
  // a conductor has no runs: its main tab says "session"
  const cond = chatTabsHtml([run, copy], 'ses-copy', false, 'session');
  assert.match(cond, />session ses-mine<\/button>/);
  assert.doesNotMatch(cond, />run /);
  assert.match(html, />run ses-mine<\/button>/, 'a plan chat keeps "run"');
  const btns = html.match(/<button[^>]*>.*?<\/button>/g);
  assert.equal(btns.length, 2);
  assert.match(btns[0], />run ses-mine<\/button>$/, 'the run tab has no ×');
  assert.match(btns[1], />copy ses-copy <span class="ctabx" data-close="ses-copy" [^>]*>×<\/span><\/button>$/, 'a copy tab has a ×');
  assert.match(btns[0], /class="ctab" [^>]*aria-pressed="false"/);
  assert.match(btns[1], /class="ctab on" [^>]*aria-pressed="true"/);
  assert.match(btns[0], /data-id="ses-mine"/);
  assert.match(btns[1], /data-id="ses-copy"/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(html, / disabled/);
  const busy = chatTabsHtml([run, copy], 'ses-copy', true).match(/<button[^>]*>/g);
  assert.ok(busy.length === 2 && busy.every((b) => / disabled/.test(b)), 'busy disables every tab');
  // a tab whose claude works gets a dot, one that asks a "?", and two working tabs show their count
  assert.doesNotMatch(html, /ctabdot|ctabask|ctabsn/, 'no tab works: no marks');
  const one = chatTabsHtml([run, { ...copy, working: true }], 'ses-mine', false);
  assert.match(one, /<span class="ctabdot" aria-label="working">●<\/span> copy ses-copy <span class="ctabx"/);
  assert.doesNotMatch(one, /ctabsn/, 'one working tab: no count');
  const two = chatTabsHtml([{ ...run, working: true }, { ...copy, working: true, asks: true }], 'ses-mine', false);
  assert.match(two, /<span class="ctabask" aria-label="asks">\?<\/span> copy ses-copy <span class="ctabx"/);
  assert.match(two, /Asks for a permission: open this tab to answer\./);
  assert.match(two, /<span class="ctabsn">2 working<\/span>$/);
  assert.doesNotMatch(src, /id="cnew"/);
  // during a turn only the open tab's last change time moves: the buttons stay, only the titles change
  const t = src.match(/^function tabsTitlesOnly\(was, now\) \{[\s\S]*?\n\}$/m);
  assert.ok(t, 'app.js has tabsTitlesOnly');
  const tabsTitlesOnly = new Function(t[0] + '\nreturn tabsTitlesOnly;')();
  const later = chatTabsHtml([run, { ...copy, at: 60000 }], 'ses-copy', true);
  const busyHtml = chatTabsHtml([run, copy], 'ses-copy', true);
  assert.notEqual(later, busyHtml);
  assert.equal(tabsTitlesOnly(busyHtml, later), true, 'a new time: titles only');
  assert.equal(tabsTitlesOnly(busyHtml, chatTabsHtml([run, copy], 'ses-mine', true)), false, 'another open tab: a new row');
  assert.equal(tabsTitlesOnly(busyHtml, html), false, 'the end of the turn enables the tabs: a new row');
  assert.equal(tabsTitlesOnly(undefined, busyHtml), false, 'the first paint');
  assert.equal(tabsTitlesOnly(busyHtml, busyHtml), false);
  assert.match(src, /if \(tabsTitlesOnly\(T\.dataset\.html, tabsHtml\)\)/, 'chatState uses it');
});

test('the page: a PR link in a chat opens the local plan of that PR; another link stays a link', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^const keyOfPrLink = \(href\) => \{[\s\S]*?\n\};$/m);
  assert.ok(m, 'app.js has keyOfPrLink');
  const plan = { key: 'acme/20260101-000000-demo', pr: { number: 331, url: 'https://github.com/example/acme-api/pull/331' } };
  const wt = { key: 'acme/wt.fix', kind: 'wt', pr: { number: 40, url: 'https://github.com/example/acme-api/pull/40' } };
  const other = { key: 'web/20260101-000000-x', pr: { number: 331, url: 'https://github.com/example/acme-web/pull/331' } };
  const keyOf = new Function('plans', 'wts', m[0] + '\nreturn keyOfPrLink;')([other, plan], [wt]);
  assert.equal(keyOf('https://github.com/example/acme-api/pull/331'), plan.key, 'the plan of the PR, in its own repo');
  assert.equal(keyOf('https://github.com/Example/Acme-Api/pull/331/files'), plan.key, 'case and /files do not matter');
  assert.equal(keyOf('https://github.com/example/acme-api/issues/331'), plan.key, 'an issue link GitHub sends on to the PR');
  assert.equal(keyOf('https://github.com/example/acme-web/pull/331'), other.key, 'the same number in another repo');
  assert.equal(keyOf('https://github.com/example/acme-api/pull/40'), wt.key, 'a worktree item when no plan has the PR');
  assert.equal(keyOf('https://github.com/example/acme-api/pull/999'), null, 'no local plan: the link opens GitHub');
  assert.equal(keyOf('https://example.test/pull/331'), null);
  assert.equal(keyOf(null), null);
  assert.match(src, /keyOfPrLink\(a\.getAttribute\('href'\)\)[\s\S]{0,120}openSession\(go\)/, 'the chat log click uses it');
});

test('the page: revealInSide opens the folds and clears a search that hide a plan or a worktree item', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function revealInSide\(key\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has revealInSide');
  const plan = { key: 'acme/20260101-000000-demo', project: 'acme', title: 'Demo' };
  const wt = { key: 'acme/wt.fix', kind: 'wt', project: 'acme', name: 'fix' };
  const make = (q, folds = ['acme', 'wt:acme', 'other'], group = '') => {
    const env = { collapsedProjects: new Set(folds), saved: 0, box: { value: q } };
    const reveal = new Function('find', 'collapsedProjects', 'saveCollapsed', 'byId', 'matchesQ', 'visibleWts', 'state',
      m[0] + '\nreturn revealInSide;')(
      (k) => [plan, wt].find((x) => x.key === k), env.collapsedProjects, () => env.saved++, () => env.box,
      (p, s) => p.title.toLowerCase().includes(s), () => (env.box.value ? [] : [wt]), [{ name: 'acme', group }]);
    return { env, reveal };
  };
  let { env, reveal } = make('');
  reveal(plan.key);
  assert.deepEqual([...env.collapsedProjects], ['wt:acme', 'other'], 'a plan opens its project only');
  assert.equal(env.saved, 1);
  ({ env, reveal } = make('nomatch'));
  reveal(wt.key);
  assert.deepEqual([...env.collapsedProjects], ['other'], 'a worktree item opens the project and its Worktrees fold');
  assert.equal(env.box.value, '', 'a search that hides the worktree item is cleared');
  ({ env, reveal } = make('demo'));
  reveal(plan.key);
  assert.equal(env.box.value, 'demo', 'a search that shows the plan stays');
  reveal('acme/unknown');
  assert.equal(env.saved, 1, 'an unknown key changes nothing');
  // a plan in a hidden group: the group shows its projects again, and the project opens
  ({ env, reveal } = make('', ['acme', 'grp:acme-product', 'grp:other'], 'acme-product'));
  reveal(plan.key);
  assert.deepEqual([...env.collapsedProjects], ['grp:other'], 'the hidden group and its folded project open');
});

test('the page: a tab shows a readable title and a status word', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [pick(/^function tabStatus\(p\) \{[\s\S]*?\n\}$/m), pick(/^const tabTitle = .*$/m)].join('\n');
  const answered = new Set(['acme/b']);
  const { tabStatus, tabTitle } = new Function('starting', 'inLine', 'notStarted', 'outOf', 'chatAnswered', body + '\nreturn { tabStatus, tabTitle };')(
    (p) => !!p.starting, (p) => !!p.inLine, (p) => !!p.failedLaunch, (p) => (p.run ? p.run.outcome : null), answered);
  const word = (p) => tabStatus({ key: 'acme/a', ...p })[1];
  assert.equal(word({ chatWaits: 1, live: true }), 'asks you', 'a question beats a live run');
  assert.equal(word({ chatting: true }), 'working');
  assert.equal(word({ inLine: true }), 'working', 'a plan in the launch line counts as working, as a starting one does');
  assert.equal(word({ run: { outcome: 'running' } }), 'working');
  assert.equal(word({ failedLaunch: true }), 'failed');
  assert.equal(word({ run: { outcome: 'needs-you' } }), 'your turn');
  assert.equal(word({ key: 'acme/b' }), 'answered');
  assert.equal(word({ pr: { state: 'MERGED' } }), 'merged');
  assert.equal(word({}), 'idle');
  assert.equal(word({ kind: 'wt', agent: 'working' }), 'working');
  assert.equal(word({ kind: 'wt', agent: 'idle' }), 'idle');
  assert.equal(tabTitle({ title: 'Contracts: cancelled D3 state', slug: '20261123-120428-contracts' }), 'Contracts: cancelled D3 state');
  assert.equal(tabTitle({ title: '20261123-120428-contracts', slug: '20261123-120428-contracts' }), 'contracts', 'no title: the slug without its date');
});

test('the page: appStatus() counts what needs you and what works, and sees unsent work', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function appStatus\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has appStatus()');
  // a stand-in field: value and defaultValue as the page drew it
  const field = (id, value, defaultValue = '', more = {}) => ({ id, value, defaultValue, readOnly: false, disabled: false, type: 'text', ...more });
  const run = ({ plans = [], pcs = [], fields = [], draft = {}, imgs = {}, settingsOpen = false, dirty = false, boot = 'boot-1' } = {}) => {
    // the stand-in honours the selector for search inputs: a search field is found only when the selector asks for it
    const document = { querySelectorAll: (sel) => fields.filter((f) => f.type !== 'search' || sel.includes('input[type=search]')) };
    const byId = (id) => (id === 'logpane' ? { classList: { contains: () => settingsOpen } } : id === 'saveReg' ? (settingsOpen ? {} : null) : null);
    const boardCol = (p) => (p.needs ? 'needs' : p.failed ? 'failed' : 'todo');
    const starting = (p) => !!p.starting;
    return new Function('plans', 'pcs', 'boardCol', 'starting', 'byId', 'document', 'settingsDirty', 'chatDraft', 'chatImgs', 'PAGE_BOOT',
      m[0] + '\nreturn appStatus();')(plans, pcs, boardCol, starting, byId, document, () => dirty, draft, imgs, boot);
  };
  const s = run({ plans: [{ needs: true }, { live: true }, { chatting: true }, { starting: true }, {}, { failed: true, chatWaits: 1 }] });
  assert.equal(s.needs, 2, 'the Needs you column, plus a chat that asks in another column');
  assert.equal(s.working, 3);
  assert.equal(s.typing, false);
  assert.equal(s.boot, 'boot-1');
  // the project chats of the ⌘N sheet count too: one asks, one works, one is idle
  const c = run({ plans: [{ needs: true }], pcs: [{ chatWaits: 1 }, { chatting: true }, {}] });
  assert.equal(c.needs, 2, 'a project chat that asks needs you');
  assert.equal(c.working, 1, 'a busy project chat keeps the Mac awake');
  // unsent work
  assert.equal(run({ fields: [field('cin', 'draft')] }).typing, true);
  assert.equal(run({ fields: [field('cin', '  ')] }).typing, true, 'only spaces still differ from what the page drew');
  assert.equal(run({ fields: [field('other', 'x')] }).typing, true, 'a field that has no focus counts too');
  assert.equal(run({ fields: [field('lcmd', 'npm run x', '', { getClientRects: () => [] })] }).typing, true, 'a field off screen (a closed form) counts too');
  assert.equal(run({ settingsOpen: true, dirty: true }).typing, true, 'open Settings with unsaved rows');
  assert.equal(run({ draft: { 'acme/b': 'later' } }).typing, true, 'the draft of a chat that is not on screen');
  assert.equal(run({ imgs: { 'acme/b': [{ url: 'data:' }] } }).typing, true, 'a pasted image');
  // no unsent work
  assert.equal(run({ fields: [field('scandir', '~/Workspace', '~/Workspace')] }).typing, false, 'a field as drawn');
  assert.equal(run({ fields: [field('', 'cd x && claude', '', { readOnly: true })] }).typing, false, 'a read-only copy row');
  assert.equal(run({ fields: [field('d', 'x', '', { disabled: true })] }).typing, false, 'a disabled field');
  assert.equal(run({ fields: [field('', 'acme', '', { type: 'search' })] }).typing, false, 'a search filter (the closed project picker filter)');
  assert.equal(run({ fields: [field('q', 'acme'), field('palq', 'demo'), field('notetext', 'todo')] }).typing, false, 'the search boxes and the sticky note');
  assert.equal(run({ settingsOpen: true, dirty: false }).typing, false);
  assert.equal(run({ settingsOpen: false, dirty: true }).typing, false, 'Settings closed');
  assert.equal(run({ draft: { 'acme/b': '   ' }, imgs: { 'acme/b': [] } }).typing, false, 'a blank draft and no images');
});

test('the page: a saved Settings or launcher form leaves no fields that appStatus() counts as unsent work', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const drop = src.match(/^function dropLogForm\(\) \{.*\}$/m);
  assert.ok(drop, 'app.js has dropLogForm()');
  const el = { innerHTML: '<input type="text" value="x">', _raw: 'old' };
  new Function('byId', drop[0] + '\ndropLogForm();')(() => el);
  assert.equal(el.innerHTML, '', 'the form fields are gone');
  assert.equal(el._raw, null, 'the next report view draws again');
  // closeLog() only hides the pane, so each save path empties it first
  assert.ok(src.includes("if (r.ok) { dropLogForm(); closeLog(); refresh(); }"), 'Save changes in Settings');
  assert.ok(src.includes('else { dropLogForm(); closeLog(); renderDetail(false); }'), 'Save launcher');
});

test('the page: serverRings() skips the page notification only where the server rings', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^const serverRings = [\s\S]*?;$/m);
  assert.ok(m, 'app.js has serverRings');
  const rings = (r) => new Function('SERVER_RINGS', m[0] + '\nreturn serverRings;')(r);
  const on = rings({ asks: true, runs: true }), off = rings({ asks: false, runs: false });
  assert.equal(on('The agent asks for permission', { hasPipeline: false }), true);
  assert.equal(on('Run failed', { hasPipeline: true }), true);
  assert.equal(on('Run needs you', { hasPipeline: true }), true);
  assert.equal(on('Run failed', { hasPipeline: false }), false, 'the watcher rings run outcomes only for pipeline projects');
  assert.equal(on('Run needs you', { hasPipeline: false }), false);
  assert.equal(on('Run finished', { hasPipeline: true }), false);
  assert.equal(on('The agent answered', { hasPipeline: true }), false);
  for (const t of ['The agent asks for permission', 'Run failed', 'Run needs you', 'Run finished', 'The agent answered'])
    assert.equal(off(t, { hasPipeline: true }), false, t);
  // alertUser stops before the system notification (the card and the chime stay), and checkAlerts passes the plan
  const alert = src.match(/^async function alertUser\([\s\S]*?\n\}$/m)[0];
  assert.ok(alert.indexOf('if (serverRings(title, p)) return;') > alert.indexOf('chime();'));
  assert.ok(alert.indexOf('if (serverRings(title, p)) return;') < alert.indexOf('new Notification('));
  assert.match(src, /o === 'failed' \? 'bad' : o === 'needs-you' \? 'warn' : 'ok', p\);/);
  assert.match(src, /alertUser\('The agent asks for permission', alertBody\(p\), p\.key, 'chat', 'warn', p\);/);
});

test('the page: ⏳ Starting shows only starting plans; the waiting group shows the owner\'s start order, then the line by place', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [pick(/^const startRank = .*$/m), pick(/^ {2}const linePos = .*$/m), pick(/^ {2}const startSort = .*$/m),
    pick(/^ {2}const launching = .*$/m), pick(/^ {2}const waiting = .*$/m)].join('\n');
  const starting = (p) => p.launch && p.launch.state === 'starting';
  const inLine = (p) => p.launch && p.launch.state === 'queued';
  const inPick = [
    { key: 'demo/one', launch: { state: 'queued', position: 1 } },
    { key: 'demo/three', launch: { state: 'queued', position: 3 } },
    { key: 'demo/idle', launch: null },
    { key: 'demo/two', launch: { state: 'queued', position: 2 } },
    { key: 'demo/go', launch: { state: 'starting' } },
  ].map((p) => ({ hasPipeline: true, ...p }));
  const run = (list) => new Function('starting', 'inLine', 'slotWaiting', 'inPick', body + '\nreturn { launching, waiting };')(starting, inLine, slotWaiting, list);
  const keys = (l) => l.map((p) => p.key);
  assert.deepEqual(keys(run(inPick).launching), ['demo/go']);
  assert.deepEqual(keys(run(inPick).waiting), ['demo/one', 'demo/two', 'demo/three']);
  // the owner's order (startRank) wins over the place in the line; a plan with no rank comes after the ranked ones
  const ranked = inPick.map((p) => ({ ...p, startRank: { 'demo/three': 0, 'demo/one': 1 }[p.key] ?? null }));
  assert.deepEqual(keys(run(ranked).waiting), ['demo/three', 'demo/one', 'demo/two']);
});

test('the page: the run strip has the 🚦 Ready, waiting for a run slot group with slotLabel rows and the Hold / Release button', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function renderList\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has renderList');
  const fn = m[0];
  assert.match(fn, /stripGroup\('wc', '🚦 Ready, waiting for a run slot', sWaiting, waitRow, \[\], ordNote\)/);
  assert.match(fn, /stripGroup\('wc', '⏳ Starting', sLaunching, \(p\) => stripRow\(p, 'warn', 'setting up…', ''\)\)/);
  assert.match(fn, /slotLabel\(p\)/);
  assert.match(fn, /data-hold="' \+ escA\(p\.key\) \+ '" data-on="' \+ \(p\.hold \? '0' : '1'\) \+ '">' \+ \(p\.hold \? '▶ Release' : '⏸ Hold'\)/);
  assert.match(fn, /post\('\/api\/hold', \{ project: p\.project, slug: p\.slug, hold: el\.dataset\.on === '1' \}, true\)/);
  assert.match(fn, /sWaiting\.length/, 'the strip shows when only waiting plans exist');
});

test('the page: the plan view draws the Lane switch, a pick saves, and the batch launch keeps the plans whose pick did not save', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /\$\{p\.live \? '' : launcherModes\}\$\{pipelineModes\}\$\{fastLaneSwitch\(p\)\}/, 'the switch follows "Where to stop"');
  assert.match(src, /querySelectorAll\('input\[name=fl\]'\)\.forEach\(\(el\) =>\n\s+el\.addEventListener\('change', \(\) => laneSaves\.set\(p\.key, \{ project: p\.project, slug: p\.slug, lane: el\.value \}\)\)\);/,
    'a Lane pick posts through the save queue');
  assert.match(src, /for \(const p of all\) if \(await laneSaved\(p\)\) items\.push\(p\); else unsaved\.add\(p\.key\);/, '#launchbtn skips a plan whose pick did not save');
  assert.match(src, /for \(const k of \[\.\.\.picked\]\) if \(!unsaved\.has\(k\)\) picked\.delete\(k\);/, 'such a plan stays ticked');
  assert.match(src, /hasPipeline: proj\.hasPipeline, fastLaunch: !!proj\.fastLaunch,/, 'the state mapping carries fastLaunch');
});

test('the page: the plan view of a held plan shows ▶ Release and no ▶ Launch; a waiting plan shows ⏸ Hold', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /if \(!p\.hold\) btn\('▶ Launch', async \(\) => \{\n\s+if \(!\(await laneSaved\(p\)\)\) return;/,
    'a held plan gets no ▶ Launch (the server answers 409); a launch waits for the saved lane pick');
  assert.match(src, /if \(p\.hold \|\| slotWaiting\(p\)\)\n\s+btn\(p\.hold \? '▶ Release' : '⏸ Hold', \(\) => \{\n\s+\/\/[^\n]*\n\s+if \(!p\.hold && picked\.delete\(p\.key\)\) renderBar\(\);\n\s+post\('\/api\/hold', \{ project: p\.project, slug: p\.slug, hold: !p\.hold \}, true\);/);
});

test('the page: a held plan has no queue box (sidebar, board, lanes), and a Hold takes it out of the pick', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /\$\{p\.live \|\| starting\(p\) \|\| inLine\(p\) \|\| p\.worktree \|\| p\.archived \|\| p\.hold \? 'disabled' : ''\}/, 'sidebar checkbox');
  assert.match(src, /const noQueue = p\.live \|\| starting\(p\) \|\| inLine\(p\) \|\| p\.worktree \|\| p\.hold;/, 'board queue box');
  assert.match(src, /if \(pl && !pl\.live && !pl\.worktree && !starting\(pl\) && !inLine\(pl\) && !pl\.hold\) picked\.add\(pl\.key\);/, 'lanes queue');
  assert.match(src, /if \(el\.dataset\.on === '1' && picked\.delete\(p\.key\)\) renderBar\(\);/, 'the run-strip Hold');
});

test('the page: a double-click on a sidebar row keeps its tab and does not queue the plan', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function sideDoubleClick\(last, key, now\) \{.*\}$/m);
  assert.ok(m, 'app.js has sideDoubleClick');
  const dbl = new Function(m[0] + '\nreturn sideDoubleClick;')();
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/a', 1300), true);
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/a', 1400), false, '400 ms or more: two clicks');
  assert.equal(dbl({ key: 'acme/a', at: 1000 }, 'acme/b', 1100), false, 'another row');
  assert.equal(dbl({}, 'acme/a', 1100), false);
  const handler = src.match(/if \(sideDoubleClick\(lastItemClick, key, now\)\) \{[\s\S]*?return;\n\s*\}/);
  assert.ok(handler, 'the row click handler uses sideDoubleClick');
  assert.match(handler[0], /keepTab\(key\)/);
  assert.ok(!/picked/.test(handler[0]), 'only the box queues a plan');
});

test('the page: an alert names the plan like its tab, not by its file name', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [pick(/^const tabTitle = .*$/m), pick(/^const alertBody = .*$/m)].join('\n');
  const alertBody = new Function('projLook', body + '\nreturn alertBody;')(() => ({ short: 'acme-web' }));
  assert.equal(alertBody({ project: 'acme-web', title: 'Claim type: empty and clear fields', slug: '20261123-204723-claim', pr: { number: 903 } }),
    'acme-web · PR #903 / Claim type: empty and clear fields');
  assert.equal(alertBody({ project: 'acme-web', title: '20261123-204723-claim', slug: '20261123-204723-claim' }), 'acme-web / claim');
  const calls = src.split('\n').filter((l) => /alertUser\('/.test(l) || /^\s+alertBody\(p\)|p\.project \+ ' \/ ' \+ p\.file, p\.key/.test(l));
  assert.ok(calls.length >= 4 && calls.every((l) => !/p\.file/.test(l)), 'no alert uses the file name');
});

test('the page: the merged card shows for a fresh merge or a worktree left on disk, until you close it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const shows = new Function(pick(/^const MERGED_CARD_DAYS = .*$/m) + '\n' +
    pick(/^function mergedCardShows\(p, closed, now\) \{[\s\S]*?\n\}$/m) + '\nreturn mergedCardShows;')();
  const now = Date.parse('2026-11-25T12:00:00Z'), day = 86400000;
  const merged = (daysAgo, more = {}) => ({ key: 'acme/a', pr: { state: 'MERGED', mergedAt: new Date(now - daysAgo * day).toISOString() }, ...more });
  const none = new Set();
  assert.equal(shows(merged(1), none, now), true, 'merged yesterday');
  assert.equal(shows(merged(30), none, now), false, 'an old merge stays quiet');
  assert.equal(shows(merged(30, { worktree: true }), none, now), true, 'an old merge with its worktree still on disk');
  assert.equal(shows(merged(1), new Set(['acme/a']), now), false, 'closed with Okay, close');
  assert.equal(shows({ key: 'acme/a', pr: { state: 'OPEN' } }, none, now), false);
  assert.equal(shows({ key: 'acme/a' }, none, now), false);
  assert.equal(shows(null, none, now), false);
  // – hides the card without closing the plan; the merged line has a button that shows it again
  assert.match(src, /if \(small\) \{ M\.hidden = true; return; \}/);
  assert.match(src, /const mergedCardButton = \(p\) => mergedCardShows\(p, mergedClosed, Date\.now\(\)\)/);
  assert.equal(shows(merged(1, { kind: 'upgrade' }), none, now), true, 'a merged bootstrap upgrade run shows the card too');
  // one merged line for every detail view (plan, worktree, upgrade run), with the button
  assert.equal((src.match(/'<\/span>' \+ mergedCardButton\(p\) \+ '<a href="'/g) || []).length, 1, 'one merged line builder');
  assert.equal((src.match(/class="mergedline"/g) || []).length, 1, 'no copy of the merged line');
  assert.equal((src.match(/\$\{mergedLine\(p\)\}/g) || []).length, 3, 'the plan, worktree and upgrade views use it');
});

test('the page: the tab label takes a PR number that is a number', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, pick(/^const escA = .*$/m), pick(/^const tabTitle = .*$/m), pick(/^function tabLabelHtml\(p\) \{[\s\S]*?\n\}$/m)].join('\n');
  const label = new Function('projPill', 'tabStatus', body + '\nreturn tabLabelHtml;')(
    (name) => '<span class="ppill">' + name + '</span>', () => ['live', 'working']);
  const html = label({ project: 'acme', title: 'Fix <b> login', slug: '20260101-000000-fix', pr: { number: 873 } });
  assert.match(html, /<span class="stabpr">#873<\/span>/);
  // a tab with a PR shows its number, not its title, so more tabs fit in the header row
  assert.ok(!/stabn|login/.test(html), 'PR: no title');
  assert.match(html, /<span class="dot stabdot live" title="working"><\/span><span class="srt">working<\/span>/);
  const noPr = label({ project: 'acme', title: 'Fix <b> login', slug: '20260101-000000-fix' });
  assert.ok(!/stabpr/.test(noPr), 'no PR: no number');
  assert.match(noPr, /<span class="stabn">Fix &lt;b&gt; login<\/span>/, 'no PR: the title');
});

test('the page: the big PR number starts the palette, sidebar, run-strip and worktree rows', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, pick(/^const prStateWord = .*$/m), pick(/^const prNumChip = \(pr\) => \{[\s\S]*?\n\};$/m)].join('\n');
  const chip = new Function(body + '\nreturn prNumChip;')();
  assert.equal(chip({ number: 900, state: 'OPEN', isDraft: true }), '<span class="chip palpr">#900 <small>draft</small></span>');
  assert.equal(chip({ number: 7, state: 'OPEN' }), '<span class="chip palpr ok">#7 <small>open</small></span>');
  assert.equal(chip({ number: 182, state: 'MERGED' }), '<span class="chip palpr merged">#182 <small>merged</small></span>');
  // each row puts the number first and does not show the small PR chip again
  assert.match(src, /<div class="name">\$\{p\.pr \? prNumChip\(p\.pr\) : ''\}/, 'sidebar plan row');
  assert.match(src, /\$\{autoChips\(\{ \.\.\.p, pr: null \}\)/, 'sidebar plan row: no second PR chip');
  assert.match(src, /const stripName = \(p\) => \(p\.pr \? prNumChip\(p\.pr\) : ''\)/, 'run strip');
  assert.ok(!/const stripName = .*prChip\(/.test(src), 'run strip: no second PR chip');
  assert.match(src, /const stripName = .*\+ fastLaneChip\(p\);$/m, 'run strip: the lane chip, so a run that fell back to full shows it');
  // the run strip names the tickets of a plan and the time a finished run took
  const helpers = new Function(pick(/^function minutesText\(m\) \{[\s\S]*?\n\}$/m) + '\n' + pick(/^function ticketUrl\(t, issuesUrl\) \{[\s\S]*?\n\}$/m) +
    '\nreturn { minutesText, ticketUrl };')();
  assert.equal(helpers.minutesText(155.9), '2h 35m');
  assert.equal(helpers.minutesText(46.2), '46m');
  assert.equal(helpers.ticketUrl({ repo: null, number: 57 }, 'https://github.com/demo/app/issues/'), 'https://github.com/demo/app/issues/57');
  assert.equal(helpers.ticketUrl({ repo: 'demo/api', number: 9 }, ''), 'https://github.com/demo/api/issues/9');
  assert.equal(helpers.ticketUrl({ repo: null, number: 57 }, ''), '', 'no issues address: no link');
  assert.match(src, /\+ p\.file \+ ticketChips\(p\) \+ chatChip\(p\) \+ fastLaneChip\(p\);/, 'run strip: tickets after the name, then the lane chip');
  assert.match(src, /\.join\(''\) \+ repBtn\(p\) \+ tookChip\(p\)\);/, 'finished rows: the run time');
  assert.match(src, /<div class="name">\$\{w\.pr \? prNumChip\(w\.pr\) : ''\}/, 'worktree row');
  assert.match(src, /\$\{wtChips\(w, true\)\}/, 'worktree row: no second PR chip');
  assert.match(src, /\(p\.pr \? prNumChip\(p\.pr\) : ''\) \+\n\s*projPill\(p\.project\)/, 'palette row');
});

test('the page: the chat is always open for a plan with a session, with no button to open or close it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /function syncChat\(p\) \{\n\s*const show = hasChat\(p\);/, 'shown whenever the plan has a session');
  assert.ok(!/id="cclose"|data-chat=|dash-chat-open|chatBtn\(/.test(src), 'no Chat button, no close button, no saved on/off');
});

test('the page: the sticky note stays inside the window, and the page has its menu button and note', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function noteClamp\([\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has noteClamp');
  const noteClamp = new Function(m[0] + '\nreturn noteClamp;')();
  assert.deepEqual(noteClamp(100, 50, 240, 180, 1440, 900), { x: 100, y: 50 }, 'inside: unchanged');
  assert.deepEqual(noteClamp(1400, 880, 240, 180, 1440, 900), { x: 1200, y: 720 }, 'past the right and bottom edges');
  assert.deepEqual(noteClamp(-30, -10, 240, 180, 1440, 900), { x: 0, y: 0 }, 'past the left and top edges');
  assert.deepEqual(noteClamp(10, 10, 240, 180, 200, 100), { x: 0, y: 0 }, 'a window smaller than the note keeps its top bar visible');
  // the resize grip: a minimum size, and never past the window edge
  const ns = src.match(/^function noteSize\([\s\S]*?\n\}$/m);
  assert.ok(ns, 'app.js has noteSize');
  const noteSize = new Function(ns[0] + '\nreturn noteSize;')();
  assert.deepEqual(noteSize(320, 260, 100, 50, 1440, 900), { w: 320, h: 260 }, 'inside: the new size');
  assert.deepEqual(noteSize(40, 20, 100, 50, 1440, 900), { w: 160, h: 110 }, 'too small: the minimum size');
  assert.deepEqual(noteSize(900, 900, 1000, 500, 1440, 900), { w: 440, h: 400 }, 'too big: it stops at the right and bottom edges');
  assert.match(src, /byId\('notegrip'\)\.addEventListener\('pointerdown'/, 'the grip resizes the note');
  // the alert lock: a request that the browser always rejects must not loop (it froze the Mac app's page)
  const cl = src.match(/^function claimAlertLead\([\s\S]*?\n\}$/m);
  assert.ok(cl, 'app.js has claimAlertLead');
  const lockRun = (err) => new Function('navigator', 'setTimeout', 'let alertLead = false, alertLeadWait = null;\n' + cl[0] +
    '\nreturn { claim: claimAlertLead, lead: () => alertLead };');
  let calls = 0, timers = [];
  const rejecting = (name) => ({ locks: { request: () => { calls++; return Promise.reject(Object.assign(new Error('no'), { name })); } } });
  const broken = lockRun()(rejecting('InvalidStateError'), (f) => timers.push(f));
  broken.claim(false);
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1, 'a broken lock is asked once, not in a loop');
  assert.equal(broken.lead(), true, 'with broken locks the tab rings itself');
  calls = 0; timers = [];
  const stolen = lockRun()(rejecting('AbortError'), (f) => timers.push(f));
  stolen.claim(false);
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1, 'a stolen lock does not ask again in the same microtask');
  assert.equal(timers.length, 1, 'a stolen lock waits in line again on a timer');
  assert.equal(stolen.lead(), false, 'another tab has the lock');
  // the note runs away from the clicked part of the page
  const d = src.match(/^function noteDodge\([\s\S]*?\n\}$/m);
  assert.ok(d, 'app.js has noteDodge');
  const noteDodge = new Function(m[0] + '\n' + d[0] + '\nreturn noteDodge;')();
  const box = { l: 1000, t: 100, r: 1400, b: 300 };
  assert.equal(noteDodge(100, 100, 240, 180, box, 1440, 900, 12), null, 'the note does not cover the click: it stays');
  assert.deepEqual(noteDodge(1160, 90, 240, 180, box, 1440, 900, 12), { x: 1160, y: 312 }, 'it covers the click: it moves to the nearest free side (below)');
  const tall = { l: 1000, t: 0, r: 1440, b: 900 };
  assert.deepEqual(noteDodge(1160, 90, 240, 180, tall, 1440, 900, 12), { x: 748, y: 90 }, 'a full-height column: it moves to its left');
  assert.equal(noteDodge(0, 0, 240, 180, { l: 0, t: 0, r: 1440, b: 900 }, 1440, 900, 12), null, 'no better place: it stays');
  // the note moves to another district (plan list, middle page, chat) when you click the district it is in
  const dd = src.match(/^function noteDistrict\([\s\S]*?\n\}$/m);
  assert.ok(dd, 'app.js has noteDistrict');
  const noteDistrict = new Function(dd[0] + '\nreturn noteDistrict;')();
  const ds = (at = {}) => [{ id: 'list', l: 0, t: 50, r: 320, b: 900, at: at.list || 0 }, { id: 'main', l: 320, t: 50, r: 1040, b: 900, at: at.main || 0 },
    { id: 'chat', l: 1040, t: 50, r: 1440, b: 900, at: at.chat || 0 }];
  assert.deepEqual(noteDistrict(40, 50, 240, 180, ds(), 'list'), { x: 1120, y: 50 }, 'a click in the list: the note goes to the farthest district, at the same relative place');
  assert.deepEqual(noteDistrict(40, 50, 240, 180, ds({ chat: 5 }), 'list'), { x: 560, y: 50 }, 'it goes to the district you clicked longest ago');
  assert.equal(noteDistrict(1100, 400, 240, 180, ds(), 'list'), null, 'a click in another district: the note stays');
  assert.deepEqual(noteDistrict(980, 400, 240, 180, ds(), 'main'), { x: 1040, y: 400 }, 'mostly in the chat, over the edge of the clicked page: fully into the chat');
  assert.equal(noteDistrict(40, 50, 240, 180, ds().slice(0, 1), 'list'), null, 'no other district: it stays');
  // the side pane (logs, reports) is a district too: it lies over the right part and cuts the districts under it
  const nb = src.match(/^const noteDistricts = [^\n]*\n[\s\S]*?^function noteDistrictBoxes\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(nb, 'app.js has noteDistricts and noteDistrictBoxes');
  const rects = { '#logpane': [920, 0, 1440, 900], aside: [0, 50, 320, 900], '#detail': [320, 50, 1440, 900] };
  const fakeDoc = { querySelector: (sel) => (rects[sel] ? { hidden: false, offsetWidth: 1, getBoundingClientRect: () => { const [l, t, r, b] = rects[sel]; return { left: l, top: t, right: r, bottom: b }; } } : null) };
  const boxes = new Function('document', nb[0] + '\nreturn noteDistrictBoxes;')(fakeDoc);
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['pane', 920, 1440], ['list', 0, 320], ['main', 320, 920]], 'the open pane cuts the middle page at its left edge');
  assert.deepEqual(noteDistrict(1000, 300, 240, 180, boxes(), 'pane'), { x: 23, y: 329 }, 'a scroll in the side pane: the note leaves the pane, never to a place under it');
  rects['#logpane'] = null;
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['list', 0, 320], ['main', 320, 1440]], 'a closed pane: the districts are as before');
  // the file view of a PR: the file list, the diff and the chat are three districts
  rects['#ptree'] = [320, 90, 620, 900];
  rects['#chat'] = [1040, 50, 1440, 900];
  rects['#detail'] = [320, 50, 1040, 900];
  delete rects.aside;
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['tree', 320, 620], ['main', 620, 1040], ['chat', 1040, 1440]], 'the file list cuts the middle page at its right edge');
  assert.deepEqual(noteDistrict(320, 90, 240, 180, boxes(), 'tree'), { x: 1040, y: 50 }, 'a click in the file list: the note leaves the list');
  const fb = boxes(); fb.find((x) => x.id === 'chat').at = 5;
  assert.deepEqual(noteDistrict(320, 90, 240, 180, fb, 'tree'), { x: 620, y: 50 }, 'the chat was clicked last: the note goes to the diff, not under the file list');
  delete rects['#ptree'];
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['main', 320, 1040], ['chat', 1040, 1440]], 'no file list: the middle page is whole');
  // a new random tilt each time the note lands at a new place: after a move away and after a drag
  const rt = src.match(/^const noteRetilt = \(\) => \{[^\n]*\};$/m);
  assert.ok(rt, 'app.js has noteRetilt');
  const tilts = new Function('const note = {};\n' + rt[0] + '\nreturn () => { noteRetilt(); return note.tilt; };')();
  for (let i = 0; i < 50; i++) { const t = Math.abs(tilts()); assert.ok(t >= 1.2 && t <= 2.2, 'tilt ' + t + ' is 1.2° to 2.2°'); }
  assert.match(src, /note\.x = p\.x; note\.y = p\.y; noteRetilt\(\);/, 'a move away tilts it again');
  assert.match(src, /noteRetilt\(\); placeNote\(\); saveNote\(\);/, 'a drag tilts it again');
  assert.match(src, /function noteRunAway\(e, scroll\) \{\n\s*if \(!note\.open \|\| note\.x == null \|\| e\.target\.closest\?\.\('#note, #notefab'\)\) return;/, 'a click or a scroll on the note itself does not move it');
  assert.match(src, /document\.addEventListener\('pointerdown', \(e\) => noteRunAway\(e, false\), true\);/, 'a click moves the note away');
  assert.match(src, /document\.addEventListener\('wheel', \(e\) => noteRunAway\(e, true\), \{ capture: true, passive: true \}\);/, 'a wheel scroll in a district moves the note away too');
  assert.match(src, /if \(!hit && scroll\) return;/, 'a scroll outside the districts (the header tab strip) does not move the note');
  // checkboxes in the note text
  const e = src.match(/^function noteEdit\([\s\S]*?\n\}$/m);
  assert.ok(e, 'app.js has noteEdit');
  const noteEdit = new Function(e[0] + '\nreturn noteEdit;')();
  assert.deepEqual(noteEdit('API:\n-', 6, ' '), { text: 'API:\n☐ ', pos: 7 }, '"-" and a space at a line start make a box');
  assert.equal(noteEdit('a-', 2, ' '), null, 'a "-" inside a line stays');
  assert.equal(noteEdit('--', 2, ' '), null, 'two dashes stay');
  assert.deepEqual(noteEdit('☐ merge', 7, 'Enter'), { text: '☐ merge\n☐ ', pos: 10 }, 'Enter continues the list');
  assert.deepEqual(noteEdit('☐ merge\n☐ ', 10, 'Enter'), { text: '☐ merge\n', pos: 8 }, 'Enter on an empty box ends the list');
  assert.equal(noteEdit('merge', 5, 'Enter'), null, 'Enter on a plain line is a plain Enter');
  assert.deepEqual(noteEdit('x\n☐ merge', 3, 'click'), { text: 'x\n☑ merge', pos: 3 }, 'a click on the box checks it');
  assert.deepEqual(noteEdit('☑ merge', 1, 'click'), { text: '☐ merge', pos: 1 }, 'a second click unchecks it');
  assert.equal(noteEdit('☐ merge', 5, 'click'), null, 'a click on the words does not toggle');
  const mm = src.match(/^function noteMirrorHtml\([\s\S]*?\n\}$/m);
  assert.ok(mm, 'app.js has noteMirrorHtml');
  const noteMirrorHtml = new Function(mm[0] + '\nreturn noteMirrorHtml;')();
  assert.equal(noteMirrorHtml('☑ merge #236\n☐ open <PR>\nplain'), '<s>☑ merge #236</s>\n☐ open &lt;PR&gt;\nplain\n', 'a ticked line is struck through, the text is escaped');
  const page = await pageText();
  assert.match(page, /id="noteBtn"/);
  assert.match(page, /id="note" class="note"[^>]*hidden/);
  assert.match(page, /id="notetext"/);
  // – minimizes the note to a round button; the button starts hidden and opens the note again
  assert.match(page, /id="notemin"/);
  assert.match(page, /id="notefab" class="notefab"[^>]*hidden/);
  assert.match(src, /el\.hidden = !note\.open \|\| note\.min;\n\s*fab\.hidden = !note\.open \|\| !note\.min;/);
  // the round button drags (past 5 px) and keeps its place; a click without a drag opens the note
  assert.match(src, /byId\('notefab'\)\.addEventListener\('pointerdown'[\s\S]{0,400}?< 5\) return;[\s\S]{0,200}?note\.x = ev\.clientX - dx; note\.y = ev\.clientY - dy; placeFab\(\);[\s\S]{0,300}?if \(fabDragged\) saveNote\(\);/);
  assert.match(src, /byId\('notefab'\)\.addEventListener\('click', \(\) => \{ if \(fabDragged\) \{ fabDragged = false; return; \} showNote\(true\); \}\);/);
});

test('the page: a viewport tag, so a phone uses its own width and the 600 px layout', () => {
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html.split('<style>')[0], /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

test('the page: the side pane (logs, reports) is resizable like the chat, and remembers its width', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<div id="logpane">\n\s*<div class="csplit" id="lsplit" role="separator"/, 'the pane has a divider at its left edge');
  const f = src.match(/^function setLogWidth\([\s\S]*?\n\}$/m);
  assert.ok(f, 'app.js has setLogWidth');
  const L = { style: {} }, store = {};
  const ls = { setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const setLogWidth = new Function('byId', 'window', 'localStorage', f[0] + '\nreturn setLogWidth;')(() => L, { innerWidth: 1000 }, ls);
  setLogWidth(600, true);
  assert.equal(L.style.width, '600px'); assert.equal(store['dash-log-w'], '600');
  setLogWidth(100, false);
  assert.equal(L.style.width, '320px', 'never narrower than 320 px'); assert.equal(store['dash-log-w'], '600', 'a drag move does not save');
  setLogWidth(5000, true);
  assert.equal(L.style.width, '900px', 'never wider than 90% of the window');
  setLogWidth(0, true);
  assert.equal(L.style.width, '', 'double-click: the default width'); assert.equal(store['dash-log-w'], undefined);
  assert.match(src, /try \{ setLogWidth\(\+localStorage\.getItem\('dash-log-w'\) \|\| 0\); \} catch \{\}/, 'the saved width comes back on load');
  assert.match(src, /byId\('lsplit'\)\.addEventListener\('dblclick', \(\) => setLogWidth\(0, true\)\);/);
});

test('the page: Ready for review in Files changed goes back to the plan when GitHub did it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pa = src.match(/^async function prAct\([\s\S]*?\n\}$/m);
  assert.ok(pa, 'app.js has prAct');
  assert.match(pa[0], /\n  return !!r\.ok;\n\}$/, 'prAct says if GitHub did the action');
  assert.match(src, /const ok = await prAct\(p, \{ action: 'ready' \}\);\n\s*\/\/[^\n]*\n\s*if \(ok && tab === 'files' && byId\('prview'\)\?\.dataset\.of === p\.key \+ 'files#' \+ p\.pr\.number\) byId\('rback'\)\?\.click\(\);/,
    'only a ready PR, only from the Files changed of the same PR, and the same way as ‹ Plan');
});

test('the page: the first paint and Back reveal and scroll to the open plan', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /const reveal = !firstPaint && selected;\n\s*if \(reveal\) revealInSide\(selected\);\n\s*renderList\(\);\n\s*if \(reveal\) scrollToSelected\(\);/);
  // a plan in the run strip is shown there, not in its project section; a click on a strip row does not scroll
  assert.match(src, /function scrollToSelected\(\) \{\n[^\n]*\n\s*const strip = byId\('runstrip'\)\.querySelector\('\.rp\.sel'\);\n\s*if \(strip\) \{[\s\S]{0,300}?strip\.scrollIntoView\(\{ block: 'nearest' \}\); return;\n\s*\}/);
  // each run-strip group is a section, so its caption sticks while its rows scroll
  assert.match(src, /const stripGroup = \(cls, cap, list, row, extra = \[\], note = ''\) => list\.length \+ extra\.length \? '<div class="sgsec"><div class="cap '/);
  assert.match(src, /selected = el\.dataset\.go; revealInSide\(selected\); renderList\(\); renderDetail\(true\);\n/, 'strip click: no scroll');
  // the row lands below its project's sticky header, measured each time
  assert.match(src, /function scrollToSelected\(\) \{[\s\S]*?querySelector\('\.phead'\);\n\s*el\.style\.scrollMarginTop = \(head \? head\.offsetHeight/);
  assert.match(src, /addEventListener\('popstate', \(\) => \{\n\s*readUrl\(false\); if \(selected\) revealInSide\(selected\);[^\n]*\n[^\n]*scrollToSelected\(\);/);
});

test('the page: an outdated project with no GitHub origin keeps the copy-prompt chip', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /sp\.bootstrap === 'outdated' && sp\.issuesUrl \? bootstrapUpgradeChip\(pr, sp\)/);
});

test('the page: the chat pins the last message that scrolled above the view', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function pinnedAsk\(boxes, viewTop\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has pinnedAsk');
  const pinnedAsk = new Function(m[0] + '\nreturn pinnedAsk;')();
  const asks = [{ top: -400, bottom: -350 }, { top: -120, bottom: -60 }, { top: 300, bottom: 340 }];
  assert.equal(pinnedAsk(asks, 0), 1, 'the newest message above the view, not the one still on screen');
  assert.equal(pinnedAsk(asks, -380), -1, 'nothing pinned while every message is in or below the view');
  assert.equal(pinnedAsk([{ top: -40, bottom: 20 }], 0), -1, 'a message cut at the top is still in view');
  assert.equal(pinnedAsk([], 0), -1);
  // the chat panel calls it on its log
  assert.match(src, /jumpToBottom\(L\);\n\s*pinLastAsk\(L\);/);
  // a newer message hidden under the pin counts as scrolled out, and the pin stays two lines high
  assert.match(src, /L\.getBoundingClientRect\(\)\.top \+ \(b\.hidden \? 0 : b\.offsetHeight\) \+ 4\)/);
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.match(css, /\.pinask \{[^}]*max-height:/);
  assert.match(css, /\.pinask > span \{[^}]*-webkit-line-clamp:2/);
});

test('the page: the chat keeps the line you read when its box changes size', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function firstInView\(items, viewTop, rect\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has firstInView');
  const firstInView = new Function(m[0] + '\nreturn firstInView;')();
  const id = (b) => b;
  const items = [{ top: -400, bottom: -350 }, { top: -340, bottom: 20 }, { top: 30, bottom: 90 }];
  assert.equal(firstInView(items, 0, id), 1, 'a message cut at the top of the view is the one being read');
  assert.equal(firstInView(items, 25, id), 2);
  assert.equal(firstInView(items, 100, id), -1, 'nothing when every item is above the view');
  assert.equal(firstInView([], 0, id), -1);
  // the chat panel calls it on its log, and a resize scrolls back to the remembered place (or to the end)
  assert.match(src, /pinLastAsk\(L\);\n\s*keepReadingPlace\(L\);/);
  const keep = src.match(/^function keepReadingPlace\(L\) \{[\s\S]*?\n\}$/m);
  assert.ok(keep, 'app.js has keepReadingPlace');
  assert.match(keep[0], /new ResizeObserver\([\s\S]*?if \(place\.end\) L\.scrollTop = L\.scrollHeight;/);
  assert.match(keep[0], /L\.scrollTop \+= rect\(place\.el\)\.top - rect\(L\)\.top - place\.off;/);
});

test('the page: renderChecklist paints only the newest answer and never a removed group, in the right area or the drawer', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = `
    let state = [], checkGroup = null, sel = false, ckGen = 0, ckBusy = 0, ckPending = '', selected = null, boardOn = false, drawerOpen = false;
    const CK_DRAWER = '☑ checklist';
    const ckmain = { classList: { contains: (c) => c === 'ckmain' } };
    const els = {
      detail: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: () => [] },
      logbody: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: () => [] },
      logpane: { classList: { contains: () => drawerOpen } }, logtitle: { get textContent() { return CK_DRAWER; } },
      ckEdit: { addEventListener() {} },
      ckTrusted: { value: '', addEventListener() {} }, ckTrustedSave: { addEventListener() {} },
    };
    const byId = (id) => els[id];
    const selectionIn = () => sel;
    const esc = (x) => String(x);
    ${pick(/^const ckDrawer = .*$/m)}
    ${pick(/^const ckGroups = .*$/m)}
    ${pick(/^const ckPick = .*$/m)}
    ${pick(/^let ckChat = .*$/m)}
    const checklistHtml = (d) => 'G:' + d.group + '/' + d.n;
    const paintCkChats = () => {};   // the chat tabs: the chat-tabs test covers them
    const bindJumpCard = () => {};
    const bindSprintBox = () => {};
    // the conductor chat beside the checklist (a wide screen: matchMedia says no)
    const synced = [];
    const syncChat = (p) => synced.push(p);
    let narrow = false;
    const window = { matchMedia: () => ({ matches: narrow }) };
    const matchMedia = window.matchMedia;
    let pageNow = 'dashboard';
    const post = async () => ({});
    const calls = [];
    const fetch = (url) => new Promise((res) => calls.push({ url, answer: (n) => res({ ok: true, status: 200,
      text: async () => JSON.stringify({ group: decodeURIComponent(url.split('group=')[1]), n }) }),
      fail: () => res({ ok: false, status: 502, text: async () => JSON.stringify({ error: 'boom' }) }) }));
    ${pick(/^const LEAD_SLUG = .*$/m)}
    ${pick(/^async function renderChecklist\(byUser\) \{[\s\S]*?\n\}$/m)}
    return { renderChecklist, calls, els, synced,
      set(o) { if ('groups' in o) state = o.groups.map((g, i) => ({ name: 'p' + i, group: g }));
        if ('pick' in o) checkGroup = o.pick; if ('sel' in o) sel = o.sel; if ('selected' in o) selected = o.selected;
        if ('drawer' in o) drawerOpen = o.drawer; if ('narrow' in o) narrow = o.narrow; if ('page' in o) pageNow = o.page;
        } };`;
  const t = new Function(body)();
  const shown = (el = t.els.detail) => el.innerHTML.replace(/^<div class="ckmain">|<\/div>$/g, '');
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

  // no group: nothing to fetch (renderEmptyDetail shows how to make one)
  await t.renderChecklist(true);
  assert.equal(t.calls.length, 0);
  assert.equal(t.els.detail.innerHTML, '');

  // an older answer never paints over a newer one (A, then B; B answers first)
  t.set({ groups: ['a', 'b'], pick: 'a' });
  const p1 = t.renderChecklist(true);
  t.set({ pick: 'b' });
  const p2 = t.renderChecklist(true);
  t.calls[1].answer(1); await flush();
  assert.equal(shown(), 'G:b/1');
  t.calls[0].answer(1); await Promise.all([p1, p2]);
  assert.equal(shown(), 'G:b/1', 'the older answer for a is dropped');

  // a refresh tick waits for a request on its way that asks for the same groups and pick
  const p3 = t.renderChecklist(true);
  const n = t.calls.length;
  await t.renderChecklist();
  assert.equal(t.calls.length, n, 'no second request while the same one is on its way');
  t.calls[n - 1].answer(2); await p3;
  assert.equal(shown(), 'G:b/2');

  // the picked group is removed while its answer is on its way: the old answer never paints
  const p4 = t.renderChecklist(true);
  const old = t.calls[t.calls.length - 1];
  t.set({ groups: ['a'] });
  const p5 = t.renderChecklist();
  assert.equal(t.calls.length, n + 2, 'the tick starts a request for the remaining group');
  old.answer(3); await flush();
  assert.equal(shown(), 'G:b/2', 'the answer for the removed group b does not paint');
  t.calls[t.calls.length - 1].answer(4); await Promise.all([p4, p5]);
  assert.equal(shown(), 'G:a/4');
  // the right area shows the conductor chat of the picked group beside the checklist
  assert.deepEqual(t.synced.at(-1), { key: 'group:a/conductor', group: 'a', slug: 'conductor' });
  // a screen of 600 px or less, and the Insights page: no conductor chat (null closes the panel)
  for (const o of [{ narrow: true }, { page: 'insights' }]) {
    t.set(o);
    const pn = t.renderChecklist(true);
    t.calls[t.calls.length - 1].answer(4); await pn;
    assert.equal(t.synced.at(-1), null, JSON.stringify(o));
    t.set({ narrow: false, page: 'dashboard' });
  }
  const pw = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(4); await pw;
  assert.deepEqual(t.synced.at(-1), { key: 'group:a/conductor', group: 'a', slug: 'conductor' }, 'a wide screen shows it again');

  // a refresh tick never paints over a text selection; a call by the owner does
  t.set({ sel: true });
  const tick = t.renderChecklist();
  t.calls[t.calls.length - 1].answer(5); await tick;
  assert.equal(shown(), 'G:a/4', 'tick held by the selection');
  const own = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(6); await own;
  assert.equal(shown(), 'G:a/6', 'the owner’s call paints over the selection');
  t.set({ sel: false });


  // a plan opened while the answer is on its way: the answer does not paint over the plan
  const p6 = t.renderChecklist(true);
  t.set({ selected: 'p0/x' });
  t.calls[t.calls.length - 1].answer(7); await p6;
  assert.equal(shown(), 'G:a/6');
  const before = t.calls.length;
  await t.renderChecklist(true);
  assert.equal(t.calls.length, before, 'no request while a plan is open');
  t.set({ selected: null });

  // a narrow screen: the drawer shows the checklist and gets the paint, the right area stays as it is
  t.set({ drawer: true });
  const syncs = t.synced.length;
  const p7 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(8); await p7;
  assert.equal(shown(t.els.logbody), 'G:a/8');
  assert.equal(shown(), 'G:a/6');
  assert.equal(t.synced.length, syncs, 'the drawer shows no conductor chat');
});

test('the page: a value in an attribute is escaped with escA(), so a quote in a project name or a tag cannot end it', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  // the renderer lives in page/js/, so each module of the page is scanned too
  const files = [['app.js', path.join(dir, 'app.js')],
    ...readdirSync(path.join(dir, 'js')).filter((f) => f.endsWith('.js')).map((f) => ['js/' + f, path.join(dir, 'js', f)])];
  // esc() keeps the quote: name="' + esc(x) + '" breaks when x has a "
  const bad = files.flatMap(([name, file]) => readFileSync(file, 'utf8').split('\n').map((l, i) => [name + ':' + (i + 1), l]))
    .filter(([, l]) => /\s[\w-]+="' \+ esc\(|="\$\{esc\(/.test(l));
  assert.deepEqual(bad.map(([n]) => n), []);
});

test('the page: a bare #123 in the conductor chat links to the repo named before it, and a lead chat to its project', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const WEB = 'https://github.com/example/acme-web/issues/', API = 'https://github.com/example/acme-api/issues/';
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  try {
    const t = new Function('state', 'plans', 'wts', 'inline', 'mdState', [
      "const projLook = (n) => ({ short: n.replace('acme-', '') });", pick(/^function repoNames\([\s\S]*?\n\}$/m),
      pick(/^function planIssues\([\s\S]*?\n\}$/m), pick(/^function chatIssues\(p\) \{[\s\S]*?\n\}$/m),
      'return { inline, chatIssues, planIssues, set: (v) => { mdState.issues = v; } };'].join('\n'))(
      [{ name: 'acme-web', group: 'acme', issuesUrl: WEB }, { name: 'acme-api', group: 'acme', issuesUrl: API }, { name: 'solo', group: 'one', issuesUrl: 'https://github.com/example/solo/issues/' }],
      [{ project: 'acme-api', pr: { number: 77, url: 'https://github.com/example/acme-api/pull/77' } }], [], mdM.inline, mdM.mdState);
    const link = (u, n) => '<a href="' + u + n + '" target="_blank">#' + n + '</a>';
    t.set(t.chatIssues({ group: 'acme' }));
    assert.equal(t.inline('Web #1035 (item 3) and #1027 (item 9).'), 'Web ' + link(WEB, 1035) + ' (item 3) and ' + link(WEB, 1027) + ' (item 9).');
    assert.equal(t.inline('Api #336 (item 2) and #338.'), 'Api ' + link(API, 336) + ' (item 2) and ' + link(API, 338) + '.');
    assert.equal(t.inline('acme-web #5, then api #6'), 'acme-web ' + link(WEB, 5) + ', then api ' + link(API, 6), 'the last name before the number wins');
    assert.equal(t.inline('see #77'), 'see <a href="https://github.com/example/acme-api/pull/77" target="_blank">#77</a>', 'no name: the one local PR with that number');
    assert.equal(t.inline('see #12'), 'see #12', 'no name and no local PR: no guessed link');
    assert.equal(t.inline('webhook #12'), 'webhook #12', 'a name inside another word does not count');
    // a kept link still shows its text to the name search: a name in a link text or a bare address counts
    assert.equal(t.inline('[acme-web PR](https://example.test/a) and #8'),
      '<a href="https://example.test/a" target="_blank">acme-web PR</a> and ' + link(WEB, 8), 'a name in a link text counts');
    assert.equal(t.inline('https://github.com/example/acme-web/pull/5 and #9'),
      '<a href="https://github.com/example/acme-web/pull/5" target="_blank">https://github.com/example/acme-web/pull/5</a> and ' + link(WEB, 9),
      'a name in a bare address counts');
    assert.equal(t.chatIssues({ group: 'one' })(4, 'x'), 'https://github.com/example/solo/issues/4', 'a group with one repo needs no name');
    assert.equal(t.chatIssues({ lead: 'acme-api', slug: 'lead' })(4, 'see '), API + 4, 'a lead chat uses its project');
    assert.equal(t.chatIssues({ issuesUrl: WEB }), WEB, 'a plan chat uses its own repo');
    assert.equal(t.chatIssues({ group: 'none' }), '', 'a group with no repo: no links');
    assert.match(src, /function chatItemHtml\(it, c\) \{\n  const keep = mdState\.issues; mdState\.issues = chatIssues\(c && c\.p\);/, 'chat items use the chat\'s repos, not the open plan\'s');
  } finally { mdM.mdState.issues = ''; mdM.mdState.prImg = null; }
});

test('the page: a bare #123 in a plan links to the sibling repo named directly before it, else to the plan\'s own repo', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const WEB = 'https://github.com/example/acme-solver-web/issues/', API = 'https://github.com/example/acme-solver-api/issues/';
  const SOLO = 'https://github.com/example/solo/issues/';
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  try {
    const t = new Function('state', 'plans', 'wts', 'inline', 'mdState', [
      // the real short tags are not the last name part: "ac-web" of acme-solver-web
      "const projLook = (n) => ({ short: n.replace('acme-solver-', 'ac-') });", pick(/^function repoNames\([\s\S]*?\n\}$/m),
      pick(/^function planIssues\([\s\S]*?\n\}$/m), pick(/^function chatIssues\(p\) \{[\s\S]*?\n\}$/m),
      'return { inline, chatIssues, planIssues, set: (v) => { mdState.issues = v; } };'].join('\n'))(
      [{ name: 'acme-solver-web', group: 'acme', issuesUrl: WEB }, { name: 'acme-solver-api', group: 'acme', issuesUrl: API },
        { name: 'acme-old-web', group: 'acme2', issuesUrl: SOLO }, { name: 'solo', issuesUrl: SOLO }], [], [], mdM.inline, mdM.mdState);
    const link = (u, n) => '<a href="' + u + n + '" target="_blank">#' + n + '</a>';
    t.set(t.planIssues('acme-solver-api', API));
    assert.equal(t.inline('key findings in 8D D4 (web #516, plan 1 of 4)'), 'key findings in 8D D4 (web ' + link(WEB, 516) + ', plan 1 of 4)', 'the last name part counts');
    assert.equal(t.inline('Web: #7 and ac-web #8'), 'Web: ' + link(WEB, 7) + ' and ac-web ' + link(WEB, 8), 'a colon between, and the short tag');
    assert.equal(t.inline('acme-solver-web #9'), 'acme-solver-web ' + link(WEB, 9), 'the project name');
    assert.equal(t.inline('web #5, then #6'), 'web ' + link(WEB, 5) + ', then ' + link(API, 6), 'a name further back does not count');
    assert.equal(t.inline('see #4, webhook #3'), 'see ' + link(API, 4) + ', webhook ' + link(API, 3), 'no name, or a name inside a word: the own repo');
    assert.equal(t.planIssues('solo', SOLO), SOLO, 'a project with no group keeps its own address');
    assert.equal(t.chatIssues({ project: 'acme-solver-api', issuesUrl: API })(2, 'web '), WEB + 2, 'a plan chat names a sibling the same way');
    t.set(t.chatIssues({ group: 'acme' }));
    assert.equal(t.inline('Web #1035 and Api #336'), 'Web ' + link(WEB, 1035) + ' and Api ' + link(API, 336), 'the conductor knows the last name part too');
    for (const re of [/mdState\.issues = planIssues\(p\.project, p\.issuesUrl\);\n  let tab = prTab/, /mdState\.issues = planIssues\(p\.project, p\.issuesUrl\);\n  const title = inline\(p\.title\);/])
      assert.match(src, re, 'the plan panel and the board cards use planIssues()');
  } finally { mdM.mdState.issues = ''; mdM.mdState.prImg = null; }
});

// the PR body functions of the page, cut out and run with a fake localStorage and the renderer module
const prPage = (store = {}) => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [TEXT_SRC.BT, TEXT_SRC.esc,
    pick(/^function splitPrBody\(body\) \{[\s\S]*?\n\}$/m),
    pageBlock(src, '// --- pr body sections ---', '// --- end pr body sections ---')].join('\n');
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  return new Function('localStorage', 'inline', 'md', 'prImgSrc', 'mdState', body + '\nreturn { inline, md, prImgSrc, splitPrBody, prSections, checksTone, prTaskRender, prBodyHtml, prLabelNotes,' +
    ' prSecIsOpen, savePrSec, secs: () => prSecOpen, setPr: (v) => { mdState.prImg = v; }, setIssues: (v) => { mdState.issues = v; } };')(
    ls, mdM.inline, mdM.md, mdM.prImgSrc, mdM.mdState);
};
const PR_ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001';
const PR_ASSET = 'https://github.com/user-attachments/assets/' + PR_ID;
const FENCE3 = '`'.repeat(3);
// a body in the evidence-first order (made-up text)
const NEW_PR_BODY = [
  '## Summary', 'Adds a status filter to the list of acme/web.', '',
  '## Screens', '### 1. The list filters by status (#31)', '**Before:**', '![Before: the list has no filter](' + PR_ASSET + ')', '',
  '<!-- decision-sheet:start v1 -->', '## Needs you', 'Needs you: none.', '<!-- decision-sheet:end -->', '',
  '## Findings', 'None', '',
  '## Architecture', FENCE3 + 'text', 'apps/web/ (changed)', '## not a heading', FENCE3, '',
  '## After merge', 'Ask ana-po to check the list.', '',
  'Checks: 1 failed: unit tests', '',
  '<details>', '<summary>Checks and details</summary>', '',
  '### Plan', '`.plans/done/20261201-090000-invoice-filter.md`', '',
  '<!-- decision-sheet:start v1 part=2 -->', '## Decided by policy', '- [x] 1. Decided in the plan: filter resets on page change.',
  '<!-- decision-sheet:end -->', '', '</details>',
].join('\n');

test('the page: prSections splits the evidence-first body, and an older body keeps the old layout', () => {
  const t = prPage();
  const items = t.prSections(NEW_PR_BODY);
  const real = items.filter((i) => i.kind !== 'text');
  assert.deepEqual(real.map((i) => i.kind), ['sec', 'sec', 'sec', 'sec', 'sec', 'sec', 'checks', 'fold']);
  assert.deepEqual(real.filter((i) => i.kind === 'sec').map((i) => i.title), ['Summary', 'Screens', 'Needs you', 'Findings', 'Architecture', 'After merge']);
  assert.deepEqual(real.filter((i) => i.dec).map((i) => i.title), ['Needs you']);
  const fold = real.find((i) => i.kind === 'fold');
  assert.equal(fold.title, 'Checks and details');
  assert.doesNotMatch(fold.src, /<details|<summary|<\/details>/);
  assert.match(fold.src, /## Decided by policy/);
  assert.match(real[4].src, /## not a heading/);
  for (const s of real.filter((i) => i.kind === 'sec')) assert.ok(!s.src.includes('## ' + s.title), s.title);
  assert.equal(real[6].text, 'Checks: 1 failed: unit tests');
  // a section after the fold is one more section
  const more = t.prSections(NEW_PR_BODY + '\n\n## Defects in other repos\n- D1 open.').filter((i) => i.kind !== 'text');
  assert.deepEqual(more.map((i) => i.kind).slice(-2), ['fold', 'sec']);
  assert.equal(more.at(-1).title, 'Defects in other repos');
  // CRLF line ends give the same parts
  const crlf = t.prSections(NEW_PR_BODY.replace(/\n/g, '\r\n'));
  assert.deepEqual(crlf.map((i) => [i.kind, i.title]), items.map((i) => [i.kind, i.title]));
  // older bodies: null, and splitPrBody still finds the decision box
  const old = ['## Summary', 'x', '## Plan', 'p', '## Verification', 'v', '## Browser test', 'b', '',
    '<!-- decision-sheet:start v1 -->', '## Your decisions', '- [ ] 1. Ok?', '<!-- decision-sheet:end -->', '## Open points', 'none'].join('\n');
  assert.equal(t.prSections(old), null);
  assert.ok(t.splitPrBody(old).dec.startsWith('<!-- decision-sheet:start v1 -->\n## Your decisions'));
  assert.equal(t.prSections('## Summary\n' + FENCE3 + '\n<details>\n<summary>Checks and details</summary>\n</details>\n' + FENCE3), null);
});

test('the page: prSections keeps indented fences and survives broken <details> tags', () => {
  const t = prPage();
  const fenced = NEW_PR_BODY.replace('## After merge', '  ' + FENCE3 + '\n## not a heading\n- [ ] 9. inside\n  ' + FENCE3 + '\n\n## After merge');
  const items = t.prSections(fenced).filter((i) => i.kind === 'sec');
  assert.equal(items.length, 6);
  const r = t.prTaskRender(true);
  t.prBodyHtml(t.prSections(fenced), r.render, (x, def) => def);
  assert.equal(r.count(), 1, 'the fenced box is code');
  // an opener with no match is text; the sections after it still split
  const broken = t.prSections('## Summary\nx\n<details>\n<summary>Old</summary>\n## Findings\nf\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>');
  const kinds = broken.map((i) => i.kind + ':' + (i.title || ''));
  assert.ok(kinds.includes('sec:Findings'), kinds.join(','));
  assert.ok(kinds.includes('fold:Checks and details'), kinds.join(','));
  // a stray </details> before the first heading is text, and the later fold still parses
  const stray = t.prSections('</details>\n## Summary\nx\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>');
  assert.equal(stray[0].kind, 'text');
  assert.match(stray[0].src, /<\/details>/);
  assert.equal(stray.at(-1).kind, 'fold');
  // a multi-line HTML comment never splits: its heading, Checks: line, fold and box stay hidden, as taskLines() skips them
  const hidden = ['## Summary', 'x', '<!--', '## Notes for reviewers', '- [ ] 9. hidden', 'Checks: all passed',
    '<details>', '<summary>Old</summary>', '</details>', '-->', '## Findings', '- [ ] 0. shown', 'Checks: all passed',
    '<details>', '<summary>Checks and details</summary>', '', 'z', '</details>'].join('\n');
  const parts = t.prSections(hidden);
  assert.deepEqual(parts.map((i) => i.kind + ':' + (i.title || '')), ['sec:Summary', 'sec:Findings', 'checks:', 'fold:Checks and details']);
  assert.match(parts[0].src, /Notes for reviewers/);
  const hr = t.prTaskRender(true);
  const out = t.prBodyHtml(parts, hr.render, (x, def) => true);
  assert.equal(hr.count(), 1, 'the box in the comment is not drawn');
  assert.doesNotMatch(out, /Notes for reviewers|hidden|&lt;!--/);
  assert.equal(t.prSections('## Summary\n<!--\n<details>\n<summary>Checks and details</summary>\n</details>\n-->'), null,
    'a Checks and details block inside a comment is not the evidence-first body');
  // a heading line that opens a comment, and a line that closes one comment and opens the next, never split;
  // a one-line comment in a title or the Checks: line is hidden
  const tail = '\n<details>\n<summary>Checks and details</summary>\n\nz\n</details>';
  const opened = t.prSections('## Summary <!-- a\n## Hidden\n- [ ] 9. hidden\n--> x <!-- b\n## Hidden too\n-->\n## Findings <!-- c -->\nCheckS\nChecks: all passed <!-- d -->' + tail);
  assert.deepEqual(opened.map((i) => i.kind + ':' + (i.title || i.text || '')),
    ['text:', 'sec:Findings', 'checks:Checks: all passed', 'fold:Checks and details']);
  const or = t.prTaskRender(true);
  const oh = t.prBodyHtml(opened, or.render, () => true);
  assert.equal(or.count(), 0);
  assert.doesNotMatch(oh, /Hidden|&lt;!--/);
  assert.match(oh, /<h2[^>]*>Summary\s+x\s*</);
});

test('the page: a Needs you question keeps its indented "Why" fold in its section, and md draws it as a fold', () => {
  const t = prPage();
  const q = (n) => ['- [ ] ' + n + '. No rule: the run keeps D0 out. Keep it?', '', '  ✔ Tick = keep option A. Nothing else to do.', '',
    '  <details><summary>Why, with an example</summary>', '', '  **The facts.** Ana <img src=x onerror=alert(1)> opens D8.', '', '  1. Ana opens D8.', '', '  </details>', ''];
  const body = NEW_PR_BODY.replace('Needs you: none.', ['Status: 🔴 2 questions, then merge', '', 'Your path to merge:', '1. Answer the 2 questions below.', '',
    ...q(1), ...q(2)].join('\n'));
  const items = t.prSections(body);
  const need = items.find((i) => i.kind === 'sec' && i.title === 'Needs you');
  assert.ok(need && need.dec, 'Needs you is the decisions section');
  assert.equal((need.src.match(/^- \[ \]/gm) || []).length, 2, 'both questions stay in Needs you');
  assert.ok(!items.some((i) => i.kind === 'fold' && i.title === 'Why, with an example'), 'an indented fold is not a body fold');
  assert.ok(items.some((i) => i.kind === 'fold' && i.title === 'Checks and details'), 'the top-level fold still splits');
  const r = t.prTaskRender(true);
  const html = t.prBodyHtml(items, r.render, () => true);
  assert.equal(r.count(), 3, 'two questions and the policy box');
  assert.equal((html.match(/<details class="mdfold"><summary>Why, with an example<\/summary>/g) || []).length, 2);
  assert.equal((html.match(/<\/details>/g) || []).length, (html.match(/<details\b/g) || []).length, 'every fold is closed');
  assert.ok(!html.includes('<img src=x'), 'the text in a fold is still escaped');
  // md without breaks (chat text) keeps the tag as text; an unclosed fold is closed at the end
  assert.ok(!t.md('<details><summary>x</summary>\nhi').includes('<details'));
  assert.match(t.md('<details><summary>x</summary>\nhi', true), /<\/details>$/);
  // a stray </details> with no open fold stays text
  assert.ok(!t.md('</details>', true).includes('</details>'));
});

test('the page: an open "Why" fold of the PR text stays open after a repaint', async () => {
  // two folds with the same title get their own keys, so each one keeps its state
  assert.deepEqual(mdM.foldKeys(['Why', 'Why', 'More']), ['Why\n1', 'Why\n2', 'More\n1']);
  assert.deepEqual(mdM.foldKeys([]), []);
  // drawPr opens the remembered folds again and records each toggle
  const app = (await (await get('/app.js')).text());
  const draw = app.slice(app.indexOf('function drawPr('), app.indexOf('\n}\n', app.indexOf('function drawPr(')));
  assert.match(draw, /querySelectorAll\('details\.mdfold'\)/);
  assert.match(draw, /foldKeys\(/);
  assert.match(draw, /if \(prMdOpen\[key\]\) el\.open = true/);
  assert.match(draw, /prMdOpen\[key\] = el\.open/);
});

test('the page: checksTone colors the Checks: line', () => {
  const t = prPage();
  assert.equal(t.checksTone('Checks: all passed'), 'ok');
  assert.equal(t.checksTone('Checks: 5 passed, 1 skipped: Codex review'), 'warn');
  assert.equal(t.checksTone('Checks: 1 failed: unit tests'), 'bad');
  assert.equal(t.checksTone('Checks: 1 failed: unit tests; 1 skipped: Codex review'), 'bad');
  assert.equal(t.checksTone('Checks: unknown'), 'dim');
});

// the harnesses cut out one block each, so a name declared twice across the file passes them; the browser then runs no script at all
test('the page: app.js parses as a whole', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  // app.js and each section module of page/js/ (package.json "type": "module": node --check parses them as modules)
  const files = [path.join(dir, 'app.js'), ...readdirSync(path.join(dir, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, 'js', f))];
  assert.ok(files.length >= 2, 'app.js and at least one module of page/js/');
  for (const file of files) assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), file);
});

// ---- page modules: the page shell loads /app.js, and app.js imports the section modules of page/js/ ----
const PAGE_DIR = path.join(path.dirname(SCRIPT), 'page');

test('page modules: the page shell loads /app.js as a module and holds no script of its own', async () => {
  for (const p of ['/', '/insights', '/dashboard']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    const html = await r.text();
    assert.ok(html.includes('<script type="module" src="/app.js"></script>'), p + ' loads /app.js');
    assert.ok(!html.includes('<!--@JS-->') && !html.includes('<!--@CSS-->'), p + ': every mark is filled or gone');
    assert.ok(!html.includes('window.dashboard ='), p + ': the page script is not inline');
  }
});

test('page modules: /app.js is the filled page script, sent as JavaScript with no-cache', async () => {
  const r = await get('/app.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  const js = await r.text();
  assert.ok(js.includes('window.dashboard = {'));
  for (const mark of ["/*@BOOT*/''", '/*@RINGS*/{}', '/*@LEAD_SLUG*/', '/*@EVENTS_HEAD*/', '/*@CHAT_MODES*/[]']) assert.ok(!js.includes(mark), mark + ' is filled');
  assert.match(js, /const PAGE_BOOT = "\d+-\d+";/);
  // the chat modes are the list of server.mjs, not an empty or other list
  const src = /^const CHAT_MODES = (\[[^\]]*\]);$/m.exec(readFileSync(SCRIPT, 'utf8'));
  assert.ok(src, 'server.mjs has CHAT_MODES');
  const modes = JSON.parse(src[1].replace(/'/g, '"'));
  assert.ok(modes.length > 0);
  assert.ok(js.includes('const CHAT_MODES = ' + JSON.stringify(modes) + '.map('), 'app.js gets the chat modes of the server');
});

test('page modules: the ✕ close button of the side pane is bound with a listener that closes the log', () => {
  const html = readFileSync(path.join(PAGE_DIR, 'page.html'), 'utf8'), js = readFileSync(path.join(PAGE_DIR, 'app.js'), 'utf8');
  assert.match(html, /<div id="logpane"[\s\S]*<button id="logClose">✕ close<\/button>/, 'the side pane has the ✕ button with its id');
  assert.ok(js.includes("byId('logClose').addEventListener('click', () => closeLog());"), 'app.js binds it to closeLog()');
});

test('page modules: /js/insights-math.js is the file on disk, sent as JavaScript with no-cache', async () => {
  const r = await get('/js/insights-math.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.equal(await r.text(), readFileSync(path.join(PAGE_DIR, 'js', 'insights-math.js'), 'utf8'));
});

test('page modules: the markdown and text modules are served', async () => {
  for (const f of ['markdown.js', 'text.js']) {
    const r = await get('/js/' + f);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8', f);
    assert.equal(await r.text(), readFileSync(path.join(PAGE_DIR, 'js', f), 'utf8'), f + ' is the file on disk');
  }
  // app.js imports both, and the served markdown.js imports text.js relative to itself (/js/text.js)
  const app = await (await get('/app.js')).text();
  assert.ok(app.includes("from './js/text.js';") && app.includes("from './js/markdown.js';"), 'app.js imports both modules');
  const served = await (await get('/js/markdown.js')).text();
  assert.ok(served.includes("from './text.js';"), 'markdown.js imports ./text.js');
});

test('page modules: every relative import of app.js and of page/js/ is served', async () => {
  const mods = [['/app.js', path.join(PAGE_DIR, 'app.js')],
    ...readdirSync(path.join(PAGE_DIR, 'js')).filter((f) => f.endsWith('.js')).map((f) => ['/js/' + f, path.join(PAGE_DIR, 'js', f)])];
  let n = 0;
  for (const [url, file] of mods) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/\bfrom '(\.\.?\/[^']+)'/g)) {
      const target = new URL(spec, 'http://x' + url).pathname;
      assert.equal((await get(target)).status, 200, url + ' imports ' + spec + ' (' + target + ')');
      n++;
    }
  }
  assert.ok(n >= 1, 'app.js imports at least one module');
});

test('page modules: only the page files are served, only with GET, and never a path outside page/js/', async () => {
  assert.equal((await get('/js/nope.js')).status, 404);
  assert.equal((await get('/page.html')).status, 404);
  assert.equal((await rtSend('POST', '/app.js', '{}')).status, 404, 'a GET row');
  // fetch cleans up the path before it sends it; raw() sends it as written, and the server's URL parse steps up
  assert.equal(await raw('GET', '/js/../server.mjs', { Host: `127.0.0.1:${port}` }), 404);
  assert.equal(await raw('GET', '/js/%2e%2e/server.mjs', { Host: `127.0.0.1:${port}` }), 404);
  // the same-origin check of the page
  assert.equal(await raw('GET', '/app.js', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example' }), 403);
});

test('page modules: page.html and app.js have no inline on…= handler (a module function is not a global)', () => {
  const re = /[" ]on(click|input|change|keydown|keyup|submit|load|error|mouse[a-z]+|focus|blur)=/;
  for (const f of ['page.html', 'app.js']) assert.doesNotMatch(readFileSync(path.join(PAGE_DIR, f), 'utf8'), re, f);
});

test('docs media script calls no page function', () => {
  const text = readFileSync(path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'docs-media.mjs'), 'utf8');
  assert.ok(!text.includes('openLauncherSetup('), 'page functions are not globals of a module page');
  assert.ok(!text.includes('refresh('), 'page functions are not globals of a module page');
});

test('the page: a section puts each bold label on its own line and folds the other customer-note locales', () => {
  const t = prPage();
  const body = ['## Summary', 'Adds a status filter.', '', '**Developer note:** The filter reads `status`.', '',
    '**Customer note (en):** The list has a filter.', '', '**Customer note (de):** Die Liste hat einen Filter.', '',
    '**Customer note (hr):** Popis ima filtar.', '', 'Checks: all passed', '<details>', '<summary>Checks and details</summary>', '',
    '**Plan:** in the fold', '', '</details>'].join('\n');
  const h = t.prBodyHtml(t.prSections(body), t.prTaskRender(true).render, () => true);
  assert.match(h, /<p>Adds a status filter\.<\/p>/);
  assert.match(h, /<div class="prnote"><div class="prnote-k">Developer note<\/div><p>The filter reads <code>status<\/code>\.<\/p><\/div>/);
  assert.match(h, /<div class="prnote-k">Customer note \(en\)<\/div><p>The list has a filter\.<\/p><\/div>\n<details class="prlangs"><summary>Customer note in de, hr<\/summary>/);
  assert.equal((h.match(/class="prlangs"/g) || []).length, 1);
  assert.ok(h.indexOf('Customer note in de, hr') < h.indexOf('Die Liste') && h.indexOf('Die Liste') < h.indexOf('Popis ima'));
  // the "Checks and details" fold stays as it is
  assert.match(h, /<p><b>Plan:<\/b> in the fold<\/p>/);
  // one customer note: no fold
  assert.doesNotMatch(t.prLabelNotes('<p><b>Customer note (en):</b> x</p>'), /prlangs/);
});

test('the page: prBodyHtml opens the sections, folds the block, keeps the saved choice and numbers the boxes in body order', () => {
  const t = prPage();
  const items = t.prSections(NEW_PR_BODY);
  const html = (isOpen) => t.prBodyHtml(items, t.prTaskRender(true).render, isOpen);
  const h = html((x, def) => ({ Architecture: false })[x] ?? def);
  const secs = h.match(/<details class="prsec[^>]*>/g);
  assert.equal(secs.length, 6);
  assert.deepEqual(secs.filter((s) => !/ open>$/.test(s)), ['<details class="prsec" data-sec="Architecture">']);
  assert.match(h, /<details class="prfold" data-sec="Checks and details"><summary>/);
  assert.deepEqual(h.match(/<details class="prsec prdec[^>]*>/g), ['<details class="prsec prdec" data-sec="Needs you" open>']);
  assert.match(h, /<div class="prchecks bad">Checks: 1 failed: unit tests<\/div>/);
  const all = html((x, def) => def);
  assert.equal((all.match(/<details class="prsec[^>]* open>/g) || []).length, 6);
  assert.doesNotMatch(all, /class="prfold"[^>]* open/);
  // box numbers: comment box not counted, fenced box is code, the fold after the sections
  const body = ['<!-- - [ ] 0. hidden -->', '## Summary', 'x', '<!-- decision-sheet:start v1 -->', '## Needs you', '- [ ] 1. Ok?',
    '<!-- note', '- [ ] hidden', '--> - [ ] 1b. after the comment',
    '<!-- decision-sheet:end -->', '## Architecture', FENCE3, '- [ ] code', FENCE3, 'Checks: all passed', '<details>',
    '<summary>Checks and details</summary>', '', '- [x] 2. a', '- [ ] 3. b', '', '</details>'].join('\n');
  const r = t.prTaskRender(true);
  const out = t.prBodyHtml(t.prSections(body), r.render, (x, def) => true);
  assert.deepEqual([...out.matchAll(/data-task="(\d+)"/g)].map((m) => m[1]), ['0', '1', '2', '3']);
  assert.ok(out.indexOf('1. Ok?') < out.indexOf('1b. after') && out.indexOf('1b. after') < out.indexOf('2. a'));
  assert.ok(!out.includes('hidden'));
  assert.equal(r.count(), 4);
  // the server's own taskLines() (routes/github.mjs) counts the same boxes, on the lines that hold them
  const lines = body.split('\n');
  assert.deepEqual(taskLines(body).map((t) => lines[t.line].slice(t.at)), ['[ ] 1. Ok?', '[ ] 1b. after the comment', '[x] 2. a', '[ ] 3. b']);
});

test('the page: the saved section choice loads only a plain object and counts only own keys', () => {
  for (const bad of ['"x"', '[]', 'not json']) assert.deepEqual(prPage({ 'dash-pr-sections': bad }).secs(), {}, bad);
  const t = prPage({ 'dash-pr-sections': '{"constructor":false}' });
  assert.equal(t.prSecIsOpen('toString'), true, 'nothing saved: open');
  assert.equal(t.prSecIsOpen('constructor'), false);
  const store = {};
  const s = prPage(store);
  s.secs().Architecture = false;
  s.savePrSec();
  assert.equal(store['dash-pr-sections'], '{"Architecture":false}');
  assert.equal(prPage(store).prSecIsOpen('Architecture'), false);
});

test('the page: the conductor bar posts the validation rounds, and the chat tabs switch the chat beside the checklist', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = `
    let state = [{ name: 'acme-api', group: 'acme' }], checkGroup = 'acme', ckGen = 0, ckBusy = 0, ckPending = '', selected = null, boardOn = false;
    const CK_DRAWER = '☑ checklist';
    const ckmain = { classList: { contains: (c) => c === 'ckmain' } };
    // a button with no slot has no data-slot (the sprint's Open <project> lead, and the Conductor tab)
    const button = (lead, slot) => ({ dataset: slot ? { lead, slot } : { lead }, on: null, addEventListener(type, fn) { this.on = fn; } });
    const leadBtns = [], bodyBtns = [], saved = [];
    const localStorage = { setItem: (k, v) => saved.push([k, v]) };
    const rounds = { value: 'ask', on: null, addEventListener(type, fn) { this.on = fn; } };
    const fresh = { value: '200', on: null, addEventListener(type, fn) { this.on = fn; } };
    const boardBtn = { dataset: { board: 'example/1' }, on: null, addEventListener(type, fn) { this.on = fn; } };
    // the board form: each open keeps its group, its board and its save function
    const forms = [];
    const openBoardForm = (group, current, save) => forms.push({ group, current, save });
    const els = {
      detail: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: (sel) => (sel === '[data-lead]' ? bodyBtns : []) },
      // the conductor bar under the chat tabs: its rounds picker and its board button
      ckcond: { innerHTML: '', hidden: true, _h: null, querySelector: (sel) => (sel === '#ckRounds' ? rounds : sel === '#ckFresh' ? fresh : sel === '#ckBoard' ? boardBtn : null), querySelectorAll: () => [] },
      // the chat tabs above the chat: their buttons are the lead buttons
      ckchats: { innerHTML: '', hidden: true, _h: null, querySelectorAll: (sel) => (sel === '[data-lead]' ? leadBtns : []) },
      logpane: { classList: { contains: () => false } }, logtitle: { textContent: '' },
      ckEdit: { addEventListener() {} },
    };
    const byId = (id) => els[id];
    const selectionIn = () => false;
    const esc = (x) => String(x);
    ${pick(/^const ckDrawer = .*$/m)}
    ${pick(/^const ckGroups = .*$/m)}
    ${pick(/^const ckPick = .*$/m)}
    ${pick(/^let ckChat = .*$/m)}
    // each paint gives new buttons, as the real page does
    // the checklist has the sprint's Open acme-api lead button (no slot); the chat tabs: Conductor, slot lead, slot lead-2
    const checklistHtml = (d, chat) => { bodyBtns.length = 0; bodyBtns.push(button('acme-api')); return 'G' + (chat ? chat.project + '/' + chat.slug : ''); };
    const ckCondBarHtml = (K) => 'B';
    const ckFolds = new Map();
    const ckChatTabsHtml = (K, chat) => { leadBtns.length = 0; leadBtns.push(button(''), button('acme-api', 'lead'), button('acme-api', 'lead-2'));
      return 'T:' + (K.leads || []).length + ':' + (chat ? chat.project + '/' + chat.slug : ''); };
    ${pick(/^function paintCkChats\(K, pick, body\) \{[\s\S]*?\n\}$/m)}
    ${pick(/^function bindCkCond\(bar, pick, body\) \{[\s\S]*?\n\}$/m)}
    const bindJumpCard = () => {};
    const bindSprintBox = () => {};
    const synced = [];
    const syncChat = (p) => synced.push(p);
    const window = { matchMedia: () => ({ matches: false }) };
    const matchMedia = window.matchMedia;
    const pageNow = 'dashboard';
    const posts = [];
    // postAnswers: the next answers of post() (an Error is thrown); alerts throw unless catchAlerts is on
    const postAnswers = [], alerts = [];
    let catchAlerts = false;
    const post = async (url, data) => { posts.push([url, data]); const a = postAnswers.shift(); if (a instanceof Error) throw a; return a || {}; };
    const alert = (m) => { if (catchAlerts) return alerts.push(m); throw new Error('alert: ' + m); };
    const calls = [];
    // the lead slots of the next ledger answers; a test can drop one (setLeads)
    let leadsNow = [{ project: 'acme-api', lead: 'lead' }, { project: 'acme-api', lead: 'lead-2' }];
    const setLeads = (l) => { leadsNow = l; };
    const fetch = (url) => new Promise((res) => calls.push({ url, answer: () => res({ ok: true, status: 200,
      text: async () => JSON.stringify({ group: 'acme', conductor: { board: 'example/1', leads: leadsNow } }) }) }));
    ${pick(/^const LEAD_SLUG = .*$/m)}
    ${pick(/^async function renderChecklist\(byUser\) \{[\s\S]*?\n\}$/m)}
    return { renderChecklist, calls, synced, posts, leadBtns, bodyBtns, rounds, fresh, els, saved, boardBtn, forms, postAnswers, setLeads };`;
  const t = new Function(body)();
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
  const answerLast = async () => { await flush(); t.calls[t.calls.length - 1].answer(); await flush(); };

  const p = t.renderChecklist(true);
  await answerLast(); await p;
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' });
  assert.equal(t.els.ckchats.innerHTML, 'T:2:', 'the chat tabs show above the conductor chat');
  assert.equal(t.els.ckchats.hidden, false);
  // the acme-api lead tab: the lead chat shows beside the checklist, its tab is the current one, and the paint knows it
  t.leadBtns[1].on();
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' });
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">Gacme-api/lead</div>');
  assert.equal(t.els.ckchats.innerHTML, 'T:2:acme-api/lead');
  // the lead-2 tab: that slot's chat (plan 3f D6), and the paint key changes with the slot
  t.leadBtns[2].on();
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead-2', lead: 'acme-api', slug: 'lead-2' });
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">Gacme-api/lead-2</div>');
  // the shown slot leaves the ledger answer (lead-2 has no state and no chat any more): the conductor chat shows again
  t.setLeads([{ project: 'acme-api', lead: 'lead' }]);
  const gone = t.renderChecklist(true);
  await answerLast(); await gone;
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' }, 'a slot that is gone is not shown');
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">G</div>');
  t.setLeads([{ project: 'acme-api', lead: 'lead' }, { project: 'acme-api', lead: 'lead-2' }]);
  // the sprint's Open acme-api lead button has no data-slot: it opens slot lead
  t.bodyBtns[0].on();
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' });
  // the Conductor tab goes back
  t.leadBtns[0].on();
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' });
  // the rounds picker saves a number, and "ask" as null
  t.rounds.value = '2';
  await t.rounds.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', maxRounds: 2 }]);
  t.rounds.value = 'ask';
  await t.rounds.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', maxRounds: null }]);
  // the token limit field saves thousands as tokens; an empty field posts nothing
  t.fresh.value = '300';
  await t.fresh.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', freshAtTokens: 300000 }]);
  const n = t.posts.length;
  t.fresh.value = '';
  await t.fresh.on();
  assert.equal(t.posts.length, n, 'an empty field saves nothing');
  // the board button opens the board form with the group and the current board; opening it posts nothing
  const before = t.posts.length;
  t.boardBtn.on();
  assert.deepEqual([t.forms.at(-1).group, t.forms.at(-1).current], ['acme', 'example/1']);
  assert.equal(t.posts.length, before, 'opening the form changes nothing');
  // a save posts the board (or null) and gives ''; a refused save and a failed post give the text the form shows
  const save = t.forms.at(-1).save;
  assert.equal(await save('example/2'), '');
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', board: 'example/2' }]);
  assert.equal(await save(null), '');
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', board: null }]);
  t.postAnswers.push({ error: 'bad board' });
  assert.equal(await save('a/b/1'), 'bad board');
  t.postAnswers.push(new Error('offline'));
  assert.equal(await save('example/3'), 'Cannot save the board: offline');
  assert.equal(t.els.ckcond.innerHTML, 'B', 'the conductor bar shows under the chat tabs');
});

test('the page: chatWho, chatQs and chatMetaKey name a plan chat by project and a conductor chat by group', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const t = new Function([pick(/^const chatWho = .*$/m), pick(/^const chatQs = .*$/m), pick(/^const chatMetaKey = .*$/m), pick(/^const hasChat = .*$/m)].join('\n') +
    '\nreturn { chatWho, chatQs, chatMetaKey, hasChat };')();
  const plan = { project: 'demo', slug: 'a-b' }, cond = { group: 'acme', slug: 'conductor' };
  assert.deepEqual(t.chatWho(plan), { project: 'demo', slug: 'a-b' });
  assert.equal(t.chatQs(plan), 'project=demo&slug=a-b');
  assert.equal(t.chatMetaKey(plan), 'demo');
  assert.deepEqual(t.chatWho(cond), { group: 'acme', slug: 'conductor' });
  assert.equal(t.chatQs(cond), 'group=acme&slug=conductor');
  assert.equal(t.chatMetaKey(cond), 'group:acme');
  assert.equal(t.chatQs({ project: 'a&b c', slug: 'x y' }), 'project=a%26b%20c&slug=x%20y');
  assert.equal(t.chatQs({ group: 'g&h', slug: 'conductor' }), 'group=g%26h&slug=conductor');
  assert.equal(t.hasChat(cond), true, 'a conductor always has a chat: its first message starts it');
  assert.equal(t.hasChat({ project: 'demo', slug: 'x' }), false);
});

test('the page: chatWho, chatQs, chatMetaKey, chatNoPlan and hasChat name a lead chat by its project', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const t = new Function([pick(/^const chatWho = .*$/m), pick(/^const chatQs = .*$/m), pick(/^const chatMetaKey = .*$/m),
    pick(/^const hasChat = .*$/m), pick(/^const chatNoPlan = .*$/m)].join('\n') + '\nreturn { chatWho, chatQs, chatMetaKey, hasChat, chatNoPlan };')();
  const lead = { lead: 'acme-api', slug: 'lead' }, plan = { project: 'demo', slug: 'a-b' }, cond = { group: 'acme', slug: 'conductor' };
  assert.deepEqual(t.chatWho(lead), { lead: 'acme-api', slug: 'lead' });
  assert.equal(t.chatQs(lead), 'lead=acme-api&slug=lead');
  assert.equal(t.chatMetaKey(lead), 'lead:acme-api');
  assert.equal(t.chatNoPlan(lead), true);
  assert.equal(t.hasChat(lead), true, 'a lead chat always has a chat: its first message starts it');
  assert.equal(t.chatNoPlan(cond), true);
  assert.equal(t.chatNoPlan(plan), false);
  assert.deepEqual(t.chatWho(plan), { project: 'demo', slug: 'a-b' });
  assert.deepEqual(t.chatWho(cond), { group: 'acme', slug: 'conductor' });
});

test('the page: checklistHtml shows the owner ask, the lead chats, the rounds picker and the go list', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, pick(/^const escA = .*$/m),
    pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function checklistHtml\(d, ckChat\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'md', 'mdState', body + '\nreturn { checklistHtml, ckCondBarHtml };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.md, mdM.mdState);
  const base = (conductor) => ({ group: 'acme', projects: [{ name: 'acme-api' }, { name: 'acme-web' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, conductor });
  const on = { on: true, freshAtTokens: 200000, queued: 0, sending: 0, paused: false, live: false, busy: false, asks: false, context: null,
    maxRounds: null, ask: null, leads: [], go: [], rounds: { min: 1, max: 4 }, fresh: { min: 50000, max: 1000000 } };

  const a = t.checklistHtml(base({ ...on, ask: { at: new Date(2026, 11, 1, 9, 40).toISOString(), text: 'Push the plan <b>now</b>' } }));
  const you = a.indexOf('Needs you now'), asked = a.indexOf('The conductor asks you');
  assert.ok(you >= 0 && asked > you, 'the ask shows in Needs you now');
  assert.ok(!a.includes('<b>now</b>') && a.includes('&lt;b&gt;now&lt;/b&gt;'), 'the ask text is escaped');
  assert.ok(a.includes('<span class="ck-ask-at" title="since 09:40 · answer in the conductor chat">09:40</span>'), 'the time of the ask, with its help in the tooltip');
  assert.ok(a.includes('<button class="mini ck-wide" data-ck-reply="1">Reply in chat</button>'), 'Reply in chat, hidden on a narrow screen');
  const two = t.checklistHtml(base({ ...on, ask: { at: 'x', text: 'Push the plan.\ngit add -- .plans/a.md' } }));
  assert.ok(two.includes('Push the plan.<br>git add -- .plans/a.md'), 'the owner message keeps its lines');
  // a long message in one paragraph: its first item shows, the rest folds; each lettered item gets its own line
  const long = '4 Dec 09:32. (A) Please confirm sprint intec. ' + 'x'.repeat(150) + ' (B) Push three plans. ' + 'y'.repeat(150) + ' (C) Six PRs wait.';
  const lg = t.checklistHtml(base({ ...on, ask: { at: 'x', text: long } }));
  assert.ok(lg.includes('<div class="ck-ask-sum">4 Dec 09:32.</div>'), 'the first line is the summary');
  assert.ok(lg.includes('<details class="ck-ask-more" data-ckfold="ask"><summary>Show the whole message (4 lines)</summary>'));
  assert.ok(lg.includes('<br>(A) Please confirm sprint intec.') && lg.includes('<br>(B) Push three plans.') && lg.includes('<br>(C) Six PRs wait.'));
  assert.ok(lg.indexOf('ck-ask-more') < lg.indexOf('data-ck-reply'), 'Reply in chat sits beside the fold');

  const leads = [{ project: 'acme-api', lead: 'lead', live: true, busy: true, asks: true }, { project: 'acme-web', lead: 'lead', live: false, busy: false, asks: false }];
  const l = t.checklistHtml(base({ ...on, leads }));
  assert.ok(l.includes('acme-api lead asks you'), 'a lead that asks shows in Needs you now');
  assert.match(l, /<button class="mini ck-wide" data-lead="acme-api" data-slot="lead">Open<\/button>/);
  assert.ok(!/data-lead="[^"]*"/.test(l.replace(/<button class="mini ck-wide" data-lead="[^"]*"[^>]*>/g, '')), 'every lead button is hidden on a narrow screen');
  assert.ok(!l.includes('ck-lead-st') && !t.ckCondBarHtml({ ...on, leads }).includes('acme-web'), 'the lead states are only on the chat tabs');
  assert.ok(!t.checklistHtml(base({ ...on, leads }), { project: 'acme-api', slug: 'lead' }).includes('data-lead=""'), 'no Conductor button in the checklist: the Conductor tab goes back');
  const idle = t.checklistHtml(base({ ...on, leads: [{ project: 'acme-api', lead: 'lead', live: true, busy: false, asks: false }] }));
  assert.ok(!idle.includes('Needs you now'), 'an idle lead needs nothing');
  assert.ok(idle.includes('<div class="ck-box ck-calm">Nothing needs you now.</div>'));

  // plan 3f D6: the slot that asks has its own Needs-you-now card, and its Open button opens that slot
  const slots = [{ project: 'acme-web', lead: 'lead', live: true, busy: false, asks: false }, { project: 'acme-web', lead: 'lead-2', live: true, busy: true, asks: true }];
  const s2 = t.checklistHtml(base({ ...on, leads: slots }));
  assert.ok(s2.includes('<b>acme-web lead-2 asks you</b><button class="mini ck-wide" data-lead="acme-web" data-slot="lead-2">Open</button>'), 'the Needs-you-now card names the slot');
  assert.ok(!s2.includes('acme-web lead asks you'), 'slot lead does not ask');
  // an entry with no lead field (an older server) is slot lead
  assert.ok(t.checklistHtml(base({ ...on, leads: [{ project: 'acme-api', live: true, asks: true }] })).includes('<b>acme-api lead asks you</b><button class="mini ck-wide" data-lead="acme-api" data-slot="lead">Open</button>'));

  // the conductor bar above the conductor chat: rounds, the go list (the checklist has no conductor box)
  assert.ok(!t.checklistHtml(base(on)).includes('ckRounds'));
  assert.match(t.ckCondBarHtml({ ...on, maxRounds: 2 }), /<option value="2" selected>2<\/option>/);
  assert.match(t.ckCondBarHtml(on), /<select id="ckRounds"><option value="ask" selected>ask<\/option>/);
  const opts = (h) => [...h.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(opts(t.ckCondBarHtml(on)), ['ask', '1', '2', '3', '4']);
  assert.deepEqual(opts(t.ckCondBarHtml({ ...on, rounds: { min: 2, max: 3 } })), ['ask', '2', '3'], 'the range comes from the server');
  // the token limit field: thousands of tokens, its range from the server; no range, no field
  assert.ok(t.ckCondBarHtml({ ...on, freshAtTokens: 300000 }).includes('<input type="number" id="ckFresh" min="50" max="1000" step="10" value="300"'));
  assert.ok(!t.ckCondBarHtml({ ...on, fresh: undefined }).includes('ckFresh'));

  // the board line of the Settings (plan 3c-2): Change with a board, Set board without one, the value escaped
  assert.ok(t.ckCondBarHtml({ ...on, board: 'example/1' }).includes('<div class="ck-rounds">Board: example/1 <button class="mini" id="ckBoard" data-board="example/1">Change</button></div>'));
  // the extra trusted PO logins: Add with none, the list and Change with some, every value escaped
  assert.ok(t.ckCondBarHtml(on).includes('<span class="dim">No extra PO logins</span> <button class="mini" id="ckTrusted" data-trusted="">Add</button></div>'));
  assert.ok(t.ckCondBarHtml({ ...on, trusted: ['ana-po', 'bea-po'] }).includes('PO logins: ana-po, bea-po <button class="mini" id="ckTrusted" data-trusted="ana-po, bea-po">Change</button></div>'));
  const evilT = t.ckCondBarHtml({ ...on, trusted: ['<b>x</b>"'] });
  assert.ok(!evilT.includes('<b>x</b>') && evilT.includes('data-trusted="&lt;b&gt;x&lt;/b&gt;&quot;"'));
  assert.ok(t.ckCondBarHtml({ ...on, board: null }).includes('<span class="dim">No board</span> <button class="mini" id="ckBoard" data-board="">Set board</button>'));
  const xb = t.ckCondBarHtml({ ...on, board: '<b>x</b>' });
  assert.ok(xb.includes('Board: &lt;b&gt;x&lt;/b&gt;') && !xb.includes('<b>x</b>'), 'the board value is escaped');

  const g = t.ckCondBarHtml({ ...on, go: [{ project: 'acme-api', slug: '20261201-090000-language-support', at: 'x', decisions: ['D1 <i>one</i>', 'D2 two', '**D3** uses `x.md`'], held: null }] });
  assert.ok(g.includes('<strong>D3</strong> uses <code>x.md</code>') || g.includes('<b>D3</b> uses <code>x.md</code>'), 'a decision shows its Markdown: ' + g.slice(g.indexOf('D3') - 20, g.indexOf('D3') + 60));
  assert.ok(g.includes('<summary>Started by the conductor (1) · Settings</summary>') && g.includes('<span class="ppill">acme-api</span><span class="ck-yt" title="20261201-090000-language-support">20261201-090000-language-support</span>'));
  assert.ok(g.includes('<details><summary>3 decisions taken for you</summary>'));
  assert.ok(g.includes('starts at the next check'));
  assert.ok(g.includes('D1 &lt;i&gt;one&lt;/i&gt;') && g.includes('D2 two'));
  const held = t.ckCondBarHtml({ ...on, go: [{ project: 'acme-api', slug: 's', at: 'x', decisions: [], held: 'parked' }] });
  assert.ok(held.includes('held: parked') && !held.includes('starts at the next check'));
  assert.ok(!t.ckCondBarHtml(on).includes('ck-go') && t.ckCondBarHtml(on).includes('<summary>Settings</summary>'), 'no go plans, no go list');
});

test('the page: every chat request names its chat through chatWho, chatQs or chatMetaKey', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  // the three helpers themselves are the only place that builds the project form
  const rest = src.replace(/^const (chatWho|chatQs|chatMetaKey) = .*$/gm, '');
  assert.doesNotMatch(rest, /\/api\/chat[\w/]*\?project=/, 'a /api/chat URL builds project= by hand');
  assert.doesNotMatch(rest, /project: c\.p\.project|project: ch\.p\.project/, 'a chat body names the project by hand');
  assert.doesNotMatch(rest, /chatMetas\[[\w.]*\.project\]/, 'chatMetas is keyed by the project by hand');
});

test('the page: ckCondBarHtml shows the conductor bar with its state, its switch, its counts and its fold; the checklist has no conductor box', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, pick(/^const escA = .*$/m),
    'const md = (s) => inline(s);', pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^function checklistHtml\(d, ckChat\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, ckCondBarHtml };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
  const base = (conductor, group = 'acme') => ({ group, projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, ...(conductor ? { conductor } : {}) });
  const on = { on: true, freshAtTokens: 200000, queued: 2, sending: 0, paused: false, live: false, busy: false, asks: false, context: { used: 41000, max: 1000000 } };
  const h = t.ckCondBarHtml(on);
  assert.ok(h.startsWith('<div class="ck-cond-top"><span class="ck-cond-name"><i class="ckdot off" aria-hidden="true"></i><b>Conductor</b></span><span class="ck-cond-st">closed</span>'));
  assert.ok(t.ckCondBarHtml({ ...on, live: true, busy: true }).includes('<i class="ckdot busy" aria-hidden="true"></i><b>Conductor</b></span><span class="ck-cond-st">working</span>'), 'the state of the conductor chat');
  assert.match(h, /<input type="checkbox" id="ckCond" checked aria-label="Conductor on: it gets the events of this group and starts by itself"><i aria-hidden="true"><\/i>on<\/label>/);
  assert.ok(h.includes('2 events wait'));
  assert.ok(h.includes('title="41000/200000 tokens: the conductor starts a fresh chat at the limit">context 21%</span>'), 'the context in percent, the numbers in the tooltip');
  assert.ok(h.includes('<details class="ck-cond-more" data-ckfold="cond"><summary>Settings</summary><label class="ck-rounds" title="On: the lead chats run in the permission mode Auto'), 'the Auto mode switch folds away');
    assert.ok(h.includes('<input type="checkbox" id="ckLeadAuto"> Auto mode for lead chats</label>'), 'the lead Auto switch is in the fold, off by default');
  assert.ok(h.indexOf('id="ckRounds"') > h.indexOf('<summary>Settings</summary>') && h.indexOf('id="ckRounds"') < h.lastIndexOf('</details>'), 'the rounds picker folds away');
  assert.ok(!h.includes('paused —') && !h.includes('asks you'));
  assert.ok(t.ckCondBarHtml({ ...on, paused: true }).includes('paused — send the conductor a message to go on'));
  assert.ok(t.ckCondBarHtml({ ...on, asks: true }).includes('<span class="chip bad">asks you</span>'));
  assert.match(t.ckCondBarHtml({ ...on, on: false }), /<input type="checkbox" id="ckCond" aria-label="[^"]+"><i aria-hidden="true"><\/i>off<\/label>/);
  assert.equal(t.ckCondBarHtml(null), '', 'no conductor field, no bar');
  assert.ok(!t.checklistHtml(base(on)).includes('ckCond') && !t.checklistHtml(base(on)).includes('ck-cond'), 'the checklist has no conductor box');
  const x = t.checklistHtml(base(on, '<b>x</b>'));
  assert.ok(!x.includes('<b>x</b>') && x.includes('&lt;b&gt;x&lt;/b&gt;'));
});

test('the page: checklistHtml shows what needs you first, escapes every value, links tickets and PRs, and keeps mdState.issues', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, pick(/^const escA = .*$/m),
    'const seenIssues = [];',
    'const md = (s) => { seenIssues.push(mdState.issues); return "<div class=\\"md\\">" + inline(s) + "</div>"; };',
    pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();',
    pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick),
    pick(/^const LEAD_SLUG = .*$/m), pick(/^function checklistHtml\(d, ckChat\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, seen: () => seenIssues, cur: () => mdState.issues };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
  const OTHER = 'https://github.com/example/other/issues/';
  mdM.mdState.issues = OTHER;
  try {
  const goal = (over = {}) => ({
    group: 'acme-product',
    projects: [{ name: 'acme-api', short: '', color: '' }, { name: 'acme-web', short: '', color: '' }],
    ledger: { path: '~/.claude/pipeline-dashboard/groups/acme-product/ledger.md', exists: true,
      text: '# Ledger: acme-product\n\nGoals, holds and notes of this group. The dashboard computes the tickets, plans and PRs by itself.\n\n## Goals\n\n- Invoice export before 15 Dec, see #41\n\n## Holds\n\n## Notes\n', truncated: false },
    chain: { tickets: [{ key: 'example/acme-api#41', url: 'https://github.com/example/acme-api/issues/41', done: false, plans: [
      { project: 'acme-api', slug: '20261127-100000-invoice-export', title: 'Invoice export', step: 'needs-you',
        pr: { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' }, waits: null, archived: false },
      { project: 'acme-web', slug: '20261127-110000-invoice-screen', title: 'Fix #41', step: 'waiting', pr: null,
        waits: [{ text: 'acme-api PR #7 merged', met: false, error: null }], archived: false },
    ] }, { key: 'example/acme-api#52', url: 'https://github.com/example/acme-api/issues/52', done: false, plans: [
      { project: 'acme-api', slug: '20261127-100000-invoice-export', title: 'Invoice export', step: 'needs-you',
        pr: { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' }, waits: null, archived: false },
    ] }], untracked: [] },
    questions: { source: 'github-comments', items: [], errors: [], full: false, note: 'No PO questions on the tickets of this group yet.', trusted: [] },
    ...over,
  });
  const h = t.checklistHtml(goal());
  assert.ok(!h.includes('<select'), 'no group picker: the group bars in the sidebar pick the group');
  assert.ok(h.includes('<h2>☑ acme-product</h2>'));
  assert.ok(h.includes('acme-api · acme-web — updates every 5 s'));
  // "Needs you now" lists a plan in two tickets once, with its PR; a waiting plan is in no list (no Tickets box)
  const you = h.slice(h.indexOf('Needs you now'), h.indexOf('data-ckv="sprint"'));
  assert.equal(you.split('data-sopen="acme-api/20261127-100000-invoice-export"').length - 1, 1);
  assert.ok(you.includes('<a class="ck-pr" href="https://example.test/pull/7" target="_blank">PR #7 ↗</a>'));
  assert.ok(!h.includes('invoice-screen') && !h.includes('<h3>Tickets</h3>'), 'a waiting plan is not shown');
  assert.ok(!h.includes('No PO questions on the tickets of this group yet.'), 'no Questions box');
  assert.ok(!h.includes('None yet. Questions from agents'));
  assert.ok(h.includes('id="ckEdit"'));
  const poQuestions = () => {
  // the checklist has no Questions box: the PO answers go to the conductor as po-answer events, not to the owner's page
  const qi = (over) => ({ id: 's1-q1', plan: 's1', project: 'acme-web', kind: 'check-after-push', n: 1, text: 'Default sort of the new list.',
    options: ['A', 'B'], shipped: 'A', ticket: 'example/acme-web#31', ticketUrl: 'https://github.com/example/acme-web/issues/31',
    url: 'https://github.com/example/acme-web/issues/31#issuecomment-1', askedAt: '2026-12-01T10:00:00Z', state: 'open', answer: null, note: null, ...over });
  const qh = t.checklistHtml(goal({ questions: { source: 'github-comments', note: '', full: true, trusted: ['ana-po'], errors: [], items: [qi()] } }));
  assert.ok(!qh.includes('<h3>Questions') && !qh.includes('data-ckfold="questions"') && !qh.includes('Default sort of the new list.'), 'no Questions box');
  assert.ok(!qh.includes('id="ckTrusted"'), 'the PO logins are in the conductor settings, not in the checklist');
  };
  // the ledger shows the written goal under its heading; the template title, help line and empty sections are gone
  assert.ok(h.includes('Goals &amp; rules'));
  assert.ok(h.includes('Invoice export before 15 Dec'));
  assert.ok(!h.includes('Ledger: acme-product') && !h.includes('Goals, holds and notes of this group'));
  assert.ok(!h.includes('## Holds') && !h.includes('## Notes'));
  assert.ok(!h.includes('pipeline-dashboard/groups/acme-product/ledger.md<'), 'the file path is only in the ✎ Edit tooltip');
  // a bare #41 in the ledger or in a title is not linked to the issues of the plan that is open
  assert.deepEqual(t.seen(), ['']);
  assert.equal(t.cur(), OTHER);
  assert.ok(!h.includes(OTHER + '41'));
  // nothing waits for the owner: no "Needs you now" part
  assert.ok(!t.checklistHtml(goal({ chain: { tickets: [], untracked: [] } })).includes('Needs you now'));
  assert.match(t.checklistHtml(goal({ chain: { tickets: [], untracked: [] } })), /Nothing needs you now\./);

  const bad = '<img src=x onerror=alert(1)>';
  const q = 'https://github.com/x/y"onmouseover="a/issues/41';
  const x = t.checklistHtml(goal({ group: bad, projects: [{ name: bad }], chain: { tickets: [{ key: 'x/y#41', url: q, done: false, plans: [
    { project: 'acme-api', slug: 's1', title: bad, step: 'needs-you', pr: { number: 9, state: 'OPEN', url: q }, waits: null, archived: false },
  ] }], untracked: [] } }));
  assert.ok(!x.includes('<img'), 'markup is escaped');
  assert.ok(!x.includes('onmouseover="'), 'a " in a URL is &quot;');
  // the escaped values are still shown: the group name, the title and the PR URL
  const shownBad = '&lt;img src=x onerror=alert(1)&gt;';
  assert.ok(x.includes('<h2>☑ ' + shownBad + '</h2>'), 'the group name is shown, escaped');
  assert.ok(x.includes('data-sopen="acme-api/s1"') && x.split(shownBad).length > 2, 'the title is shown, escaped');
  assert.ok(x.includes('href="https://github.com/x/y&quot;onmouseover=&quot;a/issues/41" target="_blank">PR #9 ↗</a>'), 'the PR URL is kept, escaped');

  for (const ledger of [{ path: '~/x', exists: false, text: '', truncated: false },
    { path: '~/x', exists: true, text: '# Ledger: acme-product\n\nGoals, holds and notes of this group. x\n\n## Goals\n\n## Holds\n\n## Notes\n', truncated: false }])
    assert.match(t.checklistHtml(goal({ ledger })), /Nothing written yet\. ✎ Edit adds the goals/, 'a missing or empty ledger says how to start');
  const err = t.checklistHtml(goal({ ledger: { path: '~/x', exists: true, text: '', truncated: false, error: 'Cannot read the ledger: <EACCES>' } }));
  assert.ok(err.includes('Cannot read the ledger: &lt;EACCES&gt;'));
  assert.match(t.checklistHtml(goal({ ledger: { path: '~/x', exists: true, text: '## Goals\n\nA\n', truncated: true } })), /larger than 256 KB/);
  assert.equal(t.cur(), OTHER, 'mdState.issues is back after each call');
  // the Contracts jump box is at the end of the Now view, only when the answer has watched paths
  assert.ok(!h.includes('Contracts jump'), 'no contracts: no box');
  const j = t.checklistHtml(goal({ contracts: [{ project: 'acme-web', path: 'contracts', branch: 'main', pin: 'a'.repeat(40), tip: 'b'.repeat(40),
    state: 'now', recommended: [], drafts: [], blockers: [] }] }));
  assert.ok(j.indexOf('Needs you now') < j.indexOf('<h3>Contracts jump</h3>') && j.indexOf('<h3>Contracts jump</h3>') < j.indexOf('data-ckv="sprint"'));
  // needs-triage pipeline tickets: rows in "Needs you now", also when no plan needs the owner
  assert.ok(!h.includes('ck-triage'), 'no triage field: no triage row');
  const empty = { tickets: [], untracked: [] };
  const tr = t.checklistHtml(goal({ chain: empty, triage: {
    items: [{ project: 'acme-web', repo: 'acme/web', number: 89, title: '<b>Total</b> is null', url: 'https://github.com/acme/web/issues/89' }],
    errors: [{ project: 'acme-api', error: 'HTTP 502 <x>' }], full: true } }));
  const box = tr.slice(0, tr.indexOf('data-ckv="sprint"'));
  for (const s of ['Needs you now', 'ck-triage', '<b>Triage (1)</b>', 'href="https://github.com/acme/web/issues/89"', '>#89 ↗</a>',
    '&lt;b&gt;Total&lt;/b&gt; is null', 'acme-api: HTTP 502 &lt;x&gt;', 'A repo has more triage tickets: only its newest 100 are shown.'])
    assert.ok(box.includes(s), 'in the Now view: ' + s);
  assert.ok(!tr.includes('<b>Total</b>'), 'the issue title is escaped');
  assert.ok(!t.checklistHtml(goal({ chain: empty, triage: { items: [], errors: [], full: false } })).includes('Needs you now'),
    'no plan and no triage ticket: no box');
  // the PO questions run last: each render calls md() once, and the mdState.issues check above counts those calls
  poQuestions();
  // the error lines of the checklist and its siblings are red; the pill text is mixed with --fg for contrast
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.match(css, /\.ckv \.bad, #grperr, #boarderr, \.instable td\.bad, #mergedcard pre\.bad \{ color:var\(--bad\); \}/);
  assert.match(css, /\.ppill \{[^}]*color:color-mix\(in srgb, var\(--pc\) 55%, var\(--fg\)\);/);
  } finally { mdM.mdState.issues = ''; }
});

test('the page: jumpCardHtml shows each state, keeps the unticked boxes and escapes every value', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.BT, TEXT_SRC.esc, pick(/^const escA = .*$/m),
    pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m)].join('\n');
  const t = new Function('projPill', body + '\nreturn { jumpCardHtml };')((name) => '<span class="ppill">' + name + '</span>');
  const pin = 'a'.repeat(40), tip = 'b'.repeat(40);
  const card = (over) => ({ project: 'acme-web', path: 'contracts', branch: 'main', pin, tip, relation: 'behind', behind: true,
    upstream: 'acme-api', error: null, state: 'batch', recommended: [], drafts: [], blockers: [], ...over });
  const batch = card({ recommended: [{ number: 41, title: 'Add invoice fields', url: 'https://example.test/pull/41' },
    { number: 42, title: 'Rename total', url: 'https://example.test/pull/42' }], drafts: [{ number: 44, title: 'WIP', url: 'https://example.test/pull/44' }] });
  const h = t.jumpCardHtml([batch], new Set());
  assert.ok(h.includes('Contracts jump'));
  assert.ok(h.includes('Recommended: one jump after #41, #42 (#44 is a draft, left out)'));
  assert.equal((h.match(/data-jpr=/g) || []).length, 2);
  assert.equal((h.match(/ checked>/g) || []).length, 2);
  assert.equal((h.match(/data-jconfirm=/g) || []).length, 1);
  assert.ok(h.includes('aaaaaaa → bbbbbbb'));
  const off = t.jumpCardHtml([batch], new Set(['acme-web\ncontracts#42']));
  assert.match(off, /data-jpr="41" checked>/);
  assert.match(off, /data-jpr="42">/, 'the unticked #42 has no checked');
  const two = t.jumpCardHtml([card({ recommended: batch.recommended, drafts: [{ number: 44 }, { number: 45 }] })], new Set());
  assert.ok(two.includes('(#44, #45 are drafts, left out)'));
  const now = t.jumpCardHtml([card({ state: 'now' })], new Set());
  assert.ok(now.includes('Jump now to bbbbbbb'));
  assert.ok(now.includes('data-jconfirm'));
  // open drafts are named: "no open PR" would be wrong while they are open
  const nowDraft = t.jumpCardHtml([card({ state: 'now', drafts: [{ number: 44 }] })], new Set());
  assert.ok(nowDraft.includes('No open, non-draft PR upstream (#44 is a draft, left out). Jump now to bbbbbbb'), nowDraft);
  assert.ok(t.jumpCardHtml([card({ state: 'up-to-date', drafts: [{ number: 44 }, { number: 45 }] })], new Set())
    .includes('(#44, #45 are drafts, left out)'));
  const slug = '20261128-091500-contracts-jump-contracts';
  const blocked = t.jumpCardHtml([card({ state: 'blocked', blockers: [{ slug, archived: false, pr: null, pushed: false, push: 'git push origin main' }] })], new Set());
  assert.ok(blocked.includes('data-sopen="acme-web/' + slug + '"'));
  assert.ok(blocked.includes('not on origin yet ✗'));
  assert.ok(blocked.includes('git push origin main'));
  assert.ok(!blocked.includes('data-jconfirm'), 'no Confirm while a jump plan is on its way');
  const unread = t.jumpCardHtml([card({ state: 'blocked', blockers: [{ slug: null, error: 'HTTP 502' }] })], new Set());
  assert.ok(unread.includes('Cannot read the open PRs of this repo: HTTP 502'));
  assert.ok(!t.jumpCardHtml([card({ state: 'diverged' })], new Set()).includes('data-jconfirm'));
  const bad = '<img src=x onerror=alert(1)>';
  const e = t.jumpCardHtml([card({ state: 'error', error: bad })], new Set());
  assert.ok(!e.includes('<img') && e.includes('&lt;img src=x'));
  const tb = t.jumpCardHtml([card({ recommended: [{ number: 41, title: bad, url: 'https://example.test/pull/41' }] })], new Set());
  assert.ok(!tb.includes('<img') && tb.includes('&lt;img src=x'));
  assert.equal(t.jumpCardHtml([], new Set()), '');
  assert.equal(t.jumpCardHtml(undefined, new Set()), '');
});

// the sprint view parts of app.js that sprintBoxHtml() and checklistHtml() call, for the page harnesses
const ckSprintParts = (pick) => [
  pick(/^const ckFolds = .*$/m), pick(/^const ckOpenAttr = .*$/m), pick(/^const ckLeadState = .*$/m),
  pick(/^const CK_ASK_SHORT = .*$/m), pick(/^function ckAskLines\(text\) \{[\s\S]*?\n\}$/m), pick(/^function ckAskHtml\(text, since\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintConfirmHtml\(s\) \{[\s\S]*?\n\}$/m), "let ckYouTab = 'all';", "let ckView = 'now';", "let ckSprintPick = '';",
  pick(/^function sprintPillsHtml\(list, now, cur\) \{[\s\S]*?\n\}$/m),
  pick(/^const CK_SOON_MS = .*$/m), pick(/^function ckSpan\(ms\) \{[\s\S]*?\n\}$/m),
  pick(/^function ckWhen\(at, now\) \{[\s\S]*?\n\}$/m), pick(/^function sprintFacts\(s, now\) \{[\s\S]*?\n\}$/m), pick(/^const cpName = \(c, max = Infinity\) => \{[\s\S]*?\n\};$/m),
  pick(/^function sprintLineHtml\(s, now\) \{[\s\S]*?\n\}$/m), pick(/^const CK_STEP_RANK = .*$/m),
  pick(/^const CK_TK_BUCKETS = \[[\s\S]*?\n\];$/m), pick(/^const CK_STEP_BUCKET = .*$/m), pick(/^const ckSprintTab = .*$/m),
  'let state = [];', pick(/^function ticketUrl\(t, issuesUrl\) \{[\s\S]*?\n\}$/m), pick(/^function sprintRefHtml\(t\) \{[\s\S]*?\n\}$/m), pick(/^function sprintPlanning\(t\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNeed\(t\) \{[\s\S]*?\n\}$/m),   pick(/^function sprintBucket\(t\) \{[\s\S]*?\n\}$/m), pick(/^const CK_TK_STATE = \{[\s\S]*?\};$/m), pick(/^function sprintRowHtml\(t, n, now, next, live\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNext\(s, now, cond\) \{[\s\S]*?\n\}$/m), pick(/^function sprintNeedPlan\(t, i, need, cond\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintNextHtml\(s, now, cond\) \{[\s\S]*?\n\}$/m),
  pick(/^function ckPillsHtml\(items, cur, attr, extra, right\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintStatus\(s\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintDetailHtml\(s, now, nxI, next\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintBoxHtml\(list, now = Date\.now\(\), go = \[\], cond = null, pick = null\) \{[\s\S]*?\n\}$/m),
  pick(/^function sprintHistoryHtml\(list, now = Date\.now\(\)\) \{[\s\S]*?\n\}$/m),
  // the number texts of the history come from page/js/insights-math.js
  String(insM.insMin), String(insM.insTok), String(insM.insUsd),
  pick(/^function ckNowSprintHtml\(active, now, cond\) \{[\s\S]*?\n\}$/m), pick(/^function ckCondBarHtml\(K\) \{[\s\S]*?\n\}$/m),
].join('\n');
// a sprint of GET /api/ledger `sprints` (the Goal example of plan 3c)
const sprintItem = (over = {}) => ({
  name: 'lang-demo', path: '~/x/lang-demo.md', status: 'active', priority: 1, deadline: +new Date(2026, 11, 1, 18, 0), deadlineText: '2026-12-01 18:00', everythingElse: 'waits',
  goal: 'Language support demo',
  tickets: [
    { ref: '#41', label: 'Language support', projects: ['acme-api', 'acme-web'], done: true, alsoIn: [], plans: [{ project: 'acme-api', slug: 'a41', step: 'done', pr: null, archived: true }] },
    { ref: '#42', label: 'Language picker', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-api', slug: 'a42', step: 'needs-you', pr: null, archived: false }] },
    { ref: '#50', label: 'MUST bug', projects: [], done: false, alsoIn: [], plans: [] },
    { ref: '#51', label: 'MUST bug', projects: [], done: false, alsoIn: [], plans: [] },
  ],
  checkpoints: [
    { id: '2026-12-01 14:00 #41', at: +new Date(2026, 11, 1, 14, 0), text: 'by 2026-12-01 14:00: #41', refs: ['#41'], reached: false, missed: true, reachedAt: null, missedAt: new Date(2026, 11, 1, 14, 1).toISOString() },
    { id: 'deadline 2026-12-01 18:00', at: +new Date(2026, 11, 1, 18, 0), text: 'deadline 2026-12-01 18:00: all tickets', refs: ['#41', '#42', '#50', '#51'], reached: false, missed: false, reachedAt: null, missedAt: null },
  ],
  holds: ['Do not merge acme-web #41 before acme-api #41'], cut: 'If time runs out, #41 first', errors: [], done: false, others: [],
  ...over,
});
const sprintPage = () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, pick(/^const escA = .*$/m),
    'const md = (s) => inline(s);', pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function checklistHtml\(d, ckChat\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  return new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, ckFolds, sprintBoxHtml, sprintHistoryHtml, sprintLineHtml, sprintNextHtml, sprintStatus, sprintNeed, sprintBucket, sprintRowHtml, ckSprintTab, ckSpan, ckWhen, setYouTab: (k) => { ckYouTab = k; }, setPick: (v) => { ckSprintPick = v; }, setState: (v) => { state = v; } };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
};

test('the page: sprintShareText gives the sprint table as chat text, and the card has the copy buttons', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function sprintShareText\(d\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has sprintShareText');
  const share = new Function(m[0] + '\nreturn sprintShareText;')();
  const d = { title: 'Sprint lang-demo', sub: '1/2 done · 3 h left', head: ['#', 'Item', 'Ticket', 'Repo', 'Plan', 'State', 'Waits for'], rows: [
    { cells: ['1', 'Picker', '#41', '@acme-web', 'picker', '✓ done', ''], bucket: 'done', next: false },
    { cells: ['10', 'Login', '#42', '@acme-api', 'no plan: @acme-api', 'needs plan', 'a plan from the acme-api lead'], bucket: 'plan', next: true }] };
  assert.equal(share(d), ['Sprint lang-demo — 1/2 done · 3 h left', '1. #41 Picker @acme-web — ✓ done', '   Plan: picker',
    '👉 10. #42 Login @acme-api — needs plan', '   Plan: no plan: @acme-api', '   Waits for: a plan from the acme-api lead'].join('\n'));
  assert.equal(share({ ...d, sub: '', rows: [] }), 'Sprint lang-demo');
  assert.equal(share({ ...d, rows: [], status: 'The sprint needs 1 more run.' }), 'Sprint lang-demo — 1/2 done · 3 h left\nThe sprint needs 1 more run.\n');
  // the buttons sit above the table of an active sprint
  const h = sprintPage().sprintBoxHtml([sprintItem()], +new Date(2026, 11, 1, 15, 0));
  assert.ok(h.includes('<div class="ck-tt-tools"><button class="mini" data-sprint-copy="img"') && h.includes('data-sprint-copy="text"'));
  assert.ok(h.indexOf('data-sprint-copy') < h.indexOf('<table class="ck-tt">'));
});

test('the page: the Ticket cell of a sprint row links to the GitHub issue and shows only #n', () => {
  const t = sprintPage();
  t.setState([{ name: 'acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' }]);
  const tickets = [
    { ref: 'example/acme-api#41', label: 'Full ref', projects: ['acme-api'], done: false, alsoIn: [], plans: [] },
    { ref: '#42', label: 'Bare ref of a known repo', projects: ['acme-web'], done: false, alsoIn: [], plans: [] },
    { ref: '#50', label: 'Bare ref, no repo', projects: [], done: false, alsoIn: [], plans: [] },
  ];
  const h = t.sprintBoxHtml([sprintItem({ tickets, checkpoints: [] })], +new Date(2026, 11, 1, 15, 0));
  assert.ok(h.includes('<td class="ck-tk-ref"><a href="https://github.com/example/acme-api/issues/41" target="_blank" rel="noopener" title="example/acme-api#41">#41</a></td>'), 'a full ref links by its own repo');
  assert.ok(h.includes('<td class="ck-tk-ref"><a href="https://github.com/example/acme-web/issues/42" target="_blank" rel="noopener" title="#42">#42</a></td>'), 'a bare ref links by its project');
  assert.ok(h.includes('<td class="ck-tk-ref">#50</td>'), 'no address: plain text');
});

test('the page: an active sprint card has Pause; a paused one has Resume, its Next card, and End in the ⋯ menu', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  const h = t.sprintBoxHtml([sprintItem()], now);
  assert.ok(h.includes('<button class="mini" data-sprint-act="paused" data-sprint="lang-demo">⏸ Pause</button>'));
  const p = t.sprintBoxHtml([sprintItem({ status: 'paused' })], now);
  assert.ok(p.includes('<span class="chip warn">paused</span>'));
  assert.ok(!p.includes('data-sprint-act="paused"'), 'no Pause on a paused sprint');
  assert.ok(p.includes('<button class="mini primary" data-sprint-act="active" data-sprint="lang-demo">▶ Resume</button>'));
  assert.ok(p.includes('<div class="ck-nx-say">Paused: its plans do not start and the conductor gives it no new work.'), 'the Next card says what the pause does');
  assert.ok(p.includes('<table class="ck-tt">'), 'the ticket table stays');
  assert.ok(p.includes('data-sprint-act="ended" data-sprint="lang-demo">End sprint…</button>'));
  assert.equal(t.sprintBoxHtml([sprintItem({ status: 'ended' })], now), '', 'an ended sprint gets no card');
});

test('the page: sprintBoxHtml shows a sprint card: header, pills, progress, time line, Next card, ticket table, footer, escaped', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);   // after the missed 14:00 checkpoint, 3 h before the deadline
  const h = t.sprintBoxHtml([sprintItem()], now);
  // one sprint: no count and no state heading; an active sprint is an open fold
  assert.ok(h.startsWith('<div class="ck-sprints" id="ckSprints"><h3 class="ck-vh">Sprints</h3><details class="ck-box ck-sprint ck-spf" data-ckfold="sp:lang-demo" open><summary><div class="ck-sp-head">'), h.slice(0, 300));
  // the header: name with its status dot, status, priority and time left, the missed checkpoint, ✎ Edit and the ⋯ menu
  assert.ok(h.includes('<span class="ck-sp-name"><i class="ck-sdot ok" aria-hidden="true"></i>lang-demo</span><span class="chip ok">active</span><span class="ck-sp-meta">priority 1 · 3 h left</span>'));
  assert.ok(h.includes('<span class="ck-sp-meta bad">#41 missed</span>'));
  assert.ok(h.includes('data-sprint-act="open"'));
  assert.match(h, /<details class="ck-menu"><summary class="mini" title="More actions" aria-label="More actions for sprint lang-demo">⋯<\/summary><div class="ck-menu-pop"><button class="mini ck-danger" data-sprint-act="ended" data-sprint="lang-demo">End sprint…<\/button>/);
  assert.ok(!h.includes('data-sprint-act="active"'), 'no Confirm on an active sprint');
  assert.ok(!h.includes('data-sprint-act="discard"'), 'no Discard on an active sprint');
  // a proposed sprint: the ⋯ menu discards it instead of ending it
  const ph = t.sprintBoxHtml([sprintItem({ status: 'proposed' })], now);
  assert.ok(ph.includes('<div class="ck-menu-pop"><button class="mini ck-danger" data-sprint-act="discard" data-sprint="lang-demo">Discard proposal…</button></div>'));
  assert.ok(!ph.includes('data-sprint-act="ended"'), 'no End on a proposed sprint');
  // the pills: All and one per section that has tickets, with the done count on the right
  assert.ok(h.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-sprint-tab="all" data-sprint="lang-demo">All (4)</button>'));
  assert.ok(h.includes('data-sprint-tab="you" data-sprint="lang-demo">Needs you (1)</button>') && h.includes('data-sprint-tab="plan" data-sprint="lang-demo">Needs plan (2)</button>') &&
    h.includes('data-sprint-tab="done" data-sprint="lang-demo">Done (1)</button>') && !h.includes('data-sprint-tab="going"'), 'no pill for an empty section');
  assert.ok(h.includes('<span class="ck-pills-r">1/4 done · 1 in progress</span>'));
  // progress: 1 of 4 done (25 %), #42 has a plan that is not done (25 % in progress)
  assert.ok(h.includes('aria-valuemax="4" aria-valuenow="1"'));
  assert.ok(h.includes('<i class="ck-bar-done" style="width:25.0%"></i><i class="ck-bar-go" style="left:25.0%;width:25.0%"></i>'));
  // the time line: ✗ for the missed checkpoint, ○/◎/! for the ones ahead, and the now mark
  assert.ok(h.includes('<div class="ck-now"'));
  assert.ok(h.includes('<span class="ck-dot bad" aria-hidden="true">✗</span><span class="ck-mk-t" title="#41">#41 · 14:00</span><span class="ck-mk-s bad">missed 14:01</span>'));
  assert.ok(h.includes('<span class="ck-mk-t" title="#41, #42, #50, #51">deadline · 18:00</span><span class="ck-mk-s">in 3 h</span>'), 'the deadline is 3 h ahead: ◎, not "soon"');
  // a checkpoint of many tickets: short refs (#n), at most 3 and "+n", the full list in the title
  const refs = ['example/acme-web#1126', 'example/acme-web#519', 'example/acme-web#200', 'example/acme-web#129', '#7'];
  const many = t.sprintBoxHtml([sprintItem({ checkpoints: [{ ...sprintItem().checkpoints[0], refs }, sprintItem().checkpoints[1]] })], now);
  assert.ok(many.includes('<span class="ck-mk-t" title="' + refs.join(', ') + '">#1126, #519, #200 +2 · 14:00</span>'), 'a long checkpoint label is short');
  assert.ok(!h.includes('✗ deadline'), 'a checkpoint ahead is never shown as failed');
  const soon = t.sprintBoxHtml([sprintItem()], +new Date(2026, 11, 1, 16, 30));
  assert.ok(soon.includes('<span class="ck-dot warn" aria-hidden="true">!</span><span class="ck-mk-t" title="#41, #42, #50, #51">deadline · 18:00</span><span class="ck-mk-s warn">in 1 h 30 min</span>'));
  // the Next card (#42 needs you) comes before the table, and its row is marked
  assert.ok(h.includes('<div class="ck-nx ck-nx-t"><div class="ck-nx-top"><span class="ck-nx-tag">Next · item 2</span>' +
    '<span class="ck-tk-ref">#42</span><b class="ck-nx-l">Language picker</b><span class="ck-nx-who warn">you</span></div><div class="ck-nx-say">Plan “a42” needs you.</div>'));
  assert.ok(h.indexOf('class="ck-nx ck-nx-t"') < h.indexOf('<table class="ck-tt">'));
  assert.ok(h.includes('<thead><tr><th>#</th><th>Item</th><th>Ticket</th><th>Repo</th><th>Plan</th><th>State</th><th>Waits for</th></tr></thead>'));
  // one row per ticket in the sprint's order, not grouped by state
  const at = (x) => h.indexOf(x);
  assert.ok(at('<td class="ck-tk-ref">#41</td>') < at('<td class="ck-tk-ref">#42</td>') && at('<td class="ck-tk-ref">#42</td>') < at('<td class="ck-tk-ref">#50</td>'));
  assert.ok(h.includes('<tr class="ck-tr ck-tr-you ck-tr-next"><td class="ck-tk-n">2</td>'), 'the Next ticket row is marked');
  // #41 is done: its plans are done, so the Plan cell gives their count, State ✓ done, no Waits for
  assert.ok(h.includes('<tr class="ck-tr ck-tr-done"><td class="ck-tk-n">1</td><td class="ck-tk-l">Language support</td><td class="ck-tk-ref">#41</td>' +
    '<td class="ck-tk-repo"><span class="ppill">acme-api</span><span class="ppill">acme-web</span></td><td class="ck-tk-plan"><span class="dim">1 done plan</span></td>' +
    '<td class="ck-tk-st"><span class="chip ok">✓ done</span></td><td class="ck-tk-w"></td></tr>'));
  // #50 has no plan: needs plan, and Waits for says who writes it
  assert.ok(h.includes('<td class="ck-tk-ref">#50</td><td class="ck-tk-repo"></td><td class="ck-tk-plan"><span class="dim">no plan yet</span></td><td class="ck-tk-st"><span class="chip warn">needs plan</span></td>' +
    '<td class="ck-tk-w"><span class="dim">a plan from its lead</span> <button class="mini" data-sprint-done="1"'), 'a ticket with no @project names no repo; a live sprint offers Mark done');
  assert.ok(h.includes('data-sopen="acme-api/a42" title="a42">a42</a>'), 'a plan with no title shows its slug');
  const titled = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[1], plans: [{ project: 'acme-api', slug: '20261204-115508-picker-ui-42', title: 'Picker <b>UI</b>', step: 'running', pr: { number: 7, url: 'https://example.test/pull/7' } }] }] })], now);
  assert.ok(titled.includes('data-sopen="acme-api/20261204-115508-picker-ui-42" title="Picker &lt;b&gt;UI&lt;/b&gt;">picker-ui-42</a> <a class="dim" href="https://example.test/pull/7" target="_blank" rel="noopener">#7</a>'),
    'the plan shows its short name (no time stamp), the title as tooltip, and links its PR');
  assert.ok(titled.includes('<td class="ck-tk-st"><span class="chip warn">running</span></td>'), 'in progress names the step');
  // #41 of two repos with only an api plan that is not done yet: needs a plan, and the Plan cell names the repo with no plan
  const half = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[0], done: false, plans: [{ project: 'acme-api', slug: 'a41', step: 'planned', pr: null }] }] })], now);
  assert.ok(half.includes('<span class="ck-tk-p dim">no plan: <span class="ppill">acme-web</span></span>'));
  assert.ok(half.includes('<td class="ck-tk-w"><span class="dim">a plan from the acme-web lead</span> <button class="mini" data-sprint-done="1"'));
  // plans all done, ticket not done: waits for merge; done plans with PRs show the merged PR links
  const merged = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[1], plans: [{ project: 'acme-api', slug: 'a42', step: 'done', pr: { number: 9, url: 'https://example.test/pull/9' } }] }] })], now);
  assert.ok(merged.includes('<span class="dim">merged:</span> <a href="https://example.test/pull/9" target="_blank" rel="noopener">#9</a>') && merged.includes('<span class="chip warn">waits for merge</span>'));
  // the conductor's note fills Waits for, with its time; escaped
  const noted = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[2], note: { text: 'merge after <b>#41</b>', at: new Date(2026, 11, 1, 13, 5).toISOString() } }] })], now);
  assert.ok(noted.includes('<td class="ck-tk-w">merge after &lt;b&gt;#41&lt;/b&gt; <span class="dim">· 13:05</span> <button class="mini" data-sprint-done="1"'));
  // a filter shows the rows of one state; a filter whose state has no ticket shows all
  t.ckSprintTab.set('lang-demo', 'plan');
  const f = t.sprintBoxHtml([sprintItem()], now);
  assert.ok(f.includes('<td class="ck-tk-ref">#50</td>') && !f.includes('<td class="ck-tk-ref">#42</td>') && !f.includes('<td class="ck-tk-ref">#41</td>') && f.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-sprint-tab="plan"'));
  t.ckSprintTab.set('lang-demo', 'failed');
  assert.ok(t.sprintBoxHtml([sprintItem()], now).includes('<td class="ck-tk-ref">#42</td>'), 'an empty state filter shows all');
  t.ckSprintTab.clear();
  // the footer: holds and cut rule, the deadline and "everything else"
  assert.ok(h.includes('<div class="ck-sp-foot"><details><summary>Holds (1) and cut rule</summary>') && h.includes('Do not merge acme-web #41 before acme-api #41'));
  assert.ok(h.includes('<span class="ck-sp-dl">deadline 2026-12-01 18:00 · everything else waits</span></div></details>'));
  // Confirm only before the first checkpoint time (the server refuses it later): 10:00, before the 14:00 checkpoint
  const early = +new Date(2026, 11, 1, 10, 0);
  const p = t.sprintBoxHtml([sprintItem({ status: 'proposed' })], early);
  assert.ok(!t.sprintBoxHtml([sprintItem({ status: 'proposed' })], now).includes('data-sprint-act="active"'), 'no Confirm after a checkpoint time');
  assert.ok(p.includes('chip warn">proposed') && p.includes('<button class="mini primary" data-sprint-act="active" data-sprint="lang-demo" title="Start the sprint: the conductor begins work on its tickets in order.">Confirm</button>'));
  // a proposed sprint says in one line what Confirm does: its ticket count, and whether other plans wait
  assert.ok(p.includes('Confirm</button> <button class="mini" data-sprint-act="discard" data-sprint="lang-demo">Discard…</button></div><div class="ck-confirm" role="note"><span class="ck-i" aria-hidden="true">ⓘ</span> Confirm starts the sprint: the conductor begins work on these 4 tickets in this order, and their plans start before other plans, which wait until the sprint ends. You push the plans and merge the PRs; each step that needs you shows in Needs you now.</div></div>'), 'Confirm and its info line are in the Next card');
  assert.equal(p.split('data-sprint-act="active"').length, 2, 'one Confirm button');
  assert.ok(!p.includes('Waiting for Confirm'), 'no waiting plans: no such group');
  const runs = t.sprintBoxHtml([sprintItem({ status: 'proposed', everythingElse: 'runs',
    others: [{ project: 'acme-web', slug: 'w1', title: 'Web one' }, { project: 'acme-web', slug: 'w2', title: '' }] })], early);
  assert.ok(runs.includes('and their plans start before any other plans. You push the plans and merge the PRs;'));
  // the plans that name a proposed sprint wait for its Confirm: one heading, no "not active" warning per plan
  assert.ok(runs.includes('<div class="ck-other-h"><b>Waiting for Confirm (2)</b> <span class="dim">these plans name this sprint but no ticket of it; they can launch after Confirm</span></div>'));
  // a waiting plan that already shows under its ticket is not listed again
  const dup = t.sprintBoxHtml([sprintItem({ status: 'proposed', others: [{ project: 'acme-api', slug: 'a42', title: '' }] })], now);
  assert.ok(!dup.includes('Waiting for Confirm') && dup.split('data-sopen="acme-api/a42"').length === 2);
  assert.ok(runs.includes('<div class="ck-row ck-other ck-wait"><span class="ppill">acme-web</span><a href="#" data-sopen="acme-web/w1">Web one</a></div>') && !runs.includes('which is not active'));
  assert.ok(!t.sprintBoxHtml([sprintItem()], now).includes('ck-confirm'), 'an active sprint has no Confirm list');
  assert.ok(!p.includes('ck-nx ck-nx-t') && p.includes('<div class="ck-nx">'), 'a proposed sprint marks no ticket as next');
  const e = t.sprintBoxHtml([sprintItem({ status: 'proposed', errors: ['checkpoint #99: <b>x</b>'] })], now);
  assert.ok(!e.includes('data-sprint-act="active"'), 'no Confirm with errors');
  assert.ok(e.includes('<div class="bad">checkpoint #99: &lt;b&gt;x&lt;/b&gt;</div>'));
  const bad = '<b>x</b>';
  const x = t.sprintBoxHtml([sprintItem({ name: bad, goal: bad, cut: bad, holds: [bad], tickets: [{ ...sprintItem().tickets[2], label: bad }] })], now);
  assert.ok(!x.includes('<b>x</b>') && x.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.equal(t.sprintBoxHtml([], now), '');
  assert.equal(t.sprintBoxHtml([sprintItem({ status: 'ended' })], now), '', 'an ended sprint is only in the history');
  // the go plans that the sprint holds
  const go = [{ project: 'acme-web', slug: 'footer', held: 'sprint lang-demo is active and everything else waits: put the plan in a sprint, or start it by hand' },
    { project: 'acme-web', slug: 'other', held: 'parked' }];
  const held = t.sprintBoxHtml([sprintItem()], now, go);
  assert.ok(held.includes('<summary>Held by this sprint (1 plan)</summary>') && held.includes('data-sopen="acme-web/footer"') && !held.includes('acme-web/other'));
  // a plan that names a missing sprint shows its warning (its title) with no active or proposed sprint
  const miss = t.sprintBoxHtml([{ name: 'gone', status: 'missing', others: [{ project: 'acme-api', slug: 'p1', title: 'Plan one' }] }], now);
  assert.ok(miss.includes('>Sprints</h3>') && miss.includes('<span class="chip bad">missing</span>') && miss.includes('data-sopen="acme-api/p1">Plan one</a> <span class="dim">names sprint gone, which has no file: the plan gets no sprint priority. Fix its Sprint line.</span>'));
  const endedOther = t.sprintBoxHtml([sprintItem({ status: 'ended', others: [{ project: 'acme-api', slug: 'p2', title: '' }] })], now);
  // the warning says what the Sprint line of an ended sprint costs and what to do
  assert.ok(endedOther.includes('names the ended sprint lang-demo: the plan gets no sprint priority. Move it to an active sprint or remove its Sprint line.'));
  // an ended sprint with a live plan: the warning, then a closed fold with its table and the copy buttons, but no Next card and no End or Edit
  const [endedHead, endedFold = ''] = endedOther.split('<details class="ck-sp-more"');
  assert.ok(endedHead.includes('data-sopen="acme-api/p2">p2</a>') && !endedHead.includes('ck-bar') && !endedHead.includes('ck-tt'), 'the warning comes first, the table only in the fold');
  assert.ok(endedFold.startsWith(' data-ckfold="sprint:lang-demo"><summary>Show the sprint (4 tickets)</summary>'), 'the fold is closed by default and counts the tickets');
  assert.ok(endedFold.includes('class="ck-bar"') && endedFold.includes('<table class="ck-tt">') && endedFold.includes('data-sprint-copy="img"') && endedFold.includes('data-sprint-copy="text"'));
  assert.ok(!endedOther.includes('ck-tr-next') && !endedOther.includes('ck-nx') && !endedOther.includes('data-sprint-act'), 'no Next card, no End and no Edit on an ended sprint');
  const endedEmpty = t.sprintBoxHtml([sprintItem({ status: 'ended', tickets: [], others: [{ project: 'acme-api', slug: 'p2', title: '' }] })], now);
  assert.ok(endedEmpty.includes('data-sopen="acme-api/p2"') && !endedEmpty.includes('ck-sp-more'), 'no tickets: no fold');
  const also = t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[2], alsoIn: [{ name: 'a', status: 'active' }] }] })], now);
  assert.ok(also.includes('<span class="chip warn">also in a</span>'));
  // no checkpoint with a time, or only the deadline (the header names it): no time line
  assert.equal(t.sprintLineHtml(sprintItem({ checkpoints: [] }), now), '');
  assert.equal(t.sprintLineHtml(sprintItem({ checkpoints: sprintItem().checkpoints.filter((c) => String(c.id).startsWith('deadline ')) }), now), '');
});

test('the page: sprintStatus says the runs left, the plans to write and the PRs to merge', () => {
  const t = sprintPage();
  const p = (step, project = 'acme-api', pr = null) => ({ project, slug: 's-' + step, step, pr });
  const open = { number: 86, state: 'OPEN', url: '#' };
  const s = sprintItem({ tickets: [
    { ref: '#1', projects: ['acme-api', 'acme-web'], done: false, plans: [p('planned'), p('waiting', 'acme-web')] },
    { ref: '#2', projects: ['acme-api', 'acme-web'], done: false, plans: [{ ...p('planned'), slug: 's-planned-2' }] },
    { ref: '#3', projects: ['acme-web'], done: false, plans: [] },
    { ref: '#4', projects: ['acme-api'], done: false, plans: [p('needs-you', 'acme-api', open)] },
    { ref: '#5', projects: ['acme-api'], done: false, plans: [p('running')] },
    { ref: '#6', projects: ['acme-api'], done: true, plans: [p('planned')] },
  ] });
  assert.equal(t.sprintStatus(s), 'The sprint needs 5 more runs. 3 plans are already written, and 2 still have to be written. 1 run is going now. 1 PR from finished runs is also waiting for your merge.');
  const html = t.sprintBoxHtml([s], +new Date(2026, 11, 1, 12, 0));
  assert.ok(html.includes('<div class="ck-sprint-status">The sprint needs 5 more runs.'), 'the card shows the sentence');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#3', projects: ['acme-web'], done: false, plans: [] }] })),
    'The sprint needs 1 more run. 1 plan still has to be written.');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#4', projects: ['acme-api'], done: false, plans: [p('needs-you', 'acme-api', open), p('needs-you', 'acme-web', open)] }] })),
    'No more runs to start. 2 PRs from finished runs are waiting for your merge.');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [{ ref: '#1', projects: [], done: true, plans: [] }] })), 'All tickets are done.');
  // one plan under 3 tickets counts once, a parent plan is no run, and a two-repo ticket whose only plan is done needs no plan
  const shared = p('planned'), master = { ...p('planned'), slug: 'parent', parent: true };
  const twoRepo = { ref: '#9', projects: ['acme-api', 'acme-web'], done: false, plans: [p('done')] };
  const dedup = sprintItem({ tickets: [
    { ref: '#6', projects: ['acme-api'], done: false, plans: [shared, master] },
    { ref: '#7', projects: ['acme-api'], done: false, plans: [shared, master] },
    { ref: '#8', projects: ['acme-api'], done: false, plans: [shared] },
    twoRepo,
  ] });
  assert.equal(t.sprintStatus(dedup), 'The sprint needs 1 more run. 1 plan is already written.');
  assert.deepEqual(t.sprintNeed(twoRepo), [], 'a done plan: the other repo needs no plan');
  assert.deepEqual(t.sprintNeed({ ...twoRepo, plans: [{ ...p('done'), parent: true }] }), ['acme-web'], 'a done parent plan does not count');
  assert.deepEqual(t.sprintNeed({ ...twoRepo, plans: [p('running')] }), ['acme-web'], 'no done plan yet: the other repo still needs one');
  assert.notEqual(t.sprintBucket({ ...twoRepo, done: false }), 'plan', 'not "needs plan" once a plan is done');
  assert.equal(t.sprintStatus(sprintItem({ tickets: [] })), '');
});

test('the page: sprintBucket puts each ticket in one section', () => {
  const t = sprintPage();
  const tk = (over) => ({ ref: '#1', projects: [], done: false, plans: [], ...over });
  const p = (step, project = 'acme-api') => ({ project, slug: 's-' + step, step });
  assert.equal(t.sprintBucket(tk({ done: true, plans: [p('needs-you')] })), 'done');
  assert.equal(t.sprintBucket(tk({ plans: [p('running'), p('needs-you', 'acme-web')] })), 'you', 'needs you wins');
  assert.equal(t.sprintBucket(tk({ plans: [p('closed')] })), 'failed');
  const pr = (state, project = 'acme-api') => ({ ...p('needs-you', project), pr: { number: 86, state, url: '#' } });
  assert.equal(t.sprintBucket(tk({ plans: [pr('OPEN')] })), 'review', 'an open PR waits for the owner review');
  assert.equal(t.sprintBucket(tk({ plans: [pr('OPEN'), p('needs-you', 'acme-web')] })), 'you', 'a plan with no PR still needs you');
  const row = t.sprintRowHtml(tk({ projects: ['acme-api'], plans: [pr('OPEN')] }), 1, Date.now(), false);
  assert.ok(row.includes('ck-tr-review') && row.includes('review PR') && row.includes('review and merge PR #86'), row);
  assert.equal(t.sprintBucket(tk()), 'plan');
  assert.equal(t.sprintBucket(tk({ projects: ['acme-api', 'acme-web'], plans: [p('running')] })), 'plan', 'a repo with no plan');
  assert.equal(t.sprintBucket(tk({ plans: [p('planned'), p('waiting', 'acme-web')] })), 'going');
  assert.equal(t.sprintBucket(tk({ plans: [p('planned'), p('done', 'acme-web')] })), 'planned');
  assert.equal(t.sprintBucket(tk({ plans: [p('done')] })), 'going', 'its plans are done, it waits for its last merge');
});

test('the page: a needs-plan row of a live sprint gets Mark done; a ticket marked by hand is done and gets Undo', () => {
  const t = sprintPage();
  t.setState([]);
  const tk = (over) => ({ ref: '#1120', projects: ['acme-web'], done: false, doneByHand: null, plans: [], ...over });
  const open = t.sprintRowHtml(tk(), 12, Date.now(), false, 'demo');
  assert.ok(open.includes('needs plan') && open.includes('data-sprint-done="1"') && open.includes('data-sprint="demo"') && open.includes('data-ref="#1120"'), open);
  assert.ok(!t.sprintRowHtml(tk(), 12, Date.now(), false, '').includes('data-sprint-done'), 'no button in an ended sprint');
  assert.ok(!t.sprintRowHtml(tk({ plans: [{ project: 'acme-web', slug: 's', step: 'running' }] }), 1, Date.now(), false, 'demo').includes('data-sprint-done'), 'no button while a plan runs');
  const marked = t.sprintRowHtml(tk({ done: true, doneByHand: new Date().toISOString() }), 12, Date.now(), false, 'demo');
  assert.ok(marked.includes('ck-tr-done') && marked.includes('done by hand') && marked.includes('data-sprint-done="0"') && !marked.includes('no plan yet'), marked);
});

test('the page: a sprint ticket that a lead plans now says planning, not waiting', () => {
  const t = sprintPage();
  const tk = { ref: '#516', projects: ['acme-web', 'acme-api'], done: false, plans: [{ project: 'acme-web', slug: 's-w', step: 'waiting' }, { project: 'acme-api', slug: 's-a', step: 'planned' }] };
  const st = (row) => row.match(/class="ck-tk-st"><span class="[^"]*">([^<]*)</)[1];
  const proj = (name, planning) => ({ name, issuesUrl: 'https://github.com/example/' + name + '/issues/', planning });
  t.setState([proj('acme-web', []), proj('acme-api', [])]);
  assert.equal(st(t.sprintRowHtml(tk, 1, Date.now(), false)), 'waiting', 'no lead plans it');
  // the acme-api lead plans example/acme-web#516: the same issue as the bare #516 of acme-web
  t.setState([proj('acme-web', []), proj('acme-api', [{ lead: 'lead', tickets: [{ repo: 'example/acme-web', number: 516 }] }])]);
  assert.equal(st(t.sprintRowHtml(tk, 1, Date.now(), false)), 'planning');
  // another ticket number, or a running plan: no change
  assert.equal(st(t.sprintRowHtml({ ...tk, ref: '#530' }, 1, Date.now(), false)), 'waiting');
  assert.equal(st(t.sprintRowHtml({ ...tk, plans: [{ ...tk.plans[0], step: 'running' }, tk.plans[1]] }, 1, Date.now(), false)), 'running');
  // a ticket with no plan yet: planning, not needs plan
  assert.equal(st(t.sprintRowHtml({ ...tk, plans: [] }, 1, Date.now(), false)), 'planning');
  t.setState([]);
});

test('the page: sprintNextHtml says what happens next and who acts, with at most one main button', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 10, 0);   // before the 14:00 checkpoint
  const on = { on: true }, off = { on: false };
  const fresh = (over = {}) => sprintItem({ checkpoints: sprintItem().checkpoints.map((c) => ({ ...c, missed: false, missedAt: null })), ...over });
  const tk = (over) => ({ ref: '#41', label: 'L', projects: [], done: false, alsoIn: [], plans: [], ...over });
  const next = (s, cond = on) => t.sprintNextHtml(s, now, cond);
  const mains = (h) => (h.match(/class="mini primary[ "]/g) || []).length;
  // proposed: confirm (the Confirm button is in the card), or fix the errors first
  assert.ok(next(fresh({ status: 'proposed' })).includes('Check the 4 tickets and the deadline (2026-12-01 18:00), then click Confirm.'));
  // a proposal you do not want: Discard beside Confirm, not a second main button
  const disc = '<button class="mini" data-sprint-act="discard" data-sprint="lang-demo">Discard…</button>';
  assert.ok(next(fresh({ status: 'proposed' })).includes(disc));
  assert.equal(mains(next(fresh({ status: 'proposed' }))), 1);
  // a proposed sprint whose deadline or checkpoint time has passed: the server would refuse Confirm, so the line says ✎ Edit first
  const lateDl = next(fresh({ status: 'proposed', deadline: now - 1 }));
  assert.ok(lateDl.includes('The deadline has passed, so Confirm is refused. Change the time in the file first.') && lateDl.includes('data-sprint-act="open"'));
  const lateCp = next(fresh({ status: 'proposed', checkpoints: [{ ...sprintItem().checkpoints[0], at: now - 1 }, sprintItem().checkpoints[1]] }));
  assert.ok(lateCp.includes('A checkpoint time has passed, so Confirm is refused.'));
  assert.ok(next(fresh({ status: 'proposed', errors: ['x'] })).includes('data-sprint-act="open"'));
  assert.ok(lateDl.includes(disc) && next(fresh({ status: 'proposed', errors: ['x'] })).includes(disc), 'Discard also when Confirm is refused');
  assert.equal(next(fresh({ status: 'ended' })), '');
  // active with errors: ✎ Edit
  assert.ok(next(fresh({ errors: ['x'] })).includes('Fix the errors in the file') && next(fresh({ errors: ['x'] })).includes('data-sprint-act="open"'));
  // every ticket done: End sprint is the main button
  const done = next(fresh({ tickets: [tk({ done: true })] }));
  assert.ok(done.includes('All 1 tickets are done') && done.includes('<button class="mini primary" data-sprint-act="ended" data-sprint="lang-demo">End sprint…</button>'));
  // the conductor is off: turn it on (before any plan rule); no conductor field: the rule is skipped
  const o = next(fresh({ tickets: [tk()] }), off);
  assert.ok(o.includes('Nobody works on this sprint: the conductor is off.') && o.includes('<button class="mini primary" data-ck-cond-on="1">Turn on the conductor</button>'));
  assert.ok(!next(fresh({ tickets: [tk()] }), null).includes('data-ck-cond-on'));
  // a plan that needs you, in any ticket: Open plan
  const you = next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a1', title: 'Run <b>it</b>', step: 'running' }] }),
    tk({ ref: '#42', plans: [{ project: 'acme-web', slug: 'w2', title: 'Picker', step: 'needs-you' }] })] }));
  assert.ok(you.includes('<span class="ck-nx-tag">Next · item 2</span><span class="ck-tk-ref">#42</span>') && you.includes('Plan “Picker” needs you.') && you.includes('<button class="mini primary" data-sopen="acme-web/w2">Open plan</button>'));
  // a missed checkpoint: the cut rule, the answer is in the conductor chat
  const late = t.sprintNextHtml(sprintItem({ tickets: [tk()] }), +new Date(2026, 11, 1, 15, 0), on);
  assert.ok(late.includes('#41 missed — cut rule: If time runs out, #41 first. The conductor proposes the cut'));
  // the first open ticket has no plan for a project: the card says what the leads and the conductor do now
  const needT = { tickets: [tk({ done: true }), tk({ ref: '#42', projects: ['acme-api', 'acme-web'], plans: [{ project: 'acme-api', slug: 'a2', step: 'running' }] })] };
  const lead = (st) => ({ on: true, live: true, busy: false, leads: [{ project: 'acme-web', live: st !== 'closed', busy: st === 'working', asks: st === 'asks' }] });
  // nobody works on it: you act; Ask the conductor is the main button and carries the plan request, the lead button stays
  const need = next(fresh(needT), lead('idle'));
  assert.ok(need.includes('<span class="ck-tk-ref">#42</span>') && need.includes('<span class="ck-nx-who warn">you</span>') &&
    need.includes('Nobody asked the acme-web lead for a plan yet, and the conductor is idle. Click Ask the conductor: it sends the plan request to the lead and takes it from there.'));
  const askMsg = 'Sprint ticket #42 (L) has no plan yet for acme-web. Ask the acme-web lead for the plan now and take it from there.';
  assert.ok(need.includes('<button class="mini primary ck-wide" data-ck-cond-plan="' + askMsg + '" title="' + askMsg + '">Ask the conductor to plan #42</button>'));
  assert.ok(need.includes('<button class="mini ck-wide ck-lead-btn" data-lead="acme-web"><span class="ppill">acme-web</span>Open acme-web lead</button>') && !need.includes('data-lead="acme-api"') && mains(need) === 1);
  assert.ok(next(fresh(needT), { ...lead('closed'), live: false }).includes('and the conductor chat is closed.'));
  // the lead writes the plan: nothing to do
  const w = next(fresh(needT), lead('working'));
  assert.ok(w.includes('<span class="ck-nx-who run">lead</span>') && w.includes('The acme-web lead writes the plan for #42 now. Nothing to do: the plan shows here when it is saved.') && mains(w) === 0);
  // the conductor sends the request now: nothing to do
  assert.ok(next(fresh(needT), { ...lead('idle'), busy: true }).includes('The conductor is working: it sends the plan request to the acme-web lead.'));
  // the lead waits for your answer
  assert.ok(next(fresh(needT), lead('asks')).includes('The acme-web lead waits for your answer in its chat. Open it and answer, so the plan for #42 can go on.'));
  // no lead data: only who must write the plan
  assert.ok(next(fresh(needT)).includes('No plan yet for #42: the acme-web lead must write one.'));
  assert.ok(next(fresh({ tickets: [tk()] })).includes('No plan yet for #41: the lead of its repo must write one.'));
  // a card about one ticket; its buttons go on their own row under the text
  assert.ok(need.startsWith('<div class="ck-nx ck-nx-t">'));
  const two = next(fresh({ tickets: [tk({ ref: '#43', projects: ['acme-api', 'acme-web'], plans: [] })] }));
  assert.ok(two.includes('<div class="ck-nx-btns"><button class="mini ck-wide ck-lead-btn" data-lead="acme-api">') && two.includes('data-lead="acme-web"'));
  // plans on their way: the steps, no button
  const way = next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a', step: 'waiting' }, { project: 'acme-web', slug: 'w', step: 'running' }] })] }));
  assert.ok(way.includes('On its way: acme-web running, acme-api waiting.') && way.includes('<span class="ck-nx-who run">on its way</span>') && mains(way) === 0);
  assert.ok(next(fresh({ tickets: [tk({ plans: [{ project: 'acme-api', slug: 'a', step: 'done' }] })] })).includes('Its plans are done'));
  for (const h of [done, o, you, late, need, way]) assert.ok(mains(h) <= 1, 'at most one main button: ' + h);
  // a card about the whole sprint comes after the goal and the progress line, and the checklist passes its conductor
  const card = t.sprintBoxHtml([fresh({ tickets: [tk()] })], now, [], off);
  assert.ok(card.indexOf('Language support demo') < card.indexOf('<div class="ck-bar"') && card.indexOf('<div class="ck-bar"') < card.indexOf('<div class="ck-nx"><div class="ck-nx-top"><span class="ck-nx-tag">Next</span><span class="ck-nx-who warn">you</span>'));
  const base = { group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' }, chain: { tickets: [], untracked: [] }, questions: { items: [] } };
  const live = sprintItem({ deadline: Date.now() + 864e5, checkpoints: [], tickets: [tk()] });
  assert.ok(t.checklistHtml({ ...base, sprints: [live], conductor: { on: false, leads: [], go: [] } }).includes('data-ck-cond-on="1"'));
  assert.ok(!t.checklistHtml({ ...base, sprints: [live], conductor: { on: true, leads: [], go: [] } }).includes('data-ck-cond-on'));
  // escaped
  assert.ok(!next(fresh({ tickets: [tk({ ref: '<b>x</b>' })] })).includes('<b>x</b>'));
});

test('the page: ckSpan and ckWhen give short times', () => {
  const t = sprintPage();
  const m = 60000;
  assert.deepEqual([45 * m, 200 * m, 20 * 60 * m, 72 * 60 * m, 10].map(t.ckSpan), ['45 min', '3 h 20 min', '20 h', '3 days', '1 min']);
  const now = +new Date(2026, 11, 3, 15, 0);   // Thursday
  assert.equal(t.ckWhen(+new Date(2026, 11, 3, 9, 5), now), '09:05');
  assert.equal(t.ckWhen(+new Date(2026, 11, 4, 12, 0), now), 'Fri 12:00');
  assert.equal(t.ckWhen(+new Date(2026, 11, 24, 12, 0), now), '24 Dec 12:00');
  assert.equal(t.ckWhen('x', now), '');
});

test('the page: sprintBoxHtml groups many sprints by state, each a fold with a brief line, and only active ones open', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  const h = t.sprintBoxHtml([sprintItem({ name: 'live' }), sprintItem({ name: 'held', status: 'paused' }), sprintItem({ name: 'idea', status: 'proposed' }),
    sprintItem({ name: 'idea-2', status: 'proposed' }), { name: 'gone', status: 'missing', others: [{ project: 'acme-api', slug: 'p1', title: 'Plan one' }] }], now);
  // the heading counts the cards; each state has its heading, in the order active, paused, proposed, warnings
  assert.ok(h.includes('<h3 class="ck-vh">Sprints <span class="ck-sp-count dim">1 active · 1 paused · 2 proposed · 1 plans that name no live sprint</span></h3>'), h.slice(0, 300));
  const at = (x) => h.indexOf(x);
  assert.ok(at('<div class="ck-sp-grp">Active <span class="dim">(1)</span></div>') < at('data-ckfold="sp:live"') && at('data-ckfold="sp:live"') < at('<div class="ck-sp-grp">Paused') &&
    at('<div class="ck-sp-grp">Paused') < at('data-ckfold="sp:held"') && at('data-ckfold="sp:held"') < at('<div class="ck-sp-grp">Proposed <span class="dim">(2)</span></div>') &&
    at('data-ckfold="sp:idea-2"') < at('<div class="ck-sp-grp">Plans that name no live sprint') && at('<div class="ck-sp-grp">Plans that name no live sprint') < at('Plan one'));
  // under the mouse a card's whole border gets lighter, in one neutral colour for every state (no state colours)
  assert.ok(h.includes('<div class="ck-box ck-sprint ck-sp-fix">') && !h.includes('ck-spf-active'));
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.ok(css.includes('.ck-spf:hover, .ck-sp-fix:hover { border-color:var(--dim); box-shadow:0 0 0 1px var(--dim); }'));
  assert.ok(!/\.ck-spf-(active|paused|proposed)/.test(css), 'no state colour on the edge');
  // only the active sprint is open by default
  assert.ok(h.includes('data-ckfold="sp:live" open>') && h.includes('data-ckfold="sp:held"><summary>') && h.includes('data-ckfold="sp:idea"><summary>'));
  // the brief: progress and the next ticket, "paused", or "waits for your Confirm"
  const brief = (name) => { const i = h.indexOf('data-ckfold="sp:' + name + '"'); const b = h.indexOf('<div class="ck-sp-brief">', i); return h.slice(b, h.indexOf('</div></summary>', b)); };
  assert.ok(brief('live').includes('ck-bar ck-bar-mini') && brief('live').includes('1/4 done · 1 in progress · next: #42 Language picker (you)'), brief('live'));
  assert.ok(brief('held').includes('1/4 done · 1 in progress · paused: its plans do not start'), brief('held'));
  assert.ok(brief('idea').includes('4 tickets · waits for your Confirm'), brief('idea'));
  // a closed fold the owner opened stays open (ckFolds)
  t.ckFolds.set('sp:held', true);
  assert.ok(t.sprintBoxHtml([sprintItem({ name: 'held', status: 'paused' })], now).includes('data-ckfold="sp:held" open>'));
  t.ckFolds.delete('sp:held');
  // the brief is escaped
  assert.ok(!t.sprintBoxHtml([sprintItem({ tickets: [{ ...sprintItem().tickets[1], ref: '<b>#1</b>' }] })], now).includes('<b>#1</b>'));
});

test('the page: sprintHistoryHtml folds each ended sprint with its result, its times and its numbers', () => {
  const t = sprintPage();
  const now = +new Date(2026, 11, 1, 15, 0);
  assert.equal(t.sprintHistoryHtml([sprintItem()], now), '', 'no ended sprint, no history');
  const ended = sprintItem({ status: 'ended', endedAt: new Date(2026, 11, 1, 12, 36).toISOString(),
    tickets: sprintItem().tickets.map((x) => ({ ...x, alsoIn: [{ name: 'try-me', status: 'active' }] })),
    checkpoints: [{ ...sprintItem().checkpoints[0], missed: false, reached: true, reachedAt: new Date(2026, 11, 1, 12, 30).toISOString() }, sprintItem().checkpoints[1]],
    report: { startedAt: new Date(2026, 10, 30, 9, 0).toISOString(), endedAt: null, plans: 2, merged: 1, minutes: 95, tokens: 31400000, cost: 38.5,
      top: [{ ref: '#41', label: 'Language support', tokens: 31400000, cost: 38.5 }] } });
  const h = t.sprintHistoryHtml([sprintItem(), ended], now);
  assert.ok(h.startsWith('<details class="ck-box ck-hist" data-ckfold="hist"><summary><b>Sprint history</b> <span class="dim">(1)</span></summary>'));
  // the summary: name, result, start → end with the span, ✎ Edit, and the numbers; the row is a closed fold
  assert.ok(h.includes('<details class="ck-hrow ck-sprint" data-ckfold="hist:lang-demo"><summary><span class="ck-hhead"><b class="ck-sp-name">lang-demo</b> <span class="chip warn">ended with 3 open</span>'), h);
  assert.ok(h.includes('<span class="dim">Mon 09:00 → 12:36 · 28 h</span>'), h);
  assert.ok(h.includes('<button class="mini" data-sprint-act="open" data-sprint="lang-demo">✎ Edit</button>'));
  assert.ok(h.includes('<span class="ck-hnums">1/4 tickets done · 2 plans · 1 PR merged · 1 h 35 min of runs · 31.4M tokens · $39</span>'), h);
  // the fold: checkpoints, the tickets with the most tokens, and the sprint table with its copy buttons
  assert.ok(h.includes('<b>Checkpoints:</b> #41 ✓ 12:30 · ended before the deadline'));
  assert.ok(h.includes('<b>Most tokens:</b> #41 Language support (31.4M tokens · $39)'));
  const longRef = t.sprintHistoryHtml([{ ...ended, report: { ...ended.report, top: [{ ref: 'example/acme-web#530', label: 'Long', tokens: 5, cost: null }] } }], now);
  assert.ok(longRef.includes('<b>Most tokens:</b> #530 Long (5 tokens)'), 'a long ref shows its number only');
  assert.ok(h.includes('<table class="ck-tt">') && h.includes('data-sprint-copy="img"'));
  assert.ok(!h.includes('also in'), 'an ended sprint has no overlap chips');
  // no report (an old server) and no end time: only the ticket count
  const bare = t.sprintHistoryHtml([sprintItem({ status: 'ended', endedAt: null })], now);
  assert.ok(bare.includes('<span class="ck-hnums">1/4 tickets done</span>') && !bare.includes(' → '));
  // the end with no start
  assert.ok(t.sprintHistoryHtml([sprintItem({ status: 'ended', endedAt: new Date(2026, 11, 1, 12, 36).toISOString() })], now).includes('<span class="dim">ended 12:36</span>'));
  // the result chip: deadline missed (red), all done on time (green)
  const missed = t.sprintHistoryHtml([sprintItem({ status: 'ended', checkpoints: [sprintItem().checkpoints[0], { ...sprintItem().checkpoints[1], missed: true }] })], now);
  assert.ok(missed.includes('<span class="chip bad">deadline missed</span>') && missed.includes('#41 missed · deadline missed'));
  const allDone = sprintItem({ status: 'ended', tickets: sprintItem().tickets.map((x) => ({ ...x, done: true })),
    checkpoints: [sprintItem().checkpoints[0], { ...sprintItem().checkpoints[1], reached: true }] });
  assert.ok(t.sprintHistoryHtml([allDone], now).includes('<span class="chip ok">done on time</span>'));
  assert.ok(!t.sprintHistoryHtml([sprintItem({ status: 'ended', name: '<b>x</b>' })], now).includes('<b>x</b>'));
  // a click on ✎ Edit in the summary does not open or close the fold
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  assert.match(src, /querySelectorAll\('\[data-sprint-act\]'\)\.forEach\(\(b\) => b\.addEventListener\('click', async \(e\) => \{\n[^\n]*\n\s*if \(e\) e\.preventDefault\(\);/);
});

test('the page: bindSprintBox posts Confirm, End (after a yes) and ✎ Edit, shows an error, and paints the checklist again', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function bindSprintBox\(body, group\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has bindSprintBox');
  const posts = [], alerts = [], asked = [];
  let answer = { ok: true }, yes = true, paints = 0;
  const ckSprintTab = new Map();
  const t = new Function('post', 'confirm', 'alert', 'renderChecklist', 'ckSprintTab', m[0] + '\nreturn { bindSprintBox };')(
    async (url, data) => { posts.push([url, data]); return answer; },
    (q) => { asked.push(q); return yes; },
    (x) => alerts.push(x),
    () => { paints++; },
    ckSprintTab,
  );
  const btn = (act, name) => { const b = { dataset: { sprintAct: act, sprint: name }, on: null, addEventListener: (ev, fn) => { b.on = fn; } }; return b; };
  const buttons = [btn('active', 'lang-demo'), btn('ended', 'lang-demo'), btn('open', 'lang-demo'), btn('discard', 'idea')];
  const condBtn = { dataset: { ckCondOn: '1' }, on: null, addEventListener: (ev, fn) => { condBtn.on = fn; } };
  const pill = { dataset: { sprintTab: 'plan', sprint: 'lang-demo' }, on: null, addEventListener: (ev, fn) => { pill.on = fn; } };
  const body = { _ck: 'x', querySelectorAll: (sel) => (sel === '[data-sprint-act]' ? buttons : sel === '[data-ck-cond-on]' ? [condBtn] : sel === '[data-sprint-tab]' ? [pill] : []) };
  t.bindSprintBox(body, 'acme');
  await buttons[0].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'active' }]);
  assert.equal(body._ck, null);
  assert.equal(paints, 1);
  yes = false;
  await buttons[1].on();
  assert.deepEqual(asked, ['End sprint lang-demo?']);
  assert.equal(posts.length, 0, 'End without a yes posts nothing');
  yes = true;
  await buttons[1].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/status', { group: 'acme', name: 'lang-demo', status: 'ended' }]);
  answer = { error: 'sprint changed, try again' };
  await buttons[2].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/open', { group: 'acme', name: 'lang-demo' }]);
  assert.deepEqual(alerts, ['⚠️ sprint changed, try again']);
  assert.equal(paints, 3);
  // Discard asks first, then posts to /api/sprint/discard
  answer = { ok: true };
  yes = false;
  await buttons[3].on();
  assert.equal(asked.pop(), 'Discard the proposed sprint idea? Its file is removed; the conductor can propose it again.');
  assert.equal(posts.length, 0, 'Discard without a yes posts nothing');
  yes = true;
  await buttons[3].on();
  assert.deepEqual(posts.pop(), ['/api/sprint/discard', { group: 'acme', name: 'idea' }]);
  assert.equal(paints, 4);
  // Turn on the conductor (the Next line of a sprint): the same post as the switch
  answer = { ok: true };
  await condBtn.on();
  assert.deepEqual(posts.pop(), ['/api/conductor', { group: 'acme', on: true }]);
  assert.equal(paints, 5);
  // a filter pill keeps its section for the sprint and paints again, with no post
  body._ck = 'x';
  pill.on();
  assert.equal(ckSprintTab.get('lang-demo'), 'plan');
  assert.equal(body._ck, null);
  assert.equal(paints, 6);
  assert.equal(posts.length, 0);
});

test('the page: checklistHtml shows the status row, a proposed sprint in Needs you now, the sprint chip, the Sprints box and the history', () => {
  const t = sprintPage();
  const base = (over = {}) => ({ group: 'acme', projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, ...over });
  const day = 864e5, at = (ms) => ({ at: Date.now() + ms });
  const future = (over = {}) => sprintItem({ deadline: Date.now() + 2 * day, deadlineText: '2099-01-01 18:00',
    checkpoints: [{ ...sprintItem().checkpoints[0], ...at(day), missed: false, missedAt: null }, { ...sprintItem().checkpoints[1], ...at(2 * day) }], ...over });
  const h = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })] }));
  const you = h.indexOf('Needs you now');
  assert.ok(you >= 0 && h.indexOf('Sprint <b>lang-demo</b> waits for your confirm<span class="dim"> · deadline 2099-01-01 18:00</span>') > you);
  assert.ok(h.includes('<button class="mini primary" data-sprint-act="active" data-sprint="lang-demo">Confirm</button>'));
  assert.ok(!h.includes('also in other sprints'));
  const one = t.checklistHtml(base({ sprints: [future({ status: 'proposed', tickets: [{ ...sprintItem().tickets[2], alsoIn: [{ name: 'a', status: 'active' }] }] })] }));
  assert.ok(one.includes('also in other sprints: 1 tickets'));
  const err = t.checklistHtml(base({ sprints: [future({ status: 'proposed', errors: ['x', 'y'] })] }));
  assert.ok(err.includes('<span class="bad">· 2 errors: fix the file first</span>') && !err.includes('data-sprint-act="active"'));
  // the top row: one pill per live sprint; the Now tab counts what needs you (a proposed sprint waits for Confirm)
  assert.ok(h.indexOf('<div class="ck-strip ck-sppills" role="list" aria-label="Sprints">') < you, 'the sprint pills come first');
  assert.ok(h.includes('<button class="ck-spp cur" role="listitem" data-ckspr="lang-demo" title="Show sprint lang-demo"><span class="ck-spp-h"><i class="ck-sdot warn" aria-hidden="true"></i><b>lang-demo</b><span class="chip warn">proposed</span></span>'));
  assert.ok(h.includes('<span>1/4 done</span><span class="ck-spp-tag hot">2 need you</span>'), 'the needs-you plan and the Confirm');
  assert.ok(!h.includes('ck-stat'), 'no status cards');
  assert.ok(h.includes('<div class="ck-pills ck-views" role="tablist" aria-label="Views of the checklist"><button class="ck-pill cur hot" role="tab" aria-selected="true" data-ckview="now">Now · 1 needs you</button>' +
    '<button class="ck-pill" role="tab" aria-selected="false" data-ckview="sprint">Sprint</button></div>'));
  // an active sprint: its done count and a checkpoint that is due soon; a missed one wins
  const a = t.checklistHtml(base({ sprints: [future({ checkpoints: [{ ...sprintItem().checkpoints[0], ...at(3600e3), missed: false, missedAt: null }] })] }));
  assert.ok(a.includes('<i class="ck-sdot ok" aria-hidden="true"></i><b>lang-demo</b><span class="chip ok">active</span>'));
  assert.ok(a.includes('<span>1/4 done</span><span class="ck-spp-tag hot">1 needs you</span><span class="ck-spp-tag ck-soon">#41 in '), a.slice(a.indexOf('ck-sppills'), a.indexOf('ck-sppills') + 1200));
  const late = t.checklistHtml(base({ sprints: [sprintItem()] }));
  assert.ok(late.includes('<span class="ck-spp-tag bad">#41 missed</span>'));
  // the order: active, paused, proposed; an ended sprint gets no pill
  const ord = t.checklistHtml(base({ sprints: [future({ name: 'p1', status: 'proposed' }), future({ name: 'z', status: 'paused' }), future({ name: 'a1' }), future({ name: 'old', status: 'ended' })] }));
  const pos = (n) => ord.indexOf('data-ckspr="' + n + '" title');
  assert.ok(pos('a1') >= 0 && pos('a1') < pos('z') && pos('z') < pos('p1') && pos('old') === -1, 'pill order');
  // the Sprint view shows only the selected sprint: the first pill by default, else the owner's pick while it is live
  assert.ok(ord.includes('<button class="ck-spp cur" role="listitem" data-ckspr="a1"'), 'the first pill is selected');
  assert.ok(ord.includes('data-ckfold="sp:a1" open') && !ord.includes('data-ckfold="sp:z"') && !ord.includes('data-ckfold="sp:p1"'), 'only the card of a1');
  assert.ok(!ord.includes('ck-sp-grp') && !ord.includes('ck-sp-count'), 'no group headings and no count line');
  t.setPick('z');
  const picked = t.checklistHtml(base({ sprints: [future({ name: 'z', status: 'paused' }), future({ name: 'a1' })] }));
  assert.ok(picked.includes('<button class="ck-spp cur" role="listitem" data-ckspr="z"') && picked.includes('data-ckfold="sp:z" open') && !picked.includes('data-ckfold="sp:a1"'),
    'a picked paused sprint shows alone and open');
  t.setPick('gone');
  assert.ok(t.checklistHtml(base({ sprints: [future({ name: 'a1' })] })).includes('data-ckfold="sp:a1" open'), 'a pick that is not live falls back to the first pill');
  t.setPick('');
  // no sprints field: no Sprints box and no history, but the Sprint view (goals, questions) and a "no active sprint" card
  const c = t.checklistHtml(base());
  assert.ok(!c.includes('>Sprints</h3>') && !c.includes('Sprint history'), 'no sprints field, no Sprints box');
  assert.ok(!c.includes('ck-sppills'), 'no sprint, no pills');
  assert.ok(c.indexOf('<div class="ck-view" data-ckv="sprint" hidden>') < c.indexOf('Goals &amp; rules'), 'the goals are in the Sprint view');
  // the history is in the Sprint view, after the sprint cards
  const hist = t.checklistHtml(base({ sprints: [future(), sprintItem({ name: 'old', status: 'ended' })] }));
  assert.ok(hist.indexOf('>Sprints</h3>') < hist.indexOf('Sprint history') && hist.indexOf('Sprint history') < hist.indexOf('Goals &amp; rules'));
  // two views: Now (Needs you now), Sprint (the sprints, the history and the goals); only Now shows
  const order = t.checklistHtml(base({ sprints: [future({ status: 'proposed' })], conductor: { on: true, leads: [], go: [] } }));
  const at2 = (x) => order.indexOf(x);
  assert.ok(at2('<div class="ck-view" data-ckv="now">') < at2('Needs you now') && at2('Needs you now') < at2('<div class="ck-view" data-ckv="sprint" hidden>') &&
    at2('<div class="ck-view" data-ckv="sprint" hidden>') < at2('>Sprints</h3>') && at2('>Sprints</h3>') < at2('Goals &amp; rules') && at2('<h3>Questions') === -1,
    'the views and their parts');
  assert.ok(!order.includes('data-ckv="tickets"') && !order.includes('<h3>Tickets</h3>'), 'no Tickets view');
  // the Now view ends with one line of the active sprint: its count, what is next and Open sprint
  const nowLine = t.checklistHtml(base({ sprints: [future()] }));
  assert.ok(nowLine.includes('<div class="ck-nowsp"><div class="ck-nowsp-h"><i class="ck-sdot ok" aria-hidden="true"></i><b>Sprint lang-demo</b><span class="dim">1/4 done · ') && /1\/4 done · [^<]+ left<\/span>/.test(nowLine) &&
    nowLine.includes('<button class="mini" data-ckspr="lang-demo">Open sprint</button>') && nowLine.includes('<b>Next:</b> <span class="ck-tk-ref">#42</span> Language picker <span class="ck-nx-who warn">you</span>'));
  assert.ok(nowLine.indexOf('ck-nowsp') < nowLine.indexOf('data-ckv="sprint"'), 'the sprint line is in the Now view');
});

test('the page: checklistHtml groups Needs you now by action, sorts the merges by sprint item, and folds the goals and questions', () => {
  const t = sprintPage();
  const pr = (n) => ({ number: n, state: 'OPEN', url: 'https://example.test/pull/' + n });
  const r = (slug, over = {}) => ({ project: 'acme-web', slug, title: 'T ' + slug, step: 'needs-you', pr: null, waits: null, archived: false, ...over });
  const m9 = r('m9', { pr: pr(9) }), m3 = r('m3', { pr: pr(3) }), m5 = r('m5', { pr: pr(5) }), rv = r('rv');
  const done = r('old', { step: 'done', pr: { number: 2, state: 'MERGED', url: 'https://example.test/pull/2' } });
  const parent = r('par', { step: 'planned', parent: true });
  // m9 is item 1 of the active sprint, m5 item 2; m3 is in no sprint
  const sprint = sprintItem({ deadline: Date.now() + 864e5, checkpoints: [], tickets: [
    { ref: '#41', label: 'A', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-web', slug: 'm9', step: 'needs-you', pr: null, archived: false }] },
    { ref: '#42', label: 'B', projects: [], done: false, alsoIn: [], plans: [{ project: 'acme-web', slug: 'm5', step: 'needs-you', pr: null, archived: false }] },
  ] });
  const d = { group: 'acme', projects: [{ name: 'acme-web' }], ledger: { path: '~/x', exists: false, text: '' }, questions: { items: [] }, sprints: [sprint],
    chain: { tickets: [{ key: 'x/y#41', url: null, done: false, plans: [parent, m9, done] }], untracked: [m3, m5, rv] } };
  const h = t.checklistHtml(d);
  const you = h.slice(h.indexOf('Needs you now'), h.indexOf('>Sprints</h3>'));
  // the title with its count and where the items come from; one pill and one section per action
  assert.ok(you.startsWith('Needs you now <span class="ck-cnt">4</span></h3><span class="ck-you-scope">lang-demo + backlog</span>'));
  assert.ok(you.includes('data-ck-you-tab="all">All (4)</button>') && you.includes('data-ck-you-tab="merge">Merge (3)</button>') && you.includes('data-ck-you-tab="review">Review plan (1)</button>'));
  assert.ok(you.includes('<div class="ck-sec ck-ysec-merge"><div class="ck-sec-h"><b>Merge (3)</b><span class="ck-sec-hint">sprint items first</span></div>'));
  assert.ok(you.includes('<div class="ck-sec ck-ysec-review"><div class="ck-sec-h"><b>Review a plan (1)</b>'));
  assert.ok(!you.includes('ck-ask') && !you.includes('ck-ysec-confirm') && !you.includes('ck-ysec-triage') && !you.includes('data-ck-you-tab="answer"'), 'an empty kind does not show');
  // the merges: sprint items first in ticket order, then by PR number; each row is numbered and links its PR
  const order = ['m9', 'm5', 'm3'].map((x) => you.indexOf('data-sopen="acme-web/' + x + '"'));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], 'the merge order: ' + order);
  assert.ok(you.includes('<div class="ck-yrow"><span class="ppill">acme-web</span><a class="ck-yt" href="#" data-sopen="acme-web/m9" title="T m9">T m9</a>' +
    '<span class="ck-ytag"><span class="chip">sprint lang-demo · item 1</span></span><a class="ck-pr" href="https://example.test/pull/9" target="_blank">PR #9 ↗</a></div>'));
  // the plan with no open PR is in Review a plan, with a Review button and no PR link
  assert.ok(you.includes('data-sopen="acme-web/rv" title="T rv">T rv</a><span class="ck-ytag"></span><button class="mini ck-review" data-sopen="acme-web/rv">Review</button></div>'));
  // a pill shows one kind; a pill of a kind with no items shows all
  t.setYouTab('review');
  const onlyRv = t.checklistHtml(d);
  assert.ok(onlyRv.includes('ck-ysec-review') && !onlyRv.includes('ck-ysec-merge') && onlyRv.includes('<button class="ck-pill cur" role="tab" aria-selected="true" data-ck-you-tab="review">'));
  t.setYouTab('confirm');
  assert.ok(t.checklistHtml(d).includes('ck-ysec-merge'), 'an empty kind shows all');
  t.setYouTab('all');
  // a planned (parent) plan and a done plan are in no list: the checklist has no Tickets box
  assert.ok(!h.includes('acme-web/par') && !h.includes('acme-web/old'));
  // the reference parts fold: closed by default, open after the owner opens them (ckOpenAttr reads ckFolds)
  assert.ok(h.includes('<details class="ck-box ck-fold" data-ckfold="goals"><summary><h3>Goals &amp; rules'));
  assert.ok(!h.includes('data-ckfold="questions"'), 'no Questions box');
});

test('the page: ckOpenAttr keeps the owner\'s fold, and ckChatTabsHtml shows one tab per chat with its state', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const t = new Function('projPill', [TEXT_SRC.esc, pick(/^const escA = .*$/m), pick(/^const ckFolds = .*$/m), pick(/^const ckOpenAttr = .*$/m),
    pick(/^const ckLeadState = .*$/m), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function ckChatTabsHtml\(K, ckChat\) \{[\s\S]*?\n\}$/m),
    'return { ckFolds, ckOpenAttr, ckChatTabsHtml };'].join('\n'))((name) => '<span class="ppill">' + name + '</span>');
  assert.equal(t.ckOpenAttr('goals', false), '');
  assert.equal(t.ckOpenAttr('you-merge', true), ' open');
  t.ckFolds.set('goals', true); t.ckFolds.set('you-merge', false);
  assert.equal(t.ckOpenAttr('goals', false), ' open', 'the owner opened it');
  assert.equal(t.ckOpenAttr('you-merge', true), '', 'the owner closed it');
  // acme-api has no lead field (an older server): slot lead
  const K = { live: true, busy: false, asks: false, leads: [
    { project: 'acme-api', live: false, busy: false, asks: false }, { project: 'acme-web', lead: 'lead', live: true, busy: true, asks: false },
    { project: 'acme-e2e', lead: 'lead', live: true, busy: false, asks: true }] };
  const h = t.ckChatTabsHtml(K, null);
  assert.ok(h.startsWith('<button class="cktab cur" data-lead="" aria-pressed="true" title="idle"><i class="ckdot idle" aria-hidden="true"></i>Conductor</button>'));
  assert.ok(h.includes('<button class="cktab" data-lead="acme-api" data-slot="lead" aria-pressed="false" title="closed"><i class="ckdot off" aria-hidden="true"></i><span class="ppill">acme-api</span> lead</button>'));
  assert.ok(h.includes('data-lead="acme-web" data-slot="lead" aria-pressed="false" title="working"><i class="ckdot busy"'));
  assert.ok(h.includes('data-lead="acme-e2e" data-slot="lead" aria-pressed="false" title="asks you"><i class="ckdot asks"'));
  assert.ok(h.includes('<span class="ppill">acme-web</span> lead<span class="cktab-st busy">working</span></button>'), 'a working tab shows the word');
  assert.ok(h.includes('<span class="ppill">acme-e2e</span> lead<span class="cktab-st asks">asks you</span></button>'), 'an asking tab shows the word');
  const w = t.ckChatTabsHtml(K, { project: 'acme-web', slug: 'lead' });
  assert.ok(w.includes('<button class="cktab cur" data-lead="acme-web" data-slot="lead" aria-pressed="true"') && w.includes('<button class="cktab" data-lead="" aria-pressed="false"'), 'the lead tab is the current one');
  // plan 3f D6: one tab per slot of a repo, each with its slot; only the shown slot is the current one
  const K2 = { live: true, leads: [{ project: 'acme-web', lead: 'lead', live: true }, { project: 'acme-web', lead: 'lead-2', live: true, asks: true }] };
  const w2 = t.ckChatTabsHtml(K2, { project: 'acme-web', slug: 'lead-2' });
  assert.ok(w2.includes('<button class="cktab" data-lead="acme-web" data-slot="lead" aria-pressed="false" title="idle"><i class="ckdot idle" aria-hidden="true"></i><span class="ppill">acme-web</span> lead</button>'));
  assert.ok(w2.includes('<button class="cktab cur" data-lead="acme-web" data-slot="lead-2" aria-pressed="true" title="asks you"><i class="ckdot asks" aria-hidden="true"></i><span class="ppill">acme-web</span> lead-2<span class="cktab-st asks">asks you</span></button>'));
  assert.ok(!t.ckChatTabsHtml({ leads: [{ project: 'x', lead: '<b>', live: false }] }, null).includes('<b>'), 'the slot is escaped');
  assert.ok(t.ckChatTabsHtml({ asks: true, leads: [] }, null).includes('title="asks you"><i class="ckdot asks"'));
  assert.equal(t.ckChatTabsHtml(null, null), '', 'no conductor field, no tabs');
  assert.ok(!t.ckChatTabsHtml({ leads: [{ project: '<b>x</b>', live: false }] }, null).includes('data-lead="<b>'), 'the project is escaped in the attribute');
});

test('the page: ledgerBody, groupNameFor and the group bar', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const t = new Function([TEXT_SRC.esc, pick(/^const escA = .*$/m), pick(/^const groupNameFor = [\s\S]*?;$/m),
    pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m), pick(/^const groupFold = [\s\S]*?;$/m),
    pick(/^function groupFoldNext\(g, names, closed\) \{[\s\S]*?\n\}$/m), pick(/^const FOLD_SVG = [\s\S]*?;$/m), pick(/^const GROUP_FOLD = \{[\s\S]*?\n\};$/m),
    pick(/^function groupBarHtml\(group, info, on, fold = 'open', repos = 0\) \{[\s\S]*?\n\}$/m),
    'return { ledgerBody, groupNameFor, groupBarHtml, groupFold, groupFoldNext };'].join('\n'))();
  assert.equal(t.ledgerBody(''), '');
  assert.equal(t.ledgerBody('# Ledger: g\n\nGoals, holds and notes of this group. The dashboard computes the tickets, plans and PRs by itself.\n\n## Goals\n\n## Holds\n\n## Notes\n'), '');
  assert.equal(t.ledgerBody('# Ledger: g\r\n\r\n## Goals\r\n\r\n- Ship\r\n\r\n## Holds\r\n\r\n## Notes\r\n\r\nA note\r\n'), '## Goals\n\n- Ship\n\n## Notes\n\nA note');
  assert.equal(t.ledgerBody('Intro text\n\n## Goals\n\n- Ship\n'), 'Intro text\n\n## Goals\n\n- Ship', 'own text before the first section stays');

  assert.equal(t.groupNameFor('Acme'), 'acme');
  assert.equal(t.groupNameFor('Acme Corp / EU'), 'acme-corp-eu');
  assert.equal(t.groupNameFor('..'), 'group');
  assert.equal(t.groupNameFor(''), 'group');
  assert.equal(t.groupNameFor('x'.repeat(60)).length, 40);

  const on = t.groupBarHtml('acme-product', { tickets: 2, needsYou: 1 }, true);
  assert.ok(on.includes('data-ckgroup="acme-product"') && on.includes('class="grpbar on"') && on.includes('aria-pressed="true"'));
  assert.ok(on.includes('☑ acme-product') && on.includes('2 tickets') && on.includes('1 needs you'));
  const off = t.groupBarHtml('a"b', { tickets: 1, needsYou: 0 }, false);
  assert.ok(off.includes('1 ticket<') && !off.includes('needs you</span>') && off.includes('data-ckgroup="a&quot;b"') && off.includes('aria-pressed="false"'));
  assert.ok(t.groupBarHtml('g', undefined, false).includes('0 tickets'), 'a state from an older server has no groupInfo');
  // the fold button is its own button beside the checklist button (a button in a button is not valid HTML)
  assert.ok(on.includes('<button class="grpfold" data-grpfold="acme-product"') && on.includes('data-fold="open"') && on.includes('</svg></button><button class="grpopen"'));
  assert.ok(!/<button[^>]*>[^<]*<button/.test(on));
  const hidden = t.groupBarHtml('acme-product', { tickets: 2, needsYou: 0 }, false, 'hide', 3);
  assert.ok(hidden.includes('data-fold="hide"') && hidden.includes('M8.5 3.5 13 8') && hidden.includes('2 tickets · 3 repos hidden'));
  assert.ok(t.groupBarHtml('g', null, false, 'min', 1).includes('data-fold="min"'));
  assert.ok(!on.includes('repos hidden'), 'an open group says nothing about hidden repos');

  // one click folds the plans, the next hides the projects, the next shows all again
  const names = ['acme-api', 'acme-web'];
  const closed = new Set(['other']);
  assert.equal(t.groupFold('acme-product', names, closed), 'open');
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'min');
  assert.deepEqual([...closed].sort(), ['acme-api', 'acme-web', 'other']);
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'hide');
  assert.ok(closed.has('grp:acme-product'));
  assert.equal(t.groupFoldNext('acme-product', names, closed), 'open');
  assert.deepEqual([...closed], ['other'], 'the folds of other projects stay');
  // a project folded by hand: the group is still open until all of its projects are folded
  assert.equal(t.groupFold('acme-product', names, new Set(['acme-api'])), 'open');
  assert.equal(t.groupFold('acme-product', [], new Set()), 'open');
});

test('the page: the board form shows the board, saves the trimmed text or null, and shows a refused save', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<dialog id="boarddlg" aria-labelledby="boarddlgt"><\/dialog>/);
  const m = src.match(/^function openBoardForm\(group, current, save\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has openBoardForm');
  const el = () => ({ on: {}, hidden: true, textContent: '', value: '', addEventListener(type, fn) { this.on[type] = fn; }, select() { this.selected = true; } });
  const make = () => {
    const D = { innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    const els = { boarddlg: D, boardcancel: el(), boardform: el(), boardval: el(), boarderr: el() };
    return { D, els };
  };
  const run = (w, group, current, save) => new Function('byId', 'esc', 'escA', 'group', 'current', 'save',
    m[0] + '\nopenBoardForm(group, current, save);')((id) => w.els[id], (x) => String(x).replace(/</g, '&lt;'), (x) => String(x).replace(/"/g, '&quot;'), group, current, save);
  const submit = (w) => w.els.boardform.on.submit({ preventDefault() {} });
  // the form opens with the escaped group and board, and the field is selected
  const saves = [];
  let w = make();
  run(w, 'acme<b>', 'example/1"x', async (b) => { saves.push(b); return ''; });
  assert.equal(w.D.open, true);
  assert.ok(w.D.innerHTML.includes('GitHub board of acme&lt;b>') && w.D.innerHTML.includes('value="example/1&quot;x"'), w.D.innerHTML);
  assert.equal(w.els.boardval.selected, true);
  // Save gives the trimmed text and closes; an empty field gives null
  w.els.boardval.value = '  example/2 ';
  await submit(w);
  assert.deepEqual(saves, ['example/2']);
  assert.equal(w.D.open, false);
  w = make();
  run(w, 'acme', 'example/2', async (b) => { saves.push(b); return ''; });
  w.els.boardval.value = '   ';
  await submit(w);
  assert.deepEqual(saves, ['example/2', null]);
  // a refused save keeps the form open and shows the error
  w = make();
  run(w, 'acme', '', async () => 'bad board');
  w.els.boardval.value = 'a/b/1';
  await submit(w);
  assert.equal(w.D.open, true);
  assert.deepEqual([w.els.boarderr.hidden, w.els.boarderr.textContent], [false, 'bad board']);
  // Cancel closes and saves nothing
  w = make();
  run(w, 'acme', 'example/1', async (b) => { saves.push(b); return ''; });
  w.els.boardcancel.on.click();
  assert.equal(w.D.open, false);
  assert.equal(saves.length, 2);
});

test('the page: the PO logins form splits the logins, saves an empty list, and shows a refused save', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function openTrustedForm\(group, current, save\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has openTrustedForm');
  const el = () => ({ on: {}, hidden: true, textContent: '', value: '', addEventListener(type, fn) { this.on[type] = fn; }, select() { this.selected = true; } });
  const make = () => {
    const D = { innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    return { D, els: { boarddlg: D, trustcancel: el(), trustform: el(), trustval: el(), trusterr: el() } };
  };
  const run = (w, group, current, save) => new Function('byId', 'esc', 'escA', 'group', 'current', 'save',
    m[0] + '\nopenTrustedForm(group, current, save);')((id) => w.els[id], (x) => String(x).replace(/</g, '&lt;'), (x) => String(x).replace(/"/g, '&quot;'), group, current, save);
  const submit = (w) => w.els.trustform.on.submit({ preventDefault() {} });
  const saves = [];
  let w = make();
  run(w, 'acme<b>', 'ana-po"x', async (b) => { saves.push(b); return ''; });
  assert.equal(w.D.open, true);
  assert.ok(w.D.innerHTML.includes('PO logins of acme&lt;b>') && w.D.innerHTML.includes('value="ana-po&quot;x"'), w.D.innerHTML);
  assert.equal(w.els.trustval.selected, true);
  // spaces, commas and semicolons split the logins; an empty field saves an empty list
  w.els.trustval.value = ' ana-po, bea-po;cid-po  ';
  await submit(w);
  w = make();
  run(w, 'acme', '', async (b) => { saves.push(b); return ''; });
  w.els.trustval.value = '  ';
  await submit(w);
  assert.deepEqual(saves, [['ana-po', 'bea-po', 'cid-po'], []]);
  assert.equal(w.D.open, false);
  // a refused save keeps the form open and shows the error
  w = make();
  run(w, 'acme', '', async () => 'bad login: a b');
  w.els.trustval.value = 'x';
  await submit(w);
  assert.equal(w.D.open, true);
  assert.deepEqual([w.els.trusterr.hidden, w.els.trusterr.textContent], [false, 'bad login: a b']);
  // Cancel closes and saves nothing
  w = make();
  run(w, 'acme', 'ana-po', async (b) => { saves.push(b); return ''; });
  w.els.trustcancel.on.click();
  assert.equal(w.D.open, false);
  assert.equal(saves.length, 2);
  // the conductor settings open it and post to /api/questions/trusted
  assert.match(src, /openTrustedForm\(pick, trustBtn\.dataset\.trusted \|\| '', async \(logins\) => \{\n\s*try \{\n\s*const r = await post\('\/api\/questions\/trusted', \{ group: pick, trustedLogins: logins \}\);/);
});

test('the page: the group form, the group bar and the ⋯ Checklist all show the checklist in the right area', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<dialog id="grpdlg" aria-labelledby="grpdlgt"><\/dialog>/);
  assert.match(src, /querySelectorAll\('\[data-ckgroup\]'\)\.forEach\(\(el\) =>\s*el\.addEventListener\('click', \(\) => showChecklist\(el\.dataset\.ckgroup\)\)\);/);
  assert.match(src, /querySelectorAll\('\[data-grpadd\]'\)\.forEach\(\(el\) =>\s*el\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); openGroupForm\(el\.dataset\.grpadd\); \}\)\);/);
  assert.match(src, /byId\('checkBtn'\)\.addEventListener\('click', \(\) => showChecklist\(\)\);/);
  // the fold button moves the group one fold on and keeps it in the folds the page remembers
  assert.match(src, /groupFoldNext\(g, state\.filter\(\(s\) => s\.group === g\)\.map\(\(s\) => s\.name\), collapsedProjects\);\s*saveCollapsed\(\); renderList\(\);/);
  // a hidden group shows its cards for a search, and a plan opened from a tab or the palette shows the group again
  assert.match(src, /const cards = fold === 'hide' && !filtering \? '' :/);
  assert.match(src, /if \(g\) folds\.push\('grp:' \+ g\);/);
  // the form saves through the Settings save, and a shortcut does nothing while it is open
  assert.match(src, /for \(const entry of reg\) if \(names\.includes\(entry\.name\)\) entry\.group = group;/);
  assert.match(src, /byId\('seldlg'\)\.open \|\| byId\('grpdlg'\)\.open[ ;]/);
  // ⚙ Settings suggests the existing groups
  assert.match(src, /list="grplist"/);
  assert.match(src, /'<datalist id="grplist">'/);
});

test('the page: drag a project onto a group box to join it, or onto a client name to leave its group', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'app.js has ' + re); return m[0]; };
  const t = new Function([pick(/^const groupOffer = .*$/m), pick(/^function projDropGroup\(el, proj\) \{[\s\S]*?\n\}$/m),
    pick(/^const FOLD_SVG = [\s\S]*?;$/m), pick(/^const GROUP_FOLD = \{[\s\S]*?\n\};$/m),
    'return { groupOffer, projDropGroup, GROUP_FOLD };'].join('\n'))();
  // a fake element: closest() finds the first ancestor that the selector names
  const node = (chain) => ({ closest: (sel) => chain.find((n) => sel.split(',').some((s) => n.is(s.trim()))) || null });
  const box = (g) => ({ is: (s) => s === '[data-grp]', dataset: { grp: g } });
  const head = { is: (s) => s === '.ghead[data-client]', dataset: { client: 'Acme' } };
  const plain = { is: () => false };
  const api = { name: 'acme-api', group: 'acme-product' }, e2e = { name: 'acme-e2e', group: '' };
  assert.equal(t.projDropGroup(node([plain, box('acme-product')]), e2e), 'acme-product', 'a project without a group joins the box');
  assert.equal(t.projDropGroup(node([box('beta')]), api), 'beta', 'a project moves to another group');
  assert.equal(t.projDropGroup(node([box('acme-product')]), api), null, 'its own group: nothing changes');
  assert.equal(t.projDropGroup(node([head]), api), '', 'a client name takes the project out of its group');
  assert.equal(t.projDropGroup(node([head]), e2e), null, 'a project without a group: the client name changes nothing');
  assert.equal(t.projDropGroup(node([plain]), e2e), null);
  assert.equal(t.projDropGroup(null, e2e), null);
  assert.equal(t.projDropGroup(node([box('g')]), null), null, 'no drag on its way');

  const st = [{ client: 'Acme', group: '' }, { client: 'Acme', group: '' }, { client: 'Beta', group: '' }, { client: 'Beta', group: 'b' }];
  assert.equal(t.groupOffer('Acme', st), true, 'two projects without a group: the link shows');
  assert.equal(t.groupOffer('Beta', st), false, 'one project without a group: no link');

  // the three fold drawings share one 16 × 16 box, so each sits in the middle of its button
  for (const [svg] of Object.values(t.GROUP_FOLD)) assert.match(svg, /^<svg viewBox="0 0 16 16"/);
  assert.match(css, /\.grpfold \{[^}]*display:inline-flex; align-items:center; justify-content:center;[^}]*padding:0;/);

  // the project header is the handle; the form and the drop save the same way
  assert.match(src, /data-toggle="' \+ escA\(pr\) \+ '" draggable="true" data-drag-proj="'/);
  assert.match(src, /const r = await saveGroups\(picked, name\);/);
  assert.match(src, /const r = await saveGroups\(\[proj\.name\], g\);/);
  assert.match(src, /'<div class="grpbox' \+ \(cards \? '' : ' folded'\) \+ '" data-grp="' \+ escA\(g\) \+ '">'/);
});

test('the page: a clicked button that starts a request shows a spinner and takes no more clicks until it answers', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.js'), 'utf8');
  const m = src.match(/^function trackButtonFetches\(doc, realFetch, later\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'app.js has trackButtonFetches');
  assert.match(src, /window\.fetch = trackButtonFetches\(document,/, 'the page wraps its fetch');
  const io = src.match(/^function iconOnly\(b\) \{[\s\S]*?\n\}$/m);
  assert.ok(io, 'app.js has iconOnly');
  const track = new Function(io[0] + '\n' + m[0] + '\nreturn trackButtonFetches;')();
  const makeBtn = (childNodes = [{ nodeName: '#text', textContent: 'Save' }]) => {
    const cls = new Set(), attrs = {};
    const b = { classList: { add: (c) => cls.add(c), remove: (...cs) => cs.forEach((c) => cls.delete(c)), has: (c) => cls.has(c),
      toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) },
      setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs, childNodes };
    b.closest = (sel) => (sel === 'button' ? b : null);
    return b;
  };
  let capture = null, laters = [], answers = [], fails = [], handlerRuns = 0;
  const doc = { addEventListener: (type, fn, cap) => { if (type === 'click' && cap) capture = fn; } };
  const realFetch = () => new Promise((res, rej) => { answers.push(res); fails.push(rej); });
  const f = track(doc, realFetch, (fn) => laters.push(fn));
  const click = (target) => {
    const e = { target, stopped: false, preventDefault() {}, stopImmediatePropagation() { this.stopped = true; } };
    capture(e);
    if (!e.stopped) { handlerRuns++; return true; }
    return false;
  };
  const tick = () => { laters.splice(0).forEach((fn) => fn()); };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  const b = makeBtn();
  assert.equal(click(b), true);
  const r1 = f('/api/x'), r2 = f('/api/y');
  tick();
  assert.ok(b.classList.has('loading'), 'the button shows the spinner');
  assert.equal(b.attrs['aria-busy'], 'true');
  assert.equal(click(b), false, 'a second click is blocked');
  answers[0]('one'); await flush();
  assert.ok(b.classList.has('loading'), 'it waits for every request it started');
  answers[1]('two'); await flush();
  assert.equal(await r1, 'one'); assert.equal(await r2, 'two');
  assert.ok(!b.classList.has('loading'), 'the spinner goes away when the requests answer');
  assert.equal(b.attrs['aria-busy'], undefined);
  assert.equal(click(b), true, 'the button takes clicks again');
  tick();

  // a request after the click turn (a poll) holds no button
  const c = makeBtn();
  click(c); tick(); f('/api/state');
  assert.ok(!c.classList.has('loading'));
  // a failed request frees the button too
  const d = makeBtn();
  click(d); const rd = f('/api/z'); tick();
  assert.ok(d.classList.has('loading'));
  fails[fails.length - 1](new Error('offline'));
  await assert.rejects(rd, /offline/, 'the caller still sees the error');
  await flush();
  assert.ok(!d.classList.has('loading'), 'a failed request frees the button');
  assert.equal(click(d), true);
  tick();
  assert.ok(!b.classList.has('iconload'), 'a button with a label keeps its spinner after the label');

  // a button with only an icon: the spinner takes the icon's place, and leaves with the request
  const ic = makeBtn([{ nodeName: '#text', textContent: ' ' }, { nodeName: 'svg', textContent: '' }]);
  click(ic); f('/api/pr-refresh'); tick();
  assert.ok(ic.classList.has('loading') && ic.classList.has('iconload'));
  answers[answers.length - 1]('ok'); await flush();
  assert.ok(!ic.classList.has('loading') && !ic.classList.has('iconload'));
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'app.css'), 'utf8');
  assert.match(css, /button\.loading\.iconload > svg \{ visibility:hidden; \}/);
  assert.match(css, /button\.loading\.iconload::after \{ position:absolute; inset:0; margin:auto; \}/);
});
