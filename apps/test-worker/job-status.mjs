// job-status.mjs — the status helpers of a running test worker job: the test count parser, the process tree reader,
// the status, step and summary line texts, and the rotated worker log file.
//
// worker.mjs calls them: every STATUS_MS it reads the new bytes of the job output (readAll() and readProgress()), one
// `ps` list (treeOf()), and prints statusText(); a setup step that ends prints stepText(); the end of a job prints
// summaryText(). main() writes each line to the terminal and to <home>/logs/worker.log (fileLog()).
// Guide: docs/plans-dashboard.md, "Test workers".
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readSync, renameSync, statSync } from 'node:fs';

/** The time (ms) between two status lines of a running job: 30 s. */
export const STATUS_MS = 30000;
/** The time (ms) with no new output after which the status line shows the warning: 120 s. */
export const SILENT_WARN_MS = 120000;
/** The size (bytes) above which the worker log file is renamed to `<file>.1`: 5 MB. */
export const LOG_MAX = 5 * 1024 * 1024;
/** The most new output bytes that one read gives: 1 MB. */
export const READ_MAX = 1024 * 1024;
/** The longest text with no line end that the parser keeps (a longer text is no test line). */
const REST_MAX = 64 * 1024;
const TEST_FILE_RE = /\.test\.(?:js|mjs|cjs|ts|mts|cts)$/;
const PART_RE = /^\[check-slot\] shard \d+\/\d+ exit \d+$/;
const TOTAL_RE = /^(?:ℹ|#) (tests|pass|fail|skipped|cancelled|todo) (\d+)$/;
/** The final count line of Jest (`Tests: 7 skipped, 20 passed, 27 total`) and of Vitest (`Tests  1 failed | 20 passed (21)`). */
const RUNNER_TOTAL_RE = /^Tests(?::\s+(\d+ [a-z]+(?:, \d+ [a-z]+)*), (\d+) total|\s+(\d+ [a-z]+(?: \| \d+ [a-z]+)*) \((\d+)\))$/;
/** The names of the totals for the count words of Jest and Vitest. */
const RUNNER_KEYS = Object.freeze({ passed: 'pass', failed: 'fail', skipped: 'skipped', todo: 'todo' });
/** A test line of the Vitest `verbose` reporter (`✓ src/a.test.ts > suite > name 5ms`; a project name can come first). */
const VITEST_TEST_RE = /^([✓×↓]) (?:\S+ )?\S+\.(?:test|spec)\.[cm]?[jt]sx? > /;
/** A file line of the Vitest `default` reporter (`❯ src/a.test.ts (12 tests | 1 failed | 2 skipped) 34ms`). */
const VITEST_FILE_RE = /^[✓❯↓] (?:\S+ )?\S+\.(?:test|spec)\.[cm]?[jt]sx? \((\d+) tests?(?: \| (\d+) failed)?(?: \| (\d+) skipped)?\)/;
/** The terminal colour codes: a runner with colours on puts them in its count line. */
const COLOR_RE = /\u001b\[[\d;]*m/g;
const PS_RE = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/;

/** Gives the counts of one part of a test run (the output of one shard). */
const newPart = () => ({ pass: 0, fail: 0, skip: 0, totals: {} });

/**
 * Gives a new parser state for readProgress(): a UTF-8 decoder, the text with no line end yet, whether that text was
 * dropped (too long: its end is no line), and one part.
 */
export function newProgress() {
  return { decoder: new StringDecoder('utf8'), rest: '', cut: false, inSummary: false, parts: [newPart()] };
}

/**
 * Reads the Buffer `bytes` of a test output into the parser state `p` and gives `p`. A character or a line cut at the
 * end waits for the next call. Per line: `✔` passed, `✖` failed, `﹣` skipped (spec reporter), `ok N` passed (with
 * `# SKIP`: skipped) and `not ok N` failed (tap reporter); `ℹ pass N` or `# pass N` (and fail, skipped, tests,
 * cancelled, todo) is a final total of the part, and so is the `Tests` line of Jest and Vitest (RUNNER_TOTAL_RE).
 * Vitest counts while it runs: per test (VITEST_TEST_RE) or per file (VITEST_FILE_RE). Jest prints no line per test
 * when it runs many files, so its counts come at the end. The line `[check-slot] shard <i>/<n> exit <c>` starts a new part.
 * The lines after `✖ failing tests:` or `[check-slot] failing in part` (repeat lists) do not count, until the next
 * part start. Example: `✔ a (1ms)\n✖ b (2ms)\n` → part counts pass 1, fail 1.
 */
export function readProgress(p, bytes) {
  const text = p.rest + p.decoder.write(bytes);
  const lines = text.split('\n');
  p.rest = lines.pop();
  const cut = p.rest.length > REST_MAX;
  if (cut) p.rest = '';
  for (const raw of lines) {
    // the end of a dropped long text is no line of its own
    if (p.cut) { p.cut = false; continue; }
    const line = raw.replace(COLOR_RE, '').trim();
    let cur = p.parts[p.parts.length - 1];
    if (PART_RE.test(line)) {
      const used = cur.pass || cur.fail || cur.skip || Object.keys(cur.totals).length;
      if (used) p.parts.push(newPart());
      p.inSummary = false;
      continue;
    }
    if (line === '✖ failing tests:' || line.startsWith('[check-slot] failing in part')) { p.inSummary = true; continue; }
    const total = TOTAL_RE.exec(line);
    if (total) { cur.totals[total[1]] = (cur.totals[total[1]] || 0) + Number(total[2]); continue; }
    const runner = RUNNER_TOTAL_RE.exec(line);
    if (runner) {
      for (const [, n, word] of (runner[1] || runner[3]).matchAll(/(\d+) ([a-z]+)/g)) {
        const key = RUNNER_KEYS[word];
        if (key) cur.totals[key] = (cur.totals[key] || 0) + Number(n);
      }
      cur.totals.tests = (cur.totals.tests || 0) + Number(runner[2] || runner[4]);
      continue;
    }
    if (p.inSummary) continue;
    const one = VITEST_TEST_RE.exec(line);
    if (one) { cur[{ '✓': 'pass', '×': 'fail', '↓': 'skip' }[one[1]]]++; continue; }
    const file = VITEST_FILE_RE.exec(line);
    if (file) {
      const [all, fail, skip] = file.slice(1).map((n) => Number(n || 0));
      cur.pass += all - fail - skip;
      cur.fail += fail;
      cur.skip += skip;
      continue;
    }
    if (line.startsWith('✔ ')) cur.pass++;
    else if (line.startsWith('✖ ')) cur.fail++;
    else if (line.startsWith('﹣ ')) cur.skip++;
    else if (/^ok \d+\b/.test(line)) { if (line.includes('# SKIP')) cur.skip++; else cur.pass++; }
    else if (/^not ok \d+\b/.test(line)) cur.fail++;
  }
  if (cut) p.cut = true;
  return p;
}

/**
 * Gives the test counts `{ pass, fail, skip }` of the parser state `p`: per part, the final total when it came, else
 * the counted value (each value on its own), added over all parts. Gives null when the output had no test line and no
 * total yet, so a Jest run shows no `0 passed` while it runs. `total` (the number of tests) is there only when every
 * part gave its final total: before that, nobody knows how many tests come.
 */
export function countsOf(p) {
  if (!p.parts.some((x) => x.pass || x.fail || x.skip || Object.keys(x.totals).length)) return null;
  const c = { pass: 0, fail: 0, skip: 0 };
  for (const part of p.parts) {
    c.pass += part.totals.pass ?? part.pass;
    c.fail += part.totals.fail ?? part.fail;
    c.skip += part.totals.skipped ?? part.skip;
  }
  if (p.parts.every((x) => x.totals.tests !== undefined)) c.total = p.parts.reduce((n, x) => n + x.totals.tests, 0);
  return c;
}

/**
 * Reads at most `max` bytes of `file` from `offset`. Gives `{ bytes, next, size }`: `next` is `offset` plus the bytes
 * read, `size` the file size. A missing file or a read error gives an empty Buffer, `next = offset` and
 * `size = offset`. Never throws.
 */
export function readFrom(file, offset, max = READ_MAX) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const size = fstatSync(fd).size;
    const want = Math.max(0, Math.min(max, size - offset));
    const buf = Buffer.alloc(want);
    let got = 0;
    while (got < want) {
      const n = readSync(fd, buf, got, want - got, offset + got);
      if (n <= 0) break;
      got += n;
    }
    return { bytes: buf.subarray(0, got), next: offset + got, size };
  } catch {
    return { bytes: Buffer.alloc(0), next: offset, size: offset };
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* closed */ }
  }
}

/**
 * Reads all new bytes of `file` from `offset` in chunks of at most `max` bytes, and calls `onChunk(bytes)` for each
 * chunk. Gives the new offset. The loop ends at the end of the file, or when a read gives no bytes (the offset stays,
 * so the next call tries again). `read` is a test hook (default readFrom()).
 */
export function readAll(file, offset, onChunk, { max = READ_MAX, read = readFrom } = {}) {
  let at = offset;
  for (;;) {
    const r = read(file, at, max);
    if (!r.bytes.length) return at;
    onChunk(r.bytes);
    at = r.next;
    if (at >= r.size) return at;
  }
}

/**
 * Reads the process tree of `rootPid` from the text of `ps -A -ww -o pid=,ppid=,pcpu=,rss=,args=`. Gives null when
 * `rootPid` is not in the list, else `{ procs, cpu, rssKb, files }`: the count of the root and all its descendants,
 * their summed CPU % (rounded) and memory (KB), and the test files that run now. A process whose arguments (split on
 * spaces) have exactly one argument that ends in `.test.<js|mjs|cjs|ts|mts|cts>` and no argument with `*` gives that
 * file, relative to `folder` when it is inside it, with no duplicates, in pid order.
 * Example: `101 100 50.0 2048 node /job/apps/a/test/x.test.mjs` under root 100 and folder `/job` → files
 * `['apps/a/test/x.test.mjs']`.
 */
export function treeOf(psText, rootPid, folder) {
  const procs = new Map();
  for (const line of String(psText || '').split('\n')) {
    const m = PS_RE.exec(line);
    if (m) procs.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), cpu: Number(m[3]), rss: Number(m[4]), args: m[5] });
  }
  if (!procs.has(rootPid)) return null;
  const kids = new Map();
  for (const p of procs.values()) {
    if (!kids.has(p.ppid)) kids.set(p.ppid, []);
    kids.get(p.ppid).push(p);
  }
  const tree = [];
  const seen = new Set([rootPid]);
  const queue = [procs.get(rootPid)];
  while (queue.length) {
    const p = queue.shift();
    tree.push(p);
    for (const k of kids.get(p.pid) || []) if (!seen.has(k.pid)) { seen.add(k.pid); queue.push(k); }
  }
  tree.sort((a, b) => a.pid - b.pid);
  let cpu = 0, rssKb = 0;
  const files = [];
  for (const p of tree) {
    cpu += p.cpu;
    rssKb += p.rss;
    const args = p.args.split(/\s+/).filter(Boolean);
    if (args.some((a) => a.includes('*'))) continue;
    const tests = args.filter((a) => TEST_FILE_RE.test(a));
    if (tests.length !== 1) continue;
    const rel = folder ? path.relative(folder, tests[0]) : tests[0];
    const shown = folder && rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : tests[0];
    if (!files.includes(shown)) files.push(shown);
  }
  return { procs: tree.length, cpu: Math.round(cpu), rssKb, files };
}

/**
 * Gives the time (ms) of the last output when a file got new bytes: the change time `mtimeMs` of the file, but not
 * later than `now` and not earlier than `lastOut` (the start of the phase or an older output). A missing `mtimeMs`
 * gives `now`. Example: `outputAt(1000, 5000, 9000)` → 5000 (the bytes came 4 s before the tick).
 */
export function outputAt(lastOut, mtimeMs, now) {
  const at = Number.isFinite(mtimeMs) ? Math.min(now, mtimeMs) : now;
  return Math.max(lastOut, at);
}

/** Gives a memory size in KB as text: `310 MB` below 1 GB (whole MB), else `1.8 GB` (one decimal). */
export function bytesText(kb) {
  if (kb < 1024 * 1024) return `${Math.round(kb / 1024)} MB`;
  return `${(kb / 1024 / 1024).toFixed(1)} GB`;
}

const secs = (ms) => Math.round(ms / 1000);

/**
 * Gives the text of one status line: `status <phase> <s> s · cpu <n>% · mem <size> · <n> procs` (no tree:
 * `cpu - · mem -`), then `· tests <p> passed, <f> failed` (`, <s> skipped` when more than 0; only with counts), then
 * `· now <file>, <file> (+N)` (when files run), and last `· last output <s> s ago`, or
 * `· WARNING: no output for <s> s` when `silentMs` is `silentWarnMs` or more.
 */
export function statusText({ phase, elapsedMs, tree, counts, silentMs, silentWarnMs }) {
  const parts = [`status ${phase} ${secs(elapsedMs)} s`];
  if (tree) parts.push(`cpu ${tree.cpu}%`, `mem ${bytesText(tree.rssKb)}`, `${tree.procs} procs`);
  else parts.push('cpu -', 'mem -');
  if (counts) parts.push(`tests ${counts.pass} passed, ${counts.fail} failed${counts.skip > 0 ? `, ${counts.skip} skipped` : ''}`);
  if (tree?.files?.length) {
    const more = tree.files.length - 2;
    parts.push(`now ${tree.files.slice(0, 2).join(', ')}${more > 0 ? ` (+${more})` : ''}`);
  }
  parts.push(silentMs >= silentWarnMs ? `WARNING: no output for ${secs(silentMs)} s` : `last output ${secs(silentMs)} s ago`);
  return parts.join(' · ');
}

/**
 * The 8 phases of a job, in order: `wait` (the git chain or the install of another job of the repo), fetch, checkout,
 * patch, submodules, install, test, and `done` (the done request). The status of a beat has one of them.
 */
export const PHASES = Object.freeze(['wait', 'fetch', 'checkout', 'patch', 'submodules', 'install', 'test', 'done']);

/** The most test file names that one status holds. */
const STATUS_FILES_MAX = 5;

/**
 * Gives the status object of one job for the beat: `{ seq, phase, elapsedMs, cpu, rssKb, procs, pass, fail, skip,
 * files, fileCount, silentMs, warn }`. `cpu`, `rssKb` and `procs` come from `tree` (null with no tree); `pass`, `fail`
 * and `skip` come from `counts` (null with no counts). `files` holds the first 5 files of `tree.files`; a file outside
 * the job folder (absolute, or starting with `..`) shows by its file name only. `fileCount` is the count of all files
 * (0 with no tree). `elapsedMs` and `silentMs` are whole ms. `warn` is true when `silentMs` is `silentWarnMs` or more.
 * Example: tree `{ cpu: 250, rssKb: 204800, procs: 3, files: ['/x/a/x.test.mjs'] }` → `files: ['x.test.mjs']`,
 * `fileCount: 1`.
 */
export function statusOf({ seq, phase, elapsedMs, tree, counts, silentMs, silentWarnMs }) {
  const all = tree?.files || [];
  const files = all.slice(0, STATUS_FILES_MAX).map((f) => (path.isAbsolute(f) || f.startsWith('..') ? path.basename(f) : f));
  return {
    seq,
    phase,
    elapsedMs: Math.round(elapsedMs),
    cpu: tree ? tree.cpu : null,
    rssKb: tree ? tree.rssKb : null,
    procs: tree ? tree.procs : null,
    pass: counts ? counts.pass : null,
    fail: counts ? counts.fail : null,
    skip: counts ? counts.skip : null,
    files,
    fileCount: all.length,
    silentMs: Math.round(silentMs),
    warn: silentMs >= silentWarnMs,
  };
}

/**
 * Gives the text of a status object of statusOf(), with the parts and the words of statusText(): the CPU, memory and
 * processes when `cpu` is not null, the tests when `pass` is not null, the first 2 of `files` with `(+N)` from
 * `fileCount`, and the warning when `warn` is true. The worker page shows it.
 * Example: `{ phase: 'test', elapsedMs: 125000, cpu: null, pass: null, files: [], fileCount: 0, silentMs: 4000, warn: false, … }`
 * → `status test 125 s · cpu - · mem - · last output 4 s ago`.
 */
export function statusTextOf(s) {
  const parts = [`status ${s.phase} ${secs(s.elapsedMs)} s`];
  if (s.cpu !== null && s.cpu !== undefined) parts.push(`cpu ${s.cpu}%`, `mem ${bytesText(s.rssKb)}`, `${s.procs} procs`);
  else parts.push('cpu -', 'mem -');
  if (s.pass !== null && s.pass !== undefined) parts.push(`tests ${s.pass} passed, ${s.fail} failed${s.skip > 0 ? `, ${s.skip} skipped` : ''}`);
  const files = s.files || [];
  if (files.length) {
    const more = (s.fileCount ?? files.length) - 2;
    parts.push(`now ${files.slice(0, 2).join(', ')}${more > 0 ? ` (+${more})` : ''}`);
  }
  parts.push(s.warn ? `WARNING: no output for ${secs(s.silentMs)} s` : `last output ${secs(s.silentMs)} s ago`);
  return parts.join(' · ');
}

/** Gives the text of one step line: `step <name> <s.s> s`. Example: `stepText('fetch', 2100)` → `step fetch 2.1 s`. */
export function stepText(name, ms) {
  return `step ${name} ${(ms / 1000).toFixed(1)} s`;
}

/**
 * Gives the text of the summary line of a job: `summary <outcome> in <s> s`, then `· steps <name> <s.s> s, …` (when
 * steps ran), `· tests <p> passed, <f> failed, <s> skipped` (when `counts` is not null; then `, <n> total` when known) and
 * `· peak cpu <n>%, mem <size>` (when `peak.rssKb` is more than 0).
 */
export function summaryText({ outcome, elapsedMs, steps, counts, peak }) {
  const parts = [`summary ${outcome} in ${secs(elapsedMs)} s`];
  if (steps?.length) parts.push(`steps ${steps.map((s) => `${s.name} ${(s.ms / 1000).toFixed(1)} s`).join(', ')}`);
  if (counts) parts.push(`tests ${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped${counts.total === undefined ? '' : `, ${counts.total} total`}`);
  if (peak?.rssKb > 0) parts.push(`peak cpu ${peak.cpu}%, mem ${bytesText(peak.rssKb)}`);
  return parts.join(' · ');
}

/**
 * Gives a log function `(line)` that calls `write(line)` and appends the line to `file`. Before an append that makes
 * the file larger than `maxBytes`, it renames `file` (when it is not empty) to `<file>.1` (an older `.1` is replaced). It makes the folder of
 * `file` when it is missing. A file error never throws: the `write` line still shows.
 */
export function fileLog(file, { maxBytes = LOG_MAX, write = (l) => console.error(l) } = {}) {
  return (line) => {
    write(line);
    try { mkdirSync(path.dirname(file), { recursive: true }); } catch { /* the append fails too */ }
    try {
      // an empty file is never renamed: one line longer than maxBytes must not replace the older `.1`
      const size = statSync(file).size;
      if (size > 0 && size + Buffer.byteLength(line) + 1 > maxBytes) renameSync(file, `${file}.1`);
    } catch { /* no file yet, or the rename failed: append */ }
    try { appendFileSync(file, `${line}\n`); } catch { /* no log file */ }
  };
}
