// "Finish and merge" (docs/plans-dashboard.md, "Finish and merge"): the owner picks open PRs, and the watcher brings each one
// to its merge: it asks the plan's chat to solve a conflict, waits for the checks and merges. The picks of a group are in
// groups/<group>/merge-handover.json. Pure rules: ./rules.mjs
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { redact } from '../../core/watch.mjs';
import { repoOf } from '../../core/groups.mjs';
import { taskLines } from '../pr/routes.mjs';
import { PR_VIEW_FIELDS, parsePrView, newestChecks } from '../sprints/auto-merge.mjs';
import { nextStep, keyOf, changelogText, changelogOnly, sinceApproval, answerSheet, summaryLines, allStill, SETTLE_MS } from './rules.mjs';

/** The server context keys of this feature. */
export const MERGE_HANDOVER_NEEDS = ['json', 'allProjects', 'groupChatProj', 'ledgerNow', 'launchNow', 'holdsLock', 'fence', 'gh', 'ghProblem', 'prLists', 'refreshPrList',
  'dashPushNow', 'prNow', 'prUpdateNow', 'notifyMac', 'canNotify', 'mutedNow', 'telegramNow', 'addEvents'];
const FILE = 'merge-handover.json';
const PICKS_MAX = 50;
/** A merge that the branch rules block for this time (ms) needs the owner. */
const BLOCKED_MS = 10 * 60000;
const METHODS = ['merge', 'squash', 'rebase'];
const iso = (ms) => new Date(ms).toISOString();

/**
 * Makes the routes and the watcher step from the server context `ctx`. Gives `{ routes, viewOf, active, tick }`:
 * - `viewOf(group)`: `{ '<project>#<n>': { state, why, owner } }` for GET /api/ledger.
 * - `active(group)`: tells if the watcher has work for the group. `tick(group, st)`: one step; `st` is the /api/state list.
 */
export function mergeHandoverRoutes(ctx) {
  const fileOf = (group) => path.join(ctx.ledgerNow().LEDGER_DIR, group, FILE);
  /** Reads `{ prs, settle, told }`. A missing file gives empty records; a file that cannot be read throws, so no write replaces it. */
  const load = (group) => {
    let text;
    try { text = readFileSync(fileOf(group), 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return { prs: {}, settle: {}, told: '' }; throw e; }
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || !v.prs || typeof v.prs !== 'object') throw new Error('bad ' + FILE);
    return { prs: v.prs, settle: v.settle || {}, told: v.told || '' };
  };
  /** Changes the file with `fn(data)`: read, change and write with no await, so a click and the watcher never lose a change. */
  const change = (group, fn) => {
    const data = load(group), old = JSON.stringify(data);
    fn(data);
    if (JSON.stringify(data) === old) return data;
    const f = fileOf(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, f);
    return data;
  };

  const no = (code, error) => ({ code, body: { error } });
  /** The checks of both POST handlers: a request of the page (an `Origin` header) and a known group. */
  const refused = (req, b) => (!req?.headers?.origin ? no(403, 'only the dashboard page can hand over a PR')
    : !ctx.groupChatProj(String(b?.group || '').toLowerCase()) ? no(400, 'bad group') : null);
  const guarded = (fn) => {
    try { return fn(); } catch (e) {
      console.log('merge handover: ' + redact(String((e && e.message) || e)));
      return no(500, 'cannot save the hand-over: see server.log');
    }
  };
  /** POST /api/merge/hand-over: `{ group, method, prs: [{ project, slug, number, head }] }`, `head` is the commit that the owner saw. */
  const handOver = (req, b) => {
    const bad = refused(req, b);
    if (bad) return bad;
    const group = String(b.group).toLowerCase();
    if (!Array.isArray(b.prs) || !b.prs.length || b.prs.length > PICKS_MAX) return no(400, 'pick 1 to ' + PICKS_MAX + ' PRs');
    const picks = [];
    for (const x of b.prs) {
      const proj = ctx.allProjects().find((p) => p.group === group && p.name === x?.project);
      if (!proj || !proj.hasPipeline) return no(400, 'bad project');
      const pr = ctx.prLists[proj.root]?.byBranch?.['auto/' + x.slug];
      if (!pr || pr.number !== x.number || pr.state !== 'OPEN') return no(409, 'PR #' + String(x.number).slice(0, 10) + ' is not open');
      if (!/^[0-9a-f]{40}$/.test(String(x.head))) return no(409, 'the last commit of PR #' + x.number + ' is not known yet: try again');
      picks.push({ state: 'on', project: proj.name, slug: x.slug, number: x.number, head: x.head, base: pr.base || null,
        method: METHODS.includes(b.method) ? b.method : null, why: 'handed over, starts at the next check', at: iso(Date.now()) });
    }
    return guarded(() => {
      change(group, (d) => { for (const e of picks) d.prs[keyOf(e.project, e.number)] = e; d.told = ''; });
      return { code: 200, body: { ok: true, count: picks.length } };
    });
  };
  /** POST /api/merge/take-back: `{ group, project, number }`. */
  const takeBack = (req, b) => refused(req, b) || guarded(() => {
    change(String(b.group).toLowerCase(), (d) => { delete d.prs[keyOf(b.project, b.number)]; });
    return { code: 200, body: { ok: true } };
  });

  const viewOf = (group) => {
    try { return Object.fromEntries(Object.entries(load(group).prs).map(([k, e]) => [k, { state: e.state, why: e.why, owner: !!e.owner }])); } catch { return {}; }
  };
  const active = (group) => { try { return Object.keys(load(group).prs).length > 0; } catch { return false; } };

  const paused = () => !!ctx.launchNow()?.pause?.reason();
  const api = async (proj, args) => {
    const r = await ctx.gh(proj, ['api', ...args]);
    return r.ok ? String(r.out) : null;
  };
  /**
   * Checks the commits that came after the approved commit of `e`. Allowed are merges of the target branch and commits
   * that only repair the version or the changelog entry. Gives null when all are fine, else the reason; `retry` marks a
   * failed read.
   */
  const newCommits = async (proj, e, pr) => {
    if (pr.headRefOid === e.head) return null;
    const cannot = { retry: true, why: 'the new commits cannot be read' };
    const out = await api(proj, ['--paginate', 'repos/{owner}/{repo}/pulls/' + e.number + '/commits?per_page=100', '--jq', '.[] | {sha, parents: [.parents[].sha]} | tojson']);
    if (out === null) return cannot;
    let commits;
    try { commits = out.split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return cannot; }
    const since = sinceApproval(commits, e.head, pr.headRefOid);
    if (!since) return { why: 'its commits changed after your check: look at it again' };
    for (const sha of since.merged) {
      const n = await api(proj, ['repos/{owner}/{repo}/compare/' + encodeURIComponent(pr.baseRefName) + '...' + sha, '--jq', '.ahead_by']);
      if (n === null) return cannot;
      if (n.trim() !== '0') return { why: 'a branch other than ' + pr.baseRefName + ' was merged in after your check: look at it again' };
    }
    for (const sha of since.own) {
      const f = await api(proj, ['repos/{owner}/{repo}/commits/' + sha, '--jq', '[.files[] | {filename, patch}] | tojson']);
      if (f === null) return cannot;
      let files = null;
      try { files = JSON.parse(f); } catch {}
      if (!changelogOnly(files)) return { why: 'commit ' + sha.slice(0, 7) + ' changed code after your check: look at it again' };
    }
    return null;
  };

  /**
   * Brings the ready PR `e` to its merge. Gives the patch of its entry. `still()` tells if the owner did not take it back.
   * Open questions of the decision sheet get their tick first; with `sheetOnly` it stops after that and never merges.
   */
  const finish = async (proj, e, still, sheetOnly = false) => {
    const wait = (why, owner = false) => ({ why, owner }), back = (why) => ({ state: 'returned', why, owner: false });
    const r = await ctx.gh(proj, ['pr', 'view', String(e.number), '--json', PR_VIEW_FIELDS]);
    const pr = r.ok ? parsePrView(r.out, repoOf(proj.issuesUrl)) : null;
    if (!pr) return wait('GitHub does not answer');
    if (pr.state !== 'OPEN') return pr.state === 'MERGED' ? { state: 'merged', why: 'merged' } : back('closed on GitHub');
    if (pr.isCrossRepository) return back('the PR comes from a fork');
    if (pr.baseRefName.startsWith('auto/')) return wait('it moves to its target branch first');
    // a stacked PR moves to the plan base after its parent merged; any other new target is not what the owner approved
    if (e.base && pr.baseRefName !== e.base && !e.base.startsWith('auto/')) return back('its target branch changed to ' + pr.baseRefName);
    const extra = await newCommits(proj, e, pr);
    if (extra) return extra.retry ? wait(extra.why) : back(extra.why);
    const patch = { head: pr.headRefOid, base: pr.baseRefName };
    const sheet = answerSheet(pr.body, taskLines(pr.body));
    if (sheet.count) {
      if (!still() || paused()) return null;
      ctx.fence();
      const t = await ctx.gh(proj, ['pr', 'edit', String(e.number), '--body-file', '-'], sheet.body);
      return t.ok ? { ...patch, sheetAt: Date.now(), ...wait('its decision sheet is answered, its check runs') } : { ...patch, ...wait('GitHub did not save the answers of the decision sheet') };
    }
    const lines = pr.body.split('\n'), open = taskLines(pr.body).filter((t) => !/[xX]/.test(lines[t.line][t.at + 1])).length;
    if (open) return { ...patch, ...wait(open === 1 ? '1 box in the PR has no tick' : open + ' boxes in the PR have no tick', true) };
    if (sheetOnly) return { ...patch, ...wait('its decision sheet has no open box, but its check is red', true) };
    if (pr.reviewDecision === 'CHANGES_REQUESTED') return { ...patch, ...wait('a reviewer asks for changes', true) };
    const checks = newestChecks(pr.statusCheckRollup), red = checks.filter((c) => c.result === 'failed').map((c) => c.name);
    if (red.length) return { ...patch, ...wait('red checks: ' + red.slice(0, 5).join(', '), true) };
    if (checks.some((c) => c.result === 'running')) return { ...patch, ...wait('its checks run') };
    if (pr.mergeable !== 'MERGEABLE') return { ...patch, ...wait('GitHub still checks for conflicts') };
    if (!still() || paused()) return null;
    ctx.fence();
    if (pr.isDraft) {
      if (e.readied) return { ...patch, ...back('it is a draft again') };
      const d = await ctx.gh(proj, ['pr', 'ready', String(e.number)]);
      return d.ok ? { ...patch, readied: true, ...wait('marked ready, checked again before the merge') } : { ...patch, ...back('GitHub did not mark the draft ready') };
    }
    if (pr.mergeStateStatus === 'BEHIND') return { ...patch, ask: true };
    if (pr.mergeStateStatus === 'BLOCKED') {
      const since = e.blockedAt || Date.now();
      return { ...patch, blockedAt: since, ...wait('the branch rules of GitHub block the merge (for example a review is missing)', Date.now() - since >= BLOCKED_MS) };
    }
    if (!['CLEAN', 'HAS_HOOKS', 'UNSTABLE'].includes(pr.mergeStateStatus)) return { ...patch, ...wait('GitHub does not allow the merge yet') };
    const set = await ctx.prNow().mergeSettings(proj);
    const method = [e.method, set.default, set.methods[0]].find((m) => set.methods.includes(m));
    if (!still() || paused()) return null;
    ctx.fence();
    const m = await ctx.prNow().runPrAction(proj, { action: 'merge', number: e.number, method, head: pr.headRefOid, deleteBranch: true });
    return m.ok ? { ...patch, state: 'merged', why: 'merged into ' + pr.baseRefName } : { ...patch, ...back('the merge failed: ' + redact(ctx.ghProblem(String(m.output || '')))) };
  };

  /** Tells the owner one time when no handed-over PR can go on: a Mac notification, a Telegram message and one event. */
  const tell = (group) => {
    const data = load(group), list = Object.values(data.prs), lines = summaryLines(list);
    if (!allStill(list) || lines.join('\n') === data.told) return;
    change(group, (d) => {
      for (const [k, e] of Object.entries(d.prs)) if (e.state === 'merged') delete d.prs[k];
      d.told = summaryLines(Object.values(d.prs)).join('\n');
    });
    const count = (s) => list.filter((e) => e.state === s).length, merged = count('merged');
    const title = 'Finish and merge: ' + merged + ' merged, ' + (list.length - merged) + ' need you';
    const voice = ctx.canNotify() ? ctx.allProjects().find((p) => p.group === group && !ctx.mutedNow(p.name)) : null;
    ctx.notifyMac(voice, { title: group, subtitle: title, message: lines.join('\n') }, '?checklist=' + encodeURIComponent(group));
    ctx.telegramNow()?.onWorker(group + ' · ' + title + '\n' + lines.join('\n'));
    ctx.addEvents(ctx.groupChatProj(group), [{ type: 'merge-handover', merged, waiting: list.length - merged, text: lines.join('; ') }]);
  };

  const tick = async (group, st) => {
    if (!ctx.holdsLock() || paused() || !active(group)) return;
    const queues = ctx.ledgerNow().mergeQueuesOf(group, st);
    const rows = new Map(queues.flatMap((q) => q.prs.map((x, i) => [keyOf(x.project, x.number), { x, q, before: q.prs.slice(0, i).map((y) => y.number) }])));
    // the order of the queues: an earlier PR merges first
    const order = [...rows.keys()];
    const keys = Object.keys(load(group).prs).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    for (const key of keys) {
      const data = load(group), e = data.prs[key];
      if (!e || e.state === 'merged') continue;
      const proj = ctx.allProjects().find((p) => p.group === group && p.name === e.project);
      if (!proj) { change(group, (d) => { delete d.prs[key]; }); continue; }
      const still = () => { const c = load(group).prs[key]; return !!c && c.at === e.at && c.state === 'on'; };
      /** Saves `patch`, not over an entry that the owner took back or handed over again. */
      const save = (patch) => change(group, (d) => { if (d.prs[key]?.at === e.at) d.prs[key] = { ...d.prs[key], ...patch }; });
      const row = rows.get(key);
      if (!row) {
        // no open PR of a plan: the PR list tells how it ended. byBranch has the newest PR of a branch
        const pr = Object.values({ ...ctx.prLists[proj.root]?.allByBranch, ...ctx.prLists[proj.root]?.byBranch }).find((p) => p.number === e.number);
        if (pr?.state === 'MERGED') { if (e.state === 'on') save({ state: 'merged', why: 'merged' }); else change(group, (d) => { delete d.prs[key]; }); continue; }
        if (pr?.state === 'CLOSED') { change(group, (d) => { delete d.prs[key]; }); continue; }
      }
      if (e.state !== 'on') continue;
      const qKey = row ? row.q.project + '/' + row.q.base : '';
      const step = nextStep(e, row?.x || null, { before: row?.before, entries: data.prs, settling: Date.now() - (data.settle[qKey] || 0) < SETTLE_MS, now: Date.now() });
      if (step.do === 'wait') { save({ why: step.why, owner: !!step.owner }); continue; }
      if (step.do === 'return') { save({ state: 'returned', why: step.why, owner: false }); continue; }
      /** Asks the plan's chat; the lock of the PR update must be free, because the chat refuses while it is held. */
      const ask = async (kind) => {
        if (!still()) return;
        ctx.fence();
        const red = row.x.red || [];
        const r = await ctx.dashPushNow().planPrChat({ project: e.project, slug: e.slug }, (base) => (kind === 'changelog' ? changelogText(red) : '/merge-parent ' + base));
        if (r.body.ok) save({ asked: kind, askedAt: Date.now(), askedHead: row.x.head, owner: false,
          ...(kind === 'changelog' ? { changelogAsked: true, why: 'its chat repairs the changelog' } : { tries: (e.tries || 0) + 1, why: 'its chat merges the target branch in' }) });
        else if (r.body.error) save({ state: 'returned', why: redact(String(r.body.error)), owner: false });
        else save({ why: redact(String(r.body.output || 'its chat does not answer')), owner: false });
      };
      if (step.do === 'answer') { const p = await finish(proj, e, still, true); if (p) save(p); continue; }
      if (step.do !== 'merge') { await ask(step.do); continue; }
      const release = ctx.prUpdateNow().holdPrLock(proj, e.slug);
      if (!release) { save({ why: 'work on this plan runs', owner: false }); continue; }
      let patch;
      try {
        const plan = st.find((p) => p.name === e.project)?.plans?.find((p) => p.slug === e.slug);
        patch = await ctx.prUpdateNow().prUpdateBusy(proj, e.slug, plan, Date.now()) ? { why: 'work on this plan runs', owner: false } : await finish(proj, e, still);
      } finally { release(); }
      if (!patch) continue;
      const { ask: behind, ...rest } = patch;
      save(rest);
      // the rules of the conflict step count for a branch that is behind, too
      if (behind) {
        const again = nextStep(load(group).prs[key] || e, { ...row.x, status: 'conflict' }, { now: Date.now() });
        if (again.do === 'merge-parent') await ask('merge-parent'); else save(again.do === 'return' ? { state: 'returned', why: again.why } : { why: again.why, owner: false });
      }
      if (rest.state === 'merged') {
        change(group, (d) => { d.settle = { ...Object.fromEntries(Object.entries(d.settle).filter(([, at]) => Date.now() - at < SETTLE_MS)), [qKey]: Date.now() }; });
        await ctx.prLists[proj.root]?.loading;
        await ctx.refreshPrList(proj);
      }
    }
    tell(group);
  };

  const post = (fn) => async ({ req, res, b }) => { const r = fn(req, b); return ctx.json(res, r.code, r.body); };
  return { routes: [
    { method: 'POST', path: '/api/merge/hand-over', handler: post(handOver) },
    { method: 'POST', path: '/api/merge/take-back', handler: post(takeBack) },
  ], viewOf, active, tick };
}
