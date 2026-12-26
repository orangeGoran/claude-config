// Tests of the poll of the local changes (localFor() of features/pr/routes.mjs) with a real git repo: an unchanged
// worktree answers from two git calls, and each kind of change is seen at the next poll.
//
//   node --test apps/dashboard/features/pr/local-poll.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { githubRoutes } from './routes.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'local-poll-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test',
  GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };

test('localFor: an unchanged worktree costs two git calls; an edit, a new file, a commit, a moved base and a busy chat are seen', async () => {
  const wt = path.join(tmp, 'wt');
  mkdirSync(wt);
  const git = (...a) => execFileSync('git', a, { cwd: wt, encoding: 'utf8', env: ENV }).trim();
  const write = (f, text) => writeFileSync(path.join(wt, f), text);
  git('init', '-q', '-b', 'main');
  write('a.txt', 'a\n'); write('with space.txt', 's\n'); write('old.txt', 'one\ntwo\nthree\n');
  git('add', '-A'); git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const head = git('rev-parse', 'HEAD');
  let calls = [];
  const gitRaw = (dir, args) => new Promise((resolve) => { calls.push(args[0]); execFile('git', ['-C', dir, ...args], { env: ENV },
    (err, out) => resolve({ ok: !err, out: String(out || '') })); });
  const chats = new Map(), pr = { number: 7, state: 'OPEN', head, base: 'main' };
  const g = githubRoutes({ planPost: (fn) => fn, gitRaw, chats, PROJECT_CHAT: /^chat-/, tilde: (s) => s,
    extWorktree: () => ({ pr, path: wt, branch: 'feature' }) });
  const proj = { name: 'demo', root: wt };
  let sig = '';
  const poll = async () => { calls = []; const r = await g.localFor(proj, 'wt.demo', sig); sig = r.sig; return r; };
  /** The next poll sees the change, and the poll after it is cheap again. */
  const seen = async (what, check) => {
    const r = await poll();
    assert.ok(!r.same, what + ' is seen');
    check(r);
    assert.deepEqual(await poll(), { ok: true, same: true, sig: r.sig }, what);
    assert.deepEqual(calls.sort(), ['rev-parse', 'status'], what + ': the next poll reads no diff');
  };
  await seen('the first read', (r) => assert.equal(r.dirty, 0));
  write('a.txt', 'b\n');
  await seen('an edit', (r) => assert.match(r.vsPr, /\+b/));
  write('a.txt', 'c\n');
  await seen('an edit of the same size in a changed file', (r) => assert.match(r.vsPr, /\+c/));
  write('new file.txt', 'n1\n');
  await seen('a new file', (r) => assert.match(r.vsPr, /\+n1/));
  write('new file.txt', 'n2\n');
  await seen('an edit of a new file', (r) => assert.match(r.vsPr, /\+n2/));
  git('mv', 'old.txt', 'moved.txt');
  await seen('a rename', (r) => assert.match(r.vsPr, /moved\.txt/));
  write('moved.txt', 'one\ntwo\n4\n');
  await seen('an edit of a renamed file', (r) => assert.match(r.vsPr, /\+4/));
  git('add', '-A'); git('commit', '-qm', 'more');
  await seen('a commit', (r) => assert.equal(r.ahead, 1));
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  await seen('a moved base', (r) => assert.equal(r.vsBase, ''));
  chats.set('demo/wt.demo', { busy: true });
  await seen('a busy chat', (r) => assert.equal(r.agentBusy, true));
  // another reader with no signature gets the whole answer
  assert.equal((await g.localFor(proj, 'wt.demo', '')).number, 7);
});
