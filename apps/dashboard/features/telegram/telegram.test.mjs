import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { loadTelegram, telegramFile, sendTelegram, findChatId, cardHtml, cardPlain, CARD_TEXT_MAX, CARD_LINK_MAX,
  botCall, sendTelegramMsg, getUpdates, answerButton, setButtons } from './telegram.mjs';

const TOKEN = '000000:test-token-0000';
const fakeFetch = (reply) => {
  const calls = [];
  const fn = async (url, opts = {}) => { calls.push({ url, body: opts.body ? JSON.parse(opts.body) : null }); return reply(url); };
  return { fn, calls };
};

test('loadTelegram reads the token, the chat id and short mode; a missing, broken or token-less file gives null', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tg-'));
  try {
    const f = telegramFile(dir);
    assert.equal(loadTelegram(f), null);
    writeFileSync(f, '{ broken');
    assert.equal(loadTelegram(f), null);
    writeFileSync(f, JSON.stringify({ chatId: 42 }));
    assert.equal(loadTelegram(f), null);
    writeFileSync(f, JSON.stringify({ token: ' ' + TOKEN + ' ', chatId: 42 }));
    assert.deepEqual(loadTelegram(f), { token: TOKEN, chatId: 42, short: false });
    writeFileSync(f, JSON.stringify({ token: TOKEN, short: true }));
    assert.deepEqual(loadTelegram(f), { token: TOKEN, chatId: null, short: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('sendTelegram posts the chat id and text to sendMessage, and gives false on a refusal, an error or a missing chat id', async () => {
  process.env.DASH_TELEGRAM_API = 'http://fake.test';
  try {
    const ok = fakeFetch(() => ({ ok: true, status: 200 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'hello', { fetchFn: ok.fn }), true);
    assert.equal(ok.calls[0].url, 'http://fake.test/bot' + TOKEN + '/sendMessage');
    assert.equal(ok.calls[0].body.chat_id, 42);
    assert.equal(ok.calls[0].body.text, 'hello');

    const refused = fakeFetch(() => ({ ok: false, status: 401 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'hello', { fetchFn: refused.fn }), false);
    const thrown = { fn: async () => { throw new Error('down'); } };
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'hello', { fetchFn: thrown.fn }), false);
    const none = fakeFetch(() => ({ ok: true }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: null }, 'hello', { fetchFn: none.fn }), false);
    assert.equal(none.calls.length, 0);
  } finally { delete process.env.DASH_TELEGRAM_API; }
});

test('cardHtml escapes the text, bolds the title, the labels and **x**, shows `x` as code, and adds the Open link', () => {
  const html = cardHtml({ text: 'shop · run blocked · 0413-export\nReason: <b>& broke\nNext: run `npm test`\nURGENT: now\nsee http://x:3100 first',
    link: 'http://127.0.0.1:4898/?sel=a&b="c"' });
  assert.equal(html, '<b>shop · run blocked · 0413-export</b>\n<b>Reason:</b> &lt;b&gt;&amp; broke\n<b>Next:</b> run <code>npm test</code>\n'
    + '<b>URGENT:</b> now\nsee http://x:3100 first\n<a href="http://127.0.0.1:4898/?sel=a&amp;b=&quot;c&quot;">Open</a>');
  assert.equal(cardHtml({ text: 'shop · the conductor asks you\n**Blocked run:**\n- `a**b**c` and **x**' }),
    '<b>shop · the conductor asks you</b>\n\n<b>Blocked run:</b>\n- <code>a**b**c</code> and <b>x</b>');
  // a first line with its own tag stays as it is; a label needs a space or the line end after its colon
  assert.equal(cardHtml({ text: 'run `x` now\nCan wait:\nhttp://x:3100' }), 'run <code>x</code> now\n\n<b>Can wait:</b>\nhttp://x:3100');
});

test('cards put one empty line before each section head (a bold label, also with text after it, or a bare label), none before a plain label with text or after an empty line', () => {
  const text = 'shop · the conductor asks you\nOne run waits.\n**Merge:**\n1. web #1\n**Follow-ups, not planned:** none\n\n**Steps:**\n1. [you] Merge web #1.\nReason: x';
  assert.equal(cardHtml({ text, link: 'http://h.test/' }), '<b>shop · the conductor asks you</b>\nOne run waits.\n\n<b>Merge:</b>\n1. web #1\n\n'
    + '<b>Follow-ups, not planned:</b> none\n\n<b>Steps:</b>\n1. [you] Merge web #1.\n<b>Reason:</b> x\n<a href="http://h.test/">Open</a>');
  assert.equal(cardPlain({ text, link: 'http://h.test/' }), 'shop · the conductor asks you\nOne run waits.\n\n**Merge:**\n1. web #1\n\n'
    + '**Follow-ups, not planned:** none\n\n**Steps:**\n1. [you] Merge web #1.\nReason: x\nhttp://h.test/');
  assert.equal(cardHtml({ text: '**Merge:**\nx' }), '<b>Merge:</b>\nx', 'the first line gets no empty line');
});

test('cardPlain gives the text and the link; short mode keeps the first line and the link', () => {
  assert.equal(cardPlain({ text: 'title\nReason: x', link: 'http://h.test/?sel=a' }), 'title\nReason: x\nhttp://h.test/?sel=a');
  assert.equal(cardPlain({ text: 'title\nReason: x' }), 'title\nReason: x');
  assert.equal(cardPlain({ text: 'title\nReason: x', link: 'http://h.test/' }, { short: true }), 'title\nhttp://h.test/');
  assert.equal(cardHtml({ text: 'title\nReason: x', link: 'http://h.test/' }, { short: true }), '<b>title</b>\n<a href="http://h.test/">Open</a>');
});

test('a long card text is cut at a line break, a space or hard, never in a surrogate pair, and keeps its full link', () => {
  const link = 'http://h.test/?checklist=shop';
  const brk = 'a'.repeat(CARD_TEXT_MAX - 100) + '\n' + 'b'.repeat(5000 - CARD_TEXT_MAX + 99);
  assert.equal(brk.length, 5000);
  assert.equal(cardPlain({ text: brk, link }), 'a'.repeat(CARD_TEXT_MAX - 100) + '…\n' + link);
  assert.ok(cardHtml({ text: brk, link }).endsWith('…</b>\n<a href="' + link + '">Open</a>'));
  const space = 'a'.repeat(CARD_TEXT_MAX - 50) + ' ' + 'b'.repeat(1600);
  assert.equal(cardPlain({ text: space, link }), 'a'.repeat(CARD_TEXT_MAX - 50) + '…\n' + link);
  assert.equal(cardPlain({ text: 'x'.repeat(5000), link }), 'x'.repeat(CARD_TEXT_MAX - 1) + '…\n' + link);
  const emoji = cardPlain({ text: '😀'.repeat(3950), link });
  assert.ok(emoji.length <= 4096, String(emoji.length));
  assert.doesNotMatch(emoji, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  assert.ok(emoji.endsWith('😀…\n' + link));
  const long = 'http://h.test/' + 'l'.repeat(CARD_LINK_MAX - 14);
  assert.equal(long.length, CARD_LINK_MAX);
  const full = cardPlain({ text: 'y'.repeat(5000), link: long });
  assert.ok(full.length <= 4096 && full.endsWith('\n' + long), String(full.length));
  const tooLong = long + 'l';
  assert.equal(cardPlain({ text: 'z', link: tooLong }), 'z');
  assert.equal(cardHtml({ text: 'z', link: tooLong }), '<b>z</b>');
});

test('sendTelegram with html posts parse_mode HTML, and posts the plain text once more on HTTP 400', async () => {
  process.env.DASH_TELEGRAM_API = 'http://fake.test';
  try {
    const ok = fakeFetch(() => ({ ok: true, status: 200 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'plain', { fetchFn: ok.fn, html: '<b>html</b>' }), true);
    assert.equal(ok.calls.length, 1);
    assert.equal(ok.calls[0].body.text, '<b>html</b>');
    assert.equal(ok.calls[0].body.parse_mode, 'HTML');

    let n = 0;
    const fallback = fakeFetch(() => (n++ === 0 ? { ok: false, status: 400 } : { ok: true, status: 200 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'plain', { fetchFn: fallback.fn, html: '<b>bad' }), true);
    assert.equal(fallback.calls.length, 2);
    assert.equal(fallback.calls[1].body.text, 'plain');
    assert.ok(!('parse_mode' in fallback.calls[1].body));

    const both = fakeFetch(() => ({ ok: false, status: 400 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'plain', { fetchFn: both.fn, html: '<b>bad' }), false);
    assert.equal(both.calls.length, 2);
    // another refusal is no HTML problem: no second post
    const down = fakeFetch(() => ({ ok: false, status: 500 }));
    assert.equal(await sendTelegram({ token: TOKEN, chatId: 42 }, 'plain', { fetchFn: down.fn, html: '<b>x</b>' }), false);
    assert.equal(down.calls.length, 1);
    // no html: plain, no parse_mode
    const plain = fakeFetch(() => ({ ok: true, status: 200 }));
    await sendTelegram({ token: TOKEN, chatId: 42 }, 'hi', { fetchFn: plain.fn });
    assert.ok(!('parse_mode' in plain.calls[0].body));
  } finally { delete process.env.DASH_TELEGRAM_API; }
});

const CFG = { token: TOKEN, chatId: 42 };
const withApi = async (fn) => {
  process.env.DASH_TELEGRAM_API = 'http://fake.test';
  try { await fn(); } finally { delete process.env.DASH_TELEGRAM_API; }
};
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

test('the code field of a card goes unchanged into one <pre> block and into the plain text that sendTelegramMsg() posts', () => withApi(async () => {
  const code = 'command:\nWord: run `npm test` **x** <b> & done\nline 3\n' + 'c'.repeat(3000 - 50);
  assert.ok(code.length > 2900);
  const card = { text: 'shop-api · 0420-refunds asks for permission\nTool: Bash', code, link: 'http://h.test/open?sel=a' };
  const html = cardHtml(card), plain = cardPlain(card);
  const ok = fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 501 } }) }));
  await sendTelegramMsg(CFG, plain, { fetchFn: ok.fn, html });
  const sent = ok.calls[0].body.text;
  const pre = /<pre>([\s\S]*)<\/pre>/.exec(sent);
  assert.ok(pre, 'one <pre> block');
  assert.equal((sent.match(/<pre>/g) || []).length, 1);
  assert.equal(unescape(pre[1]), code, 'the code comes back unchanged after unescape');
  assert.ok(!pre[1].includes('<b>') && !pre[1].includes('<code>'), 'no formatting inside the block');
  assert.ok(sent.startsWith('<b>shop-api · 0420-refunds asks for permission</b>\n<b>Tool:</b> Bash\n<pre>'));
  assert.ok(sent.endsWith('</pre>\n<a href="http://h.test/open?sel=a">Open</a>'));
  // the plain fallback shows the same block unchanged
  let n = 0;
  const fb = fakeFetch(() => (n++ === 0 ? { ok: false, status: 400 } : { ok: true, status: 200 }));
  await sendTelegramMsg(CFG, plain, { fetchFn: fb.fn, html });
  assert.equal(fb.calls[1].body.text, 'shop-api · 0420-refunds asks for permission\nTool: Bash\n' + code + '\nhttp://h.test/open?sel=a');
  // the text cut never touches the code: a long text is cut, the code stays whole
  const cut = cardPlain({ text: 'x'.repeat(5000), code: 'keep\nall' });
  assert.ok(cut.endsWith('…\nkeep\nall'));
  // short mode shows no code block; a card with no code is as before
  assert.equal(cardPlain({ text: 'title\nmore', code: 'npm test' }, { short: true }), 'title');
  assert.equal(cardHtml({ text: 'title', code: 'npm test' }, { short: true }), '<b>title</b>');
  assert.equal(cardHtml({ text: 'title', code: '' }), '<b>title</b>');
}));

test('sendTelegramMsg gives the message id, and posts reply_markup and reply_parameters only when given', () => withApi(async () => {
  const ok = fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 501 } }) }));
  assert.deepEqual(await sendTelegramMsg(CFG, 'hello', { fetchFn: ok.fn }), { ok: true, messageId: 501 });
  assert.ok(!('reply_markup' in ok.calls[0].body));
  assert.ok(!('reply_parameters' in ok.calls[0].body));
  const rows = [[{ text: 'Resume', callback_data: 'b:3f9a00000000' }]];
  await sendTelegramMsg(CFG, 'hello', { fetchFn: ok.fn, buttons: rows, replyTo: 500 });
  assert.deepEqual(ok.calls[1].body.reply_markup, { inline_keyboard: rows });
  assert.deepEqual(ok.calls[1].body.reply_parameters, { message_id: 500, allow_sending_without_reply: true });
  // an empty button list and a reply id that is no number post neither
  await sendTelegramMsg(CFG, 'hello', { fetchFn: ok.fn, buttons: [], replyTo: null });
  assert.ok(!('reply_markup' in ok.calls[2].body));
  assert.ok(!('reply_parameters' in ok.calls[2].body));

  let n = 0;
  const fallback = fakeFetch(() => (n++ === 0 ? { ok: false, status: 400 } : { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 502 } }) }));
  assert.deepEqual(await sendTelegramMsg(CFG, 'plain', { fetchFn: fallback.fn, html: '<b>bad', buttons: rows, replyTo: 7 }), { ok: true, messageId: 502 });
  assert.equal(fallback.calls.length, 2);
  assert.ok(!('parse_mode' in fallback.calls[1].body));
  assert.deepEqual(fallback.calls[1].body.reply_markup, { inline_keyboard: rows });
  assert.equal(fallback.calls[1].body.reply_parameters.message_id, 7);

  const refused = fakeFetch(() => ({ ok: false, status: 403 }));
  assert.deepEqual(await sendTelegramMsg(CFG, 'hello', { fetchFn: refused.fn }), { ok: false, messageId: null });
  const none = fakeFetch(() => ({ ok: true }));
  assert.deepEqual(await sendTelegramMsg({ token: TOKEN, chatId: null }, 'hello', { fetchFn: none.fn }), { ok: false, messageId: null });
  assert.deepEqual(await sendTelegramMsg(CFG, '', { fetchFn: none.fn }), { ok: false, messageId: null });
  assert.equal(none.calls.length, 0);
  // sendTelegram keeps its true and false
  assert.equal(await sendTelegram(CFG, 'hello', { fetchFn: ok.fn }), true);
  assert.equal(await sendTelegram(CFG, 'hello', { fetchFn: refused.fn }), false);
}));

test('botCall: JSON ok false is a failure, an answer with no JSON keeps the HTTP result, a thrown error logs no token', () => withApi(async () => {
  const no = fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ ok: false, description: 'x' }) }));
  assert.equal((await botCall(CFG, 'sendMessage', {}, { fetchFn: no.fn })).ok, false);
  const plain = fakeFetch(() => ({ ok: true, status: 200 }));
  assert.deepEqual(await botCall(CFG, 'sendMessage', {}, { fetchFn: plain.fn }), { ok: true, status: 200, result: null });
  const notJson = fakeFetch(() => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } }));
  assert.deepEqual(await botCall(CFG, 'sendMessage', {}, { fetchFn: notJson.fn }), { ok: true, status: 200, result: null });
  const lines = [];
  const log = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try {
    const thrown = async (url) => { throw Object.assign(new Error('connect to ' + url), { code: 'ECONNREFUSED' }); };
    assert.equal((await botCall(CFG, 'getUpdates', {}, { fetchFn: thrown })).ok, false);
    const refused = fakeFetch(() => ({ ok: false, status: 401 }));
    await botCall(CFG, 'sendMessage', { text: 'secret body' }, { fetchFn: refused.fn });
  } finally { console.log = log; }
  assert.deepEqual(lines, ['telegram: getUpdates failed (no answer: ECONNREFUSED)', 'telegram: sendMessage failed with HTTP 401']);
  for (const l of lines) { assert.ok(!l.includes(TOKEN)); assert.ok(!l.includes('/bot')); assert.ok(!l.includes('secret body')); }
}));

test('getUpdates posts offset, timeout and allowed_updates; answerButton cuts to 200; setButtons posts the keyboard', () => withApi(async () => {
  const up = fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ ok: true, result: [{ update_id: 9 }] }) }));
  assert.deepEqual(await getUpdates(CFG, 12, { waitS: 0, fetchFn: up.fn }), { ok: true, status: 200, updates: [{ update_id: 9 }] });
  assert.equal(up.calls[0].url, 'http://fake.test/bot' + TOKEN + '/getUpdates');
  assert.deepEqual(up.calls[0].body, { offset: 12, timeout: 0, allowed_updates: ['message', 'callback_query'] });
  const empty = fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  assert.deepEqual((await getUpdates(CFG, 0, { fetchFn: empty.fn })).updates, []);

  const ans = fakeFetch(() => ({ ok: true, status: 200 }));
  await answerButton(CFG, 'q1', 'x'.repeat(300), { fetchFn: ans.fn });
  assert.ok(ans.calls[0].url.endsWith('/answerCallbackQuery'));
  assert.equal(ans.calls[0].body.callback_query_id, 'q1');
  assert.equal(ans.calls[0].body.text.length, 200);

  const set = fakeFetch(() => ({ ok: true, status: 200 }));
  const rows = [[{ text: 'Status', callback_data: 'b:7c0100000000' }]];
  await setButtons(CFG, 501, rows, { fetchFn: set.fn });
  assert.ok(set.calls[0].url.endsWith('/editMessageReplyMarkup'));
  assert.deepEqual(set.calls[0].body, { chat_id: 42, message_id: 501, reply_markup: { inline_keyboard: rows } });
}));

test('findChatId gives the last private chat of getUpdates, null with none, and throws on a refused token', async () => {
  const updates = { result: [
    { message: { chat: { id: -100, type: 'group' } } },
    { message: { chat: { id: 7, type: 'private' } } },
    { edited_message: { chat: { id: 9, type: 'private' } } },
  ] };
  assert.equal(await findChatId(TOKEN, { fetchFn: async () => ({ ok: true, json: async () => updates }) }), 9);
  assert.equal(await findChatId(TOKEN, { fetchFn: async () => ({ ok: true, json: async () => ({ result: [] }) }) }), null);
  await assert.rejects(findChatId(TOKEN, { fetchFn: async () => ({ ok: false, status: 401 }) }), /HTTP 401/);
});
