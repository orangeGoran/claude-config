// The culprit search and the follow-up ticket of a red branch suite (features/test-line/branch-suite.mjs calls them).
// The search runs each failed test file alone at the first-parent commits since the last green tip, by halves (a
// bisect), and names the first failing merge and its PR. The ticket is one GitHub issue per turn to red, with the label
// from-pipeline and a marker line. Both report only: nothing is planned, fixed or launched.
// Guide: docs/plans-dashboard.md, "Test line" → "Branch suites".
import { existsSync } from 'node:fs';
import path from 'node:path';
import { MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { redact } from '../../core/watch.mjs';
import { CHECK_SLOT, ONE_MS } from './branch-suite-core.mjs';
import { bisectNext, prOfSubject, noPaths, ticketTitle, ticketBody, markerOf } from './culprit-core.mjs';

/** The most failed files that one culprit search looks at. */
export const CULPRIT_FILES_MAX = 3;
/** The time of one culprit search; checked before each bisect step, so one step can pass it. */
export const CULPRIT_MS = 2 * 3600000;
/** The longest commit title kept in a culprit item. */
const TITLE_MAX = 120;
/** A GitHub issue URL; group 1 is the issue number. */
const ISSUE_URL = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/(\d+)$/;

const log = (text) => console.log('branch suite: ' + redact(String(text)));
const short = (sha) => String(sha ?? '').slice(0, 7);

/**
 * Gives the PR number of the commit `sha`: from its subject (prOfSubject()), else, with a `repo`, from
 * `gh api repos/<repo>/commits/<sha>/pulls` (the first PR). A failed call or no number gives null.
 */
export async function prOf(ctx, proj, repo, sha, subject) {
  const n = prOfSubject(subject);
  if (n != null) return n;
  if (!repo) return null;
  try {
    const r = await ctx.gh(proj, ['api', 'repos/' + repo + '/commits/' + sha + '/pulls', '--jq', '.[0].number']);
    if (!r || !r.ok) return null;
    const v = Number(String(r.out || '').trim());
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch { return null; }
}

/**
 * Finds the merge that most likely broke each failed test file of a red run. Rules:
 * - No `green` (no green run before) or `green === tip` → no run, only the reason.
 * - The merges are the first-parent commits `green..tip` (C1…Cn); C1^1 must be `green`. n = 1 → C1, with no run.
 * - For each of the first CULPRIT_FILES_MAX files: a bisect over C0 (green, passes) … Cn (tip, fails); each step runs
 *   `checkout(sha)`, `install(wt)`, then `child('culprit', node, [check-slot.mjs, 'one', file], wt, flakyOut(i), ONE_MS)`.
 *   A file that does not exist at a commit passes there. Exit 0 passes, exit 1 fails, else the file ends with its reason.
 * - The whole search stops after CULPRIT_MS (checked before each step).
 * `checkout(sha)` and `install(wt)` give a `stopped` result `{ reason }` or null; the caller binds them, so this module
 * does not import branch-suite.mjs. Gives `{ culprit, culpritReason }` and never rejects. `culprit` items are
 * `{ file, sha, pr, title }` or `{ file, reason }`.
 * Example: green a1b2c3d, red e4f5a6b, merges b2c3d4e, c3d4e5f (Invoice filter (#41)), e4f5a6b; the file fails from
 * c3d4e5f on → runs at b2c3d4e (pass) and c3d4e5f (fail) → `[{ file, sha: 'c3d4e5f…', pr: 41, title: 'Invoice filter (#41)' }]`.
 */
export async function culpritSearch({ ctx, proj, repo, branch, wt, child, checkout, install, green, tip, failed, flakyOut, now = Date.now }) {
  // outside the try: an error in a later file keeps the culprits already found
  const culprit = [];
  try {
    if (!green) return { culprit: [], culpritReason: 'no green run of ' + branch + ' before this one' };
    if (green === tip) return { culprit: [], culpritReason: 'the red tip is the last green tip ' + short(green) + ': no merge to search' };
    const list = await ctx.gitRaw(wt, ['rev-list', '--first-parent', '--reverse', green + '..' + tip]);
    const shas = list && list.ok ? String(list.out || '').split('\n').map((s) => s.trim()).filter(Boolean) : [];
    if (!shas.length) return { culprit: [], culpritReason: 'cannot read the merges since ' + short(green) };
    const parent = await ctx.gitRaw(wt, ['rev-parse', shas[0] + '^1']);
    if (!parent || !parent.ok || String(parent.out || '').trim() !== green) {
      return { culprit: [], culpritReason: 'the last green tip ' + short(green) + ' is not on the first-parent line of ' + branch };
    }
    const C = [green, ...shas], n = shas.length, start = now();
    const files = Array.isArray(failed) ? failed : [];
    let culpritReason = null;
    for (let i = 0; i < files.length; i++) {
      const file = files[i].file;
      if (i >= CULPRIT_FILES_MAX) { culprit.push({ file, reason: 'not searched (only the first ' + CULPRIT_FILES_MAX + ' files are)' }); continue; }
      if (culpritReason) { culprit.push({ file, reason: culpritReason }); continue; }
      let lo = 0, hi = n, mid, reason = null;
      while ((mid = bisectNext(lo, hi)) != null) {
        if (now() - start > CULPRIT_MS) { culpritReason = 'the culprit search took more than 2 hours'; reason = culpritReason; break; }
        const sha = C[mid];
        const co = await checkout(sha);
        if (co) { reason = co.reason || 'cannot check out ' + short(sha); break; }
        const inst = await install(wt);
        if (inst) { reason = inst.reason || 'install failed at ' + short(sha); break; }
        if (!existsSync(path.join(wt, file))) { lo = mid; continue; }
        if (!existsSync(path.join(wt, CHECK_SLOT))) { reason = 'no check-slot.mjs at ' + short(sha); break; }
        const r = await child('culprit', process.execPath, [CHECK_SLOT, 'one', file], wt, flakyOut(i), ONE_MS);
        if (r.timedOut) { reason = 'the run of ' + file + ' at ' + short(sha) + ' timed out'; break; }
        if (r.code === 0) lo = mid;
        else if (r.code === 1) hi = mid;
        else { reason = 'the run of ' + file + ' at ' + short(sha) + ' ended with exit ' + r.code; break; }
      }
      if (reason) { culprit.push({ file, reason }); continue; }
      const sha = C[hi];
      const s = await ctx.gitRaw(wt, ['log', '-1', '--format=%s', sha]);
      const subject = s && s.ok ? String(s.out || '').trim() : '';
      culprit.push({ file, sha, pr: await prOf(ctx, proj, repo, sha, subject), title: noPaths(redact(subject)).slice(0, TITLE_MAX) });
    }
    return { culprit, culpritReason };
  } catch (e) {
    log((proj && proj.name) + ' ' + branch + ': culprit search: ' + ((e && e.message) || e));
    return { culprit, culpritReason: 'the culprit search stopped with an error: see the dashboard log' };
  }
}

/**
 * Finds the follow-up ticket with the exact `marker` line on `repo`: reads the newest 100 issues with the label
 * from-pipeline and takes the first one of a person with write access (MEMBER_ASSOCIATIONS) whose body has the marker
 * line and whose URL is an issue URL. Gives `{ ok: true, url }`, `{ ok: true, url: null }` (no hit) or `{ ok: false }`.
 */
export async function findTicket(ctx, proj, repo, marker) {
  try {
    const r = await ctx.gh(proj, ['api', 'repos/' + repo + '/issues', '-X', 'GET', '-f', 'labels=from-pipeline', '-f', 'state=all',
      '-f', 'sort=created', '-f', 'direction=desc', '-f', 'per_page=100', '--jq', '[.[] | {url: .html_url, body, association: .author_association}]']);
    if (!r || !r.ok) return { ok: false };
    const rows = JSON.parse(String(r.out || ''));
    if (!Array.isArray(rows)) return { ok: false };
    const hit = rows.find((x) => x && MEMBER_ASSOCIATIONS.includes(x.association) && ISSUE_URL.test(String(x.url || ''))
      && String(x.body || '').split('\n').some((l) => l.trim() === marker));
    return { ok: true, url: hit ? hit.url : null };
  } catch { return { ok: false }; }
}

/**
 * Does the next step of the follow-up ticket of the branch entry `entry` of `branch` and gives the new `ticket` value:
 * - no GitHub repo → `failed` (`no GitHub repo`), no gh call;
 * - `creating` (a create was tried) → findTicket(): a hit is `made`; else `failed` (the result is not known), no create;
 * - `todo` → `save({ tip, state: 'creating', at })` first (false → the ticket as it is, no gh call), then
 *   `gh label create from-pipeline` (its result is not read) and `gh issue create`: a URL is `made`, `gh is not
 *   installed` or `gh is not logged in` is `failed`, any other failure stays `creating` with its error;
 * - any other state → the ticket as it is.
 * Example: `{ tip: 'e4f5a6b…', state: 'todo' }` → `{ tip, state: 'made', url: '…/issues/52', ref: 'example/acme-web#52' }`.
 */
export async function suiteTicket(ctx, proj, branch, entry, save) {
  const t = entry && entry.ticket;
  if (!t || (t.state !== 'todo' && t.state !== 'creating')) return t ?? null;
  const tip = t.tip, repo = ctx.repoOf(proj.issuesUrl);
  if (!repo) return { tip, state: 'failed', error: 'no GitHub repo' };
  const marker = markerOf(proj.name, branch, tip);
  const made = (url, n) => ({ tip, state: 'made', url, ref: repo + '#' + n });
  if (t.state === 'creating') {
    const f = await findTicket(ctx, proj, repo, marker);
    if (f.ok && f.url) return made(f.url, f.url.match(ISSUE_URL)[1]);
    return { tip, state: 'failed', error: 'the create result is not known: look for the marker ' + marker + ' on ' + repo
      + ' (only the newest 100 from-pipeline issues were read)' + (t.error ? '; ' + t.error : '') };
  }
  const at = new Date().toISOString();
  // the record proves that a create was tried: written before the create
  if (!(await save({ tip, state: 'creating', at }))) return t;
  await ctx.gh(proj, ['label', 'create', 'from-pipeline', '--repo', repo, '--color', '5319E7', '--description', 'Opened by a pipeline run']);
  const e = entry || {};
  const c = await ctx.gh(proj, ['issue', 'create', '--repo', repo, '--title', ticketTitle(proj.name, branch, tip, e.failed),
    '--label', 'from-pipeline', '--body', ticketBody({ project: proj.name, branch, tip, failed: e.failed, flaky: e.flaky, counts: e.counts,
      culprit: e.culprit, culpritReason: e.culpritReason, reason: e.reason })]);
  if (!c || !c.ok) {
    const cause = ctx.ghProblem(String((c && c.output) || ''));
    // a failure that surely made no request
    if (cause === 'gh is not installed' || cause === 'gh is not logged in') return { tip, state: 'failed', error: cause };
    return { tip, state: 'creating', at, error: 'the create failed: ' + noPaths(redact(cause)) };
  }
  const last = String(c.out || '').trim().split('\n').at(-1).trim();
  const m = last.match(ISSUE_URL);
  if (!m) return { tip, state: 'creating', at, error: 'gh gave no issue URL' };
  return made(last, m[1]);
}
