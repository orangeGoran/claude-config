// The server part of the PO review handoff (docs/plans-dashboard.md, "PO review handoff"): the record file
// groups/<group>/po-review.json, the PR read, the one review request per sprint PR through ctx.gh() (REST `gh api`), the
// errors and the `sprint-po-review` event. The watcher sprint step (sprintTick() in ./routes.mjs) calls step() in the
// dashboard that holds the watcher lock, before the sprint issue sync. Pure helpers: ./po-review.mjs
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { readyPrs, reviewersFor, parsePrRead, isRefusal, PR_READ_JQ, NO_PO, POST_MAX, RETRY_MS } from './po-review.mjs';
import { prsKnown } from './sprint-issue.mjs';
import { repoOf } from '../../core/groups.mjs';
import { redact } from '../../core/watch.mjs';

/** The error that reviewsOf() gives while the record file cannot be read. */
export const BROKEN = 'the record file cannot be read';
/** The error of a record when the only trusted login is the PR author. */
export const ONLY_AUTHOR = 'no PO is set: the only trusted login is the PR author';
/**
 * The error of a record when the PR branch is not in the project's repo: a fork PR can use the branch name of a
 * plan, and only a person with write access can push a branch to the repo itself.
 */
export const FOREIGN_HEAD = 'not requested: the PR branch is not in this repo';

const uniq = (list) => [...new Set(list || [])];
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);
const iso = (ms) => new Date(ms).toISOString();

/**
 * Merges the patch `patch` into the record `rec` (D4, D5). A patch key with the value undefined removes the field. Gives
 * the new record with `done` (no `posting`, no `todo`, and a login in `requested` or `unconfirmed`) and `error`: the
 * unconfirmed logins give the D4 text; else the refused logins give `not requested from <login>: <reason>`; else the
 * `error` of the patch, or null. A record whose `requested` gets a login loses `trusted` and `retryAfter`. `at` changes
 * only when another field changed.
 */
export function putRecord(rec, patch, now = Date.now()) {
  const old = rec || {};
  const r = { ...old, ...patch };
  for (const k of Object.keys(patch)) if (patch[k] === undefined) delete r[k];
  r.requested = uniq(r.requested); r.unconfirmed = uniq(r.unconfirmed); r.todo = uniq(r.todo);
  r.refused = r.refused && typeof r.refused === 'object' && !Array.isArray(r.refused) ? r.refused : {};
  if (r.requested.length > (old.requested || []).length) { delete r.trusted; delete r.retryAfter; }
  const ref = Object.keys(r.refused);
  r.error = r.unconfirmed.length ? 'request not confirmed for ' + r.unconfirmed.join(', ') + ': check the reviewers of the PR on GitHub'
    : ref.length ? 'not requested from ' + ref[0] + ': ' + r.refused[ref[0]] + (ref.length > 1 ? ' and ' + (ref.length - 1) + ' more' : '')
    : patch.error ?? null;
  r.done = !r.posting && !r.todo.length && (r.requested.length + r.unconfirmed.length) > 0;
  const { at: a1, ...x1 } = old, { at: a2, ...x2 } = r;
  r.at = JSON.stringify(x1) === JSON.stringify(x2) && a1 ? a1 : iso(now);
  return r;
}

/**
 * Makes the PO review part of the sprints area from the server context `ctx` (SPRINTS_NEEDS of ./routes.mjs).
 * `dir(group)` gives the group folder. Gives `{ step, load, recordsOf, reviewsOf }`.
 * Example: a ready PR `example/acme-api#7` of the active sprint `lang-demo` and the trusted login `ana-po` → step()
 * sends one review request and saves `{ "example/acme-api#7": { sprint: 'lang-demo', requested: ['ana-po'], done: true, … } }`.
 */
export function poReviewSync(ctx, { dir }) {
  /** Gives the path of the record file of `group`. */
  const reviewFile = (group) => path.join(dir(group), 'po-review.json');
  /** The groups whose broken record file was logged (one log line until the file is good again). */
  const brokenLogged = new Set();

  /** Reads the records of `group` (D4). A missing file gives {}; a file that cannot be read or is not a JSON object gives null. */
  const loadReviews = (group) => {
    let text;
    try { text = readFileSync(reviewFile(group), 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; }
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch { return null; }
  };
  /**
   * Writes the records `data` of `group` when their text differs from the file: first ctx.fence() (it throws LOST_LOCK),
   * then a temp file and a rename.
   */
  const saveReviews = (group, data) => {
    const f = reviewFile(group), text = JSON.stringify(data, null, 2) + '\n';
    let cur = null;
    try { cur = readFileSync(f, 'utf8'); } catch {}
    if (cur === text) return;
    ctx.fence();
    const tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, text);
    renameSync(tmp, f);
  };

  /**
   * Gives the records of sprint `name` of `group`, sorted by key, each with `pull` (its key). `data` is a loadReviews()
   * result (read now when not given); a file that cannot be read gives [].
   */
  const recordsOf = (group, name, data = loadReviews(group)) => {
    if (!data) return [];
    return Object.keys(data).sort().filter((k) => data[k] && typeof data[k] === 'object' && data[k].sprint === name)
      .map((k) => ({ ...data[k], pull: k }));
  };
  /**
   * Gives the `reviews` field of one sprint of GET /api/ledger: `[{ pull, url, requested, unconfirmed, error }]`; a
   * record with `prClosed` gives `error: null`. While the record file cannot be read, one item with the error
   * `the record file cannot be read`.
   */
  const reviewsOf = (group, name, data = loadReviews(group)) => {
    if (!data) return [{ pull: null, url: null, requested: [], unconfirmed: [], error: BROKEN }];
    return recordsOf(group, name, data).map((r) => ({ pull: r.pull, url: r.url || null, requested: r.requested || [],
      unconfirmed: r.unconfirmed || [], error: r.prClosed ? null : r.error || null }));
  };

  /**
   * The watcher step of `group`; `st` is the parsed /api/state body, `list` the loadSprints() result of the group.
   * Does nothing while the record file is broken (D4, one log line) or a PR list of the group is not known (D6). Then:
   * (a) a pending mark of an earlier tick becomes `unconfirmed` (no retry); (b) a PR that the PR list says is merged or
   * closed gets `prClosed`, and one that it says is open again loses it; (c) the one-by-one POSTs left in `todo`, then each ready PR with no final record: the PR
   * read, then one POST with the reviewers. At most POST_MAX POSTs per call. Each outcome is saved at once; a new error
   * text adds one `sprint-po-review` event. A gh failure never throws; a lost watcher lock throws ctx.LOST_LOCK.
   */
  const step = async (group, st, list) => {
    const data0 = loadReviews(group);
    if (!data0) {
      if (!brokenLogged.has(group)) { brokenLogged.add(group); console.log('po review ' + group + ': ' + BROKEN); }
      return;
    }
    brokenLogged.delete(group);
    const reg = ctx.allProjects().filter((p) => p.group === group);
    if (!prsKnown(reg, ctx.prLists)) return;
    const stp = ctx.groupProjects(group, st);
    const data = { ...data0 };
    const now = Date.now();
    // the trusted logins (sorted, lower case), read once per call and only when a POST or a ready PR needs them
    let tkRead = null;
    const trusted = () => tkRead || (tkRead = [...new Set((ctx.ledgerNow().loadQuestionSettings(group).trustedLogins || [])
      .map((l) => String(l).toLowerCase()).filter(Boolean))].sort());
    const liveSprints = new Set((list || []).filter((s) => (s.sprint.status === 'active' || s.sprint.status === 'paused') && !(s.sprint.errors || []).length).map((s) => s.name));
    /** Merges `patch` into the record `key` (a new record starts from `base`), saves the file, and adds the event of a new error. */
    const save = (key, patch, base = null) => {
      const old = data[key] || base || {};
      const r = putRecord(old, patch, Date.now());
      data[key] = r;
      saveReviews(group, data);
      if (r.error && r.error !== (old.error || null) && !r.prClosed)
        ctx.addEvents(ctx.groupChatProj(group), [{ type: 'sprint-po-review', sprint: r.sprint, pull: key, error: r.error }]);
      return r;
    };
    /** Gives the registry project to run gh in for record `rec` of PR `repo`: its own project, else a group project of the repo. */
    const projectFor = (rec, repo) => reg.find((p) => p.name === rec.project)
      || reg.find((p) => String(repoOf(p.issuesUrl) || '').toLowerCase() === String(repo).toLowerCase()) || null;
    const split = (key) => { const i = key.lastIndexOf('#'); return { repo: key.slice(0, i), number: Number(key.slice(i + 1)) }; };
    let budget = POST_MAX;
    /** Sends one POST of the logins `L` for the record `key` (D4): the pending mark first, then the request, then its outcome. */
    const post = async (key, proj, L, extra = {}, base = null) => {
      budget--;
      const { repo, number } = split(key);
      save(key, { ...extra, posting: { at: iso(Date.now()), logins: L } }, base);
      ctx.fence();
      const res = await ctx.gh(proj, ['api', '-X', 'POST', 'repos/' + repo + '/pulls/' + number + '/requested_reviewers', '--input', '-'],
        JSON.stringify({ reviewers: L }));
      const rec = data[key];
      const rest = (rec.todo || []).filter((l) => !L.includes(l));
      if (res.ok) save(key, { posting: undefined, requested: [...(rec.requested || []), ...L], todo: rest });
      else if (isRefusal(res.output) && L.length > 1) save(key, { posting: undefined, todo: uniq([...(rec.todo || []), ...L]) });
      else if (isRefusal(res.output)) save(key, { posting: undefined, refused: { ...(rec.refused || {}), [L[0]]: redact(ctx.ghProblem(String(res.output || ''))) }, todo: rest, trusted: trusted() });
      else save(key, { posting: undefined, unconfirmed: [...(rec.unconfirmed || []), ...L], todo: rest });
    };
    /**
     * Sends the one-by-one POSTs of the `todo` logins of record `key`, in order, while budget is left (D5). A login that
     * is no longer a trusted login of the group leaves `todo` with no POST.
     */
    const drain = async (key, proj) => {
      const tk = trusted();
      for (const login of [...(data[key].todo || [])]) {
        if (budget <= 0) return;
        if (!tk.includes(login)) { save(key, { todo: (data[key].todo || []).filter((l) => l !== login), error: data[key].error }); continue; }
        await post(key, proj, [login]);
      }
    };

    // (a) a pending mark of an earlier tick: the outcome of that POST is unclear, so it counts as sent (D4)
    for (const key of Object.keys(data).sort()) {
      const rec = data[key];
      if (!rec || typeof rec !== 'object' || !rec.posting) continue;
      const L = Array.isArray(rec.posting.logins) ? rec.posting.logins : [];
      save(key, { posting: undefined, unconfirmed: [...(rec.unconfirmed || []), ...L], todo: (rec.todo || []).filter((l) => !L.includes(l)), error: rec.error });
    }
    // (b) the PR list says the PR is merged or closed, or that a closed PR is open again (D5); the list must be newer
    // than the record for "open again", so a list read from before a PR read that said closed does not undo it
    const listState = new Map();
    for (const proj of stp) {
      const repo = repoOf(proj.issuesUrl), at = (ctx.prLists[proj.root] || {}).at || 0;
      if (repo) for (const p of proj.plans || []) if (p.pr && p.pr.number) listState.set(repo + '#' + p.pr.number, { state: p.pr.state, at });
    }
    for (const key of Object.keys(data).sort()) {
      const rec = data[key], s = listState.get(key);
      if (!rec || typeof rec !== 'object' || !s) continue;
      if (!rec.prClosed && (s.state === 'MERGED' || s.state === 'CLOSED')) save(key, { prClosed: true, error: rec.error });
      else if (rec.prClosed && s.state === 'OPEN' && s.at > (Date.parse(rec.at) || 0)) save(key, { prClosed: undefined, error: rec.error });
    }
    // (c1) the one-by-one POSTs left from a split (D5)
    for (const key of Object.keys(data).sort()) {
      const rec = data[key];
      if (!rec || typeof rec !== 'object' || !(rec.todo || []).length || rec.prClosed || !liveSprints.has(rec.sprint)) continue;
      const proj = projectFor(rec, split(key).repo);
      if (!proj) continue;
      await drain(key, proj);
    }
    // (c2) each ready PR with no final record (D1, D2, D3)
    for (const it of readyPrs(stp, list, repoOf)) {
      if (budget <= 0) return;
      const tk = trusted();
      const rec = data[it.key] && typeof data[it.key] === 'object' ? data[it.key] : null;
      if (rec && (rec.done || (rec.todo || []).length)) continue;
      if (rec && rec.retryAfter && Date.parse(rec.retryAfter) > now) continue;
      if (rec && sameList(rec.trusted, tk)) continue;
      const base = { sprint: it.sprint, project: it.project, plan: it.plan, url: it.url, title: it.title,
        requested: [], unconfirmed: [], refused: {}, todo: [], done: false, error: null };
      if (!tk.length) { save(it.key, { error: NO_PO, trusted: tk }, base); continue; }
      const proj = projectFor(rec || base, it.repo);
      if (!proj) continue;
      const read = await ctx.gh(proj, ['api', 'repos/' + it.repo + '/pulls/' + it.number, '--jq', PR_READ_JQ]);
      const again = { retryAfter: iso(now + RETRY_MS), trusted: undefined };
      if (!read.ok) { save(it.key, { ...again, error: 'cannot read PR #' + it.number + ': ' + redact(ctx.ghProblem(String(read.output || ''))) }, base); continue; }
      const pr = parsePrRead(read.out);
      if (!pr) { save(it.key, { ...again, error: 'cannot read PR #' + it.number + ': bad answer' }, base); continue; }
      if (pr.state !== 'open') { save(it.key, { prClosed: true, error: rec ? rec.error : null }, base); continue; }
      // a fork PR with the branch name of the plan gets no review request (GitHub text only from write access)
      if (String(pr.head || '').toLowerCase() !== it.repo.toLowerCase()) { save(it.key, { error: FOREIGN_HEAD, trusted: tk }, base); continue; }
      // a change of the trusted logins tries every login again
      const refused = rec && !sameList(rec.trusted, tk) ? {} : (rec && rec.refused) || {};
      const { send, have } = reviewersFor(tk, pr.author, pr.requested);
      const patch = { prClosed: undefined, retryAfter: undefined, refused, requested: [...((rec && rec.requested) || []), ...have] };
      if (!send.length && !have.length) { save(it.key, { ...patch, error: ONLY_AUTHOR, trusted: tk }, base); continue; }
      if (!send.length) { save(it.key, patch, base); continue; }
      await post(it.key, proj, send, patch, base);
      // a 4xx of several logins: one POST per login follows (D5)
      await drain(it.key, proj);
    }
  };

  return { step, load: loadReviews, recordsOf, reviewsOf };
}
