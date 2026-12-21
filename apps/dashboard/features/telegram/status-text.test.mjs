import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusText } from './status-text.mjs';

// a made-up group `shop`: one ticket with a running plan and a merged PR, one plan with no ticket that is planned,
// one owner question, one lead that asks, and a queue of two
const RUN_AT = '2026-12-21T11:10:00';
const d = {
  group: 'shop',
  chain: {
    tickets: [{ key: 'shop-api#7', done: false, plans: [
      { project: 'shop-api', slug: '20261215-101010-0413-export', step: 'implement', run: { startedAt: RUN_AT, phase: 'Implement 1/5', eta: { at: '2026-12-21T13:16:00' } } },
      { project: 'shop-api', slug: '20261215-101011-0414-import', step: 'ready', pr: { number: 88, state: 'MERGED' } },
    ] }],
    untracked: [{ project: 'shop-web', slug: '20261216-090000-0415-banner', step: 'planned' }],
  },
  conductor: {
    on: true, queued: 2, maxRounds: 2, board: null, ask: { at: '2026-12-21T12:10:00', text: 'Merge PR 12?' },
    leads: [{ lead: 'lead', project: 'shop-api', live: true, asks: true }],
    go: [{ project: 'shop-api', slug: '20261217-080000-0416-tax' }, { project: 'shop-web', slug: '20261217-080100-0417-footer' }],
  },
};

test('the status card gives the owner first: questions, running plans, queue, done, settings', () => {
  const s = statusText(d);
  const at = (t) => s.indexOf(t);
  assert.ok(at('NEEDS YOU (2)') < at('RUNNING (1)'), s);
  assert.ok(at('RUNNING (1)') < at('QUEUE'), s);
  assert.ok(at('QUEUE') < at('DONE'), s);
  assert.ok(at('DONE') < at('SETTINGS'), s);
  assert.match(s, /^shop · status · \d\d:\d\d/);
});

test('an owner question and a lead ask are named in NEEDS YOU', () => {
  const s = statusText(d);
  assert.ok(s.includes('- Conductor asks: Merge PR 12? (open since 12:10)'), s);
  assert.ok(s.includes('- Lead shop-api asks you'), s);
});

test('a running plan gives its short slug, its phase, its start and its PR time', () => {
  const s = statusText(d);
  const started = new Date(RUN_AT).getHours().toString().padStart(2, '0') + ':10';
  assert.ok(s.includes('- shop-api 0413-export: Implement 1/5, started ' + started + ', PR expected 13:16'), s);
  assert.doesNotMatch(s, /20261215-101010/, 'no date prefix of a slug');
});

test('the queue, the planned count and the done count are one line each', () => {
  const s = statusText(d);
  assert.ok(s.includes('- 2 queued, next: shop-api 0416-tax, shop-web 0417-footer'), s);
  assert.ok(s.includes('- 1 plans planned, not started'), s);
  assert.ok(s.includes('- 1 PRs merged, 0 of 1 tickets done'), s);
  assert.ok(s.includes('- Validation rounds: 2'), s);
  assert.ok(s.includes('- Board: none'), s);
  assert.ok(s.includes('- Conductor: on'), s);
});

test('an empty group says so in each block and has no owner questions', () => {
  const s = statusText({ group: 'blog', chain: { tickets: [], untracked: [] }, conductor: { on: false, queued: 0, maxRounds: null } });
  assert.ok(s.includes('NEEDS YOU\n- Nothing right now'), s);
  assert.ok(s.includes('RUNNING (0)\n- Nothing running'), s);
  assert.ok(s.includes('QUEUE\n- Empty'), s);
  assert.ok(s.includes('DONE\n- Nothing merged yet'), s);
  assert.ok(s.includes('- Validation rounds: ask'), s);
  assert.ok(s.includes('- Conductor: off'), s);
});

test('a long owner question is cut to one line', () => {
  const long = 'x'.repeat(400);
  const s = statusText({ group: 'shop', conductor: { ask: { at: '2026-12-21T12:10:00', text: long } } });
  const line = s.split('\n').find((l) => l.startsWith('- Conductor asks:'));
  assert.ok(line.length < 240, line);
  assert.ok(line.includes('x… (open since 12:10)'), line);
});

test('the second line gives the earliest PR time of a running plan', () => {
  const s = statusText(d);
  assert.equal(s.split('\n')[1], 'ETA for next first change: 13:16 (shop-api 0413-export)', s);
  const early = { ...d, chain: { ...d.chain, tickets: [{ ...d.chain.tickets[0], plans: [
    d.chain.tickets[0].plans[0],
    { project: 'shop-web', slug: '20261216-090000-0418-cart', step: 'implement', run: { startedAt: RUN_AT, phase: 'Test 2/3', eta: { at: '2026-12-21T12:40:00' } } },
  ] }] } };
  assert.equal(statusText(early).split('\n')[1], 'ETA for next first change: 12:40 (shop-web 0418-cart)');
});

test('the second line says none expected when no running plan has a PR time', () => {
  const s = statusText({ group: 'blog', chain: { tickets: [], untracked: [] }, conductor: { on: false, queued: 0, maxRounds: null } });
  assert.equal(s.split('\n')[1], 'ETA for next first change: none expected', s);
});
