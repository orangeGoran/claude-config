import path from 'node:path';
import { readFileSync, writeFileSync, renameSync, readdirSync, unlinkSync } from 'node:fs';
import { redact } from '../../core/watch.mjs';
import { prsToUpdate, movedReport, STACK_CLOSED_TEXT } from '../../core/pr-update.mjs';

export const WATCHER_STACK_NEEDS = ['gh', 'ghProblem', 'listOpenPrs', 'saveWatch', 'addEvents', 'notifyMac', 'notifyParts', 'selQuery', 'fence', 'safeName', 'LOST_LOCK'];

/**
 * Builds the stack step of the watcher. `prUpdateBusy`, `prUpdateHeld` and `holdPrLock` come from the built PR update
 * module, so one busy rule and one lock serve both steps. Returns `{ routes: [], followStacks }`.
 */
export function watcherStackRoutes(ctx, { prUpdateBusy, prUpdateHeld, holdPrLock }) {
const { gh, ghProblem, listOpenPrs, saveWatch, addEvents, notifyMac, notifyParts, selQuery, fence, safeName, LOST_LOCK } = ctx;
const STACK_MAX_MS = 24 * 60 * 60 * 1000;   // a stack entry that is not done in this time goes (as PR_UPDATE_MAX_MS)
const STACK_LAG_MS = 2 * 60 * 1000;          // GitHub's open-PR list can lag behind its own move for this time
const PARENT_JQ = '{merged_at, state, baseRefName: .base.ref, headRefName: .head.ref, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}';
const STACKED_JQ = '{state, baseRefName: .base.ref, headRefName: .head.ref, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}';
const FINAL_BASE_LINE = /^\s*[-*]\s*\*\*Final base\*\*:\s*(.*?)\s*$/m;

// ---- the stack step: a stacked PR follows its parent PR after a merge or a close ----
// No LLM and no owner prompt (docs/plans-dashboard.md, "Waits for and the event watcher").
/** Tells if two repo names are the same repo (case-insensitive). A missing name counts as a fork. */
const sameRepo = (a, b) => typeof a === 'string' && typeof b === 'string' && a !== '' && a.toLowerCase() === b.toLowerCase();
/** Reads one PR with a jq filter. Returns `{ pr }` or `{ failed: reason }`. */
const readPr = async (proj, number, jq) => {
  const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + number, '--jq', jq]);
  if (!r.ok) return { failed: 'cannot read PR #' + number + ': ' + ghProblem(r.output) };
  let j = null;
  try { j = JSON.parse(r.out); } catch {}
  return j && typeof j === 'object' ? { pr: j } : { failed: 'gh gave no PR data' };
};
/** Gives the value of the `- **Final base**:` line of a run report with no backticks, or null. */
const finalBaseOf = (text) => {
  const m = String(text || '').match(FINAL_BASE_LINE);
  return m ? m[1].replace(/^`(.*)`$/, '$1').trim() || null : null;
};
const reportFile = (proj, slug) => path.join(proj.autoRunsDir, slug + '.md');
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
/** Writes a run report through a temporary file in the same folder and a rename, so a reader never sees half a file. */
const writeReport = (file, text) => {
  fence();
  const tmp = file + '.' + process.pid + '.tmp';
  try { writeFileSync(tmp, text); renameSync(tmp, file); } catch (err) { try { unlinkSync(tmp); } catch {} throw err; }
};
/** Tells if the step must wait for a plan: a PR update holds it, or a run, a chat, a Push or a Discard works on it. */
const busy = async (proj, slug, bySlug) => prUpdateHeld(proj, slug) || await prUpdateBusy(proj, slug, bySlug.get(slug), Date.now());
/** Rings one notification for a stacked PR of a plan. */
const ring = (proj, slug, bySlug, number, what, detail) =>
  notifyMac(proj, notifyParts(proj, slug, { ...bySlug.get(slug), pr: { number } }, what, detail), selQuery(proj, slug));

/**
 * Watcher step 8a: works the `stacks` queue of `watch.json` (one entry per merged or closed parent PR of an `auto/`
 * branch). A merged parent: each open same-repo `auto/` PR on the parent branch moves to the parent's base, its run
 * report gets the new Base, and with `autoUpdatePrs` it is queued for the PR update. A closed parent: each such PR gets
 * one comment. Each key in `done` is saved before its event, and each event before its notification, so a crash can lose
 * an event, never repeat one. A failed read keeps the entry for the next tick, for at most STACK_MAX_MS.
 */
const followStacks = async (proj, next, bySlug) => {
  for (const [branch, e] of Object.entries(next.stacks || {})) {
    const drop = () => { delete next.stacks[branch]; saveWatch(proj, next); };
    if (!e || typeof e !== 'object' || !branch.startsWith('auto/') || (e.kind !== 'merged' && e.kind !== 'closed')) { drop(); continue; }
    if (!e.done || typeof e.done !== 'object') e.done = {};
    const done = e.done, merged = e.kind === 'merged';
    const expired = !(Date.now() - Date.parse(e.at) <= STACK_MAX_MS);
    // 1. the open PRs on the parent branch
    const list = await listOpenPrs(proj, branch);
    if (!list.ok) {
      if (expired) drop();
      else { e.lastReason = redact('cannot read the open PRs on ' + branch + ': ' + list.output); saveWatch(proj, next); }
      continue;
    }
    const stacked = prsToUpdate(list.prs, { number: e.number, branch, base: branch }).filter((it) => !done['#' + it.number]);
    // 2. an entry that is not done in 24 hours goes: one event and one notification per stacked PR that is left
    if (expired) {
      drop();
      const why = e.lastReason ? ': ' + e.lastReason : '';
      const evs = stacked.map((it) => merged
        ? { type: 'stack-moved', number: it.number, branch: it.branch, from: branch, to: e.base || null, parent: e.number ?? null,
          result: 'failed', reason: redact('not moved for 24 hours' + why) }
        : { type: 'stack-parent-closed', number: it.number, branch: it.branch, parent: e.number ?? null, from: branch,
          comment: 'failed: not posted for 24 hours' });
      if (evs.length) addEvents(proj, evs);
      for (const ev of evs) {
        ring(proj, ev.branch.slice(5), bySlug, ev.number, merged ? 'PR not moved' : 'parent PR closed',
          merged ? ev.reason + '. Move it by hand.' : 'PR #' + ev.parent + ' was closed without a merge. ' + STACK_CLOSED_TEXT);
      }
      continue;
    }
    // 3. the run reports that still name the parent branch as their Base (merged only); `retry` is a report whose
    // write failed after the move (its event is out already), so the scan (6) writes it again with no second event
    const reportOpen = (slug) => !done['report:' + slug] || done['report:' + slug] === 'retry';
    const reports = !merged ? [] : (() => {
      let names = [];
      try { names = readdirSync(proj.autoRunsDir); } catch {}
      return names.filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3))
        .filter((slug) => safeName(slug) && reportOpen(slug));
    })();
    // movedReport() is not null exactly when the Base line names `branch`
    const named = reports.filter((slug) => movedReport(readText(reportFile(proj, slug)) || '', branch, branch) !== null);
    if (!stacked.length && !named.length) { drop(); continue; }
    // 4. the parent PR, read again: only a same-repo parent of this branch in the state of the kind acts
    const pr = await readPr(proj, e.number, PARENT_JQ);
    if (pr.failed) { e.lastReason = redact(pr.failed); saveWatch(proj, next); continue; }
    const p = pr.pr, parentBase = typeof p.baseRefName === 'string' ? p.baseRefName : '';
    const kindOk = merged ? !!p.merged_at : p.state === 'closed' && !p.merged_at;
    if (!sameRepo(p.headRepo, p.baseRepo) || p.headRefName !== branch || !kindOk || !parentBase) { drop(); continue; }
    let keep = false;
    const waiting = new Set();
    const wait = (slug, reason) => { keep = true; if (slug) waiting.add(slug); e.lastReason = redact(reason); };
    const mark = (key, value) => { done[key] = value; saveWatch(proj, next); };
    if (!merged) {
      // C8: one comment per stacked PR; the done key is saved before the comment, so a crash never posts it twice
      for (const it of stacked) {
        const slug = it.branch.slice(5);
        mark('#' + it.number, 'commented');
        fence();
        const c = await gh(proj, ['api', '-X', 'POST', 'repos/{owner}/{repo}/issues/' + it.number + '/comments', '-f', 'body=' + STACK_CLOSED_TEXT]);
        const comment = c.ok ? 'posted' : 'failed: ' + redact(ghProblem(c.output));
        addEvents(proj, [{ type: 'stack-parent-closed', number: it.number, branch: it.branch, parent: e.number, from: branch, comment }]);
        ring(proj, slug, bySlug, it.number, 'parent PR closed', 'PR #' + e.number + ' was closed without a merge. ' + STACK_CLOSED_TEXT);
      }
      drop();
      continue;
    }
    const update = proj.autoUpdatePrs ? 'queued' : 'off';
    const queue = (it) => {
      if (proj.autoUpdatePrs) next.prUpdates[it.branch] = { ...next.prUpdates[it.branch], number: it.number, base: parentBase,
        after: e.number, at: new Date().toISOString(), head: it.head };
    };
    const failed = (it, slug, reason) => {
      mark('#' + it.number, 'failed');
      const ev = { type: 'stack-moved', number: it.number, branch: it.branch, from: branch, to: parentBase, parent: e.number,
        result: 'failed', reason: redact(reason) };
      addEvents(proj, [ev]);
      if (slug) ring(proj, slug, bySlug, it.number, 'PR not moved', ev.reason + '. Move it by hand.');
    };
    // one stacked PR of step 5, under the plan's PR update lock (holdPrLock), so a Launch, Resume, Push, Discard or
    // chat cannot start between the busy check and the report write
    const moveOne = async (it, slug) => {
      if (await prUpdateBusy(proj, slug, bySlug.get(slug), Date.now())) { wait(slug, 'busy'); return; }
      const file = reportFile(proj, slug), text = readText(file);
      if (text === null) { failed(it, slug, 'no run report'); return; }
      const fb = finalBaseOf(text);
      if (fb !== parentBase) { failed(it, slug, fb ? 'final base ' + fb + ' is not ' + parentBase : 'no final base in the run report'); return; }
      const fresh = await readPr(proj, it.number, STACKED_JQ);
      if (fresh.failed) { wait(slug, fresh.failed); return; }
      const s = fresh.pr;
      // the owner moved or closed it: no event (a PR on the parent's base already goes to the report scan below)
      if (s.state !== 'open' || s.headRefName !== it.branch || !sameRepo(s.headRepo, s.baseRepo) || s.baseRefName !== branch) {
        mark('#' + it.number, 'gone');
        return;
      }
      fence();
      const r = await gh(proj, ['api', '-X', 'PATCH', 'repos/{owner}/{repo}/pulls/' + it.number, '-f', 'base=' + parentBase]);
      if (!r.ok) { wait(slug, 'cannot move PR #' + it.number + ': ' + ghProblem(r.output)); return; }
      queue(it);
      mark('#' + it.number, 'moved');
      // the report is read again after the awaits above, so a line that a run wrote in the meantime stays
      const now = readText(file), moved = now === null ? null : movedReport(now, branch, parentBase);
      let report = 'none';
      if (moved !== null) {
        try { writeReport(file, moved); report = 'rewritten'; } catch (err) {
          if (err === LOST_LOCK) throw err;
          // the entry stays and the key says `retry`: the report scan (6) of a later tick writes it again, with no event
          report = 'none';
          wait(slug, 'cannot write the run report: ' + (err && err.code || 'error'));
          mark('report:' + slug, 'retry');
        }
      }
      if (done['report:' + slug] !== 'retry') mark('report:' + slug, report);
      addEvents(proj, [{ type: 'stack-moved', number: it.number, branch: it.branch, from: branch, to: parentBase, parent: e.number,
        result: 'moved', report, update }]);
    };
    // 5. C6: move each stacked PR to the parent's base
    for (const it of stacked) {
      const slug = it.branch.slice(5);
      if (!safeName(slug)) { failed(it, null, 'not a plan branch'); continue; }
      if (await busy(proj, slug, bySlug)) { wait(slug, 'busy'); continue; }
      const release = holdPrLock(proj, slug);
      if (!release) { wait(slug, 'busy'); continue; }
      try { await moveOne(it, slug); } finally { release(); }
    }
    // 6. C7: a report that still names the parent branch, of a PR that is on the parent's base already
    let open = null;
    for (const slug of named) {
      if (waiting.has(slug) || !reportOpen(slug)) continue;
      const retry = done['report:' + slug] === 'retry';
      const file = reportFile(proj, slug), text = readText(file);
      if (text === null || finalBaseOf(text) !== parentBase || movedReport(text, branch, parentBase) === null) continue;
      if (!open) {
        open = await listOpenPrs(proj, parentBase);
        if (!open.ok) { open = null; wait(null, 'cannot read the open PRs on ' + parentBase); break; }
      }
      // busy first: a live run with no PR yet opens its PR later, so its report key must stay open
      if (await busy(proj, slug, bySlug)) { wait(slug, 'busy'); continue; }
      const row = prsToUpdate(open.prs, { number: e.number, branch, base: parentBase }).find((x) => x.branch === 'auto/' + slug);
      if (!row) {
        // the list can lag behind GitHub's own move: the key stays open for STACK_LAG_MS after the parent's merge
        if (Date.now() - Date.parse(e.at) < STACK_LAG_MS) { wait(slug, 'no open PR of auto/' + slug + ' on ' + parentBase + ' yet'); continue; }
        mark('report:' + slug, 'none');
        continue;
      }
      // no await from the busy check to the write below, so no start can come in between
      const now = readText(file), moved = now === null ? null : movedReport(now, branch, parentBase);
      if (moved === null) { mark('report:' + slug, 'none'); continue; }
      // the queue is saved before the write: after a crash in between, the report still names the parent branch,
      // so the next tick finds it again and keeps the queued update
      // a retry comes after a move that queued the update already
      if (!retry && !next.prUpdates[row.branch]) { queue(row); saveWatch(proj, next); }
      try { writeReport(file, moved); } catch (err) {
        if (err === LOST_LOCK) throw err;
        wait(slug, 'cannot write the run report: ' + (err && err.code || 'error'));
        continue;
      }
      mark('report:' + slug, 'rewritten');
      if (!retry) addEvents(proj, [{ type: 'stack-moved', number: row.number, branch: row.branch, from: branch, to: parentBase, parent: e.number,
        result: 'already-moved', report: 'rewritten', update }]);
    }
    if (keep) saveWatch(proj, next);
    else drop();
  }
};

  return { routes: [], followStacks };
}
