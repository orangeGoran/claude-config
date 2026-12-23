// The live status of the test runs of this computer, for the 🧪 Test line drawer (GET /api/test-line/live): CPU, memory,
// processes, test counts and the time of the last output of each running part, and a short start and end log.
// It works when the drawer asks, and when the history timer of routes.mjs asks while a test runs. It reads the pool folder, one `ps` list, and the output file of each
// part (found once with `lsof`), so check-slot.mjs needs no change. Guide: docs/plans-dashboard.md, "Test line".
import { execFile } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  countsOf, newProgress, outputAt, readAll, readProgress, SILENT_WARN_MS, statusOf, treeOf,
} from '../../../test-worker/job-status.mjs';
import { doneCode } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';
import { poolDir } from '../../core/test-line.mjs';
import { estimateOf, HERE_PLACE, ranAll, testsOf } from './run-history.mjs';

/** The most lines that the log keeps. */
export const LOG_LINES = 100;
/** The age (ms) up to which one sample answers again, so two open pages do not double the work. */
export const SAMPLE_MS = 2000;
/** The longest time (ms) between two reads after which the end time of a part with no output file is still known. */
const GAP_MS = 15000;
/** The count of characters at the end of the output that are kept to find the exit code. */
const TAIL = 4096;
/** The text of the check-slot.mjs line that starts a run with one part (an output file can hold older runs before it). */
const RUN_START = Buffer.from(': 1 ticket, ');

/** Runs `cmd` and gives its stdout, also after an error exit (lsof exits 1 when one PID is gone); '' with no output. */
const outOf = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 5000, maxBuffer: 32 * 1024 * 1024 }, (e, out) => resolve(String(out || '')));
});
const psNow = () => outOf('ps', ['-A', '-ww', '-o', 'pid=,ppid=,pcpu=,rss=,args=']);
const lsofNow = (pids) => outOf('lsof', ['-nP', '-a', '-p', pids.join(','), '-d', '1', '-Fn']);

/**
 * Reads the output of `lsof -d 1 -Fn` into a Map pid → name of its stdout. Only an absolute path counts (a pipe or a
 * socket has no path). Example: "p700\nf1\nn/tmp/a.output\np800\nf1\nn->0x81\n" → Map { 700 → '/tmp/a.output' }.
 */
export function stdoutFiles(out) {
  const m = new Map();
  let pid = null;
  for (const line of String(out || '').split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1));
    else if (line[0] === 'n' && line[1] === '/' && pid) m.set(pid, line.slice(1));
  }
  return m;
}

/**
 * Gives the test arguments of the part whose shell is `pid`, from the `ps` text: the text after its groups file, ''
 * for a whole suite, or null when the shell is not in the list.
 * Example: "900 800 0.0 1 /bin/sh -c x sh /p/ticket-000000000007.groups src/a src/b" → "src/a src/b".
 */
export function argsOf(psText, pid) {
  const line = String(psText || '').split('\n').find((l) => Number.parseInt(l, 10) === pid);
  const m = /\/ticket-\d+\.groups(?: (.*))?$/.exec(line?.trimEnd() ?? '');
  return m ? (m[1] ?? '').trim() : null;
}

/** Gives the stat of `file` when it is a regular file, else null. */
const fileStat = (file) => { try { const s = statSync(file); return s.isFile() ? s : null; } catch { return null; } };

/** Reads the groups file of ticket `number`: `{ pid, at }` (the PID of the part's shell and its start time), or null. */
function groupOf(dir, number) {
  const file = path.join(dir, `ticket-${String(number).padStart(12, '0')}.groups`);
  try {
    const pid = Number(readFileSync(file, 'utf8').trim().split('\n').at(-1));
    return Number.isInteger(pid) && pid > 1 ? { pid, at: statSync(file).mtimeMs } : null;
  } catch { return null; }
}

/** Reads the new output bytes of part `e` into its counts, its last output time and its text tail. */
function drain(e, now) {
  if (!e.file) return;
  const before = e.offset;
  e.offset = readAll(e.file, e.offset, (bytes) => {
    let b = bytes;
    const at = e.parts === 1 ? b.lastIndexOf(RUN_START) : -1;
    if (at >= 0) { b = b.subarray(at); e.progress = newProgress(); e.tail = ''; }
    readProgress(e.progress, b);
    e.tail = (e.tail + b.subarray(-TAIL).toString('utf8')).slice(-TAIL);
  });
  if (e.offset > before) e.lastOut = outputAt(e.lastOut, fileStat(e.file)?.mtimeMs, now);
}

/** Gives the name of a part in the log. Example: "acme-web full 2/4". */
const nameOf = (e) => `${e.project || `pid ${e.pid}`} ${e.suite || 'run'} ${e.part}/${e.parts}`;

/**
 * Gives the end text of part `e`. Example: "acme-web one 1/1 done exit 0 in 48 s · tests 37 passed, 0 failed". With no
 * exit code in the output it says `ended`; with no known end time it has no `in <s> s`.
 */
function endText(e, code, endAt) {
  const c = countsOf(e.progress);
  return `${nameOf(e)} ${code === null ? 'ended' : `done exit ${code}`}` +
    (endAt === null ? '' : ` in ${Math.round(Math.max(0, endAt - e.startedAt) / 1000)} s`) +
    (c ? ` · tests ${c.pass} passed, ${c.fail} failed${c.skip > 0 ? `, ${c.skip} skipped` : ''}` : '');
}

/**
 * Makes the live reader of the pool folder of `env`. Gives `read(tickets)`: `tickets` are the live tickets of the line
 * (lineNow(), with `project`), and the answer is `{ jobs, log }`:
 * - `jobs`: one row per running part, `{ number, pid, project, suite, part, parts, status }`. `status` is statusOf() of
 *   the test worker with the phase `test` and `ageMs`; `silentMs` is null when the output goes to no file.
 * - `log`: the last LOG_LINES start and end lines `{ at, project, text }`, oldest first. A part that starts and ends
 *   between two reads is not in it.
 * With a `history` (runHistory()), each job also has `estimate` (estimateOf(), null with no earlier run), and a part that
 * ran all its tests (ranAll()) into an output file goes into the history. `read.watching()` tells if a part is not ended yet.
 * A call during a running read, or less than SAMPLE_MS after one, gets the answer of that read. `ps`, `lsof` and `clock`
 * are test hooks.
 */
export function liveRuns(env, { ps = psNow, lsof = lsofNow, clock = Date.now, history = null } = {}) {
  const dir = poolDir(env);
  const seen = new Map();   // ticket number → the part
  let log = [];
  let jobs = [];
  let at = null;            // the time of the last read
  let running = null;

  const add = (line) => { log = [...log, line].sort((a, b) => a.at - b.at).slice(-LOG_LINES); };

  /** Gives part `e` as a part of the history. */
  const placed = (e) => ({ project: e.project, suite: e.suite, part: e.part, parts: e.parts, args: e.args, place: HERE_PLACE });

  /** Ends the parts whose ticket is gone; a part with a file and no exit code yet waits for one more read. */
  const endGone = (live, now) => {
    for (const [number, e] of seen) {
      if (live.has(number)) continue;
      drain(e, now);
      const code = e.parts === 1 ? doneCode(e.tail) : null;
      if (code === null && e.parts === 1 && e.file && !e.gone) { e.gone = true; continue; }
      const endAt = e.file && e.offset > 0 ? e.lastOut : now - e.readAt <= GAP_MS ? now : null;
      add({ at: endAt ?? now, project: e.project, text: endText(e, code, endAt) });
      const counts = countsOf(e.progress);
      if (history && e.file && endAt !== null && ranAll(code, counts)) history.note(placed(e), { ms: endAt - e.startedAt, tests: testsOf(counts) });
      seen.delete(number);
    }
  };

  const sample = async (tickets) => {
    const run = tickets.filter((t) => t.state === 'run');
    const now0 = clock();
    endGone(new Set(run.map((t) => t.number)), now0);
    for (const t of run) {
      let e = seen.get(t.number);
      if (!e) {
        let root = t.root;
        try { if (root) root = realpathSync(root); } catch { /* the path as it is */ }
        e = { number: t.number, pid: t.pid, project: t.project ?? null, suite: t.suite, part: t.part ?? 1, parts: t.parts ?? 1, root,
          group: null, args: null, startedAt: now0, lastOut: now0, file: null, looked: false, offset: 0, progress: newProgress(), tail: '', gone: false, logged: false };
        seen.set(t.number, e);
      }
      e.readAt = now0;
      if (!e.group) {
        const g = groupOf(dir, t.number);
        if (g) { e.group = g.pid; e.startedAt = e.lastOut = Math.min(now0, g.at); }
      }
      if (!e.logged && e.group) { e.logged = true; add({ at: e.startedAt, project: e.project, text: `${nameOf(e)} started` }); }
    }
    const parts = run.map((t) => seen.get(t.number));
    const look = parts.filter((e) => e.group && !e.looked);
    const [psText, lsofText] = await Promise.all([parts.some((e) => e.group) ? ps() : '', look.length ? lsof(look.map((e) => e.group)) : '']);
    const files = stdoutFiles(lsofText);
    for (const e of look) {
      e.looked = true;
      const file = files.get(e.group);
      if (file && fileStat(file)) e.file = file;
    }
    const now = clock();
    jobs = parts.map((e) => {
      drain(e, now);
      if (e.group) e.args ??= argsOf(psText, e.group);
      const status = statusOf({ seq: 0, phase: 'test', elapsedMs: now - e.startedAt, tree: e.group ? treeOf(psText, e.group, e.root) : null,
        counts: countsOf(e.progress), silentMs: now - e.lastOut, silentWarnMs: SILENT_WARN_MS });
      // no output file: the time of the last output is not known, so it gives no warning
      if (!e.file) Object.assign(status, { silentMs: null, warn: false });
      return { number: e.number, pid: e.pid, project: e.project, suite: e.suite, part: e.part, parts: e.parts, status,
        ...(history ? { estimate: estimateOf(history.expect(placed(e)), now - e.startedAt) } : {}) };
    });
    at = now;
  };

  async function read(tickets) {
    if (!running && (at === null || clock() - at >= SAMPLE_MS)) running = sample(tickets).finally(() => { running = null; });
    if (running) await running;
    const ageMs = Math.max(0, clock() - at);
    return { jobs: jobs.map((j) => ({ ...j, status: { ...j.status, ageMs } })), log };
  }
  read.watching = () => seen.size > 0;
  return read;
}
