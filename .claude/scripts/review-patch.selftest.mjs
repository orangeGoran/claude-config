#!/usr/bin/env node
// review-patch.selftest.mjs — tests of review-patch.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/review-patch.selftest.mjs
//
// Every fixture is made up (project acme-api, author Ana Example <ana@example.test>).
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { outOk, parseArgs, buildPatch } from './review-patch.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'review-patch.mjs');
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (dir, rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };

/**
 * Makes a temp repo: main has src/a.js, src/old.js and .gitignore; the branch work commits a change of src/a.js
 * and a rename of src/old.js, then leaves an unstaged edit, an untracked file, an ignored file and a plan file.
 */
function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-patch-'));
  git(dir, 'init', '-q', '-b', 'main');
  put(dir, 'src/a.js', 'export const a = 1;\n');
  put(dir, 'src/old.js', 'export const keep = "acme-api";\nexport const two = 2;\nexport const three = 3;\n');
  put(dir, '.gitignore', 'tmp/\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  put(dir, 'src/a.js', 'export const a = 2;\n');
  git(dir, 'mv', 'src/old.js', 'src/new.js');
  git(dir, 'commit', '-q', '-am', 'work');
  put(dir, 'src/a.js', 'export const a = 3;\n');
  put(dir, 'src/b.js', 'export const b = "new";\n');
  put(dir, 'tmp/ignored.js', 'ignored\n');
  put(dir, '.plans/20261220-100000-demo.md', '# Plan\n');
  return dir;
}

test('outOk: only a relative path below .plans/ that does not leave it', () => {
  for (const ok of ['.plans/.code-reviews/x.patch', '.plans/x.patch']) assert.equal(outOk(ok), true, ok);
  for (const bad of ['', '.plans', '.plans/', '../x.patch', '/tmp/x.patch', 'src/x.patch', '.plans/../src/x.patch', null]) assert.equal(outOk(bad), false, String(bad));
});

test('parseArgs: --base and --out once each, both required', () => {
  assert.deepEqual(parseArgs(['--base', 'main', '--out', '.plans/x.patch']), { base: 'main', out: '.plans/x.patch' });
  assert.deepEqual(parseArgs(['--out', '.plans/x.patch', '--base', 'main']), { base: 'main', out: '.plans/x.patch' });
  for (const bad of [[], ['--base', 'main'], ['--base', 'main', '--base', 'x', '--out', '.plans/x'], ['--base', 'main', '--out'], ['--x', '1', '--base', 'main', '--out', '.plans/x']]) {
    assert.equal(parseArgs(bad), null, bad.join(' '));
  }
});

test('buildPatch: committed, unstaged and untracked work; no ignored file and no .plans/ file', () => {
  const dir = repo();
  try {
    const { text, files } = buildPatch(dir, 'main');
    assert.deepEqual(files, [{ status: 'M', path: 'src/a.js' }, { status: 'R', path: 'src/new.js' }, { status: 'A', path: 'src/b.js' }]);
    assert.ok(text.includes('-export const a = 1;\n+export const a = 3;'), 'the unstaged edit against the merge base');
    assert.ok(text.includes('rename from src/old.js\nrename to src/new.js'), 'the rename');
    assert.ok(text.includes('+++ b/src/b.js\n@@ -0,0 +1 @@\n+export const b = "new";'), 'the untracked file as a new file');
    assert.ok(!text.includes('ignored') && !text.includes('.plans/'), 'no ignored file and no plan file');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the command writes the patch file, prints the summary and the files; a bad base and a bad --out exit 2', () => {
  const dir = repo();
  try {
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: path.join(dir, 'src'), encoding: 'utf8' });
    const r = run('--base', 'main', '--out', '.plans/.code-reviews/work-lean-1.patch');
    assert.equal(r.status, 0, r.stderr);
    const out = path.join(dir, '.plans/.code-reviews/work-lean-1.patch');
    const lines = readFileSync(out, 'utf8').split('\n').length - 1;
    assert.equal(r.stdout, `patch: .plans/.code-reviews/work-lean-1.patch (3 files, ${lines} lines)\nM src/a.js\nR src/new.js\nA src/b.js\n`);
    const bad = run('--base', 'no-such-ref', '--out', '.plans/.code-reviews/y.patch');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^review-patch: bad base no-such-ref/);
    assert.equal(existsSync(path.join(dir, '.plans/.code-reviews/y.patch')), false);
    const usage = run('--base', 'main', '--out', 'src/x.patch');
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /^review-patch: usage:/);
    assert.equal(existsSync(path.join(dir, 'src/x.patch')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
