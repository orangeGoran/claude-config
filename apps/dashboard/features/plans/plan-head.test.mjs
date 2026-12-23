// Unit tests of the facts row of the plan page (plan-head.js): the sprint pill and the tickets.
//
//   node --test apps/dashboard/features/plans/plan-head.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFactsHtml, planSprintInfo } from './plan-head.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const facts = (p, tickets = []) => planFactsHtml(p, tickets, esc, esc);
const ticket = { t: { repo: 'example/acme-web', number: 42 }, url: 'https://github.com/example/acme-web/issues/42' };

test('planSprintInfo: the live sprint of the plan, else null', () => {
  const list = [{ name: 'lang-demo', status: 'active', ticketsDone: 1, ticketsTotal: 4 }];
  assert.deepEqual(planSprintInfo({ sprint: 'lang-demo' }, list), { status: 'active', done: 1, total: 4 });
  assert.equal(planSprintInfo({ sprint: 'old' }, list), null);
  assert.equal(planSprintInfo({ sprint: null }, list), null);
  assert.equal(planSprintInfo({ sprint: 'lang-demo' }, undefined), null);
});

test('the plan rows of the state poll have no group: the chat reads a row with a group as the conductor chat', () => {
  const src = readFileSync(new URL('../../page/js/shell/state-poll.js', import.meta.url), 'utf8');
  const row = src.match(/ctx\.plans = ctx\.state\.flatMap\([\s\S]*?\n    \}\)\)\);/);
  assert.ok(row && row[0].includes('sprintInfo:'), 'the plan rows');
  assert.doesNotMatch(row[0], /^\s*group:|, group:/m);
});

test('planFactsHtml: a live sprint is a button with its state and count; an ended one is plain; the texts are escaped', () => {
  const live = facts({ sprint: 'lang-demo', sprintInfo: { status: 'active', done: 1, total: 4 } });
  assert.match(live, /<button class="ck-spp dfact cur" data-dspr="lang-demo"/);
  assert.match(live, /<span class="chip ok">active<\/span>/);
  assert.match(live, /width:25\.0%.*1\/4 done/);
  const old = facts({ sprint: '<b>"x', sprintInfo: null });
  assert.ok(!old.includes('data-dspr') && !old.includes('<b>"x') && old.includes('&lt;b>&quot;x'));
});

test('planFactsHtml: the tickets are links; a plan with tickets and no sprint says so; nothing gives no row', () => {
  const h = facts({ sprint: null }, [ticket, { t: { repo: null, number: 7 }, url: '' }]);
  assert.match(h, /No sprint/);
  assert.match(h, /Tickets<\/span>/);
  assert.match(h, /<a class="dtk" href="https:\/\/github\.com\/example\/acme-web\/issues\/42" data-tkt="[^"]+"[^>]*>acme-web#42<\/a><span class="dtk">#7<\/span>/);
  assert.equal(facts({ sprint: null }), '');
});

test('planFactsHtml: the parent branch is the base of the PR, else the base of the plan; it is escaped', () => {
  const parent = (p) => (facts({ sprint: null, ...p }).match(/Parent branch<\/span><span class="ck-spp-h"><b>(.*?)<\/b>/) || [])[1];
  assert.equal(parent({ pr: { base: 'sprint/lang-demo' }, baseBranch: 'develop' }), 'sprint/lang-demo');
  assert.equal(parent({ pr: { number: 7 }, baseBranch: 'develop' }), 'develop', 'a PR row with no base');
  assert.equal(parent({ pr: null, baseBranch: 'a<b' }), 'a&lt;b');
  assert.equal(parent({ pr: null, baseBranch: null }), undefined);
});
