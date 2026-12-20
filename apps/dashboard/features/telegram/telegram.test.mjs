import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { loadTelegram, telegramFile, sendTelegram, findChatId, cardHtml, cardPlain, CARD_TEXT_MAX, CARD_LINK_MAX } from './telegram.mjs';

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
