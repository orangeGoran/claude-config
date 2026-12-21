// Pure helpers of the Telegram bot (no I/O): the bot store telegram-bot.json, the buttons and the updates.
import { redactFull } from '../../core/watch.mjs';
import { cardPlain, cardHtml } from './telegram.mjs';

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
export const BUTTON_LABELS = { resume: 'Resume', status: 'Status', launch: 'Launch', allow: 'Allow', deny: 'Deny' };
/** The text that the bot sends for a message that it does not use. */
export const HELP_TEXT = 'Reply to a conductor card or a run card to write to the conductor of its group.\n'
  + 'Send /status <group> for the state of a group.\n'
  + 'Resume starts a stopped run again. Status sends the state of the group.\n'
  + 'Launch starts a plan, or puts it in the launch line when the watcher is on. Allow and Deny answer a chat that asks for permission.';

const CARD_KINDS = new Set(['run', 'conductor', 'status', 'note', 'ask']);
const ASK_ID_RX = /^[\w-]{1,200}$/;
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
 * dropped. The optional fields stay only when the record has them: the request id `ask` of an `ask` card (`^[\w-]{1,200}$`,
 * else null), and the plan `project` and `slug` of a `launch` button (a string, else null); a store of plan 2 reads unchanged.
 * Example: `readBot(null)` → `{ botId: null, chatId: null, offset: 0, offsetAt: 0, cards: [], threads: {} }`.
 */
export const readBot = (raw) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  const cards = (Array.isArray(r.cards) ? r.cards : []).filter((c) => c && typeof c === 'object'
    && (c.msg === null || Number.isInteger(c.msg)) && isNum(c.at) && CARD_KINDS.has(c.kind)).map((c) => ({
    msg: c.msg, at: c.at, kind: c.kind, group: strOrNull(c.group), project: strOrNull(c.project), slug: strOrNull(c.slug),
    ...(Object.hasOwn(c, 'ask') ? { ask: typeof c.ask === 'string' && ASK_ID_RX.test(c.ask) ? c.ask : null } : {}),
    buttons: (Array.isArray(c.buttons) ? c.buttons : []).filter((b) => b && typeof b.t === 'string' && TOKEN_RX.test(b.t)
      && Object.hasOwn(BUTTON_LABELS, b.a)).map((b) => ({ t: b.t, a: b.a,
      ...(Object.hasOwn(b, 'project') ? { project: strOrNull(b.project) } : {}),
      ...(Object.hasOwn(b, 'slug') ? { slug: strOrNull(b.slug) } : {}),
      ...(b.used === true ? { used: true } : {}) })),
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

// the slug of a plan without its date and time: 20261220-101010-0420-refunds → 0420-refunds
const shortSlug = (slug) => String(slug || '').replace(/^\d{8}-\d{6}-/, '');

/**
 * Gives the inline keyboard of `card` at the time `now`: one row for each `launch` button that is not used (label
 * `Launch <slug without its date and time>`; when two Launch buttons of the card would get the same label, each of them
 * gets `Launch <project> · <full slug>`), then one row of the other buttons that are not used; [] when there are none or
 * the card is BUTTON_TTL_MS old. Example: `[[{ text: 'Launch 0420-refunds', callback_data: 'b:3f9a00000000' }],
 * [{ text: 'Status', callback_data: 'b:7c0100000000' }]]`.
 */
export const cardButtons = (card, now) => {
  if (!card || now - card.at >= BUTTON_TTL_MS) return [];
  const open = (card.buttons || []).filter((b) => !b.used);
  const launch = open.filter((b) => b.a === 'launch');
  const label = (b) => 'Launch ' + shortSlug(b.slug);
  const count = new Map();
  for (const b of launch) count.set(label(b), (count.get(label(b)) || 0) + 1);
  const rows = launch.map((b) => [{ text: count.get(label(b)) > 1 ? 'Launch ' + (b.project || '') + ' · ' + (b.slug || '') : label(b), callback_data: 'b:' + b.t }]);
  const row = open.filter((b) => b.a !== 'launch').map((b) => ({ text: BUTTON_LABELS[b.a], callback_data: 'b:' + b.t }));
  return row.length ? [...rows, row] : rows;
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

/** The most characters of the whole ask card (plain text and HTML, with the link); Telegram takes 4096. */
export const ASK_CARD_MAX = 4000;
// the input keys that an ask card shows; another key gives no input block and no buttons
const ASK_KEYS = new Set(['command', 'description', 'timeout', 'run_in_background']);
// a control character other than a line feed or a tab, or a format character (U+202E, a zero-width space)
const ASK_BAD_CHAR = /(?![\n\t])\p{Cc}|\p{Cf}/u;
// a credential sign that redactFull() does not cover (fail closed: such an input is answered in the dashboard)
const ASK_SECRET = /authorization|basic |password|passwd|secret|token|api[_-]?key|private[_-]?key|(?:^|\s)-u\s*\S+:\S*|--user[\s=]+\S+:\S*|:\/\/[^\s/:@]*:[^\s/@]*@/i;
// padding that can push a part of the input out of sight: a blank line, a run of 20 or more spaces or tabs, a space
// that is not U+0020 (U+00A0, U+3000) or a blank letter (U+2800, U+3164, U+115F, U+1160, U+FFA0)
const ASK_PAD = /^[ \t]*$|[ \t]{20,}|[^\S \n\t]|[\u2800\u3164\u115F\u1160\uFFA0]/mu;
// a line of the description or the command that looks like a line of the input block (a second `command:` above the
// real one, or a `command:` inside the command that makes its first lines look like another field)
const ASK_FAKE_LABEL = /^\s*(?:description|timeout|run_in_background|command)\s*:/im;

// true when the text `s` of an input field can show on the card unchanged: 1 to `max` characters, no bad character,
// no padding, no credential sign, and redactFull() leaves it as it is
const askText = (s, max) => typeof s === 'string' && s.length >= 1 && s.length <= max
  && !ASK_BAD_CHAR.test(s) && !ASK_PAD.test(s) && !ASK_SECRET.test(s) && redactFull(s) === s;

/**
 * Decides what the Telegram card of the permission ask `request` (`{ tool_name, input }`) with the request id `id` shows.
 * Gives `{ ok, text, code }`: `text` is the card text (the `title`, then `Tool: <tool name>`), `code` the literal input
 * block or null. `ok` (the card gets Allow and Deny) only when every check passes: the tool is in `tools` (ASK_BUTTONS);
 * the input has only the keys `command`, `description`, `timeout` and `run_in_background`; the command has 1 to 3000
 * characters, the description (when there) 1 to 200; `timeout` (when there) is an integer, `run_in_background` (when
 * there) a boolean; the command and the description have no control character other than a line feed or a tab, no format
 * character, no padding (a blank line, 20 or more spaces or tabs in a row, another space character or a blank letter) and
 * no credential sign, and redactFull() leaves them unchanged; no line of the command or the description starts with a block label
 * (`command:`, `description:`, `timeout:`, `run_in_background:`); `id` matches `^[\w-]{1,200}$`; and the whole
 * card `{ text, code, link }` is at most ASK_CARD_MAX characters as plain text and as HTML. A card that is not `ok` has
 * no code block. Example: `askShown({ tool_name: 'Bash', input: { command: 'npm test' } }, 'req-1', { tools: new Set(['Bash']),
 * title: 'shop-api · 0420-refunds asks for permission', link })` → `{ ok: true, text: '… asks for permission\nTool: Bash',
 * code: 'command:\nnpm test' }`.
 */
export const askShown = (request, id, { tools, title, link } = {}) => {
  const tool = String(request?.tool_name || 'a tool').slice(0, 100);
  const text = redactFull(String(title ?? '') + '\nTool: ' + tool);
  const no = { ok: false, text, code: null };
  const input = request?.input;
  if (!tools || !tools.has(tool) || typeof id !== 'string' || !ASK_ID_RX.test(id)) return no;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return no;
  if (Object.keys(input).some((k) => !ASK_KEYS.has(k))) return no;
  if (!askText(input.command, 3000) || ASK_FAKE_LABEL.test(input.command)) return no;
  if (Object.hasOwn(input, 'description') && (!askText(input.description, 200) || ASK_FAKE_LABEL.test(input.description))) return no;
  if (Object.hasOwn(input, 'timeout') && !Number.isInteger(input.timeout)) return no;
  if (Object.hasOwn(input, 'run_in_background') && typeof input.run_in_background !== 'boolean') return no;
  const lines = [];
  if (Object.hasOwn(input, 'description')) lines.push('description: ' + input.description);
  if (Object.hasOwn(input, 'timeout')) lines.push('timeout: ' + input.timeout);
  if (Object.hasOwn(input, 'run_in_background')) lines.push('run_in_background: ' + input.run_in_background);
  lines.push('command:', input.command);
  const code = lines.join('\n');
  const card = { text, code, link };
  if (cardPlain(card).length > ASK_CARD_MAX || cardHtml(card).length > ASK_CARD_MAX) return no;
  return { ok: true, text, code };
};
