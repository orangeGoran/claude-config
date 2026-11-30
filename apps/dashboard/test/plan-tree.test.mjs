// Unit tests of apps/dashboard/plan-tree.mjs, the pure helpers of the parent plan tree.
//
//   node --test apps/dashboard/test/plan-tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planParent, kidCounts } from '../plan-tree.mjs';

const P = '20260101-000000-demo-parent';
const head = (line) => '# Plan: Demo\n\n- **Base**: main\n' + line + '\n\n## Goal\n\nText.\n';

test('plan-tree.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../plan-tree.mjs', import.meta.url), 'utf8');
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
