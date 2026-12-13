// Tests for skills/bootstrap-project: the "Needs decision" text of the pipeline skill (needs-decision.md),
// with the PO question split of a stopped run (tickets and the decision-sheet module on) and without it.
// Made-up data only (acme-api). The shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { readF, bootstrapRepo } from './bootstrap-project-helpers.mjs';

const needsOf = (repo) => readF(repo, '.claude/skills/skill-auto-pipeline/needs-decision.md');
const OWNER_TEXT = ['## Questions', 'The owner answers, edits the plan, and resumes.', 'Do not document or ship.'];
const PO_TEXT = ['## Questions for the PO', 'dash ask-po', 'dash resume'];

test('tickets and decision-sheet on: the PO questions go to their own report section, the owner questions stay', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const text = needsOf(repo);
    for (const want of [...PO_TEXT, '**Q<n>:**', 'A (recommended):', 'open decision', 'after the highest number', 'above 99',
      'only when there is one', ...OWNER_TEXT]) {
      assert.ok(text.includes(want), want);
    }
    // ticket against plan is named as an owner question, not a PO question
    const owner = text.slice(text.indexOf('**Questions for the owner.**'));
    assert.ok(owner.includes('`ticket against plan`'));
    assert.equal(text.split('When `/skill-2-implement` reports open questions').length - 1, 1);
    assert.doesNotMatch(text, /@@/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

for (const [name, edit] of [
  ['tickets off', (p) => { delete p.git.tickets; delete p.policy.backend.status; return p; }],
  ['decision-sheet off', (p) => { p.modules['decision-sheet'] = false; return p; }],
]) {
  test(`${name}: no PO questions, only the owner text`, () => {
    const { dir, repo } = bootstrapRepo(edit);
    try {
      const text = needsOf(repo);
      for (const bad of PO_TEXT) assert.ok(!text.includes(bad), bad);
      for (const want of OWNER_TEXT) assert.ok(text.includes(want), want);
      assert.equal(text.split('When `/skill-2-implement` reports open questions').length - 1, 1);
      assert.doesNotMatch(text, /@@/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
