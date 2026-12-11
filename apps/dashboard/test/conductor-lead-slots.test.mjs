import { test, beforeEach } from 'node:test';
import { assert, mkdirSync, writeFileSync, existsSync, chmodSync, path, leadIntroText, at, sleep, freePort, home, port, envFor, startServer, stop, until, tick, ticks, settle, restartMain, call, world, dash, slotsOf, endSlots, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: three --new requests take lead, lead-2 and lead-3, each in the repo root with its own intro; a fourth names each slot', async () => {
  const w = await world('cd-slots');
  const ls = slotsOf(w);
  ls[0].mark('hold');
  for (const [i, slug] of ['lead', 'lead-2', 'lead-3'].entries()) {
    const r = await dash('send', w.api, '--new', 'Run /skill-1-plan for: #4' + (i + 1));
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'sent to ' + slug);
    // the stub keeps one log for all slots: the next slot gets its message only after this one has it
    await until(() => ls[0].users().length === i + 1, 'the message of ' + slug);
    assert.equal(ls[0].users()[i], leadIntroText({ project: w.api, group: w.g, lead: slug }) + '\n\nRun /skill-1-plan for: #4' + (i + 1));
    assert.equal(ls[0].starts()[i].cwd, ls[0].root, slug + ' runs in the repo root');
    await until(async () => (await ls[i].chat()).busy, slug + ' works');
  }
  const r = await dash('send', w.api, '--new', 'one more');
  assert.equal(r.code, 1);
  assert.equal(r.stderr.trim(), 'dash: no free lead chat in ' + w.api + ': lead working, lead-2 working, lead-3 working');
  // the checklist has one chip per slot, each with its slot name
  const leads = (await w.cond()).leads.filter((x) => x.project === w.api);
  assert.deepEqual(leads.map((x) => [x.lead, x.live, x.busy]), [['lead', true, true], ['lead-2', true, true], ['lead-3', true, true]]);
  assert.match((await dash('ledger', w.g)).stdout, new RegExp('lead-2 ' + w.api + ': working\n'));
  ls[0].mark('hold', false);
  for (const l of ls) await l.idle();
  assert.equal(ls[0].users().length, 3, 'the refused text was not sent');
  await endSlots(w, ls);
});

test('e2e: an unread reply keeps a slot from --new work until dash lead reads it; an explicit --new --lead says so; no free slot names the reasons', async () => {
  const w = await world('cd-unread');
  const [l1, l2, l3] = slotsOf(w);
  // the ledger lists slot lead, and lead-2 only after it ran
  assert.deepEqual((await w.cond()).leads.filter((x) => x.project === w.api).map((x) => x.lead), ['lead']);
  assert.equal((await dash('send', w.api, '--new', 'first')).stdout.trim(), 'sent to lead');
  await l1.idle();
  await until(() => l1.state().lastReply, 'the reply of lead');
  // the reply of lead is not read: the next --new goes to lead-2
  assert.equal((await dash('send', w.api, '--new', 'second')).stdout.trim(), 'sent to lead-2');
  await until(() => l1.users().length === 2, 'the message of lead-2');
  await l2.idle();
  await until(() => l2.state().lastReply, 'the reply of lead-2');
  assert.deepEqual((await w.cond()).leads.filter((x) => x.project === w.api).map((x) => x.lead), ['lead', 'lead-2']);
  // an explicit new session in lead refuses while its reply is not read
  let r = await dash('send', w.api, '--new', '--lead', '1', 'third');
  assert.equal(r.code, 1);
  assert.equal(r.stderr.trim(), 'dash: lead of ' + w.api + ' has a reply you did not read: run dash lead ' + w.api + ' 1 first');
  r = await dash('lead', w.api, '1');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, new RegExp('^lead ' + w.api + ': idle\n'));
  assert.ok(l1.state().lastReply.readAt, 'dash lead marks the reply as read');
  assert.equal(l1.state().lastReply.text, 'ok 1', 'the reply stays');
  // read: an explicit --lead 1 --new (any order) starts a new session there
  const starts = l1.starts().length;
  r = await dash('send', w.api, '--lead', '1', '--new', 'third');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l1.users().length === 3, 'the message of the new lead session');
  assert.equal(l1.starts().length, starts + 1, 'a new session');
  assert.ok(!l1.starts().at(-1).start.includes('--resume'));
  await l1.idle();
  await until(() => !l1.state().lastReply.readAt, 'the new reply of lead, not read');
  // dash lead 1 and dash lead (no slot) both read slot lead; the next --new takes lead (lead-2 is not read yet)
  assert.match((await dash('lead', w.api)).stdout, new RegExp('^lead ' + w.api + ': idle\n'));
  assert.equal((await dash('send', w.api, '--new', 'fourth')).stdout.trim(), 'sent to lead');
  await until(() => l1.users().length === 4, 'the message of the fourth request');
  await l1.idle();
  // lead working, lead-2 not read, lead-3 working: --new names each slot and why
  l1.mark('hold');
  assert.equal((await dash('lead', w.api, '1')).code, 0);
  assert.equal((await dash('send', w.api, '--new', 'fifth')).stdout.trim(), 'sent to lead');
  await until(async () => l1.users().length === 5 && (await l1.chat()).busy, 'lead works');
  assert.equal((await dash('send', w.api, '--new', 'sixth')).stdout.trim(), 'sent to lead-3');
  await until(async () => l1.users().length === 6 && (await l3.chat()).busy, 'lead-3 works');
  r = await dash('send', w.api, '--new', 'seventh');
  assert.equal(r.code, 1);
  assert.equal(r.stderr.trim(), 'dash: no free lead chat in ' + w.api + ': lead working, lead-2 has an unread reply (dash lead ' + w.api + ' 2), lead-3 working');
  // dash lead 2 prints the lead-2 state and its reply, and frees it
  r = await dash('lead', w.api, '2');
  assert.match(r.stdout, new RegExp('^lead-2 ' + w.api + ': idle\nlast reply .* \\(done\\):\nok 1\n$'));
  assert.equal((await dash('send', w.api, '--new', 'seventh')).stdout.trim(), 'sent to lead-2');
  l1.mark('hold', false);
  await l1.idle(); await l2.idle(); await l3.idle();
  await endSlots(w, [l1, l2, l3]);
});

test('e2e: --lead sends into the open session of that slot; --lead 4 is a bad argument; a working named slot refuses', async () => {
  const w = await world('cd-named');
  const [l1, l2] = slotsOf(w);
  assert.equal((await dash('send', w.api, '--lead', '2', 'Plan #42')).stdout.trim(), 'sent to lead-2');
  await l2.idle();
  assert.equal(l1.starts().length, 1);
  const r = await dash('send', w.api, '--lead', '2', 'Answer for .plans/x.md, question 1: A. Conductor decision, sprint spring: little typing.');
  assert.equal(r.stdout.trim(), 'sent to lead-2', r.stderr);
  await until(() => l1.users().length === 2, 'the answer');
  assert.equal(l1.users()[1], 'Answer for .plans/x.md, question 1: A. Conductor decision, sprint spring: little typing.', 'no second intro: the same session');
  assert.equal(l1.starts().length, 1, 'no new session');
  assert.deepEqual(l1.log().filter((x) => x.user != null).length, 2);
  assert.equal((await l1.chat()).live, false, 'slot lead did not start');
  await l2.idle();
  for (const bad of [['--lead', '4', 'x'], ['--lead', 'x', 'y'], ['--lead']]) assert.equal((await dash('send', w.api, ...bad)).code, 2, bad.join(' '));
  assert.equal((await dash('lead', w.api, '4')).code, 2);
  // a --lead in the text stays text
  assert.equal((await dash('send', w.api, '--lead', '2', 'use', '--lead', '3')).stdout.trim(), 'sent to lead-2');
  await until(() => l1.users().length === 3, 'the text with --lead');
  assert.equal(l1.users()[2], 'use --lead 3');
  await l2.idle();
  l1.mark('hold');
  assert.equal((await l2.send('work', { lead: 'lead-2' })).body.lead, 'lead-2');
  await until(async () => (await l2.chat()).busy, 'lead-2 works');
  assert.deepEqual((await l2.send('more', { lead: 'lead-2' })).body, { ok: false, output: 'lead-2 of ' + w.api + ' is working. Wait for its lead-reply event.' });
  l1.mark('hold', false);
  await l2.idle();
  await endSlots(w, [l1, l2]);
});

test('e2e: a closing slot is not free: --new takes the next slot, and a second --lead 1 waits for the reservation', async () => {
  const w = await world('cd-closing');
  const [l1, l2] = slotsOf(w);
  l1.mark('slow-exit');
  l1.mark('hold');
  l1.mark('deaf-stop');
  assert.equal((await dash('send', w.api, 'first')).stdout.trim(), 'sent to lead');
  await until(async () => (await l1.chat()).busy, 'lead works');
  // Stop with a turn that goes on: 8 s later the dashboard ends the process, and the stub takes 4 s to exit
  await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead' } });
  await until(() => l1.log().some((x) => x.term), 'the end of lead begins', 20000);
  l1.mark('deaf-stop', false);
  // lead closes (ch.closing) and has no reply yet (hold keeps its turn): only the closing check makes --new skip it
  assert.equal(l1.state().lastReply, undefined);
  // an explicit new session in the closing slot is refused (plan 3f D2: the named slot must be free too)
  const closingNew = await dash('send', w.api, '--new', '--lead', '1', 'not now');
  assert.equal(closingNew.code, 1);
  assert.equal(closingNew.stderr.trim(), 'dash: lead of ' + w.api + ' is closing: try again');
  assert.equal((await dash('send', w.api, '--new', 'second')).stdout.trim(), 'sent to lead-2');
  // a --lead 1 waits for the exit of the closing chat and holds the slot meanwhile: a second one is refused
  const first = dash('send', w.api, '--lead', '1', 'third');
  // real time: the first --lead 1 reaches the server and holds the slot
  await sleep(500);
  const again = await dash('send', w.api, '--lead', '1', 'fourth');
  assert.equal(again.code, 1);
  assert.equal(again.stderr.trim(), 'dash: lead of ' + w.api + ' is starting: try again');
  const r = await first;
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l1.users().some((u) => u.endsWith('third')), 'the --lead 1 message in a new lead process');
  assert.ok(!l1.users().some((u) => u.endsWith('fourth')), 'the refused text was not sent');
  l1.mark('hold', false);
  l1.mark('slow-exit', false);
  await l1.idle(); await l2.idle();
  await endSlots(w, [l1, l2]);
});

test('e2e: lead events name their slot, in events.jsonl and in the conductor batch; a restart adds no second event of lead-2', async () => {
  const w = await world('cd-slotev');
  const [, l2, l3] = slotsOf(w);
  await w.on(true);
  assert.equal((await l2.send('Plan #42', { lead: 'lead-2' })).body.ok, true);
  const [ev] = await until(async () => { const e = await l2.events('lead-reply'); return e.length && e; }, 'the lead-reply of lead-2');
  assert.equal(ev.lead, 'lead-2');
  // the lead result adds the event and starts the delivery (leadFlushOne(), conductorSoon()): no tick needed
  await until(() => w.users().some((u) => u.includes(w.api + ' lead-2 chat done: ok 1')), 'the conductor gets the lead-2 reply');
  assert.match((await dash('events', w.g)).stdout, new RegExp(w.api + ' lead-2 chat done: ok 1'));
  await l2.idle();
  // a permission card of lead-3 gives one lead-asks with its slot
  l3.mark('ask-tool');
  assert.equal((await l3.send('write it', { lead: 'lead-3' })).body.ok, true);
  const asks = await until(async () => { const e = await l3.events('lead-asks'); return e.length && e; }, 'the lead-asks of lead-3');
  assert.deepEqual(asks.map((e) => [e.lead, e.tool]), [['lead-3', 'Write']]);
  await until(() => w.users().some((u) => u.includes(w.api + ' lead-3 chat asks you: Write')), 'the conductor gets the lead-3 ask');
  assert.ok(((await w.cond()).leads.find((x) => x.lead === 'lead-3') || {}).asks, 'lead-3 asks in the checklist');
  await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead-3' } });
  l3.mark('ask-tool', false);
  await l3.idle();
  // the stopped turn of lead-3 ends with a result: its lead-reply is the second one
  await until(async () => (await l2.events('lead-reply')).length === 2, 'the lead-reply of lead-3');
  // a restart: the relays come back and replay the last result; no second lead-reply of lead-2
  const replies = (await l2.events('lead-reply')).length;
  await restartMain(() => until(async () => (await l2.chat()).live, 'the reattached lead-2 chat'));
  // real time: the relays replay the last result after the restart
  await sleep(2500);
  assert.equal((await l2.events('lead-reply')).filter((e) => e.lead === 'lead-2').length, 1, 'the replayed result of lead-2 adds no event');
  assert.equal((await l2.events('lead-reply')).length, replies);
  assert.equal((await l3.events('lead-asks')).length, 1, 'the replay adds no lead-asks');
  await endSlots(w, [l2, l3]);
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a waiting event of lead-3 alone is added at the next tick; an old state file of lead (no slot in its events) still flushes as lead chat', async () => {
  const w = await world('cd-slotwait');
  const [l1, , l3] = slotsOf(w);
  await stop(server);
  mkdirSync(path.dirname(l3.file()), { recursive: true });
  writeFileSync(l3.file(), JSON.stringify({ root: true, lastResultKey: 'r-x-3',
    pending: [{ at: new Date().toISOString(), type: 'lead-reply', lead: 'lead-3', ok: true, subtype: 'success', text: 'from three' }] }));
  server = await startServer(envFor(home, port));
  const [ev] = await settle(async () => { const e = await l3.events('lead-reply'); return e.length && e; }, 'the waiting lead-3 reply');
  assert.equal(ev.lead, 'lead-3');
  assert.equal(ev.text, 'from three');
  await until(() => (l3.state().pending || []).length === 0, 'the empty list of lead-3');
  assert.equal(existsSync(l1.file()), false, 'slot lead has no state');
  // the ledger lists lead-3 by its state file alone: its chat never ran in this server
  const l3entry = (await w.cond()).leads.find((x) => x.project === w.api && x.lead === 'lead-3');
  assert.deepEqual(l3entry && [l3entry.live, l3entry.busy, l3entry.asks], [false, false, false], 'lead-3 is listed with no live chat');
  assert.ok(!(await w.cond()).leads.some((x) => x.project === w.api && x.lead === 'lead-2'), 'lead-2 has no state and no chat: no entry');
  // the old state: an event with no lead field
  await stop(server);
  writeFileSync(l1.file(), JSON.stringify({ root: true, lastResultKey: 'r-x-1',
    pending: [{ at: new Date().toISOString(), type: 'lead-reply', ok: true, subtype: 'success', text: 'old one' }] }));
  server = await startServer(envFor(home, port));
  await settle(async () => (await l1.events('lead-reply')).some((e) => e.text === 'old one'), 'the old lead event');
  assert.match((await dash('events', w.g)).stdout, new RegExp(w.api + ' lead chat done: old one'));
  await ticks(2);
  assert.equal((await l1.events('lead-reply')).length, 2, 'each added once');
});

test('e2e: an error in one slot during the flush is logged, and the next slot still flushes', async () => {
  const w = await world('cd-slotfail');
  const [l1, , l3] = slotsOf(w);
  await stop(server);
  mkdirSync(path.dirname(l1.file()), { recursive: true });
  const ev = (text, lead) => ({ at: new Date().toISOString(), type: 'lead-reply', ...(lead ? { lead } : {}), ok: true, subtype: 'success', text });
  // slot lead: its events can be added, but its state cannot be written back (read-only file): the save throws
  writeFileSync(l1.file(), JSON.stringify({ root: true, lastResultKey: 'r-x-1', pending: [ev('stuck one')] }));
  chmodSync(l1.file(), 0o444);
  writeFileSync(l3.file(), JSON.stringify({ root: true, lastResultKey: 'r-x-3', pending: [ev('after the error', 'lead-3')] }));
  try {
    server = await startServer(envFor(home, port));
    await settle(async () => (await l3.events('lead-reply')).some((e) => e.text === 'after the error'), 'the lead-3 event after the lead error');
    await until(() => (l3.state().pending || []).length === 0, 'the empty list of lead-3');
    await until(() => server.out().includes('lead ' + w.api + ' lead: cannot add the event'), 'the log line of the lead error');
    assert.equal(l1.state().pending.length, 1, 'the events of the failed slot stay for the next try');
  } finally { chmodSync(l1.file(), 0o644); }
});

test('e2e: GET /api/lead marks the reply as read only in the dashboard that owns the conductors', async () => {
  const w = await world('cd-readmark');
  const [l1, l2] = slotsOf(w);
  assert.equal((await l2.send('Plan', { lead: 'lead-2' })).body.ok, true);
  await l2.idle();
  const at = (await until(() => l2.state().lastReply, 'the lead-2 reply')).at;
  const p2 = await freePort();
  const second = await startServer(envFor(home, p2));
  try {
    const r = await call(p2, '/api/lead?project=' + w.api + '&lead=lead-2');
    assert.equal(r.body.lead, 'lead-2');
    assert.equal(r.body.lastReply.text, 'ok 1');
    assert.equal(l2.state().lastReply.readAt, undefined, 'the second dashboard marks nothing');
  } finally { await stop(second); }
  const r = await call(port, '/api/lead?project=' + w.api + '&lead=lead-2');
  assert.equal(r.body.lastReply.at, at);
  const saved = l2.state().lastReply;
  assert.equal(saved.at, at, 'the same reply');
  assert.ok(saved.readAt, 'the owner marks it as read');
  assert.equal(existsSync(l1.file()), false, 'slot lead is not touched');
  await endSlots(w, [l2]);
});

test('e2e: a reply saved before the slots (no readAt) counts as unread (plan 3f D2): --new skips slot lead until dash lead reads it', async () => {
  const w = await world('cd-oldreply');
  const [l1, l2] = slotsOf(w);
  mkdirSync(path.dirname(l1.file()), { recursive: true });
  writeFileSync(l1.file(), JSON.stringify({ root: true, lastReply: { at: new Date().toISOString(), ok: true, subtype: 'success', text: 'old' } }));
  assert.equal((await dash('send', w.api, '--new', 'first')).stdout.trim(), 'sent to lead-2', 'the old reply is never overwritten unread');
  await until(() => l1.users().length === 1, 'the message of lead-2');
  await l2.idle();
  assert.equal(l1.state().lastReply.text, 'old', 'the old reply stays');
  const r = await dash('lead', w.api, '1');
  assert.match(r.stdout, /\(done\):\nold\n$/, 'dash lead prints the old reply');
  assert.equal((await dash('send', w.api, '--new', 'second')).stdout.trim(), 'sent to lead', 'read: slot lead is free again');
  await until(() => l1.users().length === 2, 'the message of lead');
  await l1.idle();
  await endSlots(w, [l1, l2]);
});
