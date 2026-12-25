// Unit tests of the text of `dash groups` (features/epics/all-groups-text.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allGroupsText } from './all-groups-text.mjs';
import { localTime } from './epics-words.js';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const MIN = 60000;
const group = (o = {}) => ({ group: 'acme', owned: 3, used: 2, sprints: [], sprintError: false, running: [], blocked: [], ...o });
const pr = (o = {}) => ({ kind: 'plan', project: 'acme-web', group: 'acme', slug: '20261220-090000-invoice-pdf', title: 'Invoice PDF',
  pr: { number: 9, url: 'https://github.com/example/acme-web/pull/9', createdAt: new Date(NOW - 5 * 60 * MIN).toISOString() }, waiting: [], before: null, ...o });
const answer = (o = {}) => ({ at: NOW, maxRuns: 4, epics: { repos: [{ repo: 'example/acme-web', at: NOW - 4 * MIN, error: null }] }, groups: [group()], merge: [], prErrors: [], ...o });
const lines = (d) => allGroupsText(d, { now: NOW }).split('\n');

test('allGroupsText: slots, sprints, running and blocked plans, and the merge list', () => {
  const d = answer({
    epics: { repos: [{ repo: 'example/acme-web', at: NOW - 4 * MIN }, { repo: 'example/beta-app', at: NOW - 12 * MIN }, { repo: 'example/new', at: null }] },
    groups: [group({
      sprints: [{ name: 'invoices', status: 'active', ticketsDone: 2, ticketsTotal: 5, deadlineText: '2026-12-31 18:00' }],
      running: [{ project: 'acme-web', slug: 'p-run', title: 'Invoice list' }],
      blocked: [{ project: 'acme-api', slug: 'p-mail', title: 'Export by mail', reason: 'waits for PR #9 of acme-web' }],
    })],
    merge: [pr({ waiting: [{ project: 'acme-api', slug: 'p-mail', title: 'Export by mail' }, { project: 'acme-api', slug: 'p-csv', title: 'Export as CSV' }], before: { project: 'acme-api', number: 12 } }),
      pr({ project: 'acme-api', title: 'Mail queue', pr: { number: 12, url: 'https://github.com/example/acme-api/pull/12', createdAt: null } })],
  });
  assert.deepEqual(lines(d), [
    'at ' + localTime(NOW) + ', GitHub tickets last read 12 min ago',
    'example/new: never read',
    'acme: 2 of 3 slots in use',
    '  sprint invoices: 2 of 5 tickets done, active, deadline 2026-12-31 18:00',
    '  running: acme-web p-run Invoice list',
    '  blocked: acme-api p-mail Export by mail: waits for PR #9 of acme-web',
    'PRs that wait for the owner, in merge order:',
    '  1. acme-web PR #9 Invoice PDF, open since 5 h',
    '     https://github.com/example/acme-web/pull/9',
    '     2 plans wait for it: Export by mail, Export as CSV',
    '     merge it before PR #12 of acme-api',
    '  2. acme-api PR #12 Mail queue',
    '     https://github.com/example/acme-api/pull/12',
    'the epics and their tickets: dash epics',
  ]);
});

test('allGroupsText: no reads, no shares, a sprint error, a PR error and an empty merge list have their texts', () => {
  const d = answer({ epics: { repos: [{ repo: 'example/acme-web', at: null, error: 'gh failed' }] },
    groups: [group({ owned: null, used: 1 }), group({ group: '', owned: null, used: 0, sprintError: true })],
    prErrors: [{ project: 'beta-app', error: 'gh timed out' }] });
  assert.deepEqual(lines(d), [
    'at ' + localTime(NOW) + ', GitHub tickets never read',
    'example/acme-web: gh failed, never read',
    'acme: 1 run',
    'No group: 0 runs',
    '  the sprints cannot be read',
    'no PR waits for the owner',
    'the PRs of beta-app are not known: gh timed out',
    'the epics and their tickets: dash epics',
  ]);
});

test('allGroupsText: one waiting plan is singular, and a title cannot add a control character or a line', () => {
  const text = allGroupsText(answer({ merge: [pr({ title: 'Invoice\u001b[31m\nPDF\u009b', waiting: [{ project: 'acme-api', slug: 'p', title: 'Mail' }] })] }), { now: NOW });
  assert.match(text, /1 plan waits for it: Mail/);
  assert.match(text, /PR #9 Invoice\[31mPDF,/);
  assert.doesNotMatch(text, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
});
