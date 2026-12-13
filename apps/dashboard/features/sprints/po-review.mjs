// The pure helpers of the PO review handoff (docs/plans-dashboard.md, "PO review handoff"): the "ready" rule, the
// reviewers, the PR read parse, the refusal check and the section of the sprint issue. No file or network work:
// features/sprints/po-review-sync.mjs does the GitHub calls through ctx.gh().
import { safeText } from './sprint-issue.mjs';

/** The most trusted logins that one PR gets as reviewers (the trusted logins that GitHub already lists count too). */
export const REVIEW_MAX = 10;
/** The most review request POSTs of one group in one watcher tick. */
export const POST_MAX = 5;
/** The time after a failed or bad PR read before the next read, in ms. */
export const RETRY_MS = 10 * 60 * 1000;
/** The most lines of the "Ready for PO review" section (then `and <n> more`). */
export const SECTION_MAX = 30;
/**
 * The `--jq` filter of the PR read: the author, the state, the repo of the PR branch (`head`, null when the fork is
 * gone) and the logins that GitHub lists as requested reviewers.
 */
export const PR_READ_JQ = '{author: .user.login, state, head: .head.repo.full_name, requested: [.requested_reviewers[].login]}';
/** The error of a record when the group has no trusted PO login. */
export const NO_PO = 'no PO is set: add a trusted PO login to the group';

const lower = (s) => String(s || '').toLowerCase();
const isText = (s) => typeof s === 'string';

/**
 * Parses the output `out` of the PR read (PR_READ_JQ). Gives `{ author, state, head, requested }` when the JSON parses,
 * `author` is a non-empty string, `state` is a string, `head` is a string or null and `requested` is an array of
 * strings; else null.
 * Example: `{"author":"owner-bot","state":"open","head":"example/acme-api","requested":[]}` →
 * `{ author: 'owner-bot', state: 'open', head: 'example/acme-api', requested: [] }`.
 */
export function parsePrRead(out) {
  let v;
  try { v = JSON.parse(String(out == null ? '' : out)); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (!isText(v.author) || !v.author || !isText(v.state) || !Array.isArray(v.requested) || !v.requested.every(isText)) return null;
  if (v.head !== null && !isText(v.head)) return null;
  return { author: v.author, state: v.state, head: v.head, requested: v.requested };
}

/** Tells if the gh error text `output` is an HTTP 4xx refusal: GitHub did not apply the request (D5). */
export function isRefusal(output) {
  return /\bHTTP 4\d\d\b/.test(String(output || ''));
}

/**
 * Gives the PRs of the group that are ready for PO review (D1). `projects` are the /api/state project objects of the
 * group (`{ name, issuesUrl, plans }`), `sprints` the sprint list (`[{ name, sprint: { status, errors } }]`), and
 * `repoOf(issuesUrl)` gives `owner/repo` or null. A plan is ready when its Sprint line names an active or paused sprint
 * with no errors, its run is not live, its report has `finish part 4: done`, its status starts with `PR OPEN` and the
 * PR list says its PR is `OPEN`. A project with no GitHub repo gives nothing.
 * Gives `[{ key: '<repo>#<n>', repo, number, url, title, sprint, project, plan }]`.
 */
export function readyPrs(projects, sprints, repoOf) {
  const live = new Set((sprints || []).filter((s) => s && s.sprint && (s.sprint.status === 'active' || s.sprint.status === 'paused')
    && !(s.sprint.errors || []).length).map((s) => s.name));
  const out = [];
  for (const proj of projects || []) {
    const repo = repoOf(proj && proj.issuesUrl);
    if (!repo) continue;
    for (const p of proj.plans || []) {
      if (!p || !p.sprint || !live.has(p.sprint) || p.live) continue;
      if (!p.run || !p.run.finishDone || !/^PR OPEN/.test(String(p.run.status || ''))) continue;
      if (!p.pr || p.pr.state !== 'OPEN' || !Number.isInteger(p.pr.number)) continue;
      out.push({ key: repo + '#' + p.pr.number, repo, number: p.pr.number, url: p.pr.url || null, title: p.title || p.slug,
        sprint: p.sprint, project: proj.name, plan: p.slug });
    }
  }
  return out;
}

/**
 * Gives the reviewers of one PR (D2, D4) from the trusted PO logins `trusted`, the PR author `author` and the logins
 * `requested` that GitHub already lists. `have` are the trusted logins already in `requested`; `send` are the other
 * trusted logins that are not the author (all compared in lower case), cut so that `send` and `have` hold at most
 * REVIEW_MAX logins together. Logins are given in lower case.
 * Example: `(['ana-po', 'owner-bot'], 'Owner-Bot', [])` → `{ send: ['ana-po'], have: [] }`.
 */
export function reviewersFor(trusted, author, requested) {
  const req = new Set((requested || []).map(lower));
  const all = [...new Set((trusted || []).map(lower).filter(Boolean))];
  const have = all.filter((l) => req.has(l)).slice(0, REVIEW_MAX);
  const send = all.filter((l) => !req.has(l) && l !== lower(author)).slice(0, Math.max(0, REVIEW_MAX - have.length));
  return { send, have };
}

/** Gives a Markdown link; a `[` or `]` in the text gets a backslash, so it does not end the link text early. */
const link = (text, url) => (url ? '[' + String(text).replace(/[[\]]/g, '\\$&') + '](' + url + ')' : String(text));
const logins = (list) => (list || []).map((l) => String(l).replace(/^@+/, '')).map((l) => safeText(l, 60)).join(', ');

/** Gives the state text of one question: `answered <choice>`, `open`, or `unclear` with its note. */
const questionState = (q) => {
  if (q.state === 'answered' && q.answer) return 'answered ' + safeText((Number.isInteger(q.n) ? q.n : '') + String(q.answer.choice || ''), 40);
  if (q.state === 'unclear') return 'unclear' + (q.note ? ': ' + safeText(q.note, 200) : '');
  return safeText(q.state || 'open', 20);
};

/**
 * Gives the "Ready for PO review" section of the sprint issue (D8), or '' when `records` is empty. `records` are the
 * handoff records of one sprint, sorted by key, each with `pull` (`<repo>#<n>`); `questions` are questionsState() items.
 * One line per record (at most SECTION_MAX, then `and <n> more`): the PR link and title, the review state, the
 * decision sheet sentence and the PO questions of the same project and plan. A record with `prClosed` shows no error.
 * Outside text goes through safeText(); logins have no `@`; the text holds no clock time.
 * Example line: `- [#7 Language support API](https://github.com/example/acme-api/pull/7): review requested from ana-po.
 * The decision sheet is in the PR body. PO questions: [q1](<url>) answered 1B.`
 */
export function reviewSection(records, questions) {
  const recs = records || [];
  if (!recs.length) return '';
  const lines = recs.map((r) => {
    const n = String(r.pull || '').split('#').pop();
    const parts = [];
    if ((r.requested || []).length) parts.push('review requested from ' + logins(r.requested));
    if (r.prClosed) { /* a closed PR shows no error text (D5) */ }
    else if ((r.unconfirmed || []).length) parts.push('review request not confirmed for ' + logins(r.unconfirmed) + ': check the reviewers of the PR on GitHub');
    else if (r.error && !r.prClosed) parts.push('review not requested: ' + safeText(r.error, 300));
    if (!parts.length) parts.push(r.prClosed ? 'the PR is closed' : 'review request pending');
    const qs = (questions || []).filter((q) => q && q.project === r.project && q.plan === r.plan)
      .map((q) => link('q' + (Number.isInteger(q.n) ? q.n : '?'), q.url) + ' ' + questionState(q));
    return '- ' + link('#' + n + ' ' + safeText(r.title || '', 200), r.url) + ': ' + parts.join('; ') + '. The decision sheet is in the PR body.'
      + (qs.length ? ' PO questions: ' + qs.join(', ') + '.' : '');
  });
  const shown = lines.length > SECTION_MAX ? [...lines.slice(0, SECTION_MAX), '- and ' + (lines.length - SECTION_MAX) + ' more'] : lines;
  return ['### Ready for PO review', '', ...shown].join('\n');
}
