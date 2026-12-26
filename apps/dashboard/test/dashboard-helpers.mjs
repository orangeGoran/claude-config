// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';
import { planStamp } from '../features/contracts-jump/contracts-jump.mjs';
import { LEAD_SLUG, EVENTS_HEAD, batchText } from '../features/conductor/conductor.mjs';
import { SCOUT_NEEDS } from '../features/scout/routes.mjs';
import { FLEET_NEEDS } from '../features/fleet/routes.mjs';
import { SPRINTS_NEEDS } from '../features/sprints/routes.mjs';
import { taskLines, GITHUB_NEEDS } from '../features/pr/routes.mjs';
import { LAUNCH_NEEDS } from '../features/launch/routes.mjs';
import { FAST_LANE_NEEDS } from '../features/fast-lane/routes.mjs';
import * as insM from '../features/insights/insights-math.js';
import * as textM from '../page/js/text.js';
import * as iconsM from '../page/js/icons.js';
import * as mdM from '../page/js/markdown.js';
import { slotWaiting } from '../page/js/slot-wait.js';
import { stopServer, endRelays, chatSocks, RM_RETRY } from './teardown.mjs';
import { testTmpDir } from '../../../test/test-tmp.mjs';
export { planStamp } from '../features/contracts-jump/contracts-jump.mjs';
export { LEAD_SLUG, EVENTS_HEAD, batchText } from '../features/conductor/conductor.mjs';
export { SCOUT_NEEDS } from '../features/scout/routes.mjs';
export { FLEET_NEEDS } from '../features/fleet/routes.mjs';
export { SPRINTS_NEEDS } from '../features/sprints/routes.mjs';
export { taskLines, GITHUB_NEEDS } from '../features/pr/routes.mjs';
export { LAUNCH_NEEDS } from '../features/launch/routes.mjs';
export { FAST_LANE_NEEDS } from '../features/fast-lane/routes.mjs';
export * as insM from '../features/insights/insights-math.js';
export * as textM from '../page/js/text.js';
export * as mdM from '../page/js/markdown.js';
export { slotWaiting } from '../page/js/slot-wait.js';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

let tmp, home, repo, plansDir, port, qaPort, server, ghDir, usageApi;

// a stand-in for the gh CLI: answers from files in ghDir and logs every call, so no
// test ever talks to GitHub. Switch files in ghDir: fail-open-list fails the open-PR list (`pulls?state=open`),
// fail-pr fails the single-PR read (`pulls/<n>`), fail-pr-after-merge fails only the read after a merge in
// runPrAction() (`pulls/<n>` with the --jq `{baseRefName: .base.ref, headRefName: .head.ref}`)
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_GH_DIR, a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'calls.log'), a.join(' ') + '\\n');
const body = path.join(dir, 'body.md');
const failIf = (n) => { if (fs.existsSync(path.join(dir, n))) { process.stderr.write('HTTP 502: ' + n); process.exit(1); } };
if (a[0] === 'api' && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\?state=open/.test(a[1])) failIf('fail-open-list');
if (a[0] === 'api' && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\/\\d+$/.test(a[1])) failIf('fail-pr');
if (a[0] === 'api' && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\/\\d+$/.test(a[1]) && a[2] === '--jq' && a[3] === '{baseRefName: .base.ref, headRefName: .head.ref}') failIf('fail-pr-after-merge');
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
if (process.env.CLAUDE_CONFIG_DIR) note('account ' + path.basename(process.env.CLAUDE_CONFIG_DIR));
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
    env: { ...process.env, HOME: home, DASH_CLAUDE_DIR: '', DASH_PORT: String(p), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1',
           QA_REPORTS_PORT: String(q), QA_HOME: '', CLAUDE_TMP: path.join(tmp, 'claude-tmp'),
           // Build and install runs the fake build program (fakeBuild below), never the real swiftc build
           DASH_BUILD_APP: path.join(ghDir, 'bin', 'fake-build'),
           // the collector repo: a throwaway repo, never the real checkout
           DASH_COLLECT_REPO: path.join(tmp, 'collect-repo'),
           // the test line: a throwaway pool, never the real ~/.cache/claude-check-slots
           CHECK_SLOT_DIR: path.join(tmp, 'check-slots'),
           PATH: path.join(ghDir, 'bin') + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, SCOUT_NO_NOTIFY: '1',
           // the watcher has its own test (watcher-*.test.mjs): its gh calls would change the counts here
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
// stops the server and its own children (not the detached ones), and waits for its exit (test/teardown.mjs)
const stop = stopServer;

const get = async (p) => fetch(`http://127.0.0.1:${port}${p}`);
// what the browser gets: the page shell, then the page script served at /page/js/main.js (the order of the inlined page of before)
const pageText = async () => (await (await get('/')).text()) + '\n' + (await (await get('/page/js/main.js')).text());
const post = (p, data) => fetch(`http://127.0.0.1:${port}${p}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
}).then((r) => r.json());
const state = async () => (await get('/api/state')).json();
const onlyPlan = async () => (await state())[0].plans[0];

const setup = async () => {
  // the real path (/private/var on macOS): the fake claude names its transcript folder after its cwd.
  // testTmpDir() gives the real path, and refuses a temp folder inside a project (issue #322)
  tmp = testTmpDir('plans-dash-test-');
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
};

const cleanup = async (activeServer) => {
  await stop(activeServer);
  usageApi?.close();
  // chats outlive the server on purpose (apps/dashboard/chat-relay.mjs): end the ones this run left, and wait for their end
  if (home) await endRelays(chatSocks([path.join(home, '.claude', 'pipeline-dashboard', 'chats', String(port))]));
  if (tmp) rmSync(tmp, RM_RETRY);
};
const pageBlock = (page, from, to) => {
  const a = page.indexOf(from), b = page.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `the page has ${from} … ${to}`);
  return page.slice(a, b);
};
// the real BT and esc of the page (page/js/text.js) and the line icons (page/js/icons.js: ICONS, icon(), setIconText(), which
// needs esc), as source text for a harness that builds a new Function
const TEXT_SRC = { BT: 'const BT = ' + JSON.stringify(textM.BT) + ';', esc: 'const esc = ' + textM.esc + ';',
  icon: 'const ICONS = ' + JSON.stringify(iconsM.ICONS) + ';\n' + iconsM.icon + '\n' + iconsM.setIconText };

// fetch() forbids setting Host, so raw http.request plays the hostile browser here
const raw = (method, p, headers, data, toPort = port) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port: toPort, method, path: p, headers }, (res) => {
    res.resume(); res.on('end', () => resolve(res.statusCode));
  });
  r.on('error', reject);
  r.end(data);
});

// ---- the route table (server.mjs ROUTES, router.mjs findRoute()): one row per method and exact path ----
const rtSend = (method, p, bodyText) => fetch(`http://127.0.0.1:${port}${p}`, {
  method, headers: { 'Content-Type': 'application/json' }, body: bodyText,
});
const rtAnswer = async (r) => ({ status: r.status, body: await r.json() });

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


export { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles };
