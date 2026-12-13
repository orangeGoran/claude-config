// The pure helpers of the sprint issue (docs/plans-dashboard.md, "The sprint issue"): the repo pick, the marker search,
// the known-data check, the body block, the block splice, the safe text and the block hash. No file or network work:
// features/sprints/issue-sync.mjs does the GitHub calls through ctx.gh().
import { createHash } from 'node:crypto';
import { repoOf, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';

/** The `--jq` filter of the create call: the number and the web link of the new issue. */
export const ISSUE_JQ = '{number, url: .html_url}';
/**
 * The `--jq` filter of one page of the recent issues. No row filter: searchDone() needs the raw row count of the page;
 * `pr` marks a pull request (the issues list holds them too), and findMarked() skips it; `association` is the author's
 * association with the repo.
 */
export const RECENT_JQ = '[.[] | {number, url: .html_url, body: (.body // ""), pr: (.pull_request != null), association: .author_association}]';
/** The `--jq` filter of the body read of one issue. */
export const BODY_JQ = '{body: (.body // ""), state}';
/** The line that ends the block of the dashboard in the issue body. */
export const END_MARK = '<!-- /shipyard-sprint -->';
/** The most rows of one page of the recent issues, and the most pages that one search reads per repo. */
export const PAGE_ROWS = 100, SEARCH_PAGES = 10;
const QUESTIONS_MAX = 30, PRS_MAX = 50, BLOCKERS_MAX = 30, TICKET_PLANS_MAX = 5;
/** The most characters of the block: GitHub refuses a body over 65,536 characters, and text outside the block needs room. */
export const BLOCK_MAX = 60000;

/** Gives the start marker of the block of sprint `name` of group `group`. Example: `<!-- shipyard-sprint group=acme name=lang-demo -->`. */
export function markerOf(group, name) {
  return '<!-- shipyard-sprint group=' + group + ' name=' + name + ' -->';
}

const lower = (s) => String(s || '').toLowerCase();

/**
 * Gives each GitHub repo of the registry projects `projects` once (compared in lower case), with its first project:
 * `[{ repo, project }]`. A project with no GitHub issues URL does not count.
 */
export function groupRepos(projects) {
  const out = [], seen = new Set();
  for (const p of projects || []) {
    const repo = repoOf(p && p.issuesUrl);
    if (!repo || seen.has(lower(repo))) continue;
    seen.add(lower(repo));
    out.push({ repo, project: p });
  }
  return out;
}

/**
 * Picks the repo of the sprint issue (D2) for the parsed sprint `sprint` and the group's registry projects `projects`
 * (in registry order, each `{ name, root, issuesUrl }`). An `owner/repo#n` first ticket gives that repo; a bare `#n`
 * gives the repo of its first `@project`, else the first group repo. `project` is the project to run gh in: the one
 * whose repo is the picked repo, else the first project with a GitHub repo.
 * Returns `{ repo, project }`, or `{ error: 'no GitHub repo in the group' }` when the group has no GitHub repo.
 */
export function issueRepo(sprint, projects) {
  const repos = groupRepos(projects);
  if (!repos.length) return { error: 'no GitHub repo in the group' };
  const first = (sprint && sprint.tickets || [])[0];
  let repo = null;
  if (first && first.repo) repo = first.repo;
  else if (first && (first.projects || []).length) {
    const p = (projects || []).find((x) => x && x.name === first.projects[0]);
    repo = repoOf(p && p.issuesUrl);
  }
  if (!repo) repo = repos[0].repo;
  const own = repos.find((r) => lower(r.repo) === lower(repo));
  return { repo, project: own ? own.project : repos[0].project };
}

/**
 * Gives the start time of the marker search (D3), as an ISO time, or null for "no start time". `record` is the record
 * as read at the start of the tick (or null), `confirmedAt` the time of the last `sprint-confirmed` event (or null).
 * The confirm time wins; else the `creating` time of the record. Both are moved back 10 minutes.
 */
export function searchStart(record, confirmedAt) {
  const back = (t) => new Date(t - 10 * 60000).toISOString();
  const c = Date.parse(confirmedAt || '');
  if (Number.isFinite(c)) return back(c);
  const k = Date.parse((record && record.creating) || '');
  if (Number.isFinite(k)) return back(k);
  return null;
}

/**
 * Gives the repos of the marker search: the D2 pick `d2` (`{ repo, project }` of issueRepo()) first, then each repo of
 * `repos` (groupRepos()) that is not the D2 repo (compared in lower case). Each item is `{ repo, project }`.
 */
export function searchRepos(d2, repos) {
  const out = [{ repo: d2.repo, project: d2.project }];
  for (const r of repos || []) if (lower(r.repo) !== lower(d2.repo)) out.push({ repo: r.repo, project: r.project });
  return out;
}

/** Tells if the gh error text `output` says that the issue is gone (HTTP 404 or 410). */
export function isGone(output) {
  return /\bHTTP (404|410)\b/.test(String(output || ''));
}

/**
 * Gives the first row of `rows` (newest first) that is not a pull request (`pr`), whose author has write access to the
 * repo (`association` OWNER, MEMBER or COLLABORATOR) and whose body holds `marker`, or null. An issue that an outsider
 * wrote with the marker is not taken: the dashboard would write the sprint data into an issue that it does not own.
 */
export function findMarked(rows, marker) {
  return (rows || []).find((r) => r && !r.pr && MEMBER_ASSOCIATIONS.includes(r.association)
    && typeof r.body === 'string' && r.body.includes(marker)) || null;
}

/**
 * Tells if the search of one repo is complete. `pages` is the list of the row counts of the pages read: the search is
 * complete when the last page has fewer than 100 rows and at most 10 pages were read.
 * Example: `[100, 37]` → true; `[100, 100, 100]` → false (the next page was not read).
 */
export function searchDone(pages) {
  return Array.isArray(pages) && pages.length > 0 && pages.length <= SEARCH_PAGES && pages[pages.length - 1] < PAGE_ROWS;
}

const goodRead = (e) => !!e && e.at > 0 && !e.error;

/**
 * Tells if the PR list of each registry project of `projects` with a GitHub repo is known (D10): `prLists[root]` has
 * `at` over 0 and no `error`. A project with no GitHub repo does not count.
 */
export function prsKnown(projects, prLists) {
  return (projects || []).filter((p) => repoOf(p && p.issuesUrl)).every((p) => goodRead((prLists || {})[p.root]));
}

/** Tells if each question read of `reads` (ticketsToRead() items with `key`) is known (D10): `questionLists[key]` has `at` over 0 and no `error`. */
export function questionsKnown(reads, questionLists) {
  return (reads || []).every((r) => goodRead((questionLists || {})[r.key]));
}

/**
 * Puts the block `block` into the issue body `body` (D4). When the body has the marker and END_MARK after it, the text
 * before the marker and the text after END_MARK stay byte for byte. Else the block comes first, and a non-empty old body
 * follows after one empty line.
 */
export function spliceBlock(body, block, marker) {
  const b = String(body || '');
  const i = b.indexOf(marker);
  const j = i < 0 ? -1 : b.indexOf(END_MARK, i + marker.length);
  if (i >= 0 && j >= 0) return b.slice(0, i) + block + b.slice(j + END_MARK.length);
  return block + (b ? '\n\n' + b : '');
}

/**
 * Makes outside text safe for the body (D8): one line, a zero-width space after each `@` before a letter or digit (no
 * mention), no `<!--` or `-->`, and at most `max` characters (a longer text ends with `…`).
 * Example: `ping @ana-po` → `ping @​ana-po`.
 */
export function safeText(s, max = 300) {
  let t = String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').replace(/@(?=[A-Za-z0-9])/g, '@​')
    .replace(/<!--/g, '<!- -').replace(/-->/g, '- ->');
  if (t.length > max) t = t.slice(0, Math.max(0, max - 1)) + '…';
  return t;
}

/** Gives the title of the sprint issue: `Sprint <name>: <goal>` (no goal: `Sprint <name>`), at most 200 characters. */
export function sprintIssueTitle(name, goal) {
  return safeText('Sprint ' + name + (goal ? ': ' + goal : ''), 200);
}

/** Gives the SHA-1 hex of the block text. */
export function blockHash(block) {
  return createHash('sha1').update(String(block)).digest('hex');
}

const workPlans = (plans) => { const w = (plans || []).filter((p) => !p.parent); return w.length ? w : plans || []; };
const openPr = (p) => !!(p.pr && p.pr.state === 'OPEN');

/** Gives the state text of one ticket of a sprintView() (D7). */
export function ticketState(t) {
  if (t.done) return 'done';
  const plans = workPlans(t.plans);
  if (!plans.length) return 'needs plan';
  if (plans.some((p) => p.step === 'failed' || p.step === 'closed')) return 'failed';
  const need = plans.filter((p) => p.step === 'needs-you');
  if (need.some((p) => !openPr(p))) return 'needs you';
  if (need.length) return 'review PR';
  if (plans.some((p) => p.step === 'running' || p.step === 'waiting')) return 'in progress';
  if (plans.every((p) => p.step === 'planned')) return 'planned';
  return 'in progress';
}

/** Gives the first `max` lines of `lines`, and `and <n> more` when lines are left out. */
const capped = (lines, max) => (lines.length > max ? [...lines.slice(0, max), '- and ' + (lines.length - max) + ' more'] : lines);
/** Gives a Markdown link; a `[` or `]` in the text gets a backslash, so it does not end the link text early. */
const link = (text, url) => (url ? '[' + String(text).replace(/[[\]]/g, '\\$&') + '](' + url + ')' : text);

/**
 * Gives the block of the sprint issue body (D7): the marker, the sections, END_MARK. It holds no clock time, so the
 * same input gives the same text. `view` is a sprintView() result; `questions` are questionsState() items of the plans
 * of the view (the caller filters them). Options: `group`, `name`, `status` (the sprint status), `full` (the question
 * source read only the first `ticketsMax` tickets of a repo), `ticketUrl(ticket)` (the link of a ticket, or null).
 * Caps: 5 plans per ticket, 30 blockers, 30 questions per section, 50 PRs (then `and <n> more`); a block over BLOCK_MAX
 * characters keeps its first lines and ends with a cut line and END_MARK.
 */
export function sprintIssueBody(view, questions, { group, name, status, full = false, ticketsMax = 0, ticketUrl } = {}) {
  const tickets = view.tickets || [];
  const done = tickets.filter((t) => t.done).length;
  const urlOf = ticketUrl || ((t) => (t.repo ? 'https://github.com/' + t.repo + '/issues/' + t.number : null));
  const out = [markerOf(group, name), '', '**Status:** ' + safeText(status, 20) + ' · **Deadline:** ' + safeText(view.deadlineText || 'none', 40)
    + ' · **' + done + '/' + tickets.length + ' tickets done**', ''];
  out.push('## Goal', '', safeText(view.goal || 'No goal.', 1000), '');
  out.push('## Tickets', '');
  for (const t of tickets) {
    const all = (t.plans || []).filter((p) => !p.parent);
    const plans = all.slice(0, TICKET_PLANS_MAX).map((p) => safeText(p.project + '/' + p.slug, 120)
      + (p.pr && p.pr.number ? ' ' + link('PR #' + p.pr.number, p.pr.url) : ''));
    if (all.length > TICKET_PLANS_MAX) plans.push('and ' + (all.length - TICKET_PLANS_MAX) + ' more');
    out.push('- ' + link(safeText(t.ref, 60), urlOf(t)) + (t.label ? ' ' + safeText(t.label, 200) : '') + ': **' + ticketState(t) + '**'
      + (plans.length ? ' (' + plans.join(', ') + ')' : ''));
  }
  if (!tickets.length) out.push('- none');
  out.push('');
  const blockers = [];
  for (const t of tickets) {
    for (const p of workPlans(t.plans)) {
      const which = 'plan ' + safeText(p.project + '/' + p.slug, 120) + ' (' + safeText(t.ref, 60) + ')';
      if (p.step === 'failed' || p.step === 'closed') blockers.push('- ' + which + ' ' + p.step);
      else if (p.step === 'needs-you' && !openPr(p)) blockers.push('- ' + which + ' needs a person');
    }
  }
  for (const c of view.checkpoints || []) if (!c.reached && !c.reachedAt && (c.missed || c.missedAt)) blockers.push('- checkpoint missed: ' + safeText(c.text, 200));
  for (const h of view.holds || []) blockers.push('- hold: ' + safeText(h, 300));
  out.push('## Blockers', '', ...(blockers.length ? capped(blockers, BLOCKERS_MAX) : ['- none']), '');
  const qs = questions || [];
  const qWhere = (q) => safeText(q.project + '/' + q.plan, 120);
  const open = qs.filter((q) => q.state === 'open' || q.state === 'unclear').map((q) => '- ' + link(safeText(q.text, 300), q.url) + ' (' + qWhere(q) + ')'
    + (q.state === 'unclear' ? ' — unclear' + (q.note ? ': ' + safeText(q.note, 200) : '') : ''));
  out.push('## Open questions', '', ...(open.length ? capped(open, QUESTIONS_MAX) : ['- none']));
  if (full) out.push('', 'Only the PO questions of the first ' + ticketsMax + ' tickets of each repo are read.');
  out.push('');
  const answered = qs.filter((q) => q.state === 'answered' && q.answer).map((q) => '- ' + safeText(q.text, 300) + ' (' + qWhere(q) + '): '
    + link(safeText((Number.isInteger(q.n) ? q.n : '') + String(q.answer.choice || ''), 40) + ' by ' + safeText(String(q.answer.by || '').replace(/^@+/, ''), 60), q.answer.url));
  out.push('## Answered questions', '', ...(answered.length ? capped(answered, QUESTIONS_MAX) : ['- none']), '');
  const prs = new Map();
  for (const t of tickets) {
    for (const p of t.plans || []) {
      if (!p.pr || !p.pr.number || (p.pr.state !== 'OPEN' && p.pr.state !== 'MERGED')) continue;
      const k = p.project + '#' + p.pr.number;
      if (!prs.has(k)) prs.set(k, '- ' + link('#' + p.pr.number, p.pr.url) + ' ' + p.pr.state.toLowerCase() + ' · ' + safeText(p.project + ': ' + (p.title || p.slug), 200));
    }
  }
  out.push('## Pull requests', '', ...(prs.size ? capped([...prs.values()], PRS_MAX) : ['- none']), '');
  const cps = (view.checkpoints || []).map((c) => {
    const reached = c.reached || !!c.reachedAt;
    return '- ' + (reached ? '[x] ' : '[ ] ') + safeText(c.text, 200) + (reached ? ' — reached' : (c.missed || c.missedAt) ? ' — missed' : '');
  });
  out.push('## Checkpoints', '', ...(cps.length ? cps : ['- none']), '', END_MARK);
  const text = out.join('\n');
  if (text.length <= BLOCK_MAX) return text;
  // over BLOCK_MAX: keep the first lines that fit, then the cut line and END_MARK
  const tail = ['', '- and more: the body is cut to stay under the GitHub size limit', '', END_MARK];
  const room = BLOCK_MAX - tail.join('\n').length - 1;
  const keep = [];
  let len = 0;
  for (const l of out.slice(0, -1)) { if (len + l.length + 1 > room) break; keep.push(l); len += l.length + 1; }
  return [...keep, ...tail].join('\n');
}
