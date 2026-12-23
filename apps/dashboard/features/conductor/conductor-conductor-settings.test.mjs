import { test } from 'node:test';
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { assert, readFileSync, writeFileSync, existsSync, path, at, sleep, freePort, tmp, bin, home, envFor, startServer, stop, until, settle, newHome, call, groupDir, readJson, relaySocks, killRelay, world, dashAt, dash, two, tick } from './conductor-helpers.mjs';

/**
 * Starts a fake Telegram API on a free port. `bodies` holds the JSON body of each sendMessage request; the message id
 * of `bodies[i]` is 600 + i. getUpdates gives the items of `updates` from the asked offset.
 */
const fakeTelegram = async () => {
  const bodies = [], updates = [];
  const srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b); } catch {}
      const method = req.url.split('/').pop();
      if (method === 'getUpdates') { res.end(JSON.stringify({ ok: true, result: updates.filter((u) => u.update_id >= (body.offset || 0)) })); return; }
      if (method === 'sendMessage') { bodies.push(body); res.end(JSON.stringify({ ok: true, result: { message_id: 600 + bodies.length - 1 } })); return; }
      res.end('{"ok":true,"result":true}');
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + srv.address().port, bodies, updates, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
};
/** Writes a Telegram setup with a fake token into the dashboard folder of the test HOME h. */
const telegramSetup = (h) => {
  const d = path.join(h, '.claude', 'pipeline-dashboard');
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'telegram.json'), JSON.stringify({ token: '000000:test-token-0000', chatId: 42 }));
};
const askCards = (tg) => tg.bodies.filter((b) => String(b.text).includes('the conductor asks you'));

test('e2e: dash ask writes one owner message with one notification; an owner message to the conductor closes it', async () => {
  const h = newHome('home-ask');
  const p = await freePort();
  const notifyLog = path.join(tmp, 'ask-notify.log');
  const notifier = path.join(tmp, 'ask-notifier');
  writeFileSync(notifier, '#!/bin/sh\necho "$*" >> "$NOTIFY_LOG"\n', { mode: 0o755 });
  const tg = await fakeTelegram();
  telegramSetup(h);
  const srv = await startServer(envFor(h, p, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: notifier, NOTIFY_LOG: notifyLog, DASH_TELEGRAM_API: tg.url }));
  try {
    const w = await world('cd-ask', { h, p });
    const f = path.join(groupDir(w.g, h), 'owner-ask.json');
    let r = await dashAt(p, 'ask', w.g, 'Push the plan');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'asked');
    assert.equal((await call(p, '/api/ledger?group=' + w.g)).body.conductor.ask.text, 'Push the plan');
    r = await dashAt(p, 'ask', w.g, 'Push the plan, then I start it');
    assert.equal(r.stdout.trim(), 'asked');
    const ask = (await call(p, '/api/ledger?group=' + w.g)).body.conductor.ask;
    assert.equal(ask.text, 'Push the plan, then I start it', 'a second ask replaces the text');
    assert.ok(!Number.isNaN(Date.parse(ask.at)));
    assert.match((await dashAt(p, 'ledger', w.g)).stdout, /owner ask open since \d\d:\d\d\n/);
    await until(() => existsSync(notifyLog), 'the notification');
    await until(() => askCards(tg).length >= 1, 'the Telegram card');
    // real time: a late second notification or Telegram card would show here
    await sleep(1000);
    const calls = readFileSync(notifyLog, 'utf8').trim().split('\n').filter((x) => x.includes('the conductor asks you'));
    assert.equal(calls.length, 1, 'one notification for two asks');
    assert.match(calls[0], /-title cd-ask · the conductor asks you -subtitle Push the plan -message Answer in the conductor chat\. -open \S+\/\?checklist=cd-ask/);
    // one Telegram card for two asks of one open message (the second changes the open message and ends no hold)
    const cards = askCards(tg);
    assert.equal(cards.length, 1, 'one Telegram card for two asks');
    assert.equal(cards[0].parse_mode, 'HTML');
    assert.ok(cards[0].text.startsWith('<b>cd-ask · the conductor asks you</b>'), cards[0].text);
    assert.match(cards[0].text, /\/open\?checklist=cd-ask">Open<\/a>$/);
    // a typed \n (the conductor runs one-line commands) is a line break of the message
    r = await dashAt(p, 'ask', w.g, 'All plans done.\\n**Web:**\\n1. #12 merge first');
    assert.equal(r.code, 0, r.stderr);
    assert.equal((await call(p, '/api/ledger?group=' + w.g)).body.conductor.ask.text, 'All plans done.\n**Web:**\n1. #12 merge first');
    assert.deepEqual(await call(p, '/api/conductor/ask', { method: 'POST', body: { group: w.g, text: 'x'.repeat(8001) } }), { status: 400, body: { error: 'bad text' } });
    assert.equal((await call(p, '/api/chat/send', { method: 'POST', body: { group: w.g, slug: 'conductor', text: '/model' } })).body.ok, true);
    assert.equal(existsSync(f), true, 'a slash command is no answer: the ask stays open');
    assert.equal((await call(p, '/api/chat/send', { method: 'POST', body: { group: w.g, slug: 'conductor', text: 'done' } })).body.ok, true);
    assert.equal(existsSync(f), false, 'an owner message closes the ask');
    assert.equal((await call(p, '/api/ledger?group=' + w.g)).body.conductor.ask, null);
    await dashAt(p, 'ask', w.g, 'again');
    assert.equal(existsSync(f), true);
    r = await dashAt(p, 'ask', w.g, '--clear');
    assert.equal(r.stdout.trim(), 'cleared', r.stderr);
    assert.equal(existsSync(f), false);
    for (const s of relaySocks(h, p, w.g)) await killRelay(s);
  } finally { await stop(srv); await tg.close(); }
});

test('e2e: DASH_NO_NOTIFY turns off the macOS notification of dash ask, not its Telegram card; a Telegram reply and /status work', async () => {
  const h = newHome('home-ask-tg');
  const p = await freePort();
  const tg = await fakeTelegram();
  telegramSetup(h);
  // the default env of envFor() has DASH_NO_NOTIFY=1; the bot reads its updates once a second
  const srv = await startServer(envFor(h, p, { DASH_TELEGRAM_API: tg.url, DASH_TELEGRAM_POLL_MS: '1000' }));
  try {
    const w = await world('cd-tg', { h, p });
    const r = await dashAt(p, 'ask', w.g, 'Merge #12 first?');
    assert.equal(r.code, 0, r.stderr);
    await until(() => askCards(tg).length >= 1, 'the Telegram card');
    await sleep(1000);
    assert.equal(askCards(tg).length, 1);
    const card = askCards(tg)[0];
    assert.ok(card.text.startsWith('<b>cd-tg · the conductor asks you</b>'));
    // a reply of the owner's chat to the card reaches the conductor chat as an owner message
    const chat = { id: 42, type: 'private' }, from = { id: 42 };
    tg.updates.push({ update_id: 1, message: { message_id: 700, chat, from, text: 'please merge', reply_to_message: { message_id: 600 + tg.bodies.indexOf(card) } } });
    await tick(p);
    await until(() => w.users().some((u) => u.endsWith('please merge')), 'the Telegram reply in the conductor chat');
    // /status gives the short status card of the group; the reply closed the owner question
    tg.updates.push({ update_id: 2, message: { message_id: 701, chat, from, text: '/status cd-tg' } });
    await until(() => tg.bodies.some((b) => String(b.text).startsWith('<b>cd-tg · status · ') && b.text.includes('NEEDS YOU\n- Nothing right now')
      && b.text.includes('/open?checklist=cd-tg">Open</a>')), 'the status card');
    for (const s of relaySocks(h, p, w.g)) await killRelay(s);
  } finally { await stop(srv); await tg.close(); }
});

test('e2e: a delivery of events to the conductor leaves the owner message open', async () => {
  const w = await world('cd-askdel');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  const f = path.join(groupDir(w.g), 'owner-ask.json');
  assert.equal((await dash('ask', w.g, 'Push the plan')).stdout.trim(), 'asked');
  await w.merge(3);
  await settle(() => w.batches(3).length === 1, 'the delivered batch');
  await w.idle();
  assert.equal(existsSync(f), true, 'only an owner message closes the ask, not a delivery');
  assert.equal((await w.cond()).ask.text, 'Push the plan');
  await w.end();
  await w.on(false);
});

test('e2e: dash rounds and POST /api/conductor maxRounds set the validation rounds of the group', async () => {
  const w = await world('cd-rounds');
  const f = path.join(groupDir(w.g), 'conductor.json');
  let r = await dash('rounds', w.g, '2');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'rounds: 2');
  assert.equal(readJson(f).maxRounds, 2);
  assert.match((await dash('ledger', w.g)).stdout, /validation rounds: 2\n/);
  r = await dash('rounds', w.g, 'ask');
  assert.equal(r.stdout.trim(), 'rounds: ask');
  assert.equal(readJson(f).maxRounds, null);
  assert.match((await dash('ledger', w.g)).stdout, /validation rounds: ask\n/);
  for (const bad of ['5', '0', 'two']) {
    r = await dash('rounds', w.g, bad);
    assert.equal(r.code, 2, bad);
    assert.match(r.stderr, /usage:/);
  }
  const before = readFileSync(f, 'utf8');
  for (const m of [0, 5, 2.5, '2']) {
    const x = await w.on(false, { maxRounds: m });
    assert.deepEqual(x, { status: 400, body: { error: 'bad maxRounds' } }, String(m));
  }
  assert.equal(readFileSync(f, 'utf8'), before, 'a bad value saves nothing');
  assert.equal((await w.on(false, { maxRounds: 4 })).body.conductor.maxRounds, 4);
  assert.equal((await w.cond()).maxRounds, 4);
});
