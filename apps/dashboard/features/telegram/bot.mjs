// Pure helpers of the Telegram bot (no I/O): the bot store telegram-bot.json, the buttons and the updates.

/** The file name of the bot store below the dashboard's central folder. */
export const BOT_FILE = 'telegram-bot.json';
/** The most sent cards that the store keeps (the oldest goes first). */
export const CARDS_MAX = 200;
/** A button older than this does nothing (7 days). */
export const BUTTON_TTL_MS = 7 * 24 * 3600000;
/** A thread of a group (the owner's reply) takes the conductor's next card only for this time (24 hours). */
export const THREAD_TTL_MS = 24 * 3600000;
/** The saved update offset is used only for this time (24 hours); after it, the bot reads from 0. */
export const OFFSET_TTL_MS = 24 * 3600000;
/** The label of each button action. */
export const BUTTON_LABELS = { resume: 'Resume', status: 'Status' };
/** The text that the bot sends for a message that it does not use. */
export const HELP_TEXT = 'Reply to a conductor card or a run card to write to the conductor of its group.\n'
  + 'Send /status <group> for the state of a group.\n'
  + 'Resume starts a stopped run again. Status sends the state of the group.';

const CARD_KINDS = new Set(['run', 'conductor', 'status', 'note']);
const TOKEN_RX = /^[0-9a-f]{12}$/;
const COMMAND_RX = /^\/([a-zA-Z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const strOrNull = (x) => (typeof x === 'string' && x ? x : null);

/** Gives the bot id of a bot token: the digits before `:` (not secret), or null. */
export const botIdOf = (token) => {
  const m = /^(\d+):/.exec(String(token || ''));
  return m ? m[1] : null;
};

/**
 * Gives true when the Telegram config `b` (today's telegram.json, or null) has the same token and chat as the config `a`
 * that a send or an update used. Example: `sameConfig({ token: 't', chatId: 42 }, { token: 't', chatId: '42' })` → true.
 */
export const sameConfig = (a, b) => !!a && !!b && a.token === b.token && String(a.chatId) === String(b.chatId);

/**
 * Reads the bot store from its parsed JSON `raw`: `{ botId, chatId, offset, offsetAt, cards, threads }`. A missing or broken
 * value gets its default; a card needs an integer `msg` or null (a card on its way), a number `at` and a known `kind`;
 * a button needs a 12-hex `t` and a known action `a`; a thread needs an integer `msg` and a number `at`. Bad items are
 * dropped. Example: `readBot(null)` → `{ botId: null, chatId: null, offset: 0, offsetAt: 0, cards: [], threads: {} }`.
 */
export const readBot = (raw) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  const cards = (Array.isArray(r.cards) ? r.cards : []).filter((c) => c && typeof c === 'object'
    && (c.msg === null || Number.isInteger(c.msg)) && isNum(c.at) && CARD_KINDS.has(c.kind)).map((c) => ({
    msg: c.msg, at: c.at, kind: c.kind, group: strOrNull(c.group), project: strOrNull(c.project), slug: strOrNull(c.slug),
    buttons: (Array.isArray(c.buttons) ? c.buttons : []).filter((b) => b && typeof b.t === 'string' && TOKEN_RX.test(b.t)
      && Object.hasOwn(BUTTON_LABELS, b.a)).map((b) => ({ t: b.t, a: b.a, ...(b.used === true ? { used: true } : {}) })),
  }));
  const threads = {};
  if (r.threads && typeof r.threads === 'object' && !Array.isArray(r.threads)) {
    for (const [g, t] of Object.entries(r.threads)) if (t && Number.isInteger(t.msg) && isNum(t.at)) threads[g] = { msg: t.msg, at: t.at };
  }
  return {
    botId: strOrNull(r.botId),
    chatId: strOrNull(r.chatId),
    offset: Number.isInteger(r.offset) && r.offset >= 0 ? r.offset : 0,
    offsetAt: isNum(r.offsetAt) ? r.offsetAt : 0,
    cards, threads,
  };
};

/**
 * Gives the bot store `bot` for the bot `botId` and the chat `chatId` (a string) of today's telegram.json. A store of
 * another bot or another chat drops its cards and threads (their message ids belong to the other chat); another bot also
 * reads from offset 0. A store with no saved bot id or chat id takes the given ones and keeps its cards.
 * Example: a store of bot '111' with 3 cards, read for bot '222' → `{ botId: '222', offset: 0, offsetAt: 0, cards: [], … }`.
 */
export const forBot = (bot, botId, chatId) => {
  const sameBot = bot.botId == null || bot.botId === botId;
  const sameChat = bot.chatId == null || bot.chatId === chatId;
  if (sameBot && sameChat) return { ...bot, botId, chatId };
  return { ...bot, botId, chatId, cards: [], threads: {}, ...(sameBot ? {} : { offset: 0, offsetAt: 0 }) };
};

/**
 * Gives a new bot store with `card` added; only CARDS_MAX cards stay. When the list is full, the oldest cards that take
 * no reply (`status` and `note`) go first, then the oldest of the others, so notes do not push out a run or conductor
 * card with live buttons. Example: 200 cards (199 notes, 1 old run card) + 1 note → the oldest note goes.
 */
export const addCard = (bot, card) => {
  const cards = [...bot.cards, card];
  const extra = cards.length - CARDS_MAX;
  if (extra <= 0) return { ...bot, cards };
  const drop = new Set();
  for (let i = 0; i < cards.length && drop.size < extra; i++) if (cards[i].kind === 'status' || cards[i].kind === 'note') drop.add(i);
  for (let i = 0; i < cards.length && drop.size < extra; i++) drop.add(i);
  return { ...bot, cards: cards.filter((_, i) => !drop.has(i)) };
};

/**
 * Gives the inline keyboard of `card` at the time `now`: one row of its buttons that are not used, or [] when there
 * are none or the card is BUTTON_TTL_MS old. Example: `[[{ text: 'Resume', callback_data: 'b:3f9a00000000' }]]`.
 */
export const cardButtons = (card, now) => {
  if (!card || now - card.at >= BUTTON_TTL_MS) return [];
  const row = (card.buttons || []).filter((b) => !b.used).map((b) => ({ text: BUTTON_LABELS[b.a], callback_data: 'b:' + b.t }));
  return row.length ? [row] : [];
};

/** Gives `{ card, button }` of the button `token`, or null when the token is unknown, used or BUTTON_TTL_MS old. */
export const findButton = (bot, token, now) => {
  for (const card of bot.cards) {
    const button = (card.buttons || []).find((b) => b.t === token);
    if (!button) continue;
    if (button.used || now - card.at >= BUTTON_TTL_MS) return null;
    return { card, button };
  }
  return null;
};

/**
 * Gives a new bot store with the button `token` marked `used: true`. A card with no message id yet (`msg: null`: the
 * watcher lock moved during its send) gets the message id `msg` of the tap, so a later reply to it finds it.
 */
export const useButton = (bot, token, msg) => ({
  ...bot,
  cards: bot.cards.map((c) => ((c.buttons || []).some((b) => b.t === token)
    ? { ...c, ...(c.msg == null && Number.isInteger(msg) ? { msg } : {}), buttons: c.buttons.map((b) => (b.t === token ? { ...b, used: true } : b)) } : c)),
});

/**
 * Gives the card that the reply `p` answers: the card with the message id `p.to`, else a card with no message id yet
 * (`msg: null`) that has one of the button tokens `p.tokens` of the replied message. Gives undefined when none matches.
 * Example: a card `{ msg: null, buttons: [{ t: '3f9a00000000', a: 'status' }] }` and `{ to: 7, tokens: ['3f9a00000000'] }` → that card.
 */
export const cardForReply = (bot, p) => bot.cards.find((x) => x.msg === p.to)
  ?? bot.cards.find((x) => x.msg == null && (x.buttons || []).some((b) => (p.tokens || []).includes(b.t)));

// the button tokens of the inline keyboard of a message (a reply carries the keyboard of the message it answers)
const tokensOf = (m) => {
  const rows = Array.isArray(m?.reply_markup?.inline_keyboard) ? m.reply_markup.inline_keyboard : [];
  return rows.flatMap((r) => (Array.isArray(r) ? r : []))
    .map((b) => /^b:([0-9a-f]{12})$/.exec(typeof b?.callback_data === 'string' ? b.callback_data : ''))
    .filter(Boolean).map((m2) => m2[1]);
};

/**
 * Gives the update offset to read from: 0 for another bot (`botId`) or when the saved offset is OFFSET_TTL_MS old
 * (Telegram keeps updates for 24 hours and can start its ids again lower), else the saved offset.
 */
export const startOffset = (bot, botId, now) => (bot.botId !== botId || now - bot.offsetAt > OFFSET_TTL_MS ? 0 : bot.offset);

/**
 * Gives a new bot store with `botId`, `offset` and `offsetAt: now`. Another saved bot id also empties the cards and
 * threads (their message ids belong to the old bot). A store with no saved bot id keeps them: the cards sent before the
 * first read belong to the bot of today's token.
 */
export const withOffset = (bot, botId, offset, now) => (bot.botId === botId || bot.botId == null
  ? { ...bot, botId, offset, offsetAt: now }
  : { ...bot, botId, offset, offsetAt: now, cards: [], threads: {} });

/**
 * Gives what the update `update` means, or null when it is not from the chat `chatId` (a button tap needs `from.id`
 * and `message.chat.id` equal to it; a message needs a private chat with that id):
 * `{ kind: 'button', queryId, token, msg }` for button data `b:<12 hex>`, `{ kind: 'other', queryId }` for other data,
 * `{ kind: 'command', msg, name, arg }` for `/name arg` (also as a reply), `{ kind: 'reply', msg, to, text, tokens }` for
 * another text that replies to a message (`tokens`: the button tokens of the replied message), `{ kind: 'text', msg }`
 * for any other message.
 * Example: `{ message: { message_id: 9, chat: { id: 42, type: 'private' }, text: '/status shop' } }` with chat 42 →
 * `{ kind: 'command', msg: 9, name: 'status', arg: 'shop' }`.
 */
export const parseUpdate = (update, chatId) => {
  if (!update || typeof update !== 'object' || chatId == null) return null;
  const want = String(chatId);
  const q = update.callback_query;
  if (q && typeof q === 'object') {
    if (q.from?.id == null || q.message?.chat?.id == null) return null;
    if (String(q.from.id) !== want || String(q.message.chat.id) !== want) return null;
    const data = typeof q.data === 'string' ? q.data : '';
    const m = /^b:([0-9a-f]{12})$/.exec(data);
    if (m) return { kind: 'button', queryId: q.id, token: m[1], msg: q.message.message_id };
    return { kind: 'other', queryId: q.id };
  }
  const msg = update.message;
  if (!msg || typeof msg !== 'object') return null;
  if (msg.chat?.id == null || String(msg.chat.id) !== want || msg.chat.type !== 'private') return null;
  const text = typeof msg.text === 'string' ? msg.text : null;
  if (text != null) {
    const c = COMMAND_RX.exec(text.trim());
    if (c) return { kind: 'command', msg: msg.message_id, name: c[1].toLowerCase(), arg: (c[2] || '').trim() };
    const to = msg.reply_to_message?.message_id;
    if (Number.isInteger(to)) return { kind: 'reply', msg: msg.message_id, to, text, tokens: tokensOf(msg.reply_to_message) };
  }
  return { kind: 'text', msg: msg.message_id };
};
