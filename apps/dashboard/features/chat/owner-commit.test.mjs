// The owner grant of "Do it: commit": the path parser, the grant file, and the step gate that reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ownerCommitPaths, grantOwnerCommit, dropOwnerCommit, readOwnerCommit, OWNER_COMMIT_FILE } from './owner-commit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const GUARD = path.join(ROOT, '.claude/scripts/workflow-guard.sh');
const TEMPLATE = path.join(ROOT, 'skills/bootstrap-project/templates/modules/step-gate/dot-claude/scripts/workflow-guard.sh');

test('ownerCommitPaths takes only a plain git add of named paths', () => {
  assert.deepEqual(ownerCommitPaths('git add src/a.js test/a.test.mjs'), ['src/a.js', 'test/a.test.mjs']);
  assert.deepEqual(ownerCommitPaths('  git add docs/  '), ['docs/']);
  for (const bad of ['git add -A', 'git add .', 'git add ./', 'git add --all', 'git add -u src', 'git add *.js', 'git add "a b.js"',
    'git add a.js; rm x', 'git add $(x)', 'git add ../other/x.js', 'git add /etc/x', 'git add', 'git commit -m x', '', null])
    assert.equal(ownerCommitPaths(bad), null, String(bad));
});

test('the step gate lets an owner-granted commit pass, and only that one', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'owner-commit-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  try {
    git('init', '-q', '-b', 'main');
    mkdirSync(path.join(dir, '.claude/scripts'), { recursive: true });
    copyFileSync(GUARD, path.join(dir, '.claude/scripts/workflow-guard.sh'));
    mkdirSync(path.join(dir, 'src'));
    for (const f of ['src/a.js', 'src/b.js', 'other.js']) writeFileSync(path.join(dir, f), 'export const x = 1;\n');
    const guard = (command) => spawnSync('bash', [path.join(dir, '.claude/scripts/workflow-guard.sh')],
      { cwd: dir, input: JSON.stringify({ tool_input: { command }, cwd: dir }), encoding: 'utf8' });
    git('add', 'src/a.js');
    // no grant: blocked, and the message names the button
    const no = guard('git commit -m "feat: x"');
    assert.equal(no.status, 2, no.stderr);
    assert.match(no.stderr, /Do it: commit/);
    // a grant for the staged file: passes; -a never passes
    const g = grantOwnerCommit(dir, 'git add src/a.js');
    assert.equal(g.ok, true);
    assert.equal(path.basename(g.file), OWNER_COMMIT_FILE);
    assert.deepEqual(JSON.parse(readFileSync(g.file, 'utf8')).paths, ['src/a.js']);
    assert.equal(guard('git commit -m "feat: x"').status, 0);
    assert.equal(guard('git commit -am "feat: x"').status, 2, 'commit -a adds files the grant does not name');
    // a staged file outside the grant: blocked
    git('add', 'other.js');
    assert.equal(guard('git commit -m "feat: x"').status, 2);
    // a granted folder holds its files
    git('reset', '-q', 'other.js');
    git('add', 'src/b.js');
    assert.equal(grantOwnerCommit(dir, 'git add src/').ok, true);
    assert.equal(guard('git commit -m "feat: x"').status, 0);
    // an old grant (over 10 minutes): blocked
    assert.equal(grantOwnerCommit(dir, 'git add src/', Date.now() - 11 * 60 * 1000).ok, true);
    assert.equal(guard('git commit -m "feat: x"').status, 2);
    // a dropped grant: blocked
    const d = grantOwnerCommit(dir, 'git add src/');
    dropOwnerCommit(d.file);
    assert.equal(existsSync(d.file), false);
    assert.equal(guard('git commit -m "feat: x"').status, 2);
    // a bad add line or a folder that is no repo writes no grant
    assert.equal(grantOwnerCommit(dir, 'git add -A').ok, false);
    assert.equal(grantOwnerCommit(os.tmpdir(), 'git add src/a.js').ok, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a grant with a message: readOwnerCommit gives the paths and the message, only while fresh', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'owner-commit-msg-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    const g = grantOwnerCommit(dir, 'git add ./src/ b.js', 1000, '  fix(chat): x\n\nBody.  ');
    assert.equal(g.ok, true);
    assert.deepEqual(readOwnerCommit(dir, 2000), { ok: true, file: g.file, paths: ['src', 'b.js'], msg: 'fix(chat): x\n\nBody.' });
    assert.match(readOwnerCommit(dir, 1000 + 10 * 60 * 1000).error, /older than 10 minutes/);
    assert.match(readOwnerCommit(dir, 999).error, /older than 10 minutes/, 'a grant from the future is no grant');
    grantOwnerCommit(dir, 'git add b.js', 1000);
    assert.match(readOwnerCommit(dir, 2000).error, /no commit message/);
    dropOwnerCommit(g.file);
    assert.match(readOwnerCommit(dir, 2000).error, /No owner grant/);
    assert.match(readOwnerCommit(os.tmpdir()).error, /not a git repo/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the send route puts the message in the grant and sends the request to run commit-push.mjs', () => {
  const src = readFileSync(path.join(ROOT, 'apps/dashboard/features/chat/chat-actions.mjs'), 'utf8');
  assert.match(src, /grantOwnerCommit\(ctx\.chatNow\(\)\.planSessions\(proj, slug\)\.wtPath, b\.commitAdd, Date\.now\(\), b\.commitMsg\)/);
  assert.match(src, /new URL\('\.\/commit-push\.mjs', import\.meta\.url\)/);
  assert.match(src, /text = commitRequest\(COMMIT_PUSH\); b = \{ \.\.\.b, text \}/);
});

test('the step-gate template has the same grant check as this repo', () => {
  const block = (s) => s.slice(s.indexOf('# Allow a commit that the owner asked for'), s.indexOf('# Allow plan-only commits'));
  const mine = block(readFileSync(GUARD, 'utf8'));
  assert.ok(mine.includes('claude-owner-commit.json'));
  assert.equal(block(readFileSync(TEMPLATE, 'utf8')), mine);
});
