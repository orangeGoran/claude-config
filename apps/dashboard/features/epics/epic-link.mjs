// The link between a ticket and an epic (docs/plans-dashboard.md, "The chat for all groups"): the facts of a proposed
// link from the saved reads, and the owner's click, which adds the ticket as a sub-issue on GitHub. This is the only
// write of the epics to GitHub, and the server reads both issues again before it.
import { ticketKey } from '../../core/groups.mjs';
import { groupRepos, issueRow, skipKind } from './epics.mjs';

const NO_LOCK = 'Links are made in the dashboard that runs the watcher.';
const BUSY = 'Another click for this ticket runs now.';
const ISSUE_URL_RE = /^https:\/\/[^/]+\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)$/;

/** Splits a ticket key into its repo and its number. */
const partsOf = (key) => { const i = key.lastIndexOf('#'); return { repo: key.slice(0, i), number: +key.slice(i + 1) }; };
const ownerOf = (key) => key.slice(0, key.indexOf('/'));
const whyParent = (ticket, parent) => ticket + ' has the parent issue ' + parent + ' now';
const whyTickets = (ticket) => ticket + ' has tickets of its own';
const whyNoEpic = (epic) => epic + ' is not an epic';
const whyNoTicket = (ticket) => ticket + ' is not a ticket';

/**
 * Gives `{ ticket: { key, title }, epic: { key, title }, state, why }` of a proposed link, from the saved reads only.
 * `cache` is the content of `epics.json`, `projects` are resolveProject() objects, `ticket` and `epic` are ticket keys
 * in lower case, and `found` is the parent that a click found and that is not in the cache yet, or null. The state is
 * `linked`, `open` (the owner can make the link) or `no` with the reason in `why`. A title that is not known is null.
 * Example: a ticket with no parent and an open epic of the same owner → `{ …, state: 'open', why: null }`.
 */
export function linkFacts({ cache, projects, ticket, epic, found = null }) {
  const repos = groupRepos(projects);
  /** Gives the open row of an issue in a group repo, or null. A `gone` row says nothing about an open issue. */
  const rowOf = (key) => {
    const { repo, number } = partsOf(key), saved = repos.has(repo) && cache.repos[repo];
    return (saved && (saved.issues || []).find((i) => i.number === number && !i.gone)) || null;
  };
  const rowsOf = (key) => (cache.subs[key] && cache.subs[key].rows) || null;
  // the issue list wins over a saved sub-issue row, as in epicsView()
  const isSkipped = (r) => { const o = rowOf(r.key); return !!(o ? o.skip : r.skip); };

  const t = rowOf(ticket), e = rowOf(epic), epicRows = rowsOf(epic);
  const inEpic = (epicRows || []).find((r) => r.key === ticket) || null;
  const parent = found || (t && t.parent) || null;
  const out = (state, why = null) => ({
    ticket: { key: ticket, title: (t || inEpic || {}).title || null },
    epic: { key: epic, title: (e || {}).title || null },
    state, why,
  });

  if (parent === epic || (!t && !found && inEpic)) return out('linked');
  if (!e) return out('no', epic + ' is not an open issue of a project group in the last read of GitHub');
  if (!e.skip && e.total > 0 && !epicRows) return out('no', 'the tickets of ' + epic + ' are not read yet');
  if (e.skip || !e.total || !epicRows.some((r) => !isSkipped(r))) return out('no', whyNoEpic(epic));
  if (!t) return out('no', ticket + ' is not an open issue of a project group in the last read of GitHub');
  if (t.skip) return out('no', whyNoTicket(ticket));
  if (parent) return out('no', whyParent(ticket, parent));
  const own = rowsOf(ticket) || [];
  if (ticket === epic || (t.total > 0 && (own.length < t.total || !own.every(isSkipped)))) return out('no', whyTickets(ticket));
  if (ownerOf(ticket) !== ownerOf(epic)) return out('no', 'GitHub links only issues of the same owner');
  return out('open');
}

/**
 * Makes the link functions `{ view, make }` from the server context and the reader of epicsReader(). Both take two
 * ticket keys in lower case.
 */
export function epicLink(ctx, reader) {
  // the tickets with a running click, and the parents that a click found and that `epics.json` does not have yet
  const busy = new Set(), found = new Map();
  const problem = (output) => ctx.redact(ctx.ghProblem(String(output || 'gh failed')));

  /** Gives linkFacts() of the saved reads and of the parents that a click found. */
  const view = (ticket, epic) => linkFacts({
    cache: reader.load(), projects: ctx.allProjects(), ticket, epic, found: found.has(ticket) ? found.get(ticket).parent : null,
  });

  /** Keeps the parent of a ticket in memory until relink() has it in the saved reads. It does not wait for relink(). */
  const remember = (ticket, parent) => {
    const entry = { parent };
    found.set(ticket, entry);
    (async () => {
      try { await reader.relink(ticket, parent); }
      catch (e) { console.log('epic link: ' + ctx.redact(String((e && e.message) || e))); }
      // a newer click can have its own entry for the ticket
      if (found.get(ticket) === entry) found.delete(ticket);
    })();
  };

  /**
   * Reads one issue on GitHub. Gives `{ issue }` (issueRow() with `id`, `open`, `skip` and `badParent`), `{ why }` for a
   * pull request, or `{ error }` for a failed read and for an answer that is not this issue.
   */
  const readIssue = async (proj, key) => {
    const { repo, number } = partsOf(key);
    const r = await ctx.gh(proj, ['api', 'repos/' + repo + '/issues/' + number]);
    if (!r.ok) return { error: problem(r.output) };
    let raw;
    try { raw = JSON.parse(r.out); } catch { raw = null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'gh gave a bad answer for ' + key };
    if (raw.pull_request) return { why: key + ' is a pull request' };
    const row = issueRow(raw), m = ISSUE_URL_RE.exec(row.url);
    // a moved issue answers with its new address
    const same = !!m && ticketKey({ repo: m[1], number: +m[2] }).key === key && row.number === number;
    if (!same || !Number.isInteger(raw.id) || row.total === null) return { error: 'gh gave a bad answer for ' + key };
    return { issue: { ...row, id: raw.id, open: raw.state === 'open', skip: skipKind(row.title, row.body), badParent: raw.parent_issue_url != null && !row.parent } };
  };

  /**
   * Makes the link after the owner's click. Gives `{ ok, link, error }`: `link` has the form of view(), and `error` is a
   * redacted text when the click failed and the owner can try again, else null. A refusal has its reason in `link.why`.
   */
  const make = async (ticket, epic) => {
    const facts = view(ticket, epic);
    const failed = (error) => ({ ok: false, link: facts, error });
    const refused = (why) => ({ ok: false, link: { ...facts, state: 'no', why }, error: null });
    const linked = () => ({ ok: true, link: { ...facts, state: 'linked', why: null }, error: null });
    /** Gives the answer for a parent that GitHub has now, and saves that parent. */
    const hasParent = (parent) => {
      remember(ticket, parent);
      return parent === epic ? linked() : refused(whyParent(ticket, parent));
    };
    if (!ctx.holdsLock()) return failed(NO_LOCK);
    if (facts.state === 'linked') return linked();
    if (facts.state === 'no') return refused(facts.why);
    if (busy.has(ticket)) return failed(BUSY);
    busy.add(ticket);
    try {
      const repos = groupRepos(ctx.allProjects()), at = partsOf(ticket), to = partsOf(epic);
      const ticketProj = repos.get(at.repo).proj, epicProj = repos.get(to.repo).proj;

      const e = await readIssue(epicProj, epic);
      if (e.error) return failed(e.error);
      if (e.why) return refused(e.why);
      if (!e.issue.open) return refused(epic + ' is closed');
      if (e.issue.skip || !e.issue.total) return refused(whyNoEpic(epic));

      const t = await readIssue(ticketProj, ticket);
      if (t.error) return failed(t.error);
      if (t.why) return refused(t.why);
      if (!t.issue.open) return refused(ticket + ' is closed');
      if (t.issue.skip) return refused(whyNoTicket(ticket));
      if (t.issue.badParent) return failed('gh gave a bad parent issue for ' + ticket);
      if (t.issue.parent) return hasParent(t.issue.parent);
      if (t.issue.total > 0) {
        const subs = await ctx.listSubIssues(ticketProj, at);
        if (!subs.ok) return failed(problem(subs.output));
        // GitHub leaves out a sub-issue that this account cannot read, and that one can be a ticket
        if (subs.rows.length < t.issue.total || !subs.rows.every((s) => skipKind(s.title, s.body))) return refused(whyTickets(ticket));
      }

      // the reads take time: another dashboard can have the lock now
      if (!ctx.holdsLock()) return failed(NO_LOCK);
      const r = await ctx.gh(epicProj, ['api', '-X', 'POST', 'repos/' + to.repo + '/issues/' + to.number + '/sub_issues', '--input', '-'],
        JSON.stringify({ sub_issue_id: t.issue.id, replace_parent: false }));
      if (r.ok) return hasParent(epic);
      // only the answer can be lost: the parent on GitHub decides
      const after = await readIssue(ticketProj, ticket);
      if (after.issue && after.issue.parent) return hasParent(after.issue.parent);
      return failed('GitHub did not add the link: ' + problem(r.output));
    } finally { busy.delete(ticket); }
  };

  return { view, make };
}
