import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseJumpLine, jumpSlug, planStamp, recommendJump, jumpPlanText } from '../features/contracts-jump/contracts-jump.mjs';

export const PLAN_ACTIONS_NEEDS = ['prLists', 'planBranch', 'loadWatch', 'projByName', 'gitIn', 'loadJson', 'tilde', 'redact', 'pipelineLive', 'genericRunInfo', 'worktreeOf'];

/** Gives the contracts jump and plan archive actions. */
export function planActionsRoutes(ctx) {
// ---------- actions ----------

// ---------- contracts jump: one jump plan for a watched submodule that is behind ----------
// Guide: docs/plans-dashboard.md, "Contracts jump". Pure helpers: features/contracts-jump/contracts-jump.mjs. The watcher (step 5b) writes
// watch.json `subs`; the checklist shows one card per watched path; Confirm writes one jump plan, never commits it.

/**
 * Gives the jump plans and jump PRs that block a new recommendation for `subPath` of `proj`:
 * each plan in `plansDir` whose `- **Contracts jump**:` line is `subPath` (`{ slug, archived: false, pr, file }`),
 * and each open jump PR that the watcher read (`{ slug, archived: true, pr }`). Open jump PRs that cannot be read
 * give one `{ slug: null, error }`, so an unknown PR state also blocks.
 */
const jumpBlockers = (proj, subPath, sub) => {
  const { prLists, planBranch } = ctx;
  const out = [];
  let names = [];
  try { names = readdirSync(proj.plansDir).filter((n) => n.endsWith('.md')); } catch {}
  const allPrs = (prLists[proj.root] || {}).allByBranch || {};
  for (const n of names) {
    const file = path.join(proj.plansDir, n);
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    if (parseJumpLine(text) !== subPath) continue;
    const slug = n.slice(0, -3);
    const p = allPrs[planBranch(text) || 'auto/' + slug];
    out.push({ slug, archived: false, pr: p ? { number: p.number, state: p.state, url: p.url } : null, file });
  }
  const jp = sub && sub.jumpPrs;
  if (jp && jp.error) out.push({ slug: null, error: jp.error });
  else for (const r of (jp && jp.rows) || []) {
    const slug = String(r.headRefName).replace(/^auto\//, '');
    if (out.some((b) => b.slug === slug)) continue;   // the plan file is still there: one blocker
    out.push({ slug, archived: true, pr: { number: r.number, state: 'OPEN', url: r.url } });
  }
  return out;
};

const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";

/** Gives the three commands that push a jump plan file of `proj` to origin/<base>, one per line. */
const jumpPushText = (proj, base, file, subPath) => [
  'git add -- ' + q(path.relative(proj.root, file)),
  'git commit -m "docs(plans): add contracts jump plan for ' + subPath + '"',
  'git push origin ' + base,
].join('\n');

/**
 * Gives the Contracts jump card of `subPath` of `proj`: the watcher's last check (watch.json `subs`) and the
 * recommendation of recommendJump(). The fields of the check are null when the path was not checked yet.
 */
const jumpCard = (proj, subPath) => {
  const { loadWatch } = ctx;
  const sub = (loadWatch(proj).subs || {})[subPath] || null;
  const s = sub || {};
  const rec = recommendJump(sub, jumpBlockers(proj, subPath, sub));
  return {
    project: proj.name, path: subPath, base: s.base ?? null, branch: s.branch ?? null, pin: s.pin ?? null, tip: s.tip ?? null,
    relation: s.relation ?? null, behind: !!s.behind, upstream: s.upstream ?? null, checkedAt: s.checkedAt ?? null,
    ...rec, error: rec.error || s.error || null,
  };
};

/**
 * Gives the `contracts` field of GET /api/ledger: one card per watched path of each project in `stateProjects`,
 * sorted by project and path. Each blocker with a plan file gets `pushed` (origin/<base> has the file; null when
 * the file is outside the root) and `push` (the push commands).
 */
const jumpCards = async (stateProjects) => {
  const { projByName, gitIn } = ctx;
  const cards = [];
  for (const item of stateProjects) {
    const proj = projByName(item.name);
    if (!proj) continue;
    for (const subPath of proj.watchSubmodules) {
      const card = jumpCard(proj, subPath);
      for (const b of card.blockers) {
        const file = b.file;
        delete b.file;
        if (!file) continue;
        const rel = path.relative(proj.root, file);
        // a folder named "..x" inside the root is inside; only ".." itself or "../…" is outside
        if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) { b.pushed = null; b.push = ''; continue; }
        b.pushed = card.base ? (await gitIn(proj.root, ['cat-file', '-e', 'origin/' + card.base + ':' + rel])).ok : false;
        b.push = card.base ? jumpPushText(proj, card.base, file, subPath) : '';
      }
      cards.push(card);
    }
  }
  return cards.sort((a, b) => (a.project < b.project ? -1 : a.project > b.project ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};

/** Gives the file of the jump plan records of `proj`: slug → the sha256 of the text that jumpConfirm() wrote (plan 3e D6). */
const jumpTrustFile = (proj) => path.join(proj.stateDir, 'jump-plans.json');
/** Gives the jump plan records of `proj` (`{ <slug>: <sha256 hex> }`); a missing or bad file gives {}. */
const loadJumpTrust = (proj) => {
  const { loadJson } = ctx;
  const r = loadJson(jumpTrustFile(proj), null);
  return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
};
/** Saves the sha256 `hash` of the jump plan `slug` of `proj`: a temporary file of this process, then a rename (as conductor.saveGo()). */
const saveJumpTrust = (proj, slug, hash) => {
  const f = jumpTrustFile(proj), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify({ ...loadJumpTrust(proj), [slug]: hash }, null, 2) + '\n');
  renameSync(tmp, f);
};
/**
 * Tells if the plan text `text` of the plan `slug` of `proj` is a jump plan that the server wrote, unchanged (plan 3e
 * D6): its `Contracts jump` line names a watched submodule of `proj`, and the sha256 of `text` equals the record that
 * jumpConfirm() saved. Such a plan needs no validation log for dash push and dash launch.
 */
const jumpPlanTrusted = (proj, slug, text) => {
  const p = parseJumpLine(text);
  if (!p || !proj.watchSubmodules.includes(p)) return false;
  const want = loadJumpTrust(proj)[slug];
  return typeof want === 'string' && want === createHash('sha256').update(text).digest('hex');
};

/**
 * Handles POST /api/contracts/jump for `proj` with `b = { path, prs }`. Sync from the card check to the write,
 * so two Confirms cannot both write. Returns null for a path that is not watched, 'bad prs' for a bad `prs`,
 * `{ ok: false, output }` when the card does not allow a jump, else `{ ok: true, slug, file, output }`.
 */
const jumpConfirm = (proj, b) => {
  const { tilde, redact } = ctx;
  const subPath = String(b.path || '');
  if (!proj.watchSubmodules.includes(subPath)) return null;
  const raw = b.prs;
  if (!Array.isArray(raw) || raw.length > 50 || !raw.every((n) => Number.isInteger(n) && n >= 1 && n <= 9999999)) return 'bad prs';
  const prs = [...new Set(raw)].sort((x, y) => x - y);
  const card = jumpCard(proj, subPath);
  if (card.state === 'unchecked') return { ok: false, output: 'Not checked yet. The watcher checks once a minute.' };
  if (card.state === 'error') return { ok: false, output: 'Cannot jump: ' + card.error };
  if (card.state === 'diverged') return { ok: false, output: 'The pin is ahead of origin/' + card.branch + ' or on another line. No jump is offered.' };
  if (card.state === 'blocked') {
    const bl = card.blockers[0];
    return { ok: false, output: bl.slug ? 'A jump plan is on its way: ' + bl.slug + '. Archive it to get a new recommendation.'
      : 'Cannot read the open PRs of this repo: ' + bl.error + '. No jump is offered until they can be read.' };
  }
  if (!card.base) return { ok: false, output: 'no BASE_BRANCH in auto-pipeline.sh' };
  if (path.resolve(proj.plansDir) !== path.join(proj.root, '.plans'))
    return { ok: false, output: 'A jump plan must go into ' + tilde(path.join(proj.root, '.plans')) + '/: the launcher reads only that folder on origin/' + card.base + '.' };
  const bad = prs.find((n) => !card.recommended.some((p) => p.number === n));
  if (bad !== undefined) return { ok: false, output: 'PR #' + bad + ' is not an open, non-draft PR of ' + (card.upstream || 'the upstream') + ' on ' + card.branch + '.' };
  if (!prs.length && !card.behind) return { ok: false, output: 'Nothing to jump: the pin is not behind origin/' + card.branch + '.' };
  const now = new Date();
  const slug = jumpSlug(subPath, planStamp(now));
  const date = planStamp(now).replace(/^(\d{4})(\d\d)(\d\d)-.*$/, '$1-$2-$3');
  const text = jumpPlanText({ subPath, branch: card.branch, base: card.base, upstream: card.upstream, prs, pin: card.pin, tip: card.tip, date });
  const file = path.join(proj.plansDir, slug + '.md');
  try {
    mkdirSync(proj.plansDir, { recursive: true });
    writeFileSync(file, text, { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') return { ok: false, output: 'A plan with this name exists. Try again in one second.' };
    return { ok: false, output: 'Cannot write ' + tilde(file) + ': ' + ((e && e.code) || 'unknown') };
  }
  // the trust record of the server's own text (plan 3e D6), only after the write: a refused write (a plan with this
  // name exists) must not replace the record of that plan. A failed save only costs the exception
  try { saveJumpTrust(proj, slug, createHash('sha256').update(text).digest('hex')); } catch (e) {
    console.log('contracts jump ' + proj.name + ': cannot save the jump plan record (' + redact(String((e && e.code) || (e && e.message) || e)) + ')');
  }
  const output = [
    'Wrote ' + path.relative(proj.root, file) + '. ' + (prs.length && card.upstream
      ? 'It starts by itself when ' + prs.map((n) => '#' + n).join(', ') + (prs.length === 1 ? ' is' : ' are') + ' merged.'
      : 'Launch it by hand after the push.'),
    'Push it to origin/' + card.base + ' first, in ' + tilde(proj.root) + ', on branch ' + card.base + ':',
    jumpPushText(proj, card.base, file, subPath),
  ].join('\n');
  return { ok: true, slug, file: tilde(file), output };
};
const archivePlan = async (proj, slug) => {
  const { pipelineLive, genericRunInfo, worktreeOf } = ctx;
  const live = proj.hasPipeline ? await pipelineLive(proj, slug) : genericRunInfo(proj, slug).live;
  if (live) return { ok: false, output: 'A session for this plan is still running.' };
  if (proj.hasPipeline && existsSync(worktreeOf(proj, slug)))
    return { ok: false, output: 'Worktree still exists — run Clean up first, then archive.' };
  const src = path.join(proj.plansDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Plan file not found.' };
  mkdirSync(proj.doneDir, { recursive: true });
  renameSync(src, path.join(proj.doneDir, slug + '.md'));
  return { ok: true, output: `Moved to ${path.join(proj.doneDir, slug + '.md')} — commit the move if the folder is tracked.` };
};
const unarchivePlan = (proj, slug) => {
  const src = path.join(proj.doneDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Archived plan not found.' };
  const dst = path.join(proj.plansDir, slug + '.md');
  if (existsSync(dst)) return { ok: false, output: 'An active plan with this name already exists.' };
  renameSync(src, dst);
  return { ok: true, output: 'Moved back to active plans.' };
};

  return { routes: [], jumpCards, jumpPlanTrusted, jumpConfirm, archivePlan, unarchivePlan };
}
