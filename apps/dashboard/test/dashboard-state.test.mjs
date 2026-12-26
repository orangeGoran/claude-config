// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';
import { RM_RETRY } from './teardown.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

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
  assert.match(page, /<div class="hdl"><button id="hdmenuBtn" /, 'no icon before the page switch: Mac apps show none there, and the tab has it');
});

// the page's pure functions between two marker lines, run outside the page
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
      env: { ...process.env, HOME: cacheHome, DASH_CLAUDE_DIR: '', DASH_PORT: String(cachePort), QA_REPORTS_PORT: String(cacheQaPort),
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
    rmSync(box, RM_RETRY);
  }
});

test('/api/state?stale=1: the last build at once, a new build after a click on the page, and no other sites', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-stale-')));
  let child;
  try {
    const sHome = path.join(box, 'home'), sRepo = path.join(box, 'repo'), sPlans = path.join(sRepo, '.plans');
    mkdirSync(path.join(sHome, '.claude'), { recursive: true });
    mkdirSync(sPlans, { recursive: true });
    mkdirSync(path.join(sRepo, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(sRepo, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(path.join(sPlans, 'one.md'), '# Plan: One\n');
    writeFileSync(path.join(sHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'stale', client: 'Test', root: sRepo, plansDir: sPlans, launchers: [] }],
    }));
    // a slow ps: a build needs 0.5 s or more, so an answer from a new build cannot look like the last one
    mkdirSync(path.join(box, 'bin'));
    writeFileSync(path.join(box, 'bin', 'ps'), '#!/bin/sh\ncase "$1" in -axww) sleep 0.5; exit 0;; esac\nexec /bin/ps "$@"\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    let sPort, base;
    const at = (p, init) => fetch(base + p, init);
    const startStale = async (staleMs) => {
      sPort = await freePort();
      base = `http://127.0.0.1:${sPort}`;
      child = spawn(process.execPath, [SCRIPT], {
        env: { ...process.env, HOME: sHome, DASH_CLAUDE_DIR: '', DASH_PORT: String(sPort), QA_REPORTS_PORT: String(await freePort()),
               DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
               DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '50', DASH_STATE_STALE_MS: staleMs,
               PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
               FAKE_GH_DIR: path.join(box, 'gh') },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let err = '';
      child.stderr.on('data', (c) => (err += c));
      let up = false;
      for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
        try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
      }
      assert.ok(up, 'the stale server answers: ' + err);
    };
    await startStale('');
    const read = async (p) => {
      const r = await at(p);
      assert.equal(r.status, 200);
      const plans = (await r.json())[0].plans;
      return { n: +r.headers.get('x-state-build'), slugs: plans.map((x) => x.slug), status: plans.find((x) => x.slug === 'one').status };
    };
    const setStatus = async (status, headers = {}) => {
      const r = await at('/api/meta', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ project: 'stale', slug: 'one', status }) });
      assert.deepEqual(await r.json(), { ok: true });
    };
    const first = await read('/api/state');
    writeFileSync(path.join(sPlans, 'two.md'), '# Plan: Two\n');
    await sleep(100);
    const old = await read('/api/state?stale=1');
    assert.equal(old.n, first.n);
    assert.deepEqual(old.slugs, ['one'], 'the last build does not have the new plan');
    assert.deepEqual((await read('/api/state')).slugs, ['one', 'two']);

    // a click on the page: the next answer is from a build after it
    await setStatus('in review', { Origin: base });
    assert.equal((await read('/api/state?stale=1')).status, 'in review');

    // a POST with no Origin (a script): the page still gets the last build at once, and the new one later
    const before = await read('/api/state');
    await setStatus('approved');
    const kept = await read('/api/state?stale=1');
    assert.equal(kept.n, before.n);
    assert.equal(kept.status, 'in review');
    let last = kept;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && last.status !== 'approved'; await sleep(100)) last = await read('/api/state?stale=1');
    assert.equal(last.status, 'approved');

    // a build that starts and ends while the request of a click is open has the old status: it is no old answer after the click
    const text = JSON.stringify({ project: 'stale', slug: 'one', status: 'in review' });
    let click;
    const clicked = new Promise((ok, no) => {
      click = http.request({ host: '127.0.0.1', port: sPort, path: '/api/meta', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), Origin: base } },
      (r) => { r.resume(); r.on('end', () => ok(r.statusCode)); }).on('error', no);
    });
    click.write(text.slice(0, 10));
    await sleep(200);
    assert.equal((await read('/api/state')).status, 'approved');
    click.end(text.slice(10));
    assert.equal(await clicked, 200);
    assert.equal((await read('/api/state?stale=1')).status, 'in review');

    // fetch() cannot set Sec-Fetch-Site to another value: a plain http request
    const code = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: sPort, path: '/api/state?stale=1',
      headers: { 'Sec-Fetch-Site': 'cross-site' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
    assert.equal(code, 403);

    // DASH_STATE_STALE_MS=0 turns the old answers off
    await stop(child);
    await startStale('0');
    const n1 = (await read('/api/state?stale=1')).n;
    await sleep(100);
    assert.equal((await read('/api/state?stale=1')).n, n1 + 1);

    // the page names the state it shows (`since`): the same state is one line, another one is the whole state
    const whole = await at('/api/state?stale=1'), sig = whole.headers.get('x-state-sig');
    assert.match(sig, /^[0-9a-f]{40}$/);
    assert.ok(Array.isArray(await whole.json()));
    assert.equal(await (await at('/api/state?stale=1&since=' + sig)).text(), '{"same":true}');
    assert.ok(Array.isArray(await (await at('/api/state?stale=1&since=' + '0'.repeat(40))).json()));
    await setStatus('approved', { Origin: base });
    assert.ok(Array.isArray(await (await at('/api/state?stale=1&since=' + sig)).json()), 'a changed state comes whole');
  } finally {
    await stop(child);
    rmSync(box, RM_RETRY);
  }
});

test('/api/state keeps the disk part of a plan row in memory; a new session or report shows at once; DASH_STATE_CACHE_MS=0 keeps nothing', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-rows-')));
  let child;
  try {
    const rHome = path.join(box, 'home'), rRepo = path.join(box, 'repo'), rPlans = path.join(rRepo, '.plans');
    mkdirSync(path.join(rHome, '.claude'), { recursive: true });
    mkdirSync(path.join(rPlans, 'done'), { recursive: true });
    mkdirSync(path.join(rPlans, '.validations'));
    mkdirSync(path.join(rRepo, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(rRepo, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(path.join(rPlans, 'done', 'old-plan.md'), '# Plan: Old plan\n');
    writeFileSync(path.join(rHome, '.claude', 'pipeline-projects.json'), JSON.stringify({
      projects: [{ name: 'rows', client: 'Test', root: rRepo, plansDir: rPlans, launchers: [] }],
    }));
    // an lsof that knows no claude process: a row is not kept while the processes are not known
    mkdirSync(path.join(box, 'bin'));
    writeFileSync(path.join(box, 'bin', 'lsof'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    let base;
    const startRows = async (cacheMs) => {
      const rPort = await freePort();
      base = `http://127.0.0.1:${rPort}`;
      child = spawn(process.execPath, [SCRIPT], {
        env: { ...process.env, HOME: rHome, DASH_CLAUDE_DIR: '', DASH_PORT: String(rPort), QA_REPORTS_PORT: String(await freePort()),
               DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
               DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: cacheMs, DASH_ROW_RECHECK_MS: '600000',
               PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
               FAKE_GH_DIR: path.join(box, 'gh') },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let err = '';
      child.stderr.on('data', (c) => (err += c));
      let up = false;
      for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
        try { if ((await fetch(base + '/api/usage')).ok) { up = true; break; } } catch {}
      }
      assert.ok(up, 'the rows server answers: ' + err);
    };
    const row = async () => {
      // the shared build of 1 ms ended
      await sleep(20);
      return (await (await fetch(base + '/api/state')).json())[0].plans.find((p) => p.slug === 'old-plan');
    };
    const old = new Date(Date.now() - 3600000), older = new Date(Date.now() - 7200000);
    const put = (file, text) => { writeFileSync(file, text); utimesSync(file, old, old); };
    await startRows('1');
    const tdir = (await row()).transcriptDir;
    assert.ok(tdir.startsWith(rHome), 'the transcript folder is in the test folder');
    mkdirSync(tdir, { recursive: true });
    put(path.join(tdir, 's1.jsonl'), 'a');
    utimesSync(tdir, older, older);
    put(path.join(rPlans, '.validations', 'old-plan-validation-claude-1.md'), 'ok');
    const seen = async () => { const r = await row(); return [r.sessions.map((s) => [s.id, s.size]), r.validations]; };
    assert.deepEqual(await seen(), [[['s1', 1]], 1]);

    // the session grows with no sign in its folder: the old size proves that the row comes from memory
    put(path.join(tdir, 's1.jsonl'), 'abc');
    utimesSync(tdir, older, older);
    assert.deepEqual(await seen(), [[['s1', 1]], 1]);

    // a second round of reports, then a second session: each shows in the next answer
    put(path.join(rPlans, '.validations', 'old-plan-validation-claude-2.md'), 'ok');
    assert.equal((await seen())[1], 2);
    put(path.join(tdir, 's2.jsonl'), 'b');
    assert.deepEqual((await seen())[0].map(([id]) => id).sort(), ['s1', 's2']);

    // DASH_STATE_CACHE_MS=0 turns the memory off, also with DASH_ROW_RECHECK_MS set
    await stop(child);
    await startRows('0');
    utimesSync(tdir, older, older);
    const sizeOf = async () => (await row()).sessions.find((s) => s.id === 's1').size;
    assert.equal(await sizeOf(), 3);
    put(path.join(tdir, 's1.jsonl'), 'abcde');
    utimesSync(tdir, older, older);
    assert.equal(await sizeOf(), 5);
  } finally {
    await stop(child);
    rmSync(box, RM_RETRY);
  }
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
      env: { ...process.env, HOME: oHome, DASH_CLAUDE_DIR: '', DASH_PORT: String(oPort), QA_REPORTS_PORT: String(oQaPort),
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
    rmSync(box, RM_RETRY);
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
      env: { ...process.env, HOME: envHome, DASH_CLAUDE_DIR: '', DASH_PORT: String(envPort), QA_REPORTS_PORT: String(envQaPort),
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
      out = execFileSync(process.execPath, [path.join(path.dirname(SCRIPT), 'bin', 'state-load.mjs'), 'compare', String(port), String(envPort)],
        { encoding: 'utf8', timeout: 60000, stdio: 'pipe' });
    } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
    assert.equal(code, 1, out);
    assert.match(out, /FAIL: project names differ/);
    assert.doesNotMatch(out, /\bdemo\b/, 'the output does not name the project');
  } finally {
    await stop(child);
    rmSync(box, RM_RETRY);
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

  const ok = run('load', p, '2', '3', '--max-state-ms=60000', '--max-usage-ms=60000', '--max-gate-ms=60000');
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /\/api\/state: count [1-9]\d*/);
  assert.match(ok.out, /\/api\/usage: count [1-9]\d*/);
  assert.match(ok.out, /\/api\/launch-gate: count [1-9]\d*/);

  const slow = run('load', p, '1', '1', '--max-state-ms=0', '--max-usage-ms=60000');
  assert.equal(slow.code, 1, slow.out);
  assert.match(slow.out, /FAIL: \/api\/state max \d+ ms is at or over the limit 0 ms/);
  assert.doesNotMatch(slow.out, /launch-gate/, 'without --max-gate-ms the gate is not measured');

  const gate = run('load', p, '1', '1', '--max-state-ms=60000', '--max-usage-ms=60000', '--max-gate-ms=0');
  assert.equal(gate.code, 1, gate.out);
  assert.match(gate.out, /FAIL: \/api\/launch-gate max \d+ ms is at or over the limit 0 ms/);
  assert.equal(run('load', p, '1', '1', '--max-gate-ms').code, 2, 'the gate flag with no value is the usage');

  assert.equal(run('load', p, '0', '3').code, 2, 'clients must be 1 or more');
  assert.equal(run('load', p, '1', '1', '--max-state-ms').code, 2, 'a limit flag with no value is not the default');
  assert.equal(run('load').code, 2, 'a port is necessary');
  const noServer = run('load', String(await freePort()), '1', '1');
  assert.equal(noServer.code, 1, 'a failed request is not a fast answer: ' + noServer.out);
});

test('state-load.mjs load --stale asks for the last build; without it for a fresh one', async () => {
  const script = path.join(path.dirname(SCRIPT), 'state-load.mjs');
  const urls = [];
  const srv = http.createServer((req, res) => { urls.push(req.url); res.end('[]'); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  // not the synchronous run() of the test above: the server of this process must answer
  const run = (...args) => new Promise((ok) => execFile(process.execPath, [script, 'load', String(srv.address().port), '1', '1', ...args,
    '--max-state-ms=60000', '--max-usage-ms=60000'], { timeout: 60000 }, (e, out, errOut) => ok({ code: e ? e.code : 0, out: out + errOut })));
  const stateUrls = () => [...new Set(urls.splice(0).filter((u) => u.startsWith('/api/state')))];
  try {
    const stale = await run('--stale');
    assert.equal(stale.code, 0, stale.out);
    assert.match(stale.out, /^\/api\/state: count [1-9]/m, 'the result line keeps its name');
    assert.deepEqual(stateUrls(), ['/api/state?stale=1']);
    const plain = await run();
    assert.equal(plain.code, 0, plain.out);
    assert.deepEqual(stateUrls(), ['/api/state']);
    const bad = await run('--stale=1');
    assert.equal(bad.code, 2, bad.out);
    assert.match(bad.out, /\[--stale\]/);
    assert.deepEqual(urls, []);
  } finally { await new Promise((ok) => { srv.close(ok); srv.closeAllConnections(); }); }
});

// ---------- the unattended bootstrap upgrade (skills/bootstrap-project/scripts/upgrade-run.mjs) ----------

