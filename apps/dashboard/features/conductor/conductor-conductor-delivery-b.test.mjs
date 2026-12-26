import { test, beforeEach } from 'node:test';
import { assert, mkdirSync, rmSync, writeFileSync, renameSync, path, groupDir, SAVE_NOTES_TEXT, at, merged, sleep, freePort, home, port, envFor, startServer, stop, until, tick, ticks, settle, CHILD_MS, quiet, newHome, call, world, two, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: a fresh session: a notes turn at the limit, then a new session with the intro and the batch', async () => {
  const w = await world('cd-fresh');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(22);
  await settle(() => w.batches(22).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  const first = w.ask().current.id;
  w.mark('ctx.txt', true, '250000');
  // real time: conductorSoon() tries 3.5 s after a turn; the merge comes after that try
  await sleep(3500);
  // the merge tick starts the notes turn; its result starts the fresh session with the batch (conductorSoon())
  await w.merge(12);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn');
  await until(() => w.batches(12).length === 1, 'the batch in the new session');
  const batch = w.batches(12)[0];
  assert.match(batch, /^You are the conductor/);
  const last = w.starts().at(-1).start;
  assert.ok(!last.includes('--resume'), 'a new session');
  await until(() => w.ask().current && w.ask().current.id !== first, 'the new session id');
  assert.deepEqual(w.ask().own, [w.ask().current.id]);
  assert.equal(w.ask().notes ?? null, null);
  assert.ok(w.users().indexOf(SAVE_NOTES_TEXT) < w.users().indexOf(batch));
  w.mark('ctx.txt', true, '1000');
});

test('e2e: Stop during the notes turn pauses the delivery; it is no failed notes turn and starts no fresh session', async () => {
  const w = await world('cd-notesstop');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(13);
  await settle(() => w.batches(13).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  const first = w.ask().current.id;
  w.mark('ctx.txt', true, '250000');
  // real time: conductorSoon() tries 3.5 s after a turn; the merge comes after that try
  await sleep(3500);
  w.mark('hold');
  // the merge tick starts the notes turn
  await w.merge(14);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn');
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(() => w.ask().paused === true, 'the pause after the Stop');
  w.mark('hold', false);
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()); then two whole ticks
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(w.users().filter((u) => u === SAVE_NOTES_TEXT).length, 1, 'no second notes turn while paused');
  assert.equal(w.batches(14).length, 0, 'no batch while paused');
  assert.equal(w.ask().notesFails || 0, 0);
  assert.equal(w.ask().current.id, first, 'no fresh session');
  // the owner goes on; the context is small again, so the batch goes to the same session
  w.mark('ctx.txt', true, '1000');
  await w.send('go on');
  // the result of the owner turn starts the delivery (conductorSoon())
  await until(() => w.batches(14).length === 1, 'the batch after the owner message');
  assert.equal(w.ask().current.id, first);
});

test('e2e: a queue that cannot be written keeps the event log and the checklist working', async () => {
  const w = await world('cd-noqueue');
  await w.on(true);
  mkdirSync(w.queue(), { recursive: true });   // a folder in place of the queue file: the append fails
  try {
    await w.merge(15);   // waits for the pr-merged event in events.jsonl
    await until(() => /conductor cd-noqueue: cannot queue 1 events/.test(server.out()), 'the log line');
    const r = await call(port, '/api/ledger?group=' + w.g);
    assert.equal(r.status, 200);
    assert.equal(r.body.conductor.queued, 0);
  } finally {
    rmSync(w.queue(), { recursive: true, force: true });
    await w.on(false);
  }
});

test('e2e: the first measure of a session is taken when it starts, so a session that grew before any delivery is renewed', async () => {
  const w = await world('cd-base');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await until(() => w.ask().baseUsed === 1000, 'the first measure at the start of the session');
  // the session grows with no delivery in between (the owner chats), then an event comes
  w.mark('ctx.txt', true, '250000');
  await w.send('more');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  // the merge tick starts the notes turn; its result starts the fresh session with the batch (conductorSoon())
  await w.merge(28);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn');
  await until(() => w.batches(28).length === 1, 'the batch in a fresh session');
  assert.match(w.batches(28)[0], /^You are the conductor/);
  w.mark('ctx.txt', true, '1000');
});

test('e2e: a notes turn that fails twice: the fresh session starts anyway, with one log line', async () => {
  const w = await world('cd-notesfail');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(26);
  await settle(() => w.batches(26).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  // the result of batch 26 came: its turn can no longer take the failure marker
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0; }, 'the ack of the first batch');
  w.mark('ctx.txt', true, '250000');
  // both notes turns fail: one marker for the two, so the test has no time limit between them
  w.mark('fail-next', true, '2');
  // real time: conductorSoon() tries 3.5 s after a turn; the merge comes after that try
  await sleep(3500);
  // the merge tick starts the notes turn; conductorSoon() starts the second one 3.5 s after the failed result
  await w.merge(27);
  await until(() => w.ask().notesFails === 0 && w.users().filter((u) => u === SAVE_NOTES_TEXT).length === 2, 'the second notes turn and the reset');
  await until(() => w.batches(27).length === 1, 'the batch in a fresh session');
  assert.match(w.batches(27)[0], /^You are the conductor/);
  assert.ok(!w.starts().at(-1).start.includes('--resume'), 'a new session');
  assert.equal(server.out().split('conductor cd-notesfail: the notes turn failed twice').length - 1, 1);
  w.mark('ctx.txt', true, '1000');
});

test('e2e: a failed turn is not sent again at once: it waits for the next watcher tick', async () => {
  const h = newHome('home-retry');
  const p = await freePort();
  const retry = await startServer(envFor(h, p));
  try {
    const w = await world('cd-retry', { h, p });
    await w.on(true);
    await w.send('warm');
    await w.idle();
    // real time: the conductor delivers only to a chat with 3 quiet seconds after warm (chatIdleNow())
    await sleep(3500);
    w.mark('fail-next');
    w.mergeRows(9);
    // exactly one tick: it reads the merge, queues the event and delivers the batch to the idle chat
    await tick(p);
    await until(async () => { const c = await w.cond(); return w.batches(9).length === 1 && c.queued === 1 && c.sending === 0 && w.ask().fails === 1; },
      'the failed batch back in the queue');
    // more than the 3.5 s of conductorSoon(): a retry after a failed result would show here; no tick runs, the test asks for none
    await sleep(5000);
    assert.equal(w.batches(9).length, 1, 'no second copy before the next tick');
    await tick(p);
    // the wait asks for no more ticks: the second copy came from that one tick
    await until(() => w.batches(9).length === 2, 'the resend at the next tick', CHILD_MS + 3500);
    await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
  } finally { await stop(retry); }
});

test('e2e: the growth rule: a limit below the size of a new session gives no notes turn, and one log line', async () => {
  const w = await world('cd-grow');
  await w.on(true, { freshAtTokens: 50000 });
  w.mark('ctx.txt', true, '60000');
  await w.send('warm');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  // the merge tick delivers to the idle chat
  await w.merge(13);
  await until(() => w.batches(13).length === 1, 'the batch');
  assert.ok(!w.users().includes(SAVE_NOTES_TEXT));
  await until(() => server.out().includes('conductor cd-grow: the limit is below the size of a new session'), 'the log line');
  assert.equal(server.out().split('conductor cd-grow: the limit is below').length - 1, 1);
});

test('e2e: a batch to an open chat keeps its mode and model', async () => {
  const w = await world('cd-mode');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await call(port, '/api/chat/mode', { method: 'POST', body: { group: w.g, slug: 'conductor', mode: 'default', model: 'opus' } });
  await until(() => w.log().some((x) => x.control === 'set_model'), 'the model change');
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  // the merge tick delivers to the idle chat
  await w.merge(14);
  await until(() => w.batches(14).length === 1, 'the batch');
  const log = w.log(), at = log.findIndex((x) => x.user && x.user.includes('PR #14'));
  assert.ok(!log.slice(at).some((x) => x.control === 'set_model' || x.control === 'set_permission_mode'));
});

test('e2e: a closed conductor chat starts again in the mode and model the owner picked', async () => {
  const w = await world('cd-mode-keep');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await call(port, '/api/chat/mode', { method: 'POST', body: { group: w.g, slug: 'conductor', mode: 'acceptEdits', model: 'opus' } });
  await until(() => w.log().some((x) => x.control === 'set_permission_mode'), 'the mode change');
  assert.equal((await call(port, '/api/chat/new', { method: 'POST', body: { group: w.g, slug: 'conductor' } })).body.ok, true);
  const before = w.starts().length;
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow())
  await sleep(3500);
  // the merge tick starts the closed chat with the batch
  await w.merge(15);
  await until(() => w.batches(15).length === 1, 'the batch');
  const s = w.starts().slice(before);
  assert.equal(s.length, 1, 'the batch starts the closed chat again');
  assert.equal(s[0].start[s[0].start.indexOf('--permission-mode') + 1], 'acceptEdits');
  assert.equal(s[0].start[s[0].start.indexOf('--model') + 1], 'opus');
});

test('e2e: a usage limit is no failed delivery: the batch waits for the reset, then goes out by itself', async () => {
  const w = await world('cd-limit');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()), so the next tick delivers
  await sleep(3500);
  const reset = Math.floor(Date.now() / 1000) + 3600;
  w.mark('limit-next', true, String(reset));
  w.mergeRows(29);
  // exactly one tick: it delivers once, and the limit stops that turn
  await tick();
  await until(async () => { const c = await w.cond(); return w.batches(29).length === 1 && c.queued === 1 && c.sending === 0 && c.limitUntil === reset * 1000; },
    'the batch back in the queue, waiting for the reset');
  assert.equal(w.ask().fails || 0, 0, 'a limit stop is no failed delivery');
  assert.equal((await w.cond()).paused, false);
  assert.match(server.out(), /conductor cd-limit: stopped by a Claude usage limit, the delivery waits until/);
  // before the reset: two whole ticks send nothing
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(w.batches(29).length, 1, 'nothing is sent before the reset');
  // the reset time passed (written into the chat state: the test does not wait an hour). The chat ends first, so an
  // open chat's own save cannot drop the test's write
  await w.end();
  const file = path.join(groupDir(w.g), 'ask', 'conductor.json');
  writeFileSync(file + '.tmp', JSON.stringify({ ...w.ask(), limitUntil: Date.now() - 120000 }));
  renameSync(file + '.tmp', file);
  await settle(() => w.batches(29).length === 2, 'the delivery after the reset');
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && c.limitUntil === null; }, 'the ack');
});

test('e2e: an owner message ends the wait for a usage limit', async () => {
  const w = await world('cd-limit-owner');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await sleep(3500);
  w.mark('limit-next', true, String(Math.floor(Date.now() / 1000) + 3600));
  w.mergeRows(30);
  await tick();
  await until(async () => (await w.cond()).limitUntil > Date.now(), 'the wait for the reset');
  await w.send('switched the subscription');
  // the result of the owner turn starts the delivery (conductorSoon())
  await until(() => w.batches(30).length === 2, 'the queued batch');
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && c.limitUntil === null; }, 'the ack');
});
