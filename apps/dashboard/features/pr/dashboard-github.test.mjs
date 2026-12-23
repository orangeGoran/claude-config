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

test('close and merge keep the branch on GitHub while an open PR uses it as its base, or when a read fails', async () => {
  const act = (b) => post('/api/pr-action', { project: 'demo', slug: 'demo-plan', number: 7, ...b });
  const log = path.join(ghDir, 'calls.log');
  const listFile = path.join(ghDir, 'list.json'), list = readFileSync(listFile, 'utf8');
  const since = () => { const n = readFileSync(log, 'utf8').length; return () => readFileSync(log, 'utf8').slice(n); };
  const STACKED = 'Kept the branch on GitHub: PR #8 uses it as its base.';
  const UNREAD = 'Kept the branch on GitHub: cannot read the PRs that use it as their base.';
  // the plan that runs live, with the pid: the live check reads the processes of the whole computer
  const NEXT = 'demo-next-' + process.pid;
  const stacked = { number: 8, headRefName: 'auto/' + NEXT, headRefOid: 'def', baseRefName: 'auto/demo-plan', isDraft: true,
    state: 'OPEN', title: 'Stacked', url: 'https://github.com/o/r/pull/8' };
  try {
    writeFileSync(listFile, JSON.stringify([...JSON.parse(list), stacked]));
    let c = since();
    assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true, notes: [STACKED] });
    assert.match(c(), /^pr close 7$/m);
    assert.doesNotMatch(c(), /--delete-branch/);
    c = since();
    const head = 'c'.repeat(40);
    const m = await act({ action: 'merge', method: 'squash', deleteBranch: true, head });
    assert.equal(m.ok, true, JSON.stringify(m));
    assert.equal(m.notes[0], STACKED);
    assert.doesNotMatch(c(), /^api -X DELETE/m, 'no branch delete while PR #8 uses the branch as its base');
    // a closed PR on the branch does not keep it
    writeFileSync(listFile, JSON.stringify([...JSON.parse(list), { ...stacked, state: 'CLOSED' }]));
    c = since();
    assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true });
    assert.match(c(), /^pr close 7 --delete-branch$/m);
    writeFileSync(listFile, list);
    // a live stacked run with no PR yet (its report Base is the branch) keeps it; after the run ends it can go
    const runs = path.join(plansDir, 'auto-runs'), report = path.join(runs, NEXT + '.md');
    mkdirSync(runs, { recursive: true });
    writeFileSync(report, '# Auto-pipeline run: ' + NEXT + '\n\n- **Base**: `auto/demo-plan`\n- **Final base**: `main`\n');
    const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + NEXT + '.md'], { stdio: 'ignore' });
    try {
      c = since();
      assert.deepEqual(await act({ action: 'close', deleteBranch: true }),
        { ok: true, notes: ['Kept the branch on GitHub: the live run of plan ' + NEXT + ' uses it as its base.'] });
      assert.match(c(), /^pr close 7$/m);
      assert.doesNotMatch(c(), /--delete-branch/);
      c = since();
      const ml = await act({ action: 'merge', method: 'squash', deleteBranch: true, head });
      assert.equal(ml.ok, true, JSON.stringify(ml));
      assert.equal(ml.notes[0], 'Kept the branch on GitHub: the live run of plan ' + NEXT + ' uses it as its base.');
      assert.doesNotMatch(c(), /^api -X DELETE/m, 'no branch delete while a live run uses the branch as its base');
    } finally { helper.kill(); }
    await new Promise((r) => helper.once('exit', r));
    c = since();
    assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true });
    assert.match(c(), /^pr close 7 --delete-branch$/m, 'a report of a run that is not live does not keep the branch');
    rmSync(report, { force: true });
    for (const sw of ['fail-open-list', 'fail-pr']) {
      writeFileSync(path.join(ghDir, sw), '');
      try {
        c = since();
        assert.deepEqual(await act({ action: 'close', deleteBranch: true }), { ok: true, notes: [UNREAD] }, sw);
        assert.match(c(), /^pr close 7$/m, sw);
        assert.doesNotMatch(c(), /--delete-branch/, sw);
      } finally { rmSync(path.join(ghDir, sw), { force: true }); }
    }
    // the merge with a failed list read keeps the branch too
    writeFileSync(path.join(ghDir, 'fail-open-list'), '');
    c = since();
    const m2 = await act({ action: 'merge', method: 'squash', deleteBranch: true, head });
    assert.equal(m2.notes[0], UNREAD);
    assert.doesNotMatch(c(), /^api -X DELETE/m);
    rmSync(path.join(ghDir, 'fail-open-list'), { force: true });
    // a failed read of the PR before the merge (the stacked-PR guard) refuses the merge, with no merge call
    writeFileSync(path.join(ghDir, 'fail-pr'), '');
    c = since();
    assert.deepEqual(await act({ action: 'merge', method: 'squash', deleteBranch: true, head }),
      { ok: false, output: 'Cannot read PR #7: try the merge again.' });
    assert.doesNotMatch(c(), /^pr merge/m);
    rmSync(path.join(ghDir, 'fail-pr'), { force: true });
    // the merge with a failed read of the merged PR says why the branch stays
    writeFileSync(path.join(ghDir, 'fail-pr-after-merge'), '');
    c = since();
    const m3 = await act({ action: 'merge', method: 'squash', deleteBranch: true, head });
    assert.equal(m3.ok, true, JSON.stringify(m3));
    assert.equal(m3.notes[0], UNREAD);
    assert.doesNotMatch(c(), /^api -X DELETE/m);
  } finally {
    rmSync(path.join(ghDir, 'fail-open-list'), { force: true });
    rmSync(path.join(ghDir, 'fail-pr'), { force: true });
    rmSync(path.join(ghDir, 'fail-pr-after-merge'), { force: true });
    rmSync(path.join(plansDir, 'auto-runs', NEXT + '.md'), { force: true });
    writeFileSync(listFile, list);
    await act({ action: 'ready' });
  }
});

