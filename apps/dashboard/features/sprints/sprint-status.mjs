// The status route of a sprint (POST /api/sprint/status): the owner's Confirm, Pause, Resume and End in the checklist.
// Confirm of a proposed sprint makes the branch sprint/<name> in every pipeline repo of the group first
// (./sprint-branch.mjs makeSprintBranches()), unless the owner picked the base branch (`base: true`, Kind base). Guide: docs/plans-dashboard.md, "Sprints".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import { safeSprintName, setSprintStatus, setSprintKind, sprintBranchName, LIVE_STATUSES } from './sprints.mjs';
import { makeSprintBranches } from './sprint-branch.mjs';
import { redact } from '../../core/watch.mjs';

/** The answer of a Confirm whose branch work threw: a fixed text, as git or hook output can hold a secret. */
const BRANCH_THROW = 'cannot make the sprint branches: see the server log';

/**
 * Makes the async handler of POST /api/sprint/status from the server context `ctx`, `load` (loadSprints() of
 * features/sprints/routes.mjs) and `writeIfUnchanged` (of features/conductor/conductor.mjs). The handler takes the body
 * `{ group, name, status, base? }` and gives a promise of `{ code, body }`.
 * - Confirm (`active` on a proposed sprint): needs no errors, a future deadline and future checkpoint times, the dashboard
 *   that owns the conductors and a pipeline repo. It makes sprint/<name> in every pipeline repo (fresh check), checks
 *   the times, the owner and the pipeline repos again, then writes `- **Status**: active` and `- **Kind**: branch`. A failed repo keeps the
 *   sprint proposed: 409 `{ error, repos }`. A good answer is `{ ok: true, status: 'active', repos }`.
 * - Confirm with `base: true` (read only for Confirm): the same checks, no branch, then `- **Status**: active` and
 *   `- **Kind**: base`; the event has no kind and no branch, and the answer is `{ ok: true, status: 'active' }`.
 * - Pause needs an active sprint; Resume (`active` on a paused sprint) needs no errors; End needs a proposed, active or
 *   paused sprint. Only the Status line changes, except End of a proposed sprint, which also writes `- **Kind**: base`.
 * The event `sprint-confirmed`, `sprint-paused`, `sprint-resumed` or `sprint-ended` goes to the group only in the
 * dashboard that holds the watcher lock (D8).
 * Example: `{ group: 'acme', name: 'demo', status: 'paused' }` on an active sprint gives `{ ok: true, status: 'paused' }`.
 */
export function sprintStatusRoute(ctx, { load, writeIfUnchanged }) {
  /** Gives the 409 reason when the deadline or a checkpoint time of the sprint `s` is not after `now`, else null. */
  const timeProblem = (s, now) => {
    if (!(s.sprint.deadline > now)) return 'the deadline has passed: edit it first';
    const late = s.sprint.checkpoints.find((c) => c.at != null && c.at <= now);
    return late ? 'checkpoint ' + late.text + ' has passed: edit it first' : null;
  };
  /** Sends the sprint event `ev` to the group, only in the dashboard that holds the watcher lock. */
  const send = (group, name, ev) => {
    if (!ctx.holdsLock()) return;
    try {
      ctx.addEvents(ctx.groupChatProj(group), [ev]);
      ctx.conductorSoon(group);
    } catch (e) { console.log('sprint ' + group + '/' + name + ': ' + redact(String(e.message || e))); }
  };

  /** The Confirm of the proposed sprint `s` (checked: no errors, good times): the branches first, then the file. */
  const confirm = async (group, name, s) => {
    const no = (code, error) => ({ code, body: { error } });
    let made;
    try {
      made = await makeSprintBranches(ctx, group, name, { fresh: true });
    } catch {
      // no error text: git or hook output can hold a secret (apps/dashboard/AGENTS.md)
      console.log('sprint confirm ' + group + '/' + name + ': the branch work failed');
      return no(500, BRANCH_THROW);
    }
    if (made.code !== 200) return made;
    const r = made.body;
    if (!r.ok && r.output) return no(409, r.output);
    if (!r.ok) {
      const bad = r.repos.filter((x) => x.result === 'failed').map((x) => x.project + ': ' + x.cause).join('; ');
      return { code: 409, body: { error: 'cannot make the sprint branches: ' + bad + '. The sprint stays proposed: fix it, then Confirm again.', repos: r.repos } };
    }
    // the git work can take minutes: the times and the owner again
    const late = timeProblem(s, Date.now());
    if (late) return no(409, late);
    if (!ctx.conductorNow().ownsConductors()) return no(409, 'this dashboard no longer owns the conductors: Confirm again in the dashboard that owns them');
    // a pipeline repo that joined the group during the git work has no branch yet: a Confirm again makes it
    const madeIn = new Set(r.repos.map((x) => x.project));
    const pipeNow = ctx.allProjects().filter((p) => p.group === group && p.hasPipeline).map((p) => p.name);
    if (pipeNow.some((n) => !madeIn.has(n))) return no(409, 'the pipeline repos of the group changed: Confirm again');
    const text = setSprintKind(setSprintStatus(s.text, 'active'), 'branch');
    // the stamp of the read before the git work: a Discard, an edit or a second Confirm meanwhile refuses the write
    if (text == null || !writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    send(group, name, { type: 'sprint-confirmed', sprint: name, kind: 'long', branch: sprintBranchName(name) });
    return { code: 200, body: { ok: true, status: 'active', repos: r.repos } };
  };

  /** The Confirm of the proposed sprint `s` on the base branch (checked: no errors, good times): no branch, Kind base. */
  const confirmBase = (group, name, s) => {
    const no = (code, error) => ({ code, body: { error } });
    const cond = ctx.conductorNow();
    if (!cond.ownsConductors()) return no(409, cond.NOT_OWNER);
    const status = setSprintStatus(s.text, 'active');
    const text = status == null ? null : setSprintKind(status, 'base');
    if (text == null || !writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    send(group, name, { type: 'sprint-confirmed', sprint: name });
    return { code: 200, body: { ok: true, status: 'active' } };
  };

  return async (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    const to = b.status;
    if (to !== 'active' && to !== 'paused' && to !== 'ended') return no(400, 'bad status');
    const s = load(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const cur = s.sprint.status;
    let type = to === 'ended' ? 'sprint-ended' : 'sprint-confirmed';
    if (to === 'paused') {
      if (cur !== 'active') return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only an active sprint can pause');
      type = 'sprint-paused';
    } else if (to === 'active' && cur === 'paused') {
      if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
      type = 'sprint-resumed';
    } else if (to === 'active') {
      if (cur !== 'proposed') return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed sprint can be confirmed');
      if (s.sprint.errors.length) return no(409, 'the sprint has errors: ' + s.sprint.errors[0]);
      const late = timeProblem(s, Date.now());
      if (late) return no(409, late);
      if (b.base === true) return confirmBase(group, name, s);
      return confirm(group, name, s);
    } else if (!LIVE_STATUSES.includes(cur)) {
      return no(409, 'sprint ' + name + ' is ' + (cur || 'without a good Status line') + ': only a proposed, active or paused sprint can end');
    }
    // End of a proposal: it never started, so it does not read as a branch sprint after its end (no merge-back)
    const endProposal = to === 'ended' && cur === 'proposed';
    const status = setSprintStatus(s.text, to);
    const text = endProposal && status != null ? setSprintKind(status, 'base') : status;
    if (text == null || !writeIfUnchanged(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    // the end event of a sprint that ran on its branch names the kind, so the conductor runs merge-back
    const kind = type === 'sprint-ended' && !endProposal && s.sprint.kind === 'long' ? { kind: 'long' } : {};
    send(group, name, { type, sprint: name, ...kind });
    return { code: 200, body: { ok: true, status: to } };
  };
}
