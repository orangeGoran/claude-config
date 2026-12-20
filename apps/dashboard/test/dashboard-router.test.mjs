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
import { ENGINE_STEPS, ENGINE_VALUE_LABELS } from '../engines.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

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

  // a link on another site (the sprint issue on GitHub) opens the page itself, and nothing else
  const nav = { Host: self, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
  assert.equal(await raw('GET', '/?checklist=shipyard', nav), 200);
  assert.equal(await raw('GET', '/api/state', nav), 403, 'an API read from a link stays refused');
  assert.equal(await raw('GET', '/dashboard', nav), 403, 'only the path / opens from a link');
  assert.equal(await raw('GET', '/', { ...nav, 'Sec-Fetch-Dest': 'iframe' }), 403, 'a frame on another site stays refused');
  assert.equal(await raw('GET', '/', { ...nav, 'Sec-Fetch-Mode': 'no-cors' }), 403);
  assert.equal(await raw('POST', '/', { ...nav, 'Content-Type': 'text/plain' }, '{}'), 403, 'a form POST from another site stays refused');
  assert.equal(await raw('POST', '/api/launchers', { ...nav, 'Content-Type': 'text/plain' }, launchers), 403);
  assert.equal(await registry(), before, 'nothing was saved');

  // the dashboard's own page, under every local name it is served on
  assert.equal(await raw('GET', '/api/state', { Host: self, 'Sec-Fetch-Site': 'same-origin' }), 200);
  assert.equal(await raw('GET', '/api/state', { Host: `localhost:${port}` }), 200);
  assert.equal(await raw('GET', '/', { Host: `shipyard.localhost:${port}`, 'Sec-Fetch-Site': 'none' }), 200);
  assert.equal(await raw('POST', '/api/meta', { Host: self, Origin: `http://${self}`, 'Content-Type': 'application/json' },
    JSON.stringify({ project: 'demo', slug: 'demo-plan', status: 'todo', tags: [] })), 200);
});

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

test('GET and POST /api/engines: defaults, a saved value, and 400 for a bad step or value', async () => {
  const f = path.join(home, '.claude', 'pipeline-dashboard', 'engines.json');
  const engines = async () => (await (await get('/api/engines')).json()).engines;
  // every step claude, with the given steps changed
  const all = (over = {}) => ({ ...Object.fromEntries(ENGINE_STEPS.map((s) => [s, 'claude'])), ...over });
  try {
    rmSync(f, { force: true });
    const first = await (await get('/api/engines')).json();
    assert.deepEqual(first.engines, all());
    assert.deepEqual(first.steps, ['implement', 'test', 'code-review', 'test-review']);
    assert.deepEqual(first.values, ['claude', 'codex']);
    assert.deepEqual(first.valueLabels['code-review'], ENGINE_VALUE_LABELS['code-review']);
    assert.ok('claude-lean' in first.valueLabels['code-review'], 'the claude-lean label');
    assert.equal(first.nearPct, 90);
    assert.equal(typeof first.codex, 'object');
    assert.ok(first.codex && Array.isArray(first.codex.windows));
    assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/engines', JSON.stringify({ engines: { 'test-review': 'codex' } }))),
      { status: 200, body: { ok: true, engines: all({ 'test-review': 'codex' }) } });
    assert.equal((await engines())['test-review'], 'codex');
    // a merge: the steps that the POST does not name keep their saved values
    assert.equal((await rtSend('POST', '/api/engines', JSON.stringify({ engines: { 'code-review': 'codex' } }))).status, 200);
    const saved = all({ 'code-review': 'codex', 'test-review': 'codex' });
    assert.deepEqual(await engines(), saved);
    for (const body of [{ engines: [] }, { engines: { 'test-review': 'gpt' } }, { engines: { deploy: 'codex' } }, {}])
      assert.deepEqual(await rtAnswer(await rtSend('POST', '/api/engines', JSON.stringify(body))),
        { status: 400, body: { error: 'bad engines' } }, JSON.stringify(body));
    assert.deepEqual(await engines(), saved, 'the 400s saved nothing');
    assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), saved);
  } finally { rmSync(f, { force: true }); }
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
  const github = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'pr', 'routes.mjs'), 'utf8');
  const row = (p) => pageBlock(github, "path: '" + p + "'", '}) },');
  assert.match(row('/api/local-push'), /await localPush\(proj, b\.slug, b\)/);
  assert.doesNotMatch(row('/api/local-push'), /localDiscard/);
  assert.match(row('/api/local-discard'), /await localDiscard\(proj, b\.slug, b\)/);
  assert.doesNotMatch(row('/api/local-discard'), /localPush/);
});

test('route table: the PR, board and local changes rows live in features/pr/routes.mjs, not in server.mjs', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  for (const name of ['readBoard', 'prDetail', 'runPrAction', 'localFor']) assert.doesNotMatch(src, new RegExp('const ' + name + ' '), name);
  for (const p of ['/api/pr', '/api/pr-diff', '/api/pr-image', '/api/pr-file', '/api/local', '/api/local-file', '/api/board',
    '/api/pr-refresh', '/api/pr-action', '/api/local-push', '/api/local-discard', '/api/questions/trusted'])
    assert.ok(!src.includes("path: '" + p + "'"), p);
  assert.ok(src.includes('...FEATURES.flatMap((entry) => features[entry.name]?.routes || [])'));
  assert.ok(!src.includes('githubRoutes(CTX)'));
});

test('the launch queue and the run actions live in features/launch/routes.mjs: server.mjs calls features.launch', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  for (const decl of ['const startFromLine', 'const runLauncher', 'const launchGeneric', 'const cleanup =', 'const runLanes'])
    assert.ok(!src.includes(decl), decl);
  for (const p of ['/api/launch', '/api/unqueue', '/api/resume', '/api/cleanup', '/api/lanes'])
    assert.ok(!src.includes("path: '" + p + "'"), p);
  for (const call of ['...FEATURES.flatMap', 'features.launch.queueTick', 'features.launch.busy()'])
    assert.ok(src.includes(call), call);
  assert.ok(readFileSync(new URL('../features/watcher/watcher.mjs', import.meta.url), 'utf8').includes('launch.withStartLock('));
  assert.match(src, /^const planWaits = /m, 'planWaits() stays in server.mjs');
  assert.match(src, /^const runTestTick = /m, 'the test tick stays in server.mjs');
});

