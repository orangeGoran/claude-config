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

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

const deadPid = async () => {
  const c = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => c.once('exit', r));
  return c.pid;
};
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };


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

test('the page: openUpgradeReport fetches the report of its kind and names it in the pane title', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'settings', 'panel.js'), 'utf8').replace(/^export /gm, '');
  const m = src.match(/^async function openUpgradeReport\(project, hash, kind = 'bootstrap-upgrade'\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has openUpgradeReport(project, hash, kind)');
  const els = {}, urls = [];
  const byId = (id) => (els[id] ||= { textContent: '', innerHTML: '', classList: { add() {} }, prepend() {} });
  const fetchStub = async (u) => { urls.push(u); return { text: async () => '# report' }; };
  const open = new Function('byId', 'fetch', 'md', 'setBack', 'addCopyRow', 'document',
    'const ctx = {};\n' + m[0] + '\nreturn openUpgradeReport;')(byId, fetchStub, (t) => t, () => {}, () => {}, { createElement: () => ({ style: {} }) });
  await open('acme', '0123456789abcdef');
  assert.equal(els.logtitle.textContent, 'upgrade report: [acme] 0123456789abcdef');
  await open('cc', '0123456789abcdef-2', 'bootstrap-collect');
  assert.equal(els.logtitle.textContent, 'collector report: [cc] 0123456789abcdef-2');
  assert.deepEqual(urls, ['/api/report?project=acme&slug=bootstrap-upgrade-0123456789abcdef',
    '/api/report?project=cc&slug=bootstrap-collect-0123456789abcdef-2']);
});

// the page's bootstrapCollectChip() from main.js, with its escape helpers
const collectChip = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'settings', 'panel.js'), 'utf8').replace(/^export /gm, '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  return new Function([TEXT_SRC.esc, 'const escA = (x) => esc(x).replace(/"/g, "&quot;");',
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

// the page's bootstrapUpgradeChip() from main.js, with its escape helpers
const upgradeChip = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'settings', 'panel.js'), 'utf8').replace(/^export /gm, '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.esc, 'const escA = (x) => esc(x).replace(/"/g, "&quot;");',
    pick(/^function bootstrapUpgradeChip\(project, sp\) \{[\s\S]*?\n\}$/m),
    pick(/^function bootstrapRunChip\(project, sp, run\) \{[\s\S]*?\n\}$/m),
    pick(/^function bootstrapRunButtons\(project, sp\) \{[\s\S]*?\n\}$/m)].join('\n');
  return new Function(body + '\nreturn bootstrapUpgradeChip;')();
})();
// the page's bootstrapRunButtons(): 📄 and 💬 of the last upgrade run, on the project row
const runButtons = (() => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'settings', 'panel.js'), 'utf8').replace(/^export /gm, '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  return new Function([TEXT_SRC.esc, 'const escA = (x) => esc(x).replace(/"/g, "&quot;");',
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

