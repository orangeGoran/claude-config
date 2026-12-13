// The pure helpers of the sprint issue (docs/plans-dashboard.md, "The sprint issue"): the repo pick, the marker search,
// the known-data check, the body block, the block splice, the safe text and the block hash. No file or network work:
// features/sprints/issue-sync.mjs does the GitHub calls through ctx.gh().
import { createHash } from 'node:crypto';
import { repoOf, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { sprintRowFacts, sprintStatus } from './sprints.js';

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
const QUESTIONS_MAX = 30, PRS_MAX = 50, BLOCKERS_MAX = 30, TICKET_PLANS_MAX = 4;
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

/** Gives the first `max` lines of `lines`, and `and <n> more` when lines are left out. */
/** Gives a Markdown table: the `head` row, its rule, the first `max` rows, then `and <n> more`; no rows gives `- none`. */
const table = (head, rows, max) => (!rows.length ? ['- none']
  : [head, head.replace(/[^|]+/g, ' --- '), ...rows.slice(0, max), ...(rows.length > max ? ['', '- and ' + (rows.length - max) + ' more'] : [])]);
const capped = (lines, max) => (lines.length > max ? [...lines.slice(0, max), '- and ' + (lines.length - max) + ' more'] : lines);
/** Makes text safe for a table cell: safeText(), and a backslash before each `|`, so it does not end the cell. */
const cell = (s, max) => safeText(s, max).replace(/\|/g, '\\|');
/** Gives a Markdown link; a `[` or `]` in the text gets a backslash, so it does not end the link text early. */
const link = (text, url) => (url ? '[' + String(text).replace(/[[\]]/g, '\\$&') + '](' + url + ')' : text);

/**
 * Gives the block of the sprint issue body (D7): the marker, the status line, the status sentence of the sprint card
 * (sprintStatus()), the Open in Shipyard link, the sections, END_MARK. It holds no clock time, so the
 * same input gives the same text. `view` is a sprintView() result; `questions` are questionsState() items of the plans
 * of the view (the caller filters them). Options: `group`, `name`, `status` (the sprint status), `full` (the question
 * source read only the first `ticketsMax` tickets of a repo), `ticketUrl(ticket)` (the link of a ticket, or null),
 * `repo` (the repo of the issue: a ticket of that repo shows as `#<n>`, a ticket of another repo as `owner/repo#<n>`),
 * `shipyardUrl` (the link of the sprint's checklist in Shipyard, or null: no link), `reviewText` (the "Ready for PO
 * review" section of ./po-review.mjs reviewSection(), put after the Pull requests section; '' gives no section).
 * The Tickets table has the columns of the sprint card (#, Item, Ticket, Plan, State; no Repo and no Waits for: a plan names its repo only when the ticket has more than one), from
 * sprintRowFacts(); a done ticket stays in the table, with `✅ done` and each cell struck through. Caps: 4 PRs per ticket, 30 blockers, 30 questions per section, 50 PRs (then `and <n> more`); a block over BLOCK_MAX
 * characters keeps its first lines and ends with a cut line and END_MARK.
 */
export function sprintIssueBody(view, questions, { group, name, status, full = false, ticketsMax = 0, ticketUrl, repo = null, shipyardUrl = null, reviewText = '' } = {}) {
  const tickets = view.tickets || [];
  const done = tickets.filter((t) => t.done).length;
  const urlOf = ticketUrl || ((t) => (t.repo ? 'https://github.com/' + t.repo + '/issues/' + t.number : null));
  const going = tickets.filter((t) => !t.done && (t.plans || []).some((p) => p.step !== 'done')).length;
  const out = [markerOf(group, name), '', '**' + safeText(status, 20) + '** · ' + done + '/' + tickets.length + ' done' + (going ? ' · ' + going + ' in progress' : '')
    + (view.priority != null ? ' · priority ' + safeText(view.priority, 10) : '') + ' · deadline ' + safeText(view.deadlineText || 'none', 40), ''];
  const said = sprintStatus(view);
  if (said) out.push('**' + safeText(said, 400) + '**', '');
  if (shipyardUrl) out.push(link('Open in Shipyard ↗', shipyardUrl), '');
  out.push('## Goal', '', safeText(view.goal || 'No goal.', 1000), '');
  out.push('## Tickets', '');
  /** Gives the ref text of ticket `t`: `#<n>` when its link is in the issue's repo, else its full ref. */
  const refOf = (t, url) => {
    const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/\d+$/.exec(url || '');
    return Number.isInteger(t.number) && m && repo && m[1].toLowerCase() === String(repo).toLowerCase() ? '#' + t.number : t.ref;
  };
  const short = (slug) => String(slug).replace(/^\d{8}-\d{6}-/, '');
  const pill = (p) => '@' + p;
  if (tickets.length) out.push('| # | Item | Ticket | Plan | State |', '| --- | --- | --- | --- | --- |');
  tickets.forEach((t, i) => {
    const f = sprintRowFacts(t), url = urlOf(t), plans = t.plans || [];
    const tag = (p) => (f.many ? cell(pill(p.project), 80) + ' ' : '');
    let plan = f.open.slice(0, TICKET_PLANS_MAX).map((p) => tag(p) + cell(short(p.slug), 120) + (p.pr && p.pr.number ? ' ' + link('#' + p.pr.number, p.pr.url) : '')).join(', ');
    if (f.open.length > TICKET_PLANS_MAX) plan += ', and ' + (f.open.length - TICKET_PLANS_MAX) + ' more';
    if (!f.open.length && plans.length) plan = f.prs.length ? 'merged: ' + f.prs.map((p) => tag(p) + link('#' + p.pr.number, p.pr.url)).join(' ')
      : plans.length + ' done plan' + (plans.length > 1 ? 's' : '');
    if (f.missing.length && f.bucket !== 'done') plan += (plan ? ' · ' : '') + 'no plan: ' + f.missing.map((p) => cell(pill(p), 80)).join(' ');
    if (!plan) plan = t.doneByHand ? 'done by hand' : 'no plan yet';
    const item = cell(t.label || '', 200) + (t.alsoIn || []).map((x) => ' (also in ' + cell(x.name, 60) + ')').join('');
    const cells = [String(i + 1), item, link(cell(refOf(t, url), 60), url), plan,
      f.bucket === 'done' ? '✅ done' : cell(f.state, 40)];
    out.push('| ' + cells.map((c) => (f.bucket === 'done' && c ? '~~' + c + '~~' : c)).join(' | ') + ' |');
  });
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
  /** Gives the Plan cell of question `q`: the short plan name and the ticket of that plan in this sprint. */
  const qWhere = (q) => {
    const tk = tickets.find((x) => (x.plans || []).some((p) => p.project === q.project && p.slug === q.plan));
    return cell(short(q.plan), 120) + (tk ? ' (' + link(cell(refOf(tk, urlOf(tk)), 60), urlOf(tk)) + ')' : '');
  };
  const open = qs.filter((q) => q.state === 'open' || q.state === 'unclear').map((q) => '| ' + link(cell(q.text, 300), q.url) + ' | ' + qWhere(q) + ' | '
    + (q.state === 'unclear' ? 'unclear' + (q.note ? ': ' + cell(q.note, 200) : '') : 'open') + ' |');
  out.push('## Open questions', '', ...table('| Question | Plan | State |', open, QUESTIONS_MAX));
  if (full) out.push('', 'Only the PO questions of the first ' + ticketsMax + ' tickets of each repo are read.');
  out.push('');
  const answered = qs.filter((q) => q.state === 'answered' && q.answer).map((q) => '| ' + cell(q.text, 300) + ' | ' + qWhere(q) + ' | '
    + link(cell((Number.isInteger(q.n) ? q.n : '') + String(q.answer.choice || ''), 40) + ' by ' + cell(String(q.answer.by || '').replace(/^@+/, ''), 60), q.answer.url) + ' |');
  out.push('## Answered questions', '', ...table('| Question | Plan | Answer |', answered, QUESTIONS_MAX), '');
  const prs = new Map();
  for (const t of tickets) {
    for (const p of t.plans || []) {
      if (!p.pr || !p.pr.number || (p.pr.state !== 'OPEN' && p.pr.state !== 'MERGED')) continue;
      const k = p.project + '#' + p.pr.number;
      // a merged PR keeps its row, with ✅ and each cell struck through, as a done ticket
      const prCells = [link('#' + p.pr.number, p.pr.url), p.pr.state === 'MERGED' ? '✅ merged' : 'open', cell(p.title || p.slug, 200)];
      if (!prs.has(k)) prs.set(k, '| ' + prCells.map((c) => (p.pr.state === 'MERGED' ? '~~' + c + '~~' : c)).join(' | ') + ' |');
    }
  }
  out.push('## Pull requests', '', ...table('| PR | State | Plan |', [...prs.values()], PRS_MAX), '');
  if (reviewText) out.push(reviewText, '');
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
