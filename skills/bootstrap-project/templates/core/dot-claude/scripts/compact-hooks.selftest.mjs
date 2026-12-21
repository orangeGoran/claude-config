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

// ---- the plan parts after a compaction in the Implement phase ----

const PLAN = `.plans/${SLUG}.md`;
const STEPS = ['0. Add the model.', '1. Add the service.', '2. Add the controller.', '   With a continuation line.', '3. Add the docs.'];

/**
 * A made-up plan of acme-api. With the defaults: Goal 6-9, Hard rules 10-13, Steps 14-21 (step 0 line 16,
 * step 1 line 17, step 2 lines 18-19, step 3 lines 20-21), Tests 22-24.
 */
function planText({ steps = STEPS, hard = true, heading = 'Steps' } = {}) {
  return [
    '# Plan: order notes', '', '- **Base**: main', '- **Lane**: full', '',
    '## Goal', '', 'Add order notes.', '',
    ...(hard ? ['## Hard rules', '', '- No real customer data.', ''] : []),
    `## ${heading}`, '', ...steps, '',
    '## Tests', '', '- Unit tests for the service.', '',
  ].join('\n');
}

/** A report whose ## Timeline holds the given lines; extra: the text after it. */
const reportWith = (lines, extra = '') => [`# Auto-pipeline run: ${SLUG}`, '', `- **Plan**: ${PLAN}`, '', '## Status: RUNNING', '', '## Timeline', '',
  '- 09:00:00 — preflight passed', ...lines, ''].join('\n') + extra;

const TWO_DONE = ['- 09:10:00 — Step 0: done — model', '- 09:20:00 — Step 1: done — service'];

/** Runs post on a repo with the report and the plan; returns {json, t}. */
function postOn(r, report, plan, { handoff } = {}) {
  r.put(REPORT, report);
  if (plan !== null) r.put(PLAN, plan);
  if (handoff !== undefined) r.put(HANDOFF, handoff);
  const res = hook(r, 'post');
  assert.equal(res.status, 0, res.stderr);
  const json = res.stdout.trimEnd();
  return { json, t: JSON.parse(json).hookSpecificOutput.additionalContext };
}

test('planParts: ownerMark only on the first line and outside a backtick span', async () => {
  const { planParts } = await import(SCRIPT);
  const p = planParts(planText({ steps: [
    '8. (owner, by hand, after the merge) Upgrade the copies.',
    '15. A file change **(owner, by hand)**',
    '16. Run X; the upgrade (owner, by hand)',
    '17. Name `(owner, by hand)` in the doc.',
    '18. Add a file.',
    '   **(owner, by hand)** Add the key.',
    '19. Document ``(owner, by hand)`` in the guide.',
    '20. Name ``a ` b (owner, by hand)`` here.',
    '21. Name `x` and then (owner, by hand) do it.',
  ] }), 'Steps');
  assert.deepEqual(p.steps.map((s) => [s.number, s.ownerMark]),
    [[8, true], [15, true], [16, true], [17, false], [18, false], [19, false], [20, false], [21, true]]);
});

test('planParts: header, index, step ranges, fenced blocks, a repeated number and a missing heading', async () => {
  const { planParts } = await import(SCRIPT);
  const p = planParts(planText(), 'Steps');
  assert.equal(p.header, '# Plan: order notes\n\n- **Base**: main\n- **Lane**: full');
  assert.deepEqual(p.index, [
    { title: 'Goal', from: 6, to: 9 }, { title: 'Hard rules', from: 10, to: 13 },
    { title: 'Steps', from: 14, to: 21 }, { title: 'Tests', from: 22, to: 24 },
  ]);
  assert.deepEqual(p.steps.map((s) => [s.number, s.from, s.to]), [[0, 16, 16], [1, 17, 17], [2, 18, 19], [3, 20, 21]]);
  assert.equal(p.steps[2].text, '2. Add the controller.\n   With a continuation line.');
  // a trimmed title
  assert.equal(planParts('## Steps  \n1. a\n', 'Steps').index[0].title, 'Steps');
  // fenced blocks: an indented fence in a list item, a four-backtick fence with a three-backtick line,
  // a ~~~ block with a ~~~javascript line
  const fenced = planParts(planText({ steps: [
    '1. Add the service.',
    '   ```bash',
    '## Not a section',
    '5. not a step',
    '   ```',
    '2. Add the controller.',
    '````md',
    '```',
    '## Inside four',
    '6. not a step',
    '```',
    '````',
    '3. Add the docs.',
    '~~~',
    '~~~javascript',
    '## Fake',
    '9. fake',
    '~~~',
    '4. Last.',
  ] }), 'Steps');
  assert.deepEqual(fenced.index.map((s) => s.title), ['Goal', 'Hard rules', 'Steps', 'Tests']);
  assert.deepEqual(fenced.steps.map((s) => s.number), [1, 2, 3, 4]);
  assert.ok(fenced.steps[0].text.includes('5. not a step'));
  assert.ok(fenced.steps[2].text.includes('9. fake'));
  // a line that starts with inline code in triple backticks opens no fence
  const inline = planParts(planText({ steps: ['1. Add the service.', '   ```npm test``` passes.', '2. Add the controller.'] }), 'Steps');
  assert.deepEqual(inline.steps.map((s) => s.number), [1, 2]);
  assert.deepEqual(inline.index.map((s) => s.title), ['Goal', 'Hard rules', 'Steps', 'Tests']);
  // a repeated number: one entry whose text holds both items
  const twice = planParts(planText({ steps: ['1. a', '2. first two', '2. second two', '3. c'] }), 'Steps');
  assert.deepEqual(twice.steps.map((s) => s.number), [1, 2, 3]);
  assert.equal(twice.steps[1].text, '2. first two\n2. second two');
  // no such heading
  assert.deepEqual(planParts(planText(), 'Implementation steps').steps, []);
});

test('planParts with a custom heading: found by that heading only', async () => {
  const { planParts } = await import(SCRIPT);
  const text = planText({ heading: 'Implementation steps' });
  assert.equal(planParts(text, 'Implementation steps').steps[1].number, 1);
  assert.deepEqual(planParts(text, 'Steps').steps, []);
});

test('openStep: the first number that is not handled; a range, a skipped step and an owner step', async () => {
  const { planParts, openStep, readReport } = await import(SCRIPT);
  const steps = planParts(planText(), 'Steps').steps;
  assert.equal(openStep([0, 1], steps).number, 2);
  const many = planParts(planText({ steps: ['0. a', '1. b', '2. c', '3. d', '5. f', '6. g'] }), 'Steps').steps;
  assert.equal(openStep(readReport('- 09:00:00 — Step 0: done — a\n- 09:10:00 — Step 1-3: done — b\n').handled, many).number, 5);
  // a skipped step counts as handled
  assert.equal(openStep(readReport('- 09:00:00 — Step 0: done — a\n- 09:10:00 — Step 1: skipped — owner\n').handled, steps).number, 2);
  // an owner step is still open
  const owner = planParts(planText({ steps: ['0. a', '1. b', '2. c', '3. d', '4. e', '5. f', '6. g', '7. (owner, by hand) h', '8. i'] }), 'Steps').steps;
  assert.equal(openStep([0, 1, 2, 3, 4, 5, 6], owner).number, 7);
  assert.equal(openStep([0, 1, 2, 3], steps), null);
  assert.equal(openStep([], planParts(planText({ steps: ['1. a', '2. b'] }), 'Steps').steps).number, 1);
});

test('readReport: handled has no cap, a wide range counts only its first step; implementing ends at ## Implementation or a cut line', async () => {
  const { readReport } = await import(SCRIPT);
  const seventy = Array.from({ length: 70 }, (_, i) => `- 09:00:00 — Step ${i + 100}: done — s`).join('\n');
  const r = readReport(`${seventy}\n- 09:10:00 — Step 1-50: done — range\n`);
  assert.equal(r.handled.length, 120);
  assert.equal(r.steps.length, 60);
  assert.deepEqual(readReport('- 09:00:00 — Step 1-65: done — wide\n').handled, [1]);
  assert.equal(readReport(reportWith(TWO_DONE)).implementing, true);
  assert.equal(readReport(reportWith(TWO_DONE, '\n## Implementation\n\nDone.\n')).implementing, false);
  assert.equal(readReport(reportWith([...TWO_DONE, '- 09:30:00 — handoff: written; Test starts in a new session'])).implementing, false);
});

test('stepsHeading: the bootstrap.json value, else Steps', async () => {
  const { stepsHeading } = await import(SCRIPT);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-heading-'));
  try {
    assert.equal(stepsHeading(dir), 'Steps');
    mkdirSync(path.join(dir, '.claude'));
    const put = (t) => writeFileSync(path.join(dir, '.claude/bootstrap.json'), t);
    put(JSON.stringify({ rules: { planSections: { steps: 'Implementation steps' } } }));
    assert.equal(stepsHeading(dir), 'Implementation steps');
    put('{ not json');
    assert.equal(stepsHeading(dir), 'Steps');
    put(JSON.stringify({ rules: { planSections: { steps: '' } } }));
    assert.equal(stepsHeading(dir), 'Steps');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('PLAN_RULE keeps the skill part and names the next steps and the preflight', async () => {
  const { PLAN_RULE } = await import(SCRIPT);
  for (const want of ['the skill of that phase', '`.claude/skills/skill-auto-pipeline/SKILL.md`', '**Where you are**', 'when that section exists',
    'read each next step of the plan', 'preflight', 'Do not read the whole plan again']) {
    assert.ok(PLAN_RULE.includes(want), want);
  }
  assert.ok(!PLAN_RULE.includes('and the plan again'));
});

test('post with an open step: PLAN_RULE, the index, the header and the text of the next step only', async () => {
  const { PLAN_RULE } = await import(SCRIPT);
  const r = repo();
  try {
    const { json, t } = postOn(r, reportWith(TWO_DONE), planText());
    assert.ok(t.startsWith(PLAN_RULE), t.slice(0, 200));
    for (const want of ['Plan sections (title: lines):', '   Hard rules: 10-13', '   Steps: 14-21', 'Plan header:\n# Plan: order notes',
      'Next open plan step (plan lines 18-19):\n2. Add the controller.\n   With a continuation line.', 'Handoff file: ']) {
      assert.ok(t.includes(want), want);
    }
    assert.ok(!t.includes('3. Add the docs.'));
    assert.ok(t.indexOf('Step 1: done') < t.indexOf('Plan sections'));
    assert.ok(t.indexOf('Next open plan step') < t.indexOf('Handoff file: '));
    assert.ok(json.length <= 10000, String(json.length));
  } finally { cleanup(r); }
});

test('post worst case: long Step and Timeline lines, an escape-heavy 9,000-character step and a 6,000-character handoff fit in 10,000', () => {
  const r = repo();
  try {
    const timeline = [
      ...Array.from({ length: 60 }, (_, i) => `- 09:10:00 — Step ${i + 100}: done — ${'s'.repeat(300)}`),
      ...Array.from({ length: 5 }, () => `- 09:20:00 — ${'t'.repeat(600)}`),
    ];
    const big = `0. Big step ${'"\\\n'.repeat(2996)}`;
    for (const mark of ['', ' (owner, by hand)']) {
      const steps = [big.replace('0. Big step', `0. Big step${mark}`), '1. Small.'];
      const { json, t } = postOn(r, reportWith(timeline, `\n## Finish\n\n- 2026-12-10 09:40:00 — ${'f'.repeat(600)}\n`), planText({ steps }), { handoff: `# Handoff\n${'h'.repeat(6000)}` });
      assert.ok(json.length <= 10000, String(json.length));
      for (const want of ['   Hard rules: 10-13', '   Goal: 6-9', '   Steps: 14-', '   Tests: ', 'Handoff file: ', 'Plan header:', '(cut: read plan lines 16-']) {
        assert.ok(t.includes(want), `${mark}: ${want}`);
      }
      assert.equal(t.includes('This step names owner work (owner, by hand).'), mark !== '', mark);
    }
  } finally { cleanup(r); }
});

test('post: an index over its budget keeps the Hard rules entry and names the left-out sections', () => {
  const r = repo();
  try {
    const sections = Array.from({ length: 40 }, (_, i) => {
      if (i === 29) return ['## Hard rules', '', '- No real customer data.', ''];
      if (i === 5) return ['## Steps', '', ...STEPS, ''];
      return [`## Section ${i} with a long title that fills the index of the plan`, '', 'text', ''];
    }).flat();
    const { t } = postOn(r, reportWith(TWO_DONE), ['# Plan: order notes', '', ...sections].join('\n'));
    assert.ok(t.includes('   Hard rules: '), t);
    assert.ok(t.indexOf('   Hard rules: ') < t.indexOf('   Section 0 with a long title'), t);
    assert.match(t, /sections left out: find the other ## headings with Grep/);
    assert.ok(t.includes('Next open plan step (plan lines'));
  } finally { cleanup(r); }
});

test('post with no room: escape-heavy Step and Timeline lines give the old CONTINUE_RULE text in 10,000', async () => {
  const { CONTINUE_RULE } = await import(SCRIPT);
  const r = repo();
  try {
    const timeline = [
      ...Array.from({ length: 60 }, (_, i) => `- 09:10:00 — Step ${i + 100}: done — ${'"\\'.repeat(150)}`),
      ...Array.from({ length: 5 }, () => `- 09:20:00 — ${'"\\'.repeat(300)}`),
    ];
    const { json, t } = postOn(r, reportWith(timeline, `\n## Finish\n\n- 2026-12-10 09:40:00 — ${'"\\'.repeat(300)}\n`), planText());
    assert.ok(t.startsWith(CONTINUE_RULE));
    assert.ok(!t.includes('Next open plan step'));
    assert.ok(json.length <= 10000, String(json.length));
  } finally { cleanup(r); }
});

test('post with small room: only the short form (Hard rules entry and one step line), the handoff line stays', () => {
  const r = repo();
  try {
    // more escapes per Step line make the head longer; take the first fixture that gives the short form
    let found = null;
    const quotes = Array.from({ length: 5 }, () => `- 09:20:00 — ${'"'.repeat(230)}`);
    for (let q = 0; q <= 240 && !found; q += 4) {
      const timeline = [...quotes, ...TWO_DONE, ...Array.from({ length: 60 }, (_, i) => `- 09:10:00 — Step ${i + 100}: done — ${'"'.repeat(q)}${'s'.repeat(240 - q)}`)];
      const out = postOn(r, reportWith(timeline, `\n## Finish\n\n${quotes.join('\n')}\n`), planText());
      if (out.t.includes('read it with Read.')) found = out;
    }
    assert.ok(found, 'no fixture gave the short form');
    const { json, t } = found;
    assert.ok(t.includes('   Hard rules: 10-13'));
    assert.ok(t.includes('Next open plan step: 2 (plan lines 18-19): read it with Read. The plan header is not printed: read plan lines 1-5 with Read too.'));
    assert.ok(!t.includes('2. Add the controller.'));
    assert.ok(!t.includes('Plan header:'));
    assert.ok(t.includes('Handoff file: '));
    assert.ok(json.length <= 10000, String(json.length));
  } finally { cleanup(r); }
});

test('post: a plan with no Hard rules section says so', () => {
  const r = repo();
  try {
    assert.ok(postOn(r, reportWith(TWO_DONE), planText({ hard: false })).t.includes('The plan has no ## Hard rules section.'));
  } finally { cleanup(r); }
});

test('post: an open owner step gets the owner note; the same step without the marker does not', () => {
  const r = repo();
  try {
    const handled = Array.from({ length: 7 }, (_, i) => `- 09:10:00 — Step ${i}: done — s${i}`);
    const steps = (mark) => [...Array.from({ length: 7 }, (_, i) => `${i}. step ${i}`), `7. Add the key to the config${mark}.`, '8. Last.'];
    const owner = postOn(r, reportWith(handled), planText({ steps: steps(' (owner, by hand)') })).t;
    assert.ok(owner.includes('7. Add the key to the config (owner, by hand).'));
    const note = owner.split('\n').find((l) => l.startsWith('This step names owner work (owner, by hand).'));
    assert.ok(note && note.includes('scoped run') && note.includes('Open items'), owner);
    const plain = postOn(r, reportWith(handled), planText({ steps: steps('') })).t;
    assert.ok(plain.includes('7. Add the key to the config.'));
    assert.ok(!plain.includes('This step names owner work'));
  } finally { cleanup(r); }
});

test('post: a plan moved to .plans/done/ is still read', () => {
  const r = repo();
  try {
    r.put(`.plans/done/${SLUG}.md`, planText());
    assert.ok(postOn(r, reportWith(TWO_DONE), null).t.includes('Next open plan step (plan lines 18-19):'));
  } finally { cleanup(r); }
});

test('post keeps the old text: all steps handled, no plan file, and after the Implement phase', async () => {
  const { CONTINUE_RULE } = await import(SCRIPT);
  const r = repo();
  try {
    const cases = [
      ['all handled', reportWith([...TWO_DONE, '- 09:30:00 — Step 2-3: done — rest']), planText()],
      ['no plan file', reportWith(TWO_DONE), null],
      ['## Implementation', reportWith(TWO_DONE, '\n## Implementation\n\nSteps 0-2 done.\n'), planText()],
      ['cut line', reportWith(['- 09:10:00 — Step 0-1: done — a', '- 09:30:00 — handoff: written; Verify starts in a new session']), planText()],
    ];
    for (const [name, report, plan] of cases) {
      if (plan === null) rmSync(r.file(PLAN), { force: true });
      const { t } = postOn(r, report, plan);
      assert.ok(t.startsWith(CONTINUE_RULE), name);
      assert.ok(t.includes('and the plan again'), name);
      assert.ok(!t.includes('Next open plan step'), name);
    }
  } finally { cleanup(r); }
});
