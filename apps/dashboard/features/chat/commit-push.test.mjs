// commit-push.mjs: the one call of "Do it: commit" (grant → add → commit → push, a rebase when origin moved, a stop on risk).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { commitPush } from './commit-push.mjs';
import { grantOwnerCommit, readOwnerCommit } from './owner-commit.mjs';

const SCRIPT = fileURLToPath(new URL('./commit-push.mjs', import.meta.url));
const MSG = 'feat(chat): one call commits and pushes\n\nBody line with "quotes" and $HOME.';

/** Makes a bare origin and two clones (`me`, `other`) with one first commit on main; gives the folders and a git runner. */
function setup() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'commit-push-'));
  const run = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  const origin = path.join(root, 'origin.git'), me = path.join(root, 'me'), other = path.join(root, 'other');
  run(root, 'init', '-q', '--bare', '-b', 'main', origin);
  for (const d of [me, other]) {
    run(root, 'clone', '-q', origin, d);
    run(d, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    run(d, 'config', 'user.name', 'Ana Example');
    run(d, 'config', 'user.email', 'ana@example.test');
    run(d, 'config', 'commit.gpgsign', 'false');
  }
  for (const f of ['a.js', 'b.js', 'c.js']) writeFileSync(path.join(me, f), 'export const x = 1;\n');
  run(me, 'add', '.');
  run(me, 'commit', '-q', '-m', 'chore: start');
  run(me, 'push', '-q', 'origin', 'main');
  run(other, 'pull', '-q', 'origin', 'main');
  return { root, origin, me, other, run, done: () => rmSync(root, { recursive: true, force: true }) };
}

/** Commits a change of `file` in the folder `dir` and pushes it, as a PR merge on GitHub would. */
function pushFrom(t, dir, file, text) {
  writeFileSync(path.join(dir, file), text);
  t.run(dir, 'add', file);
  t.run(dir, 'commit', '-q', '-m', 'fix: change ' + file);
  t.run(dir, 'push', '-q', 'origin', 'main');
}

test('no grant: it stops and stages nothing', () => {
  const t = setup();
  try {
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    const r = commitPush(t.me);
    assert.equal(r.ok, false);
    assert.match(r.lines.at(-1), /^STOPPED: No owner grant/);
    assert.equal(t.run(t.me, 'diff', '--cached', '--name-only'), '');
    // a grant without a message (the step gate's old form) is not enough for the script
    grantOwnerCommit(t.me, 'git add a.js');
    assert.match(commitPush(t.me).lines.at(-1), /no commit message/);
    // an old grant
    grantOwnerCommit(t.me, 'git add a.js', Date.now() - 11 * 60 * 1000, MSG);
    assert.match(commitPush(t.me).lines.at(-1), /older than 10 minutes/);
  } finally { t.done(); }
});

test('a grant: it stages only the granted files, commits with the message unchanged, pushes and drops the grant', () => {
  const t = setup();
  try {
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    writeFileSync(path.join(t.me, 'b.js'), 'export const x = 3;\n');   // not granted: stays uncommitted
    const g = grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    const r = commitPush(t.me);
    assert.equal(r.ok, true, r.lines.join('\n'));
    assert.match(r.lines[0], /^committed [0-9a-f]+ on main: feat\(chat\): one call commits and pushes$/);
    assert.equal(r.lines.at(-1), 'pushed main to origin');
    assert.equal(t.run(t.origin, 'log', '-1', '--format=%B', 'main'), MSG);
    assert.equal(t.run(t.origin, 'show', '--name-only', '--format=', 'main'), 'a.js');
    assert.match(t.run(t.me, 'status', '--porcelain'), /^M b\.js$/);
    assert.equal(existsSync(g.file), false, 'a pushed commit uses up its grant');
  } finally { t.done(); }
});

test('a file outside the grant that is already staged: it stops before the commit', () => {
  const t = setup();
  try {
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    writeFileSync(path.join(t.me, 'b.js'), 'export const x = 3;\n');
    t.run(t.me, 'add', 'b.js');
    grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    const r = commitPush(t.me);
    assert.match(r.lines.at(-1), /Files outside the grant are staged too: b\.js/);
    assert.equal(t.run(t.me, 'log', '-1', '--format=%s'), 'chore: start');
  } finally { t.done(); }
});

test('origin has new commits: it rebases the local commit on top, keeps the uncommitted files and pushes (no force)', () => {
  const t = setup();
  try {
    pushFrom(t, t.other, 'c.js', 'export const x = 9;\n');
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    writeFileSync(path.join(t.me, 'b.js'), 'export const x = 3;\n');   // uncommitted, origin did not touch it
    writeFileSync(path.join(t.me, 'new.txt'), 'untracked\n');
    grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    const r = commitPush(t.me);
    assert.equal(r.ok, true, r.lines.join('\n'));
    assert.match(r.lines[1], /push refused: origin\/main had new commits; rebased onto origin\/main \(1 new commit from origin\)/);
    assert.deepEqual(t.run(t.origin, 'log', '--format=%s', 'main').split('\n'),
      ['feat(chat): one call commits and pushes', 'fix: change c.js', 'chore: start']);
    assert.equal(readFileSync(path.join(t.me, 'b.js'), 'utf8'), 'export const x = 3;\n');
    assert.equal(readFileSync(path.join(t.me, 'new.txt'), 'utf8'), 'untracked\n');
    assert.equal(t.run(t.me, 'stash', 'list'), '', 'the autostash is put back');
  } finally { t.done(); }
});

test('origin changed a file that is uncommitted here: it stops and the commit stays local', () => {
  const t = setup();
  try {
    pushFrom(t, t.other, 'b.js', 'export const x = 9;\n');
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    writeFileSync(path.join(t.me, 'b.js'), 'export const x = 3;\n');
    grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    const head = t.run(t.origin, 'rev-parse', 'main');
    const r = commitPush(t.me);
    assert.equal(r.ok, false);
    assert.match(r.lines.at(-1), /uncommitted changes here: b\.js\..*The commit stays local\.$/);
    assert.equal(t.run(t.me, 'log', '-1', '--format=%s'), 'feat(chat): one call commits and pushes');
    assert.equal(t.run(t.origin, 'rev-parse', 'main'), head);
    assert.equal(readFileSync(path.join(t.me, 'b.js'), 'utf8'), 'export const x = 3;\n');
  } finally { t.done(); }
});

test('a rebase conflict: it undoes the rebase, keeps the local commit and says which file', () => {
  const t = setup();
  try {
    pushFrom(t, t.other, 'a.js', 'export const x = 9;\n');
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    const r = commitPush(t.me);
    assert.equal(r.ok, false);
    assert.match(r.lines.at(-1), /conflict in a\.js; it was undone/);
    assert.equal(t.run(t.me, 'log', '-1', '--format=%s'), 'feat(chat): one call commits and pushes');
    assert.equal(existsSync(path.join(t.me, '.git/rebase-merge')) || existsSync(path.join(t.me, '.git/rebase-apply')), false);
    assert.equal(t.run(t.me, 'status', '--porcelain'), '');
  } finally { t.done(); }
});

test('a second run after a failed push skips the commit and pushes; the CLI prints the lines', () => {
  const t = setup();
  try {
    writeFileSync(path.join(t.me, 'a.js'), 'export const x = 2;\n');
    grantOwnerCommit(t.me, 'git add a.js', Date.now(), MSG);
    t.run(t.me, 'remote', 'set-url', 'origin', path.join(t.root, 'gone.git'));
    const r1 = commitPush(t.me);
    assert.equal(r1.ok, false);
    assert.match(r1.lines.at(-1), /git push failed: .*The commit stays local\.$/s);
    assert.equal(readOwnerCommit(t.me).ok, true, 'a failed push keeps the grant for a second run');
    t.run(t.me, 'remote', 'set-url', 'origin', t.origin);
    const cli = spawnSync(process.execPath, [SCRIPT], { cwd: t.me, encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stdout + cli.stderr);
    assert.match(cli.stdout, /already has this commit\npushed main to origin\n$/);
    assert.equal(t.run(t.origin, 'log', '-1', '--format=%B', 'main'), MSG);
  } finally { t.done(); }
});
