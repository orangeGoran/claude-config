// Unit tests of apps/dashboard/features/pr/stack-hold.mjs, the pure part of the Merge guard of a stacked PR.
//
//   node --test apps/dashboard/features/pr/stack-hold.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stackedOnOf, finalBaseOf, bodyStackedOn, stackHoldText, baseMergeText } from './stack-hold.mjs';

const OPEN_TEXT = 'Merge PR #400 first: this PR is stacked on it, and its diff holds the change of #400.';
const CANNOT_PARENT = 'Cannot read the parent PR #400: try the merge again.';
const NOT_YET = 'PR #400 merged, but this PR does not have that merge yet: wait for the PR update, or click /merge-parent.';
const CANNOT_CHECK = 'Cannot check that this PR has the merge of PR #400: try the merge again.';

test('stackedOnOf: the number of the first Stacked on line, with or without backticks', () => {
  assert.equal(stackedOnOf('# Run\n- **Stacked on**: #400\n'), 400);
  assert.equal(stackedOnOf('- **Stacked on**: `#400`'), 400);
  assert.equal(stackedOnOf('- **Stacked on**: #400\r\n'), 400);
  assert.equal(stackedOnOf('- **Stacked on**: #400\n- **Stacked on**: #401\n'), 400, 'the first line wins');
});

test('stackedOnOf: no line, #0, #abc and a value on the next line give null', () => {
  assert.equal(stackedOnOf('- **Base**: main\n'), null);
  assert.equal(stackedOnOf('- **Stacked on**: #0'), null);
  assert.equal(stackedOnOf('- **Stacked on**: #abc'), null);
  assert.equal(stackedOnOf('- **Stacked on**:\n#400'), null);
  assert.equal(stackedOnOf(null), null);
});

test('finalBaseOf: the value of the Final base line, else null', () => {
  assert.equal(finalBaseOf('- **Base**: auto/20261217-a\n- **Final base**: `sprint/demo`\n'), 'sprint/demo');
  assert.equal(finalBaseOf('- **Final base**: main'), 'main');
  assert.equal(finalBaseOf('- **Base**: main\n'), null);
  assert.equal(finalBaseOf('- **Final base**:\nmain'), null);
});

test('bodyStackedOn: the number of the Stacked on paragraph of a PR body, else null', () => {
  assert.equal(bodyStackedOn('## Summary\n\nStacked on `auto/20261217-a` (#400): merge #400 first. Until then, this diff also shows the change of #400.\n'), 400);
  assert.equal(bodyStackedOn('## Summary\n\nAdds the export.\n'), null);
  assert.equal(bodyStackedOn('Stacked on `main` (#400): merge #400 first.'), null, 'only an auto/ branch');
  assert.equal(bodyStackedOn('## Findings\n\n- The body says ``Stacked on `auto/20261217-a` (#400): merge #400 first.``\n'), null,
    'a quote inside other text');
  assert.equal(bodyStackedOn('<!-- changelog-entry: changelog.d/x.yaml -->\r\nStacked on `auto/20261217-a` (#400): merge #400 first.'), 400,
    'after the changelog-entry marker line');
  assert.equal(bodyStackedOn(undefined), null);
});

test('stackHoldText: a merged parent gives null', () => {
  assert.equal(stackHoldText(400, { merged_at: '2026-12-17T10:00:00Z', state: 'closed' }, 'sprint/demo'), null);
});

test('stackHoldText: an open parent gives the Merge first text, in any case of the state', () => {
  assert.equal(stackHoldText(400, { merged_at: null, state: 'open' }, 'sprint/demo'), OPEN_TEXT);
  assert.equal(stackHoldText(400, { merged_at: null, state: 'OPEN' }, null), OPEN_TEXT);
});

test('stackHoldText: a parent closed with no merge names the final base, or its base', () => {
  assert.equal(stackHoldText(400, { merged_at: null, state: 'closed' }, 'sprint/demo'),
    'PR #400 was closed with no merge, and this PR holds its code: run the plan again from sprint/demo.');
  assert.equal(stackHoldText(400, { state: 'closed' }, null),
    'PR #400 was closed with no merge, and this PR holds its code: run the plan again from its base.');
});

test('stackHoldText: null, {} and an unknown state give the Cannot read text', () => {
  assert.equal(stackHoldText(400, null, 'sprint/demo'), CANNOT_PARENT);
  assert.equal(stackHoldText(400, {}, 'sprint/demo'), CANNOT_PARENT);
  assert.equal(stackHoldText(400, { state: 'weird' }, 'sprint/demo'), CANNOT_PARENT);
});

test('baseMergeText: ahead and identical give null; other answers say the merge is missing; null cannot check', () => {
  assert.equal(baseMergeText(400, { status: 'ahead' }), null);
  assert.equal(baseMergeText(400, { status: 'identical' }), null);
  assert.equal(baseMergeText(400, { status: 'behind' }), NOT_YET);
  assert.equal(baseMergeText(400, { status: 'diverged' }), NOT_YET);
  assert.equal(baseMergeText(400, {}), NOT_YET);
  assert.equal(baseMergeText(400, null), CANNOT_CHECK);
});
