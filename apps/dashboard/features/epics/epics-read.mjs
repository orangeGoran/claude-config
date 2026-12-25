// The GitHub reads of the epics (docs/plans-dashboard.md, "Epics"): the open issues of the group repos and the
// sub-issues of each parent issue, kept in <CENTRAL>/epics.json. The reads write nothing on GitHub (epic-link.mjs makes the
// links), and only the dashboard that holds the watcher lock does them.
import path from 'node:path';
import { envMs } from '../../core/env.mjs';
import { ticketKey } from '../../core/groups.mjs';
import { groupRepos, issueRow, skipKind } from './epics.mjs';

// the version of epics.json: a file with another version counts as missing
const CACHE_V = 1;
const PAGE_SIZE = 100;
const PAGES_MAX = 20;
// the sub-issues of a parent are read again after this time, also when its mark did not change
const ROWS_TTL = 6 * 3600000;
// GitHub writes "rate limit" for its hourly limit and for its limit on fast calls; a plain HTTP 403 is a missing permission
const LIMIT_RE = /rate limit|HTTP 429/i;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Makes the reader of the epics from the server context: `{ load, refresh, check, relink, everyMs }`. `everyMs` is the
 * time between two refreshes (`DASH_EPICS_MS`, default 10 minutes, 0 = off).
 */
export function epicsReader(ctx) {
  const file = path.join(ctx.CENTRAL, 'epics.json');
  const everyMs = envMs('DASH_EPICS_MS', 600000, 86400000);
  const problem = (output) => ctx.redact(ctx.ghProblem(String(output || 'gh failed')));

  /** Gives the saved cache, or an empty one when the file is missing, broken or of another version. */
  const load = () => {
    const c = ctx.loadJson(file, null);
    return isObj(c) && c.v === CACHE_V && isObj(c.repos) && isObj(c.subs) ? c : { v: CACHE_V, triedAt: null, repos: {}, subs: {} };
  };
  /** Saves the cache. Without the watcher lock it writes nothing: another dashboard owns the file then. */
  const save = (cache) => { if (ctx.holdsLock()) ctx.writeJsonFile(file, cache); };

  /**
   * Reads all open issues of `repo` in `proj`'s folder, page by page. Returns `{ ok: true, issues, pages }` (the
   * issueRow() rows without the PRs) or `{ ok: false, output }`. A bad row or a bad page fails the whole read.
   */
  const listOpenIssues = async (proj, repo) => {
    const byNumber = new Map();
    for (let page = 1; page <= PAGES_MAX; page++) {
      const r = await ctx.gh(proj, ['api', 'repos/' + repo + '/issues?state=open&sort=created&direction=asc&per_page=' + PAGE_SIZE + '&page=' + page]);
      if (!r.ok) return r;
      let raw;
      try { raw = JSON.parse(r.out); } catch { raw = null; }
      if (!Array.isArray(raw)) return { ok: false, output: 'gh gave a bad issue list' };
      for (const one of raw) {
        const row = isObj(one) ? issueRow(one) : null;
        if (!row || !Number.isInteger(row.number) || (!row.pr && row.total === null)) return { ok: false, output: 'gh gave a bad issue list' };
        if (!row.pr && !byNumber.has(row.number)) byNumber.set(row.number, row);
      }
      // the PRs are in the same list, so all rows count for the last page
      if (raw.length < PAGE_SIZE) return { ok: true, issues: [...byNumber.values()], pages: page };
    }
    return { ok: false, output: 'more than ' + PAGES_MAX * PAGE_SIZE + ' open issues and PRs' };
  };

  /** Reads the issue list of one repo into `cache`. Returns false when GitHub's rate limit stops the refresh. */
  const readRepo = async (cache, { repo, proj }) => {
    const old = cache.repos[repo] || { at: null, error: '', issues: [] };
    const r = await listOpenIssues(proj, repo);
    if (!r.ok) {
      cache.repos[repo] = { ...old, error: problem(r.output) };
      return !LIMIT_RE.test(String(r.output));
    }
    const issues = r.issues.map(({ number, title, url, body, total, completed, updatedAt, parent }) =>
      ({ number, title, url, total, completed, updatedAt, parent, skip: skipKind(title, body) }));
    const listed = new Set(issues.map((i) => i.number));
    // an issue that closes between two pages moves one row to the page before, which was read already: so a parent that
    // is missing from a list of more pages stays until the next list does not have it either
    if (r.pages > 1) for (const i of old.issues) if (i.total > 0 && !i.gone && !listed.has(i.number)) issues.push({ ...i, gone: true });
    cache.repos[repo] = { at: Date.now(), error: '', issues };
    const parents = new Set(issues.filter((i) => i.total > 0 && !i.skip).map((i) => ticketKey({ repo, number: i.number }).key));
    for (const key of Object.keys(cache.subs)) if (key.startsWith(repo + '#') && !parents.has(key)) delete cache.subs[key];
    return true;
  };

  /** Reads the sub-issues of the parent issue `i` into `cache` when they can be old. Returns false on a rate limit. */
  const readSubs = async (cache, { repo, proj }, i) => {
    const { key } = ticketKey({ repo, number: i.number });
    const old = cache.subs[key], mark = i.total + '/' + i.completed + '/' + i.updatedAt;
    if (old && old.rows && old.mark === mark && !old.error && Date.now() - old.at < ROWS_TTL) return true;
    const r = await ctx.listSubIssues(proj, { repo, number: i.number });
    if (!r.ok) {
      cache.subs[key] = { at: null, mark: null, rows: null, ...old, error: problem(r.output) };
      return !LIMIT_RE.test(String(r.output));
    }
    cache.subs[key] = { at: Date.now(), mark, error: '', rows: r.rows.map((s) => ({
      key: ticketKey(s).key, repo: s.repo.toLowerCase(), title: String(s.title || ''), url: s.url, state: s.state,
      stateReason: s.stateReason || null, closedAt: s.closedAt || null, skip: skipKind(s.title, s.body) })) };
    return true;
  };

  /** One refresh: the issue lists, then the sub-issues, one call after another (other tools use the same account). */
  const run = async (projects) => {
    const repos = [...groupRepos(projects).values()], cache = load();
    cache.triedAt = Date.now();
    const known = new Set(repos.map((r) => r.repo));
    for (const repo of Object.keys(cache.repos)) if (!known.has(repo)) delete cache.repos[repo];
    for (const key of Object.keys(cache.subs)) if (!known.has(key.slice(0, key.lastIndexOf('#')))) delete cache.subs[key];
    let go = true;
    for (const r of repos) if (go) go = await readRepo(cache, r);
    save(cache);
    for (const r of repos) for (const i of cache.repos[r.repo]?.issues || [])
      if (go && i.total > 0 && !i.skip && !i.gone) go = await readSubs(cache, r, i);
    save(cache);
  };
  let running = null;
  /** Reads GitHub for the resolveProject() objects `projects`. A second call during a refresh gets the same promise. */
  const refresh = (projects) => running ||= run(projects).finally(() => { running = null; });

  /**
   * The timer check: starts a refresh when this dashboard holds the watcher lock, a group project has a GitHub repo, and
   * the last refresh started `everyMs` ago or more. It never throws: an error goes to the log.
   */
  const check = async () => {
    try {
      if (!everyMs || !ctx.holdsLock()) return;
      const projects = ctx.allProjects();
      if (!groupRepos(projects).size) return;
      const age = Date.now() - load().triedAt;
      // a time in the future (the clock went back) does not stop the refresh
      if (age >= 0 && age < everyMs) return;
      await refresh(projects);
    } catch (e) { console.log('epics: ' + ctx.redact(String((e && e.message) || e))); }
  };

  /**
   * Writes the new parent of a ticket into the saved reads, with no call to GitHub. `ticket` and `parent` are ticket
   * keys in lower case. It waits for a running refresh first, because a refresh saves the whole file at its end. A
   * ticket with no open row changes nothing. The next refresh reads the old and the new parent again.
   */
  const relink = async (ticket, parent) => {
    while (running) await running.catch(() => {});
    // no await from here on: a refresh that starts now must see the change
    const cache = load();
    const issueOf = (key) => {
      const at = key.lastIndexOf('#'), number = +key.slice(at + 1);
      return (cache.repos[key.slice(0, at)]?.issues || []).find((i) => i.number === number) || null;
    };
    const row = issueOf(ticket);
    if (!row || row.gone) return;
    row.parent = parent;
    const count = (key, step) => { const i = issueOf(key); if (i) i.total = Math.max(0, (i.total || 0) + step); };
    for (const [key, sub] of Object.entries(cache.subs)) {
      if (key === parent || !sub.rows || !sub.rows.some((r) => r.key === ticket)) continue;
      sub.rows = sub.rows.filter((r) => r.key !== ticket);
      sub.mark = null;
      count(key, -1);
    }
    const to = cache.subs[parent];
    if (to && to.rows) {
      if (!to.rows.some((r) => r.key === ticket)) {
        to.rows.push({ key: ticket, repo: ticket.slice(0, ticket.lastIndexOf('#')), title: row.title, url: row.url, state: 'open', stateReason: null, closedAt: null, skip: null });
        count(parent, 1);
      }
      to.mark = null;
    }
    save(cache);
  };

  return { load, refresh, check, relink, everyMs };
}
