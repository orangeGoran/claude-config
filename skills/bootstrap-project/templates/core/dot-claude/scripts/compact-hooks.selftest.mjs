#!/usr/bin/env node
// compact-hooks.selftest.mjs — tests of compact-hooks.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/compact-hooks.selftest.mjs
//
// Every fixture is made up (project acme-api, plan order-notes, author Ana Example <ana@example.test>).
// Each test makes a new temp git repo with the report .plans/auto-runs/20261210-090000-order-notes.md.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'compact-hooks.mjs');
const SLUG = '20261210-090000-order-notes';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const HANDOFF = `.plans/auto-runs/${SLUG}-handoff.md`;
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];

const REPORT_TEXT = [
  `# Auto-pipeline run: ${SLUG}`,
  '',
  `- **Plan**: .plans/${SLUG}.md`,
  '',
  '## Status: RUNNING',
  '',
  '## Timeline',
  '',
  '- 09:00:00 — preflight passed',
  '- 09:10:00 — Step 1: done — a',
  '- 09:20:00 — Step 2: skipped — needs the owner',
  '- 09:30:00 — Step 3: done — c',
  '',
].join('\n');

const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Makes a temp repo with one commit, two changed files, the report and a handoff file of 12,000 characters. */
function repo(reportText = REPORT_TEXT) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-test-'));
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  git(dir, 'init', '-q', '-b', 'main');
  put('src/notes.ts', 'export const notes = 1;\n');
  put('.gitignore', '.plans/auto-runs/\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  put('src/notes.ts', 'export const notes = 2;\n');
  put('src/notes.test.ts', 'test("notes", () => {});\n');
  put(REPORT, reportText);
  put(HANDOFF, `# Handoff\n${'h'.repeat(12000)}`);
  return { dir, put, file: (f) => path.join(dir, f), read: (f) => readFileSync(path.join(dir, f), 'utf8') };
}

const hook = (r, cmd, { input, env = {}, report = REPORT, cwd = r.dir } = {}) => spawnSync(process.execPath, [SCRIPT, cmd, '--report', report], {
  cwd, encoding: 'utf8', input: input ?? JSON.stringify({ session_id: 's-1', trigger: 'auto', cwd: r.dir }),
  env: { ...process.env, AUTO_PIPELINE_RUN_ENDED: '', ...env },
});
const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });

test('pre: the marker, all three Step lines, the changed files, at most 10,000 characters, and one appended Timeline line', () => {
  const r = repo();
  try {
    const before = r.read(REPORT);
    const res = hook(r, 'pre');
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.stdout.startsWith('Keep this marker line in the summary: [pipeline-compact-v1]'), res.stdout);
    for (const want of ['Step 1: done — a', 'Step 2: skipped — needs the owner', 'Step 3: done — c', 'src/notes.ts', 'src/notes.test.ts', '/skill-auto-pipeline', `.plans/${SLUG}.md`]) {
      assert.ok(res.stdout.includes(want), want);
    }
    assert.ok(res.stdout.length <= 10000);
    const after = r.read(REPORT);
    assert.ok(after.startsWith(before), 'the old report is a prefix of the new one');
    assert.match(after.slice(before.length), /^- \d\d:\d\d:\d\d — compaction inside a step: session s-1 \(last step: Step 3: done — c\)\n$/);
  } finally { cleanup(r); }
});

test('post: valid JSON with the facts, the handoff text cut, at most 10,000 characters, and "context restored"', () => {
  const r = repo();
  try {
    const res = hook(r, 'post');
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
    const t = out.hookSpecificOutput.additionalContext;
    for (const want of [`.plans/${SLUG}.md`, SLUG + '.md', '\nStatus: RUNNING\n','Step 2: skipped — needs the owner', `${SLUG}-handoff.md`, '# Handoff\nhhh', 'Step lines apply only to the Implement phase', 'Continue the phase']) {
      assert.ok(t.includes(want), want);
    }
    assert.ok(t.length <= 10000, String(t.length));
    assert.match(r.read(REPORT), /— compaction inside a step: context restored\n$/);
  } finally { cleanup(r); }
});

test('post with AUTO_PIPELINE_RUN_ENDED=1: "This run has ended", no "Continue the phase", and no new line', () => {
  const r = repo();
  try {
    const before = r.read(REPORT);
    const res = hook(r, 'post', { env: { AUTO_PIPELINE_RUN_ENDED: '1' } });
    assert.equal(res.status, 0, res.stderr);
    const t = JSON.parse(res.stdout).hookSpecificOutput.additionalContext;
    assert.ok(t.includes('This run has ended'));
    assert.ok(!t.includes('Continue the phase'));
    assert.equal(r.read(REPORT), before);
  } finally { cleanup(r); }
});

test('a missing report: exit 0 and the fallback text, for pre and post', () => {
  const r = repo();
  try {
    const pre = hook(r, 'pre', { report: '.plans/auto-runs/none.md' });
    assert.equal(pre.status, 0);
    assert.match(pre.stdout, /The report could not be read/);
    const post = hook(r, 'post', { report: '.plans/auto-runs/none.md' });
    assert.equal(post.status, 0);
    assert.match(JSON.parse(post.stdout).hookSpecificOutput.additionalContext, /The report could not be read/);
  } finally { cleanup(r); }
});

test('the continue texts keep the step skill and name the pipeline core with its Where you are table', async () => {
  const { CONTINUE_RULE } = await import(SCRIPT);
  for (const want of ['the skill of that phase', '`.claude/skills/skill-auto-pipeline/SKILL.md`', '**Where you are**', 'when that section exists']) {
    assert.ok(CONTINUE_RULE.includes(want), want);
  }
  const r = repo();
  try {
    const post = hook(r, 'post', { report: '.plans/auto-runs/none.md' });
    assert.equal(post.status, 0);
    const t = JSON.parse(post.stdout).hookSpecificOutput.additionalContext;
    for (const want of ['the skill of the current phase', '`.claude/skills/skill-auto-pipeline/SKILL.md`', '**Where you are**']) {
      assert.ok(t.includes(want), want);
    }
  } finally { cleanup(r); }
});

test('a subagent compaction (agent_id in the hook input): pre and post print nothing and write no line; agent_type alone still works', () => {
  const r = repo();
  try {
    const before = r.read(REPORT);
    for (const cmd of ['pre', 'post']) {
      const res = hook(r, cmd, { input: JSON.stringify({ session_id: 's', agent_id: 'a1', agent_type: 'general-purpose', cwd: r.dir }) });
      assert.equal(res.status, 0, res.stderr);
      assert.equal(res.stdout, '', cmd);
      assert.equal(res.stderr, '', cmd);
      assert.equal(r.read(REPORT), before, cmd);
    }
    const res = hook(r, 'pre', { input: JSON.stringify({ session_id: 's', agent_type: 'general-purpose', cwd: r.dir }) });
    assert.ok(res.stdout.includes('[pipeline-compact-v1]'), res.stdout);
    assert.notEqual(r.read(REPORT), before);
  } finally { cleanup(r); }
});

test('guardEdit: the Timeline lines that a Write, Edit or MultiEdit removes', async () => {
  const { guardEdit, timelineOf } = await import(SCRIPT);
  const text = [
    '## Timeline',
    '',
    '- 09:00:00 — preflight passed',
    '- 09:10:00 — compaction inside a step: session s (last step: none)',
    '- 09:10:30 — compaction inside a step: context restored',
    '',
    '## Implementation',
    '',
    'Done: a',
    '- 2026-12-10 09:20:00 — headless session exited',
    '',
  ].join('\n');
  assert.deepEqual(timelineOf(text), [
    '- 09:00:00 — preflight passed',
    '- 09:10:00 — compaction inside a step: session s (last step: none)',
    '- 09:10:30 — compaction inside a step: context restored',
    '- 2026-12-10 09:20:00 — headless session exited',
  ]);
  // an Edit that removes one Timeline line
  assert.deepEqual(guardEdit(text, 'Edit', { old_string: '- 09:00:00 — preflight passed\n', new_string: '' }), ['- 09:00:00 — preflight passed']);
  // an Edit of another section
  assert.deepEqual(guardEdit(text, 'Edit', { old_string: 'Done: a', new_string: 'Done: b' }), []);
  // an Edit and a Write that move a Timeline line
  assert.deepEqual(guardEdit(text, 'Edit', {
    old_string: '- 09:00:00 — preflight passed\n- 09:10:00 — compaction inside a step: session s (last step: none)\n',
    new_string: '- 09:10:00 — compaction inside a step: session s (last step: none)\n- 09:00:00 — preflight passed\n',
  }), []);
  const moved = text.replace('- 09:00:00 — preflight passed\n', '') + '- 09:00:00 — preflight passed\n';
  assert.deepEqual(guardEdit(text, 'Write', { content: moved }), []);
  // a Write with every line plus one new line
  assert.deepEqual(guardEdit(text, 'Write', { content: `${text}- 09:30:00 — new\n` }), []);
  // a Write that drops the launcher line after the later section
  assert.deepEqual(guardEdit(text, 'Write', { content: text.replace('- 2026-12-10 09:20:00 — headless session exited\n', '') }), ['- 2026-12-10 09:20:00 — headless session exited']);
  // replace_all that removes two equal lines
  const twice = `${text}- 09:40:00 — same\n- 09:40:00 — same\n`;
  assert.deepEqual(guardEdit(twice, 'Edit', { old_string: '- 09:40:00 — same\n', new_string: '', replace_all: true }), ['- 09:40:00 — same', '- 09:40:00 — same']);
  // without replace_all only the first goes
  assert.deepEqual(guardEdit(twice, 'Edit', { old_string: '- 09:40:00 — same\n', new_string: '' }), ['- 09:40:00 — same']);
  // a MultiEdit whose second edit removes a line
  assert.deepEqual(guardEdit(text, 'MultiEdit', { edits: [
    { old_string: 'Done: a', new_string: 'Done: b' },
    { old_string: '- 09:10:30 — compaction inside a step: context restored\n', new_string: '' },
  ] }), ['- 09:10:30 — compaction inside a step: context restored']);
  // "$&" in new_string stays as it is (no String.prototype.replace)
  assert.deepEqual(guardEdit(text, 'Edit', { old_string: 'Done: a', new_string: '$&$1' }), []);
  // cannot be applied
  assert.equal(guardEdit(text, 'Edit', { old_string: 'not there', new_string: '' }), null);
  assert.equal(guardEdit(text, 'MultiEdit', { edits: [{ old_string: 'Done: a', new_string: 'x' }, { old_string: 'not there', new_string: '' }] }), null);
  assert.equal(guardEdit(text, 'Read', { file_path: 'x' }), null);
  assert.equal(guardEdit(text, 'Write', {}), null);
});

test('guard: a deny JSON for an edit of the report that removes Timeline lines; no output for other files', () => {
  const r = repo();
  try {
    const before = r.read(REPORT);
    const edit = (file, tool, toolInput) => hook(r, 'guard', { input: JSON.stringify({ session_id: 's', cwd: r.dir, tool_name: tool, tool_input: { file_path: file, ...toolInput } }) });
    const res = edit(r.file(REPORT), 'Edit', { old_string: '- 09:00:00 — preflight passed\n- 09:10:00 — Step 1: done — a\n', new_string: '- 09:10:00 — summary\n' });
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'deny');
    assert.match(out.permissionDecisionReason, /removes 2 Timeline lines/);
    assert.equal(r.read(REPORT), before);
    // a relative path to the report counts too
    assert.notEqual(edit(REPORT, 'Write', { content: '# empty\n' }).stdout, '');
    for (const ok of [
      edit(r.file(REPORT), 'Edit', { old_string: '## Status: RUNNING', new_string: '## Status: TESTED' }),
      edit(r.file(HANDOFF), 'Write', { content: '' }),
      edit(r.file(REPORT), 'Read', {}),
      hook(r, 'guard', { input: 'not json' }),
    ]) {
      assert.equal(ok.status, 0);
      assert.equal(ok.stdout, '');
      assert.equal(ok.stderr, '');
    }
  } finally { cleanup(r); }
});

test('a range Step line ("Step 1-5: done") counts for each step in it and is shown once', async () => {
  const { readReport } = await import(SCRIPT);
  const text = [
    '## Timeline',
    '',
    '- 09:10:00 — Step 1-5: done — models and service',
    '- 09:20:00 — Step 6–7: done — controller (en dash)',
    '- 09:30:00 — Step 8: skipped — needs the owner',
    '- 09:40:00 — Step 3: done — fixed again',
    '',
  ].join('\n');
  const r = readReport(text);
  assert.deepEqual(r.steps, [
    'Step 1-5: done — models and service',
    'Step 3: done — fixed again',
    'Step 6–7: done — controller (en dash)',
    'Step 8: skipped — needs the owner',
  ]);
  assert.equal(r.lastStep, 'Step 3: done — fixed again');
  // a backwards or too wide range counts only its first step
  assert.deepEqual(readReport('- 09:00:00 — Step 5-2: done — x\n').steps, ['Step 5-2: done — x']);
  assert.deepEqual(readReport('- 09:00:00 — Step 1-500: done — y\n').steps, ['Step 1-500: done — y']);
});
