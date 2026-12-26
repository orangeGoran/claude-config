import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { worktreesRoutes } from '../routes/worktrees.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'worktrees-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const root = path.join(dir, 'repo'), wt = path.join(dir, 'trees', 'feature');
mkdirSync(root); mkdirSync(wt, { recursive: true });
const proj = { root, worktrees: path.dirname(wt), legacyWorktrees: path.join(dir, 'legacy'),
  plansDir: path.join(dir, 'plans'), doneDir: path.join(dir, 'done') };
let busy = { push: false, pulls: 0 };
const api = worktreesRoutes({ ENV: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  transcriptDirFor: () => path.join(dir, 'absent'), PR_UPDATE_DIR: () => path.join(dir, 'updates'), tilde: (s) => s,
  prLists: {}, ownBranch: () => 'feature', dashPushNow: () => ({ busyOf: () => busy, busySet: (_root, v) => { busy = v; } }),
  gitRaw: async (_root, args) => args[0] === 'worktree'
    ? { ok: true, out: `worktree ${root}\nHEAD abc\nbranch refs/heads/main\n\nworktree ${wt}\nHEAD def\nbranch refs/heads/feature\n\n` }
    : { ok: true, out: '' } });

test('porcelain worktrees are parsed, mapped and exclude plan run paths', async () => {
  assert.deepEqual(api.routes, []);
  assert.deepEqual(api.worktreesFor(proj), []);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(api.extWorktree(proj, 'wt.feature').branch, 'feature');
  assert.equal(api.extWorktree(proj, 'plan').path, wt);
  assert.equal(api.extWorktree(proj, 'wt.missing'), null);
  mkdirSync(proj.plansDir); writeFileSync(path.join(proj.plansDir, 'feature.md'), '# Ana Example');
  const other = worktreesRoutes({ ENV: {}, transcriptDirFor: () => '', PR_UPDATE_DIR: () => path.join(dir, 'updates'), tilde: (s) => s,
    prLists: {}, ownBranch: () => null, gitRaw: async () => ({ ok: true, out: `worktree ${root}\n\nworktree ${wt}\nbranch refs/heads/feature\n\n` }) });
  other.worktreesFor(proj);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(other.worktreesFor(proj), []);
});
test('worktree lists are refreshed after 30 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 });
  let lists = 0;
  const cached = worktreesRoutes({ ENV: {}, transcriptDirFor: () => '', PR_UPDATE_DIR: () => path.join(dir, 'updates'),
    tilde: (s) => s, prLists: {}, ownBranch: () => null,
    gitRaw: async () => { lists++; return { ok: true, out: `worktree ${root}\n\n` }; } });
  assert.deepEqual(cached.worktreesFor(proj), []);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(lists, 1);
  t.mock.timers.tick(15001);
  cached.worktreesFor(proj);
  assert.equal(lists, 1, 'the list is still cached after 15 seconds');
  t.mock.timers.tick(14999);
  cached.worktreesFor(proj);
  assert.equal(lists, 1, 'the list is still cached at 30 seconds');
  t.mock.timers.tick(1);
  cached.worktreesFor(proj);
  assert.equal(lists, 2, 'the next request refreshes the expired list');
  await new Promise((ok) => setImmediate(ok));
});

test('three projects with 10 worktrees each: at most 4 git calls run at a time, and each list keeps its order', async () => {
  let running = 0, most = 0;
  const projects = ['a', 'b', 'c'].map((n) => {
    const r = path.join(dir, 'many-' + n), trees = Array.from({ length: 10 }, (_, i) => path.join(dir, 'trees-' + n, 'w' + (9 - i)));
    for (const t of trees) mkdirSync(t, { recursive: true });
    return { root: r, trees, worktrees: path.join(r, 'wt'), legacyWorktrees: path.join(r, 'legacy'), plansDir: path.join(r, 'plans'), doneDir: path.join(r, 'done') };
  });
  const many = worktreesRoutes({ ENV: {}, transcriptDirFor: () => path.join(dir, 'absent'), PR_UPDATE_DIR: () => path.join(dir, 'updates'),
    tilde: (s) => s, prLists: {}, ownBranch: () => null,
    gitRaw: async (cwd, args) => {
      most = Math.max(most, ++running);
      // the calls end in another order than they start
      await new Promise((ok) => setTimeout(ok, 1 + (path.basename(cwd).charCodeAt(1) % 3) * 3));
      running--;
      if (args[0] !== 'worktree') return { ok: true, out: args[0] === 'log' ? 'subject of ' + path.basename(cwd) + '\0' + '2026-01-01' : '' };
      const p = projects.find((x) => x.root === cwd);
      return { ok: true, out: [`worktree ${p.root}\nbranch refs/heads/main\n\n`, ...p.trees.map((t) => `worktree ${t}\nbranch refs/heads/f-${path.basename(t)}\n\n`)].join('') };
    } });
  for (const p of projects) assert.deepEqual(many.worktreesFor(p), []);
  for (let i = 0; i < 500 && projects.some((p) => !many.worktreesFor(p).length); i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(most, 4);
  for (const p of projects) {
    const list = many.worktreesFor(p);
    assert.deepEqual(list.map((w) => w.path), p.trees);
    assert.deepEqual(list.map((w) => w.subject), p.trees.map((t) => 'subject of ' + path.basename(t)));
  }
});
test('pull in a local repository without a remote fails and releases its lock', async () => {
  execFileSync('git', ['init', '-b', 'main', root], { stdio: 'ignore' });
  execFileSync('git', ['-C', root, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '--allow-empty', '-m', 'Initial'], { stdio: 'ignore' });
  const result = await api.pullRoot(proj, 'main');
  assert.match(result, /Not pulled: git pull --ff-only failed/);
  assert.equal(busy.pulls, 0);
  busy = { push: true, pulls: 0 };
  assert.match(await api.pullRoot(proj, 'main'), /plan push runs/);
});

test('an idle worktree is read again after 5 minutes; a new commit, a writing session and a failed read at the next refresh', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T09:00:00Z') });
  const r = path.join(dir, 'idle'), tree = path.join(dir, 'idle-tree'), sessions = path.join(dir, 'idle-sessions');
  for (const d of [r, tree, sessions]) mkdirSync(d);
  let head = 'aaa', reads = 0, ok = true;
  const api = worktreesRoutes({ ENV: {}, transcriptDirFor: () => sessions, PR_UPDATE_DIR: () => path.join(dir, 'updates'), tilde: (s) => s,
    prLists: {}, ownBranch: () => null, gitRaw: async (_wt, args) => {
      if (args[0] === 'worktree') return { ok: true, out: `worktree ${r}\n\nworktree ${tree}\nHEAD ${head}\nbranch refs/heads/idle\n\n` };
      if (args[0] === 'status') return { ok, out: ' M a.txt\n' };
      reads++;
      return { ok, out: 'commit ' + head + '\0' + '2026-12-26' };
    } });
  const p = { root: r, worktrees: path.join(r, 'wt'), legacyWorktrees: path.join(r, 'old'), plansDir: path.join(r, 'plans'), doneDir: path.join(r, 'done') };
  const refresh = async (ms) => {
    t.mock.timers.tick(ms);
    api.worktreesFor(p);
    for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
    return api.worktreesFor(p)[0];
  };
  assert.equal((await refresh(0)).dirty, 1);
  assert.equal(reads, 1);
  assert.equal((await refresh(30001)).subject, 'commit aaa', 'the kept facts show');
  assert.equal(reads, 1, 'no work: git is not asked again');
  head = 'bbb';
  assert.equal((await refresh(30001)).subject, 'commit bbb');
  assert.equal(reads, 2, 'a new commit');
  const file = path.join(sessions, 'one.jsonl');
  writeFileSync(file, JSON.stringify({ cwd: tree }) + '\n');
  const at = new Date(Date.now() + 10000);
  utimesSync(file, at, at);
  await refresh(30001);
  assert.equal(reads, 3, 'a session wrote since the last read');
  await refresh(30001);
  assert.equal(reads, 3, 'the session is quiet');
  await refresh(5 * 60000);
  assert.equal(reads, 4, 'the idle time ended');
  ok = false; head = 'ccc';
  await refresh(30001);
  ok = true;
  assert.equal((await refresh(30001)).dirty, 1);
  assert.equal(reads, 6, 'a failed read is tried again');
});
