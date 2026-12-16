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

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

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

test('Files of a run with no PR yet on a sprint base: the base and the diff come from the Base line of the run report', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' } });
  const root = path.join(tmp, 'noprsprint'), origin = path.join(tmp, 'noprsprint-origin.git'), slug = '20261207-120000-sprint-run';
  const wt = path.join(tmp, 'worktrees', 'noprsprint', slug);
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
  git(tmp, 'init', '-q', '--bare', origin);
  git(root, 'init', '-q', '-b', 'develop');
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nBASE_BRANCH="develop"\nexit 0\n', { mode: 0o755 });
  writeFileSync(path.join(root, 'a.txt'), 'a\n');
  writeFileSync(path.join(root, '.plans', slug + '.md'), '# Sprint run\n\n- **Base**: sprint/demo\n');
  writeFileSync(path.join(root, '.gitignore'), '.plans/auto-runs/\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', 'origin', 'develop');
  // sprint/demo has one commit more than develop
  git(root, 'checkout', '-q', '-b', 'sprint/demo');
  writeFileSync(path.join(root, 'sprint-only.txt'), 's\n');
  git(root, 'add', 'sprint-only.txt'); git(root, 'commit', '-qm', 'sprint commit');
  git(root, 'push', '-q', 'origin', 'sprint/demo');
  git(root, 'checkout', '-q', 'develop');
  git(root, 'worktree', 'add', '-q', '-b', 'auto/' + slug, wt, 'origin/sprint/demo');
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.md'),
    '# Auto-pipeline run: ' + slug + '\n\n- **Branch**: `auto/' + slug + '`\n- **Base**: `sprint/demo`\n\n## Status: RUNNING\n');
  // the run: one new file, not committed
  writeFileSync(path.join(wt, 'run.txt'), 'r\n');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'noprsprint', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    const r = await (await get('/api/local?project=noprsprint&slug=' + slug)).json();
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.noPr, true);
    assert.equal(r.base, 'sprint/demo', 'the base comes from the Base line of the run report');
    assert.match(r.vsBase, /\+\+\+ b\/run\.txt/, 'the run file is in the diff');
    assert.doesNotMatch(r.vsBase, /sprint-only\.txt/, 'the extra commit of sprint/demo is not in the diff');
    // a report Base that is not develop or sprint/<name> gives the launcher's base
    const rp = path.join(root, '.plans', 'auto-runs', slug + '.md');
    writeFileSync(rp, readFileSync(rp, 'utf8').replace('- **Base**: `sprint/demo`', '- **Base**: `staging`'));
    const bad = await (await get('/api/local?project=noprsprint&slug=' + slug)).json();
    assert.equal(bad.ok, true, JSON.stringify(bad));
    assert.equal(bad.base, 'develop', 'a bad report Base falls back to BASE_BRANCH');
  } finally { writeFileSync(reg, was); }
});

test('Files of a run with no PR yet on a stacked base: an auto/ Base with a good Final base line is the base', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' } });
  const root = path.join(tmp, 'noprstack'), origin = path.join(tmp, 'noprstack-origin.git');
  const slug = '20261216-120000-stacked-run', parent = '20261216-110000-parent-run';
  const wt = path.join(tmp, 'worktrees', 'noprstack', slug);
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
  git(tmp, 'init', '-q', '--bare', origin);
  git(root, 'init', '-q', '-b', 'develop');
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nBASE_BRANCH="develop"\nexit 0\n', { mode: 0o755 });
  writeFileSync(path.join(root, 'a.txt'), 'a\n');
  writeFileSync(path.join(root, '.plans', slug + '.md'), '# Stacked run\n');
  writeFileSync(path.join(root, '.gitignore'), '.plans/auto-runs/\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', 'origin', 'develop');
  // auto/<parent> (the branch of the open parent PR) has one commit more than develop
  git(root, 'checkout', '-q', '-b', 'auto/' + parent);
  writeFileSync(path.join(root, 'parent-only.txt'), 'p\n');
  git(root, 'add', 'parent-only.txt'); git(root, 'commit', '-qm', 'parent commit');
  git(root, 'push', '-q', 'origin', 'auto/' + parent);
  git(root, 'checkout', '-q', 'develop');
  git(root, 'worktree', 'add', '-q', '-b', 'auto/' + slug, wt, 'origin/auto/' + parent);
  const rp = path.join(root, '.plans', 'auto-runs', slug + '.md');
  const reportWith = (lines) => writeFileSync(rp, '# Auto-pipeline run: ' + slug + '\n\n- **Branch**: `auto/' + slug + '`\n' + lines.join('\n') + '\n\n## Status: RUNNING\n');
  reportWith(['- **Base**: `auto/' + parent + '`', '- **Final base**: `develop`', '- **Stacked on**: #400']);
  // the run: one new file, not committed
  writeFileSync(path.join(wt, 'run.txt'), 'r\n');
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'noprstack', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    const r = await (await get('/api/local?project=noprstack&slug=' + slug)).json();
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.noPr, true);
    assert.equal(r.base, 'auto/' + parent, 'the stacked base comes from the report');
    assert.match(r.vsBase, /\+\+\+ b\/run\.txt/, 'the run file is in the diff');
    assert.doesNotMatch(r.vsBase, /parent-only\.txt/, 'the commit of the parent branch is not in the diff');
    // a report with CRLF line ends keeps the stacked base
    writeFileSync(rp, readFileSync(rp, 'utf8').replace(/\n/g, '\r\n'));
    const crlf = await (await get('/api/local?project=noprstack&slug=' + slug)).json();
    assert.equal(crlf.base, 'auto/' + parent, 'a CRLF report keeps the stacked base');
    // no Final base line, an empty Final base line (the value on the next line does not count), a Final base
    // that is not a run base, a bad branch name, or the run's own branch: the launcher's base
    for (const lines of [['- **Base**: `auto/' + parent + '`'],
      ['- **Base**: `auto/' + parent + '`', '- **Final base**:', 'develop'],
      ['- **Base**: `auto/' + parent + '`', '- **Final base**: `staging`'],
      ['- **Base**: `auto/' + parent + '.lock`', '- **Final base**: `develop`'],
      ['- **Base**: `auto/' + slug + '`', '- **Final base**: `develop`']]) {
      reportWith(lines);
      const bad = await (await get('/api/local?project=noprstack&slug=' + slug)).json();
      assert.equal(bad.ok, true, JSON.stringify(bad));
      assert.equal(bad.base, 'develop', lines.join(' '));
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

