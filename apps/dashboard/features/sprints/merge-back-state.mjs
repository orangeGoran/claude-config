// The merge-back state of the ended sprints with a branch: a sprint stays in the sprint list (status `merging`) until
// every repo of its merge-back is done. Guide: docs/plans-dashboard.md, "Merge-back of a sprint".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sprintBranchName } from './sprints.mjs';
import { redact } from '../../core/watch.mjs';

/** The status of an ended sprint in sprintsState() while its merge-back is not done. The file keeps `ended`. */
export const MERGING = 'merging';
/** The time between two looks at the same sprint; a changed merge-back PR in the PR list makes a look due at once. */
export const LOOK_MS = 5 * 60000;

/**
 * Makes the merge-back state from the server context `ctx`, `dir(group)` (the ledger folder of a group) and `look`
 * (`mergeBack().look`: the read-only walk). The records are in `groups/<group>/merge-back.json`:
 * `{ <sprint>: { at, done, repos: [{ project, base, result, number?, url?, cause? }] } }`.
 * - `save(group, name, body)`: saves the answer of a walk. A walk with a failed repo never replaces a done record.
 * - `load(group)`: the records (a missing or bad file gives {}).
 * - `isMerging(group, s, recs)`: true for an ended sprint `s` (an item of loadSprints()) that ran on its branch, in a
 *   group with a pipeline repo, with no done record.
 * - `tick(group, list)`: the watcher step: drops the records of sprints that are live again, then starts at most one look
 *   in the background. It gives the promise of that look, or null.
 * Example: ended sprint lang-demo with acme-api #31 open → `{ done: false, repos: [{ project: 'acme-api', result: 'open',
 * number: 31 }, …] }`; after the merge of every PR → `done: true`, and the sprint goes to the history.
 */
export function mergeBackState(ctx, { dir, look, now = Date.now }) {
  const file = (group) => path.join(dir(group), 'merge-back.json');
  const load = (group) => {
    const s = ctx.loadJson(file(group), {});
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  };
  const write = (group, next) => {
    const f = file(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    renameSync(tmp, f);
  };
  const save = (group, name, body) => {
    if (!body || !Array.isArray(body.repos)) return;
    const all = load(group);
    if (all[name] && all[name].done && body.repos.some((r) => r.result === 'failed')) return;
    const repos = body.repos.map((r) => ({ project: r.project, base: r.base, result: r.result,
      ...(r.number != null ? { number: r.number, url: r.url } : {}), ...(r.cause ? { cause: r.cause } : {}) }));
    write(group, { ...all, [name]: { at: now(), done: !!body.done, repos } });
  };
  const members = (group) => ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);
  const isMerging = (group, s, recs = load(group)) => s.sprint.status === 'ended' && s.sprint.kind === 'long'
    && !(recs[s.name] && recs[s.name].done) && members(group).length > 0;

  /** Tells if a PR list that is newer than the record `rec` shows another state of one of its merge-back PRs. */
  const prMoved = (group, name, rec) => (rec.repos || []).some((r) => {
    const want = r.result === 'open' || r.result === 'opened' ? 'OPEN' : r.result === 'closed' ? 'CLOSED' : null;
    const p = want && members(group).find((x) => x.name === r.project);
    const c = p && ctx.prLists[p.root];
    const pr = c && c.at > rec.at && (c.allByBranch || {})[sprintBranchName(name)];
    return !!pr && (pr.number !== r.number || pr.state !== want);
  });
  const tick = (group, list) => {
    if (!ctx.holdsLock()) return null;
    let recs = load(group);
    // a sprint that the owner made live again (✎ Edit) starts a new merge-back at its next end
    const live = list.filter((s) => recs[s.name] && s.sprint.status && s.sprint.status !== 'ended').map((s) => s.name);
    if (live.length) {
      recs = Object.fromEntries(Object.entries(recs).filter(([k]) => !live.includes(k)));
      write(group, recs);
    }
    const at = (s) => (recs[s.name] ? recs[s.name].at || 0 : 0);
    const due = list.filter((s) => isMerging(group, s, recs))
      .filter((s) => !recs[s.name] || now() - at(s) >= LOOK_MS || prMoved(group, s.name, recs[s.name]))
      .sort((a, b) => at(a) - at(b))[0];
    if (!due) return null;
    return Promise.resolve(look(group, due.name)).then((body) => { if (ctx.holdsLock()) save(group, due.name, body); })
      .catch((e) => console.log('merge-back state ' + group + '/' + due.name + ': ' + redact(String((e && e.message) || e))));
  };
  return { load, save, isMerging, tick };
}
