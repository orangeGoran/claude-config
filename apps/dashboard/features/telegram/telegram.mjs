import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { redact } from '../../core/watch.mjs';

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

/**
 * Gives the plain text of one Telegram message: the title, then (not in short mode) the subtitle, the message and
 * the link, one per line. redact() hides secrets in the texts; the link stays whole.
 */
export const telegramText = ({ title, subtitle, message }, link, short = false) => {
  const parts = (short ? [title] : [title, subtitle, message !== title ? message : '']).map((p) => redact(String(p || '')).trim());
  // the link is the dashboard's own address (no secret); redact() would cut its query
  if (!short && link) parts.push(String(link));
  return parts.filter(Boolean).join('\n');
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

/**
 * Sends one Telegram message with the settings `cfg`. Gives true when Telegram accepted it. It never throws, and it
 * never logs the address (the address holds the token). `fetchFn` replaces request() in a test.
 */
export const sendTelegram = async (cfg, text, { fetchFn = request, timeoutMs = 10000 } = {}) => {
  if (!cfg || !cfg.token || cfg.chatId == null || !text) return false;
  try {
    const r = await fetchFn(telegramApi() + '/bot' + cfg.token + '/sendMessage', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: cfg.chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      timeoutMs,
    });
    if (!r.ok) console.log('telegram: send failed with HTTP ' + r.status);
    return r.ok;
  } catch (e) {
    // only the error code: the message of a request error can hold the address, and the address holds the token
    console.log('telegram: send failed (no answer: ' + (e?.code || e?.cause?.code || e?.name || 'unknown') + ')');
    return false;
  }
};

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
