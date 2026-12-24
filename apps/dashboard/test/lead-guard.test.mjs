// Tests of lead-guard.mjs: the PreToolUse hook that keeps a lead chat's file edits below <repo root>/.plans/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PassThrough } from 'node:stream';
import { leadDecision, readStream, DENY_TEXT, WRITE_TOOLS } from '../lead-guard.mjs';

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

test('lead-guard.mjs as a hook: in a folder with a space it refuses a write outside .plans/', () => {
  const root = repo(), dir = path.join(root, 'My Code');
  mkdirSync(dir);
  const guard = path.join(dir, 'lead-guard.mjs');
  copyFileSync(GUARD, guard);
  const out = execFileSync(process.execPath, [guard, root], { encoding: 'utf8',
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: path.join(root, 'x.txt') }, cwd: root }) });
  assert.notEqual(out, '', 'the hook must return a denial');
  assert.equal(JSON.parse(out).hookSpecificOutput.permissionDecision, 'deny');
});

test('lead-guard.mjs as a hook: end-to-end output for stdin written late in two parts', async () => {
  const root = repo();
  const run = (file) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [GUARD, root], { stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.setEncoding('utf8'); child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('error', reject); child.on('close', (code) => resolve({ code, out }));
    const input = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: root });
    setTimeout(() => child.stdin.write(input.slice(0, 20)), 300);
    setTimeout(() => child.stdin.end(input.slice(20)), 400);
  });
  assert.deepEqual(await run(path.join(root, '.plans', 'y.md')), { code: 0, out: '' });
  const denied = await run(path.join(root, 'x.txt'));
  assert.equal(denied.code, 0);
  assert.deepEqual(JSON.parse(denied.out), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: DENY_TEXT } });
});

test('readStream: a late writer in two parts gives the full text', async () => {
  const stream = new PassThrough();
  const read = readStream(stream, 2000);
  setTimeout(() => stream.write('{"a":'), 50);
  setTimeout(() => stream.end('1}'), 150);
  assert.equal(await read, '{"a":1}');
});

test('readStream: a writer that stalls after a valid JSON object gives null after maxWait of real time', async () => {
  const stream = new PassThrough();
  const started = Date.now();
  const read = readStream(stream, 200);
  stream.write('{"tool_name":"Read"}');
  assert.equal(await read, null);
  const took = Date.now() - started;
  assert.ok(took >= 190 && took < 1500, `took ${took} ms`);
  assert.ok(stream.destroyed, 'the stream is closed after the timeout');
});

test('readStream: a read error, a terminal or no stream gives null', async () => {
  const broken = new PassThrough();
  const read = readStream(broken, 2000);
  broken.destroy(new Error('read failed'));
  assert.equal(await read, null);
  const tty = new PassThrough(); tty.isTTY = true;
  assert.equal(await readStream(tty, 50), null);
  assert.equal(await readStream(null, 50), null);
});

test('hook: a blocking pipe left open after valid JSON times out and denies', { timeout: 8000 }, async () => {
  const root = repo();
  // A shell pipe starts the hook with a blocking fd, unlike Node's spawn pipe.
  const child = spawn('sh', ['-c', 'printf "%s" "$1"; sleep 10', 'writer', JSON.stringify({ tool_name: 'Read' })], { stdio: ['ignore', 'pipe', 'ignore'] });
  const hook = spawn(process.execPath, [GUARD, root], { stdio: [child.stdout, 'pipe', 'ignore'] });
  let out = '';
  hook.stdout.setEncoding('utf8'); hook.stdout.on('data', (chunk) => { out += chunk; });
  try {
    const code = await new Promise((resolve, reject) => {
      hook.on('error', reject); hook.on('exit', resolve);
      setTimeout(() => { hook.kill(); reject(new Error('hook did not exit')); }, 7000).unref();
    });
    assert.equal(code, 0);
    assert.equal(JSON.parse(out).hookSpecificOutput.permissionDecision, 'deny');
  } finally { child.kill(); child.stdout.destroy(); }
});
