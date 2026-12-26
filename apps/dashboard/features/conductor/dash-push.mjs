// Dash push and merge-parent routes.
import path from 'node:path';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { ownerQuestions } from './conductor.mjs';
import { hasMasterMarker } from '../../core/plan-tree.mjs';
import { fetchLine } from '../../core/origin-plan.mjs';

/** The server context keys used by dash push. */
export const DASH_PUSH_NEEDS = ['json', 'safeName', 'projByName', 'pipelineBase', 'tilde', 'gitIn', 'gitRaw', 'jumpPlanTrusted', 'conductorNow', 'refreshPrList', 'prOpenNow', 'prLists', 'worktreeOf', 'chats', 'parkedWorking', 'pipelineLive', 'chatMessage', 'savedModeModel', 'loadChat'];

/** Gives the dash push routes and shared git lock helpers. */
export function dashPushRoutes(ctx) {
  const { json, safeName, projByName, pipelineBase, tilde, gitIn, gitRaw, jumpPlanTrusted, conductorNow, refreshPrList, prOpenNow, prLists, worktreeOf, chats, parkedWorking, pipelineLive, chatMessage, savedModeModel, loadChat } = ctx;
// ---------- dash push: the conductor pushes validated plan files (plan 3e: .plans/20261203-205827-conductor-go.md, D4–D8) ----------

/** Gives the plan names (file names with no `.md`) of the folder `dir`; a missing folder gives []. */
const planNamesIn = (dir) => { try { return readdirSync(dir).filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3)); } catch { return []; } };
/**
 * Gives the files of the plan `slug` of `proj` that dash push commits, relative to the root (D5): the plan file, and
 * each file in `validDir` whose name starts with `<slug>-`. A file of a longer plan name (`<slug>-<more>-…`, a plan in
 * `plansDir` or `doneDir`) belongs to that plan, and a file that git ignores (the `-pre-round-<n>.md` snapshots) is left out.
 */
const planPushFiles = async (proj, slug) => {
  const longer = [...new Set([...planNamesIn(proj.plansDir), ...planNamesIn(proj.doneDir)])].filter((o) => o !== slug && o.startsWith(slug + '-'));
  let names = [];
  try { names = readdirSync(proj.validDir).sort(); } catch {}
  const out = [path.relative(proj.root, path.join(proj.plansDir, slug + '.md'))];
  for (const n of names) {
    if (!n.startsWith(slug + '-') || longer.some((o) => n.startsWith(o + '-'))) continue;
    const full = path.join(proj.validDir, n);
    try { if (!statSync(full).isFile()) continue; } catch { continue; }
    const rel = path.relative(proj.root, full);
    // exit 0: git ignores the file
    if ((await gitIn(proj.root, ['check-ignore', '-q', '--', rel])).ok) continue;
    out.push(rel);
  }
  return out;
};

/**
 * The git work of each main checkout (D8): root → `{ push, pulls }`. A push holds the root alone; pulls of the same
 * root can run together. Each check and change runs with no `await` between them; an entry with no push and 0 pulls
 * is deleted.
 */
const rootGitBusy = new Map();
const busyOf = (root) => rootGitBusy.get(root) || { push: false, pulls: 0 };
const busySet = (root, v) => { if (!v.push && !v.pulls) rootGitBusy.delete(root); else rootGitBusy.set(root, v); };

/** Gives the fixed cause of a failed `git push` from its stderr `err` (D7); git's own text never goes further. */
const pushCause = (err, base) => /\[remote rejected\]|pre-receive hook declined/.test(err) ? 'the remote refused it'
  : /non-fast-forward|fetch first/.test(err) ? 'origin/' + base + ' moved'
    : /Authentication failed|Permission denied/.test(err) ? 'authentication failed'
      : /Could not resolve host|unable to access/.test(err) ? 'no connection' : 'git push failed';

/**
 * Commits the plan files of `b.slugs` of the project `b.project` in its main checkout and pushes the commit to
 * origin/<base> (POST /api/conductor/push, D4–D8). The commit holds only the files of planPushFiles(), is made on top
 * of a verified origin/<base>, and is checked before the push (its parent, its paths and the content of each file).
 * A plan whose files are all on origin/<base> already is skipped. A parent plan (header line `> **Master plan.**`,
 * hasMasterMarker()) needs no validation log (#75). A plan whose Sprint and Base lines do not agree with the long
 * sprints of the group gets 409 (sprintBaseHold(), long sprint plan D4). Refuses with the 400/404/409 answers of D4, and
 * answers `{ ok: false, output }` for a busy root, a refused commit and a failed push (a failed push keeps the local
 * commit). No git or hook output goes into an answer or the server log. Returns `{ code, body }` of the HTTP answer;
 * on success the body is `{ ok: true, commit, pushed, skipped, files, base }`.
 */
const conductorPush = async (b) => {
  const no = (code, error) => ({ code, body: { error } });
  const refuse = (output) => ({ code: 200, body: { ok: false, output } });
  if (!conductorNow().ownsConductors()) return refuse(conductorNow().NOT_OWNER);
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const raw = b.slugs;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 10
    || !raw.every((s) => typeof s === 'string' && safeName(s) && !s.startsWith('.'))) return no(400, 'bad slugs');
  const slugs = [...new Set(raw)];
  const base = pipelineBase(proj);
  if (path.resolve(proj.plansDir) !== path.join(proj.root, '.plans'))
    return no(409, 'A plan must go into ' + tilde(path.join(proj.root, '.plans')) + '/: the launcher reads only that folder on origin/' + base + '.');
  const root = proj.root;
  // the lock (D8): checked and taken with no await between
  const held = busyOf(root);
  if (held.push) return refuse('a push of ' + proj.name + ' is running: try again');
  if (held.pulls > 0) return refuse('a pull runs in ' + proj.name + ': try again');
  busySet(root, { ...held, push: true });
  const log = (step, cause) => console.log('conductor push ' + proj.name + ': ' + step + ' failed (' + cause + ')');
  try {
    const br = await gitIn(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
    if (!br.ok || br.out !== base) return no(409, tilde(root) + ' is on ' + (br.ok ? br.out : 'no branch') + ', not ' + base + ': push the plans by hand');
    // an explicit refspec: the fetch must update origin/<base>, else a stale ref lets a commit through that cannot be pushed
    const fetchRef = ['fetch', '-q', 'origin', '+refs/heads/' + base + ':refs/remotes/origin/' + base];
    // the start of a plan fetches the same ref (fetchOrigin()): each call here that writes it waits for the earlier one
    const refGit = (args) => fetchLine(root, () => gitIn(root, args));
    if (!(await refGit(fetchRef)).ok) { log('fetch', 'git fetch failed'); return no(409, 'cannot fetch origin/' + base + ': push the plans by hand'); }
    const originRef = 'refs/remotes/origin/' + base;
    const [head, origin] = await Promise.all([gitIn(root, ['rev-parse', 'HEAD']), gitIn(root, ['rev-parse', originRef])]);
    if (head.ok && origin.ok && head.out !== origin.out && (await gitIn(root, ['merge-base', '--is-ancestor', 'HEAD', originRef])).ok) {
      // local <base> is behind: move it to the fetched ref by name, never to the branch's configured upstream
      if (!(await gitIn(root, ['merge', '--ff-only', '-q', originRef])).ok) {
        log('merge', 'git merge --ff-only failed');
        return no(409, 'cannot fast-forward local ' + base + ' to origin/' + base + ': push the plans by hand');
      }
    }
    const [head2, origin2] = await Promise.all([gitIn(root, ['rev-parse', 'HEAD']), gitIn(root, ['rev-parse', originRef])]);
    if (!head2.ok || !origin2.ok || head2.out !== origin2.out) return no(409, 'local ' + base + ' differs from origin/' + base + ': push the plans by hand');
    const verified = head2.out;
    // the plan guards read the stored content (D5): hash-object -w stores each file as git commits it
    const plans = [], ids = new Map();
    for (const slug of slugs) {
      const file = path.join(proj.plansDir, slug + '.md');
      if (!existsSync(file)) return no(404, 'plan not found: ' + slug);
      const files = await planPushFiles(proj, slug);
      for (const rel of files) {
        if (ids.has(rel)) continue;
        const h = await gitIn(root, ['hash-object', '-w', '--', rel]);
        if (!h.ok || !h.out) return no(404, 'plan not found: ' + slug);
        ids.set(rel, h.out);
      }
      const t = await gitRaw(root, ['cat-file', 'blob', ids.get(files[0])]);
      if (!t.ok) return no(404, 'plan not found: ' + slug);
      if (ownerQuestions(t.out).length) return no(409, 'the plan has questions for the owner: ' + slug);
      // the Sprint and Base lines must agree with the long sprints of the group (long sprint plan, D4)
      const why = conductorNow().sprintBaseHold(proj.group, t.out);
      if (why) return no(409, why + ': ' + slug);
      // a parent plan holds no steps and is never started: it needs no validation log (#75)
      if (!conductorNow().hasRoundLog(proj, slug) && !jumpPlanTrusted(proj, slug, t.out) && !hasMasterMarker(t.out)) return no(409, 'validate the plan first: ' + slug);
      plans.push({ slug, files });
    }
    // each file once: a file of two named plans goes with the first
    const seen = new Set(), pushed = [], skipped = [], paths = [];
    let updated = 0;
    for (const p of plans) {
      const own = p.files.filter((f) => !seen.has(f));
      own.forEach((f) => seen.add(f));
      const same = !own.length || ((await gitIn(root, ['diff', '--quiet', originRef, '--', ...own])).ok
        && (await gitIn(root, ['ls-files', '--others', '--exclude-standard', '--', ...own])).out === '');
      if (same) { skipped.push(p.slug); continue; }
      pushed.push(p.slug);
      paths.push(...own);
      // a plan file that origin/<base> has already is an update (for example a lead's edit of a parent plan)
      if ((await gitIn(root, ['cat-file', '-e', originRef + ':' + p.files[0]])).ok) updated++;
    }
    if (!pushed.length) return { code: 200, body: { ok: true, commit: null, pushed, skipped, files: 0, base } };
    const staged = await gitIn(root, ['diff', '--cached', '--name-only', '--', ...paths]);
    if (!staged.ok) { log('add', 'git diff --cached failed'); return refuse('not committed: a git hook or the index refused the commit. The dashboard log has the details.'); }
    if (staged.out) return no(409, staged.out.split('\n')[0] + ' is staged by hand: push the plans by hand');
    const verb = !updated ? 'add' : updated === pushed.length ? 'update' : 'add and update';
    const msg = pushed.length === 1 ? ['-m', 'docs(plans): ' + verb + ' ' + pushed[0] + ' plan'] : ['-m', 'docs(plans): ' + verb + ' ' + pushed.length + ' plans', '-m', pushed.join('\n')];
    const add = await gitIn(root, ['add', '--', ...paths]);
    const commit = add.ok ? await gitIn(root, ['commit', '--only', ...msg, '--', ...paths]) : null;
    if (!add.ok || !commit.ok) {
      log(add.ok ? 'commit' : 'add', add.ok ? 'git commit failed' : 'git add failed');
      // the index goes back as it was: these paths were not staged before (the staged check), the work tree stays
      await gitIn(root, ['reset', '-q', '--', ...paths]);
      return refuse('not committed: a git hook or the index refused the commit. The dashboard log has the details.');
    }
    const sha = (await gitIn(root, ['rev-parse', 'HEAD'])).out;
    const parent = await gitIn(root, ['rev-parse', 'HEAD^']);
    const names = await gitIn(root, ['diff', '--name-only', verified, 'HEAD']);
    const list = names.ok && names.out ? names.out.split('\n') : [];
    if (!parent.ok || parent.out !== verified || !names.ok || list.some((f) => !paths.includes(f))) {
      log('commit', 'the commit holds other files');
      return refuse('the commit ' + sha + ' holds other files: not pushed');
    }
    for (const rel of paths) {
      const r = await gitIn(root, ['rev-parse', 'HEAD:' + rel]);
      if (!r.ok || r.out !== ids.get(rel)) {
        log('commit', 'a file changed during the push');
        return refuse('a file changed during the push: not pushed. The commit ' + sha + ' stays on local ' + base + '.');
      }
    }
    const push = await refGit(['push', 'origin', sha + ':refs/heads/' + base]);
    if (!push.ok) {
      // the push can have gone through (for example a lost answer): fetch again and compare
      const again = (await refGit(fetchRef)).ok ? await gitIn(root, ['rev-parse', originRef]) : null;
      if (!again || !again.ok || again.out !== sha) {
        const cause = pushCause(push.err, base);
        log('push', cause);
        return refuse('not pushed: ' + cause + '. The commit ' + sha + ' stays on local ' + base + '. The dashboard log has the details.');
      }
    }
    return { code: 200, body: { ok: true, commit: sha, pushed, skipped, files: list.length, base } };
  } finally {
    const now = busyOf(root);
    busySet(root, { ...now, push: false });
  }
};

/** The plans (`<project>/<slug>`) whose /merge-parent request runs now (plan 3e D18). */
const mergeParentBusy = new Set();
/**
 * Sends `/merge-parent <base>` to the chat of the plan `b.slug` of the project `b.project` (POST
 * /api/conductor/merge-parent, plan 3e D18), as the /merge-parent button of the chat does. `<base>` is the base of
 * the plan's open PR. Refuses a dashboard that does not own the conductors, a plan with no open PR by a fresh good
 * read, no worktree, and a plan whose chat or run works. Returns `{ code, body }`; on success `{ ok: true, base }`.
 */
const conductorMergeParent = (b) => planPrChat(b, (base) => '/merge-parent ' + base);
/** Sends `textOf(base)` to the chat of a plan with an open PR, with the checks of conductorMergeParent(). */
const planPrChat = async (b, textOf) => {
  const no = (code, error) => ({ code, body: { error } });
  const busy = { code: 200, body: { ok: false, output: 'the plan\'s chat or run is working: try again later' } };
  if (!conductorNow().ownsConductors()) return { code: 200, body: { ok: false, output: conductorNow().NOT_OWNER } };
  const proj = safeName(b.project) ? projByName(String(b.project)) : null;
  if (!proj || !proj.group) return no(400, 'bad project');
  if (!proj.hasPipeline) return no(400, 'not a pipeline project');
  const slug = String(b.slug || '');
  if (!safeName(slug) || slug.startsWith('.') || !existsSync(path.join(proj.plansDir, slug + '.md'))) return no(404, 'plan not found');
  await refreshPrList(proj);
  if (!prOpenNow(proj, slug)) return no(409, 'the plan has no open PR, or the PR list cannot be read now');
  // the PR's own base, as the /merge-parent button sends it (page/js/main.js: '/merge-parent ' + d.baseRefName)
  const base = prLists[proj.root].byBranch['auto/' + slug].base;
  if (!existsSync(worktreeOf(proj, slug))) return no(409, 'the plan has no worktree: run /merge-parent by hand');
  const key = proj.name + '/' + slug;
  // the reservation: checked and added with no await between
  if (mergeParentBusy.has(key)) return busy;
  mergeParentBusy.add(key);
  try {
    const working = (c) => !!(c && (c.busy || c.waits.size || c.bg.size));
    if (working(chats.get(key)) || parkedWorking(key)) return busy;
    // chatMessage() checks a live run only when no chat is open
    if (await pipelineLive(proj, slug)) return busy;
    // the chat can have started a turn during that await
    const now = chats.get(key);
    if (working(now)) return busy;
    const r = await chatMessage(proj, slug, { text: textOf(base), ...savedModeModel(now, loadChat(proj, slug)) });
    return { code: 200, body: r.ok ? { ok: true, base } : r };
  } finally { mergeParentBusy.delete(key); }
};

  const routes = [
  // dash push: one commit of validated plan files, pushed to origin/<base> (plan 3e D4–D8)
  { method: 'POST', path: '/api/conductor/push', handler: async ({ res, b }) => { const r = await conductorPush(b); return json(res, r.code, r.body); } },
  // dash merge-parent: /merge-parent <base> to the chat of a plan with an open PR (plan 3e D18)
  { method: 'POST', path: '/api/conductor/merge-parent', handler: async ({ res, b }) => { const r = await conductorMergeParent(b); return json(res, r.code, r.body); } },
  ];
  return { routes, busyOf, busySet, conductorPush, pushCause, planPrChat };
}
