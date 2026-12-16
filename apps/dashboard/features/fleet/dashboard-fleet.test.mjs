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
import { sameNameIn, writeVersioned } from '../../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from '../../test/dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from '../../test/dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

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
  const code = TEXT_SRC.esc + '\n' + TEXT_SRC.icon + '\n' + pageBlock(page, 'const escA = ', '\n') + '\n' +
    readFileSync(new URL('../../page/js/shell/scope.js', import.meta.url), 'utf8').replaceAll('export function ', 'function ') +
    readFileSync(new URL('./drawer.js', import.meta.url), 'utf8').split("const FLEET_TITLE = '")[1].replace(/^/, "const FLEET_TITLE = '").replace('export function openFleet', 'function openFleet') + 'return renderFleet;';
  const drawer = (answer, projScope) => {
    const body = { innerHTML: '', querySelectorAll: () => [] };
    const els = { logpane: { classList: { contains: () => true, add() {} } }, logtitle: { textContent: 'fleet' }, logbody: body };
    const live = new Set();
    let next = 1;
    const render = new Function('byId', 'fetch', 'setTimeout', 'clearTimeout', 'projScope', 'state', 'closeLog', 'setBack', 'post', 'alert', 'ctx', code)(
      (id) => els[id], async () => ({ json: async () => answer }),
      () => { const t = next++; live.add(t); return t; }, (t) => live.delete(t),
      projScope, [{ name: 'api' }, { name: 'web' }], () => {}, () => {}, async () => ({}), () => {}, { projScope, state: [{ name: 'api' }, { name: 'web' }] });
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
  // each row has its Exclude button with the project name; an excluded row has Include and the excluded mark
  assert.match(h, /data-fleet="exclude" data-project="api"/);
  const ex = drawer({ ...blocked, projects: [{ ...blocked.projects[1], state: 'up-to-date', excluded: true }] }, '');
  await ex.render();
  assert.match(ex.body.innerHTML, /data-fleet="include" data-project="web"[^>]*>Include<\/button>/);
  assert.match(ex.body.innerHTML, /up-to-date<\/span> <span class="dim">excluded<\/span>/);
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
  // a Claude usage hold (f.quota): one escaped warning line; with no hold, none
  assert.doesNotMatch(h, /No new upgrade runs/);
  const q = drawer({ ...blocked, quota: 'weekly quota 94% - <b>no</b> new runs' }, '');
  await q.render();
  assert.match(q.body.innerHTML, /<div class="fl-warn">No new upgrade runs: weekly quota 94% - &lt;b&gt;no&lt;\/b&gt; new runs<\/div>/);
  // an error answer (HTTP 500 { error }) draws the "no answer" text, not a broken table
  const e = drawer({ error: 'fleet error' }, '');
  await e.render();
  assert.match(e.body.innerHTML, /did not answer/);
  // the ways in: the ⋯ menu button, the palette entry, and the ?fleet=1 start link
  assert.match(pageBlock(page, '<div id="hdmenu"', '</div>'), /id="fleetBtn"[^>]*><svg class="ico"[^>]*>[\s\S]*?<\/svg>Fleet</);
  assert.match(readFileSync(new URL('../palette/palette.js', import.meta.url), 'utf8'), /\{ id: 'fleet', label: 'Fleet', run: \(\) => byId\('fleetBtn'\)\.click\(\) \}/);
  assert.match(readFileSync(new URL('../../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /get\('fleet'\)\) \{\n\s*const fleetWhenPainted = \(\) => \(firstPaint \? openFleet\(\) : setTimeout\(fleetWhenPainted, 200\)\);/);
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

