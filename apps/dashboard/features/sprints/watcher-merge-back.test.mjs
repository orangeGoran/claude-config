import { test } from 'node:test';
import { assert, git, tmp, makeRepo, prRow, setPrs, register, unregister, seen, writeSprint, dashRun, ghCalls, ghData, port, path, writeFileSync, mkdirSync, rmSync, existsSync,
  readFileSync, home, until, events, ofType, restartMain } from '../watcher/watcher-helpers.mjs';

// ---------- long sprints: POST /api/sprint/merge-back and dash merge-back (plan 3d-4, D1–D9) ----------

/** A plan text with 10+ lines (git sees its move to .plans/done/ as a rename); `sprint` adds a Sprint line. */
const PLAN10 = (sprint) => ['# Plan: p1', '', ...(sprint ? ['- **Sprint**: ' + sprint] : []), '- **Base**: main', '', '## Goal', '', 'Do it.', '',
  '## Steps', '', '1. One.', '2. Two.', '3. Three.', ''].join('\n');
let clones = 0;
/**
 * A pipeline repo `name` with a bare origin on the GitHub path `tmp/github.com/example/<name>.git` (or `tmp/<name>-origin.git`
 * when `github` is false). origin/main holds .plans/p1.md, .plans/done/old.md and src/a.txt (and the submodule `contracts`
 * of the bare repo `sub`); origin/sprint/demo (unless `sprint` is false) is one commit ahead: p1.md moved to .plans/done/.
 * `role` writes `.claude/bootstrap.json` `registry.role`. The repo is not registered yet.
 */
const mbRepo = (name, { role = null, github = true, sub = null, sprint = true } = {}) => {
  const root = makeRepo(name);
  const origin = github ? path.join(tmp, 'github.com', 'example', name + '.git') : path.join(tmp, name + '-origin.git');
  mkdirSync(path.dirname(origin), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.name', 'Ana Example');
  git(root, 'config', 'user.email', 'ana@example.test');
  mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
  mkdirSync(path.join(root, 'src'), { recursive: true });
  writeFileSync(path.join(root, '.plans', 'p1.md'), PLAN10('demo'));
  writeFileSync(path.join(root, '.plans', 'done', 'old.md'), PLAN10(''));
  writeFileSync(path.join(root, 'src', 'a.txt'), 'one\ntwo\nthree\n');
  git(root, 'add', '.plans/p1.md', '.plans/done/old.md', 'src/a.txt');
  if (sub) git(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'contracts');
  git(root, 'commit', '-qm', 'start');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', '-u', 'origin', 'main');
  const r = { name, root, origin };
  // a fresh clone of origin with `branch` checked out
  r.clone = (branch = 'main') => {
    const c = path.join(tmp, name + '-c' + ++clones);
    git(tmp, 'clone', '-q', '-b', branch, origin, c);
    git(c, 'config', 'user.name', 'Ana Example');
    git(c, 'config', 'user.email', 'ana@example.test');
    return c;
  };
  // one commit on origin/<branch>: each file gets its text (null removes it); gives the new sha
  r.commit = (branch, files, msg = 'work') => {
    const c = r.clone(branch);
    for (const [f, t] of Object.entries(files)) {
      if (t === null) { git(c, 'rm', '-q', '--', f); continue; }
      mkdirSync(path.dirname(path.join(c, f)), { recursive: true });
      writeFileSync(path.join(c, f), t);
      git(c, 'add', '--', f);
    }
    git(c, 'commit', '-qm', msg);
    git(c, 'push', '-q', 'origin', branch);
    return git(c, 'rev-parse', 'HEAD');
  };
  r.tip = () => git(origin, 'rev-parse', 'sprint/demo');
  if (sprint) {
    const c = r.clone();
    git(c, 'checkout', '-q', '-b', 'sprint/demo');
    git(c, 'mv', '.plans/p1.md', '.plans/done/p1.md');
    git(c, 'commit', '-qm', 'plan p1 done');
    git(c, 'push', '-q', 'origin', 'sprint/demo');
  }
  if (role) writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify({ registry: { role } }));
  setPrs(name, []);
  return r;
};
/** Registers the repos `list` in `group` (an entry can carry `watchSubmodules`), then waits for the first tick of each. */
const enroll = async (group, list) => {
  register(list.map((r) => ({ name: r.name, root: r.root, group, ...(r.subs ? { watchSubmodules: r.subs } : {}) })));
  for (const r of list) await seen(r.name);
};
/** POST /api/sprint/merge-back on the test server: gives { status, body }. */
const backPost = async (group, name = 'demo') => {
  const r = await fetch(`http://127.0.0.1:${port}/api/sprint/merge-back`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, name }) });
  return { status: r.status, body: await r.json() };
};
/** The PR POST calls in the fake gh log of `name`. */
const posts = (name) => ghCalls(name).split('\n').filter((l) => l.includes('--method POST'));
/** One short line per repo result: `<project>: <result>[ #n][ — cause]`. */
const sum = (body) => body.repos.map((x) => x.project + ': ' + x.result + (x.number ? ' #' + x.number : '') + (x.cause ? ' — ' + x.cause : ''));
/** A PR row from sprint/demo to main (`extra` changes it). */
const row = (n, state, oid, extra = {}) => prRow(n, state, { headRefName: 'sprint/demo', headRefOid: oid, url: 'https://example.test/pr/' + n, ...extra });
const ENDED = { status: 'ended', kind: 'long' };
const BY_HAND = ': merge origin/main into sprint/demo by hand first';

test('merge-back: refuses a bad group, a bad name, a missing, a running and a short sprint, with no git or gh call', async () => {
  const svc = mbRepo('svcmr', { role: 'backend' });
  writeSprint('mbr', 'act', { kind: 'long' });
  writeSprint('mbr', 'short', { status: 'ended' });
  const tip = svc.tip();
  try {
    await enroll('mbr', [svc]);
    const calls = ghCalls('svcmr');
    assert.deepEqual(await backPost('nosuch'), { status: 400, body: { error: 'bad group' } });
    assert.deepEqual(await backPost('mbr', 'Bad Name!'), { status: 400, body: { error: 'bad name' } });
    assert.deepEqual(await backPost('mbr', 'nope'), { status: 404, body: { error: 'sprint not found' } });
    assert.deepEqual(await backPost('mbr', 'act'), { status: 409, body: { error: 'sprint act is active: only an ended sprint merges back' } });
    assert.deepEqual(await backPost('mbr', 'short'), { status: 409, body: { error: 'sprint short runs on the base branch: only a sprint with a branch merges back' } });
    assert.equal(ghCalls('svcmr'), calls, 'no gh call');
    assert.equal(svc.tip(), tip, 'origin did not move');
    assert.throws(() => git(svc.root, 'rev-parse', '--verify', '-q', 'refs/remotes/origin/sprint/demo'), 'no fetch of the sprint branch');
  } finally { unregister(['svcmr']); }
});

test('merge-back: opens the backend PR first, waits, sees it open and merged, then opens the next repo; dash prints the lines', async () => {
  // app sorts before svc by name: the backend role puts svc first
  const svc = mbRepo('svcmb', { role: 'backend' });
  const app = mbRepo('appmb');
  writeSprint('mbb', 'demo', ENDED);
  try {
    await enroll('mbb', [app, svc]);
    // the plan move is real: a squash merge of the sprint branch moves p1.md to .plans/done/
    const c = svc.clone();
    git(c, 'merge', '--squash', '-q', 'origin/sprint/demo');
    git(c, 'commit', '-qm', 'squash');
    assert.equal(existsSync(path.join(c, '.plans', 'p1.md')), false);
    assert.equal(existsSync(path.join(c, '.plans', 'done', 'p1.md')), true);
    const appCalls = ghCalls('appmb');
    const r1 = await backPost('mbb');
    assert.equal(r1.status, 200);
    assert.deepEqual(sum(r1.body), ['svcmb: opened #90', 'appmb: waits for — svcmb']);
    assert.equal(r1.body.ok, true);
    assert.equal(r1.body.done, false);
    assert.equal(r1.body.branch, 'sprint/demo');
    assert.deepEqual(r1.body.repos[0].plans, { moves: ['.plans/done/p1.md'], notDone: [] });
    assert.equal(r1.body.repos[0].url, 'https://example.test/pr/90');
    assert.equal(posts('svcmb').length, 1);
    assert.match(posts('svcmb')[0], / -f head=sprint\/demo -f base=main /);
    assert.equal(ghCalls('appmb'), appCalls, 'app gets no gh call');
    // the PR is open: no second POST
    setPrs('svcmb', [row(90, 'OPEN', svc.tip())]);
    assert.deepEqual(sum((await backPost('mbb')).body), ['svcmb: open #90', 'appmb: waits for — svcmb']);
    assert.equal(posts('svcmb').length, 1);
    // merged with the sprint tip as its head: the next repo opens
    setPrs('svcmb', [row(90, 'MERGED', svc.tip())]);
    assert.deepEqual(sum((await backPost('mbb')).body), ['svcmb: merged #90', 'appmb: opened #90']);
    assert.equal(posts('appmb').length, 1);
    setPrs('appmb', [row(90, 'MERGED', app.tip())]);
    const last = await backPost('mbb');
    assert.deepEqual(sum(last.body), ['svcmb: merged #90', 'appmb: merged #90']);
    assert.equal(last.body.done, true);
    assert.equal(posts('svcmb').length + posts('appmb').length, 2, 'no POST when every repo is merged');
    const d = dashRun('merge-back', 'mbb', 'demo');
    assert.equal(d.code, 0, d.stderr);
    assert.deepEqual(d.stdout.trim().split('\n'), ['svcmb: merged #90', 'appmb: merged #90', 'done: every repo is merged']);
  } finally { unregister(['svcmb', 'appmb']); }
});

test('merge-back: a squash-merged PR with new sprint commits opens again; a conflict holds; an unknown head fails (D9)', async () => {
  const svc = mbRepo('svcmc', { role: 'backend' });
  const app = mbRepo('appmc');
  writeSprint('mbc', 'demo', ENDED);
  try {
    await enroll('mbc', [svc, app]);
    svc.commit('sprint/demo', { 'src/a.txt': 'ONE\ntwo\nthree\n' });
    const old = svc.tip();
    const c = svc.clone();
    git(c, 'merge', '--squash', '-q', 'origin/sprint/demo');
    git(c, 'commit', '-qm', 'squash of #90');
    git(c, 'push', '-q', 'origin', 'main');
    setPrs('svcmc', [row(90, 'MERGED', old)]);
    svc.commit('sprint/demo', { 'src/b.txt': 'b\n' });
    const r = await backPost('mbc');
    assert.deepEqual(sum(r.body), ['svcmc: opened #90 — sprint/demo got commits after #90 merged', 'appmc: waits for — svcmc']);
    // the squash moved p1.md on main already: the new PR moves no plan
    assert.deepEqual(r.body.repos[0].plans, { moves: [], notDone: [] });
    assert.equal(posts('svcmc').length, 1);
    // a new sprint commit that changes the line that the squash brought to main
    svc.commit('sprint/demo', { 'src/a.txt': 'uno\ntwo\nthree\n' });
    assert.deepEqual(sum((await backPost('mbc')).body), ['svcmc: held — the merge has conflicts in src/a.txt' + BY_HAND, 'appmc: waits for — svcmc']);
    assert.equal(posts('svcmc').length, 1, 'no POST for a held repo');
    setPrs('svcmc', [row(90, 'MERGED', 'f'.repeat(40))]);
    const f = await backPost('mbc');
    assert.deepEqual(sum(f.body), ['svcmc: failed — cannot read the head of #90', 'appmc: waits for — svcmc']);
    assert.equal(f.body.ok, false);
  } finally { unregister(['svcmc', 'appmc']); }
});

test('merge-back: open PRs to the sprint branch hold the repo, also after its merge; plans of the sprint still in .plans/ are listed (D6)', async () => {
  const svc = mbRepo('svcmd', { role: 'backend' });
  const app = mbRepo('appmd');
  const one = mbRepo('svcmd2');
  writeSprint('mbd', 'demo', ENDED);
  writeSprint('mbd2', 'demo', ENDED);
  try {
    await enroll('mbd', [svc, app]);
    await enroll('mbd2', [one]);
    const into = (n, state) => prRow(n, state, { headRefName: 'auto/x-' + n, baseRefName: 'sprint/demo' });
    setPrs('svcmd', [row(90, 'MERGED', svc.tip()), into(12, 'OPEN'), into(13, 'MERGED')]);
    assert.deepEqual(sum((await backPost('mbd')).body), ['svcmd: held — open PRs to sprint/demo: #12', 'appmd: waits for — svcmd']);
    setPrs('svcmd', [row(90, 'MERGED', svc.tip()), into(13, 'MERGED')]);
    assert.deepEqual(sum((await backPost('mbd')).body), ['svcmd: merged #90', 'appmd: opened #90']);
    // a single repo: an open PR to the sprint branch holds it; after that, a plan of the sprint in .plans/ is listed
    one.commit('sprint/demo', { '.plans/p2.md': PLAN10('demo') });
    setPrs('svcmd2', [into(12, 'OPEN')]);
    assert.deepEqual(sum((await backPost('mbd2')).body), ['svcmd2: held — open PRs to sprint/demo: #12']);
    assert.equal(posts('svcmd2').length, 0);
    setPrs('svcmd2', []);
    const r = await backPost('mbd2');
    assert.deepEqual(sum(r.body), ['svcmd2: opened #90']);
    assert.deepEqual(r.body.repos[0].plans, { moves: ['.plans/done/p1.md'], notDone: ['.plans/p2.md'] });
    // dash: the repo line, then its plans line (the list has no open row yet, so the walk posts again)
    const d = dashRun('merge-back', 'mbd2', 'demo');
    assert.equal(d.code, 0, d.stderr);
    assert.deepEqual(d.stdout.trim().split('\n'), ['svcmd2: opened #90 (sprint/demo → main) https://example.test/pr/90',
      'svcmd2 plans: moved .plans/done/p1.md; not done .plans/p2.md']);
  } finally { unregister(['svcmd', 'appmd', 'svcmd2']); }
});

test('merge-back: a conflict and a plan that stays in .plans/ hold; an edit of a moved plan on main merges; nothing to merge goes on (D4)', async () => {
  const con = mbRepo('svcme1');
  const edit = mbRepo('svcme2');
  const stay = mbRepo('svcme3');
  const none = mbRepo('svcme4', { role: 'backend', sprint: false });
  const next = mbRepo('appme4');
  for (const g of ['mbe1', 'mbe2', 'mbe3', 'mbe4']) writeSprint(g, 'demo', ENDED);
  try {
    con.commit('main', { 'src/a.txt': 'ONE\ntwo\nthree\n' });
    con.commit('sprint/demo', { 'src/a.txt': 'uno\ntwo\nthree\n' });
    edit.commit('main', { '.plans/p1.md': PLAN10('demo') + 'An edit on main.\n' });
    stay.commit('sprint/demo', { '.plans/p1.md': PLAN10('demo') });
    // svcme4: sprint/demo only merged main into itself (no file change)
    const c = none.clone();
    git(c, 'checkout', '-q', '-b', 'sprint/demo');
    none.commit('main', { 'src/m.txt': 'm\n' });
    git(c, 'fetch', '-q', 'origin');
    git(c, 'merge', '-q', '--no-ff', '--no-edit', 'origin/main');
    git(c, 'push', '-q', 'origin', 'sprint/demo');
    await enroll('mbe1', [con]);
    await enroll('mbe2', [edit]);
    await enroll('mbe3', [stay]);
    await enroll('mbe4', [none, next]);
    assert.deepEqual(sum((await backPost('mbe1')).body), ['svcme1: held — the merge has conflicts in src/a.txt' + BY_HAND]);
    assert.equal(posts('svcme1').length, 0);
    const e = await backPost('mbe2');
    assert.deepEqual(sum(e.body), ['svcme2: opened #90']);
    assert.deepEqual(e.body.repos[0].plans.moves, ['.plans/done/p1.md']);
    const tree = git(edit.root, 'merge-tree', '--write-tree', 'refs/remotes/origin/main', 'refs/remotes/origin/sprint/demo');
    assert.equal(git(edit.root, 'ls-tree', tree, '--', '.plans/p1.md'), '', 'p1.md is not in the result tree');
    assert.match(git(edit.root, 'show', tree + ':.plans/done/p1.md'), /An edit on main\./, 'the edit follows the rename');
    const s = await backPost('mbe3');
    assert.deepEqual(sum(s.body), ['svcme3: held — .plans/p1.md stays in .plans/ after the merge' + BY_HAND]);
    assert.equal(posts('svcme3').length, 0);
    assert.deepEqual(sum((await backPost('mbe4')).body), ['svcme4: nothing to merge', 'appme4: opened #90']);
    assert.equal(posts('svcme4').length, 0);
  } finally { unregister(['svcme1', 'svcme2', 'svcme3', 'svcme4', 'appme4']); }
});

test('merge-back: a missing branch skips, a closed PR stops the walk, and the failures name their cause (D3, D7)', async () => {
  const skip = mbRepo('svcmf', { role: 'backend', sprint: false });
  const closed = mbRepo('appmf');
  const after = mbRepo('webmf');
  const create = mbRepo('svcmf2');
  const plain = mbRepo('svcmf3', { github: false });
  const gone = mbRepo('svcmf4', { role: 'backend' });
  const later = mbRepo('appmf4');
  for (const g of ['mbf', 'mbf2', 'mbf3', 'mbf4']) writeSprint(g, 'demo', ENDED);
  try {
    await enroll('mbf', [skip, closed, after]);
    await enroll('mbf2', [create]);
    await enroll('mbf3', [plain]);
    await enroll('mbf4', [gone, later]);
    setPrs('appmf', [row(7, 'CLOSED', closed.tip())]);
    assert.deepEqual(sum((await backPost('mbf')).body), ['svcmf: skipped — no sprint/demo on origin', 'appmf: closed #7', 'webmf: waits for — appmf']);
    assert.equal(posts('svcmf').length + posts('appmf').length + posts('webmf').length, 0);
    writeFileSync(path.join(ghData('svcmf2'), 'fail-create'), 'HTTP 422 token sk-test-0000');
    const f = await backPost('mbf2');
    assert.deepEqual(sum(f.body), ['svcmf2: failed — cannot open the PR']);
    assert.equal(f.body.ok, false);
    assert.equal(JSON.stringify(f.body).includes('sk-test-0000'), false, 'no gh output in the answer');
    assert.deepEqual(sum((await backPost('mbf3')).body), ['svcmf3: failed — no GitHub repo']);
    assert.equal(posts('svcmf3').length, 0);
    const laterCalls = ghCalls('appmf4');
    rmSync(gone.origin, { recursive: true, force: true });
    const g = await backPost('mbf4');
    assert.deepEqual(sum(g.body), ['svcmf4: failed — cannot read origin', 'appmf4: waits for — svcmf4']);
    assert.equal(ghCalls('appmf4'), laterCalls);
    const d = dashRun('merge-back', 'mbf4', 'demo');
    assert.equal(d.code, 1);
    assert.deepEqual(d.stdout.trim().split('\n'), ['svcmf4: failed: cannot read origin', 'appmf4: waits for svcmf4']);
  } finally { unregister(['svcmf', 'appmf', 'webmf', 'svcmf2', 'svcmf3', 'svcmf4', 'appmf4']); }
});

test('merge-back: the frontend waits until its contracts pin is on the contracts base branch; the contracts repo is skipped (D2, D5)', async () => {
  // the contracts repo: a bare origin on the GitHub path, one commit c1 on main
  const bare = path.join(tmp, 'github.com', 'example', 'ctrmg.git');
  mkdirSync(path.dirname(bare), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  const work = path.join(tmp, 'ctrmg-work');
  git(tmp, 'init', '-q', '-b', 'main', work);
  git(work, 'config', 'user.name', 'Ana Example');
  git(work, 'config', 'user.email', 'ana@example.test');
  writeFileSync(path.join(work, 'schema.txt'), 'v1\n');
  git(work, 'add', 'schema.txt');
  git(work, 'commit', '-qm', 'c1');
  git(work, 'remote', 'add', 'origin', bare);
  git(work, 'push', '-q', 'origin', 'main');
  // c2 only on the contracts' sprint/demo, c3 only on its branch other
  git(work, 'checkout', '-q', '-b', 'sprint/demo');
  writeFileSync(path.join(work, 'schema.txt'), 'v2\n');
  git(work, 'commit', '-qam', 'c2');
  git(work, 'push', '-q', 'origin', 'sprint/demo');
  const c2 = git(work, 'rev-parse', 'HEAD');
  git(work, 'checkout', '-q', '-b', 'other', 'main');
  writeFileSync(path.join(work, 'schema.txt'), 'v3\n');
  git(work, 'commit', '-qam', 'c3');
  git(work, 'push', '-q', 'origin', 'other');
  const c3 = git(work, 'rev-parse', 'HEAD');
  /** Sets the pin of `contracts` to `sha` on origin/<branch> of the repo `r` (no submodule checkout needed). */
  const pin = (r, branch, sha) => {
    const c = r.clone(branch);
    git(c, 'update-index', '--cacheinfo', '160000,' + sha + ',contracts');
    git(c, 'commit', '-qm', 'pin');
    git(c, 'push', '-q', 'origin', branch);
  };
  const app = mbRepo('appmg', { sub: bare });
  app.subs = ['contracts'];
  pin(app, 'sprint/demo', c2);
  const ctr = makeRepo('ctrmg');
  git(ctr, 'init', '-q', '-b', 'main');
  git(ctr, 'remote', 'add', 'origin', bare);
  setPrs('ctrmg', []);
  const gm = mbRepo('appmg2', { sub: bare });
  gm.subs = ['contracts'];
  const gc = gm.clone('sprint/demo');
  git(gc, 'config', '-f', '.gitmodules', 'submodule.contracts.branch', 'sprint/demo');
  git(gc, 'add', '.gitmodules');
  git(gc, 'commit', '-qm', 'branch');
  git(gc, 'push', '-q', 'origin', 'sprint/demo');
  // appmg3: main moved its pin to c3 (not on the contracts main) after the fork; sprint/demo keeps c1
  const moved = mbRepo('appmg3', { sub: bare });
  moved.subs = ['contracts'];
  pin(moved, 'main', c3);
  for (const g of ['mbg', 'mbg2', 'mbg3']) writeSprint(g, 'demo', ENDED);
  try {
    await enroll('mbg', [app, { name: 'ctrmg', root: ctr }]);
    await enroll('mbg2', [gm]);
    await enroll('mbg3', [moved]);
    const notYet = 'the contracts pin of contracts is not on origin/main yet: move the pin on sprint/demo by hand to origin/main';
    assert.deepEqual(sum((await backPost('mbg')).body), ['ctrmg: skipped — the backend CI publishes the contracts', 'appmg: held — ' + notYet]);
    assert.equal(posts('appmg').length + posts('ctrmg').length, 0);
    // the contracts main gets c2 (a fast-forward): the frontend opens
    git(work, 'checkout', '-q', 'main');
    git(work, 'merge', '-q', '--ff-only', 'sprint/demo');
    git(work, 'push', '-q', 'origin', 'main');
    assert.deepEqual(sum((await backPost('mbg')).body), ['ctrmg: skipped — the backend CI publishes the contracts', 'appmg: opened #90']);
    assert.equal(posts('ctrmg').length, 0);
    assert.deepEqual(sum((await backPost('mbg2')).body),
      ['appmg2: held — .gitmodules points contracts at sprint/demo after the merge: set it back to the contracts base branch']);
    // the check reads the pin of the merge result (c3 from main), not the sprint branch's pin (c1, which is on main)
    assert.deepEqual(sum((await backPost('mbg3')).body), ['appmg3: held — ' + notYet]);
    assert.equal(posts('appmg2').length + posts('appmg3').length, 0);
    // appmg4: its submodule clone exists before c4 (only on the contracts branch late) is made; the fetch of sprint/demo
    // brings c4 into the clone (fetch.recurseSubmodules on-demand), and c4 is not on the contracts main: held
    const late = mbRepo('appmg4', { sub: bare });
    late.subs = ['contracts'];
    git(work, 'checkout', '-q', '-b', 'late', 'main');
    writeFileSync(path.join(work, 'schema.txt'), 'v4\n');
    git(work, 'commit', '-qam', 'c4');
    git(work, 'push', '-q', 'origin', 'late');
    const c4 = git(work, 'rev-parse', 'HEAD');
    pin(late, 'sprint/demo', c4);
    assert.throws(() => git(path.join(late.root, 'contracts'), 'cat-file', '-e', c4 + '^{commit}'), 'the fixture: the clone has no c4');
    writeSprint('mbg4', 'demo', ENDED);
    await enroll('mbg4', [late]);
    assert.deepEqual(sum((await backPost('mbg4')).body), ['appmg4: held — ' + notYet]);
    assert.equal(posts('appmg4').length, 0);
  } finally { unregister(['appmg', 'ctrmg', 'appmg2', 'appmg3', 'appmg4']); }
});

// ---------- the full suite hold of a merge-back (.plans/20261213-224917-merge-back-suite-hold.md) ----------
// These tests restart the main server with DASH_BRANCH_SUITE empty: the hold is on, and DASH_TEST_TICK=1 keeps the
// automatic suite runs off. Each test ends with restartMain() (DASH_BRANCH_SUITE=0 again).

/** The suite state file of the project `name` in the main HOME. */
const suiteFile = (name) => path.join(home, '.claude', 'pipeline-dashboard', 'suite', name + '.json');
/** Writes the suite state of `name` with one entry for sprint/demo. */
const writeSuite = (name, entry) => {
  mkdirSync(path.dirname(suiteFile(name)), { recursive: true });
  writeFileSync(suiteFile(name), JSON.stringify({ v: 1, running: null, branches: { 'sprint/demo': entry } }, null, 2) + '\n');
};
/** A red result of the tip `tip` with one failed file. */
const redAt = (tip) => ({ tip, result: 'red', failed: [{ file: 'test/a.test.mjs', line: 3 }], reason: null, startedAt: 1765600000000, endedAt: 1765600060000 });
const RED_TEXT = 'the full suite is red on sprint/demo (1 failed files: test/a.test.mjs)';
/** POST /api/sprint/merge-back with the body fields `extra`: gives { status, body }. */
const backPostWith = async (group, extra) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/sprint/merge-back`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, name: 'demo', ...extra }) });
  return { status: r.status, body: await r.json() };
};

test('merge-back suite hold: a red tip holds with no PR; a tip with no result starts the suite, and the PR opens after its end', async () => {
  const red = mbRepo('svcms1', { role: 'backend' });
  const fresh = mbRepo('svcms2');
  writeSprint('mbs1', 'demo', ENDED);
  writeSprint('mbs2', 'demo', ENDED);
  try {
    await restartMain({ DASH_BRANCH_SUITE: '' });
    await enroll('mbs1', [red]);
    await enroll('mbs2', [fresh]);
    writeSuite('svcms1', redAt(red.tip()));
    assert.deepEqual(sum((await backPost('mbs1')).body), ['svcms1: held — ' + RED_TEXT]);
    assert.equal(posts('svcms1').length, 0, 'no PR POST');
    // a green result of an old sha: the tip has no result; the suite starts at once and ends skipped (no stack)
    writeSuite('svcms2', { tip: 'a'.repeat(40), result: 'green', failed: [], startedAt: 1765600000000, endedAt: 1765600060000 });
    assert.deepEqual(sum((await backPost('mbs2')).body), ['svcms2: held — the full suite has not run on the tip of sprint/demo: it runs now']);
    assert.equal(posts('svcms2').length, 0);
    await until(async () => ofType(await events('svcms2'), 'sprint-suite').length === 1, 'the sprint-suite event of svcms2');
    const ev = ofType(await events('svcms2'), 'sprint-suite')[0];
    assert.equal(ev.result, 'skipped');
    assert.equal(ev.sprint, 'demo');
    assert.deepEqual(sum((await backPost('mbs2')).body), ['svcms2: opened #90']);
    assert.equal(posts('svcms2').length, 1);
  } finally {
    unregister(['svcms1', 'svcms2']);
    await restartMain();
  }
});

test('merge-back suite hold: force opens past a red tip with the PR body line and one event; a bad force is 400; a conflict still holds', async () => {
  const forced = mbRepo('svcms3', { role: 'backend' });
  const con = mbRepo('svcms4');
  writeSprint('mbs3', 'demo', ENDED);
  writeSprint('mbs4', 'demo', ENDED);
  try {
    await restartMain({ DASH_BRANCH_SUITE: '' });
    await enroll('mbs3', [forced]);
    await enroll('mbs4', [con]);
    writeSuite('svcms3', redAt(forced.tip()));
    const before = readFileSync(suiteFile('svcms3'), 'utf8');
    // a bad force: 400, with no git or gh call
    const calls = ghCalls('svcms3');
    for (const force of ['yes', 1, null, 'true']) assert.deepEqual(await backPostWith('mbs3', { force }), { status: 400, body: { error: 'bad force' } }, String(force));
    assert.equal(ghCalls('svcms3'), calls, 'no gh call');
    const r = await backPostWith('mbs3', { force: true });
    assert.equal(r.status, 200);
    assert.deepEqual(sum(r.body), ['svcms3: opened #90']);
    assert.equal(r.body.repos[0].forced, RED_TEXT);
    assert.equal(r.body.forced, true);
    assert.equal(posts('svcms3').length, 1);
    assert.ok(ghCalls('svcms3').includes('Forced by the owner: ' + RED_TEXT + '.'), ghCalls('svcms3'));
    const evs = await events('svcms3');
    assert.deepEqual(ofType(evs, 'merge-back-forced').map((e) => [e.sprint, e.number, e.cause]), [['demo', 90, RED_TEXT]]);
    // a forced walk starts no suite run
    assert.equal(ofType(evs, 'sprint-suite').length, 0);
    assert.equal(readFileSync(suiteFile('svcms3'), 'utf8'), before, 'the suite state is unchanged');
    // dash merge-back --force prints the forced text (the fake list has no open row yet, so the walk posts again)
    const d = dashRun('merge-back', '--force', 'mbs3', 'demo');
    assert.equal(d.code, 0, d.stderr);
    assert.deepEqual(d.stdout.trim().split('\n'), ['svcms3: opened #90 (sprint/demo → main) https://example.test/pr/90 (forced: ' + RED_TEXT + ')',
      'svcms3 plans: moved .plans/done/p1.md']);
    // a conflict holds before the suite check, also with force
    con.commit('sprint/demo', { 'src/a.txt': 'ONE\ntwo\nthree\n' });
    con.commit('main', { 'src/a.txt': 'uno\ntwo\nthree\n' });
    writeSuite('svcms4', redAt(con.tip()));
    assert.deepEqual(sum((await backPostWith('mbs4', { force: true })).body), ['svcms4: held — the merge has conflicts in src/a.txt' + BY_HAND]);
    assert.equal(posts('svcms4').length, 0);
  } finally {
    unregister(['svcms3', 'svcms4']);
    await restartMain();
  }
});
