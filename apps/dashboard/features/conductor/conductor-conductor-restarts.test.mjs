import { test, beforeEach } from 'node:test';
import { assert, spawn, readFileSync, mkdirSync, writeFileSync, existsSync, os, path, at, merged, APP, sleep, freePort, tmp, claudeDir, home, port, envFor, startServer, stop, until, tick, ticks, settle, holdLock, quiet, restartMain, newHome, register, call, groupDir, lineCount, relaySocks, killRelay, world, two, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: the routes: bad groups and slugs, cross-site requests, and a plan chat still works', async () => {
  const w = await world('cd-routes');
  for (const r of ['/api/chat', '/api/chat/history', '/api/chat/meta', '/api/chat/image', '/api/chat/events']) {
    assert.equal((await call(port, r + '?group=nobody&slug=conductor')).status, 400, r);
    assert.equal((await call(port, r + '?group=' + w.g + '&slug=other')).status, 400, r);
  }
  for (const r of ['send', 'answer', 'stop', 'mode', 'fork', 'new', 'switch']) {
    assert.equal((await call(port, '/api/chat/' + r, { method: 'POST', body: { group: 'nobody', slug: 'conductor' } })).status, 400, r);
    assert.equal((await call(port, '/api/chat/' + r, { method: 'POST', body: { group: w.g, slug: 'other' } })).status, 400, r);
  }
  assert.equal((await call(port, '/api/chat?group=CD-Routes&slug=conductor')).status, 200);
  assert.equal((await call(port, '/api/chat/image?group=' + w.g + '&slug=conductor&uuid=' + 'a'.repeat(8) + '-aaaa-aaaa-aaaa-' + 'a'.repeat(12) + '&n=0')).status, 404);
  assert.deepEqual((await call(port, '/api/conductor', { method: 'POST', body: { group: 'nobody', on: true } })).body, { error: 'bad group' });
  await w.on(true);
  const before = readFileSync(path.join(groupDir(w.g), 'conductor.json'), 'utf8');
  const bad = await w.on(false, { freshAtTokens: 5 });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: 'bad freshAtTokens' });
  assert.equal(readFileSync(path.join(groupDir(w.g), 'conductor.json'), 'utf8'), before);
  const evil = { Origin: 'https://evil.example' };
  assert.equal((await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, on: false }, headers: evil })).status, 403);
  assert.equal((await call(port, '/api/chat/send', { method: 'POST', body: { group: w.g, slug: 'conductor', text: 'x' }, headers: evil })).status, 403);
  // a plan chat (project + slug) still goes through the old route lines
  const plan = await call(port, '/api/chat/send', { method: 'POST', body: { project: w.api, slug: 'no-such-plan', text: 'x' } });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.ok, false);
  assert.equal((await call(port, '/api/chat?project=' + w.api + '&slug=no-such-plan')).status, 200);
});

test('holdLock retries until a tick acquires the lock', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => new Response(JSON.stringify({ ran: ++calls >= 3 }), { status: 200 });
  try {
    await holdLock(12345, 5000);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('e2e: a second dashboard with the same HOME refuses the conductor chat routes, and its switch reaches the owner', async () => {
  const w = await world('cd-two');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // the owner's own tick writes its gen reset once; the snapshot comes after it
  await settle(() => w.ask().gen === 1, 'the gen reset of the owner dashboard');
  await ticks(1);
  const askBefore = JSON.stringify(w.ask());
  const p2 = await freePort();
  const second = await startServer(envFor(home, p2));
  try {
  // the main server holds the watcher lock (the lock check reads the PID, not the time): the second one runs no tick
  assert.equal((await tick(p2)).ran, false);
  // holdLock() fails with the lock reason, and a settle() names the last ran value in its timeout text
  await assert.rejects(holdLock(p2, 1000), /holds the watcher lock/);
  await assert.rejects(settle(() => false, 'never', 1000, p2), /last tick ran: false\)/);
  for (const r of ['send', 'answer', 'stop', 'mode', 'fork', 'new', 'switch']) {
    const x = await call(p2, '/api/chat/' + r, { method: 'POST', body: { group: w.g, slug: 'conductor', text: 'x', id: 'y' } });
    assert.deepEqual(x.body, { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' }, r);
  }
  assert.equal(JSON.stringify(w.ask()), askBefore);
  assert.equal((await call(p2, '/api/conductor', { method: 'POST', body: { group: w.g, on: false } })).status, 200);
  const users = w.users().length;
  await w.merge(15);
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()); then two whole ticks
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(existsSync(w.queue()), false);
  assert.equal(existsSync(w.sending()), false);
  assert.equal(w.users().length, users, 'no message while off');
  assert.deepEqual(relaySocks(home, p2), [], 'the second server started no chat');
  } finally { await stop(second); }   // it must not take the watcher lock when the main server restarts later
});

test('e2e: a dashboard with no watcher and no other lock holder lets the owner chat, and never delivers', async () => {
  const h = newHome('home-nowatch');
  const p = await freePort();
  // the watcher is off, so it has no tick hook either
  const alone = await startServer(envFor(h, p, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  const g = 'cd-nowatch';
  const root = path.join(tmp, 'repos', g + '-api');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  register([{ name: g + '-api', root, group: g }], h);
  assert.equal((await call(p, '/api/conductor', { method: 'POST', body: { group: g, on: true } })).status, 200);
  const q = path.join(groupDir(g, h), 'conductor-queue.jsonl');
  writeFileSync(q, JSON.stringify({ at: new Date().toISOString(), project: g + '-api', type: 'pr-merged', number: 1, title: 'x' }) + '\n');
  const r = await call(p, '/api/chat/send', { method: 'POST', body: { group: g, slug: 'conductor', text: 'hello' } });
  assert.equal(r.body.ok, true);
  // real time: more than the 3 quiet seconds of chatIdleNow() and the 3.5 s of conductorSoon() after the turn
  await sleep(5500);
  assert.equal(lineCount(q), 1);
  const log = readFileSync(path.join(claudeDir, g, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.user != null);
  assert.equal(log.length, 1);
  assert.ok(log[0].user.endsWith('hello'));
  // the delivery stops at its lock check, not later at fence() with a "lost the watcher lock" error
  assert.doesNotMatch(alone.out(), /conductor cd-nowatch:/);
  await stop(alone);
});

test('e2e: turning the switch off and on ends a pause, and the event that waited and the next event are delivered', async () => {
  const w = await world('cd-unpause');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await settle(() => w.ask().gen === 1, 'the gen of the owner dashboard');
  await sleep(1500);   // real time: the context save after the turn is done
  // a paused conductor, as after 3 failed deliveries
  writeFileSync(path.join(groupDir(w.g), 'ask', 'conductor.json'), JSON.stringify({ ...w.ask(), paused: true, fails: 3 }));
  await w.merge(29);
  // real time: the conductor delivers only to a chat with 3 quiet seconds (chatIdleNow()); then two whole ticks
  await sleep(3500);
  await ticks(2);
  await quiet();
  assert.equal(w.batches(29).length, 0, 'nothing is sent while paused');
  await w.on(false);
  // a delivery try while the switch is off: a short off keeps the event that waited during the pause (offKeeps())
  await tick();
  await w.on(true);
  await settle(() => w.ask().gen === 3 && w.ask().paused === false && w.ask().fails === 0, 'the reset of the owner dashboard');
  await settle(() => w.batches(29).length === 1, 'the event that waited during the pause');
  // the merge tick queues the event; the chat gets it at once, or after the turn of 29 (conductorSoon())
  await w.merge(30);
  await until(() => w.batches(30).length === 1, 'the next event delivered');
});

test('e2e: the server drops the selected lines of a conductor message', async () => {
  const w = await world('cd-sel');
  await w.send('warm');
  await w.idle();
  await w.send('x', { selection: { file: 'a.md', side: 'new', start: 1, end: 1, text: 'secret line' } });
  await w.idle();
  assert.equal(w.users().at(-1), 'x');
});

test('e2e: of two relays of one conductor chat, a restart keeps the newer one and ends the older one', async () => {
  const w = await world('cd-tworelays');
  await stop(server);
  // two relays of the same chat key, as a restart during a fresh-session kill can leave them
  const chats = path.join(home, '.claude', 'pipeline-dashboard', 'chats', String(port));
  mkdirSync(chats, { recursive: true });
  mkdirSync(groupDir(w.g), { recursive: true });
  const relay = path.join(APP, 'chat-relay.mjs');
  const env = envFor(home, port);
  const make = (start) => {
    const sock = path.join(os.tmpdir(), 'cd-relay-' + process.pid + '-' + start.toString(36) + '.sock');
    spawn(process.execPath, [relay, sock, 'claude', '-p'], { cwd: groupDir(w.g), env, detached: true, stdio: 'ignore' }).unref();
    writeFileSync(path.join(chats, 'cdtwo-' + start.toString(36) + '.json'),
      JSON.stringify({ project: 'group:' + w.g, slug: 'conductor', session: null, fork: false, mode: 'default', model: 'default', sock }));
    return sock;
  };
  const older = make(Date.now() - 60000), newer = make(Date.now());
  await until(() => existsSync(older) && existsSync(newer), 'both relays listen');
  server = await startServer(envFor(home, port));
  await until(() => !existsSync(older), 'the older relay ended', 10000);
  assert.equal(existsSync(newer), true, 'the newer relay stays');
  assert.equal((await w.chat()).live, true);
  // the restarted main server takes the watcher lock again
  await tick();
  await w.end();
});

test('e2e: a restart with a carried batch: the relay comes back, the batch goes back to the queue, and is sent again', async () => {
  const w = await world('cd-restart');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(23);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  // the first tick comes only after the reattach: a tick before it could send the carried batch into the held turn
  await restartMain(() => until(async () => { const c = await w.chat(); return c.live && c.busy; }, 'the reconnected busy chat'));
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0; }, 'the batch back in the queue');
  w.mark('hold', false);
  // the result of the held turn acks nothing (the first tick after the restart put the batch back) and starts the next delivery
  await until(() => w.batches(23).length === 2, 'the second send');
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});

test('e2e: a restart with no relay: the batch goes back and is sent in a resumed session', async () => {
  const w = await world('cd-norelay');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(24);
  await settle(async () => (await w.cond()).sending === 1, 'the carried batch');
  await stop(server);
  for (const s of relaySocks(home, port, w.g)) await killRelay(s);
  w.mark('hold', false);
  server = await startServer(envFor(home, port));
  await settle(() => w.batches(24).length === 2, 'the second send');
  const last = w.starts().at(-1).start;
  assert.equal(last[last.indexOf('--resume') + 1], 'ses-1');
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});
