// The git and GitHub work of POST /api/sprint/merge-back (dash merge-back): brings an ended long sprint back to the
// base branch, one repo after the other (backend, then the other repos, then the frontend), with one PR per repo from
// sprint/<name> to its base. Guide: docs/plans-dashboard.md, "Sprints".
// The server gives its functions in through the context (features/sprints/routes.mjs, SPRINTS_NEEDS).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { safeSprintName, sprintBranchName, parseSprintLine, mergeBackOrder, mergeBackPr, mergeBackDone } from './sprints.mjs';
import { readBootstrap } from './sprint-branch.mjs';
import { submoduleBranch, repoKey } from '../contracts-jump/contracts-jump.mjs';

/** The most conflict files that a held answer names. */
const CONFLICTS_SHOWN = 20;
/** The cause of a failed git read of the merge result (after `git merge-tree` worked, so not a git version cause). */
const READ_MERGE = 'cannot read the merge result';
/** A full commit sha. */
const SHA_RE = /^[0-9a-f]{40}$/;
/** A branch name that is safe in a refspec (as checkSubmodule() of the watcher checks it). */
const BRANCH_RE = /^[\w.][\w./-]*$/;

/**
 * Resolves the submodule URL `url` of `.gitmodules` against the origin URL `origin` of the superproject, as git does
 * for a relative URL (one that starts with `./` or `../`). Any other URL stays as it is.
 * Example: `../contracts.git` against `git@github.com:acme/acme-web.git` gives `git@github.com:acme/contracts.git`.
 */
const resolveSubUrl = (url, origin) => {
  if (!/^\.\.?\//.test(url)) return url;
  let basePart = String(origin || '').replace(/\/+$/, '');
  let rest = url;
  for (;;) {
    if (rest.startsWith('./')) { rest = rest.slice(2); continue; }
    if (rest.startsWith('../')) {
      rest = rest.slice(3);
      const cut = Math.max(basePart.lastIndexOf('/'), basePart.lastIndexOf(':'));
      basePart = cut >= 0 ? basePart.slice(0, cut + (basePart[cut] === ':' ? 1 : 0)) : '';
      continue;
    }
    break;
  }
  return basePart.endsWith(':') ? basePart + rest : basePart + '/' + rest;
};

/**
 * Gives `{ run, look }`. `look(group, name)` is the read-only walk of the watcher (./merge-back-state.mjs): it opens no PR
 * and starts no suite (a repo whose PR can open gives `no PR yet`), and gives a promise of `{ done, repos }`, or null when
 * a walk of the group runs. `run` waits for a running look, so a look never refuses a merge-back.
 * `run` is the handler of POST /api/sprint/merge-back, made from the server context `ctx` and `load` (loadSprints() of
 * features/sprints/routes.mjs). The handler takes the body `{ group, name, force? }` and gives a promise of
 * `{ code, body }`. `force: true` opens the next PR past the full suite hold (only that hold); another value that is
 * not `false` gives 400 `bad force`.
 * It works only for an ended long sprint, in a group with a pipeline repo, in the dashboard that owns the conductors,
 * one walk per group at a time. The walk reads the state of each repo again from origin and GitHub, in the order of
 * mergeBackOrder(), and acts on the first repo that is not done: it opens that repo's PR, or stops at an open, closed or
 * held one. The body is `{ ok, branch, done, forced?, repos: [{ project, base, result, number?, url?, cause?, plans?,
 * forced? }] }`: a repo that opened its PR past the suite hold has `forced` (the hold text), gets a
 * `merge-back-forced` event, and the body gets `forced: true`.
 * Example: group acme, ended long sprint lang-demo, no PRs → `acme-api: opened #31`, `acme-web: waits for acme-api`;
 * after #31 merged → `acme-api: merged #31`, `acme-web: opened #58`.
 */
export function mergeBack(ctx, { load }) {
  /** The groups whose merge-back walk runs now (D8): checked and added with no await between. */
  const mergeBackBusy = new Set();
  /** The running read-only look of each group (a promise that never rejects). */
  const looking = new Map();
  const look = (group, name) => {
    if (mergeBackBusy.has(group) || looking.has(group)) return Promise.resolve(null);
    const projects = ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);
    const job = walk(ctx, projects, name, sprintBranchName(name), false, true).then((repos) => ({ done: mergeBackDone(repos), repos }));
    looking.set(group, job.catch(() => {}).then(() => { looking.delete(group); }));
    return job;
  };
  const run = async (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String((b && b.group) || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    const name = b.name;
    if (!safeSprintName(name)) return no(400, 'bad name');
    if (b.force !== undefined && typeof b.force !== 'boolean') return no(400, 'bad force');
    const force = b.force === true;
    const s = load(group).find((x) => x.name === name);
    if (!s) return no(404, 'sprint not found');
    const st = s.sprint.status;
    if (st !== 'ended') return no(409, 'sprint ' + name + ' is ' + (st || 'without a good Status line') + ': only an ended sprint merges back');
    // a bad Kind line reads as short: its error names the real cause (as sprintBranch() does)
    if (s.sprint.kind !== 'long') {
      const errs = s.sprint.errors || [];
      return no(409, errs.length ? 'the sprint has errors: ' + errs[0] : 'sprint ' + name + ' runs on the base branch: only a sprint with a branch merges back');
    }
    const projects = ctx.allProjects().filter((p) => p.group === group && p.hasPipeline);
    if (!projects.length) return no(409, 'the group has no pipeline repo');
    const conductor = ctx.conductorNow();
    if (!conductor.ownsConductors()) return { code: 200, body: { ok: false, output: conductor.NOT_OWNER } };
    if (looking.has(group)) await looking.get(group);
    if (mergeBackBusy.has(group)) return { code: 200, body: { ok: false, output: 'a merge-back of ' + group + ' runs: try again' } };
    mergeBackBusy.add(group);
    try {
      const branch = sprintBranchName(name);
      const repos = await walk(ctx, projects, name, branch, force);
      for (const r of repos) {
        if (!r.forced || r.result !== 'opened') continue;
        try {
          ctx.addEvents(projects.find((p) => p.name === r.project), [{ type: 'merge-back-forced', project: r.project, sprint: name, number: r.number, cause: r.forced }]);
        } catch (e) { console.log('merge-back ' + r.project + ': the merge-back-forced event is not sent (' + ((e && e.message) || e) + ')'); }
      }
      const forced = repos.some((r) => r.forced);
      return { code: 200, body: { ok: repos.every((r) => r.result !== 'failed'), branch, done: mergeBackDone(repos), repos, ...(forced ? { forced: true } : {}) } };
    } finally {
      mergeBackBusy.delete(group);
    }
  };
  return { run, look };
}

/** The answer of underLock() when the root lock is held. */
const BUSY = Symbol('busy');
/**
 * Takes the root lock of dash push (`push`: `busyOf`, `busySet`) of `root` and runs `fn` under it (D8). Gives the
 * result of `fn`, or BUSY when the lock is held (no git call then). The lock goes back in a `finally`.
 */
const underLock = async (push, root, fn) => {
  const held = push.busyOf(root);
  if (held.push || held.pulls > 0) return BUSY;
  push.busySet(root, { ...held, push: true });
  try { return await fn(); } finally { push.busySet(root, { ...push.busyOf(root), push: false }); }
};

/**
 * Builds the repo list of the walk (D2) and walks it (D3); with `look`, it opens no PR and starts no suite. Gives one result per project, in the merge-back order.
 */
async function walk(ctx, projects, name, branch, force, look = false) {
  const push = ctx.dashPushNow();
  const items = [];
  // a .claude/bootstrap.json that cannot be read counts as no role (rank 1, plan D2)
  for (const p of projects) {
    const read = readBootstrap(p.root);
    const reg = read.ok && read.json && read.json.registry;
    const role = reg && typeof reg === 'object' && typeof reg.role === 'string' ? reg.role : null;
    items.push({ project: p.name, p, base: ctx.pipelineBase(p), role, subs: Array.isArray(p.watchSubmodules) ? p.watchSubmodules : [], contracts: false });
  }
  // the contracts repo as a project: its origin is the URL of a watched submodule of a frontend of the group
  const subKeys = new Set();
  for (const it of items) {
    if (!it.subs.length) continue;
    const urls = await subUrls(ctx, push, it);
    if (urls.error) {
      return mergeBackOrder(items).map((x) => (x === it
        ? { project: x.project, base: x.base, result: 'failed', cause: urls.error }
        : { project: x.project, base: x.base, result: 'waits for', cause: it.project }));
    }
    for (const u of urls.keys) subKeys.add(u);
  }
  if (subKeys.size) {
    // every repo, also one that watches a submodule itself: a contracts repo can consume another submodule
    for (const it of items) {
      const o = await ctx.gitIn(it.p.root, ['remote', 'get-url', 'origin']);
      if (o.ok && subKeys.has(repoKey(o.out))) it.contracts = true;
    }
  }
  const order = mergeBackOrder(items);
  const out = [];
  let stop = null;
  for (let i = 0; i < order.length; i++) {
    const it = order[i];
    if (stop) { out.push({ project: it.project, base: it.base, result: 'waits for', cause: stop }); continue; }
    const r = await oneRepo(ctx, push, it, { name, branch, order, index: i, force, look });
    out.push(r);
    if (!mergeBackDone([r])) stop = it.project;
  }
  return out;
}

/**
 * Reads the repo keys (repoKey()) of the URLs of the watched submodules of the frontend `it` from `.gitmodules` of
 * its `refs/remotes/origin/<base>`, after a fetch of `<base>` under its root lock (D2). A relative URL is resolved
 * against the frontend's origin URL. Gives `{ keys }`, or `{ error }` with a fixed cause.
 */
async function subUrls(ctx, push, it) {
  const root = it.p.root;
  const cannot = { error: 'cannot read .gitmodules of ' + it.project };
  const got = await underLock(push, root, async () => {
    const ok = await ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + it.base + ':refs/remotes/origin/' + it.base]);
    if (!ok.ok) return null;
    return ctx.gitRaw(root, ['config', '--blob', 'refs/remotes/origin/' + it.base + ':.gitmodules', '--get-regexp', '^submodule\\..*\\.(path|url)$']);
  });
  if (got === BUSY) return { error: 'a git step of ' + it.project + ' runs: try again' };
  if (!got || (got.code !== 0 && got.code !== 1)) {
    console.log('merge-back ' + it.project + ': .gitmodules read failed (cannot read .gitmodules)');
    return cannot;
  }
  const subs = {};
  for (const line of String(got.out || '').split('\n')) {
    const m = line.match(/^submodule\.(.+)\.(path|url) (.*)$/);
    if (!m) continue;
    (subs[m[1]] = subs[m[1]] || {})[m[2]] = m[3].trim();
  }
  const origin = await ctx.gitIn(root, ['remote', 'get-url', 'origin']);
  const keys = [];
  for (const s of Object.values(subs)) {
    if (!s.url || !it.subs.includes(s.path)) continue;
    const k = repoKey(resolveSubUrl(s.url, origin.ok ? origin.out : ''));
    if (k) keys.push(k);
  }
  return { keys };
}

/**
 * Gives the merge-back result of one repo (D3–D7, D9): `it` is an item of the walk, `w` is
 * `{ name, branch, order, index, force, look }`. The git checks run under the root lock of the repo. After the lock, the
 * full suite of the sprint tip must be green (`mergeBackRun()` of the branch suites, through `ctx.suiteNow()`): else
 * the repo is held with the suite text, and the suite starts when it has no result of the tip. With `force`, the repo
 * opens its PR past the suite hold (no suite start), with the line `Forced by the owner: <text>.` in the PR body, and an
 * opened result gets `forced: <text>`.
 */
async function oneRepo(ctx, push, it, w) {
  const { p, base } = it;
  const { branch } = w;
  const root = p.root;
  const res = (result, extra = {}) => ({ project: it.project, base, result, ...extra });
  const failed = (cause, step) => {
    console.log('merge-back ' + it.project + ': ' + (step || 'step') + ' failed (' + cause + ')');
    return res('failed', { cause });
  };
  if (it.contracts) return res('skipped', { cause: 'the backend CI publishes the contracts' });
  const repo = ctx.repoOf(p.issuesUrl);
  if (!repo) return failed('no GitHub repo', 'repo');
  const owner = repo.split('/')[0];
  // the merge-back PRs of the repo (D7): one filtered read, filtered again here
  const readPrs = async () => {
    const r = await ctx.gh(p, ['api', 'repos/{owner}/{repo}/pulls?state=all&head=' + encodeURIComponent(owner + ':' + branch)
      + '&base=' + encodeURIComponent(base) + '&per_page=100', '--jq', ctx.PR_JQ]);
    if (!r.ok) return null;
    let rows;
    try { rows = JSON.parse(r.out); } catch { return null; }
    return Array.isArray(rows) ? rows : null;
  };
  const rows = await readPrs();
  if (!rows) return failed('cannot read the PRs', 'pr read');
  if (rows.length >= 100) return failed('more than 99 merge-back PRs', 'pr read');
  // the gh reads and the PR POST run outside the root lock: a pull of the checkout must not wait for GitHub (D8)
  const open = await ctx.listOpenPrs(p, branch);
  const r = await underLock(push, root, () => checks(ctx, it, w, rows, open, res, failed));
  if (r === BUSY) return res('failed', { cause: 'a git step of ' + it.project + ' runs: try again' });
  if (!r.post) return r;
  // the full suite of the tip is the last check, after the root lock (the suite job takes the same lock)
  const suite = ctx.suiteNow();
  const v = suite.mergeBackRun(it.project, branch, r.post.tip, { sprint: w.name, peek: w.force || w.look });
  if (w.look && (v.off || v.pass)) return res('no PR yet', { plans: r.post.plans });
  if (v.off || v.pass) return openPr(ctx, it, w, readPrs, res, failed, r.post);
  const text = suite.holdText(branch, v);
  if (!w.force) return res('held', { cause: text, plans: r.post.plans });
  const lines = r.post.body.split('\n');
  const body = [...lines.slice(0, -1), 'Forced by the owner: ' + text + '.', '', lines[lines.length - 1]].join('\n');
  const opened = await openPr(ctx, it, w, readPrs, res, failed, { ...r.post, body });
  return opened.result === 'opened' ? { ...opened, forced: text } : opened;
}

/**
 * Opens the merge-back PR of one repo after its checks passed (oneRepo()), with no root lock: `post` is
 * `{ body, after, plans, tip }` from checks(). A lost POST answer is found by a second filtered read of the PRs.
 */
async function openPr(ctx, it, w, readPrs, res, failed, post) {
  const { p, base } = it;
  const { branch } = w;
  const made = await ctx.gh(p, ['api', 'repos/{owner}/{repo}/pulls', '--method', 'POST',
    '-f', 'title=chore(sprint): merge ' + branch + ' into ' + base, '-f', 'head=' + branch, '-f', 'base=' + base,
    '-f', 'body=' + post.body, '--jq', '{number, url: .html_url}']);
  let got = null;
  if (made.ok) { try { const v = JSON.parse(made.out); if (v && Number.isInteger(v.number)) got = v; } catch {} }
  if (!got) {
    // the PR can have been made while its answer was lost: read the filtered list again
    const again = await readPrs();
    const o = again && again.filter((x) => x && x.headRefName === branch && x.baseRefName === base && x.state === 'OPEN')
      .sort((a, b2) => (+b2.number || 0) - (+a.number || 0))[0];
    if (!o) return failed('cannot open the PR', 'pr create');
    got = { number: o.number, url: o.url };
  }
  try { Promise.resolve(ctx.refreshPrList(p)).catch(() => {}); } catch {}
  return res('opened', { number: got.number, url: got.url, ...(post.after ? { cause: branch + ' got commits after #' + post.after + ' merged' } : {}), plans: post.plans });
}

/**
 * The git checks of one repo, under its root lock (oneRepo()); `open` is the answer of listOpenPrs(). Gives the result
 * of the repo, or `{ post: { body, after, plans, tip } }` when its PR can open (`tip`: the sprint tip sha that the
 * suite check of oneRepo() reads; openPr() opens the PR after the lock).
 */
async function checks(ctx, it, w, rows, open, res, failed) {
  const { p, base } = it;
  const { name, branch } = w;
  const root = p.root;
  const originBase = 'refs/remotes/origin/' + base, originBranch = 'refs/remotes/origin/' + branch;
  const handBy = ': merge origin/' + base + ' into ' + branch + ' by hand first';
  const look = await ctx.gitRaw(root, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/' + branch]);
  if (look.code === 2) return res('skipped', { cause: 'no ' + branch + ' on origin' });
  if (look.code !== 0) return failed('cannot read origin', 'ls-remote');
  if (!(await ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + base + ':' + originBase])).ok) return failed('cannot fetch origin/' + base, 'fetch');
  if (!(await ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':' + originBranch])).ok) return failed('cannot fetch origin/' + branch, 'fetch');
  // D6: work that still lands on the sprint branch holds the repo
  if (!open || !open.ok) return failed('cannot read the open PRs', 'open PRs');
  const into = (open.prs || []).filter((x) => x && x.baseRefName === branch && x.state === 'OPEN');
  if (into.length) return res('held', { cause: 'open PRs to ' + branch + ': ' + into.map((x) => '#' + x.number).join(', ') });
  const tip = await ctx.gitIn(root, ['rev-parse', originBranch]);
  if (!tip.ok || !SHA_RE.test(tip.out)) return failed('cannot fetch origin/' + branch, 'rev-parse');
  // D9: a merged PR counts only when its head covers the sprint tip
  const first = mergeBackPr(rows, branch, base, tip.out, () => true);
  let cover = null;
  if (first.state === 'merged') {
    const oid = first.pr.headRefOid;
    const headFail = 'cannot read the head of #' + first.pr.number;
    if (typeof oid !== 'string' || !SHA_RE.test(oid)) return failed(headFail, 'head');
    if (!(await ctx.gitIn(root, ['cat-file', '-e', oid + '^{commit}'])).ok) return failed(headFail, 'head');
    const a = await ctx.gitRaw(root, ['merge-base', '--is-ancestor', tip.out, oid]);
    if (a.code !== 0 && a.code !== 1) return failed(headFail, 'head');
    cover = { oid, yes: a.code === 0 };
  }
  const pr = mergeBackPr(rows, branch, base, tip.out, (sha) => !!cover && sha === cover.oid && cover.yes);
  if (pr.state === 'open') return res('open', { number: pr.pr.number, url: pr.pr.url });
  if (pr.state === 'merged') return res('merged', { number: pr.pr.number, url: pr.pr.url });
  if (pr.state === 'closed') return res('closed', { number: pr.pr.number, url: pr.pr.url });
  // D4: the merge result
  const mt = await ctx.gitRaw(root, ['merge-tree', '--write-tree', '--name-only', originBase, originBranch]);
  if (mt.code !== 0 && mt.code !== 1) return failed('cannot compute the merge (git 2.38 or newer is needed)', 'merge-tree');
  const lines = String(mt.out || '').split('\n');
  const tree = (lines[0] || '').trim();
  if (!SHA_RE.test(tree)) return failed('cannot compute the merge (git 2.38 or newer is needed)', 'merge-tree');
  if (mt.code === 1) {
    const files = [];
    for (const l of lines.slice(1)) { if (!l.trim()) break; if (!files.includes(l.trim())) files.push(l.trim()); }
    return res('held', { cause: 'the merge has conflicts in ' + files.slice(0, CONFLICTS_SHOWN).join(', ') + handBy });
  }
  const baseTree = await ctx.gitIn(root, ['rev-parse', originBase + '^{tree}']);
  if (!baseTree.ok) return failed('cannot fetch origin/' + base, 'rev-parse');
  if (baseTree.out === tree) return res('nothing to merge');
  // D4: the plans that the sprint finished leave .plans/ in this merge: the files that the merge result adds to
  // .plans/done/ of the base (not the sprint side since the fork: a squash merge put some of them on the base already)
  // --no-renames: git diff finds renames by default, and a moved plan must show as an added file
  const added = await ctx.gitIn(root, ['diff', '--no-renames', '--name-only', '--diff-filter=A', originBase, tree, '--', '.plans/done/']);
  if (!added.ok) return failed(READ_MERGE, 'diff');
  const moves = added.out ? added.out.split('\n').filter(Boolean) : [];
  // D6: the plans of the sprint that are still in .plans/ after the merge (for the owner message; they hold nothing)
  const notDone = [];
  // a failed read fails the repo: an empty list would hide the plans that are not done from the owner message
  const top = await ctx.gitIn(root, ['ls-tree', tree, '--', '.plans/']);
  if (!top.ok) return failed(READ_MERGE, 'ls-tree');
  for (const l of top.out ? top.out.split('\n') : []) {
    const m = l.match(/^\d+ blob ([0-9a-f]{40})\t(\.plans\/[^/]+\.md)$/);
    if (!m) continue;
    const t = await ctx.gitRaw(root, ['cat-file', 'blob', m[1]]);
    if (!t.ok) return failed(READ_MERGE, 'cat-file');
    if (parseSprintLine(t.out) === name) notDone.push(m[2]);
  }
  const plans = { moves, notDone };
  for (const done of moves) {
    const f = done.slice('.plans/done/'.length);
    const ls = await ctx.gitIn(root, ['ls-tree', tree, '--', '.plans/' + f, done]);
    if (!ls.ok) return failed(READ_MERGE, 'ls-tree');
    const paths = ls.out ? ls.out.split('\n').map((l) => l.split('\t')[1]) : [];
    if (paths.includes('.plans/' + f) || !paths.includes(done))
      return res('held', { cause: '.plans/' + f + ' stays in .plans/ after the merge' + handBy, plans });
  }
  // D5: the frontend waits for the contracts
  for (const sub of it.subs) {
    const why = await pinOnBase(ctx, it, tree, sub, branch);
    if (why) return why.held ? res('held', { cause: why.held, plans }) : failed(why.failed, 'submodule');
  }
  // D7: the PR
  const others = w.order.map((x) => x.project);
  const body = [
    'Merge-back of the sprint ' + name + ': step ' + (w.index + 1) + ' of ' + w.order.length + '.',
    '',
    'Before this repo: ' + (others.slice(0, w.index).join(', ') || 'none') + '.',
    'After this repo: ' + (others.slice(w.index + 1).join(', ') || 'none') + '.',
    '',
    'Plans that leave .plans/ in this merge:',
    ...(moves.length ? moves.map((m) => '- ' + m) : ['- none']),
    '',
    'The owner merges this PR. The dashboard never merges it and never deletes ' + branch + '.',
  ].join('\n');
  return { post: { body, after: pr.after, plans, tip: tip.out } };
}

/**
 * Checks the contracts pin of the watched submodule `sub` of the frontend `it` in the merge result tree `tree` (D5).
 * Gives null when the pin is on the contracts base branch, `{ held }` with the hold text, or `{ failed }` with a fixed
 * cause. Example: a pin on sprint/lang-demo that origin/main of the contracts does not have gives
 * `{ held: 'the contracts pin of contracts is not on origin/main yet: move the pin on sprint/lang-demo by hand to origin/main' }`.
 */
async function pinOnBase(ctx, it, tree, sub, sprintBranch) {
  const root = it.p.root;
  const fail = { failed: 'cannot check the submodule ' + sub };
  const ls = await ctx.gitIn(root, ['ls-tree', tree, '--', sub]);
  const pin = ((ls.ok && ls.out) ? ls.out : '').match(/^160000 commit ([0-9a-f]{40})\t/);
  if (!pin) return fail;
  const gm = await ctx.gitRaw(root, ['cat-file', 'blob', tree + ':.gitmodules']);
  let branch = submoduleBranch(gm.ok ? gm.out : '', sub);
  if (branch === '.') branch = it.base;
  if (branch && branch.startsWith('sprint/'))
    return { held: '.gitmodules points ' + sub + ' at ' + branch + ' after the merge: set it back to the contracts base branch' };
  const dir = path.join(root, sub);
  if (!existsSync(path.join(dir, '.git'))) return fail;
  if (branch == null) {
    const h = await ctx.gitIn(dir, ['rev-parse', '--abbrev-ref', 'origin/HEAD']);
    branch = h.ok ? h.out.replace(/^origin\//, '') : '';
  }
  if (!branch || !BRANCH_RE.test(branch)) return fail;
  if (!(await ctx.gitIn(dir, ['fetch', '-q', 'origin', '+refs/heads/' + branch + ':refs/remotes/origin/' + branch])).ok) return fail;
  const notYet = { held: 'the contracts pin of ' + sub + ' is not on origin/' + branch + ' yet: move the pin on ' + sprintBranch + ' by hand to origin/' + branch };
  if (!(await ctx.gitIn(dir, ['cat-file', '-e', pin[1] + '^{commit}'])).ok) return notYet;
  const a = await ctx.gitRaw(dir, ['merge-base', '--is-ancestor', pin[1], 'refs/remotes/origin/' + branch]);
  if (a.code === 0) return null;
  if (a.code === 1) return notYet;
  return fail;
}
