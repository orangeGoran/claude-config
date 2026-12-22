// The shared rules of a test worker snapshot: the limits, the check of the file list and the record format of a file
// batch. The dashboard (features/test-workers/) and the worker (snapshot.mjs) import it, so both sides use one rule.

/**
 * The largest file of a snapshot in bytes (128 MB). A record holds a whole file, and a batch answer is in memory up to
 * three times (the file, the record buffer, the gzip output), so a file of 2 GB would need that memory on both
 * computers. There is no limit on the file count or on the total size of a snapshot.
 */
export const SNAP_FILE_MAX = 128 * 1024 * 1024;
/** The raw bytes of the records of one files answer (8 MB). One file that is larger goes alone in its answer. */
export const SNAP_BATCH_MAX = 8 * 1024 * 1024;
/** The most SHA-256 values that one files request asks for. */
export const SNAP_WANT_MAX = 4096;
/** The git modes of a snapshot entry: a file, an executable file and a symlink (its content is its target text). */
export const SNAP_MODES = Object.freeze(['100644', '100755', '120000']);

const PATH_MAX = 4096;
const SUBS_MAX = 1024 * 1024;
const SHA_RE = /^[0-9a-f]{64}$/;
// the characters that macOS ignores in a file name: ".g<U+200C>it" opens ".git"
const IGNORED_RE = /[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/;

/** Tells if a value is a SHA-256 text (64 lowercase hex characters). */
export const shaOk = (s) => typeof s === 'string' && SHA_RE.test(s);

/** Tells if one part of a path is safe: not empty, not `.` or `..`, no ignored character and no spelling of `.git`. */
function partOk(part) {
  if (part === '' || part === '.' || part === '..' || IGNORED_RE.test(part)) return false;
  return part.normalize('NFC').toLowerCase().replace(/[. ]+$/, '') !== '.git';
}

/** Tells if a path is a safe relative path with `/` separators, inside the folder and outside each `.git`. */
function pathOk(p) {
  if (typeof p !== 'string' || p === '' || p.length > PATH_MAX) return false;
  // U+FFFD: a file name that was not UTF-8
  if (/[\\\0\ufffd]/.test(p)) return false;
  return p.split('/').every(partOk);
}

/**
 * Checks one list entry `[path, mode, size, sha256]`: a safe relative path, a mode of SNAP_MODES, a whole size from 0
 * to `limits.file` (default SNAP_FILE_MAX) and a SHA-256.
 * Example: `['src/a.mjs', '100644', 12, '<64 hex>']` is good; `['../a', …]` and `['.git/config', …]` are not.
 */
export function entryOk(e, limits = {}) {
  if (!Array.isArray(e) || e.length !== 4) return false;
  const [p, mode, size, sha] = e;
  return pathOk(p) && SNAP_MODES.includes(mode)
    && Number.isSafeInteger(size) && size >= 0 && size <= (limits.file ?? SNAP_FILE_MAX) && shaOk(sha);
}

/**
 * Checks a file list `{ bytes, subs, files }` and gives it with only these keys, or null. Each entry is good
 * (entryOk()), no path is there twice (compared as macOS does: NFC and lower case), no file is the parent folder of
 * another file, and `bytes` is the sum of the sizes. `subs` is the `git submodule status` text, with one more
 * line `files <sha256>` (a hash of all submodule files) in a repo with submodules, together at most 1 MB. There is no
 * limit on the count or on the sum. `limits` (`{ file }`) is a test hook.
 */
export function listOk(m, limits = {}) {
  if (!m || typeof m !== 'object' || typeof m.subs !== 'string' || Buffer.byteLength(m.subs) > SUBS_MAX || !Array.isArray(m.files)) return null;
  const paths = new Set();
  const folders = new Set();
  let sum = 0;
  for (const e of m.files) {
    if (!entryOk(e, limits)) return null;
    const key = e[0].normalize('NFC').toLowerCase();
    if (paths.has(key)) return null;
    paths.add(key);
    // a known folder has all its parents in the set
    for (let i = key.lastIndexOf('/'); i > 0; i = key.lastIndexOf('/', i - 1)) {
      const folder = key.slice(0, i);
      if (folders.has(folder)) break;
      folders.add(folder);
    }
    sum += e[2];
  }
  if (sum !== m.bytes) return null;
  for (const f of folders) if (paths.has(f)) return null;
  return { bytes: m.bytes, subs: m.subs, files: m.files };
}

/** Packs `[{ sha256, bytes }]` into one Buffer of records: `<sha256>\n<size>\n<bytes>` for each file. */
export function packRecords(items) {
  return Buffer.concat(items.flatMap(({ sha256, bytes }) => [Buffer.from(`${sha256}\n${bytes.length}\n`), bytes]));
}

/** Reads the records of packRecords(): `[{ sha256, bytes }]`, or null for a bad or cut record. It does not hash the bytes. */
export function readRecords(buf) {
  const out = [];
  let at = 0;
  while (at < buf.length) {
    const sha256 = buf.toString('latin1', at, at + 64);
    if (!shaOk(sha256) || buf[at + 64] !== 10) return null;
    const from = at + 65;
    // a size has at most 16 digits
    const head = buf.toString('latin1', from, from + 17);
    const m = /^(0|[1-9]\d*)\n/.exec(head);
    if (!m) return null;
    const start = from + m[0].length;
    const end = start + Number(m[1]);
    if (end > buf.length) return null;
    out.push({ sha256, bytes: buf.subarray(start, end) });
    at = end;
  }
  return out;
}
