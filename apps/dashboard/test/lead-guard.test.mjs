// Tests of lead-guard.mjs: the PreToolUse hook that keeps a lead chat's file edits below <repo root>/.plans/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leadDecision, DENY_TEXT, WRITE_TOOLS } from '../lead-guard.mjs';

const GUARD = fileURLToPath(new URL('../lead-guard.mjs', import.meta.url));
const repo = () => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'lead-guard-')));
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  return root;
};

test('leadDecision: a write below .plans/ runs; a write anywhere else is refused, also through .. or a symlink', () => {
  const root = repo();
  const w = (file_path, tool_name = 'Write', cwd = root) => leadDecision({ tool_name, tool_input: { file_path }, cwd }, root);
  assert.equal(w(path.join(root, '.plans', 'x.md')), null);
  assert.equal(w(path.join(root, '.plans', '.validations', 'new', 'r.md')), null, 'a new folder below .plans/');
  assert.equal(w('.plans/x.md'), null, 'a path relative to the cwd');
  assert.equal(w(path.join(root, '.plans', 'x.md'), 'Edit'), null);
  assert.equal(w(path.join(root, '.plans', 'x.md'), 'MultiEdit'), null);
  assert.equal(w(path.join(root, 'package.json')), DENY_TEXT);
  assert.equal(w(path.join(root, 'src', 'a.js'), 'Edit'), DENY_TEXT);
  assert.equal(w(path.join(root, '.plans', '..', 'evil.sh')), DENY_TEXT, '.. leaves .plans/');
  assert.equal(w(path.join(root, '.plans-x', 'a.md')), DENY_TEXT, 'a folder that only starts with .plans');
  assert.equal(w(path.join(os.tmpdir(), 'x.md')), DENY_TEXT, 'outside the repo');
  assert.equal(w(path.join(root, '.plans')), DENY_TEXT, 'the folder itself');
  symlinkSync(os.tmpdir(), path.join(root, '.plans', 'out'));
  assert.equal(w(path.join(root, '.plans', 'out', 'x.md')), DENY_TEXT, 'a symlink inside .plans/ that points out');
  assert.equal(leadDecision({ tool_name: 'NotebookEdit', tool_input: { notebook_path: path.join(root, 'n.ipynb') }, cwd: root }, root), DENY_TEXT);
  assert.equal(leadDecision({ tool_name: 'Write', tool_input: {}, cwd: root }, root), DENY_TEXT, 'no path');
  assert.equal(leadDecision(null, root), DENY_TEXT, 'no input');
  assert.equal(leadDecision({ tool_name: 'Read', tool_input: { file_path: '/etc/hosts' } }, root), null, 'a tool that writes no file');
  assert.deepEqual(Object.keys(WRITE_TOOLS).sort(), ['Edit', 'MultiEdit', 'NotebookEdit', 'Write']);
});

test('lead-guard.mjs as a hook: prints a deny decision for a refused edit, and nothing for an allowed one', () => {
  const root = repo();
  const run = (input) => execFileSync(process.execPath, [GUARD, root], { input, encoding: 'utf8' });
  const out = run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: path.join(root, 'x.txt') }, cwd: root }));
  assert.deepEqual(JSON.parse(out), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: DENY_TEXT } });
  assert.equal(run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: path.join(root, '.plans', 'y.md') }, cwd: root })), '');
  assert.equal(JSON.parse(run('not json')).hookSpecificOutput.permissionDecision, 'deny', 'an input that cannot be read is refused');
});
