// Tests of the search and peek helpers of the sprints page file: sprintTicketHit(), sprintPeekKeys() and ckMatchCount().
//
//   node --test apps/dashboard/features/sprints/sprints-search.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sprintTicketHit, sprintPeekKeys, ckMatchCount } from './sprints.js';

const ticket = { ref: '#42', label: 'Language picker', projects: ['acme-web'],
  plans: [{ project: 'acme-web', slug: '20261201-090000-invoice-filter', title: 'Invoice filter' }] };

test('sprintTicketHit: each word of the query is in the label, the ref, the projects or a plan slug or title', () => {
  for (const q of ['', '   ', 'invoice', 'INVOICE', '#42', 'acme-web picker', 'picker '])
    assert.equal(sprintTicketHit(ticket, q), true, JSON.stringify(q));
  for (const q of ['codex', 'invoice codex'])
    assert.equal(sprintTicketHit(ticket, q), false, JSON.stringify(q));
});

test('sprintPeekKeys: the open plans in the row order, each plan once', () => {
  const p = (slug, step) => ({ project: 'p', slug, step });
  const s = { tickets: [
    { ref: '#1', plans: [p('a', 'done'), p('b', 'running')] },
    { ref: '#2', plans: [p('d', 'planned'), p('c', 'needs-you')] },
    { ref: '#3', plans: [p('b', 'running')] },
  ] };
  assert.deepEqual(sprintPeekKeys(s), ['p/b', 'p/c', 'p/d']);
  assert.deepEqual(sprintPeekKeys(null), []);
});

test('ckMatchCount: counts the matching tickets of the active, paused, proposed and ended sprints', () => {
  const t = (label) => ({ ref: '#1', label, projects: [], plans: [] });
  const list = [
    { name: 'a', status: 'active', tickets: [t('Invoice one'), t('Invoice two'), t('Other')] },
    { name: 'b', status: 'ended', tickets: [t('Invoice old')] },
    { name: 'c', status: 'missing', tickets: [t('Invoice lost')] },
  ];
  assert.equal(ckMatchCount(list, 'invoice'), 3);
});
