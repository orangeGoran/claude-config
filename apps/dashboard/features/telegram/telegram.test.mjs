import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { loadTelegram, telegramFile, telegramText, sendTelegram, findChatId } from './telegram.mjs';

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

test('telegramText gives one line per part, hides secrets in the texts but keeps the link, and short mode keeps only the title', () => {
  const parts = { title: 'shop · the conductor asks you', subtitle: 'Merge order', message: 'Use token=abc123 for PR #12?' };
  assert.equal(telegramText(parts, 'http://127.0.0.1:4898/?checklist=shop'),
    'shop · the conductor asks you\nMerge order\nUse token=[redacted] for PR #12?\nhttp://127.0.0.1:4898/?checklist=shop');
  assert.equal(telegramText(parts, 'http://x', true), 'shop · the conductor asks you');
  // a message equal to the title is not repeated
  assert.equal(telegramText({ title: 'A', subtitle: 'B', message: 'A' }, ''), 'A\nB');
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
