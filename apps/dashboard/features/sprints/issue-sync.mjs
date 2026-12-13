// The server part of the sprint issue (docs/plans-dashboard.md, "The sprint issue"): the record file
// groups/<group>/sprint-issue.json, the known-data check, the marker search, and the create, edit and close of one GitHub
// issue per sprint through ctx.gh() (REST `gh api`). The watcher sprint step (sprintTick() in ./routes.mjs) calls sync()
// in the dashboard that holds the watcher lock. Pure helpers: ./sprint-issue.mjs
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import {
  ISSUE_JQ, RECENT_JQ, BODY_JQ, PAGE_ROWS, SEARCH_PAGES, markerOf, issueRepo, groupRepos, searchStart, searchRepos, isGone,
  findMarked, searchDone, prsKnown, questionsKnown, spliceBlock, sprintIssueTitle, sprintIssueBody, blockHash,
} from './sprint-issue.mjs';
import { sprintView } from './sprints.mjs';
import { reviewSection } from './po-review.mjs';
import { planRows, repoOf } from '../../core/groups.mjs';
import { redact } from '../../core/watch.mjs';

/** The error of a record whose marker search could not read every issue it needed. */
export const NO_PROOF = 'cannot prove that the sprint has no issue yet';
/** The error of a record whose issue GitHub does not have any more (404 or 410). */
export const GONE = 'the sprint issue is gone';
/** The error that the card shows for each sprint while the record file cannot be read. */
export const BROKEN = 'the record file cannot be read';
/** The time after a failed or incomplete marker search before the next search, in ms. */
const SEARCH_WAIT_MS = 10 * 60000;

/**
 * Makes the sprint issue part of the sprints area from the server context `ctx` (SPRINTS_NEEDS of ./routes.mjs).
 * `dir(group)` gives the group folder; `savedOf(group)` the checkpoint state (loadSprintState()); `marksOf(group)` the
 * done-by-hand marks (loadSprintDone()); `timesOf(group)` the Map of the sprint event times (sprintTimes());
 * `recordsOf(group, name)` the PO review handoff records of a sprint (./po-review-sync.mjs; default: none), which give
 * the "Ready for PO review" section of the body.
 * Gives `{ loadIssues, saveIssues, issueOf, anyOpen, keepState, sync }`. `list` is always the loadSprints() result of
 * the group (`[{ name, sprint }]`).
 * Example: an active sprint `lang-demo` of group `acme` with no record → sync() creates the issue in the repo of the
 * first ticket and saves `{ "lang-demo": { repo, number, url, hash, closed: false, gone: false, error: null, at } }`.
 */
export function sprintIssueSync(ctx, { dir, savedOf, marksOf, timesOf, recordsOf = () => [] }) {
  /** Gives the path of the record file of `group`. */
  const issueFile = (group) => path.join(dir(group), 'sprint-issue.json');
  /** The groups whose broken record file was logged (one log line until the file is good again). */
  const brokenLogged = new Set();

  /**
   * Reads the records of `group` (D11). A missing file gives {}; a file that cannot be read or is not a JSON object
   * gives null.
   */
  const loadIssues = (group) => {
    let text;
    try { text = readFileSync(issueFile(group), 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; }
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch { return null; }
  };
  /** Writes the records `data` of `group`: first ctx.fence() (it throws LOST_LOCK), then a temp file and a rename. */
  const saveIssues = (group, data) => {
    ctx.fence();
    const f = issueFile(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, f);
  };

  /**
   * Gives the `issue` field of one sprint of GET /api/ledger: `{ repo, number, url, closed, error }`, or null when the
   * sprint has no record. While the record file cannot be read, a sprint with the status `status` active, paused or ended
   * gets `{ error: 'the record file cannot be read' }`. `recs` is a loadIssues() result (read now when not given).
   */
  const issueOf = (group, name, status, recs = loadIssues(group)) => {
    if (!recs) return ['active', 'paused', 'ended'].includes(status) ? { repo: null, number: null, url: null, closed: false, error: BROKEN } : null;
    const r = recs[name];
    if (!r || typeof r !== 'object') return null;
    return { repo: r.repo || null, number: r.number || null, url: r.url || null, closed: !!r.closed, error: r.error || null };
  };
  /** Tells if the record `r` has an issue that still needs work: a number, not closed and not gone. */
  const isOpen = (r) => !!(r && r.number && !r.closed && !r.gone);
  /** Tells if the record `r` is a pending create (a `creating` time and no number): GitHub can hold its issue already. */
  const isPending = (r) => !!(r && typeof r === 'object' && r.creating && !r.number);
  /**
   * Tells if the ended sprint `s` (with no errors) still needs work on its record `r`: the last edit and the close of its
   * issue, or the marker search of its pending create (a lost create answer can have made the issue).
   */
  const endWork = (s, r) => s.sprint.status === 'ended' && !s.sprint.errors.length && (isOpen(r) || isPending(r));
  /** Writes the one log line of a record file that cannot be read (D11), or forgets it when `recs` is readable. */
  const noteBroken = (group, recs) => {
    if (recs) { brokenLogged.delete(group); return; }
    if (!brokenLogged.has(group)) { brokenLogged.add(group); console.log('sprint issue ' + group + ': ' + BROKEN); }
  };
  /**
   * Tells if an ended sprint of `list` with no errors has an issue that still needs its close, or a pending create. A
   * record file that cannot be read gives false and its one log line (D11), also when the group has no live sprint.
   */
  const anyOpen = (group, list) => {
    const recs = loadIssues(group);
    noteBroken(group, recs);
    if (!recs) return false;
    return (list || []).some((s) => endWork(s, recs[s.name]));
  };
  /**
   * Tells if the checkpoint state of the sprint `name` must stay (D6): its issue is still open for the dashboard, or its
   * create is pending. A record file that cannot be read gives true.
   */
  const keepState = (group, name) => {
    const recs = loadIssues(group);
    return !recs || isOpen(recs[name]) || isPending(recs[name]);
  };

  /**
   * Syncs the issues of the sprints of `list` for `group`; `st` is the parsed /api/state body. Writes nothing while the
   * record file is broken (D11) or the PR lists and the question reads of the group are not known (D10). Then it creates
   * the issue of an active or paused sprint with no issue (after a marker search that proves that none exists, D3), edits
   * the block of an issue whose block changed (D4, D5), and closes the issue of an ended sprint in its last edit (D6). An
   * ended sprint with a pending create gets the marker search only: a found issue gets the close, and a complete search
   * with no find removes the record.
   * At most one GitHub write per sprint. A gh failure saves the error and does not throw; a lost watcher lock throws
   * ctx.LOST_LOCK.
   */
  const sync = async (group, st, list) => {
    const recs = loadIssues(group);
    noteBroken(group, recs);
    if (!recs) return;
    const live = (s) => s.sprint.status === 'active' || s.sprint.status === 'paused';
    const work = (list || []).filter((s) => !s.sprint.errors.length
      && ((live(s) && (!(recs[s.name] && recs[s.name].number) || isOpen(recs[s.name]))) || endWork(s, recs[s.name])));
    if (!work.length) return;
    const reg = ctx.allProjects().filter((p) => p.group === group);
    const stp = ctx.groupProjects(group, st);
    if (!prsKnown(reg, ctx.prLists)) return;
    const reads = stp.flatMap((p) => ctx.ticketsToRead(p.name, p.issuesUrl, p.plans || [], Date.now(), ctx.QUESTION_KEEP_MS).slice(0, ctx.QUESTION_TICKETS_MAX));
    if (!questionsKnown(reads, ctx.questionLists)) return;
    const now = Date.now();
    const rows = planRows(stp, now, ctx.STALE_RUN_MS);
    const qs = ctx.questionsState(group, stp);
    const saved = savedOf(group), marks = marksOf(group);
    const repos = groupRepos(reg);
    let times = null;
    const data = { ...recs };
    const put = (name, rec) => { data[name] = rec; saveIssues(group, data); };
    /** Saves the error `err` on the record `rec` of `name`, and logs it when its text changed. */
    const fail = (name, rec, err, extra = {}) => {
      if (rec.error !== err) console.log('sprint issue ' + group + '/' + name + ': ' + err);
      put(name, { ...rec, ...extra, error: err });
    };
    const ghError = (out) => redact(ctx.ghProblem(String(out || '')));
    /** Gives the project to run gh in for the repo `repo`: its group project, else the first group project with a GitHub repo. */
    const projectOf = (repo) => {
      const own = repos.find((r) => r.repo.toLowerCase() === String(repo || '').toLowerCase());
      return own ? own.project : repos.length ? repos[0].project : null;
    };
    const repoOfProject = (name) => repoOf((reg.find((p) => p.name === name) || {}).issuesUrl);

    for (const s of work) {
      const name = s.name, status = s.sprint.status, marker = markerOf(group, name);
      const view = sprintView(name, s.sprint, rows, saved[name], now, marks[name]);
      const mine = new Set(view.tickets.flatMap((t) => (t.plans || []).map((p) => p.project + '/' + p.slug)));
      const rec0 = recs[name] && typeof recs[name] === 'object' ? recs[name] : null;
      const d2 = issueRepo(s.sprint, reg);
      const myQs = qs.items.filter((q) => mine.has(q.project + '/' + q.plan));
      // all questions of the group: a handoff plan can name the sprint with no ticket of it; reviewSection() picks per plan
      const reviewText = reviewSection(recordsOf(group, name), qs.items);
      /** Gives the block; a ticket with no repo and no project links into the repo `fallback`. */
      const render = (fallback) => sprintIssueBody(view, myQs,
        { group, name, status, full: qs.full, reviewText, ticketsMax: ctx.QUESTION_TICKETS_MAX, repo: fallback, shipyardUrl: 'http://127.0.0.1:' + ctx.PORT + '/?checklist=' + encodeURIComponent(group), ticketUrl: (t) => {
          const repo = t.repo || ((t.projects || []).length ? repoOfProject(t.projects[0]) : null) || fallback;
          return repo ? 'https://github.com/' + repo + '/issues/' + t.number : null;
        } });
      let block = render((rec0 && rec0.repo) || d2.repo || null);
      let rec = rec0;
      if (!(rec && rec.number)) {
        // the create path (D3): a pending record, a marker search that must be complete, then the create
        if (rec && rec.searchAfter && Date.parse(rec.searchAfter) > now) continue;
        if (d2.error) { if (!rec || rec.error !== d2.error) fail(name, rec || {}, d2.error); continue; }
        // a pending record keeps its repo (D2): a retry after a reorder of the tickets searches and creates there
        const tgt = rec && rec.creating && rec.repo && rec.repo.toLowerCase() !== d2.repo.toLowerCase()
          ? { repo: rec.repo, project: projectOf(rec.repo) } : d2;
        block = render(tgt.repo);
        if (!times) times = timesOf(group);
        const start = searchStart(rec, (times.get(name) || {}).confirmed);
        if (!rec || !rec.creating) { rec = { repo: tgt.repo, creating: new Date(now).toISOString() }; put(name, rec); }
        let found = null, incomplete = false;
        for (const r of searchRepos(tgt, repos)) {
          const pages = [];
          let bad = false;
          for (let p = 1; p <= SEARCH_PAGES && !found; p++) {
            const q = 'repos/' + r.repo + '/issues?state=all' + (start ? '&since=' + start : '') + '&per_page=' + PAGE_ROWS + '&page=' + p;
            const res = await ctx.gh(r.project, ['api', q, '--jq', RECENT_JQ]);
            let got = null;
            if (res.ok) { try { got = JSON.parse(res.out); } catch {} }
            if (!Array.isArray(got)) { bad = true; break; }
            const hit = findMarked(got, marker);
            if (hit) found = { repo: r.repo, number: hit.number, url: hit.url };
            pages.push(got.length);
            if (got.length < PAGE_ROWS) break;
          }
          if (found) break;
          if (bad || !searchDone(pages)) incomplete = true;
        }
        if (found) {
          rec = { repo: found.repo, number: found.number, url: found.url, hash: null, closed: false, gone: false, error: null, at: new Date().toISOString() };
          put(name, rec);
          // the next tick links into the repo of the record: the same block now, so that tick sends no second PATCH
          block = render(found.repo);
        } else if (incomplete) {
          fail(name, rec, NO_PROOF, { searchAfter: new Date(now + SEARCH_WAIT_MS).toISOString() });
          continue;
        } else if (status === 'ended') {
          // an ended sprint gets no create: the complete search proves that its pending create made no issue
          delete data[name];
          saveIssues(group, data);
          continue;
        } else {
          ctx.fence();
          const res = await ctx.gh(tgt.project, ['api', '-X', 'POST', 'repos/' + tgt.repo + '/issues', '--jq', ISSUE_JQ, '--input', '-'],
            JSON.stringify({ title: sprintIssueTitle(name, s.sprint.goal), body: block }));
          let made = null;
          if (res.ok) { try { made = JSON.parse(res.out); } catch {} }
          if (!made || !made.number) { fail(name, rec, res.ok ? 'the create answer has no issue number' : ghError(res.output)); continue; }
          put(name, { repo: tgt.repo, number: made.number, url: made.url || null, hash: blockHash(block), closed: false, gone: false, error: null, at: new Date().toISOString() });
          continue;
        }
      }
      // the edit path (D4, D5, D6): one PATCH when the block changed, or the last edit and the close of an ended sprint
      const ended = status === 'ended';
      const hash = blockHash(block);
      if (hash === rec.hash && !rec.error && !ended) continue;
      const proj = projectOf(rec.repo);
      if (!proj) { fail(name, rec, 'no GitHub repo in the group'); continue; }
      const read = await ctx.gh(proj, ['api', 'repos/' + rec.repo + '/issues/' + rec.number, '--jq', BODY_JQ]);
      if (!read.ok) {
        if (isGone(read.output)) fail(name, rec, GONE, { gone: true });
        else fail(name, rec, ghError(read.output));
        continue;
      }
      let cur = null;
      try { cur = JSON.parse(read.out); } catch {}
      if (!cur || typeof cur !== 'object') { fail(name, rec, 'the issue body answer cannot be read'); continue; }
      const payload = { body: spliceBlock(typeof cur.body === 'string' ? cur.body : '', block, marker) };
      // a person's close is never undone or changed: only the last edit of an ended sprint whose issue is open sends a state
      if (ended && cur.state !== 'closed') Object.assign(payload, { state: 'closed', state_reason: 'completed' });
      ctx.fence();
      const res = await ctx.gh(proj, ['api', '-X', 'PATCH', 'repos/' + rec.repo + '/issues/' + rec.number, '--input', '-'], JSON.stringify(payload));
      if (!res.ok) { fail(name, rec, ghError(res.output)); continue; }
      put(name, { ...rec, hash, closed: ended, gone: false, error: null, at: new Date().toISOString() });
    }
  };

  return { loadIssues, saveIssues, issueOf, anyOpen, keepState, sync };
}
