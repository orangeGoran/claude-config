// Pure helpers of the group ledger and the checklist (server.mjs, section "group ledger").
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Groups and the checklist".

const TICKETS_RE = /^\s*[-*]\s*\*\*Tickets\*\*:\s*(.+?)\s*$/;
const TICKET_RE = /^(?:([\w.-]+\/[\w.-]+))?#(\d{1,7})$/;
const ISSUES_RE = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/$/;
const NO_RUN_RE = /^(CLEANED|unknown)/;

/**
 * Tells if `s` is a good group name: a string of 1 to 40 characters of `A-Z a-z 0-9 . _ -`, not `.` or `..`.
 * The name is also a folder name, so other characters are not accepted.
 */
export function safeGroup(s) {
  return typeof s === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(s) && s !== '.' && s !== '..';
}

/**
 * Reads the `- **Tickets**: <#n, owner/repo#n …>` line of a plan header.
 * The header is the text before the first line that starts with `## `. Lines inside ``` fences do not count.
 * Only the first such line counts. Each part must be `#<n>` or `owner/repo#<n>` (n has 1 to 7 digits);
 * a Markdown link counts as its text; other parts are skipped. Returns `[{ repo, number }]` (`repo` is `'owner/name'` or null), without repeats.
 * Returns `[]` when there is no line or no good part.
 */
export function parseTickets(content) {
  let fence = false;
  for (const line of String(content || '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;   // a `## ` line inside an example block does not end the header
    if (line.startsWith('## ')) break;
    const m = line.match(TICKETS_RE);
    if (!m) continue;
    const out = [];
    const seen = new Set();
    // a Markdown link `[#41](https://…)` counts as its text
    for (const part of m[1].replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').split(/[\s,;]+/)) {
      const t = part.match(TICKET_RE);
      if (!t) continue;
      const repo = t[1] || null;
      const k = (repo || '') + '#' + +t[2];
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ repo, number: +t[2] });
    }
    return out;
  }
  return [];
}

/**
 * Gives the key and the issue URL of one ticket `t` of a plan in `project`.
 * A ticket with `repo` uses that GitHub repo. A ticket without `repo` uses the project's GitHub issues URL
 * (`https://github.com/<owner>/<repo>/issues/`) when it has one, else the key `<project>#<n>` and no URL.
 * A GitHub key is lower case (GitHub names are not case-sensitive); the URL keeps the case as written.
 * The `<project>#<n>` key keeps the project name as it is.
 */
export function ticketKey(t, issuesUrl, project) {
  const n = t.number;
  if (t.repo) return { key: t.repo.toLowerCase() + '#' + n, url: 'https://github.com/' + t.repo + '/issues/' + n };
  const r = repoOf(issuesUrl);
  if (r) return { key: r.toLowerCase() + '#' + n, url: issuesUrl + n };
  return { key: project + '#' + n, url: null };
}

/** The GitHub author associations of a person with write access to the repo: only their text counts as trusted. */
export const MEMBER_ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR'];

/**
 * Gives `'<owner>/<repo>'` of a GitHub issues URL (`https://github.com/<owner>/<repo>/issues/`), as written.
 * Returns null for an empty value, another host, or a URL that is not the issues list.
 */
export function repoOf(issuesUrl) {
  const m = String(issuesUrl || '').match(ISSUES_RE);
  return m ? m[1] : null;
}

/**
 * Gives the related repos of `proj` for a pipeline run: the other items of `projects` in the same group
 * that have a GitHub repo other than the own repo, one entry per repo (the first in registry order).
 * `proj` and the items of `projects` are resolveProject() objects (`name`, `group`, `short`, `issuesUrl`).
 * Returns `{ group, self, related: [{ repo, project, short }] }`, or null when `proj` has no group,
 * no GitHub repo of its own, or no related repo.
 */
export function relatedRepos(proj, projects) {
  const self = repoOf(proj && proj.issuesUrl);
  if (!proj || !proj.group || !self) return null;
  const seen = new Set([self.toLowerCase()]);
  const related = [];
  for (const p of projects || []) {
    if (!p || p.group !== proj.group || p.name === proj.name) continue;
    const repo = repoOf(p.issuesUrl);
    if (!repo || seen.has(repo.toLowerCase())) continue;
    seen.add(repo.toLowerCase());
    related.push({ repo, project: p.name, short: p.short || '' });
  }
  return related.length ? { group: proj.group, self, related } : null;
}

/**
 * Gives the `triage-ticket` events of a new read of the open needs-triage issues.
 * `savedNumbers` is the list of issue numbers of the last good read, or not an array when there was none:
 * then the read is a baseline and gives no events. Else each item whose `number` is not in the list
 * gives `{ type: 'triage-ticket', number, title, url }`.
 */
export function triageEvents(savedNumbers, items) {
  if (!Array.isArray(savedNumbers)) return [];
  const old = new Set(savedNumbers);
  return (items || []).filter((i) => !old.has(i.number))
    .map((i) => ({ type: 'triage-ticket', number: i.number, title: i.title, url: i.url }));
}

/**
 * Gives the step of one `/api/state` plan object: `done`, `running`, `closed`, `failed`, `needs-you`,
 * `waiting` or `planned`. The first rule that matches wins, in this order.
 * A `running` report counts as running only when it is newer than `staleMs`; an older one counts as failed.
 * A report whose status starts with CLEANED or unknown counts as no run.
 * A plan that is starting or in the launch line (`launch.state` `starting` or `queued`) counts as running.
 */
export function planStep(p, now, staleMs) {
  const run = p.run || null;
  const noRun = !run || NO_RUN_RE.test(String(run.status || ''));
  const runningReport = !noRun && run.outcome === 'running';
  const fresh = runningReport && p.reportAt != null && now - p.reportAt < staleMs;
  const pr = p.pr && p.pr.state;
  if (p.archived || pr === 'MERGED') return 'done';
  if (p.live || (p.launch && (p.launch.state === 'starting' || p.launch.state === 'queued')) || fresh) return 'running';
  if (pr === 'CLOSED') return 'closed';
  if ((p.launch && p.launch.state === 'failed') || (!noRun && run.outcome === 'failed') || runningReport) return 'failed';
  if ((!noRun && run.outcome === 'needs-you') || (p.chatWaits || 0) > 0 || pr === 'OPEN') return 'needs-you';
  if (Array.isArray(p.waits) && p.waits.some((w) => w.met === false)) return 'waiting';
  return 'planned';
}

/**
 * Builds the chain ticket → plan → step → PR for the `/api/state` project objects of one group
 * (each with `name`, `issuesUrl` and `plans`). Returns `{ tickets, untracked }`.
 * An active plan goes into each of its tickets (once per ticket key), or into `untracked` when it has none.
 * An archived plan goes only into tickets that also have an active plan. Rows are sorted by slug,
 * tickets by the slug of their first row. A row gets `parent: true` when its plan is the parent of other plans
 * (`kids` from kidCounts()) or has the `> **Master plan.**` header line (`master`). A ticket is `done` when every row that is not a parent row has the step `done`;
 * a ticket with only parent rows is `done` when every row is `done`. A parent plan is never launched, so its
 * `planned` step must not keep the ticket open.
 */
export function buildChain(projects, now, staleMs) {
  const tickets = new Map();
  const untracked = [];
  const archivedRows = [];
  for (const proj of projects || []) {
    for (const p of proj.plans || []) {
      const row = {
        project: proj.name, slug: p.slug, title: p.title, step: planStep(p, now, staleMs),
        pr: p.pr ? { number: p.pr.number, state: p.pr.state, url: p.pr.url } : null,
        waits: p.waits ? p.waits.map(({ text, met, error }) => ({ text, met, error: error || null })) : null,
        archived: !!p.archived,
        sprint: p.sprint || null,
        parent: !!(p.kids || p.master),
      };
      const keys = new Map();
      for (const t of p.tickets || []) {
        const k = ticketKey(t, proj.issuesUrl, proj.name);
        if (!keys.has(k.key)) keys.set(k.key, k);
      }
      if (!keys.size) { if (!p.archived) untracked.push(row); continue; }
      if (p.archived) { archivedRows.push({ row, keys }); continue; }
      for (const k of keys.values()) {
        if (!tickets.has(k.key)) tickets.set(k.key, { key: k.key, url: k.url, plans: [] });
        const tk = tickets.get(k.key);
        if (!tk.url && k.url) tk.url = k.url;
        tk.plans.push(row);
      }
    }
  }
  for (const { row, keys } of archivedRows)
    for (const k of keys.keys()) if (tickets.has(k)) tickets.get(k).plans.push(row);
  const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
  const list = [...tickets.values()].map((t) => {
    t.plans.sort(bySlug);
    return { key: t.key, url: t.url, done: workRows(t.plans).every((r) => r.step === 'done'), plans: t.plans };
  });
  list.sort((a, b) => bySlug(a.plans[0], b.plans[0]));
  untracked.sort(bySlug);
  return { tickets: list, untracked };
}

/**
 * Gives the rows of `rows` that count for a "done" rule: the rows that are not parent rows (`parent: true`), or all
 * rows when every row is a parent row.
 */
export function workRows(rows) {
  const work = (rows || []).filter((r) => !r.parent);
  return work.length ? work : rows || [];
}

/**
 * Gives one row per plan (active and archived) of the `/api/state` project objects `projects`:
 * `{ project, slug, title, step, pr, sprint, archived, parent, hold, keys }`. `hold` is true while the owner holds the plan (⏸ Hold). `title` is the plan title or '', `step` comes from planStep(), `pr` is `{ number, state, url }`
 * or null, `sprint` is the name of the plan's `Sprint:` line or null, `parent` is true for the parent of other plans or a plan with the `> **Master plan.**` header line, and `keys` are the ticketKey() keys of its tickets,
 * without repeats. Unlike buildChain(), an archived plan always gives a row (the sprint "done" rule needs it).
 */
export function planRows(projects, now, staleMs) {
  const out = [];
  for (const proj of projects || []) {
    for (const p of proj.plans || []) {
      const keys = [];
      for (const t of p.tickets || []) {
        const k = ticketKey(t, proj.issuesUrl, proj.name).key;
        if (!keys.includes(k)) keys.push(k);
      }
      out.push({
        project: proj.name, slug: p.slug, title: p.title || '', step: planStep(p, now, staleMs),
        pr: p.pr ? { number: p.pr.number, state: p.pr.state, url: p.pr.url } : null,
        sprint: p.sprint || null, archived: !!p.archived, parent: !!(p.kids || p.master), hold: !!p.hold, keys,
      });
    }
  }
  return out;
}

/**
 * Gives the counts of the group bar in the sidebar for one `buildChain()` result:
 * `tickets` is the number of tickets that are not done, `needsYou` the number of active plans whose step is `needs-you`
 * (a plan in two tickets counts once).
 */
export function groupSummary(chain) {
  const rows = [...(chain.tickets || []).flatMap((t) => t.plans), ...(chain.untracked || [])];
  const you = new Set(rows.filter((r) => r.step === 'needs-you' && !r.archived).map((r) => r.project + '/' + r.slug));
  return { tickets: (chain.tickets || []).filter((t) => !t.done).length, needsYou: you.size };
}

/** Gives the text of a new `ledger.md` for `group`: a title, one line of help, and empty Goals, Holds and Notes. */
export function ledgerTemplate(group) {
  return '# Ledger: ' + group + '\n\nGoals, holds and notes of this group. The dashboard computes the tickets, plans and PRs by itself.\n\n## Goals\n\n## Holds\n\n## Notes\n';
}

/** A plan request keeps at most this many characters of the request text. */
export const PLAN_REQUEST_MAX = 300;

/**
 * Gives the plan request that a lead chat works on after it gets the message `text` (the "Planning now" group of the
 * run strip). A message that runs /skill-1-plan gives `{ text, tickets, at }`: `text` is the words after the command
 * (at most PLAN_REQUEST_MAX characters), `tickets` the `#n` and `owner/repo#n` parts of it (as parseTickets gives
 * them), `at` the ISO time `now`. Any other message into the open session (`open` true: an answer while the plan is
 * written) keeps `prev`. Any other message that starts a new session gives null.
 */
export function leadPlanRequest(text, prev, open, now = new Date()) {
  const m = String(text || '').match(/\/skill-1-plan\b\s*([\s\S]*)$/);
  if (!m) return open && prev && typeof prev === 'object' ? prev : null;
  const words = m[1].replace(/\s+/g, ' ').trim().slice(0, PLAN_REQUEST_MAX);
  const refs = words.match(/(?:[\w.-]+\/[\w.-]+)?#\d{1,7}\b/g) || [];
  return { text: words, tickets: parseTickets('- **Tickets**: ' + refs.join(' ')), at: now.toISOString() };
}
