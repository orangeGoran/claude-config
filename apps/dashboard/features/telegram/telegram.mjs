import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';

/** The Telegram Bot API base address. DASH_TELEGRAM_API replaces it (a test points it at a fake server). */
export const telegramApi = () => process.env.DASH_TELEGRAM_API || 'https://api.telegram.org';

/** Gives the path of the Telegram settings file below the dashboard's central folder. */
export const telegramFile = (central) => path.join(central, 'telegram.json');

/**
 * Reads the Telegram settings `{ token, chatId, short }` from `file`. Gives null when the file is missing, is not
 * JSON or has no token. `chatId` can be missing: the setup command finds it.
 */
export const loadTelegram = (file) => {
  let c;
  try { c = JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
  if (!c || typeof c !== 'object' || typeof c.token !== 'string' || !c.token.trim()) return null;
  return { token: c.token.trim(), chatId: c.chatId ?? null, short: c.short === true };
};

// the wait (ms) of each address family before the next one: the default 250 ms runs out while the busy dashboard
// blocks its event loop, and a network with no IPv6 route then gives ETIMEDOUT for every address
const FAMILY_WAIT_MS = 2500;

/**
 * Sends one HTTP request with node:http or node:https and gives a fetch-like answer `{ ok, status, json() }`.
 * It tries each address family for FAMILY_WAIT_MS (fetch() of a busy process gives up on IPv4 after 250 ms).
 * `opts` takes `method`, `headers`, `body` and `timeoutMs`.
 */
export const request = (url, { method = 'GET', headers = {}, body, timeoutMs = 10000 } = {}) => new Promise((resolve, reject) => {
  const u = new URL(url);
  const lib = u.protocol === 'http:' ? http : https;
  const req = lib.request(u, { method, headers, timeout: timeoutMs, autoSelectFamily: true, autoSelectFamilyAttemptTimeout: FAMILY_WAIT_MS }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { text += c; });
    res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, json: async () => JSON.parse(text) }));
  });
  req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
  req.on('error', reject);
  if (body != null) req.write(body);
  req.end();
});

/** The maximum length (UTF-16 units, as Telegram counts) of the text of a card, before its link. */
export const CARD_TEXT_MAX = 3500;
/** The maximum length of the link of a card. A longer link is not used: the card then has no Open link. */
export const CARD_LINK_MAX = 500;

const cardLink = (link) => (typeof link === 'string' && link && link.length <= CARD_LINK_MAX ? link : null);

/**
 * Gives the text of a card for Telegram: only the first line in short mode, then cut to CARD_TEXT_MAX units.
 * A cut keeps CARD_TEXT_MAX - 1 units (one less when the cut splits a surrogate pair), goes back to the last line
 * break in the last 300 units, else to the last space in the last 100 units, and adds `…`.
 */
const cardText = (text, short) => {
  let s = String(text ?? '');
  if (short) s = s.split('\n')[0];
  if (s.length <= CARD_TEXT_MAX) return s;
  let end = CARD_TEXT_MAX - 1;
  const c = s.charCodeAt(end - 1);
  if (c >= 0xd800 && c <= 0xdbff) end--;
  let cut = s.slice(0, end);
  const nl = cut.lastIndexOf('\n');
  const sp = cut.lastIndexOf(' ');
  if (nl >= 0 && nl >= end - 300) cut = cut.slice(0, nl);
  else if (sp >= 0 && sp >= end - 100) cut = cut.slice(0, sp);
  return cut + '…';
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 1 to 3 words of letters before a colon that has a space or the line end after it (Reason:, Next:, Can wait:)
const LABEL_RX = /^(\p{L}+(?: \p{L}+){0,2}:)(?=\s|$)/u;

/**
 * True when a line starts a section: it starts with a bold label (`**Merge:**`, `**Follow-ups, not planned:** …`), or it
 * is only a label (`Can wait:`). A plain label with text after it (`Reason: x`) is no section head.
 */
const isHead = (line) => /^\*\*[^*]+:\*\*/.test(line.trim()) || LABEL_RX.exec(line)?.[1] === line.trim();

/** Gives the lines of a card text with an empty line before each section head after the first line (see isHead). */
const spacedLines = (text) => text.split('\n').flatMap((line, i, all) =>
  (i > 0 && all[i - 1].trim() && isHead(line) ? ['', line] : [line]));

/** Gives the HTML of one line: `x` spans as <code>, **x** as <b> outside code spans. `tags` is true when it made a tag. */
const lineHtml = (line) => {
  let out = '', tags = false, last = 0;
  const plain = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, (_, x) => { tags = true; return '<b>' + x + '</b>'; });
  for (const m of line.matchAll(/`([^`]+)`/g)) {
    out += plain(line.slice(last, m.index)) + '<code>' + esc(m[1]) + '</code>';
    tags = true;
    last = m.index + m[0].length;
  }
  out += plain(line.slice(last));
  return { html: out, tags };
};

// the code block of a card: a non-empty string shown unchanged (never cut, never formatted), or null; short mode shows none
const cardCode = (code, short) => (!short && typeof code === 'string' && code ? code : null);

/**
 * Gives the plain text of the card `{ text, code, link }`: the cut text (see CARD_TEXT_MAX) with an empty line before
 * each section head (see isHead), then the lines of `code` unchanged (when the card has a code block), then a line break
 * and the link when the card has a link of at most CARD_LINK_MAX characters. With `short`, the text is only its first
 * line and the card shows no code block.
 */
export const cardPlain = ({ text, code, link } = {}, { short = false } = {}) => {
  const l = cardLink(link);
  const k = cardCode(code, short);
  return spacedLines(cardText(text, short)).join('\n') + (k ? '\n' + k : '') + (l ? '\n' + l : '');
};

/**
 * Gives the Telegram HTML (parse_mode HTML) of the card `{ text, code, link }`. It cuts the plain text first (as cardPlain()),
 * escapes `&`, `<`, `>` and `"`, shows `x` spans as <code> and **x** outside code spans as <b>, puts the first line in
 * <b> (when that line has no tag of its own), puts an empty line before each section head, puts the leading label of a later line (`Reason:`, `Next:`) in <b>,
 * adds `code` after the text lines as one escaped <pre> block (never cut, never formatted), and
 * adds an `Open` link when the card has a link. With `short`, the text is only its first line and the card shows no code block.
 */
export const cardHtml = ({ text, code, link } = {}, { short = false } = {}) => {
  const l = cardLink(link);
  const k = cardCode(code, short);
  const lines = spacedLines(cardText(text, short)).map((line, i) => {
    if (i === 0) {
      const { html, tags } = lineHtml(line);
      return tags || !line ? html : '<b>' + html + '</b>';
    }
    const m = LABEL_RX.exec(line);
    if (m) return '<b>' + esc(m[1]) + '</b>' + lineHtml(line.slice(m[1].length)).html;
    return lineHtml(line).html;
  });
  return lines.join('\n') + (k ? '\n<pre>' + esc(k) + '</pre>' : '') + (l ? '\n<a href="' + esc(l) + '">Open</a>' : '');
};

/**
 * Calls the Telegram Bot API method `method` with the JSON `body` and the settings `cfg`. Gives `{ ok, status, result }`:
 * `ok` is false on a refused HTTP status and on a JSON answer with `ok: false`; an answer with no JSON keeps the HTTP
 * result. `result` is the JSON `result`, or null. It never throws. A log line names only the method and the HTTP
 * status or the error code, never the address (it holds the token) and never the body.
 * Example: `botCall(cfg, 'sendMessage', { chat_id: 42, text: 'hi' })` → `{ ok: true, status: 200, result: { message_id: 501 } }`.
 */
export const botCall = async (cfg, method, body, { fetchFn = request, timeoutMs = 10000 } = {}) => {
  try {
    const r = await fetchFn(telegramApi() + '/bot' + cfg.token + '/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), timeoutMs,
    });
    let data = null;
    try { data = typeof r.json === 'function' ? await r.json() : null; } catch { data = null; }
    const ok = !!r.ok && !(data && typeof data === 'object' && data.ok === false);
    if (!ok) console.log('telegram: ' + method + ' failed with HTTP ' + r.status);
    return { ok, status: r.status, result: data && typeof data === 'object' && 'result' in data ? data.result : null };
  } catch (e) {
    // only the error code: the message of a request error can hold the address, and the address holds the token
    console.log('telegram: ' + method + ' failed (no answer: ' + (e?.code || e?.cause?.code || e?.name || 'unknown') + ')');
    return { ok: false, status: 0, result: null };
  }
};

/**
 * Sends one Telegram message with the settings `cfg` and gives `{ ok, messageId }` (`messageId` is the message id of
 * the accepted send, else null). It never throws, and it never logs the address (the address holds the token).
 * `fetchFn` replaces request() in a test.
 * With `html` (see cardHtml()), it sends `html` with parse_mode HTML and `text` as it is; when Telegram refuses the
 * HTML (HTTP 400), it sends `text` once more with no parse_mode and gives that result. With no `html`, it sends `text`
 * cut to 4000 characters. `buttons` (rows of `{ text, callback_data }`) become the inline keyboard when a row is
 * given; `replyTo` (a message id) makes the message a reply. Both go with each send.
 */
export const sendTelegramMsg = async (cfg, text, { fetchFn = request, timeoutMs = 10000, html, buttons, replyTo } = {}) => {
  if (!cfg || !cfg.token || cfg.chatId == null || !text) return { ok: false, messageId: null };
  const extra = {};
  if (Array.isArray(buttons) && buttons.length) extra.reply_markup = { inline_keyboard: buttons };
  if (typeof replyTo === 'number') extra.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  const post = (fields) => botCall(cfg, 'sendMessage', { chat_id: cfg.chatId, ...fields, ...extra, disable_web_page_preview: true }, { fetchFn, timeoutMs });
  let r;
  if (html) {
    r = await post({ text: html, parse_mode: 'HTML' });
    if (r.status === 400) {
      console.log('telegram: the HTML was refused (HTTP 400); sending the plain text');
      r = await post({ text });
    }
  } else r = await post({ text: String(text).slice(0, 4000) });
  const id = r.ok && r.result && Number.isInteger(r.result.message_id) ? r.result.message_id : null;
  return { ok: r.ok, messageId: id };
};

/**
 * Sends one Telegram message with the settings `cfg` (see sendTelegramMsg()). Gives true when Telegram accepted it.
 */
export const sendTelegram = async (cfg, text, opts = {}) => (await sendTelegramMsg(cfg, text, opts)).ok;

/**
 * Reads the next bot updates from `offset` (getUpdates, long polling): Telegram waits up to `waitS` seconds for a new
 * message or button tap. Gives `{ ok, status, updates }` (`updates` is [] when the answer has no list). Only messages
 * and button taps (callback_query) are asked for.
 */
export const getUpdates = async (cfg, offset, { waitS = 50, fetchFn = request } = {}) => {
  const r = await botCall(cfg, 'getUpdates', { offset, timeout: waitS, allowed_updates: ['message', 'callback_query'] },
    { fetchFn, timeoutMs: (waitS + 15) * 1000 });
  return { ok: r.ok, status: r.status, updates: Array.isArray(r.result) ? r.result : [] };
};

/** Answers the button tap `queryId` (answerCallbackQuery): Telegram shows `text` (at most 200 characters) as a toast. */
export const answerButton = (cfg, queryId, text, { fetchFn = request } = {}) =>
  botCall(cfg, 'answerCallbackQuery', { callback_query_id: queryId, text: String(text ?? '').slice(0, 200) }, { fetchFn });

/** Sets the buttons of the sent message `messageId` (editMessageReplyMarkup); an empty list removes them. */
export const setButtons = (cfg, messageId, buttons, { fetchFn = request } = {}) =>
  botCall(cfg, 'editMessageReplyMarkup', { chat_id: cfg.chatId, message_id: messageId, reply_markup: { inline_keyboard: buttons } }, { fetchFn });

/**
 * Gives the chat id of the last private chat that sent the bot a message (getUpdates), or null. The setup command
 * uses it after the owner pressed Start in the bot's chat.
 */
export const findChatId = async (token, { fetchFn = request } = {}) => {
  const r = await fetchFn(telegramApi() + '/bot' + token + '/getUpdates');
  if (!r.ok) throw new Error('Telegram refused the token (HTTP ' + r.status + ')');
  const body = await r.json();
  const chats = (body.result || []).map((u) => (u.message || u.edited_message || {}).chat).filter((c) => c && c.type === 'private');
  return chats.length ? chats[chats.length - 1].id : null;
};
