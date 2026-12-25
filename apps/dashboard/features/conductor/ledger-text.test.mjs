import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ledgerText, enginesText } from './ledger-text.mjs';

// a made-up group: one ticket with one plan row with no run, a conductor with one lead, one sprint, a ledger file
const d = {
  group: 'shop',
  projects: [{ name: 'shop-api' }, { name: 'shop-web', bootstrap: 'outdated', upgradeRun: { state: 'running', pr: 12 } }],
  chain: { tickets: [{ key: 'shop-api#7', done: false, plans: [{ project: 'shop-api', slug: '20261215-101010-0413-export', step: 'ready', pr: { number: 88, state: 'OPEN' } }] }], untracked: [] },
  conductor: { on: true, queued: 1, maxRounds: 2, board: null, leads: [{ lead: 'lead', project: 'shop-api', live: true, busy: true }], go: [] },
  sprints: [{ name: 'export', status: 'active', priority: 1, deadlineText: '2026-12-31', engines: { test: 'codex' }, tickets: [{ done: true }, { done: false }] }],
  contracts: [],
  ledger: { path: '/tmp/shop-ledger.md', exists: true, text: '# Ledger\n\n- note one\n' },
};

const LINES = [
  'group shop: shop-api, shop-web',
  'ticket shop-api#7',
  '  shop-api 20261215-101010-0413-export ready PR #88 OPEN',
  'conductor: on, 1 queued',
  'validation rounds: 2',
  'board: none',
  'lead shop-api: working',
  'sprint export: active, priority 1, deadline 2026-12-31, on the base branch, engines test codex, 1/2 tickets done',
  'upgrade shop-web: outdated, run running, PR #12',
];

test('ledgerText gives one line per merge queue, with the next PR and the status of each PR', () => {
  const pr = (number, label, why) => ({ number, label, why });
  const t = ledgerText({ group: 'shop', merge: [
    { project: 'shop-web', base: 'main', next: 4, prs: [pr(3, 'Conflict', 'conflicts with main'), pr(4, 'Ready', 'checks green')] },
    { project: 'shop-api', base: 'sprint/a', next: null, prs: [pr(9, 'Testing', 'its tests run')] }] }, { file: false });
  assert.ok(t.endsWith('merge queue shop-web -> main: next #4; #3 Conflict (conflicts with main), #4 Ready (checks green)\n' +
    'merge queue shop-api -> sprint/a: none ready; #9 Testing (its tests run)'));
});

test('ledgerText gives the lines of dash ledger, with the ledger line and the ledger file text at the end', () => {
  assert.equal(ledgerText(d), [...LINES, 'ledger: /tmp/shop-ledger.md', '', '# Ledger\n\n- note one'].join('\n'));
});

test('ledgerText with file: false leaves out the ledger line and the ledger file text', () => {
  const t = ledgerText(d, { file: false });
  assert.equal(t, LINES.join('\n'));
  assert.doesNotMatch(t, /ledger:/);
  assert.doesNotMatch(t, /note one/);
});

test('ledgerText names the branch of a sprint with a branch, with no word long', () => {
  const t = ledgerText({ group: 'shop', sprints: [{ name: 'lang', status: 'proposed', priority: 2, deadlineText: '2026-12-31', kind: 'long', tickets: [] }] }, { file: false });
  assert.equal(t.split('\n').find((l) => l.startsWith('sprint ')), 'sprint lang: proposed, priority 2, deadline 2026-12-31, branch sprint/lang, 0/0 tickets done');
});

test('ledgerText says "no file yet" for a missing ledger file, and enginesText gives "" for no engines', () => {
  assert.ok(ledgerText({ group: 'blog', ledger: { path: '/tmp/b.md', exists: false } }).endsWith('ledger: /tmp/b.md (no file yet)'));
  assert.equal(enginesText(null), '');
  assert.equal(enginesText({ test: 'codex', implement: 'nope' }), 'test codex');
});
