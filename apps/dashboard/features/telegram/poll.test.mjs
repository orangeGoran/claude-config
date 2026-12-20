import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { telegramRoutes, TELEGRAM_NEEDS } from './routes.mjs';
import { cardHtml } from './telegram.mjs';
import { HELP_TEXT } from './bot.mjs';

// The two-way bot with a fake ctx and a fake Telegram server (made-up group shop, chat id 42).
const TOKEN = '000000:test-token-0000';
const SLUG = '20261215-101010-0413-export';
const OLD = 'This button was used or is too old.';
const html = (text) => cardHtml({ text });
const keys = (s) => (s.reply_markup?.inline_keyboard?.[0] || []).map((b) => b.text);
const dataOf = (s, label) => s.reply_markup.inline_keyboard[0].find((b) => b.text === label).callback_data;
const deferred = () => { let release; const promise = new Promise((r) => { release = r; }); return { promise, release }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await sleep(20); assert.ok(fn(), 'until timed out'); };
const blocked = (slug) => ({ type: 'run-outcome', slug, outcome: 'failed', previous: 'running', status: 'BLOCKED: x',
  blocked: { kind: 'permission', reason: 'the local API has no export route', next: 'Fix the cause, then Resume.' } });

/** Builds one fake Telegram server, one central folder and one fake ctx with the routes of the Telegram feature. */
async function harness() {
  const reqs = [];
  // fk.updates: kept, given from the asked offset (as Telegram does); fk.raw: given once, with no offset filter
  const fk = { msgId: 500, updates: [], raw: [], updatesHold: null, updatesStatus: 0, sendHold: null, refuseSend: false, editHold: null, onSend: null };
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const method = req.url.split('/').pop();
      const b = JSON.parse(body || '{}');
      const entry = { method, body: b };
      reqs.push(entry);
      if (method === 'getUpdates') {
        if (fk.updatesHold) await fk.updatesHold.promise;
        if (fk.updatesStatus) { res.statusCode = fk.updatesStatus; res.end('{"ok":false}'); return; }
        const result = [...fk.updates.filter((u) => u.update_id >= (b.offset || 0)), ...fk.raw.splice(0)];
        res.end(JSON.stringify({ ok: true, result }));
        return;
      }
      if (method === 'sendMessage') {
        entry.id = fk.msgId++;
        if (fk.onSend) fk.onSend(b);
        if (fk.sendHold) await fk.sendHold.promise;
        if (fk.refuseSend) { res.statusCode = 500; res.end('{"ok":false}'); return; }
        res.end(JSON.stringify({ ok: true, result: { message_id: entry.id } }));
        return;
      }
      if (method === 'editMessageReplyMarkup' && fk.editHold) await fk.editHold.promise;
      res.end('{"ok":true,"result":true}');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.DASH_TELEGRAM_API = 'http://127.0.0.1:' + fake.address().port;
  process.env.DASH_TELEGRAM_POLL_MS = '0';
  const central = mkdtempSync(path.join(os.tmpdir(), 'tg-poll-'));
  const cfgFile = path.join(central, 'telegram.json');
  writeFileSync(cfgFile, JSON.stringify({ token: TOKEN, chatId: 42 }));
  const botFile = path.join(central, 'telegram-bot.json');
  const rulesFile = path.join(central, 'telegram-rules.json');
  const project = (name, group) => {
    const root = path.join(central, name);
    mkdirSync(path.join(root, '.plans'), { recursive: true });
    return { name, short: name, root, plansDir: path.join(root, '.plans'), hasPipeline: true, ...(group ? { group } : {}) };
  };
  const projs = { 'shop-api': project('shop-api', 'shop'), 'blog-api': project('blog-api', 'blog'), 'solo-api': project('solo-api', null) };
  const planFile = path.join(projs['shop-api'].plansDir, SLUG + '.md');
  writeFileSync(planFile, '# Export\n');
  const st = { lock: true, lockSeq: [], owns: true, run: { outcome: 'failed' }, meta: {}, quota: null, resume: { ok: true }, beforeHook: null,
    ledgerText: 'group shop: shop-api', ledgerOpts: [], ledgerFailed: false, chatResult: { ok: true }, live: false, windows: [], failWrite: null };
  const resumes = [], started = [], chatMsgs = [], logs = [];
  const ctx = {
    CENTRAL: central, json: () => {},
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => {
      if (f === botFile && st.failWrite && st.failWrite(o)) { st.failWrite = null; throw new Error('disk full'); }
      writeFileSync(f, JSON.stringify(o));
    },
    mutedNow: () => false, listPlans: async () => [], STALE_RUN_MS: 1000,
    usageNow: () => ({ usageClaude: () => ({ windows: st.windows }), usageCodex: () => ({ windows: [] }) }),
    sprintsNow: () => ({ active: () => [] }),
    dashUrl: () => 'http://127.0.0.1:4898', selQuery: (p, s) => '?sel=' + encodeURIComponent(p.name + '/' + s),
    ledgerNow: () => ({
      groupChats: () => ({ conductor: { on: true, live: st.live } }),
      groupChatProj: (g) => (g === 'shop' || g === 'blog' ? { name: 'group:' + g } : null),
      ledgerState: async (g) => (st.ledgerFailed ? { failed: true } : g === 'shop' || g === 'blog' ? { group: g } : null),
    }),
    holdsLock: () => (st.lockSeq.length ? st.lockSeq.shift() : st.lock),
    launchNow: () => ({
      resumeRun: async (proj, slug, mode, before) => {
        resumes.push({ proj: proj.name, slug, mode });
        if (st.beforeHook) st.beforeHook();
        const stop = before ? before() : null;
        if (stop) return { busy: 'stop', output: stop };
        if (st.resume.ok) started.push(slug);
        return st.resume;
      },
      RESUME_BUSY: { resume: 'a resume of this plan runs now', live: 'the run is live' },
      quotaHoldNow: () => st.quota,
    }),
    chatMessage: async (proj, slug, b) => { chatMsgs.push({ proj, slug, b }); return st.chatResult; },
    conductorNow: () => ({ ownsConductors: () => st.owns, NOT_OWNER: 'not the owner' }),
    projByName: (n) => projs[n] || null, allProjects: () => Object.values(projs), safeName: (s) => /^[\w.-]+$/.test(s),
    PR_UPDATE_BUSY: { ok: false, output: 'a PR update of this plan runs now' },
    ledgerText: (d, opts) => { st.ledgerOpts.push(opts); return st.ledgerText; }, CONDUCTOR_SLUG: 'conductor', pipelineRunInfo: () => st.run,
    chats: new Map(), parkedWorking: () => null, loadMeta: () => st.meta,
  };
  for (const k of TELEGRAM_NEEDS) assert.ok(k in ctx, k);
  const tg = telegramRoutes(ctx);
  let uid = 1, mid = 900;
  const h = {
    tg, st, fk, reqs, resumes, started, chatMsgs, logs, ctx, projs, planFile, cfgFile, botFile, rulesFile,
    of: (m) => reqs.filter((r) => r.method === m),
    sends: () => reqs.filter((r) => r.method === 'sendMessage'),
    lastSend: () => h.sends().at(-1),
    answers: () => h.of('answerCallbackQuery').map((r) => r.body.text),
    bot: () => { try { return JSON.parse(readFileSync(botFile, 'utf8')); } catch { return { cards: [], threads: {}, offset: 0 }; } },
    nextId: () => uid,
    tap: (data, msg, { from = 42, chat = 42 } = {}) => {
      const u = { update_id: uid++, callback_query: { id: 'q' + uid, from: { id: from }, data, message: { message_id: msg, chat: { id: chat, type: 'private' } } } };
      fk.updates.push(u);
      return u;
    },
    say: (text, { to, chat = 42 } = {}) => {
      const message = { message_id: mid++, chat: { id: chat, type: 'private' }, from: { id: chat }, text, ...(to != null ? { reply_to_message: { message_id: to } } : {}) };
      const u = { update_id: uid++, message };
      fk.updates.push(u);
      return message;
    },
    /** Sends the run card of `slug` and waits for its record (when it has buttons). Gives `{ body, msg }`. */
    runCard: async (slug = SLUG, proj = projs['shop-api']) => {
      const n = h.sends().length;
      tg.onEvents(proj, [blocked(slug)]);
      await until(() => h.sends().length > n);
      const s = h.sends()[n];
      if (s.body.reply_markup && st.lock) await until(() => h.bot().cards.some((c) => c.msg === s.id));
      return { body: s.body, msg: s.id };
    },
    close: async () => {
      for (const d of [fk.updatesHold, fk.sendHold, fk.editHold]) d?.release();
      st.lock = false;
      await sleep(50);
      delete process.env.DASH_TELEGRAM_API;
      delete process.env.DASH_TELEGRAM_POLL_MS;
      fake.closeAllConnections?.();
      fake.close();
      rmSync(central, { recursive: true, force: true });
    },
  };
  return h;
}

/** Runs `fn` while console.log lines are kept in `lines`. */
const capture = async (lines, fn) => {
  const orig = console.log;
  console.log = (...a) => { lines.push(a.join(' ')); };
  try { return await fn(); } finally { console.log = orig; }
};

test('(a) the poll reads only while this dashboard holds the watcher lock, and its loop ends when the lock goes', async () => {
  const h = await harness();
  try {
    h.st.lock = false;
    await h.tg.onTick([]);
    assert.deepEqual(await h.tg.pollOnce(), { wait: 0 });
    await sleep(100);
    assert.equal(h.of('getUpdates').length, 0, 'no read without the lock');
    h.st.lock = true;
    await h.tg.pollOnce();
    assert.equal(h.of('getUpdates').length, 1);
    assert.deepEqual(h.of('getUpdates')[0].body, { offset: 0, timeout: 0, allowed_updates: ['message', 'callback_query'] });
    // the loop of onTick() reads again, and stops when the lock goes
    await h.tg.onTick([]);
    await until(() => h.of('getUpdates').length >= 2);
    h.st.lock = false;
    await sleep(1300);
    const n = h.of('getUpdates').length;
    await sleep(2000);
    assert.equal(h.of('getUpdates').length, n, 'no new read within 2 s after the lock went');
  } finally { await h.close(); }
});

test('(b, c, g, i) a run card has Resume and Status; Resume acts once; a reply names the plan; Status sends the status card', async () => {
  const h = await harness();
  try {
    // (b)
    const card = await h.runCard();
    assert.deepEqual(keys(card.body), ['Resume', 'Status']);
    for (const b of card.body.reply_markup.inline_keyboard[0]) assert.match(b.callback_data, /^b:[0-9a-f]{12}$/);
    const rec = h.bot().cards.find((c) => c.msg === card.msg);
    assert.equal(card.msg, 500);
    assert.deepEqual({ kind: rec.kind, project: rec.project, group: rec.group, slug: rec.slug }, { kind: 'run', project: 'shop-api', group: 'shop', slug: SLUG });
    const solo = await h.runCard('20261215-101010-0420-solo', h.projs['solo-api']);
    assert.deepEqual(keys(solo.body), ['Resume'], 'a project with no group has no Status');

    // (c) Resume
    h.tap(dataOf(card.body, 'Resume'), card.msg);
    await h.tg.pollOnce();
    assert.deepEqual(h.resumes, [{ proj: 'shop-api', slug: SLUG, mode: undefined }]);
    assert.deepEqual(h.answers(), ['Resume started']);
    const edit = h.of('editMessageReplyMarkup')[0].body;
    assert.equal(edit.chat_id, 42);
    assert.equal(edit.message_id, card.msg);
    assert.deepEqual(edit.reply_markup.inline_keyboard[0].map((b) => b.text), ['Status']);
    assert.equal(h.lastSend().body.text, html('Resume 0413-export: Resume started'));
    assert.equal(h.lastSend().body.reply_parameters.message_id, card.msg);
    // the same data again: nothing starts
    h.tap(dataOf(card.body, 'Resume'), card.msg);
    await h.tg.pollOnce();
    assert.equal(h.resumes.length, 1);
    assert.equal(h.answers().at(-1), OLD);

    // (g) a reply to the run card goes to the conductor with the plan name (2A)
    const m = h.say('The API is up again', { to: card.msg });
    await h.tg.pollOnce();
    assert.deepEqual(h.chatMsgs, [{ proj: { name: 'group:shop' }, slug: 'conductor', b: { text: 'About the plan shop-api/' + SLUG + ': The API is up again' } }]);
    assert.equal(h.lastSend().body.text, html('Sent to the shop conductor.'));
    assert.equal(h.lastSend().body.reply_parameters.message_id, m.message_id);

    // (i) the Status button sends the status card of shop as a reply to the card
    h.tap(dataOf(card.body, 'Status'), card.msg);
    await h.tg.pollOnce();
    assert.equal(h.answers().at(-1), '');
    assert.match(h.lastSend().body.text, /^<b>shop · status<\/b>/);
    assert.equal(h.lastSend().body.reply_parameters.message_id, card.msg);
  } finally { await h.close(); }
});

test('(d, u) the Resume button refuses with the texts of the dashboard, and before() checks again inside the lock', async () => {
  const h = await harness();
  try {
    const tapResume = async () => {
      const card = await h.runCard();
      h.tap(dataOf(card.body, 'Resume'), card.msg);
      await h.tg.pollOnce();
      return h.answers().at(-1);
    };
    h.st.resume = { busy: 'live' };
    assert.equal(await tapResume(), 'the run is live');
    h.st.resume = { busy: 'pr-update' };
    assert.equal(await tapResume(), 'a PR update of this plan runs now');
    h.st.resume = { ok: true };
    const calls = h.resumes.length;
    h.st.run = null;
    assert.equal(await tapResume(), 'The plan has no run to resume.');
    h.st.run = { outcome: 'needs-you', status: 'PR OPEN — https://github.test/pr/88' };
    assert.equal(await tapResume(), 'The run is done: nothing to resume.');
    h.st.run = { outcome: 'failed' };
    rmSync(h.planFile);
    assert.equal(await tapResume(), 'The plan is gone.');
    writeFileSync(h.planFile, '# Export\n');
    h.ctx.chats.set('shop-api/' + SLUG, { busy: true });
    assert.equal(await tapResume(), 'The plan\'s chat is working: try again later.');
    h.ctx.chats.clear();
    h.st.meta = { [SLUG]: { hold: true } };
    assert.equal(await tapResume(), 'Held by you: press ▶ Release first.');
    h.st.meta = {};
    h.st.quota = { reason: '85% of the 5-hour limit' };
    assert.equal(await tapResume(), 'The Claude usage hold is on: 85% of the 5-hour limit.');
    h.st.quota = null;
    assert.equal(h.resumes.length, calls, 'no resumeRun for a refusal before the lock');

    // (u) before(): inside the lock the checks run again
    h.st.beforeHook = () => { h.st.meta = { [SLUG]: { hold: true } }; };
    assert.equal(await tapResume(), 'Held by you: press ▶ Release first.');
    h.st.meta = {};
    h.st.beforeHook = () => { h.st.lock = false; };
    assert.equal(await tapResume(), 'The dashboard lost the watcher lock.');
    h.st.lock = true;
    h.st.beforeHook = () => { h.st.quota = { reason: 'the weekly limit' }; };
    assert.equal(await tapResume(), 'The Claude usage hold is on: the weekly limit.');
    h.st.quota = null;
    h.st.beforeHook = null;
    assert.equal(h.started.length, 0, 'nothing started');
    assert.equal(h.resumes.length, calls + 3);
    h.st.run = { outcome: 'needs-you', status: 'NEEDS DECISION — 2 questions' };
    assert.equal(await tapResume(), 'Resume started');
    assert.deepEqual(h.started, [SLUG]);

    // a resume that throws still answers the tap, with a fixed text, and logs
    const lines = [];
    h.st.beforeHook = () => { throw new Error('broken read token=sk-test-0000'); };
    const answer = await capture(lines, tapResume);
    h.st.beforeHook = null;
    assert.equal(answer, 'The resume failed. See server.log.');
    assert.ok(lines.some((l) => l.startsWith('telegram: resume failed (broken read token=[redacted]')), lines.join('\n'));
  } finally { await h.close(); }
});

test('(e, m) an update of another chat does nothing, and an update below the saved offset is not handled again', async () => {
  const h = await harness();
  try {
    const card = await h.runCard();
    const n = h.sends().length;
    h.tap(dataOf(card.body, 'Resume'), card.msg, { from: 7 });
    h.say('/status shop', { chat: 7 });
    await h.tg.pollOnce();
    assert.equal(h.resumes.length, 0);
    assert.equal(h.sends().length, n);
    assert.equal(h.of('answerCallbackQuery').length, 0);
    assert.equal(h.bot().offset, h.nextId(), 'the offset is the last update_id + 1');
    // (m) the fake gives an old update again: it is skipped
    h.fk.updates.length = 0;
    h.fk.raw.push({ update_id: 1, message: { message_id: 950, chat: { id: 42, type: 'private' }, from: { id: 42 }, text: '/help' } });
    await h.tg.pollOnce();
    assert.equal(h.sends().length, n);
  } finally { await h.close(); }
});

test('(f, h, j) a reply to a conductor card reaches the conductor, and its next card is in the thread', async () => {
  const h = await harness();
  try {
    await h.tg.onConductorAsk('shop', 'Merge #88 first?');
    const ask = h.lastSend();
    assert.deepEqual(keys(ask.body), ['Status']);
    assert.ok(!ask.body.reply_parameters);
    await until(() => h.bot().cards.some((c) => c.msg === ask.id));
    const m = h.say('yes, merge it', { to: ask.id });
    await h.tg.pollOnce();
    assert.deepEqual(h.chatMsgs, [{ proj: { name: 'group:shop' }, slug: 'conductor', b: { text: 'yes, merge it' } }]);
    assert.equal(h.lastSend().body.text, html('Sent to the shop conductor.'));
    assert.equal(h.lastSend().body.reply_parameters.message_id, m.message_id);
    await h.tg.onConductorAsk('shop', 'Thanks, merging #88.');
    const next = h.lastSend();
    assert.equal(next.body.reply_parameters.message_id, m.message_id, 'the next card is a reply in the thread');
    await h.tg.onConductorAsk('shop', 'Done.');
    assert.ok(!h.lastSend().body.reply_parameters, 'the card after it starts no thread');

    // (h) not the owner of the conductors: no message
    h.st.owns = false;
    h.say('one more', { to: ask.id });
    await h.tg.pollOnce();
    assert.equal(h.chatMsgs.length, 1);
    assert.equal(h.lastSend().body.text, html('not the owner'));
    h.st.owns = true;

    // (j) the help text: plain text, /help, a reply to a status card
    h.say('hello');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html(HELP_TEXT));
    h.say('/help');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html(HELP_TEXT));
    h.say('/status shop');
    await h.tg.pollOnce();
    const status = h.lastSend();
    await until(() => h.bot().cards.some((c) => c.msg === status.id));
    h.say('what about it', { to: status.id });
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html(HELP_TEXT));
    assert.equal(h.chatMsgs.length, 1, 'a status reply goes to no conductor');
  } finally { await h.close(); }
});

test('(i) /status gives the ledger lines of a group, the groups, or the group list', async () => {
  const h = await harness();
  try {
    const m = h.say('/status shop');
    await h.tg.pollOnce();
    const s = h.lastSend().body;
    assert.match(s.text, /^<b>shop · status<\/b>/);
    assert.ok(s.text.includes('<b>group shop:</b> shop-api'), s.text);
    assert.ok(s.text.includes('http://127.0.0.1:4898/open?checklist=shop'), s.text);
    assert.ok(!s.reply_markup, 'a status card has no buttons');
    assert.equal(s.reply_parameters.message_id, m.message_id);
    assert.deepEqual(h.st.ledgerOpts, [{ file: false }], 'the status lines have no ledger file');
    h.say('/status nope');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html('No group nope. Groups: blog, shop.'));
    h.say('/status');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html('Send /status <group>. Groups: blog, shop.'));
    // the state of the group cannot be built
    h.st.ledgerFailed = true;
    h.say('/status shop');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html('The state cannot be built now. See server.log.'));
    h.st.ledgerFailed = false;
    // one group: /status with no group gives its status card
    delete h.projs['blog-api'].group;
    h.say('/status');
    await h.tg.pollOnce();
    assert.match(h.lastSend().body.text, /^<b>shop · status<\/b>/);
    // no group at all
    delete h.projs['shop-api'].group;
    h.say('/status');
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html('No project has a group.'));
  } finally { await h.close(); }
});

test('replies to unknown, note and ungrouped run cards give help and never reach a conductor', async () => {
  const h = await harness();
  try {
    writeFileSync(h.botFile, JSON.stringify({ botId: '000000', chatId: '42', offset: 0, offsetAt: Date.now(), threads: {}, cards: [
      { msg: 800, at: Date.now(), kind: 'note', group: 'shop', buttons: [] },
      { msg: 801, at: Date.now(), kind: 'run', group: null, project: 'solo-api', slug: SLUG, buttons: [] },
    ] }));
    for (const to of [799, 800, 801]) {
      const m = h.say('please act', { to });
      await h.tg.pollOnce();
      assert.equal(h.lastSend().body.text, html(HELP_TEXT));
      assert.equal(h.lastSend().body.reply_parameters.message_id, m.message_id);
      assert.equal(h.chatMsgs.length, 0);
    }
  } finally { await h.close(); }
});

test('a refused conductor message gives its output and starts no thread; a tap with foreign data gets the old-button toast', async () => {
  const h = await harness();
  try {
    await h.tg.onConductorAsk('shop', 'Merge #88 first?');
    const ask = h.lastSend();
    await until(() => h.bot().cards.some((c) => c.msg === ask.id));
    h.st.chatResult = { ok: false, output: 'the chat is closed' };
    const m = h.say('yes, merge it', { to: ask.id });
    await h.tg.pollOnce();
    assert.equal(h.chatMsgs.length, 1);
    assert.equal(h.lastSend().body.text, html('the chat is closed'));
    assert.equal(h.lastSend().body.reply_parameters.message_id, m.message_id);
    assert.ok(!h.sends().some((s) => s.body.text === html('Sent to the shop conductor.')), 'no Sent to');
    assert.deepEqual(h.bot().threads, {}, 'no thread');
    h.st.chatResult = null;
    h.say('again', { to: ask.id });
    await h.tg.pollOnce();
    assert.equal(h.lastSend().body.text, html('The conductor did not take the message.'));
    // a button of another bot or an old format
    const n = h.sends().length;
    h.tap('resume:shop-api', ask.id);
    await h.tg.pollOnce();
    assert.deepEqual(h.answers(), [OLD]);
    assert.equal(h.sends().length, n);
    assert.equal(h.resumes.length, 0);
  } finally { await h.close(); }
});

test('(k) a lost lock stops the batch: after the read, between two updates, and while setButtons() waits', async () => {
  const h = await harness();
  try {
    const card = await h.runCard();
    const resume = dataOf(card.body, 'Resume');
    const offset0 = h.bot().offset || 0;
    h.fk.updatesHold = deferred();
    h.tap(resume, card.msg);
    const p = h.tg.pollOnce();
    await until(() => h.of('getUpdates').length === 1);
    h.st.lock = false;
    h.fk.updatesHold.release();
    h.fk.updatesHold = null;
    await p;
    assert.equal(h.resumes.length, 0);
    assert.equal(h.bot().offset || 0, offset0, 'no offset saved');
    h.st.lock = true;

    // two updates: the help note's send loses the lock, so the Resume press is not handled
    h.fk.updates.length = 0;
    const help = h.say('/help');
    const press = h.tap(resume, card.msg);
    h.fk.onSend = (b) => { if (b.text === html(HELP_TEXT)) h.st.lock = false; };
    await h.tg.pollOnce();
    h.fk.onSend = null;
    assert.equal(h.resumes.length, 0);
    assert.equal(h.bot().offset, press.update_id, 'only the first update is saved');
    assert.ok(help);
    h.st.lock = true;

    // the lock goes while setButtons() waits for its answer
    h.fk.updates.length = 0;
    h.fk.editHold = deferred();
    h.tap(resume, card.msg);
    const q = h.tg.pollOnce();
    await until(() => h.of('editMessageReplyMarkup').length === 1);
    h.st.lock = false;
    h.fk.editHold.release();
    h.fk.editHold = null;
    await q;
    assert.equal(h.resumes.length, 0);
  } finally { await h.close(); }
});

test('(l) a button of a card older than 7 days does nothing', async () => {
  const h = await harness();
  try {
    writeFileSync(h.botFile, JSON.stringify({ botId: '000000', offset: 0, offsetAt: Date.now(), threads: {},
      cards: [{ msg: 400, at: Date.now() - 8 * 24 * 3600000, kind: 'run', group: 'shop', project: 'shop-api', slug: SLUG, buttons: [{ t: 'aaaaaaaaaaaa', a: 'resume' }] }] }));
    h.tap('b:aaaaaaaaaaaa', 400);
    await h.tg.pollOnce();
    assert.equal(h.resumes.length, 0);
    assert.deepEqual(h.answers(), [OLD]);
  } finally { await h.close(); }
});

test('(n) a held run card that onTick() releases carries its buttons; a held entry with no slug has Status only', async () => {
  const h = await harness();
  try {
    h.st.live = true;
    h.tg.onEvents(h.projs['shop-api'], [blocked(SLUG)]);
    await sleep(100);
    assert.equal(h.sends().length, 0, 'the run card waits for the conductor');
    const f = JSON.parse(readFileSync(h.rulesFile, 'utf8'));
    f.state.held.push({ id: 'old1', at: Date.now(), project: 'shop-api', group: 'shop', text: 'shop · run failed · 20261215-101010-0399-old', link: 'http://127.0.0.1:4898/open' });
    writeFileSync(h.rulesFile, JSON.stringify(f));
    process.env.DASH_TELEGRAM_HOLD_MS = '0';
    // the first lock check (the poll) says no: no loop starts; the sends see the lock
    h.st.lockSeq = [false];
    await h.tg.onTick([]);
    await until(() => h.sends().length === 2);
    const bySlug = (s) => h.sends().find((x) => x.body.text.includes(s)).body;
    assert.deepEqual(keys(bySlug(SLUG)), ['Resume', 'Status']);
    assert.deepEqual(keys(bySlug('0399-old')), ['Status']);
    await sleep(100);
    assert.equal(h.of('getUpdates').length, 0);
    // a reply to the card with no slug names only the project
    const old = h.bot().cards.find((x) => x.kind === 'run' && x.slug === null);
    assert.ok(old && old.msg != null, 'the card with no slug is recorded');
    h.say('Skip it', { to: old.msg });
    await h.tg.pollOnce();
    assert.deepEqual(h.chatMsgs.at(-1), { proj: { name: 'group:shop' }, slug: 'conductor', b: { text: 'About the project shop-api: Skip it' } });
  } finally { delete process.env.DASH_TELEGRAM_HOLD_MS; await h.close(); }
});

test('(o) the status card, the note and the toast hold no secret', async () => {
  const h = await harness();
  try {
    h.st.ledgerText = 'group shop: shop-api token=sk-test-0000 https://x.test/a?key=1';
    h.say('/status shop');
    await h.tg.pollOnce();
    const s = h.lastSend().body.text;
    assert.ok(s.includes('token=[redacted]'), s);
    assert.doesNotMatch(s, /sk-test-0000|key=1/);
    h.st.resume = { busy: 'stop', output: 'failed: token=sk-test-0000' };
    const card = await h.runCard();
    h.tap(dataOf(card.body, 'Resume'), card.msg);
    await h.tg.pollOnce();
    assert.equal(h.answers().at(-1), 'failed: token=[redacted]');
    assert.ok(h.lastSend().body.text.includes('token=[redacted]'));
    assert.doesNotMatch(h.lastSend().body.text, /sk-test-0000/);
  } finally { await h.close(); }
});

test('(p) a failed store write: pollOnce() rejects, the loop logs and goes on, and a failed card record keeps the send', async () => {
  const h = await harness();
  const lines = [];
  let unhandled = 0;
  const onUnhandled = () => { unhandled++; };
  process.on('unhandledRejection', onUnhandled);
  try {
    await capture(lines, async () => {
      h.say('/help');
      h.st.failWrite = () => true;
      await assert.rejects(h.tg.pollOnce(), /disk full/);
      assert.equal(h.sends().length, 0);
      h.st.failWrite = () => true;
      h.tg.pollTick();
      await until(() => lines.some((l) => l.startsWith('telegram: poll failed')));
      // the next pass (after 5 s) reads the update again and handles it
      await until(() => h.sends().some((s) => s.body.text === html(HELP_TEXT)), 9000);
      h.st.lock = false;
      await sleep(1200);
      h.st.lock = true;
      // the record of a card with buttons (msg null) fails: the card still goes out
      const n = h.sends().length;
      h.st.failWrite = (o) => (o.cards || []).some((c) => c.msg === null);
      await h.tg.onConductorAsk('shop', 'Merge #88 first?');
      assert.equal(h.sends().length, n + 1);
      assert.ok(lines.some((l) => l.startsWith('telegram: card record failed (disk full)')), lines.join('\n'));
    });
    assert.equal(unhandled, 0);
  } finally { process.off('unhandledRejection', onUnhandled); await h.close(); }
});

test('(q) the quota card and the idle card go out through sendCard() with no buttons', async () => {
  const h = await harness();
  try {
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r2', kind: 'quota', at: [80, 90] }, { id: 'r5', kind: 'idle', minutes: 15 }],
      state: { idle: { since: Date.now() - 20 * 60000, sent: false } } }));
    h.st.windows = [{ name: 'five_hour', pct: 85, resetsAt: Date.now() + 3600000 }];
    h.st.lockSeq = [false];
    await h.tg.onTick([]);
    await until(() => h.sends().length === 2);
    const texts = h.sends().map((s) => s.body.text);
    assert.ok(texts.some((t) => /^<b>Claude 5-hour usage 85%/.test(t)), texts.join('|'));
    assert.ok(texts.includes(html('Nothing has run for 15 minutes. No plan is running in any project.')), texts.join('|'));
    assert.ok(h.sends().every((s) => !s.body.reply_markup));
    await until(() => h.bot().cards.length === 2);
    assert.deepEqual(h.bot().cards.map((c) => c.kind), ['note', 'note']);
  } finally { await h.close(); }
});

test('(r) a refused read waits by its HTTP status', async () => {
  const h = await harness();
  try {
    h.fk.updatesStatus = 401;
    assert.deepEqual(await h.tg.pollOnce(), { wait: 300000 });
    h.fk.updatesStatus = 409;
    assert.deepEqual(await h.tg.pollOnce(), { wait: 30000 });
    h.fk.updatesStatus = 500;
    assert.deepEqual(await h.tg.pollOnce(), { wait: 5000 });
  } finally { await h.close(); }
});

test('(s) the offset of another bot or older than 24 hours reads from 0; a new setup during the read handles nothing', async () => {
  const h = await harness();
  try {
    const store = (o) => writeFileSync(h.botFile, JSON.stringify({ cards: [], threads: {}, ...o }));
    store({ botId: '999999', offset: 50, offsetAt: Date.now() });
    const u1 = h.say('/help');
    await h.tg.pollOnce();
    assert.equal(h.of('getUpdates').at(-1).body.offset, 0);
    assert.equal(h.sends().length, 1, 'the update below the old offset is handled');
    assert.equal(h.bot().botId, '000000');
    assert.ok(u1);
    h.fk.updates.length = 0;
    store({ botId: '000000', offset: 50, offsetAt: Date.now() - 25 * 3600000 });
    h.say('/help');
    await h.tg.pollOnce();
    assert.equal(h.of('getUpdates').at(-1).body.offset, 0);
    assert.equal(h.sends().length, 2);
    // the owner runs the setup again during the read
    h.fk.updates.length = 0;
    const offset = h.bot().offset;
    h.fk.updatesHold = deferred();
    h.say('/help');
    const p = h.tg.pollOnce();
    await until(() => h.of('getUpdates').length === 3);
    writeFileSync(h.cfgFile, JSON.stringify({ token: '111111:test-token-1111', chatId: 42 }));
    h.fk.updatesHold.release();
    h.fk.updatesHold = null;
    await p;
    assert.equal(h.sends().length, 2);
    assert.equal(h.bot().offset, offset);
  } finally { await h.close(); }
});

test('(t) a tap before the card send answers finds its button; a refused send removes the record', async () => {
  const h = await harness();
  try {
    h.fk.sendHold = deferred();
    h.tg.onEvents(h.projs['shop-api'], [blocked(SLUG)]);
    await until(() => h.sends().length === 1);
    const card = h.sends()[0];
    assert.equal(h.bot().cards[0].msg, null, 'recorded before the send');
    h.tap(dataOf(card.body, 'Resume'), card.id);
    const p = h.tg.pollOnce();
    await until(() => h.resumes.length === 1);
    h.fk.sendHold.release();
    h.fk.sendHold = null;
    await p;
    await until(() => h.bot().cards[0].msg === card.id);
    assert.equal(h.resumes.length, 1);
    assert.ok(h.bot().cards[0].buttons.find((b) => b.a === 'resume').used, 'the used mark stays');
    // a refused send removes its record
    h.fk.refuseSend = true;
    const n = h.sends().length;
    h.tg.onEvents(h.projs['shop-api'], [blocked('20261215-101010-0414-y')]);
    await until(() => h.sends().length > n);
    await sleep(200);
    assert.ok(!h.bot().cards.some((c) => c.slug === '20261215-101010-0414-y'));
  } finally { await h.close(); }
});

test('(w) a card whose send ended after the lock moved (msg null) is found by a reply, and a tap gives it its message id', async () => {
  const h = await harness();
  try {
    // the lock holds at the start of sendCard() and is gone after the send: the record keeps msg null
    h.st.lockSeq = [true, false];
    h.tg.onEvents(h.projs['shop-api'], [blocked(SLUG)]);
    await until(() => h.sends().length === 1);
    await sleep(200);
    const card = h.sends()[0];
    assert.equal(h.bot().cards[0].msg, null, 'no record write without the lock');
    // the reply carries the keyboard of the card it answers
    const m = h.say('merge it', { to: card.id });
    m.reply_to_message.reply_markup = card.body.reply_markup;
    await h.tg.pollOnce();
    assert.equal(h.chatMsgs.length, 1, 'the reply reaches the conductor');
    assert.equal(h.chatMsgs[0].b.text, 'About the plan shop-api/' + SLUG + ': merge it');
    // a tap on the card fills in its message id
    h.tap(dataOf(card.body, 'Status'), card.id);
    await h.tg.pollOnce();
    assert.equal(h.bot().cards[0].msg, card.id);
  } finally { await h.close(); }
});

test('(v) the store follows the bot and the chat of telegram.json, and a new setup during a batch stops it', async () => {
  const h = await harness();
  try {
    // a new bot: a card sent before its first update keeps its button
    writeFileSync(h.botFile, JSON.stringify({ botId: '999999', chatId: '42', offset: 50, offsetAt: Date.now(), cards: [], threads: {} }));
    const card = await h.runCard();
    h.tap(dataOf(card.body, 'Resume'), card.msg);
    await h.tg.pollOnce();
    assert.equal(h.resumes.length, 1, 'the new card works after the first read of the new bot');
    assert.equal(h.answers().at(-1), 'Resume started');

    // a card of another chat (the same bot) never matches a reply in today's chat
    h.fk.updates.length = 0;
    writeFileSync(h.botFile, JSON.stringify({ botId: '000000', chatId: '7', offset: 0, offsetAt: Date.now(),
      cards: [{ msg: 950, at: Date.now(), kind: 'conductor', group: 'shop', buttons: [] }], threads: {} }));
    h.say('yes, merge it', { to: 950 });
    await h.tg.pollOnce();
    assert.equal(h.chatMsgs.length, 0, 'no conductor message for a card of another chat');
    assert.equal(h.lastSend().body.text, html(HELP_TEXT));

    // the setup changes while the first update of a batch is handled: the second update is not handled
    const card2 = await h.runCard('20261215-101010-0415-z');
    writeFileSync(path.join(h.projs['shop-api'].plansDir, '20261215-101010-0415-z.md'), '# Z\n');
    h.fk.updates.length = 0;
    h.say('/help');
    h.tap(dataOf(card2.body, 'Resume'), card2.msg);
    h.fk.onSend = () => { h.fk.onSend = null; writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 43 })); };
    await h.tg.pollOnce();
    assert.equal(h.resumes.length, 1, 'no resume after the setup changed');
    // the /help note of the old setup is not recorded in the store of the new setup (nothing writes for chat 43)
    assert.equal(h.bot().chatId, '42', 'no store write after the setup changed');

    // the setup changes while a resume waits: the tap gets its toast, and no note goes to the old chat
    writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 42 }));
    const card3 = await h.runCard('20261215-101010-0416-w');
    writeFileSync(path.join(h.projs['shop-api'].plansDir, '20261215-101010-0416-w.md'), '# W\n');
    h.fk.updates.length = 0;
    h.tap(dataOf(card3.body, 'Resume'), card3.msg);
    h.st.beforeHook = () => { writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 43 })); };
    const sent = h.sends().length;
    await h.tg.pollOnce();
    h.st.beforeHook = null;
    assert.equal(h.answers().at(-1), 'The Telegram setup changed.');
    assert.equal(h.sends().length, sent, 'no note to the old chat');
  } finally { await h.close(); }
});
