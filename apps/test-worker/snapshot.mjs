// The worker side of a snapshot job: the warm snapshot folders (<home>/snaps/<repo key>/<n>), the list of the run's
// files, the download of the files that the folder does not have, and the build of the folder with a new local git repo.
// The dashboard side is apps/dashboard/features/test-workers/snapshot.mjs. Guide: docs/plans-dashboard.md, "Test workers".
import path from 'node:path';
import { constants as bufferConstants } from 'node:buffer';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { gunzip as gunzipCb } from 'node:zlib';
import { constants as fsConstants, existsSync, mkdirSync, promises as fsp, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gitEnv } from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { entryOk, listOk, readRecords, SNAP_BATCH_MAX, SNAP_FILE_MAX, SNAP_WANT_MAX } from './snapshot-format.mjs';

const gunzip = promisify(gunzipCb);
const MB = 1024 * 1024;
/** The timeout (ms) of a files request: the dashboard reads and gzips a file of up to 128 MB before the first answer byte. */
const FILES_TIMEOUT_MS = 120000;
const LIST_TIMEOUT_MS = 30000;
const GIT_TIMEOUT_MS = 10 * 60 * 1000;
/** The names in a snapshot folder list: `<n>`, `<n>.busy`, `<n>.install-key`, `<n>.manifest.json`. */
const SNAP_RE = /^(\d+)(\.busy|\.install-key|\.manifest\.json)?$/;
/**
 * The git options of the build: no owner or template setting changes the commit or the clean. With precomposeUnicode on
 * (the macOS default), the clean does not find a file with a decomposed name in the index and deletes it.
 */
const GIT_OPTS = [
  '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.fsmonitor=false', '-c', 'core.excludesFile=/dev/null', '-c', 'core.precomposeUnicode=false',
];
/** The fixed environment of the build's git calls (gitEnv() removes each other GIT_ key). */
const GIT_FIXED = {
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'test-worker', GIT_AUTHOR_EMAIL: 'test-worker@example.invalid',
  GIT_COMMITTER_NAME: 'test-worker', GIT_COMMITTER_EMAIL: 'test-worker@example.invalid',
};

const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/** Gives the path of snapshot folder `n` of the repo `key`. */
export const snapFolderOf = (home, key, n) => path.join(home, 'snaps', key, String(n));
/** Gives the path of the setup log of snapshot folder `n` of the repo `key`. */
export const snapLogOf = (home, key, n) => path.join(home, 'logs', `snap-${key}-${n}-setup.log`);

/** Reads the `next` file of a folder list; 1 with no file. */
function nextOf(dir) {
  try { return Number(readFileSync(path.join(dir, 'next'), 'utf8').trim()) || 1; } catch { return 1; }
}

/** Removes a snapshot folder, then its mark and side files. A failed folder delete throws, so the busy mark stays. */
function removeSnap(folder) {
  rmSync(folder, { recursive: true, force: true });
  for (const ext of ['.busy', '.install-key', '.manifest.json']) rmSync(folder + ext, { force: true });
}

/**
 * Reads the snapshot folders of `<home>/snaps/<repo key>/<n>` at the start (one worker per home lock). A folder with a
 * `<n>.busy` mark (a job of a killed worker) is removed with its `.busy`, `.install-key` and `.manifest.json` files and
 * its setup log. Such a file with no folder is deleted, and also a `snap-<key>-<n>-setup.log` with no good folder. An
 * error with one folder logs one line and skips it. Gives `{ free, next }` for makeWorker(), as warmFolders().
 * Example: `snaps/3f2a1b9c0d4e/` with `1`, `2`, `2.busy` → `{ free: { '3f2a1b9c0d4e': [1] }, next: { '3f2a1b9c0d4e': 3 } }`.
 */
export function snapFolders(home, log = (l) => console.error(l)) {
  const free = {}, next = {};
  const root = path.join(home, 'snaps');
  let keys = [];
  try { keys = readdirSync(root); } catch { /* no snapshot folders yet */ }
  for (const key of keys) {
    const dir = path.join(root, key);
    let names;
    try { if (!statSync(dir).isDirectory()) continue; names = readdirSync(dir); } catch { continue; }
    let high = 0;
    for (const nm of names) { const m = SNAP_RE.exec(nm); if (m) high = Math.max(high, Number(m[1])); }
    next[key] = Math.max(nextOf(dir), high + 1);
    const nums = names.filter((nm) => /^\d+$/.test(nm)).map(Number).sort((a, b) => a - b);
    for (const n of nums) {
      const f = path.join(dir, String(n));
      try {
        if (!statSync(f).isDirectory()) continue;
        if (!existsSync(`${f}.busy`)) { (free[key] ||= []).push(n); continue; }
        removeSnap(f);
      } catch {
        log(`test worker: cannot check the snapshot folder ${key}/${n}; skipped`);
      }
    }
    // a mark or a side file with no folder: a crash before the folder was made, or a folder that is gone
    for (const nm of names) {
      const m = SNAP_RE.exec(nm);
      if (!m || !m[2] || existsSync(path.join(dir, m[1]))) continue;
      try { rmSync(path.join(dir, nm), { force: true }); } catch { log(`test worker: cannot delete snaps/${key}/${nm}; skipped`); }
    }
  }
  const logs = path.join(home, 'logs');
  let logNames = [];
  try { logNames = readdirSync(logs); } catch { /* no logs yet */ }
  for (const nm of logNames) {
    const m = /^snap-([0-9a-f]+)-(\d+)-setup\.log$/.exec(nm);
    if (!m || free[m[1]]?.includes(Number(m[2]))) continue;
    try { rmSync(path.join(logs, nm), { force: true }); } catch { log(`test worker: cannot delete the setup log ${nm}; skipped`); }
  }
  return { free, next };
}

/**
 * Takes a snapshot folder of the repo `key` and writes its `<n>.busy` mark: the lowest free one of `snaps.free`, else a
 * new empty folder with the next number (never a number that was used before). Changes `snaps`. Gives the number.
 */
export function takeSnapFolder(home, snaps, key) {
  const list = snaps.free[key] || [];
  if (list.length) {
    const n = list[0];
    writeFileSync(`${snapFolderOf(home, key, n)}.busy`, '');
    list.shift();
    return n;
  }
  const dir = path.join(home, 'snaps', key);
  mkdirSync(dir, { recursive: true });
  const n = Math.max(snaps.next[key] || 1, nextOf(dir));
  snaps.next[key] = n + 1;
  writeFileSync(path.join(dir, 'next'), `${n + 1}\n`);
  const f = snapFolderOf(home, key, n);
  writeFileSync(`${f}.busy`, '');
  rmSync(`${f}.install-key`, { force: true });
  rmSync(`${f}.manifest.json`, { force: true });
  mkdirSync(f);
  return n;
}

/** Gives snapshot folder `n` of `key` back to the free list and deletes its busy mark. */
export function giveBackSnap(home, snaps, key, n) {
  rmSync(`${snapFolderOf(home, key, n)}.busy`, { force: true });
  snaps.free[key] = [...(snaps.free[key] || []), n].sort((a, b) => a - b);
}

/**
 * Removes snapshot folder `n` of `key` with its `.busy`, `.install-key` and `.manifest.json` files; with `keepLog` false
 * also its setup log. A failed folder delete throws, so the busy mark stays and snapFolders() removes the folder at the
 * next start.
 */
export function dropSnapFolder(home, key, n, { keepLog = false } = {}) {
  removeSnap(snapFolderOf(home, key, n));
  if (!keepLog) rmSync(snapLogOf(home, key, n), { force: true });
}

/** An end of runSnapshot() before 'ok': `result` is 'stop' or a key of REFUSED (worker.mjs). */
class SnapEnd extends Error {
  constructor(result) { super(result); this.result = result; }
}

const lstatOf = async (p) => { try { return await fsp.lstat(p); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };

/** Gives the parent folders of a list path, the top one first: `a/b/c.js` → `['a', 'a/b']`. */
function parentsOf(rel) {
  const out = [];
  for (let i = rel.indexOf('/'); i > 0; i = rel.indexOf('/', i + 1)) out.push(rel.slice(0, i));
  return out;
}

/** Tells if each parent folder of `rel` in `folder` is a real folder (no symlink, no file, not missing). */
async function parentsReal(folder, rel) {
  for (const p of parentsOf(rel)) if (!(await lstatOf(path.join(folder, p)))?.isDirectory()) return false;
  return true;
}

/** Reads one kept path with no follow of a symlink: `{ mode, bytes }`, or null (missing, another type, too big, unreadable). */
async function readKept(folder, rel, max) {
  const abs = path.join(folder, rel);
  try {
    if (!(await parentsReal(folder, rel))) return null;
    const s = await fsp.lstat(abs);
    if (s.isSymbolicLink()) return { mode: '120000', bytes: await fsp.readlink(abs, { encoding: 'buffer' }) };
    if (!s.isFile() || s.size > max) return null;
    const h = await fsp.open(abs, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK);
    try {
      const now = await h.stat();
      if (!now.isFile() || now.size > max) return null;
      return { mode: now.mode & 0o100 ? '100755' : '100644', bytes: await h.readFile() };
    } finally { await h.close(); }
  } catch {
    return null;
  }
}

/** Reads `<folder>.manifest.json`: a Map of path → `[sha256, mode]`; an empty Map with no file or a bad one. */
function keptOf(folder) {
  try {
    const m = JSON.parse(readFileSync(`${folder}.manifest.json`, 'utf8'));
    if (m?.v !== 1 || !m.files || typeof m.files !== 'object') return new Map();
    const all = Object.entries(m.files);
    return all.every(([p, e]) => Array.isArray(e) && entryOk([p, e[1], 0, e[0]])) ? new Map(all) : new Map();
  } catch {
    return new Map();
  }
}

/** Asks for the list of the run's files until it is ready, with no time limit. Gives the checked list. */
async function askList({ request, id, q, check, sleep, limits }) {
  for (;;) {
    check();
    const r = await request('GET', `/worker/manifest?id=${id}&${q}`, undefined, LIST_TIMEOUT_MS, { rawMax: bufferConstants.MAX_STRING_LENGTH });
    if (r.status === 202) { await sleep(1000); continue; }
    if (r.status === 410 || r.status === 404) throw new SnapEnd('stop');
    if (r.status === 413) throw new SnapEnd('snapTooBig');
    const list = r.status === 200 ? listOk(JSON.parse(r.raw.toString('utf8')), limits) : null;
    if (!list) throw new SnapEnd('snapFailed');
    return list;
  }
}

/**
 * Compares the kept files with the new list. Each kept file is hashed again: a test can change a file with the same
 * size and change time. Gives `{ inPlace, want }`: the paths that stay as they are, and the SHA-256 values that the
 * folder does not have. The other values that a kept file has go to the stage folder now, before any delete.
 */
async function needOf({ folder, stage, list, kept, check, max }) {
  const fresh = new Map(list.files.map((e) => [e[0], e]));
  const inPlace = new Set();
  const source = new Map();
  for (const rel of kept.keys()) {
    check();
    const got = await readKept(folder, rel, max);
    if (!got) continue;
    const sha = sha256Of(got.bytes);
    const e = fresh.get(rel);
    if (e && e[3] === sha && e[1] === got.mode) inPlace.add(rel);
    if (!source.has(sha)) source.set(sha, rel);
  }
  const want = [];
  for (const sha of new Set(list.files.filter((e) => !inPlace.has(e[0])).map((e) => e[3]))) {
    const got = source.has(sha) ? await readKept(folder, source.get(sha), max) : null;
    if (got && sha256Of(got.bytes) === sha) await fsp.writeFile(path.join(stage, sha), got.bytes);
    else want.push(sha);
  }
  return { inPlace, want };
}

/** Downloads the files of `want` into the stage folder, in as many requests as necessary. */
async function download({ request, id, q, stage, list, want, check, max }) {
  const size = new Map(list.files.map((e) => [e[3], e[2]]));
  let left = want;
  while (left.length) {
    check();
    const asked = new Set(left.slice(0, SNAP_WANT_MAX));
    const r = await request('POST', `/worker/files?id=${id}&${q}`, { want: [...asked] }, FILES_TIMEOUT_MS, { rawMax: max });
    if (r.status === 410 || r.status === 404) throw new SnapEnd('stop');
    if (r.status === 409) throw new SnapEnd('snapChanged');
    const records = r.status === 200 ? readRecords(await gunzip(r.raw, { maxOutputLength: max })) : null;
    if (!records?.length) throw new SnapEnd('snapFailed');
    const got = new Set();
    for (const { sha256, bytes } of records) {
      // the delete gives false for a value that was not asked or that came before in this answer
      if (!asked.delete(sha256) || bytes.length !== size.get(sha256) || sha256Of(bytes) !== sha256) throw new SnapEnd('snapFailed');
      await fsp.writeFile(path.join(stage, sha256), bytes);
      got.add(sha256);
    }
    left = left.filter((s) => !got.has(s));
  }
}

/** Deletes the kept path `rel` and the parent folders that become empty. A path behind a symlink is not in the folder. */
async function removeKept(folder, rel) {
  if (!(await parentsReal(folder, rel))) return;
  await fsp.rm(path.join(folder, rel), { recursive: true, force: true });
  for (const p of parentsOf(rel).reverse()) {
    try { await fsp.rmdir(path.join(folder, p)); } catch { return; /* not empty */ }
  }
}

/** Makes the parent folders of `rel`: a file in the way is deleted, a symlink in the way ends the build. */
async function makeParents(folder, rel, made) {
  for (const p of parentsOf(rel)) {
    if (made.has(p)) continue;
    const abs = path.join(folder, p);
    const s = await lstatOf(abs);
    if (s?.isSymbolicLink()) throw new SnapEnd('snapFailed');
    if (s && !s.isDirectory()) await fsp.rm(abs, { force: true });
    if (!s?.isDirectory()) await fsp.mkdir(abs);
    made.add(p);
  }
}

/** Writes one list entry from the stage folder: a new file in the stage folder, then a rename to its place. */
async function writeEntry(folder, stage, [rel, mode, , sha], made) {
  await makeParents(folder, rel, made);
  const abs = path.join(folder, rel);
  if ((await lstatOf(abs))?.isDirectory()) await fsp.rm(abs, { recursive: true, force: true });
  const tmp = path.join(stage, 'tmp');
  await fsp.rm(tmp, { force: true });
  if (mode === '120000') await fsp.symlink(await fsp.readFile(path.join(stage, sha)), tmp);
  else {
    await fsp.copyFile(path.join(stage, sha), tmp, fsConstants.COPYFILE_FICLONE);
    await fsp.chmod(tmp, mode === '100755' ? 0o755 : 0o644);
  }
  await fsp.rename(tmp, abs);
}

/**
 * Builds the folder from the list: deletes the paths that left, writes the entries that are not in place, makes a new
 * local git repo with one commit of exactly the list's paths, removes each file that is not in the list and that the
 * run does not ignore, and writes the new `<folder>.manifest.json`.
 */
async function build({ folder, stage, list, kept, inPlace, env }) {
  await fsp.rm(`${folder}.manifest.json`, { force: true });
  const paths = new Set(list.files.map((e) => e[0]));
  for (const rel of kept.keys()) if (!paths.has(rel)) await removeKept(folder, rel);
  const made = new Set();
  for (const e of list.files) if (!inPlace.has(e[0])) await writeEntry(folder, stage, e, made);

  await fsp.rm(path.join(folder, '.git'), { recursive: true, force: true });
  const git = (args, input = '') => new Promise((resolve, reject) => {
    const child = execFile('git', [...GIT_OPTS, ...args], { cwd: folder, timeout: GIT_TIMEOUT_MS, maxBuffer: 16 * MB, env: gitEnv(env, GIT_FIXED) },
      (e) => (e ? reject(e) : resolve()));
    // git that ends before it read all of the input: the exit code tells it
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
  await git(['init', '-q']);
  // not `git add`: it skips, with exit 0, a path whose name on the disk has another letter case and a path in a folder
  // with its own .git, and the clean below then deletes the file
  await git(['update-index', '--add', '-z', '--stdin'], [...paths].map((p) => p + '\0').join(''));
  await git(['commit', '-q', '--no-verify', '-m', 'snapshot']);
  // after the writes, so the ignore rules are the run's again, also when a test changed a .gitignore
  await git(['clean', '-ffdq']);
  const files = Object.fromEntries(list.files.map(([p, mode, , sha]) => [p, [sha, mode]]));
  await fsp.writeFile(`${folder}.manifest.json`, JSON.stringify({ v: 1, files }));
}

/**
 * Makes `folder` equal to the files of the run of a snapshot job. It asks the coordinator for the file list (202 → again
 * after 1 s), keeps the files of the last snapshot that are still right, downloads only the contents that the folder
 * does not have, and builds the folder with a new local git repo of one commit and no remote. Ignored output of the last
 * jobs (for example `node_modules`) stays.
 * Options: `request` (the request function of makeWorker()), `q` (`name=…`), `job`, `folder`, `stage` (a folder for the
 * downloaded files on the same disk; the caller deletes it), `env`, `stopped()` (true: end now), `onBuild()` (called
 * once before the first change of the folder), and the test hooks `sleep` and `limits` (`{ file, batch }`).
 * Gives `{ result: 'ok', subs }` (`subs`: the submodule status text of the run), `{ result: 'stop' }` (the job is gone or
 * stopped) or `{ result: <key> }` with a key of REFUSED: 'snapTooBig', 'snapFailed', 'snapChanged'
 * (with `why`, the error text, when an error ended it). Never throws.
 * Example: the last list had `a.js`, the new one has the same content as `b.js` → no download, `b.js` written, `a.js` gone.
 */
export async function runSnapshot({
  request, q, job, folder, stage, env = process.env, stopped = () => false, onBuild = () => {}, sleep = nap, limits = {},
}) {
  const check = () => { if (stopped()) throw new SnapEnd('stop'); };
  const id = encodeURIComponent(job.id);
  const file = limits.file ?? SNAP_FILE_MAX;
  // one record can be larger than a batch; 1 MB for the record heads and the gzip overhead
  const answerMax = Math.max(limits.batch ?? SNAP_BATCH_MAX, file) + MB;
  try {
    const list = await askList({ request, id, q, check, sleep, limits: { file } });
    await fsp.mkdir(stage, { recursive: true });
    const kept = keptOf(folder);
    const { inPlace, want } = await needOf({ folder, stage, list, kept, check, max: file });
    await download({ request, id, q, stage, list, want, check, max: answerMax });
    check();
    onBuild();
    await build({ folder, stage, list, kept, inPlace, env });
    return { result: 'ok', subs: list.subs };
  } catch (e) {
    if (stopped()) return { result: 'stop' };
    return e instanceof SnapEnd ? { result: e.result } : { result: 'snapFailed', why: String(e?.message || e) };
  }
}
