// Pure helpers of the conductor: the group chat that gets the watcher events of its group (server.mjs, section "conductor").
// No imports and no side effects: the server gives the data and the file API in, the tests check the result.
// Guide: docs/plans-dashboard.md, "The conductor".

/** The slug of the group chat. The chat routes take `group` and this slug. */
export const CONDUCTOR_SLUG = 'conductor';
/** The token limit of a session when conductor.json gives no good one. */
export const FRESH_AT_DEFAULT = 200000;
/** The lowest token limit that conductor.json can set. */
export const FRESH_AT_MIN = 50000;
/** The highest token limit that conductor.json can set. */
export const FRESH_AT_MAX = 1000000;
/** A session is renewed only when its context grew by at least this many tokens since its first measure. */
export const FRESH_GROWTH = 20000;
/** One message holds at most this many characters (the chat input limit is 20,000). */
export const MESSAGE_MAX = 18000;
/** After this many failed deliveries in a row, the delivery pauses. */
export const FAILS_TO_PAUSE = 3;
/** The text of the notes turn before a fresh session. */
export const SAVE_NOTES_TEXT = 'Your session ends after this turn. Save the open points, the state of each ticket and your next steps with dash note, one note per point. Do nothing else.';

const VALUE_MAX = 200;
const PROJECTS_SHOWN = 20;

/**
 * Gives the settings of one group from the raw conductor.json value `raw`: `{ on, freshAtTokens, gen }`.
 * `on` is true only for `true`. `freshAtTokens` is `raw.freshAtTokens` when it is an integer from FRESH_AT_MIN to
 * FRESH_AT_MAX, else FRESH_AT_DEFAULT. `gen` is `raw.gen` when it is a whole number of 0 or more, else 0.
 */
export function conductorSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const f = r.freshAtTokens;
  return {
    on: r.on === true,
    freshAtTokens: Number.isInteger(f) && f >= FRESH_AT_MIN && f <= FRESH_AT_MAX ? f : FRESH_AT_DEFAULT,
    gen: Number.isInteger(r.gen) && r.gen >= 0 ? r.gen : 0,
  };
}

/**
 * Tells if a session must be renewed: its context `used` is at `limit` or more, and it grew by at least
 * FRESH_GROWTH tokens since `base`, the first measure of the session (a base that is not a number counts as 0).
 */
export function needsFresh(used, limit, base) {
  return Number.isFinite(used) && used >= limit && used - (Number.isFinite(base) ? base : 0) >= FRESH_GROWTH;
}

// one value of an event line: at most VALUE_MAX characters, with no line ends
const val = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, VALUE_MAX);
// the local time HH:MM of an ISO time, or '--:--' when it is not a time
const hhmm = (at) => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '--:--';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/**
 * Gives the text of one watcher event `e` (a line of events.jsonl): its local time HH:MM and one text per event type
 * (docs/plans-dashboard.md, "Waits for and the event watcher"). Each value is cut to 200 characters and has no line ends.
 * Example: `14:00 acme-api PR #7 merged: Invoice export`.
 */
export function eventLine(e) {
  const x = e && typeof e === 'object' ? e : {};
  const p = val(x.project);
  let t;
  switch (x.type) {
    case 'pr-opened': case 'pr-closed': case 'pr-merged':
      t = p + ' PR #' + val(x.number) + ' ' + x.type.slice(3) + ': ' + val(x.title)
        + (x.type === 'pr-merged' && x.pull ? ' (pull: ' + val(x.pull) + ')' : '');
      break;
    case 'run-outcome': t = p + ' plan ' + val(x.slug) + ': ' + val(x.outcome) + ' (was ' + val(x.previous) + ')'; break;
    case 'wait-met': t = p + ' plan ' + val(x.slug) + ': Waits for met'; break;
    case 'wait-error': t = p + ' plan ' + val(x.slug) + ': Waits for error: ' + val(x.reason); break;
    case 'wait-reset': t = p + ' plan ' + val(x.slug) + ': Waits for changed, checked again'; break;
    case 'auto-launch': t = p + ' plan ' + val(x.slug) + ' started by itself (' + val(x.mode) + ')'; break;
    case 'auto-launch-failed': t = p + ' plan ' + val(x.slug) + ' did not start: ' + val(x.output); break;
    case 'submodule-behind': t = p + ' submodule ' + val(x.path) + ' is behind: pin ' + val(x.pin) + ', upstream tip ' + val(x.tip); break;
    case 'submodule-error': t = p + ' submodule ' + val(x.path) + ': ' + val(x.reason); break;
    case 'upgrade-stale': t = p + ' upgrade PR #' + val(x.number) + ' is stale: the templates or the answers changed ('
      + val(x.prHash).slice(0, 8) + ' → ' + val(x.hash).slice(0, 8) + '), start the upgrade again'; break;
    default: t = p + ' ' + val(x.type);
  }
  return hhmm(x.at) + ' ' + t;
}

const moreLine = (n) => '- … and ' + n + ' more events wait for the next message';

/**
 * Gives the message of one batch of events: `{ text, sent }`. The text is the header `Events since <HH:MM>:` and
 * one `- <eventLine>` per event, in whole lines, at most `room` characters. The first event is always in (its line
 * is cut with `…` when it is longer than the room). When events are left, the last line says how many wait.
 * `sent` is the number of events in the text. No events give `{ text: '', sent: 0 }`.
 */
export function batchText(events, { room = MESSAGE_MAX } = {}) {
  const list = Array.isArray(events) ? events : [];
  if (!list.length) return { text: '', sent: 0 };
  let text = 'Events since ' + hhmm(list[0] && list[0].at) + ':';
  let sent = 0;
  for (let i = 0; i < list.length; i++) {
    const line = '- ' + eventLine(list[i]);
    const left = list.length - i - 1;
    const tail = left ? '\n' + moreLine(left) : '';
    if (text.length + 1 + line.length + tail.length <= room) { text += '\n' + line; sent++; continue; }
    if (i === 0) {
      const fit = Math.max(1, room - text.length - 1 - tail.length - 1);
      text += '\n' + line.slice(0, fit) + '…';
      sent = 1;
    }
    break;
  }
  if (sent < list.length) text += '\n' + moreLine(list.length - sent);
  return { text, sent };
}

/**
 * Gives the intro of a new conductor session: who it is (the conductor of `group`), the group's `projects`
 * (at most 20 names, then "and <n> more"), the `dash` commands (`dashCmd` is the full command, with `--port`),
 * what it may do (read and advise, write only with dash note) and that a repeated event line is not a new event.
 */
export function introText({ group, projects, dashCmd }) {
  const names = (Array.isArray(projects) ? projects : []).map(String);
  const shown = names.slice(0, PROJECTS_SHOWN).join(', ') + (names.length > PROJECTS_SHOWN ? ' and ' + (names.length - PROJECTS_SHOWN) + ' more' : '');
  return [
    'You are the conductor of the project group ' + group + '. Its projects: ' + shown + '.',
    'The dashboard sends you the events of these projects (merged PRs, run outcomes, plans that started). You read and advise the owner.',
    'Run each dash command as: ' + dashCmd + ' <command>',
    'The commands:',
    '- ledger ' + group + ' — the checklist: tickets, plans, PRs, and ledger.md. Run it first.',
    '- events ' + group + ' [--limit n] — the last events of the group.',
    '- plan <project> <slug> — the text of one plan.',
    '- note ' + group + ' "<text>" — adds one line under ## Notes of ledger.md.',
    'You write only with dash note. You do not launch, push or merge, and you do not change a repo.',
    'An event line that you saw before is not a new event: a delivery can repeat lines.',
  ].join('\n');
}

/** Gives the JSON values of the lines of file `f`, read with `io.read` (`''` for a missing file). Bad lines are skipped. */
export function readLines(io, f) {
  const out = [];
  for (const line of String(io.read(f) || '').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

const jsonLines = (io, f) => String(io.read(f) || '').split('\n').filter((l) => {
  if (!l.trim()) return false;
  try { JSON.parse(l); return true; } catch { return false; }
});

/**
 * Moves the first `n` good lines (all when `n` is Infinity) of file `from` to file `to`: in front of the lines of `to`
 * when `front`, else after them. It writes `to` first and `from` second (or removes `from` when nothing is left),
 * so a crash between the two writes repeats lines and never loses one. Bad lines of `from` are dropped.
 * Gives the number of lines moved; it writes nothing when that is 0.
 */
export function moveLines(io, from, to, n, { front = false } = {}) {
  const src = jsonLines(io, from);
  const take = src.slice(0, n === Infinity ? src.length : Math.max(0, n));
  if (!take.length) return 0;
  const have = jsonLines(io, to);
  const all = front ? [...take, ...have] : [...have, ...take];
  io.write(to, all.join('\n') + '\n');
  const rest = src.slice(take.length);
  if (rest.length) io.write(from, rest.join('\n') + '\n');
  else io.remove(from);
  return take.length;
}

// the indexes of the `## ` heading lines of `lines`, outside ``` fences
const headings = (lines) => {
  const out = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) { fence = !fence; return; }
    if (!fence && l.startsWith('## ')) out.push(i);
  });
  return out;
};

/**
 * Tells how to add the note `line` to the ledger text `text`. When the last `## ` heading outside ``` fences is
 * `## Notes`, gives `{ append: true }` (the line goes at the end of the file). Else gives `{ append: false, text }`:
 * the line at the end of the `## Notes` section, or `## Notes` and the line added at the end when there is no such heading.
 */
export function noteEdit(text, line) {
  const t = String(text || '');
  const lines = t.split('\n');
  const hs = headings(lines);
  const isNotes = (i) => lines[i].trim() === '## Notes';
  if (hs.length && isNotes(hs.at(-1))) return { append: true };
  const at = hs.findIndex(isNotes);
  if (at < 0) return { append: false, text: t + (t && !t.endsWith('\n') ? '\n' : '') + (t ? '\n' : '') + '## Notes\n\n' + line + '\n' };
  const start = hs[at], next = hs[at + 1];
  let last = start;
  for (let i = start + 1; i < next; i++) if (lines[i].trim()) last = i;
  const out = [...lines.slice(0, last + 1), ...(last === start ? [''] : []), line, ...(lines[last + 1]?.trim() === '' ? [] : ['']), ...lines.slice(last + 1)];
  return { append: false, text: out.join('\n') };
}

/**
 * Writes `text` to file `f` only when `io.stat(f)` (`{ size, mtimeMs, ino }`) still equals `stamp`. There is no file
 * lock, so it never replaces a file it has not checked: it writes the new text to a temporary file, moves `f` aside
 * (`f.note-old`), checks the moved file, and then puts the new file in place with `io.link()`, which fails when a new
 * `f` came meanwhile. A save of another program at any of these steps is kept: the moved file goes back (or the new
 * `f` of that program stays), and the function gives false. Gives true when it wrote.
 * Example: the owner saves ledger.md in an editor while a dash note is added → the editor's file stays, 409.
 */
export function writeIfUnchanged(io, f, stamp, text) {
  const same = (file) => {
    const s = io.stat(file);
    return !!(s && stamp && s.size === stamp.size && s.mtimeMs === stamp.mtimeMs && (stamp.ino == null || s.ino === stamp.ino));
  };
  if (!same(f)) return false;
  const tmp = f + '.note-tmp', old = f + '.note-old';
  io.write(tmp, text);
  // puts the moved file back, unless a new f is there (then that save is newer and stays)
  const back = () => { try { io.link(old, f); } catch {} io.remove(old); io.remove(tmp); return false; };
  try { io.rename(f, old); } catch { io.remove(tmp); return false; }
  if (!same(old)) return back();
  try { io.link(tmp, f); } catch { io.remove(tmp); io.remove(old); return false; }
  // a write into the moved file after the first check (an editor that keeps the file open): that text wins
  if (!same(old)) { io.rename(old, f); io.remove(tmp); return false; }
  io.remove(tmp);
  io.remove(old);
  return true;
}

/**
 * Puts a ledger back that writeIfUnchanged() moved aside when the process ended between its steps: when `f` is
 * missing and `f.note-old` exists, `f.note-old` becomes `f` again. Call it before each read of the ledger.
 */
export function noteRecover(io, f) {
  if (!io.stat(f) && io.stat(f + '.note-old')) { try { io.link(f + '.note-old', f); } catch {} io.remove(f + '.note-old'); }
}

/**
 * Adds the note `line` to the ledger file `f` with `io` (read, append, write, remove, rename, stat). Gives
 * `{ code: 200 }` when the note is in the file, or `{ code: 409, error }` when another edit changed the file while
 * the note was added: then the file keeps that edit and has no note, and the caller can try again.
 */
export function addNote(io, f, line) {
  const stamp = io.stat(f);
  const old = io.read(f);
  const edit = noteEdit(old, line);
  if (edit.append) {
    io.append(f, (old && !old.endsWith('\n') ? '\n' : '') + line + '\n');
    return { code: 200 };
  }
  if (!writeIfUnchanged(io, f, stamp, edit.text)) return { code: 409, error: 'ledger changed, try again' };
  return { code: 200 };
}
