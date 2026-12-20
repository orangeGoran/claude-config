// The Stop action of a live run: finds the processes of the run (the session chain of auto-pipeline.sh, the claude and
// Codex sessions with the run's mark, and all their child processes), stops them, and marks the run report as ended,
// so ▶ Resume continues the run later. Pure helpers, plus stopProcesses() with its process calls given in.
// Guide: docs/plans-dashboard.md, "Stop a run".
import { execFile } from 'node:child_process';

/**
 * Reads the text of `ps -axww -o pid=,ppid=,command=` into rows `{ pid, ppid, cmd }`. Bad lines are skipped.
 * Example: '  12   1 bash run.sh\n' → [{ pid: 12, ppid: 1, cmd: 'bash run.sh' }].
 */
export function parsePs(out) {
  const rows = [];
  for (const line of String(out || '').split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s?(.*)$/.exec(line);
    if (m) rows.push({ pid: +m[1], ppid: +m[2], cmd: m[3] });
  }
  return rows;
}

/**
 * Gives the pids to stop: each live pid of `roots`, each process whose command line holds `mark`, and all their child
 * processes at any depth. The pid `self` and its parent processes are never in the result (the dashboard server must
 * not stop itself). An empty `mark` matches nothing.
 * Example: rows 10 (chain, ppid 1), 11 (claude, ppid 10), 12 (node, ppid 11), roots [10] → Set {10, 11, 12}.
 */
export function stopTargets(rows, { roots = [], mark = '', self = 0 } = {}) {
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  const kids = new Map();
  for (const r of rows) (kids.get(r.ppid) || kids.set(r.ppid, []).get(r.ppid)).push(r.pid);
  const keep = new Set();
  for (let p = self; p > 1 && byPid.has(p) && !keep.has(p); p = byPid.get(p).ppid) keep.add(p);
  const out = new Set();
  const todo = [...roots.filter((p) => byPid.has(p)), ...(mark ? rows.filter((r) => r.cmd.includes(mark)).map((r) => r.pid) : [])];
  while (todo.length) {
    const p = todo.pop();
    if (p <= 1 || keep.has(p) || out.has(p)) continue;
    out.add(p);
    todo.push(...(kids.get(p) || []));
  }
  return out;
}

const FINAL_RE = /^(BLOCKED|FAILED|NEEDS DECISION)/;
// the statuses where a run of that mode stops by plan (is_final_status() of auto-pipeline.sh)
const MODE_FINAL = { verify: /^VERIFIED/, commit: /^COMMITTED/, pr: /^PR OPEN/ };

/**
 * Gives the run report `text` after a stop by the owner at time `now` (`YYYY-MM-DD HH:MM:SS`). A run that is not at
 * a final status gets `## Status: ENDED — stopped by the owner; Resume` and `- **Outcome**: failed`, as
 * mark_ended_if_unfinished() of auto-pipeline.sh writes for a session that exits early. A final status stays. Each
 * report gets the Timeline line `- <now> — stopped by the owner from the dashboard; resume to continue` at its end.
 * Example: `## Status: IMPLEMENTING` → `## Status: ENDED — stopped by the owner; Resume`.
 */
export function stoppedReport(text, now) {
  let t = String(text);
  const status = (/^## Status: (.*)$/m.exec(t) || [])[1] || '';
  const mode = (/^- \*\*Mode\*\*: (\S+)/m.exec(t) || [])[1] || '';
  const final = FINAL_RE.test(status) || (MODE_FINAL[mode] && MODE_FINAL[mode].test(status));
  if (!final) {
    t = /^## Status: .*$/m.test(t)
      ? t.replace(/^## Status: .*$/m, '## Status: ENDED — stopped by the owner; Resume')
      : t.replace(/\n*$/, '\n\n## Status: ENDED — stopped by the owner; Resume\n');
    if (/^- \*\*Outcome\*\*:.*$/m.test(t)) t = t.replace(/^- \*\*Outcome\*\*:.*$/m, '- **Outcome**: failed');
  }
  return t.replace(/\n*$/, '\n') + '- ' + now + ' — stopped by the owner from the dashboard; resume to continue\n';
}

/** Gives the rows of all processes now (parsePs()), or null when ps fails. */
export const psRows = () => new Promise((resolve) =>
  execFile('ps', ['-axww', '-o', 'pid=,ppid=,command='], { maxBuffer: 64 * 1024 * 1024 },
    (err, out) => resolve(err ? null : parsePs(out))));

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Stops the processes of a run: SIGTERM to each pid of stopTargets() (three reads, so a child that starts during the
 * stop is found too), then SIGKILL to each one that still lives after `graceMs`. Gives the list of stopped pids, or
 * null when ps fails. `ps` and `kill` can be given for a test.
 * Example: stopProcesses({ roots: [4120], mark: 'skill-auto-pipeline a.md' }) → [4120, 4121, 4188].
 */
export async function stopProcesses({ roots = [], mark = '', graceMs = 5000, ps = psRows, kill = process.kill.bind(process) } = {}) {
  const all = new Set();
  for (let round = 0; round < 3; round++) {
    const rows = await ps();
    if (!rows) return round ? [...all] : null;
    const now = [...stopTargets(rows, { roots, mark, self: process.pid })].filter((p) => !all.has(p));
    if (!now.length) break;
    for (const p of now) { all.add(p); try { kill(p, 'SIGTERM'); } catch {} }
    await sleep(200);
  }
  const end = Date.now() + graceMs;
  while (Date.now() < end && [...all].some(alive)) await sleep(100);
  for (const p of all) if (alive(p)) { try { kill(p, 'SIGKILL'); } catch {} }
  return [...all];
}
