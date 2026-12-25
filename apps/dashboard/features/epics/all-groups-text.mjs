// The text of `dash groups` (docs/plans-dashboard.md, "Epics"). Pure: bin/dash.mjs prints it.
import { ago, lastRead, localTime } from './epics-words.js';

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);

/** Gives the lines of one group: its slots, its sprints, and its running and blocked plans. */
const groupLines = (g) => [
  (g.group || 'No group') + ': ' + (g.owned === null ? count(g.used, 'run', 'runs') : g.used + ' of ' + g.owned + ' slots in use'),
  ...(g.sprintError ? ['  the sprints cannot be read'] : g.sprints.map((s) => '  sprint ' + s.name + ': ' + s.ticketsDone + ' of ' + count(s.ticketsTotal, 'ticket', 'tickets') + ' done'
    + (s.status ? ', ' + s.status : '') + (s.deadlineText ? ', deadline ' + s.deadlineText : ''))),
  ...g.running.map((p) => '  running: ' + p.project + ' ' + p.slug + ' ' + p.title),
  ...g.blocked.map((p) => '  blocked: ' + p.project + ' ' + p.slug + ' ' + p.title + (p.reason ? ': ' + p.reason : '')),
];

/** Gives the lines of one PR of the merge list. `n` is its number in the list. */
const mergeLines = (m, n, now) => {
  const made = Date.parse(m.pr.createdAt || '');
  return ['  ' + n + '. ' + m.project + ' PR #' + m.pr.number + ' ' + m.title + (made ? ', open since ' + ago(made, now).replace(/ ago$/, '') : ''),
    '     ' + m.pr.url,
    ...(m.waiting.length ? ['     ' + count(m.waiting.length, 'plan waits for it', 'plans wait for it') + ': ' + m.waiting.map((w) => w.title).join(', ')] : []),
    ...(m.before ? ['     merge it before PR #' + m.before.number + ' of ' + m.before.project] : [])];
};

/**
 * Gives the text of `dash groups` from the answer `d` of GET /api/all-groups: the slots, the sprints, the running and the
 * blocked plans of each group, and the PRs that wait for the owner in their merge order. The first line has the time of
 * the answer and the age of the oldest good read of the GitHub tickets; a repo with a failed read or no read has its own line. Control characters are removed: titles come from GitHub.
 * Example line: `acme: 2 of 3 slots in use`.
 */
export function allGroupsText(d, { now = Date.now() } = {}) {
  const reads = d.epics.repos.map((r) => r.at).filter(Boolean);
  const out = ['at ' + localTime(d.at) + ', GitHub tickets ' + lastRead(reads.length ? Math.min(...reads) : null, now),
    ...d.epics.repos.filter((r) => r.error || !r.at).map((r) => r.repo + ': ' + (r.error ? r.error + ', ' : '') + lastRead(r.at, now)),
    ...d.groups.flatMap(groupLines),
    d.merge.length ? 'PRs that wait for the owner, in merge order:' : 'no PR waits for the owner',
    ...d.merge.flatMap((m, i) => mergeLines(m, i + 1, now)),
    ...d.prErrors.map((p) => 'the PRs of ' + p.project + ' are not known: ' + p.error),
    'the epics and their tickets: dash epics'];
  return out.map((l) => l.replace(/[\u0000-\u001f\u007f-\u009f]/g, '')).join('\n');
}
