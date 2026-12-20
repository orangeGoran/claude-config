// Server rules for routine conductor events: the server does the bookkeeping that the conductor always did for them
// (the merge order), marks the queue line as handled, and a queue of handled lines only does not wake the conductor.
// The handled lines go to the conductor with its next real batch, each with a `[done by the server: …]` mark.
import path from 'node:path';
import { readLines } from './conductor.mjs';
import { MERGE_ORDER_FILE, MERGE_ORDER_MAX, readMergeOrder } from './merge-order.mjs';

// a release PR or a merge-back PR is not in the merge order: the conductor handles it with the sprint
const releasePr = (e) => String(e.branch || '').startsWith('sprint/') || /^chore\((release|sprint)\)/i.test(String(e.title || ''));

/**
 * Gives the server step for the queued conductor event `e` with the merge order `order` (`[{ project, pr }]`), or null
 * when the conductor must decide (the event stays news). The step is `{ handled, order, wakes }`: `handled` is the text
 * of the mark, `order` the new merge order (the same array when unchanged), `wakes` true when the conductor still gets
 * a turn for it. Rules:
 * - `auto-launch` by the conductor, not stacked: its own launch, nothing to do.
 * - `pr-opened`: a release or merge-back PR (head `sprint/…`, title `chore(release)` or `chore(sprint)`) stays out of
 *   the merge order; another PR goes to the end of the merge order (once).
 * - `pr-merged` of a PR in the merge order: it leaves the merge order; when no PR is left, the conductor wakes.
 * A line that is already handled gives null. Example: `{ type: 'pr-opened', project: 'acme-api', number: 7 }` with
 * an empty order gives `{ handled: 'added to the end of the merge order (1 PRs)', order: [{ project: 'acme-api', pr: 7 }], wakes: false }`.
 */
export function routineStep(e, order) {
  if (!e || typeof e !== 'object' || e.handled) return null;
  if (e.type === 'auto-launch') {
    return e.by === 'conductor' && !Number.isInteger(e.stackedOn) ? { handled: 'your own launch, nothing to do', order, wakes: false } : null;
  }
  if (e.type !== 'pr-opened' && e.type !== 'pr-merged') return null;
  const project = String(e.project || ''), pr = Number(e.number);
  if (!project || !Number.isInteger(pr) || pr < 1) return null;
  const has = order.some((x) => x.project === project && x.pr === pr);
  if (e.type === 'pr-opened') {
    if (releasePr(e)) return { handled: 'release or merge-back PR, not put in the merge order', order, wakes: false };
    if (has) return { handled: 'already in the merge order', order, wakes: false };
    if (order.length >= MERGE_ORDER_MAX) return null;
    const next = [...order, { project, pr }];
    return { handled: 'added to the end of the merge order (' + next.length + ' PRs)', order: next, wakes: false };
  }
  if (!has) return null;
  const rest = order.filter((x) => !(x.project === project && x.pr === pr));
  return rest.length
    ? { handled: 'taken off the merge order (' + rest.length + ' PRs left)', order: rest, wakes: false }
    : { handled: 'taken off the merge order, no PR is left in it', order: rest, wakes: true };
}

/**
 * Applies routineStep() to each line of the conductor queue file `qf` of the group folder `groupDir`, with the file
 * IO `io` (CONDUCTOR_IO). It writes the merge order first and the queue second, so a crash repeats a step, which
 * finds the PR already in (or out of) the order. Gives true when the queue has a line that wakes the conductor
 * (a line with no mark, or a mark with `wakes`); an empty queue gives false.
 */
export function handleRoutine(io, qf, groupDir) {
  const lines = readLines(io, qf);
  if (!lines.length) return false;
  const of = path.join(groupDir, MERGE_ORDER_FILE);
  const before = readMergeOrder(io.read(of));
  let order = before;
  const out = lines.map((e) => {
    const s = routineStep(e, order);
    if (!s) return e;
    order = s.order;
    return { ...e, handled: s.handled, ...(s.wakes ? { wakes: true } : {}) };
  });
  if (order !== before) {
    if (order.length) io.write(of, JSON.stringify({ at: new Date().toISOString(), prs: order }) + '\n');
    else io.remove(of);
  }
  if (out.some((e, i) => e !== lines[i])) io.write(qf, out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return out.some((e) => !e.handled || e.wakes);
}
