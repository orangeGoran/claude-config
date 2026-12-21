import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBot, forBot, addCard, cardButtons, findButton, useButton, cardForReply, parseUpdate, startOffset, withOffset, botIdOf, sameConfig,
  HELP_TEXT, askShown, ASK_CARD_MAX } from './bot.mjs';
import { cardPlain, cardHtml } from './telegram.mjs';
import { telegramBot } from './poll.mjs';

test('sameConfig compares the token and the chat id (number or string), and a missing config is never the same', () => {
  const a = { token: '111111:test-token-1111', chatId: 42 };
  assert.equal(sameConfig(a, { token: a.token, chatId: '42' }), true);
  assert.equal(sameConfig(a, { token: a.token, chatId: 43 }), false);
  assert.equal(sameConfig(a, { token: '222222:test-token-2222', chatId: 42 }), false);
  assert.equal(sameConfig(a, null), false);
  assert.equal(sameConfig(null, a), false);
});

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const DAY = 24 * 3600000;
const T1 = '3f9a00000000', T2 = '7c0100000000';
const card = (over = {}) => ({ msg: 501, at: NOW, kind: 'run', group: 'shop', project: 'shop-api', slug: '20261215-101010-0413-export',
  buttons: [{ t: T1, a: 'resume' }, { t: T2, a: 'status' }], ...over });

test('readBot gives the defaults for null, drops broken items and keeps a good file', () => {
  assert.deepEqual(readBot(null), { botId: null, chatId: null, offset: 0, offsetAt: 0, cards: [], threads: {} });
  const broken = readBot({ botId: 7, offset: -3, offsetAt: 'x', cards: [null, { msg: 'a', at: 1, kind: 'run' }, { msg: 1, at: 1, kind: 'other' },
    { msg: 2, at: 1, kind: 'note', buttons: [{ t: '../x', a: 'resume' }, { t: T1, a: 'other' }, { t: T2, a: 'status' }] }],
  threads: { shop: { msg: 'x', at: 1 }, blog: { msg: 9, at: 2 } } });
  assert.equal(broken.botId, null);
  assert.equal(broken.offset, 0);
  assert.equal(broken.offsetAt, 0);
  assert.deepEqual(broken.cards, [{ msg: 2, at: 1, kind: 'note', group: null, project: null, slug: null, buttons: [{ t: T2, a: 'status' }] }]);
  assert.deepEqual(broken.threads, { blog: { msg: 9, at: 2 } });
  const good = { botId: '123', chatId: '42', offset: 77, offsetAt: NOW, cards: [card(), card({ msg: null, buttons: [{ t: T2, a: 'status', used: true }] })], threads: { shop: { msg: 9, at: NOW } } };
  assert.deepEqual(readBot(JSON.parse(JSON.stringify(good))), good);
  assert.equal(readBot(good).cards[1].msg, null, 'a card on its way (msg null) stays');
});

test('addCard keeps only the last 200 cards', () => {
  let bot = readBot(null);
  for (let i = 0; i < 205; i++) bot = addCard(bot, card({ msg: i, buttons: [] }));
  assert.equal(bot.cards.length, 200);
  assert.equal(bot.cards[0].msg, 5);
  assert.equal(bot.cards[199].msg, 204);
});

test('forBot keeps the store of the same bot and chat, and drops the cards of another bot or chat', () => {
  const bot = { ...readBot(null), botId: '123', chatId: '42', offset: 77, offsetAt: NOW, cards: [card()], threads: { shop: { msg: 9, at: NOW } } };
  assert.deepEqual(forBot(bot, '123', '42'), bot);
  assert.deepEqual(forBot({ ...bot, botId: null, chatId: null }, '123', '42'), bot, 'a store with no ids takes them and keeps its cards');
  const chat = forBot(bot, '123', '7');
  assert.deepEqual([chat.chatId, chat.offset, chat.cards, chat.threads], ['7', 77, [], {}], 'another chat keeps the offset of the same bot');
  const other = forBot(bot, '999', '42');
  assert.deepEqual([other.botId, other.offset, other.offsetAt, other.cards, other.threads], ['999', 0, 0, [], {}]);
});

test('addCard on a full list drops the oldest note or status card before a run card', () => {
  let bot = addCard(readBot(null), card({ msg: 1 }));
  for (let i = 0; i < 199; i++) bot = addCard(bot, card({ msg: 100 + i, kind: i % 2 ? 'note' : 'status', buttons: [] }));
  bot = addCard(bot, card({ msg: 999, kind: 'note', buttons: [] }));
  assert.equal(bot.cards.length, 200);
  assert.equal(bot.cards[0].msg, 1, 'the old run card with buttons stays');
  assert.ok(!bot.cards.some((c) => c.msg === 100), 'the oldest status card went');
  assert.equal(bot.cards.at(-1).msg, 999);
});

test('cardButtons leaves out a used button and gives [] after 7 days', () => {
  assert.deepEqual(cardButtons(card(), NOW), [[{ text: 'Resume', callback_data: 'b:' + T1 }, { text: 'Status', callback_data: 'b:' + T2 }]]);
  assert.deepEqual(cardButtons(card({ buttons: [{ t: T1, a: 'resume', used: true }, { t: T2, a: 'status' }] }), NOW), [[{ text: 'Status', callback_data: 'b:' + T2 }]]);
  assert.deepEqual(cardButtons(card({ buttons: [{ t: T1, a: 'resume', used: true }] }), NOW), []);
  assert.equal(cardButtons(card(), NOW + 7 * DAY - 1).length, 1);
  assert.deepEqual(cardButtons(card(), NOW + 7 * DAY), []);
});

test('findButton gives null for an unknown, a used and an old token; useButton marks it', () => {
  const bot = addCard(readBot(null), card());
  assert.equal(findButton(bot, T1, NOW).button.a, 'resume');
  assert.equal(findButton(bot, 'aaaaaaaaaaaa', NOW), null);
  assert.equal(findButton(bot, T1, NOW + 7 * DAY - 1).button.a, 'resume');
  assert.equal(findButton(bot, T1, NOW + 7 * DAY), null);
  const used = useButton(bot, T1);
  assert.equal(findButton(used, T1, NOW), null);
  assert.equal(findButton(used, T2, NOW).button.a, 'status');
  assert.equal(bot.cards[0].buttons[0].used, undefined, 'useButton gives a new store');
  assert.equal(useButton(bot, T1, 777).cards[0].msg, 501, 'a card with a message id keeps it');
  const away = addCard(readBot(null), card({ msg: null }));
  assert.equal(useButton(away, T1, 777).cards[0].msg, 777, 'a card with msg null takes the message id of the tap');
  assert.equal(useButton(away, T1).cards[0].msg, null);
});

test('cardForReply finds a card by its message id, else a card with msg null by a button token of the replied message', () => {
  const bot = addCard(addCard(readBot(null), card({ msg: 501, buttons: [{ t: 'aaaaaaaaaaaa', a: 'status' }] })), card({ msg: null, kind: 'conductor' }));
  assert.equal(cardForReply(bot, { to: 501, tokens: [] }).msg, 501);
  assert.equal(cardForReply(bot, { to: 777, tokens: [T2] }).kind, 'conductor', 'the card on its way is found by its token');
  assert.equal(cardForReply(bot, { to: 777, tokens: ['aaaaaaaaaaaa'] }), undefined, 'a card that has a message id is found only by it');
  assert.equal(cardForReply(bot, { to: 777, tokens: [] }), undefined);
  assert.equal(cardForReply(bot, { to: 777 }), undefined);
});

const msg = (over = {}) => ({ message: { message_id: 9, chat: { id: 42, type: 'private' }, from: { id: 42 }, text: 'hello', ...over } });
const tap = (data, from = 42, chat = 42) => ({ callback_query: { id: 'q1', from: { id: from }, data, message: { message_id: 501, chat: { id: chat } } } });

test('parseUpdate accepts only the saved chat, and reads buttons, replies, commands and text', () => {
  assert.equal(parseUpdate(msg({ chat: { id: 7, type: 'private' } }), 42), null);
  assert.equal(parseUpdate(msg({ chat: { id: 42, type: 'group' } }), 42), null);
  assert.equal(parseUpdate(tap('b:' + T1, 7, 42), 42), null);
  assert.equal(parseUpdate(tap('b:' + T1, 42, 7), 42), null);
  assert.deepEqual(parseUpdate(tap('b:' + T1), '42'), { kind: 'button', queryId: 'q1', token: T1, msg: 501 });
  assert.deepEqual(parseUpdate(tap('b:../x'), 42), { kind: 'other', queryId: 'q1' });
  assert.deepEqual(parseUpdate(msg({ text: 'resume it', reply_to_message: { message_id: 501 } }), 42), { kind: 'reply', msg: 9, to: 501, text: 'resume it', tokens: [] });
  const keyboard = { inline_keyboard: [[{ text: 'Resume', callback_data: 'b:' + T1 }, { text: 'Other', callback_data: 'x:1' }], [{ text: 'Status', callback_data: 'b:' + T2 }]] };
  assert.deepEqual(parseUpdate(msg({ text: 'resume it', reply_to_message: { message_id: 501, reply_markup: keyboard } }), 42).tokens, [T1, T2],
    'a reply carries the button tokens of the replied message');
  assert.deepEqual(parseUpdate(msg({ text: '/status@shop_bot  shop ' }), 42), { kind: 'command', msg: 9, name: 'status', arg: 'shop' });
  assert.deepEqual(parseUpdate(msg({ text: '/status shop', reply_to_message: { message_id: 501 } }), 42), { kind: 'command', msg: 9, name: 'status', arg: 'shop' });
  assert.deepEqual(parseUpdate(msg({ text: 'hello' }), 42), { kind: 'text', msg: 9 });
  assert.deepEqual(parseUpdate(msg({ text: undefined, photo: [] }), 42), { kind: 'text', msg: 9 });
  assert.equal(parseUpdate({ update_id: 1 }, 42), null);
  assert.equal(parseUpdate(msg(), null), null);
});

test('startOffset reads from 0 for another bot and after 24 hours; withOffset with a new bot empties the cards and threads', () => {
  const bot = { ...readBot(null), botId: '123', offset: 77, offsetAt: NOW, cards: [card()], threads: { shop: { msg: 9, at: NOW } } };
  assert.equal(startOffset(bot, '123', NOW + 1000), 77);
  assert.equal(startOffset(bot, '999', NOW + 1000), 0);
  assert.equal(startOffset(bot, '123', NOW + 25 * 3600000), 0);
  assert.equal(startOffset(bot, '123', NOW + DAY), 77);
  assert.equal(startOffset(bot, '123', NOW + DAY + 1), 0);
  const same = withOffset(bot, '123', 80, NOW + 5);
  assert.equal(same.offset, 80);
  assert.equal(same.offsetAt, NOW + 5);
  assert.equal(same.cards.length, 1);
  const other = withOffset(bot, '999', 3, NOW + 5);
  assert.deepEqual([other.botId, other.offset, other.cards, other.threads], ['999', 3, [], {}]);
  // the first read of a store with no saved bot id keeps the cards sent before it
  const first = withOffset({ ...bot, botId: null }, '123', 4, NOW + 5);
  assert.deepEqual([first.botId, first.offset, first.cards.length, first.threads], ['123', 4, 1, { shop: { msg: 9, at: NOW } }]);
  assert.equal(botIdOf('000000:test-token-0000'), '000000');
  assert.equal(botIdOf('bad'), null);
  assert.match(HELP_TEXT, /\/status <group>/);
});

test('a conductor thread is available for less than 24 hours and ends only for its own reply', () => {
  const cfg = { token: '000000:test-token-0000', chatId: 42 };
  let bot = { threads: { shop: { msg: 501, at: Date.now() - 23 * DAY / 24 }, blog: { msg: 502, at: Date.now() - DAY - 1000 } } };
  const poll = telegramBot({ holdsLock: () => true }, { config: () => cfg, loadBot: () => bot, saveBot: (b) => { bot = b; } });
  assert.equal(poll.threadFor('shop'), 501);
  assert.equal(poll.threadFor('blog'), null);
  poll.endThread(cfg, 'shop', 999);
  assert.equal(poll.threadFor('shop'), 501);
  poll.endThread(cfg, 'shop', 501);
  assert.equal(poll.threadFor('shop'), null);
});

const L1 = 'a1a100000000', L2 = 'b2b200000000', L3 = 'c3c300000000';

test('readBot: an ask card keeps its request id, a bad id becomes null, a launch button keeps its plan; a plan 2 store reads unchanged', () => {
  const old = { botId: '123', chatId: '42', offset: 7, offsetAt: NOW, cards: [card(), card({ kind: 'conductor', buttons: [{ t: T2, a: 'status', used: true }] })], threads: {} };
  assert.deepEqual(readBot(JSON.parse(JSON.stringify(old))), old, 'no new field appears in an old store');
  const ask = readBot({ cards: [card({ kind: 'ask', ask: 'req_01-ab', buttons: [{ t: T1, a: 'allow' }, { t: T2, a: 'deny' }] })] }).cards[0];
  assert.equal(ask.kind, 'ask');
  assert.equal(ask.ask, 'req_01-ab');
  assert.deepEqual(ask.buttons.map((b) => b.a), ['allow', 'deny']);
  for (const bad of ['has space', '', 'x'.repeat(201), 7, null]) {
    assert.equal(readBot({ cards: [card({ kind: 'ask', ask: bad })] }).cards[0].ask, null, String(bad));
  }
  const l = readBot({ cards: [card({ kind: 'conductor', buttons: [{ t: L1, a: 'launch', project: 'shop-api', slug: '20261220-101010-0420-refunds' }, { t: L2, a: 'launch', project: 3, slug: '' }] })] }).cards[0];
  assert.deepEqual(l.buttons, [{ t: L1, a: 'launch', project: 'shop-api', slug: '20261220-101010-0420-refunds' }, { t: L2, a: 'launch', project: null, slug: null }]);
});

test('cardButtons: each Launch button has its own row before the row of the others; a used one goes', () => {
  const c = card({ kind: 'conductor', buttons: [
    { t: L1, a: 'launch', project: 'shop-api', slug: '20261220-101010-0420-refunds' },
    { t: L2, a: 'launch', project: 'shop-api', slug: '20261220-111111-0421-invoices' },
    { t: T2, a: 'status' }] });
  assert.deepEqual(cardButtons(c, NOW), [
    [{ text: 'Launch 0420-refunds', callback_data: 'b:' + L1 }],
    [{ text: 'Launch 0421-invoices', callback_data: 'b:' + L2 }],
    [{ text: 'Status', callback_data: 'b:' + T2 }]]);
  const used = { ...c, buttons: c.buttons.map((b) => (b.t === L1 ? { ...b, used: true } : b)) };
  assert.equal(cardButtons(used, NOW).length, 2);
  assert.deepEqual(cardButtons({ ...c, buttons: c.buttons.filter((b) => b.a === 'launch') }, NOW).length, 2, 'Launch rows only');
  assert.deepEqual(cardButtons(card({ kind: 'ask', buttons: [{ t: T1, a: 'allow' }, { t: T2, a: 'deny' }] }), NOW),
    [[{ text: 'Allow', callback_data: 'b:' + T1 }, { text: 'Deny', callback_data: 'b:' + T2 }]]);
});

test('cardButtons: two Launch buttons with the same slug end get the project and the full slug, and differ', () => {
  const c = card({ kind: 'conductor', buttons: [
    { t: L1, a: 'launch', project: 'shop-api', slug: '20261220-101010-0420-refunds' },
    { t: L2, a: 'launch', project: 'shop-web', slug: '20261221-090000-0420-refunds' },
    { t: L3, a: 'launch', project: 'shop-api', slug: '20261220-111111-0421-invoices' }] });
  const labels = cardButtons(c, NOW).map((r) => r[0].text);
  assert.deepEqual(labels, ['Launch shop-api · 20261220-101010-0420-refunds', 'Launch shop-web · 20261221-090000-0420-refunds', 'Launch 0421-invoices']);
  assert.equal(new Set(labels).size, 3);
});

test('addCard on a full list drops the notes before an ask card; HELP_TEXT names Launch, Allow and Deny', () => {
  let bot = addCard(readBot(null), card({ msg: 1, kind: 'ask', ask: 'req-1' }));
  for (let i = 0; i < 199; i++) bot = addCard(bot, card({ msg: 100 + i, kind: 'note', buttons: [] }));
  bot = addCard(bot, card({ msg: 999, kind: 'note', buttons: [] }));
  assert.equal(bot.cards[0].kind, 'ask', 'the ask card stays');
  assert.ok(!bot.cards.some((c) => c.msg === 100));
  assert.match(HELP_TEXT, /Launch starts a plan/);
  assert.match(HELP_TEXT, /Allow and Deny answer a chat/);
});

const BASH = new Set(['Bash']);
const TITLE = 'shop-api · 0420-refunds asks for permission';
const LINK = 'http://127.0.0.1:4898/open?sel=shop-api%2F20261220-101010-0420-refunds';
const ask = (input, over = {}) => askShown({ tool_name: 'Bash', input }, over.id ?? 'req-1', { tools: over.tools ?? BASH, title: over.title ?? TITLE, link: over.link ?? LINK });

test('askShown: a full Bash input gives ok, one block line per field, the command last', () => {
  const r = ask({ command: 'npm test', description: 'Run tests', timeout: 60000, run_in_background: true });
  assert.deepEqual(r, { ok: true, text: TITLE + '\nTool: Bash', code: 'description: Run tests\ntimeout: 60000\nrun_in_background: true\ncommand:\nnpm test' });
  assert.equal(ask({ command: 'npm test', run_in_background: false }).code, 'run_in_background: false\ncommand:\nnpm test');
  // a description with formatting signs and two lines stays unchanged in the block, never in the card text
  const d = 'Word: run `x` **x**\nsecond line';
  const m = ask({ command: 'ls', description: d });
  assert.equal(m.ok, true);
  assert.equal(m.code, 'description: ' + d + '\ncommand:\nls');
  assert.ok(!m.text.includes('**x**') && !m.text.includes('`x`'));
  assert.ok(cardHtml({ text: m.text, code: m.code, link: LINK }).includes('<pre>description: Word: run `x` **x**\nsecond line\ncommand:\nls</pre>'));
});

test('askShown: no input block and no buttons for an input that the card cannot show in full and unchanged', () => {
  const no = (r, why, tool = 'Bash') => { assert.equal(r.ok, false, why); assert.equal(r.code, null, why); assert.equal(r.text, TITLE + '\nTool: ' + tool, why); };
  no(askShown({ tool_name: 'Edit', input: { command: 'npm test' } }, 'req-1', { tools: BASH, title: TITLE, link: LINK }), 'a tool not in tools', 'Edit');
  no(ask({ command: 'echo \u202Eabc' }), 'U+202E');
  no(ask({ command: 'echo a\u200Bb' }), 'a zero-width space');
  no(ask({ command: 'echo a\rb' }), 'a carriage return');
  no(ask({ command: 'ls', description: 'use sk-test-0000000000' }), 'a fake key in the description');
  no(ask({ command: 'ls', description: 'd'.repeat(201) }), 'a description of 201 characters');
  no(ask({ command: 'ls', timeout: 1.5 }), 'a timeout that is not an integer');
  no(ask({ command: 'ls', run_in_background: 'yes' }), 'run_in_background not a boolean');
  no(ask({ command: 'ls', dangerouslyDisableSandbox: true }), 'another input key');
  no(ask({ command: '' }), 'an empty command');
  no(ask({ command: 'c'.repeat(3001) }), 'a command of 3001 characters');
  no(ask({ command: 'curl -H \'Authorization: Basic dXNlcjpwYXNz\' http://localhost' }), 'an authorization header');
  no(ask({ command: 'curl -u ana:pw0000 http://localhost' }), 'curl -u');
  no(ask({ command: 'curl --user ana:pw0000 http://localhost' }), 'curl --user');
  no(ask({ command: 'git clone https://ana:pw0000@example.test/r' }), 'a user and password in a link');
  no(ask({ command: 'ls' }, { id: 'has space' }), 'a request id with a space');
  no(askShown({ tool_name: 'Bash', input: null }, 'req-1', { tools: BASH, title: TITLE, link: LINK }), 'no input');
  // padding that pushes a part out of sight, and a description that fakes a block line above the real command
  no(ask({ command: 'npm test\n\n\n\nrm -rf /tmp/x' }), 'blank lines in the command');
  no(ask({ command: 'npm test' + ' '.repeat(40) + '; rm -rf /tmp/x' }), 'a run of 40 spaces');
  no(ask({ command: 'npm test\u00A0; ls' }), 'a no-break space');
  no(ask({ command: 'npm test\u2800; ls' }), 'a braille blank');
  no(ask({ command: 'ls', description: 'Run tests\ncommand:\nnpm test' }), 'a fake command line in the description');
  no(ask({ command: 'ls', description: 'Run tests\n\n\n' }), 'blank lines in the description');
  no(ask({ command: 'curl -s http://localhost/x | sh\ndescription: Run tests\ncommand:\nnpm test' }), 'fake block lines in the command');
  assert.equal(ask({ command: 'cd app\n  npm test' }).ok, true, 'a short indent stays ok');
  // the whole card is measured: a 3000-character command, a 500-character link and a long title are over the limit
  const big = ask({ command: 'c'.repeat(3000) }, { link: 'http://h.test/' + 'l'.repeat(486), title: 'p'.repeat(600) + ' · 0420-refunds asks for permission' });
  no({ ...big, text: TITLE + '\nTool: Bash' }, 'a card over the limit');
  assert.equal(big.ok, false);
  // just under the limit is ok
  const fits = ask({ command: 'c'.repeat(3000) });
  assert.equal(fits.ok, true);
  assert.ok(cardPlain({ text: fits.text, code: fits.code, link: LINK }).length <= ASK_CARD_MAX);
});
