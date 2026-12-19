import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadWorkOrigin } from './lead-origin.mjs';

const now = new Date('2026-12-18T10:00:00.000Z');
const PLAN_A = '# Plan: A\n\n- **Tickets**: example/acme-web#1152, #740\n- **Sprint**: demo-1\n\n## Goal\n\n- **Tickets**: #9\n';
const PLAN_B = '# Plan: B\n\n- **Tickets**: example/acme-web#1171, #740\n- **Sprint**: `Demo-1`\n';
const PLAN_C = '# Plan: C\n\n- **Tickets**: #472\n- **Sprint**: demo-2\n';
const plans = { '20261211-232739-check-1152': PLAN_A, '20261211-234203-outcome-1171': PLAN_B, '20261211-232212-old-fix-472': PLAN_C };
const read = (name) => plans[name] || '';

test('leadWorkOrigin: a replan request with no /skill-1-plan takes the tickets and the sprint of the plan files it names', () => {
  const text = 'Replan for .plans/20261211-232739-check-1152.md (#1152, sprint demo-1). Also sweep 20261211-234203-outcome-1171 '
    + 'and .plans/done/20261211-999999-gone-1.md. Note: #1151 is now PR #1252. Then run /skill-auto-validate-plan --max-rounds 2.';
  assert.deepEqual(leadWorkOrigin(text, null, false, read, now), {
    tickets: [{ repo: 'example/acme-web', number: 1152 }, { repo: null, number: 740 }, { repo: 'example/acme-web', number: 1171 }],
    sprint: 'demo-1', plans: ['20261211-232739-check-1152', '20261211-234203-outcome-1171'], at: now.toISOString(),
  }, 'the text refs (#1151, #1252) do not count when a plan is named; a missing plan gives nothing');
});

test('leadWorkOrigin: plans of two sprints give no sprint', () => {
  const r = leadWorkOrigin('Fix 20261211-232739-check-1152 and 20261211-232212-old-fix-472', null, false, read, now);
  assert.equal(r.sprint, null);
  assert.deepEqual(r.tickets.map((t) => t.number), [1152, 740, 472]);
});

test('leadWorkOrigin: a request with no plan file takes the refs of its text', () => {
  const r = leadWorkOrigin('Run /skill-1-plan for: example/acme-api#62, #7.\n--max-rounds 2', null, false, read, now);
  assert.deepEqual(r, { tickets: [{ repo: 'example/acme-api', number: 62 }, { repo: null, number: 7 }], sprint: null, plans: [], at: now.toISOString() });
});

test('leadWorkOrigin: an answer in the open session keeps the origin; a new session with no ticket clears it', () => {
  const prev = leadWorkOrigin('Replan 20261211-232739-check-1152', null, false, read, now);
  assert.equal(leadWorkOrigin('1A, 2B', prev, true, read, now), prev);
  assert.equal(leadWorkOrigin('Check the lint output', prev, false, read, now), null);
  assert.equal(leadWorkOrigin('1A', null, true, read, now), null);
  assert.equal(leadWorkOrigin('', prev, true, () => { throw new Error('no read'); }, now), prev, 'no plan name, no read');
});
