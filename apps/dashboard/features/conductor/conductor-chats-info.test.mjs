// End-to-end test of the `chatsInfo` field of GET /api/state (the Chats side view): the conductor, the lead chat
// slots and the live sprints of a group, on each project of the group.
//
//   node --test apps/dashboard/features/conductor/conductor-chats-info.test.mjs
import { test } from 'node:test';
import { assert, port, call, world, until, writeSprint, sprintFileText } from './conductor-helpers.mjs';

const projectsOf = async (g) => (await call(port, '/api/state')).body.filter((p) => p.group === g);

test('e2e: /api/state gives chatsInfo with the conductor, the leads and the live sprints of the group', async () => {
  const w = await world('cd-chats');
  assert.equal((await w.on(true)).status, 200);
  const long = 'Steps: 1. Upgrade the web repo. ' + 'x'.repeat(400);
  let r = await call(port, '/api/conductor/ask', { method: 'POST', body: { group: w.g, text: long } });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  writeSprint(w.g, 's7-checkout', sprintFileText({ status: 'paused', tickets: ['#41 Checkout @' + w.api] }));
  writeSprint(w.g, 's8-old', sprintFileText({ status: 'ended', priority: 2, tickets: ['#42 Old work'] }));
  const res = await fetch(`http://127.0.0.1:${port}/api/state`);
  const body = await res.text();
  const ps = JSON.parse(body).filter((p) => p.group === w.g);
  assert.equal(ps.length, 2);
  const [a, b] = ps;
  assert.ok(a.chatsInfo, 'the project of a group has chatsInfo');
  assert.deepEqual(a.chatsInfo, b.chatsInfo, 'both projects of the group carry the same chatsInfo');
  const ci = a.chatsInfo;
  assert.equal(ci.group, w.g);
  assert.equal(ci.conductor.on, true);
  assert.equal(ci.conductor.ask.text.length, 300, 'the owner message text is cut to 300 characters');
  assert.ok(ci.conductor.ask.text.startsWith('Steps: 1. Upgrade the web repo.'));
  assert.equal(typeof ci.conductor.ask.at, 'string');
  for (const k of ['live', 'busy', 'asks']) assert.equal(typeof ci.conductor[k], 'boolean', k);
  assert.deepEqual(ci.leads.map((l) => [l.project, l.lead, l.live]).sort(), [[w.api, 'lead', false], [w.web, 'lead', false]]);
  for (const l of ci.leads) assert.deepEqual(Object.keys(l).sort(), ['asks', 'busy', 'lead', 'live', 'project']);
  assert.deepEqual(ci.sprints.map((s) => s.name), ['s7-checkout'], 'only the live sprints');
  assert.equal(ci.sprints[0].status, 'paused');
  assert.equal(ci.sprints[0].ticketsTotal, 1);
  assert.equal(ci.sprints[0].ticketsDone, 0);
  assert.deepEqual(ci.sprints[0].projects, [w.api]);
  const text = JSON.stringify(ci);
  for (const k of ['"go"', '"queued"', '"context"', '"waits"', '"tickets"']) assert.ok(!text.includes(k), 'chatsInfo has no ' + k + ' key');
  // the numbers of the plan's refresh measure (step 28)
  console.log('state body', body.length, 'chatsInfo', text.length);

  // a cleared owner message is gone after the state cache time
  r = await call(port, '/api/conductor/ask', { method: 'POST', body: { group: w.g, clear: true } });
  assert.equal(r.status, 200);
  await until(async () => (await projectsOf(w.g))[0].chatsInfo.conductor.ask === null, 'a cleared owner message');

  // GET /api/ledger is unchanged: the leads keep their permission cards, and the ended sprint stays in its list
  const led = (await call(port, '/api/ledger?group=' + w.g)).body;
  assert.ok(led.conductor.leads.length >= 2);
  for (const l of led.conductor.leads) assert.ok(Array.isArray(l.waits), 'a lead of /api/ledger keeps waits');
  assert.ok(led.sprints.some((s) => s.name === 's8-old' && s.status === 'ended'), 'the ended sprint stays in /api/ledger');
});

test('e2e: dash merge-order saves the merge order, and GET /api/ledger gives it as conductor.mergeOrder', async () => {
  const w = await world('cd-merge-order');
  const ledger = async () => (await call(port, '/api/ledger?group=' + w.g)).body.conductor.mergeOrder;
  assert.deepEqual(await ledger(), [], 'no order yet');
  let r = await call(port, '/api/conductor/merge-order', { method: 'POST', body: { group: w.g, prs: [w.web + '#12', w.api + '#7'] } });
  assert.deepEqual(r, { status: 200, body: { ok: true, count: 2 } });
  assert.deepEqual(await ledger(), [{ project: w.web, pr: 12 }, { project: w.api, pr: 7 }]);
  r = await call(port, '/api/conductor/merge-order', { method: 'POST', body: { group: w.g, prs: ['nobody-else#3'] } });
  assert.deepEqual(r, { status: 400, body: { error: 'nobody-else is not a project of the group' } });
  r = await call(port, '/api/conductor/merge-order', { method: 'POST', body: { group: w.g, clear: true } });
  assert.deepEqual(r, { status: 200, body: { ok: true, cleared: true } });
  assert.deepEqual(await ledger(), []);
});
