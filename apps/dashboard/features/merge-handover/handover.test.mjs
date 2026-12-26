// Tests of handover.js, the page part of "Finish and merge": nothing is picked when the pick mode opens, and only the ticked PRs are sent.
//
//   node --test apps/dashboard/features/merge-handover/handover.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mhHeadHtml, mhBarHtml, mhBoxHtml, mhStateHtml, bindHandover } from './handover.js';

const E = { esc: String, escA: String };
const pr = (number, over = {}) => ({ project: 'web', slug: 'w' + number, number, status: 'ready', head: 'a'.repeat(40), handover: null, ...over });
const el = (dataset = {}) => ({ dataset, checked: false, disabled: false, textContent: '', addEventListener(ev, fn) { this[ev] = fn; } });

test('pick mode: no PR is ticked at the start, and only the ticked PR is handed over', async () => {
  const merge = [{ project: 'web', base: 'develop', prs: [pr(7), pr(8), pr(9, { status: 'fork' })] }];
  const queues = merge.map((q) => ({ ...q, prs: q.prs.map((x) => ({ x })) }));
  const posts = [], asked = [], old = { confirm: globalThis.confirm };
  globalThis.confirm = (q) => { asked.push(q); return true; };
  try {
    assert.match(mhHeadHtml('acme', queues), /data-mh-open/);
    assert.deepEqual([mhBarHtml('acme', queues), mhBoxHtml('acme', pr(7), E)], ['', '']);
    const parts = { '[data-mh-open]': [el()], '[data-mh-pick]': [el({ mhPick: 'web#7' }), el({ mhPick: 'web#8' })], '[data-mh-go]': [el()] };
    const body = { querySelectorAll: (s) => parts[s] || [] };
    bindHandover(body, 'acme', merge, { post: async (url, d) => { posts.push([url, d]); return { ok: true }; }, renderChecklist: async () => {} });
    parts['[data-mh-open]'][0].click();
    assert.ok(!mhBoxHtml('acme', pr(7), E).includes('checked') && !mhBoxHtml('acme', pr(8), E).includes('checked'));
    assert.match(mhBarHtml('acme', queues), /data-mh-go="1" disabled>Finish and merge</);
    assert.equal(mhBoxHtml('acme', pr(9, { status: 'fork' }), E), '<span></span>');
    assert.equal(mhBoxHtml('other', pr(7), E), '', 'the pick mode belongs to one group');
    const box = parts['[data-mh-pick]'][1], go = parts['[data-mh-go]'][0];
    await go.click();
    assert.equal(posts.length, 0, 'no tick, no POST');
    box.checked = true;
    box.change();
    assert.deepEqual([go.disabled, go.textContent], [false, 'Finish and merge 1 PR']);
    await go.click();
    assert.match(asked[0], /web #8 → develop/);
    assert.deepEqual(posts, [['/api/merge/hand-over', { group: 'acme', method: null, prs: [{ project: 'web', slug: 'w8', number: 8, head: 'a'.repeat(40) }] }]]);
    assert.equal(mhBarHtml('acme', queues), '', 'the pick mode closes');
  } finally { globalThis.confirm = old.confirm; }
});

test('Select all ticks each PR that can be picked, and a second click clears them', async () => {
  const merge = [{ project: 'web', base: 'develop', prs: [pr(7), pr(9, { status: 'fork' })] }, { project: 'api', base: 'main', prs: [pr(7, { project: 'api' })] }];
  const queues = merge.map((q) => ({ ...q, prs: q.prs.map((x) => ({ x })) }));
  const boxes = [el({ mhPick: 'web#7' }), el({ mhPick: 'api#7' })], all = el(), go = el(), open = el(), cancel = el();
  const parts = { '[data-mh-open]': [open], '[data-mh-cancel]': [cancel], '[data-mh-pick]': boxes, '[data-mh-all]': [all], '[data-mh-go]': [go] };
  const posts = [], old = globalThis.confirm;
  globalThis.confirm = () => true;
  try {
    bindHandover({ querySelectorAll: (s) => parts[s] || [] }, 'acme', merge, { post: async (url, d) => { posts.push(d); return { ok: true }; }, renderChecklist: async () => {} });
    open.click();
    assert.match(mhBarHtml('acme', queues), /data-mh-all="1">Select all</);
    all.click();
    assert.deepEqual([boxes.map((b) => b.checked), all.textContent, go.disabled, go.textContent], [[true, true], 'Select none', false, 'Finish and merge 2 PRs']);
    assert.match(mhBarHtml('acme', queues), />Select none</, 'a repaint keeps the picks');
    assert.equal(posts.length, 0, 'Select all starts nothing');
    boxes[0].checked = false;
    boxes[0].change();
    assert.equal(all.textContent, 'Select all', 'one PR is not ticked');
    all.click();
    all.click();
    assert.deepEqual([boxes.map((b) => b.checked), all.textContent, go.disabled], [[false, false], 'Select all', true]);
    all.click();
    await go.click();
    assert.deepEqual(posts[0].prs.map((x) => x.project + '#' + x.number), ['web#7', 'api#7'], 'the PR of a fork is not sent');
  } finally { cancel.click(); globalThis.confirm = old; }
});

test('the row shows the hand-over, its reason when it needs the owner, and the button', () => {
  const on = mhStateHtml('acme', pr(7, { handover: { state: 'on', why: 'its checks run', owner: false } }), E);
  assert.ok(on.includes('Handed over') && on.includes('Take back') && !on.includes('mh-why'));
  const box = mhStateHtml('acme', pr(7, { handover: { state: 'on', why: 'a box', owner: true } }), E);
  assert.ok(box.includes('<span class="mh-why">a box</span>'));
  const back = mhStateHtml('acme', pr(7, { handover: { state: 'returned', why: 'red', owner: false } }), E);
  assert.ok(back.includes('Came back') && back.includes('Dismiss') && back.includes('<span class="mh-why">red</span>'));
  assert.equal(mhStateHtml('acme', pr(7), E), '');
});
