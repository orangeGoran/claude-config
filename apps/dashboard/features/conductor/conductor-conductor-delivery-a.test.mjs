import { test, beforeEach } from 'node:test';
import { OFF_KEEP_MS } from './conductor.mjs';
import { assert, readFileSync, mkdirSync, writeFileSync, renameSync, existsSync, rmSync, realpathSync, watch, path, at, merged, DASH_RULE, sleep, WAIT_MS, freePort, home, port, envFor, startServer, stop, until, tick, ticks, settle, CHILD_MS, quiet, newHome, call, groupDir, readJson, world, two, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: the conductor is off by default: no queue, no chat', async () => {
  const w = await world('cd-off');
  // the end of each tick removes a queue of a conductor that is off: watch the folder, so a queue file that lived
  // only for a moment is seen too
  mkdirSync(groupDir(w.g), { recursive: true });
  const seenFiles = new Set();
  const watcher = watch(groupDir(w.g), (ev, name) => { if (name) seenFiles.add(String(name)); });
  try {
    await w.merge(7);
    await ticks(3);
    await quiet();
  } finally { watcher.close(); }
  const ev = readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', w.api, 'events.jsonl'), 'utf8');
  assert.match(ev, /"type":"pr-merged"/);
  assert.equal(existsSync(w.queue()), false);
  assert.ok(![...seenFiles].some((n) => n.startsWith('conductor-queue')), 'no queue file was written: ' + [...seenFiles].join(', '));
  assert.deepEqual(w.log(), []);
  const c = await w.cond();
  assert.deepEqual({ on: c.on, freshAtTokens: c.freshAtTokens, queued: c.queued, sending: c.sending, paused: c.paused, live: c.live },
    { on: false, freshAtTokens: 200000, queued: 0, sending: 0, paused: false, live: false });
});

test('e2e: an owner message first starts the conductor in the group folder, with the intro', async () => {
  const w = await world('cd-first');
  const r = await w.send('hello');
  assert.deepEqual(r.body, { ok: true });
  await w.idle();
  const starts = w.starts();
  assert.equal(starts.length, 1);
  assert.equal(starts[0].cwd, realpathSync(groupDir(w.g)));
  assert.ok(!starts[0].start.includes('--resume'), 'a new session');
  assert.deepEqual(starts[0].start.slice(starts[0].start.indexOf('--allowedTools') + 1), [DASH_RULE]);
  const [msg] = w.users();
  assert.match(msg, /^You are the conductor of the project group cd-first\./);
  assert.ok(msg.endsWith('\n\nhello'));
  assert.ok(msg.includes('--port ' + port));
  assert.equal(w.ask().root, true);
  assert.equal(w.ask().current.id, 'ses-1');
});

test('e2e: on, the wake-up of a stopped chat, and one batch for two events', async () => {
  const w = await world('cd-wake');
  await w.send('hello');
  await w.idle();
  const r = await w.on(true);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, conductor: { on: true, freshAtTokens: 200000, maxRounds: null, board: null, leadAuto: false, shadow: null } });
  await w.end();
  await w.merge(3, 4);
  const users = await settle(() => w.users().length === 2 && w.users(), 'the batch');
  // the repos are no git repos, so each merge line ends with the pull note of the watcher
  assert.match(users[1], /^Events since \d\d:\d\d:\n- \d\d:\d\d cd-wake-api PR #3 merged: Change 3 \(pull: [^\n]*\)\n- \d\d:\d\d cd-wake-api PR #4 merged: Change 4 \(pull: [^\n]*\)$/);
  const starts = w.starts();
  assert.equal(starts.length, 2);
  const a = starts[1].start;
  assert.equal(a[a.indexOf('--resume') + 1], 'ses-1');
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'default');
  assert.deepEqual(a.slice(a.indexOf('--allowedTools') + 1), [DASH_RULE]);
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && !existsSync(w.sending()) && c; }, 'the ack');
  const c = await w.cond();
  assert.equal(c.on, true);
  assert.equal(c.paused, false);
});

test('e2e: a busy chat gets the batch only after its turn, also with two messages in one turn', async () => {
  const w = await world('cd-busy');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.send('first');
  await w.send('second');
  await w.merge(8);
  await ticks(2);
  await quiet();
  assert.equal(w.batches(8).length, 0, 'no batch while the turn runs');
  assert.equal((await w.cond()).queued, 1);
  w.mark('hold', false);
  // the result of the held turn starts the delivery (conductorSoon()): no tick needed
  await until(() => w.batches(8).length === 1, 'the batch after the turn');
  await until(async () => (await w.cond()).sending === 0, 'the ack of the batch');
});

test('e2e: a message with a turn of its own: the batch waits for the quiet time, and its own result acks it', async () => {
  const w = await world('cd-own');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold-own');
  await w.send('first');
  await w.send('second');
  await w.merge(16);
  w.mark('hold-own', false);
  await until(() => w.batches(16).length === 1, 'the batch');
  // the batch came after the second turn (the queued message's own turn)
  const users = w.users();
  assert.ok(users.indexOf('second') < users.findIndex((u) => u.includes('PR #16')));
  await until(async () => (await w.cond()).sending === 0, 'the ack');
});

test('e2e: an idle open chat gets the batch within a tick (the context answer is no conversation line)', async () => {
  const w = await world('cd-ctx');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  w.mergeRows(17);
  // exactly one tick: it reads the merge, queues the event and delivers it to the idle chat
  await tick();
  // the wait asks for no more ticks: the batch came from that one tick
  await until(() => w.batches(17).length === 1, 'the batch', CHILD_MS + 3500);
});

test('e2e: a failed turn puts the batch back; it goes out again and is acked', async () => {
  const w = await world('cd-fail');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()), so the next tick delivers
  await sleep(3500);
  w.mark('fail-next');
  w.mergeRows(9);
  // exactly one tick: it delivers once; the wait asks for no more (an asked tick can take more than the 3 quiet seconds
  // after the failed result, and its delivery would send the batch again)
  await tick();
  await until(async () => { const c = await w.cond(); return w.batches(9).length === 1 && !existsSync(path.join(w.cdir, 'fail-next')) && c.queued === 1 && c.sending === 0; },
    'the batch back in the queue');
  assert.equal(w.ask().fails, 1);
  await settle(() => w.batches(9).length === 2, 'the second send');
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
  assert.equal(w.ask().fails, 0);
  assert.match(server.out(), /conductor cd-fail: delivery failed \(error_during_execution\)/);
});

test('e2e: 3 failed deliveries pause the conductor until the owner sends a message', async () => {
  const w = await world('cd-pause');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  for (let i = 1; i <= 3; i++) {
    w.mark('fail-next');
    // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()), so the next tick delivers
    await sleep(3500);
    if (i === 1) w.mergeRows(9);
    // exactly one tick per failure: it delivers once; the wait asks for no more (an asked tick can take more than the
    // 3 quiet seconds after the failed result, and its delivery would send the batch again and reset the count)
    await tick();
    await until(() => w.ask().fails === i, 'failure ' + i);
  }
  assert.equal(w.ask().paused, true);
  assert.equal((await w.cond()).paused, true);
  await w.merge(10);
  const before = w.users().length;
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()); then two whole ticks
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(w.users().length, before, 'nothing is sent while paused');
  assert.equal((await w.cond()).queued, 2);
  await w.send('go on');
  // the result of the owner turn starts the delivery (conductorSoon())
  await until(() => w.users().some((u) => u.includes('PR #9') && u.includes('PR #10') && w.users().indexOf(u) > before), 'the queued batch');
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && !c.paused; }, 'the ack');
});

test('e2e: Stop during a delivered turn puts the batch back and pauses, also when the turn ends well', async () => {
  const w = await world('cd-stop');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(5);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0 && c.paused; }, 'the batch back and paused');
  w.mark('hold', false);
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()); then two whole ticks
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(w.batches(5).length, 1, 'no new batch while paused');

  // a stop answered with a good result still pauses
  w.mark('good-on-stop');
  await w.send('go on');
  await until(async () => { const c = await w.chat(); return w.users().includes('go on') && !c.busy; }, 'the owner turn');
  w.mark('hold');
  await until(async () => (await w.cond()).sending === 1, 'the carried batch again');
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0 && c.paused; }, 'paused after a good stop');
  w.mark('hold', false);
  w.mark('good-on-stop', false);
  await w.send('again');
  await until(async () => { const c = await w.cond(); return w.batches(5).length === 3 && c.queued === 0 && c.sending === 0 && !c.paused; }, 'a good delivery');
});

test('e2e: the switch off and on during a carried batch: the old result acks nothing', async () => {
  const w = await world('cd-gen');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(6);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  await w.on(false);
  // a delivery try while the switch is off: a short off keeps the batch (offKeeps())
  await tick();
  await w.on(true);
  assert.equal(readJson(path.join(groupDir(w.g), 'conductor.json')).gen, 3);
  w.mark('hold', false);
  // the old result did not ack the batch: it stays in the sending file and goes out again in a new message
  // the old result acks nothing and starts the next delivery (conductorSoon())
  await until(() => w.batches(6).length === 2, 'the batch sent again (the old result acked nothing)');
  assert.equal(w.ask().fails || 0, 0);
  assert.equal(w.ask().paused || false, false);
  await w.merge(19);
  await settle(() => w.batches(19).length === 1, 'a new event at the next tick');
});

test('e2e: a Stop of a batch that the switch off dropped does not pause the next batch', async () => {
  const w = await world('cd-stopoff');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  w.mark('deaf-stop');
  await w.merge(11);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  // Stop marks the carried batch; the turn goes on, and the switch off drops the batch before the turn ends
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await w.on(false);
  // an off that is longer than OFF_KEEP_MS (written into the settings: the test does not wait a minute)
  const file = path.join(groupDir(w.g), 'conductor.json');
  writeFileSync(file + '.tmp', JSON.stringify({ ...readJson(file), offAt: Date.now() - 2 * OFF_KEEP_MS }));
  renameSync(file + '.tmp', file);
  await settle(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0; }, 'the off tick');
  w.mark('hold', false);
  w.mark('deaf-stop', false);
  await w.idle();
  await w.on(true);
  await w.merge(12);
  await settle(async () => { const c = await w.cond(); return w.batches(12).length === 1 && c.queued === 0 && c.sending === 0; }, 'the ack of the next batch');
  assert.equal(w.ask().paused || false, false, 'the old Stop does not pause the new batch');
  assert.equal(w.ask().fails || 0, 0);
});

test('e2e: a second message before claude says its session id does not get the intro again', async () => {
  const w = await world('cd-intro2');
  w.mark('late-init');
  await w.send('first');
  await w.send('second');
  await until(() => w.users().length === 2, 'the two messages');
  const [one, two] = w.users();
  assert.match(one, /^You are the conductor of the project group cd-intro2\./);
  assert.equal(two, 'second');
  w.mark('late-init', false);
  await w.idle();
});

test('e2e: a slash command as the first message goes alone; the next message carries the intro', async () => {
  const w = await world('cd-slash');
  await w.send('/compact');
  await w.idle();
  assert.equal(w.ask().introOwed, true);
  await w.send('hello');
  await until(() => w.users().length === 2, 'the second message');
  const [one, two] = w.users();
  assert.equal(one, '/compact', 'the slash command is the start of its message');
  assert.match(two, /^You are the conductor of the project group cd-slash\./);
  assert.ok(two.endsWith('\n\nhello'));
  await w.idle();
  assert.equal(w.ask().introOwed, false);
  await w.send('third');
  await until(() => w.users().length === 3, 'the third message');
  assert.equal(w.users()[2], 'third', 'the intro is sent once');
  await w.idle();
});

test('e2e: a running conductor session whose rules changed gets the new rules once, before its next message', async () => {
  const w = await world('cd-rules');
  await w.send('first');
  await w.idle();
  assert.match(w.users()[0], /^You are the conductor of the project group cd-rules\./);
  assert.ok(w.ask().introHash, 'the chat state keeps the hash of the rules it sent');
  await w.send('second');
  await until(() => w.users().length === 2, 'the second message');
  assert.equal(w.users()[1], 'second', 'unchanged rules are not sent again');
  await w.idle();
  // a session that got older rules (the dashboard was updated since)
  writeFileSync(path.join(groupDir(w.g, home), 'ask', 'conductor.json'), JSON.stringify({ ...w.ask(), introHash: 'old-rules' }));
  await w.send('third');
  await until(() => w.users().length === 3, 'the third message');
  const third = w.users()[2];
  assert.match(third, /^The dashboard changed your rules\. .*\nYou are the conductor of the project group cd-rules\./);
  assert.ok(third.endsWith('\n\nthird'));
  assert.equal(w.starts().length, 1, 'the same session goes on');
  await w.idle();
  await w.send('fourth');
  await until(() => w.users().length === 4, 'the fourth message');
  assert.equal(w.users()[3], 'fourth', 'the new rules are sent once');
  await w.idle();
});

test('e2e: a throw in the chat start during a delivery counts as a failed delivery, and the batch stays queued', async () => {
  const h = newHome('home-nostart');
  const p = await freePort();
  // a file in place of the chats folder of this dashboard: chatRelayStart() throws (EEXIST) before any send
  const chatsDir = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
  mkdirSync(chatsDir, { recursive: true });
  writeFileSync(path.join(chatsDir, String(p)), 'not a folder');
  const alone = await startServer(envFor(h, p));
  try {
    const w = await world('cd-nostart', { h, p });
    await w.on(true);
    // each asked tick fails once before any send (no chat, so no quiet time holds it back): an exact count asks for
    // one tick, and its wait asks for no more
    w.mergeRows(9);
    await tick(p);
    await until(() => w.ask().fails === 1, 'one failed delivery');
    const c = await w.cond();
    assert.deepEqual({ queued: c.queued, sending: c.sending }, { queued: 1, sending: 0 });
    assert.match(alone.out(), /conductor cd-nostart: cannot send \(.*EEXIST/);
    // a state that stays once reached: 2 more asked ticks pause the conductor
    await settle(() => w.ask().paused === true, 'the pause after 3 failed deliveries', WAIT_MS, p);
    assert.equal(w.log().length, 0, 'no claude started');
  } finally { await stop(alone); rmSync(path.join(chatsDir, String(p)), { force: true }); }
});

test('e2e: New chat waits for the carried batch; after Stop it starts a new session with the intro', async () => {
  const w = await world('cd-new');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(20);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  const sendingText = readFileSync(w.sending(), 'utf8');
  let r = await call(port, '/api/chat/new', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  assert.equal(r.body.ok, false);
  assert.match(r.body.output, /still working/);
  assert.equal(readFileSync(w.sending(), 'utf8'), sendingText);
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => (await w.cond()).paused, 'paused');
  w.mark('hold', false);
  await until(async () => !(await w.chat()).busy, 'the stop');
  r = await call(port, '/api/chat/new', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  assert.equal(r.body.ok, true);
  assert.equal(w.ask().baseUsed, null);
  const startsBefore = w.starts().length;
  await w.send('go on');
  await until(() => w.batches(20).length === 2, 'the batch in the new session');
  const s = w.starts().slice(startsBefore);
  assert.equal(s.length, 1);
  assert.ok(!s[0].start.includes('--resume'), 'a new session');
  assert.match(w.users().find((u) => u.endsWith('go on')), /^You are the conductor/);
});

test('e2e: the switch off and on during the context refresh: that delivery sends nothing', async () => {
  const w = await world('cd-slow');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  w.mark('slow-context');
  const n0 = w.log().length;
  const refreshes = () => w.log().slice(n0).filter((x) => x.control === 'get_context_usage').length;
  // the delivery runs inside the tick: start the tick, act while its context refresh waits, then let it end
  w.mergeRows(18);
  const t = tick();
  // a failed wait below leaves the tick running: its own error then comes at `await t`, never as an unhandled rejection
  t.catch(() => {});
  await until(() => refreshes() >= 1, 'the refresh of the delivery');
  // during the 2 s of the answer: off and on (the running delivery holds the group, so no tick clears the queue)
  await w.on(false);
  await w.on(true);
  await t;
  await settle(() => w.batches(18).length === 1, 'the batch of the next delivery');
  // the delivery whose gen changed sent nothing: the batch came after a second refresh
  const log = w.log().slice(n0), at = log.findIndex((x) => x.user && x.user.includes('PR #18'));
  assert.ok(log.slice(0, at).filter((x) => x.control === 'get_context_usage').length >= 2, 'the batch came from a later delivery');
  w.mark('slow-context', false);
});

test('e2e: the delivery fields of a body are not read: an owner message stays an owner message', async () => {
  const w = await world('cd-forge');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // a paused conductor (as after 3 failures): the owner message resets it, whatever the body says.
  // The chat ends first: an open chat saves this file after its turn (the context answer comes after the result),
  // and a save that read the file before (or during) the test's write would drop the pause.
  await w.end();
  const a = w.ask();
  const file = path.join(groupDir(w.g), 'ask', 'conductor.json');
  writeFileSync(file + '.tmp', JSON.stringify({ ...a, paused: true, fails: 3, gen: 1 }));
  renameSync(file + '.tmp', file);
  const r = await w.send('x', { carry: 'batch', fromConductor: true, gen: 1 });
  assert.equal(r.body.ok, true);
  assert.equal(w.ask().paused, false);
  assert.equal(w.ask().fails, 0);
  await w.idle();
  assert.equal(w.users().at(-1), 'x');
});

test('e2e: a claude that ends at start puts the batch back, and the next tick delivers it', async () => {
  const w = await world('cd-exit');
  await w.on(true);
  w.mark('exit-at-start');
  // an exact start count: one asked tick, then waits that ask for no more (a further tick would start claude again)
  w.mergeRows(11);
  await tick();
  await until(() => w.starts().length === 1, 'the failed start');
  w.mark('exit-at-start', false);
  await until(() => server.out().includes('conductor cd-exit: delivery failed (claude ended)'), 'the log line', 10000);
  // the marker is gone: a further tick cannot fail again
  await settle(() => w.batches(11).length === 1, 'the delivery after the failed start');
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});
