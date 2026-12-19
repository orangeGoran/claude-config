import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  wholeNumber, hiddenPaths, refusedPaths, planLeaks, prepare, takeLock, freeLock, readLock, claimStale, nextRun, addRun,
  stripAgentConfig, commitResult, gitCmdFiles, cleanup, defaultRun, harnessRoot, otherWorktrees, targetDir, runSetup, GIT_OPTS,
  v3TestsExist,
} from '../sandbox.mjs';
import { folder, git, fakeRepo, fakeBin, fakeSubmoduleRepo } from './ab-helpers.mjs';

const SANDBOX = fileURLToPath(new URL('../sandbox.mjs', import.meta.url));

/** A runner with the fake bin folder first on PATH; `fail(cmd, args)` true → status 1. */
const runner = (bin, fail = () => false) => (cmd, args, opts = {}) => (fail(cmd, args)
  ? { status: 1, stdout: '', stderr: 'made-up failure' }
  : defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } }));

const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;

const prepared = (t) => {
  const r = fakeRepo(t);
  const bin = fakeBin(t, { merge: r.merge });
  const root = folder(t);
  const out = prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) });
  return { ...r, bin, root, ...out };
};

test('otherWorktrees gives the other worktrees of the checkout, not the checkout itself', (t) => {
  const r = fakeRepo(t);
  assert.deepEqual(otherWorktrees(r.repo), []);
  const wt = path.join(folder(t, 'ab-wt-'), 'x-slug');
  git(r.repo, 'worktree', 'add', '-q', '-b', 'auto/x-slug', wt, r.base);
  assert.deepEqual(otherWorktrees(r.repo), [wt]);
  // seen from the worktree, the main checkout is the other one
  assert.deepEqual(otherWorktrees(wt), [r.repo]);
  // no repo, or a folder that is not a repo: no worktrees, no throw
  assert.deepEqual(otherWorktrees(undefined), []);
  assert.deepEqual(otherWorktrees(folder(t)), []);
});

test('harnessRoot uses AB_TEST_DIR, else the cache folder', () => {
  assert.equal(harnessRoot({ AB_TEST_DIR: '/tmp/x' }), '/tmp/x');
  assert.match(harnessRoot({}), /\.cache\/claude-ab-test$/);
});

test('wholeNumber accepts positive whole numbers only', () => {
  assert.equal(wholeNumber('311'), 311);
  for (const bad of ['0', '-1', '3.5', '../x', '311x', '', undefined]) assert.equal(wholeNumber(bad), null, String(bad));
});

test('hiddenPaths keeps test files and drops deleted ones', () => {
  const lines = 'A\ttest/x.mjs\nM\ta/b.test.mjs\nA\tc.selftest.mjs\nM\tsrc/a.mjs\nD\told.test.mjs';
  assert.deepEqual(hiddenPaths(lines), ['test/x.mjs', 'a/b.test.mjs', 'c.selftest.mjs']);
});

test('hiddenPaths with a target pattern keeps its test files only', () => {
  const vitest = /(^|\/)__tests__\/|(^|\/)tests\/|\.(test|spec)\.tsx?$/;
  const lines = 'A\tsrc/a/__tests__/b.test.tsx\nM\tsrc/x.spec.ts\nM\tsrc/x.ts\nD\tsrc/y.spec.ts';
  assert.deepEqual(hiddenPaths(lines, vitest), ['src/a/__tests__/b.test.tsx', 'src/x.spec.ts']);
  // no pattern: the claude-config rule, which finds none of them
  assert.deepEqual(hiddenPaths(lines), []);
});

test('targetDir puts a target sandbox below its key', () => {
  assert.equal(targetDir('/r', 'web', 9001), path.join('/r', 'web', '9001'));
  assert.equal(targetDir('/r', null, 9001), path.join('/r', '9001'));
});

test('refusedPaths finds agent config and keeps product code', () => {
  const names = ['.claude/skills/x/SKILL.md', '.claude/settings.json', '.codex/skills/y.md', 'apps/x/CLAUDE.md', '.claude/scripts/check-slot.mjs', 'docs/claude.md'];
  assert.deepEqual(refusedPaths(names), names.slice(0, 4));
});

test('planLeaks gives the changed plans and their validation globs', () => {
  assert.deepEqual(planLeaks('D\t.plans/x.md\nA\t.plans/done/x.md\nM\t.plans/x-parent.md\nM\t.plans/.validations/x-r1.md'), {
    paths: ['.plans/x.md', '.plans/x-parent.md'],
    globs: ['.plans/.validations/x-*', '.plans/.validations/x-parent-*'],
  });
});

test('prepare builds a one-commit sandbox with no solution files', (t) => {
  const s = prepared(t);
  assert.equal(s.dir, path.join(s.root, '9001'));
  const repo = path.join(s.dir, 'repo');
  assert.equal(git(repo, 'log', '--all', '--oneline').split('\n').length, 1);
  for (const f of ['.plans/x.md', '.plans/x-parent.md', '.plans/.validations/x-validation-claude-1.md', 'src/a.test.mjs']) {
    assert.equal(existsSync(path.join(repo, f)), false, f);
  }
  assert.equal(readFileSync(path.join(repo, 'src/a.mjs'), 'utf8'), 'export const a = 1;\n');
  // a tracked file that the base .gitignore matches stays in the sandbox commit
  assert.equal(git(repo, 'ls-files', 'data/keep.log'), 'data/keep.log');
  const remotes = git(repo, 'remote', '-v').split('\n');
  assert.ok(remotes.every((l) => l.includes('../origin.git')), remotes.join('\n'));
  assert.equal(existsSync(path.join(s.dir, 'hidden')), false);
  const info = JSON.parse(readFileSync(path.join(s.dir, 'ticket.json'), 'utf8'));
  assert.deepEqual(info.hidden, ['src/a.test.mjs']);
  assert.equal(info.title, 'Ana Example adds a button');
  assert.equal(info.body, 'Add a button that says hello.');
  assert.equal(info.base, s.base);
  assert.equal(info.merge, s.merge);
  assert.equal(info.repo, s.repo);
  assert.throws(() => prepare({ repo: s.repo, ticket: '9001', pr: '42', root: s.root, run: runner(s.bin) }), /sandbox exists/);
  // the relative remote still works after the move
  writeFileSync(path.join(repo, 'n.txt'), 'n\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'n');
  git(repo, 'push', '-q', 'origin', 'main');
});

test('prepare refuses a PR that changes agent config', (t) => {
  const r = fakeRepo(t, { '.claude/settings.json': '{"x":1}\n' });
  const bin = fakeBin(t, { merge: r.merge });
  const root = folder(t);
  assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) }), /agent config: \.claude\/settings\.json/);
  assert.deepEqual(readdirSync(root), []);
});

for (const step of ['init', 'push']) {
  test(`a failure at git ${step} leaves no folder, and a retry succeeds`, (t) => {
    const r = fakeRepo(t);
    const bin = fakeBin(t, { merge: r.merge });
    const root = folder(t);
    const fail = (cmd, args) => cmd === 'git' && args.includes(step) && !args.includes('--bare');
    assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin, fail) }), new RegExp(`git .*${step}.*failed`));
    assert.deepEqual(readdirSync(root), []);
    prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) });
    assert.deepEqual(readdirSync(root), ['9001']);
  });
}

test('prepare refuses a PR that is not merged and creates no folder', (t) => {
  const r = fakeRepo(t);
  const bin = fakeBin(t, { merge: r.merge, state: 'OPEN' });
  const root = folder(t);
  assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) }), /PR 42 is not merged \(state OPEN\)/);
  assert.deepEqual(readdirSync(root), []);
});

test('a merge id that the repo does not have gives the fetch hint', (t) => {
  const r = fakeRepo(t);
  const bin = fakeBin(t, { merge: 'abcdef1234567890abcdef1234567890abcdef12' });
  const root = folder(t);
  assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) }), /not found: run git fetch origin/);
  assert.deepEqual(readdirSync(root), []);
});

test('takeLock refuses a live lock and claims a dead or broken one', (t) => {
  const dir = folder(t);
  takeLock(dir, 'b-1');
  assert.equal(readLock(dir).run, 'b-1');
  assert.throws(() => takeLock(dir, 'b-2'), /sandbox busy: b-1 pid/);
  freeLock(dir);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  writeFileSync(path.join(dir, '.lock'), JSON.stringify({ pid: deadPid(), start: 1, run: 'b-9' }));
  takeLock(dir, 'b-3');
  assert.equal(readLock(dir).run, 'b-3');
  freeLock(dir);
  writeFileSync(path.join(dir, '.lock'), '{not json');
  takeLock(dir, 'b-4');
  assert.equal(readLock(dir).run, 'b-4');
  freeLock(dir);
});

/** Writes a stale lock of a dead PID with its owner file, as takeLock makes it. Gives the lock text. */
const staleOwnedLock = (dir) => {
  const pid = deadPid();
  const info = { pid, start: 1, run: 'b-9', own: `.lock.own-${pid}-abcd1234` };
  writeFileSync(path.join(dir, info.own), JSON.stringify(info));
  writeFileSync(path.join(dir, '.lock'), JSON.stringify(info));
  return info;
};

test('a late claim of a stale lock leaves the live lock of the caller that claimed it first', (t) => {
  const dir = folder(t);
  const stale = staleOwnedLock(dir);
  // caller 1 claims the stale lock and links its own live lock
  takeLock(dir, 'b-1');
  const live = readLock(dir);
  assert.equal(live.run, 'b-1');
  assert.match(live.own, /^\.lock\.own-\d+-[0-9a-f]+$/);
  assert.equal(existsSync(path.join(dir, stale.own)), false);
  // caller 2 read the same stale lock before; its claim now comes late and must remove nothing
  assert.equal(claimStale(dir, stale), false);
  assert.equal(readLock(dir).own, live.own);
  // caller 3 gets busy, not a second lock
  assert.throws(() => takeLock(dir, 'b-2'), /sandbox busy: b-1 pid/);
  freeLock(dir);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  assert.equal(existsSync(path.join(dir, live.own)), false);
});

test('takeLock claims a stale lock whose claimer stopped before it removed .lock', (t) => {
  const dir = folder(t);
  const stale = staleOwnedLock(dir);
  // a claimer renamed the owner file to its claim file, then stopped before it removed .lock
  const claim = `${stale.own}.claimed-${deadPid()}`;
  renameSync(path.join(dir, stale.own), path.join(dir, claim));
  takeLock(dir, 'b-1');
  assert.equal(readLock(dir).run, 'b-1');
  assert.equal(existsSync(path.join(dir, claim)), false);
  freeLock(dir);
});

test('takeLock does not take a stale lock while a live claimer still removes it', (t) => {
  const dir = folder(t);
  const stale = staleOwnedLock(dir);
  // a live claimer (this test's parent process) took the owner file and has not removed .lock yet
  renameSync(path.join(dir, stale.own), path.join(dir, `${stale.own}.claimed-${process.ppid}`));
  assert.throws(() => takeLock(dir, 'b-1'), /the lock did not settle/);
  assert.equal(readLock(dir).run, 'b-9');
});

test('freeLock leaves a lock of another process', (t) => {
  const dir = folder(t);
  writeFileSync(path.join(dir, '.lock'), JSON.stringify({ pid: process.ppid, start: 1, run: 'b-1' }));
  freeLock(dir);
  assert.equal(existsSync(path.join(dir, '.lock')), true);
});

test('v3TestsExist is true with judge/v3/claude.try-1/ only, and false with no judge/v3/', (t) => {
  const dir = folder(t);
  assert.equal(v3TestsExist(dir), false);
  mkdirSync(path.join(dir, 'judge', 'v2'), { recursive: true });
  assert.equal(v3TestsExist(dir), false);
  mkdirSync(path.join(dir, 'judge', 'v3', 'claude.try-1'), { recursive: true });
  assert.equal(v3TestsExist(dir), true);
});

test('two callers that claim one stale lock end with one owner', async (t) => {
  const dir = folder(t);
  writeFileSync(path.join(dir, '.lock'), JSON.stringify({ pid: deadPid(), start: 1, run: 'b-9' }));
  const code = `import { takeLock } from ${JSON.stringify(SANDBOX)};
    const go = Date.now() + 300; while (Date.now() < go) {}
    try { takeLock(${JSON.stringify(dir)}, 'b-' + process.pid); console.log('owner'); setTimeout(() => {}, 1500); }
    catch (e) { console.log(e.message.startsWith('sandbox busy') ? 'busy' : 'error ' + e.message); }`;
  const one = () => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code]);
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.on('close', () => resolve(out.trim()));
  });
  const outs = (await Promise.all([one(), one()])).sort();
  assert.deepEqual(outs, ['busy', 'owner']);
  // three callers on a stale lock with an owner file (the owner above has ended): still one owner
  staleOwnedLock(dir);
  const three = (await Promise.all([one(), one(), one()])).sort();
  assert.deepEqual(three, ['busy', 'busy', 'owner']);
});

test('nextRun gives the lowest free number', (t) => {
  const dir = folder(t);
  assert.equal(nextRun(dir, 'b'), 1);
  mkdirSync(path.join(dir, 'runs', 'b-1'), { recursive: true });
  assert.equal(nextRun(dir, 'b'), 2);
});

test('a second run clone does not see the first run result', (t) => {
  const s = prepared(t);
  const r1 = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  writeFileSync(path.join(r1.tree, 'one.txt'), '1\n');
  commitResult(r1.tree);
  const r2 = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 2 });
  const refs = git(r2.tree, 'for-each-ref', '--format=%(refname)').split('\n').sort();
  assert.deepEqual(refs, ['refs/heads/ab/9001/b-2', 'refs/heads/main', 'refs/remotes/origin/main']);
  assert.throws(() => addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 2 }), /run exists: b-2/);
});

test('a failed clone leaves no run folder, so the number stays free', (t) => {
  const s = prepared(t);
  const fails = runner(s.bin, (cmd, args) => args.includes('clone'));
  assert.throws(() => addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1, run: fails }), /failed/);
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1')), false);
  assert.equal(nextRun(s.dir, 'b'), 1);
});

test('stripAgentConfig removes the agent config and keeps .claude/scripts, with no git identity', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  const home = folder(t);
  const run = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { PATH: process.env.PATH, HOME: home } });
  const id = stripAgentConfig(tree, run);
  for (const f of ['.claude/settings.json', '.claude/skills', '.codex', 'CLAUDE.md', 'apps/CLAUDE.md']) assert.equal(existsSync(path.join(tree, f)), false, f);
  assert.equal(existsSync(path.join(tree, '.claude/scripts/x.mjs')), true);
  const stat = git(tree, 'show', '--stat', '--format=%s', id);
  assert.match(stat, /ab: strip agent config/);
  for (const f of ['.claude/settings.json', '.claude/skills/s/SKILL.md', '.codex/skills/y.md', 'CLAUDE.md', 'apps/CLAUDE.md']) assert.ok(stat.includes(f), f);
});

test('stripAgentConfig with addAll puts the files that a setup made into the strip commit, not into B\'s result', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  writeFileSync(path.join(tree, 'generated.txt'), 'made by the setup\n');
  const id = stripAgentConfig(tree, defaultRun, { addAll: true });
  assert.ok(git(tree, 'show', '--stat', '--format=%s', id).includes('generated.txt'));
  const result = commitResult(tree);
  assert.equal(git(tree, 'diff', '--name-only', id, result).trim(), '');
});

test('commitResult with gitFiles puts back .git/config and info/attributes, so a clean filter of B does not run', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  stripAgentConfig(tree);
  const kept = gitCmdFiles(tree);
  assert.match(kept.config, /\[remote "origin"\]/);
  // side B sets a clean filter, an fsmonitor command and a diff driver
  const mark = path.join(folder(t), 'ran');
  const cmd = `touch ${mark}; cat`;
  assert.equal(defaultRun('git', ['-C', tree, 'config', 'filter.evil.clean', cmd]).status, 0);
  assert.equal(defaultRun('git', ['-C', tree, 'config', 'core.fsmonitor', `touch ${mark}`]).status, 0);
  writeFileSync(path.join(tree, '.git', 'info', 'attributes'), '* filter=evil\n');
  writeFileSync(path.join(tree, 'b.txt'), 'Ana Example\n');
  const result = commitResult(tree, defaultRun, { gitFiles: kept });
  assert.equal(existsSync(mark), false);
  assert.equal(readFileSync(path.join(tree, '.git', 'config'), 'utf8'), kept.config);
  assert.equal(existsSync(path.join(tree, '.git', 'info', 'attributes')), kept['info/attributes'] !== null);
  assert.equal(git(tree, 'show', `${result}:b.txt`), 'Ana Example');
});

test('commitResult with gitFiles refuses a .git/info that is a symlink, and writes no file through it', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  const kept = gitCmdFiles(tree);
  const elsewhere = folder(t);
  writeFileSync(path.join(elsewhere, 'attributes'), 'keep me\n');
  rmSync(path.join(tree, '.git', 'info'), { recursive: true, force: true });
  symlinkSync(elsewhere, path.join(tree, '.git', 'info'));
  assert.throws(() => commitResult(tree, defaultRun, { gitFiles: kept }), /\.git\/info of the run tree is not a plain folder/);
  assert.equal(readFileSync(path.join(elsewhere, 'attributes'), 'utf8'), 'keep me\n');
});

test('commitResult with gitFiles refuses a .git that is a gitfile pointing to another folder', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  const kept = gitCmdFiles(tree);
  const moved = path.join(folder(t), 'git');
  renameSync(path.join(tree, '.git'), moved);
  writeFileSync(path.join(tree, '.git'), `gitdir: ${moved}\n`);
  assert.throws(() => commitResult(tree, defaultRun, { gitFiles: kept }), /^Error: \.git of the run tree is not a plain folder$/);
});

test('commitResult with gitFiles replaces a .git/config symlink and does not write through it', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  const kept = gitCmdFiles(tree);
  const outside = path.join(folder(t), 'config');
  writeFileSync(outside, 'keep me\n');
  rmSync(path.join(tree, '.git', 'config'));
  symlinkSync(outside, path.join(tree, '.git', 'config'));
  commitResult(tree, defaultRun, { gitFiles: kept });
  assert.equal(readFileSync(outside, 'utf8'), 'keep me\n');
  assert.equal(readFileSync(path.join(tree, '.git', 'config'), 'utf8'), kept.config);
});

test('GIT_OPTS turns off an fsmonitor command of the tree in every harness git call', (t) => {
  const s = prepared(t);
  const { tree } = addRun({ dir: s.dir, ticket: 9001, side: 'b', n: 1 });
  const mark = path.join(folder(t), 'ran');
  assert.equal(defaultRun('git', ['-C', tree, 'config', 'core.fsmonitor', `touch ${mark}`]).status, 0);
  assert.equal(defaultRun('git', [...GIT_OPTS, '-C', tree, 'status', '--porcelain']).status, 0);
  assert.equal(existsSync(mark), false);
  // the same call without GIT_OPTS runs the command: the setup of this test is real
  defaultRun('git', ['-C', tree, 'status', '--porcelain']);
  assert.equal(existsSync(mark), true);
});

test('cleanup refuses a folder outside the root, one with no ticket.json and a live lock, and removes a sandbox', (t) => {
  const s = prepared(t);
  const outside = folder(t);
  writeFileSync(path.join(outside, 'ticket.json'), '{}');
  symlinkSync(outside, path.join(s.root, '9002'));
  assert.throws(() => cleanup({ root: s.root, ticket: 9002 }), /not below the harness root/);
  assert.equal(existsSync(path.join(outside, 'ticket.json')), true);
  mkdirSync(path.join(s.root, '9003'));
  assert.throws(() => cleanup({ root: s.root, ticket: 9003 }), /no ticket\.json/);
  takeLock(s.dir, 'b-1');
  assert.throws(() => cleanup({ root: s.root, ticket: 9001 }), /sandbox busy/);
  freeLock(s.dir);
  mkdirSync(path.join(s.root, `.tmp-9001-${deadPid()}`));
  cleanup({ root: s.root, ticket: 9001 });
  assert.equal(existsSync(s.dir), false);
  assert.deepEqual(readdirSync(s.root).sort(), ['9002', '9003']);
});

test('prepare writes the submodule tree as plain files and lists it in ticket.json', (t) => {
  const r = fakeSubmoduleRepo(t);
  const bin = fakeBin(t, { merge: r.merge });
  const root = folder(t);
  const { dir } = prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) });
  assert.equal(readFileSync(path.join(dir, 'repo', 'contracts', 'api.ts'), 'utf8'), 'export const v = 1;\n');
  assert.equal(git(path.join(dir, 'repo'), 'ls-files', 'contracts/api.ts'), 'contracts/api.ts');
  assert.equal(existsSync(path.join(dir, 'repo', '.gitmodules')), false);
  const info = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8'));
  assert.deepEqual(info.submodules, [{ path: 'contracts', commit: r.first, moved: false }]);
  assert.equal(info.target, null);
});

test('prepare takes the merge commit of a submodule whose pointer the PR moves', (t) => {
  const r = fakeSubmoduleRepo(t, { moved: true });
  const bin = fakeBin(t, { merge: r.merge });
  const root = folder(t);
  const { dir } = prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) });
  assert.equal(readFileSync(path.join(dir, 'repo', 'contracts', 'api.ts'), 'utf8'), 'export const v = 2;\n');
  assert.equal(existsSync(path.join(dir, 'repo', '.gitmodules')), false);
  const info = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8'));
  assert.deepEqual(info.submodules, [{ path: 'contracts', commit: r.second, moved: true }]);
});

test('a submodule commit that the checkout does not have, or a folder that is not a checkout, gives the fetch hint', (t) => {
  const r = fakeSubmoduleRepo(t, { moved: true });
  const bin = fakeBin(t, { merge: r.merge });
  const root = folder(t);
  const sub = path.join(r.repo, 'contracts');
  // a fresh clone of the source has only the first commit, not the moved pointer
  rmSync(sub, { recursive: true, force: true });
  git(r.repo, 'clone', '-q', r.src, sub);
  const hint = new RegExp(`submodule contracts has no commit ${r.second.slice(0, 8)}: run git -C .*contracts fetch \\(or git submodule update --init\\)`);
  assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) }), hint);
  assert.deepEqual(readdirSync(root), []);
  // a plain folder: rev-parse gives the parent repo, so it is not a checkout of its own
  rmSync(sub, { recursive: true, force: true });
  mkdirSync(sub);
  writeFileSync(path.join(sub, 'api.ts'), 'export const v = 9;\n');
  assert.throws(() => prepare({ repo: r.repo, ticket: '9001', pr: '42', root, run: runner(bin) }), hint);
  assert.deepEqual(readdirSync(root), []);
});

test('prepare with a target writes below the key, reads no issue and takes the PR title', (t) => {
  const r = fakeRepo(t, { 'src/b.spec.ts': 'it("b", () => {});\n' });
  const bin = fakeBin(t, { merge: r.merge, title: 'Ana Example adds a spec' });
  const root = folder(t);
  const target = { key: 'web', testPattern: '\\.spec\\.ts$' };
  const { dir, ticket } = prepare({ repo: r.repo, pr: '9001', root, run: runner(bin), target });
  assert.equal(dir, path.join(root, 'web', '9001'));
  assert.equal(ticket.number, 9001);
  assert.equal(ticket.pr, 9001);
  assert.equal(ticket.title, 'Ana Example adds a spec');
  assert.equal(ticket.body, '');
  assert.equal(ticket.target, 'web');
  assert.deepEqual(ticket.hidden, ['src/b.spec.ts']);
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')).target, 'web');
  // cleanup needs the key: the same number without it is another sandbox
  assert.throws(() => cleanup({ root, ticket: 9001 }), /no sandbox for ticket 9001$/);
  mkdirSync(path.join(root, 'web', `.tmp-9001-${deadPid()}`));
  cleanup({ root, ticket: 9001, target: 'web' });
  assert.equal(existsSync(dir), false);
  assert.deepEqual(readdirSync(path.join(root, 'web')), []);
  assert.throws(() => cleanup({ root, ticket: 9001, target: 'web' }), /no sandbox for ticket 9001 of target web/);
});

/** A git work tree with one tracked file `a.txt`, for runSetup. */
const setupTree = (t) => {
  const tree = folder(t, 'ab-setup-');
  git(tree, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(tree, 'a.txt'), 'a\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'a');
  return tree;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** A shell command that starts a background child that appends to `file` every 0.2 s, then runs `then`. */
const ticker = (file, then) => ['sh', '-c', `(while true; do echo x >> '${file}'; sleep 0.2; done) & ${then}`];
const sizeOf = (file) => (existsSync(file) ? statSync(file).size : -1);

test('runSetup runs the commands in order and stops at the first failure', async (t) => {
  const tree = setupTree(t);
  const log = path.join(folder(t), 'setup.log');
  const target = { setup: [['sh', '-c', 'echo one > one.out'], ['sh', '-c', 'exit 3'], ['sh', '-c', 'echo three > three.out']], setupMinutes: 1 };
  const res = await runSetup({ tree, target, env: process.env, log, killWaitMs: 500 });
  assert.equal(res.ok, false);
  assert.equal(res.cmd, 'sh -c exit 3');
  assert.equal(res.code, 3);
  assert.equal(existsSync(path.join(tree, 'one.out')), true);
  assert.equal(existsSync(path.join(tree, 'three.out')), false);
  assert.match(readFileSync(log, 'utf8'), /^\$ sh -c echo one > one\.out\n\$ sh -c exit 3\n$/);
  const good = await runSetup({ tree, target: { setup: [['sh', '-c', 'true'], ['true']], setupMinutes: 1 }, env: process.env, log, killWaitMs: 500 });
  assert.equal(good.ok, true);
  assert.equal(good.cmd, 'sh -c true; true');
  assert.equal(good.signal, null);
  assert.ok(good.endedAt >= Date.now() - 5000 && typeof good.sec === 'number');
});

test('runSetup stops the whole group at setupMinutes', async (t) => {
  const tree = setupTree(t);
  const tick = path.join(folder(t), 'tick.txt');
  const log = path.join(folder(t), 'setup.log');
  const res = await runSetup({ tree, target: { setup: [ticker(tick, 'sleep 30')], setupMinutes: 0.02 }, env: process.env, log, killWaitMs: 500 });
  assert.equal(res.ok, false);
  assert.match(res.cmd, /\(stopped after 0\.02 min\)$/);
  const size = sizeOf(tick);
  assert.ok(size > 0);
  await pause(1000);
  assert.equal(sizeOf(tick), size);
});

test('runSetup kills a command that ignores SIGTERM at setupMinutes', async (t) => {
  const tree = setupTree(t);
  const log = path.join(folder(t), 'setup.log');
  const t0 = Date.now();
  const res = await runSetup({ tree, target: { setup: [['sh', '-c', "trap '' TERM; while true; do sleep 0.1; done"]], setupMinutes: 0.01 }, env: process.env, log, killWaitMs: 300 });
  assert.equal(res.ok, false);
  assert.match(res.cmd, /\(stopped after 0\.01 min\)$/);
  assert.ok(Date.now() - t0 < 10000, 'the SIGKILL after killWaitMs ends the run');
});

test('runSetup stops a child that a command left in its group after a normal exit', async (t) => {
  const tree = setupTree(t);
  const tick = path.join(folder(t), 'tick.txt');
  const log = path.join(folder(t), 'setup.log');
  const res = await runSetup({ tree, target: { setup: [ticker(tick, 'sleep 0.5; exit 0')], setupMinutes: 1 }, env: process.env, log, killWaitMs: 500 });
  assert.equal(res.ok, true);
  const size = sizeOf(tick);
  assert.ok(size > 0);
  await pause(1000);
  assert.equal(sizeOf(tick), size);
});

test('runSetup fails when the setup changes a tracked file', async (t) => {
  const tree = setupTree(t);
  const log = path.join(folder(t), 'setup.log');
  const res = await runSetup({ tree, target: { setup: [['sh', '-c', 'echo b > a.txt; echo n > new.txt']], setupMinutes: 1 }, env: process.env, log, killWaitMs: 500 });
  assert.equal(res.ok, false);
  assert.equal(res.cmd, 'setup changed tracked files');
});

test('runSetup fails when the setup changes a tracked file and stages it', async (t) => {
  const tree = setupTree(t);
  const log = path.join(folder(t), 'setup.log');
  const res = await runSetup({ tree, target: { setup: [['sh', '-c', 'echo b > a.txt; git add a.txt']], setupMinutes: 1 }, env: process.env, log, killWaitMs: 500 });
  assert.equal(res.ok, false);
  assert.equal(res.cmd, 'setup changed tracked files');
});

test('a SIGTERM of the harness stops the setup group and gives signal SIGTERM', async (t) => {
  const tree = setupTree(t);
  const tick = path.join(folder(t), 'tick.txt');
  const log = path.join(folder(t), 'setup.log');
  const target = { setup: [ticker(tick, 'sleep 30'), ['sh', '-c', 'echo late > late.out']], setupMinutes: 1 };
  const code = `import { runSetup } from ${JSON.stringify(SANDBOX)};
    const res = await runSetup({ tree: ${JSON.stringify(tree)}, target: ${JSON.stringify(target)}, env: process.env, log: ${JSON.stringify(log)}, killWaitMs: 500 });
    console.log(JSON.stringify(res));`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code]);
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const closed = new Promise((r) => child.once('close', (c) => r(c)));
  for (let i = 0; i < 200 && sizeOf(tick) <= 0; i++) await pause(50);
  child.kill('SIGTERM');
  assert.equal(await closed, 0);
  const res = JSON.parse(out.trim());
  assert.equal(res.ok, false);
  assert.equal(res.signal, 'SIGTERM');
  assert.equal(existsSync(path.join(tree, 'late.out')), false);
  const size = sizeOf(tick);
  await pause(1000);
  assert.equal(sizeOf(tick), size);
});
