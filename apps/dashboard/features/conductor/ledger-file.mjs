// Pure file helpers of the conductor's ledger and event files: read JSON lines, move lines, add a note.
// No imports and no side effects: the caller gives the file API `io` in. conductor.mjs re-exports each file helper.
// Guide: docs/plans-dashboard.md, "The conductor".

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

/** Gives the indexes of the `## ` heading lines of `lines`, outside ``` fences. Example: `['## A', '```', '## B', '```']` → `[0]`. */
export const headings = (lines) => {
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
