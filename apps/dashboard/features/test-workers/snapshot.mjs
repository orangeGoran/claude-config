// The dashboard side of a test worker snapshot: it lists and hashes the files of a run folder, packs the files that a
// worker asks for, and keeps one list per wrapper run. It keeps no file contents, only the hash of each unchanged file:
// the contents that a worker gets are always read from the run folder.
// Guide: docs/plans-dashboard.md, "Test workers".
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { listOk, packRecords, SNAP_BATCH_MAX, SNAP_FILE_MAX } from '../../../test-worker/snapshot-format.mjs';

const gzip = promisify(zlib.gzip);
const HASH_SLICE = 8 * 1024 * 1024;
// how many run folders keep the hashes of their files (makeSnaps())
const HASH_ROOTS = 16;
// a file that changed less than this before its read is not kept: a second write can have the same time stamp
const HASH_SETTLED_MS = 2000;
const OPEN_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/**
 * Tells if the real path of the parent folder of `rel` is the real root plus that folder (no symlink on the way out).
 * The part below the root can have another letter case: on a disk that ignores the case, git keeps `Src/a.mjs` after the
 * folder became `src`. The root itself must be equal, so the folder is always inside it.
 */
async function parentOk(root, rel) {
  const dir = path.dirname(rel);
  // macOS can give the name in another Unicode form than git
  const real = (await fsp.realpath(root)).normalize('NFC');
  const got = (await fsp.realpath(path.join(root, dir))).normalize('NFC');
  const below = (p) => p.slice(real.length).toLowerCase();
  return got.startsWith(real) && below(got) === below(path.join(real, dir.normalize('NFC')));
}

/** Reads the open file `handle` up to `size` + 1 bytes; gives the bytes, or null when the file has another size now. */
async function readExact(handle, size) {
  const buf = Buffer.allocUnsafeSlow(size + 1);
  let at = 0;
  while (at < buf.length) {
    const { bytesRead } = await handle.read(buf, at, buf.length - at, at);
    if (bytesRead === 0) break;
    at += bytesRead;
  }
  return at === size ? buf.subarray(0, size) : null;
}

/**
 * Reads one file of a run folder, checked before and after the read, so no read leaves `root`.
 * Gives `{ mode, bytes }`: `120000` and the target text for a symlink, `100755` when the owner can run the file, else
 * `100644`. Else it gives an error word, and it never throws: `'escape'` (the parent folder is not inside the root),
 * `'type'` (a folder, a FIFO, a socket), `'too big'` (over `max` bytes, not read) or `'changed'` (the file changed
 * during the read, or it cannot be read). A FIFO never blocks it (O_NONBLOCK), and it follows no symlink (O_NOFOLLOW).
 * Example: `readEntry('/runs/acme-web', 'src/a.mjs', { max: 100 })` → `{ mode: '100644', bytes: <Buffer> }`.
 */
export async function readEntry(root, rel, { max = SNAP_FILE_MAX } = {}) {
  const file = path.join(root, rel);
  let handle = null;
  try {
    if (!(await parentOk(root, rel))) return 'escape';
    const st = await fsp.lstat(file);
    let out;
    if (st.isSymbolicLink()) {
      const bytes = await fsp.readlink(file, { encoding: 'buffer' });
      if (bytes.length > max) return 'too big';
      out = { mode: '120000', bytes };
    } else if (st.isFile()) {
      if (st.size > max) return 'too big';
      handle = await fsp.open(file, OPEN_FLAGS);
      const own = await handle.stat();
      if (!own.isFile() || own.size !== st.size) return 'changed';
      const bytes = await readExact(handle, own.size);
      if (!bytes) return 'changed';
      out = { mode: own.mode & 0o100 ? '100755' : '100644', bytes };
    } else {
      return 'type';
    }
    if (!(await parentOk(root, rel))) return 'escape';
    if (handle) {
      const [own, now] = [await handle.stat({ bigint: true }), await fsp.lstat(file, { bigint: true })];
      if (own.dev !== now.dev || own.ino !== now.ino) return 'changed';
    }
    return out;
  } catch {
    return 'changed';
  } finally {
    await handle?.close().catch(() => {});
  }
}

/** Gives the SHA-256 of the bytes, in slices of 8 MB with a yield between them, so a large file does not stop the dashboard. */
async function sha256Of(bytes) {
  const h = createHash('sha256');
  for (let at = 0; at < bytes.length; at += HASH_SLICE) {
    if (at > 0) await new Promise((r) => setImmediate(r));
    h.update(bytes.subarray(at, at + HASH_SLICE));
  }
  return h.digest('hex');
}

/**
 * Gives `{ id, mode, size, sha256 }` of one file, or an error word of readEntry(). `known` (path → an earlier answer) saves
 * the read: an earlier answer counts while the device, inode, mode, size, mtime and ctime of the file are the same and its
 * parent folder is inside the root. `parents` keeps the check of each folder for one list. `id` is null for a file that
 * changed just before the read, so that answer never counts again.
 */
async function hashEntry(root, rel, { max, known, parents }) {
  const st = await fsp.lstat(path.join(root, rel), { bigint: true }).catch(() => null);
  const id = st && [st.dev, st.ino, st.mode, st.size, st.mtimeNs, st.ctimeNs].join(':');
  const old = known?.get(rel);
  if (id && old?.id === id && old.size <= max) {
    const dir = path.dirname(rel);
    if (!parents.has(dir)) parents.set(dir, await parentOk(root, rel).catch(() => false));
    if (parents.get(dir)) return old;
  }
  const settled = st && Date.now() - Number(st.ctimeNs / 1000000n) >= HASH_SETTLED_MS;
  const r = await readEntry(root, rel, { max });
  if (typeof r === 'string') return r;
  return { id: settled ? id : null, mode: r.mode, size: r.bytes.length, sha256: await sha256Of(r.bytes) };
}

/**
 * Gives each text of a NUL-separated byte stream (`chunks`: a stream or a list of Buffers). A text that is cut between
 * two chunks is joined, also inside one character. Example: `['a\0b', 'c\0']` → `a`, `bc`.
 */
export async function* nulSplit(chunks) {
  let rest = [];
  for await (const chunk of chunks) {
    let from = 0;
    for (let nul = chunk.indexOf(0); nul >= 0; nul = chunk.indexOf(0, from)) {
      rest.push(chunk.subarray(from, nul));
      yield Buffer.concat(rest).toString('utf8');
      rest = [];
      from = nul + 1;
    }
    if (from < chunk.length) rest.push(chunk.subarray(from));
  }
  if (rest.length) yield Buffer.concat(rest).toString('utf8');
}

/** Gives each text of one `git ls-files -z` call in the folder `dir`; throws on a git error or an abort. The output has no size limit. */
async function* lsFiles(dir, args, signal) {
  const child = spawn('git', ['-C', dir, 'ls-files', '-z', ...args], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'], signal,
  });
  const ended = new Promise((resolve) => {
    child.once('error', () => resolve(null));
    child.once('close', (code) => resolve(code));
  });
  yield* nulSplit(child.stdout);
  if ((await ended) !== 0) throw new Error('git ls-files failed');
}

/**
 * Adds each path of one `git ls-files -z` call to `paths`. The call runs in the folder `prefix` of `root` (a submodule,
 * with a `/` at the end), and each path gets the prefix. Throws on a git error or an abort.
 */
async function addPaths(root, args, paths, signal, prefix = '') {
  for await (const p of lsFiles(path.join(root, prefix), args, signal)) paths.add(prefix + p);
}

/** Tells if nothing is at the path any more (a deleted tracked file, or its folder is a file now). */
async function isGone(file) {
  try { await fsp.lstat(file); return false; } catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR'; }
}

/**
 * Tells if a plain folder is at the path of a tracked file: git counts the file as deleted, and lists the new files of
 * the folder by their own paths. A folder with its own `.git` is another repo, so it gives false.
 */
async function isPlainFolder(file) {
  try { return (await fsp.lstat(file)).isDirectory() && await isGone(path.join(file, '.git')); } catch { return false; }
}

/**
 * Gives the paths of the submodules of `root`, relative to `root` with `/` separators, also nested ones. Throws when a
 * submodule is not a real folder with its own `.git` (a git call there would read the parent repo), and on a git error.
 * Example: `contracts` with the submodule `inner` → `['contracts', 'contracts/inner']`.
 */
async function submodulesOf(root, signal) {
  const out = [];
  const walk = async (prefix) => {
    // an unmerged path comes more than once
    const subs = new Set();
    for await (const e of lsFiles(path.join(root, prefix), ['--stage'], signal)) {
      if (e.startsWith('160000 ')) subs.add(prefix + e.slice(e.indexOf('\t') + 1));
    }
    for (const sub of subs) {
      const dir = path.join(root, sub);
      if (!(await fsp.lstat(dir)).isDirectory() || await isGone(path.join(dir, '.git'))) throw new Error('submodule not checked out');
      out.push(sub);
      await walk(sub + '/');
    }
  };
  await walk('');
  return out;
}

/**
 * Gives the line `files <sha256>` for the list entries of `files` that are below one of the submodule paths `mods`. The
 * git status text has only the commit of each submodule; this line changes with each edit of a submodule file too.
 */
function filesLine(files, mods) {
  const dirs = new Set(mods);
  // the parent folders of the path, so the work does not grow with the number of submodules
  const inSub = (p) => {
    for (let i = p.indexOf('/'); i > 0; i = p.indexOf('/', i + 1)) if (dirs.has(p.slice(0, i))) return true;
    return false;
  };
  const below = files.filter(([p]) => inSub(p)).map(([p, mode, , sha256]) => [p, mode, sha256]);
  return `files ${createHash('sha256').update(JSON.stringify(below)).digest('hex')}\n`;
}

/** Gives the value of `promise`, or null as soon as `signal` aborts. */
function orAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return null;
  return new Promise((resolve, reject) => {
    const stop = () => resolve(null);
    signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * Lists the files of the run folder `root`: the tracked files as they are now (also in submodules) and the new files
 * that git does not ignore (also in submodules). Gives `{ bytes, subs, files: [[path, mode, size, sha256], …] }` sorted
 * by path and checked with listOk(), or `{ error }`: `'too big'` (a file over the file limit) or `'failed'` (a git error,
 * a submodule that is not checked out, a file that cannot be read, an abort).
 * `subs` is the `git submodule status --recursive` text and, in a repo with submodules, the line of filesLine(): the
 * worker uses the text in its install key, so an edit in a submodule runs the install again.
 * There is no limit on the file count, the total size or the time; `signal` stops the build. `gitRaw(root, args)` gives
 * `{ ok, out }`. `limits` (`{ file }`) is a test hook. `hashes` (root → path → hashEntry() answer) keeps the hashes for
 * the next list of the same root, for the last `HASH_ROOTS` roots; a file that did not change is then not read again.
 */
export async function listSnapshot(root, { gitRaw, signal, limits = {}, hashes = new Map() }) {
  const failed = { error: 'failed' };
  try {
    // gitRaw takes no signal: an abort leaves its git call (it only reads, and gitRaw ends it), so the next build can start
    const status = await orAbort(gitRaw(root, ['submodule', 'status', '--recursive']), signal);
    if (!status?.ok) return failed;
    let subs = String(status.out || '');
    if (/^-/m.test(subs)) return failed;
    const paths = new Set();
    await addPaths(root, ['--cached', '--recurse-submodules'], paths, signal);
    await addPaths(root, ['--others', '--exclude-standard'], paths, signal);
    // the call in the top folder does not look into submodules
    const mods = await submodulesOf(root, signal);
    for (const sub of mods) await addPaths(root, ['--others', '--exclude-standard'], paths, signal, sub + '/');
    const files = [];
    let bytes = 0;
    const known = hashes.get(root), parents = new Map(), seen = new Map();
    for (const rel of [...paths].sort()) {
      if (signal?.aborted || rel.includes('\ufffd')) return failed;
      if (await isGone(path.join(root, rel))) continue;
      const r = await hashEntry(root, rel, { max: limits.file ?? SNAP_FILE_MAX, known, parents });
      if (r === 'too big') return { error: 'too big' };
      if (r === 'type' && await isPlainFolder(path.join(root, rel))) continue;
      if (typeof r === 'string') return failed;
      files.push([rel, r.mode, r.size, r.sha256]);
      bytes += r.size;
      if (r.id) seen.set(rel, r);
    }
    // the newest root goes to the end, and the oldest root leaves
    hashes.delete(root);
    hashes.set(root, seen);
    if (hashes.size > HASH_ROOTS) hashes.delete(hashes.keys().next().value);
    if (mods.length) subs += (subs === '' || subs.endsWith('\n') ? '' : '\n') + filesLine(files, mods);
    return listOk({ bytes, subs, files }, limits) ?? failed;
  } catch {
    return failed;
  }
}

// list → its map; a large list is read in thousands of batches, so the map is made once and goes with the list
const shaMaps = new WeakMap();
/** Gives the map of SHA-256 → the first entry of `list` with it. */
function shaMapOf(list) {
  let map = shaMaps.get(list);
  if (!map) {
    map = new Map();
    for (const e of list.files) if (!map.has(e[3])) map.set(e[3], e);
    shaMaps.set(list, map);
  }
  return map;
}

/**
 * Packs the first files of `want` (SHA-256 values of `list`) for one files answer: `{ gz }`, the gzip of their records
 * in `want` order, as many as fit in the batch limit (the first file always goes). Each file is read again and checked
 * against the list. Else `{ error }`: `'bad'` (a SHA-256 that is not in the list) or `'changed'` (a file of the run
 * folder is not as the list says). `limits` (`{ file, batch }`) is a test hook.
 */
export async function packBatch(root, list, want, { limits = {} } = {}) {
  const bySha = shaMapOf(list);
  if (!want.every((s) => bySha.has(s))) return { error: 'bad' };
  const items = [];
  let sum = 0;
  for (const sha256 of want) {
    const [rel, mode, size] = bySha.get(sha256);
    if (items.length > 0 && sum + size > (limits.batch ?? SNAP_BATCH_MAX)) break;
    const r = await readEntry(root, rel, { max: limits.file ?? SNAP_FILE_MAX });
    if (typeof r === 'string' || r.mode !== mode || r.bytes.length !== size || (await sha256Of(r.bytes)) !== sha256) return { error: 'changed' };
    items.push({ sha256, bytes: r.bytes });
    sum += size;
  }
  return { gz: await gzip(packRecords(items)) };
}

/**
 * Keeps the file lists of the snapshot jobs. At most `parallel` builds run at a time, the oldest first. The parts of one wrapper run (the same root
 * and the same wrapper pid, the first number of the job id) share one build while it waits or runs, and for `keepMs`
 * after it is ready; another run always gets a new build. The snapshot-only parts (`only`: the run has submodule edits)
 * share no build with the other parts of the run, whose list can be older than the submodule edit. Gives:
 * - `manifest(id, root, only = false)` → `{ state: 'building' }` (the first call starts the build), `{ state: 'ready',
 *   bytes, subs, files }`, `{ state: 'too big' }` or `{ state: 'failed' }`.
 * - `batch(id, want)` → a promise of the packBatch() answer of the id's ready list, or of `{ error: 'unknown' }`.
 * - `drop(id)` forgets the id. An id with no call for `idleMs` is forgotten too. A build with no id left stops when it
 *   runs, and leaves the queue when it waits.
 * `list` (default listSnapshot) and `limits` are test hooks.
 * Example: the ids `812-3-1` and `812-4-1` of one root share a build; `990-1-1` of the same root gets a new one.
 */
export function makeSnaps({ gitRaw, now = Date.now, keepMs = 60000, idleMs = 600000, limits, list = listSnapshot, parallel = 3 }) {
  // id → { build, at (the last call) }
  const ids = new Map();
  // wrapper pid, kind and root → the newest build { key, root, ids, stop, result, readyAt }
  const builds = new Map();
  // the hashes of the unchanged files, per root (listSnapshot())
  const hashes = new Map();
  const waiting = [];
  let running = 0;

  const forget = (build) => { if (builds.get(build.key) === build) builds.delete(build.key); };
  const drop = (id) => {
    const build = ids.get(id)?.build;
    if (!build) return;
    ids.delete(id);
    build.ids.delete(id);
    if (build.ids.size === 0 && !build.result) { build.stop.abort(); forget(build); }
  };
  /** Forgets the ids with no call for `idleMs` and the ready builds that no new id can share. */
  const sweep = () => {
    const t = now();
    for (const [id, e] of ids) if (t - e.at >= idleMs) drop(id);
    for (const b of builds.values()) if (b.result && t - b.readyAt >= keepMs) forget(b);
  };
  const run = async (build) => {
    const { signal } = build.stop;
    let r;
    try { r = await list(build.root, { gitRaw, signal, limits, hashes }); } catch { r = { error: 'failed' }; }
    if (signal.aborted) return;
    build.result = r;
    build.readyAt = now();
    // a failed build is not shared: the next part tries again
    if (r.error) forget(build);
  };
  /** Starts the waiting builds while fewer than `parallel` run; a dropped build is skipped. */
  const pump = () => {
    while (running < parallel && waiting.length) {
      const build = waiting.shift();
      if (build.stop.signal.aborted) continue;
      running++;
      run(build).finally(() => { running--; pump(); });
    }
  };
  const start = (key, root) => {
    const build = { key, root, ids: new Set(), stop: new AbortController(), result: null, readyAt: 0 };
    builds.set(key, build);
    waiting.push(build);
    pump();
    return build;
  };

  return {
    manifest(id, root, only = false) {
      sweep();
      let e = ids.get(id);
      if (!e) {
        const key = `${id.split('-')[0]}\0${only ? 'only' : ''}\0${root}`;
        const build = builds.get(key) ?? start(key, root);
        build.ids.add(id);
        e = { build };
        ids.set(id, e);
      }
      e.at = now();
      const r = e.build.result;
      if (!r) return { state: 'building' };
      return r.error ? { state: r.error } : { state: 'ready', bytes: r.bytes, subs: r.subs, files: r.files };
    },

    async batch(id, want) {
      sweep();
      const e = ids.get(id);
      if (!e?.build.result || e.build.result.error) return { error: 'unknown' };
      e.at = now();
      return packBatch(e.build.root, e.build.result, want, { limits });
    },

    drop,
  };
}
