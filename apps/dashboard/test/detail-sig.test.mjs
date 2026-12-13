// Unit tests of apps/dashboard/page/js/detail-sig.js, the fingerprint that keeps the right-hand view of the open plan
// from being drawn again on a state tick that changed only other plans, with made-up plan rows.
//
//   node --test apps/dashboard/test/detail-sig.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detailSig, detailTyping } from '../page/js/detail-sig.js';

const APP_FILE = new URL('../page/js/main.js', import.meta.url);

test('detailSig: the same item gives the same fingerprint, a change of the item a new one', () => {
  const a = { key: 'demo/a', slug: 'a', run: { usage: { tokens: 100 } }, pr: { number: 7, state: 'OPEN' } };
  assert.equal(detailSig('demo/a', a), detailSig('demo/a', structuredClone(a)));
  assert.notEqual(detailSig('demo/a', a), detailSig('demo/a', { ...a, run: { usage: { tokens: 101 } } }), 'its own run changed');
  assert.notEqual(detailSig('demo/a', a), detailSig('demo/a', { ...a, pr: { number: 7, state: 'MERGED' } }), 'its PR changed');
  assert.notEqual(detailSig('demo/a', a), detailSig('demo/b', a), 'another plan is open');
  assert.notEqual(detailSig('demo/a', a), detailSig('demo/a', null), 'the plan is gone');
  assert.equal(detailSig('demo/a', null), 'demo/a\n-');
});

test('detailSig: a state tick that changes only another plan keeps the fingerprint of the open plan', () => {
  const tick = (tokens) => [{ key: 'demo/a', slug: 'a', run: null }, { key: 'demo/b', slug: 'b', run: { usage: { tokens } } }];
  const find = (plans, key) => plans.find((p) => p.key === key);
  assert.equal(detailSig('demo/a', find(tick(100), 'demo/a')), detailSig('demo/a', find(tick(200), 'demo/a')));
  assert.notEqual(detailSig('demo/b', find(tick(100), 'demo/b')), detailSig('demo/b', find(tick(200), 'demo/b')));
});

test('detailTyping: a text field, a checkbox, a select and a text area are typing; a clicked radio is not', () => {
  assert.equal(detailTyping({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(detailTyping({ tagName: 'INPUT', type: '' }), true, 'an input with no type is a text field');
  assert.equal(detailTyping({ tagName: 'SELECT' }), true);
  assert.equal(detailTyping({ tagName: 'TEXTAREA' }), true);
  // the Lane switch: a click on "full" focuses the radio, and the view must still show the new chip
  assert.equal(detailTyping({ tagName: 'INPUT', type: 'radio' }), false);
  // the merge boxes of the PR view (#mdel, #madmin) live only in the view: a redraw would undo the owner's tick
  assert.equal(detailTyping({ tagName: 'INPUT', type: 'checkbox' }), true);
  assert.equal(detailTyping({ tagName: 'BUTTON' }), false);
  assert.equal(detailTyping(null), false);
});

test('main.js: renderDetail records the fingerprint and the state tick draws only on a change', () => {
  const app = readFileSync(APP_FILE, 'utf8');
  assert.ok(app.includes("import { detailSig, detailTyping } from './detail-sig.js';"));
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /const typing = byId\('detail'\)\.contains\(document\.activeElement\) && detailTyping\(document\.activeElement\);/,
    'the state tick asks detailTyping() whether the owner types');
  const detail = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const rd = detail.slice(detail.indexOf('async function renderDetail('), detail.indexOf('async function renderDetail(') + 1600);
  assert.match(rd, /const p = find\(selected\);\n\s*v\.sig = detailSig\(selected, p\);/, 'every drawing records what it drew');
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /if \(selected && !typing\) \{ if \(detailSig\(selected, find\(selected\)\) !== lastDetailSig\) renderDetail\(false\); \}/,
    'the state tick compares before it draws');
  assert.ok(app.indexOf("const view = viewBind(byId('detail'));") < app.indexOf('initPlanDetail({'), 'declared before its first use');
  assert.match(app, /get lastDetailSig\(\) \{ return view\.sig; \}/, 'the state tick reads the sig of the view');
});
