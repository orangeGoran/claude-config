import path from 'node:path';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { redact, runningCount, upgradeStale } from '../../core/watch.mjs';
import { launcherBase, submoduleBranch, repoKey, jumpPathPart, subKey } from '../contracts-jump/contracts-jump.mjs';

/** The server context keys used by the watcher conditions. */
export const WATCHER_CONDITIONS_NEEDS = ['DASH_REPO', 'PR_JQ', 'STALE_RUN_MS', 'LOST_LOCK', 'gh', 'ghProblem', 'gitIn', 'gitRaw', 'planBase', 'planBranch', 'pipelineModes', 'prLists', 'bootstrapRunOf', 'bootstrapStatus', 'bootstrapCache', 'longSprints', 'sprintGone'];

/** Gives the watcher condition and submodule checks. */
export function watcherConditionsRoutes(ctx) {
const { DASH_REPO, PR_JQ, STALE_RUN_MS, LOST_LOCK, gh, ghProblem, gitIn, gitRaw, planBase, planBranch, pipelineModes, prLists, longSprints, sprintGone } = ctx;
// PR_JQ plus the change time the watcher compares, and the head and base repos that headMoves() compares (as OPEN_PR_JQ)
const WATCH_PR_JQ = PR_JQ.replace(/\}\]$/, ', updatedAt: .updated_at, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}]');

// a condition names its project by `name`, else by a `short` that only one project has
const findProject = (ref, projects) => {
  const named = projects.find((p) => p.name === ref);
  if (named) return { proj: named };
  const shorts = projects.filter((p) => p.short && p.short === ref);
  if (shorts.length === 1) return { proj: shorts[0] };
  return { reason: shorts.length ? 'two projects have this short name' : 'unknown project' };
};
// one git or gh call per key per tick, shared by every plan that asks
const once = (cache, key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
/**
 * Checks one `Waits for:` condition of a plan. Returns `{ met, error, fix }`: `error` is a short,
 * redacted reason or null; `fix` is true when the owner must change something.
 */
const checkCondition = async (proj, planText, cond, cache, projects) => {
  const fail = (error, fix) => ({ met: false, error: redact(error), fix });
  if (cond.kind === 'bad') return fail('cannot read this condition', true);
  if (cond.kind === 'pr' || cond.kind === 'plan') {
    const f = findProject(cond.project, projects);
    if (!f.proj) return fail(f.reason, true);
    const other = f.proj;
    if (cond.kind === 'pr') {
      const r = await once(cache, 'pr ' + other.root + ' ' + cond.number,
        () => gh(other, ['api', 'repos/{owner}/{repo}/pulls/' + cond.number, '--jq', '{merged_at}']));
      if (!r.ok) return fail(ghProblem(r.output), false);
      try { return { met: !!JSON.parse(r.out).merged_at, error: null }; } catch { return fail('gh gave no PR data', false); }
    }
    let branch = null, found = false;
    for (const d of [other.plansDir, other.doneDir])
      try { branch = planBranch(readFileSync(path.join(d, cond.slug + '.md'), 'utf8')); found = true; break; } catch {}
    const list = prLists[other.root] || {};
    if (list.error) return fail(list.error, false);
    const pr = (list.allByBranch || {})[branch || 'auto/' + cond.slug];
    // a slug with a typo has no plan file and no PR: say so, or the plan waits for ever in silence
    if (!found && !pr) return fail('unknown plan', true);
    return { met: !!pr && pr.state === 'MERGED', error: null };
  }
  // submodule <path> contains <sha>: the pointer on origin/<base> of this plan's own project
  const base = planBase(planText);
  if (!base) return fail('no Base line', true);
  const sub = path.join(proj.root, cond.path);
  if (!existsSync(path.join(sub, '.git'))) return fail('submodule not initialized in the main checkout', true);
  if (!(await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]))).ok)
    return fail('cannot fetch origin/' + base, false);
  const tree = await gitIn(proj.root, ['ls-tree', 'origin/' + base, '--', cond.path]);
  const ptr = (tree.out.match(/^160000 commit ([0-9a-f]{40})\t/) || [])[1];
  if (!tree.ok || !ptr) return fail('not a submodule', true);
  if (!(await once(cache, 'subfetch ' + sub, () => gitIn(sub, ['fetch', '-q', 'origin']))).ok)
    return fail('cannot fetch the submodule', false);
  if (!(await gitIn(sub, ['cat-file', '-e', cond.sha + '^{commit}'])).ok) return fail('commit not found (unknown or ambiguous)', true);
  const r = await gitRaw(sub, ['merge-base', '--is-ancestor', cond.sha, ptr]);
  if (r.code === 0) return { met: true, error: null };
  if (r.code === 1) return { met: false, error: null };
  return fail('cannot compare the commits', false);
};
/**
 * Reads the open PRs of `proj` in full (not the 200-PR cache): at most 5 pages of 100, with `&base=<branch>`
 * when `branch` is given. Returns `{ error, rows }`: `error` is '' or a short, redacted reason (then `rows` is empty).
 */
const openPrsOf = async (proj, branch, cache) => {
  const rows = [];
  for (let n = 1; n <= 5; n++) {
    const q = 'repos/{owner}/{repo}/pulls?state=open' + (branch ? '&base=' + encodeURIComponent(branch) : '') + '&per_page=100&page=' + n;
    const r = await once(cache, 'openprs ' + proj.root + ' ' + (branch || '*') + ' ' + n, () => gh(proj, ['api', q, '--jq', PR_JQ]));
    if (!r.ok) return { error: redact(ghProblem(r.output)), rows: [] };
    let list;
    try { list = JSON.parse(r.out); } catch { list = null; }
    if (!Array.isArray(list)) return { error: 'gh gave no PR data', rows: [] };
    rows.push(...list);
    if (list.length < 100) return { error: '', rows };
  }
  return { error: '500 or more open PRs', rows: [] };
};
/** Tells if `head` is the branch of a jump plan of `subPath` (`auto/<stamp>-contracts-jump-<path part>`). */
const isJumpBranch = (head, subPath) => {
  const h = String(head || '');
  return h.startsWith('auto/') && h.endsWith('-contracts-jump-' + jumpPathPart(subPath));
};
// a branch name that may go into a git argument and into a plan that an agent runs
const GOOD_BRANCH = /^[\w.][\w./-]*$/;
/**
 * Asks the origin of the checkout `dir` if it has the branch `branch` (`git ls-remote --exit-code --heads`), once per
 * tick. Returns the exit code: 0 (it has it), 2 (no such branch) or another code (the origin cannot be read).
 */
const remoteHas = async (cache, dir, branch) => (await once(cache, 'lsremote ' + dir + ' ' + branch,
  () => gitRaw(dir, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/' + branch]))).code;
/**
 * Checks one watched submodule of `proj` (registry `watchSubmodules`): the pin on origin/<base> against the tip of
 * the upstream branch, the upstream project (same origin repo), its open PRs on that branch and the open jump PRs
 * of `proj` to the record's base branch. With `sprint` (`{ name, branch }` of an active long sprint), the pin is read on
 * the frontend's origin/<sprint branch> and the upstream branch is the sprint branch of the submodule (no `.gitmodules`
 * read); both origins are asked first (`ls-remote`), so a stale remote-tracking ref is never trusted.
 * Returns `{ base, branch, pin, tip, relation, behind, upstream, remote, prs, jumpPrs, doneJumps, sprint, error }`;
 * `doneJumps` is null for the base record, else the slugs of the jump plans of `subPath` in `.plans/done/` of the
 * sprint branch. A failure gives `error` (a short, redacted reason) and null in the other fields.
 */
const checkSubmodule = async (proj, subPath, cache, projects, sprint) => {
  const fail = (reason) => ({ base: null, branch: null, pin: null, tip: null, relation: null, behind: false,
    upstream: null, remote: null, prs: null, jumpPrs: null, doneJumps: null, sprint: sprint ? sprint.name : null, error: redact(reason) });
  if (!proj.hasPipeline) return fail('needs .claude/scripts/auto-pipeline.sh');
  let script = '';
  try { script = readFileSync(proj.launcherScript, 'utf8'); } catch {}
  const base = launcherBase(script);
  if (!base) return fail('no BASE_BRANCH in auto-pipeline.sh');
  const sub = path.join(proj.root, subPath);
  if (!existsSync(path.join(sub, '.git'))) return fail('submodule not initialized in the main checkout');
  let pinRef;
  if (sprint) {
    const sb = sprint.branch;
    if (!GOOD_BRANCH.test(sb)) return fail('cannot find the upstream branch');
    const code = await remoteHas(cache, proj.root, sb);
    if (code === 2) return fail('no origin/' + sb + ' on ' + proj.name + ': run dash sprint-branch');
    if (code !== 0) return fail('cannot read the origin of ' + proj.name);
    // its own key: the `fetch <root> <branch>` key of checkCondition() fetches with no refspec, which may leave a stale ref
    if (!(await once(cache, 'sprintfetch ' + proj.root + ' ' + sb,
      () => gitIn(proj.root, ['fetch', '-q', 'origin', '+refs/heads/' + sb + ':refs/remotes/origin/' + sb]))).ok)
      return fail('cannot fetch origin/' + sb);
    pinRef = 'refs/remotes/origin/' + sb;
  } else {
    if (!(await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]))).ok)
      return fail('cannot fetch origin/' + base);
    pinRef = 'origin/' + base;
  }
  const tree = await gitIn(proj.root, ['ls-tree', pinRef, '--', subPath]);
  const pin = (tree.out.match(/^160000 commit ([0-9a-f]{40})\t/) || [])[1];
  if (!tree.ok || !pin) return fail('not a submodule');
  // the jump plans of this path that ran on the sprint branch (their file is in .plans/done/ there): the base branch
  // keeps the plan file until the merge-back, and a merged PR can fall out of the PR list that the card reads
  let doneJumps = null;
  if (sprint) {
    const d = await gitIn(proj.root, ['ls-tree', '--name-only', pinRef, '--', '.plans/done/']);
    const end = '-contracts-jump-' + jumpPathPart(subPath) + '.md';
    doneJumps = d.ok ? d.out.split('\n').map((l) => path.posix.basename(l)).filter((n) => n.endsWith(end)).map((n) => n.slice(0, -3)) : [];
  }
  let branch;
  if (sprint) branch = sprint.branch;
  else {
    // the pin and the branch come from the same commit
    const gm = await gitIn(proj.root, ['show', 'origin/' + base + ':.gitmodules']);
    branch = submoduleBranch(gm.ok ? gm.out : '', subPath);
    if (branch === '.') branch = base;
    if (branch == null) {
      const h = await gitIn(sub, ['rev-parse', '--abbrev-ref', 'origin/HEAD']);
      branch = h.ok ? h.out.replace(/^origin\//, '') : '';
    }
  }
  // the name goes into a plan that an agent runs
  if (!branch || !GOOD_BRANCH.test(branch)) return fail('cannot find the upstream branch');
  if (sprint) {
    const code = await remoteHas(cache, sub, branch);
    if (code === 2) return fail('no origin/' + branch + ' in the submodule: the backend CI makes it on the first push to ' + branch);
    if (code !== 0) return fail('cannot read the submodule origin');
  }
  if (!(await once(cache, 'subfetch ' + sub + ' ' + branch,
    () => gitIn(sub, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':refs/remotes/origin/' + branch]))).ok)
    return fail(sprint ? 'cannot fetch origin/' + branch : 'cannot fetch the submodule');
  const t = await gitIn(sub, ['rev-parse', '--verify', '-q', 'origin/' + branch + '^{commit}']);
  const tip = t.ok && /^[0-9a-f]{40}$/.test(t.out) ? t.out : null;
  if (!tip) return fail('no origin/' + branch + ' in the submodule');
  let relation;
  if (tip === pin) relation = 'equal';
  else {
    const a = await gitRaw(sub, ['merge-base', '--is-ancestor', pin, tip]);
    if (a.code === 0) relation = 'behind';
    else {
      const b = a.code === 1 ? await gitRaw(sub, ['merge-base', '--is-ancestor', tip, pin]) : { code: -1 };
      if (b.code === 0) relation = 'ahead';
      else if (a.code === 1 && b.code === 1) relation = 'diverged';
      else return fail('cannot compare the commits');
    }
  }
  const remote = repoKey((await gitIn(sub, ['remote', 'get-url', 'origin'])).out);
  let up = null;
  if (remote) for (const p of projects) {
    if (p.name === proj.name) continue;
    const u = await once(cache, 'remote ' + p.root, () => gitIn(p.root, ['remote', 'get-url', 'origin']));
    if (u.ok && repoKey(u.out) === remote) { up = p; break; }
  }
  const own = await openPrsOf(proj, null, cache);
  // a jump PR blocks only the card of its own base branch; the filter runs before the map drops state and base
  const runBase = sprint ? sprint.branch : base;
  const jumpPrs = { error: own.error, rows: own.rows
    .filter((r) => r && r.state === 'OPEN' && r.baseRefName === runBase && isJumpBranch(r.headRefName, subPath))
    .map((r) => ({ number: r.number, headRefName: r.headRefName, url: r.url })) };
  const prs = up ? await openPrsOf(up, branch, cache) : null;
  return { base, branch, pin, tip, relation, behind: relation === 'behind', upstream: up ? up.name : null,
    remote, prs, jumpPrs, doneJumps, sprint: sprint ? sprint.name : null, error: null };
};
/**
 * Watcher step 5b: checks each watched submodule of `proj` and writes `next.subs`: the base record of each path under
 * `<path>`, and for a project of a group, one sprint record per active long sprint under `<path>@sprint/<name>`
 * (subKey()). A new error gives one `submodule-error` event; a pin that is behind gives one `submodule-behind` event
 * per new upstream tip. Each event has `sprint` (the name, or null for the base record). The tip that an event of a
 * sprint record named is kept in `next.subNoted`, and the error that an event of a sprint record named in
 * `next.subErrNoted`, until the sprint is conclusively over (sprintGone()) or the path leaves `watchSubmodules`, so a
 * pause and a resume with the same tip or the same error give no second event.
 */
const checkWatchedSubs = async (proj, saved, next, events, cache, projects, tickAt) => {
  next.subs = {};
  const longs = proj.group ? longSprints(proj.group, cache) : [];
  const live = new Set(longs.map((s) => s.name));
  // a key leaves when its path is not watched any more, or when its sprint is conclusively over: a paused, unreadable
  // or hidden sprint file keeps it (D4)
  const watched = new Set(proj.watchSubmodules || []);
  const gone = new Map();
  const keep = (map) => {
    const out = {};
    for (const [key, v] of Object.entries(map || {})) {
      const at = key.indexOf('@sprint/');
      const name = at < 0 ? '' : key.slice(at + '@sprint/'.length);
      if (!watched.has(at < 0 ? key : key.slice(0, at))) continue;
      if (name && !live.has(name) && proj.group) {
        if (!gone.has(name)) gone.set(name, sprintGone(proj.group, name));
        if (gone.get(name)) continue;
      }
      out[key] = v;
    }
    return out;
  };
  next.subNoted = keep(saved.subNoted);
  next.subErrNoted = keep(saved.subErrNoted);
  /** Checks one record and gives its events; `noted` reads and `note` writes the tip that an event named. */
  const one = async (subPath, key, sprint, noted, note) => {
    const old = (saved.subs || {})[key] || {};
    let r;
    try { r = await checkSubmodule(proj, subPath, cache, projects, sprint); }
    catch (e) { if (e === LOST_LOCK) throw e; r = { sprint: sprint ? sprint.name : null, error: redact(e.message || e) }; }
    next.subs[key] = { ...r, checkedAt: tickAt, notedTip: noted() };
    const sp = sprint ? sprint.name : null;
    // a sprint record is not in `saved.subs` after a tick where its sprint was paused or hidden: its last error is in subErrNoted
    const oldError = sprint ? next.subErrNoted[key] ?? old.error ?? null : old.error;
    if (sprint) { if (r.error) next.subErrNoted[key] = r.error; else delete next.subErrNoted[key]; }
    if (r.error) {
      if (r.error !== oldError) events.push({ type: 'submodule-error', path: subPath, sprint: sp, reason: r.error });
    } else if (r.behind && r.tip !== noted()) {
      events.push({ type: 'submodule-behind', path: subPath, sprint: sp, branch: r.branch, pin: r.pin, tip: r.tip, upstream: r.upstream });
      note(r.tip);
      next.subs[key].notedTip = r.tip;
    }
  };
  for (const subPath of proj.watchSubmodules || []) {
    const old = (saved.subs || {})[subPath] || {};
    let baseTip = old.notedTip || null;
    await one(subPath, subKey(subPath, null), null, () => baseTip, (t) => { baseTip = t; });
    for (const s of longs) {
      if (!s.active) continue;
      const key = subKey(subPath, s.branch);
      await one(subPath, key, s, () => next.subNoted[key] || null, (t) => { next.subNoted[key] = t; });
    }
  }
};
/**
 * Watcher step 5c: checks if the open upgrade PR of `proj` is stale (the templates or the answers changed
 * since the PR) and writes `next.upgradeStale`. A new PR and templates hash gives one `upgrade-stale` event.
 * The templates status is read only when the project has an open upgrade PR (a merged or closed PR clears
 * the key with no status, so no render.mjs run every 10 minutes for an old PR); a status that a refresh may
 * still change counts as not known, so the saved key stays. A failed PR list read keeps the last good list,
 * so its PR state can be old: the step then keeps the saved key and gives no event.
 */
const checkUpgradeStale = (proj, saved, next, events) => {
  if (prLists[proj.root]?.error) return;
  const run = ctx.bootstrapRunOf(proj.root);
  let bs = null;
  if (run?.state === 'pr' && run.prState === 'OPEN') {
    bs = ctx.bootstrapStatus(proj.root);
    if (ctx.bootstrapCache.get(proj.root)?.busy) bs = null;
  }
  const { key, event } = upgradeStale(saved.upgradeStale ?? null, run, bs);
  if (event) events.push({ type: 'upgrade-stale', ...event });
  next.upgradeStale = key;
};
// an auto-start only merges with the owner: "to PR" when the project has it, else its default mode
const autoMode = (proj) => {
  const modes = pipelineModes(proj);
  return modes.some((m) => m.id === 'pr') ? 'pr' : (modes.find((m) => m.default) || modes[0] || {}).id;
};
// the watcher never pulls the checkout it runs from: that needs the restart check of AGENTS.md.
// A dashboard that runs from a worktree of its repo shares the main checkout's git folder
// (--git-common-dir), so it does not pull the main checkout (the service's code) either.
const gitCommonDir = (dir) => {
  try {
    const out = execFileSync('git', ['-C', dir, 'rev-parse', '--git-common-dir'],
      { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out ? realpathSync(path.resolve(dir, out)) : null;
  } catch { return null; }
};
// the git folder of the dashboard's own checkout does not change while the server runs: one git call, not one per project
let ownCommonDir = null;
const ownRepo = (proj) => {
  try {
    if (realpathSync(proj.root) === realpathSync(DASH_REPO)) return true;
  } catch { return true; }
  const own = ownCommonDir || (ownCommonDir = gitCommonDir(DASH_REPO));
  return own != null && own === gitCommonDir(proj.root);
};
// the PRs updated since the last tick, newest update first (a merge updates a PR, also an old one)
const readUpdatedPrs = async (proj, saved) => {
  const floor = Date.parse(saved.checkedAt || saved.since) - 2 * 60 * 1000;
  const rows = [], seen = new Set();
  for (let page = 1; page <= 10; page++) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=all&sort=updated&direction=desc&per_page=100&page=' + page,
      '--jq', WATCH_PR_JQ]);
    if (!r.ok) return null;
    let list;
    try { list = JSON.parse(r.out); } catch { return null; }
    if (!Array.isArray(list)) return null;
    for (const x of list) if (x && !seen.has(x.number)) { seen.add(x.number); rows.push(x); }
    if (list.length < 100 || Date.parse((list.at(-1) || {}).updatedAt) < floor) break;
  }
  return rows;
};
const isRunning = (p, now) => runningCount([p], now, STALE_RUN_MS) === 1;


  return { routes: [], once, checkCondition, checkWatchedSubs, checkUpgradeStale, autoMode, gitCommonDir, ownRepo, readUpdatedPrs, isRunning };
}
