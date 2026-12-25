// The open messages of the owner in the chat for all groups: the only texts that `dash tell` can pass to the conductors.
// Pure functions on a list of `{ n, text, images, keep, unread, sent }`: `n` names the message, `images` is its number of
// pictures, `keep` says that it stays open after the end of the turn, `unread` says that the chat maybe did not read it
// yet, and `sent` holds the groups that have it. An undefined list counts as empty. Guide: docs/plans-dashboard.md,
// "The chat for all groups".

/** The longest start of a message in a list or an answer. */
const START_MAX = 80;

/**
 * Gives the start of `text` in one line: at most 80 characters, each line end and row of white space as one space. A start
 * that is not the whole text ends with "…".
 */
export function textStart(text) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > START_MAX ? line.slice(0, START_MAX - 1) + '…' : line;
}

/**
 * Gives the new list after the owner sent `text` with `images` pictures under the number `n`. During a turn (`busy`), and
 * in the short time after a turn (`gap`) while a message is open, the message is added and stays open, because `claude`
 * can read it in this turn or in a later one. In all other cases it starts a new list. A slash command and a message with
 * no text are not kept: they leave the list as it is in the first two cases, and else make it empty.
 */
export function addOwnerText(list, { n, text, images = 0, busy = false, gap = false }) {
  const old = list || [], t = String(text ?? '').trim();
  const add = busy || (gap && old.length > 0), base = add ? old : [];
  if (!t || t.startsWith('/')) return base;
  return [...base, { n, text: t, images, keep: add, unread: add, sent: [] }];
}

/**
 * Gives the list after the end of a turn: the messages that came during a turn stay, now as read. With `background` (a
 * background task was open since the last end) none stays, because `claude` can start the next turn by itself.
 */
export function endOwnerTurn(list, { background = false } = {}) {
  return background ? [] : (list || []).filter((m) => m.keep).map((m) => ({ ...m, unread: false }));
}

/**
 * Gives the message to pass on as `{ message }`, or `{ error }`. With no number `n`, only a single message that the chat
 * read is clear; else the error lists the number and the start of each open message.
 */
export function pickOwnerText(list, n) {
  const open = list || [];
  if (!open.length) return { error: 'No message of the owner is open in this turn. Ask the owner to send the message again.' };
  const lines = open.map((m) => m.n + ': "' + textStart(m.text) + '"').join('\n');
  if (n === undefined) {
    if (open.length === 1 && !open[0].unread) return { message: open[0] };
    return { error: 'Nothing was sent. Say which message you mean with --message <n>. The open messages:\n' + lines };
  }
  const message = open.find((m) => m.n === n);
  return message ? { message } : { error: 'Nothing was sent. No open message has the number ' + n + '. The open messages:\n' + lines };
}
