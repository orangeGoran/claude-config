// Tests of the Files view of a project chat: localFor() of features/pr/routes.mjs lists the files that the chat changed
// (its Edit and Write calls, read by routes/history.mjs, and the git add line of its commit offer) and diffs them against the last commit before the chat started.
// It uses a real git repo in a temporary folder and the real transcript reader; the rest of the context is fake.
//
//   node --test apps/dashboard/features/pr/chat-files.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { githubRoutes } from './routes.mjs';
import { historyRoutes } from '../../routes/history.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'chat-files-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const ENV = { ...process.env, GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test',
  GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: ENV });
/** As gitRaw() of server.mjs. */
const gitRaw = (wt, args) => new Promise((resolve) => execFile('git', ['-C', wt, ...args], { env: ENV },
  (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || '') })));
const line = (v) => JSON.stringify(v) + '\n';
const SLUG = 'chat-20261216-230900';

/** A repo with one commit before the chat; the chat then edits two files, commits one, and edits a file outside the repo. */
function setup() {
  const root = path.join(tmp, 'repo'), tdir = path.join(tmp, 'transcripts');
  mkdirSync(root); mkdirSync(tdir);
  git(root, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(root, 'a.txt'), 'a\n');
  writeFileSync(path.join(root, 'b.txt'), 'b\n');
  writeFileSync(path.join(root, 'other.txt'), 'o\n');
  git(root, 'add', '-A');
  execFileSync('git', ['commit', '-qm', 'before the chat'], { cwd: root, env: { ...ENV, GIT_COMMITTER_DATE: '2026-12-16T22:00:00Z', GIT_AUTHOR_DATE: '2026-12-16T22:00:00Z' } });
  const before = git(root, 'rev-parse', 'HEAD').trim();
  // the chat: Edit a.txt and commit it, Write new.txt (not committed), Write a file outside the repo
  writeFileSync(path.join(root, 'a.txt'), 'a changed\n');
  execFileSync('git', ['commit', '-qam', 'the chat commits a.txt'], { cwd: root, env: { ...ENV, GIT_COMMITTER_DATE: '2026-12-16T23:20:00Z', GIT_AUTHOR_DATE: '2026-12-16T23:20:00Z' } });
  writeFileSync(path.join(root, 'new.txt'), 'n\n');
  // a change made with a shell command: only the git add line of the answer names it
  writeFileSync(path.join(root, 'b.txt'), 'b by sed\n');
  // another session changes other.txt: not a file of this chat
  writeFileSync(path.join(root, 'other.txt'), 'o changed\n');
  const tool = (id, name, input) => ({ type: 'tool_use', id, name, input });
  writeFileSync(path.join(tdir, 'sess.jsonl'), line({ type: 'assistant', message: { id: 'm1', content: [
    tool('t1', 'Edit', { file_path: path.join(root, 'a.txt'), old_string: 'a', new_string: 'a changed' }),
    tool('t2', 'Write', { file_path: path.join(root, 'new.txt'), content: 'n\n' }),
    tool('t3', 'Write', { file_path: '/elsewhere/x.txt', content: 'x' }),
    tool('t4', 'Bash', { command: "sed -i '' s/b/b by sed/ b.txt" }),
  ] } }) + line({ type: 'assistant', message: { id: 'm2', content: [{ type: 'text',
    text: 'Done.\n\n```\ngit add b.txt a.txt ' + path.join(root, 'new.txt') + '\n```\n\n```\nfix(demo): change b\n```' }] } }));
  const history = historyRoutes({ planSessions: () => ({ wtPath: root, transcriptDir: tdir }), followVscodeCopy: (_p, _s, a) => a,
    loadChat: () => ({ current: { id: 'sess' } }), chats: new Map(), defaultSession: () => null, chatLandSeq: () => 0,
    chatLanded: () => {}, CHAT_IMG_TYPES: new Set(), sessionsIn: () => [] });
  const never = (n) => () => { throw new Error('the test must not call ' + n); };
  const ctx = new Proxy({ planPost: (fn) => fn, gitRaw, historyNow: () => history, chats: new Map(), PROJECT_CHAT: /^chat-\d{8}-\d{6}$/,
    // as commitOffer() of features/chat/commit-offer.js for one plain `git add` block and its message block
    chatCommitOffer: (t) => ((m) => (m ? { add: 'git add ' + m[1], msg: m[2] } : null))(/```\n(?:git add )([^\n]+)\n```\n\n```\n([^\n]+)\n```/.exec(t)),
    chatNow: () => ({ loadChat: () => ({ createdAt: '2026-12-16T23:09:00Z' }) }), extWorktree: never('extWorktree') },
  { get: (t, k) => (k in t ? t[k] : never(String(k))) });
  return { root, before, g: githubRoutes(ctx) };
}

test('localFor of a project chat: the files it changed, also after a commit, against the commit before the chat', async () => {
  const { root, before, g } = setup();
  const r = await g.localFor({ name: 'demo', root, hasPipeline: true }, SLUG, '');
  assert.equal(r.ok, true);
  assert.equal(r.chat, true);
  assert.equal(r.noPr, true);
  assert.equal(r.branch, 'main');
  assert.equal(r.base, before.slice(0, 7), 'compared with the last commit before the chat started');
  assert.equal(r.dirty, 2, 'new.txt and b.txt are not committed');
  const files = [...r.vsBase.matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(files, ['a.txt', 'b.txt', 'new.txt'], 'the committed edit and the shell edit of the git add line stay; the other session file and the file outside the repo are left out');
  assert.match(r.vsBase, /\+a changed/);
  // an unchanged answer is one line
  assert.deepEqual(await g.localFor({ name: 'demo', root, hasPipeline: true }, SLUG, r.sig), { ok: true, same: true, sig: r.sig });
});

test('localFile of a project chat reads the file in the repo root', () => {
  const g = githubRoutes(new Proxy({ planPost: (fn) => fn, PROJECT_CHAT: /^chat-\d{8}-\d{6}$/ }, { get: (t, k) => t[k] }));
  const root = path.join(tmp, 'repo');
  assert.deepEqual(g.localFile({ name: 'demo', root }, SLUG, 'new.txt'), { ok: true, text: 'n\n' });
});
