// The holds of a plan in the launch line that can come after ▶ Launch: a sprint rule, the merge wait of a sprint branch,
// a question for the PO, and an origin copy that cannot be fetched or read. A sprint hold or a question that was there at
// ▶ Launch does not count: the owner launched the plan with it. The merge wait always counts: the launcher skips the plan.
// routes.mjs calls it for each start from the line. Guide: docs/plans-dashboard.md, "Launch queue".
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { redact } from '../../core/watch.mjs';
import { fetchOrigin, readOriginPlan } from '../../core/origin-plan.mjs';

const FAILED = 'a hold check failed';
const listOf = (v) => (Array.isArray(v) ? v : []);
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Makes the hold checks of the launch line from the server context `ctx` (`poQuestions`, `pipelineBase`, `gitRaw`,
 * `conductorNow`, `sprintsNow` and `GATE_FRESH_MS`). No function throws. Gives an object with these keys:
 * - `atLaunch(proj, slug)`: the holds that are there at ▶ Launch, `{ sprint, po }`: they do not count later.
 * - `gone(proj, item)`: the `holds` of a queue item without the sprint reasons that ended, or null when nothing changed.
 * - `check(proj, item, cache)`: async; reads the holds that need git, `{ text, sprint, merge, poOrigin, error }`.
 * - `reasonNow(proj, item, seen)`: why the plan must not start now, or null; `seen` is the result of `check()`.
 * - `note(item, reason)`, `reasonOf(item)`: keep and read the reason of the last check, for the row of the plan.
 * Example: the sprint demo is paused after ▶ Launch → `reasonNow()` gives `the plan's sprint demo is paused`.
 */
export function lineHolds(ctx) {
  const notes = new Map();   // <project>/<slug> -> { id, reason, at }
  const log = (what, project, slug, e) => console.log(`launch queue: ${what} of ${project}/${slug} failed: ${redact(e?.message || String(e))}`);
  const fileOf = (proj, slug) => path.join(proj.plansDir, slug + '.md');

  // the sprint reasons of a plan text now; sprintHold() gives a Sprint and Base problem first and then hides a pause
  const sprintReasons = (proj, text) => {
    if (!proj.group) return [];
    const conductor = ctx.conductorNow();
    const why = conductor.sprintHold(proj.group, text, proj.name);
    return [...new Set([...(why ? [why] : []), ...(conductor.sprintPaused(proj.group, text) ? ["the plan's sprint is paused"] : [])])];
  };

  const atLaunch = (proj, slug) => {
    let text;
    try { text = readFileSync(fileOf(proj, slug), 'utf8'); } catch { return { sprint: [], po: [] }; }
    try { return { sprint: sprintReasons(proj, text), po: ctx.poQuestions(text) }; }
    catch (e) { log('the hold check at the launch', proj.name, slug, e); return { sprint: [], po: [] }; }
  };

  const gone = (proj, item) => {
    const saved = listOf(item.holds?.sprint);
    if (!saved.length) return null;
    try {
      const now = sprintReasons(proj, readFileSync(fileOf(proj, item.slug), 'utf8'));
      const left = saved.filter((r) => now.includes(r));
      return left.length === saved.length ? null : { ...item.holds, sprint: left };
    } catch (e) { log('the check of the saved holds', item.project, item.slug, e); return null; }
  };

  const check = async (proj, item, cache) => {
    const seen = { text: null, sprint: [], merge: null, poOrigin: [], error: null };
    try { seen.text = readFileSync(fileOf(proj, item.slug), 'utf8'); }
    catch { return { ...seen, error: 'cannot read the plan file' }; }
    try {
      seen.sprint = sprintReasons(proj, seen.text);
      const git = { gitRaw: ctx.gitRaw, existsSync }, base = ctx.pipelineBase(proj), key = proj.root + '\0' + base;
      // the newest origin copy, one fetch per repo and base: the launcher fetches too, so no check may read an old copy
      if (!cache.has(key)) cache.set(key, await fetchOrigin(git, { root: proj.root, base }));
      if (cache.get(key) === 'failed') return { ...seen, error: 'cannot fetch origin/' + base + ': tried again at the next check' };
      // a new Map per plan: mergeCheck() keeps the sprint files in it, and a later plan must read them again
      if (proj.group) seen.merge = (await ctx.sprintsNow().mergeCheck(proj, item.slug, seen.text, new Map())) || null;
      const copy = await readOriginPlan(git, { root: proj.root, base, rel: path.relative(proj.root, fileOf(proj, item.slug)) });
      if (copy.state === 'unreadable') return { ...seen, error: 'cannot read the plan on origin/' + base };
      if (copy.state === 'text') seen.poOrigin = ctx.poQuestions(copy.text);
      return seen;
    } catch (e) { log('the hold check', item.project, item.slug, e); return { ...seen, error: FAILED }; }
  };

  const reasonNow = (proj, item, seen) => {
    if (seen.error) return seen.error;
    try {
      const text = readFileSync(fileOf(proj, item.slug), 'utf8');
      if (text !== seen.text) return 'the plan changed: checked again at the next check';
      if (seen.merge) return seen.merge;
      const sprint = sprintReasons(proj, text), known = listOf(item.holds?.sprint), asked = listOf(item.holds?.po);
      const why = sprint.find((r) => !known.includes(r));
      if (why) return why;
      // check() asked for the merge with other sprint files: the merge wait can be missing
      if (!sameList(sprint, seen.sprint)) return 'the sprint changed: checked again at the next check';
      if (ctx.poQuestions(text).some((q) => !asked.includes(q))) return 'waits for the PO';
      if (seen.poOrigin.some((q) => !asked.includes(q)))
        return 'the plan on origin/' + ctx.pipelineBase(proj) + ' has a question for the PO: push or pull it';
      return null;
    } catch (e) { log('the hold check', item.project, item.slug, e); return FAILED; }
  };

  const keyOf = (item) => item.project + '/' + item.slug;
  const note = (item, reason) => {
    if (reason) notes.set(keyOf(item), { id: item.id, reason, at: Date.now() });
    else notes.delete(keyOf(item));
  };
  const reasonOf = (item) => {
    const n = notes.get(keyOf(item));
    return n && n.id === item.id && Date.now() - n.at <= ctx.GATE_FRESH_MS ? n.reason : null;
  };

  return { atLaunch, gone, check, reasonNow, note, reasonOf };
}
