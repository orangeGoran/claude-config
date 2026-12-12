// Unit tests of apps/dashboard/plan-tree.mjs, the pure helpers of the parent plan tree.
//
//   node --test apps/dashboard/test/plan-tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planParent, planTodo, kidCounts, hasMasterMarker } from '../../core/plan-tree.mjs';

const P = '20260101-000000-demo-parent';
const head = (line) => '# Plan: Demo\n\n- **Base**: main\n' + line + '\n\n## Goal\n\nText.\n';

test('plan-tree.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../../core/plan-tree.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('planParent: reads the forms of the Parent line', () => {
  for (const line of [
    '- **Parent**: .plans/' + P + '.md',
    '- **Parent**: `.plans/' + P + '.md`',
    '- **Parent**: .plans/' + P + '.md (phase 3)',
    '* **Parent**: .plans/done/' + P + '.md',
    '- **Parent**: ' + P + '.md',
  ]) assert.equal(planParent(head(line)), P, line);
});

test('planParent: null when there is no good line in the header', () => {
  assert.equal(planParent(head('')), null);
  assert.equal(planParent(head('- **Parent**: none')), null);
  assert.equal(planParent('# Plan\n\n## Goal\n\n- **Parent**: .plans/' + P + '.md\n'), null, 'after the first ## heading');
  assert.equal(planParent('# Plan\n\n```md\n- **Parent**: .plans/' + P + '.md\n```\n\n## Goal\n'), null, 'inside a fence');
  assert.equal(planParent(null), null);
});

test('planParent: only the first line counts', () => {
  assert.equal(planParent(head('- **Parent**: .plans/a-parent.md\n- **Parent**: .plans/b-parent.md')), 'a-parent');
});

test('hasMasterMarker: true for the marker line in the header, also with CRLF line ends (#75)', () => {
  const real = '# Plan: Big — parent plan\n\n> **Master plan.** No steps.\n\n## Goal\n';
  assert.equal(hasMasterMarker(head('> **Master plan.** This file holds no implementation steps.')), true);
  assert.equal(hasMasterMarker(real), true, 'the real parent layout');
  assert.equal(hasMasterMarker(real.replace(/\n/g, '\r\n')), true, 'CRLF');
});

test('hasMasterMarker: false with no marker in the header, or for input that is not a string (#75)', () => {
  assert.equal(hasMasterMarker(head('')), false);
  assert.equal(hasMasterMarker('# Plan\n\n## Goal\n\n> **Master plan.** quoted\n'), false, 'after the first ## heading');
  assert.equal(hasMasterMarker('# Plan\n\n```md\n> **Master plan.** quoted\n```\n\n## Goal\n'), false, 'inside a fence');
  assert.equal(hasMasterMarker('# Plan\n\n  ```md\n> **Master plan.** quoted\n  ```\n\n## Goal\n'), false, 'inside an indented fence');
  assert.equal(hasMasterMarker('# Plan: Big — parent plan\n\n- **Base**: main\n\n## Goal\n'), false, 'a title that only says parent plan');
  assert.equal(hasMasterMarker(null), false);
  assert.equal(hasMasterMarker({ toString: () => '> **Master plan.**' }), false, 'a non-string object');
});

test('header readers: a ~~~ fence hides its lines, and only the same mark closes a fence', () => {
  const quoted = (body) => '# Plan\n\n' + body + '\n\n## Goal\n';
  assert.equal(hasMasterMarker(quoted('~~~md\n> **Master plan.** quoted\n~~~')), false, 'inside a ~~~ fence');
  assert.equal(hasMasterMarker(quoted('  ~~~\n> **Master plan.** quoted\n  ~~~')), false, 'inside an indented ~~~ fence');
  assert.equal(planParent(quoted('~~~\n- **Parent**: .plans/' + P + '.md\n~~~')), null, 'planParent: inside a ~~~ fence');
  // a ``` line inside a ~~~ fence does not close it, and a ~~~ line inside a ``` fence does not close that one
  assert.equal(hasMasterMarker(quoted('~~~\n```\n> **Master plan.** quoted\n~~~')), false, '``` inside ~~~');
  assert.equal(hasMasterMarker(quoted('```\n~~~\n> **Master plan.** quoted\n```')), false, '~~~ inside ```');
  assert.equal(planParent(quoted('```\n~~~\n```\n- **Parent**: .plans/' + P + '.md')), P, 'after the ``` fence closes');
  assert.equal(hasMasterMarker(quoted('~~~\nexample\n~~~\n> **Master plan.** real')), true, 'after the ~~~ fence closes');
});

test('kidCounts: counts direct children, done = archived', () => {
  const rows = kidCounts([
    { slug: 'top' },
    { slug: 'mid', parent: 'top' },
    { slug: 'a', parent: 'mid', archived: true },
    { slug: 'b', parent: 'mid' },
    { slug: 'c', parent: 'mid', archived: true },
    { slug: 'd', parent: 'top', archived: true },
    { slug: 'self', parent: 'self' },
    { slug: 'orphan', parent: 'gone' },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.slug, r]));
  assert.deepEqual(by.top.kids, { done: 1, total: 2 }, 'grandchildren do not count on the top row');
  assert.deepEqual(by.mid.kids, { done: 2, total: 3 });
  for (const s of ['a', 'b', 'c', 'd', 'self', 'orphan']) assert.equal(by[s].kids, undefined, s);
});

const master = (body) => '# Plan: Example — parent plan\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n\n' + body;

test('planTodo: counts list items that are not written or not planned yet', () => {
  assert.equal(planTodo(master([
    '1. **Phase 1** — `.plans/done/20261201-100000-phase-one.md` (done).',
    '2. **Phase 2** — plan not written yet.',
    '   - 2b. **Sub part** — not written yet.',
    '3. **Later** — Not planned yet.',
    '- d. **A fix** — not planned yet.',
    '* e. **Another fix** — not planned yet.',
  ].join('\n'))), 5);
});

test('planTodo: skips paths, headings, paragraphs, struck items, fences and plain plans', () => {
  assert.equal(planTodo(master([
    '## Fixes (not planned yet)',
    'Two child plans, not written yet:',
    '- **Keys** — `.plans/20261201-100000-keys.md` (planned; the rest is not written yet).',
    '- ~~Old item — not written yet.~~ Dropped.',
    '```md',
    '- **Example** — not written yet.',
    '```',
  ].join('\n'))), 0);
  assert.equal(planTodo('# Plan: a child\n\n## Steps\n\n- The doc part is not written yet.\n'), 0, 'not a parent plan');
  assert.equal(planTodo(null), 0);
});

test('kidCounts: unwritten children add to total, not to done', () => {
  const rows = kidCounts([
    { slug: 'top', todo: 3 },
    { slug: 'a', parent: 'top', archived: true },
    { slug: 'b', parent: 'top', archived: true },
    { slug: 'alone', todo: 2 },
    { slug: 'none', todo: 0 },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.slug, r]));
  assert.deepEqual(by.top.kids, { done: 2, total: 5, todo: 3 }, '2 of 2 files done, 3 not written');
  assert.deepEqual(by.alone.kids, { done: 0, total: 2, todo: 2 }, 'a parent with no child file yet');
  assert.equal(by.none.kids, undefined);
});
