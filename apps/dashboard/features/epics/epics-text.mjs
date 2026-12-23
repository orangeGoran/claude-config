// The text of `dash epics` (docs/plans-dashboard.md, "Epics"). Pure: bin/dash.mjs prints it.
import { TICKET_STATES } from './epics.mjs';

const STATE_WORDS = {
  done: 'done', running: 'running', owner: 'waits for you', waits: 'planned, waits', 'no-plan': 'no plan yet', dropped: 'closed, not done',
};
const MOVE_WORDS = {
  plan: () => 'new plan', run: () => 'run started', 'pr-opened': (m) => 'PR #' + m.pr + ' opened',
  'pr-merged': (m) => 'PR #' + m.pr + ' merged', closed: () => 'ticket closed',
};
const STATE_WIDTH = 18;

/** Gives the age of the time `at` (ms) as words, for example `4 min ago`. */
const ago = (at, now) => {
  const min = Math.max(0, Math.floor((now - at) / 60000));
  if (min < 60) return min + ' min ago';
  return min < 48 * 60 ? Math.floor(min / 60) + ' h ago' : Math.floor(min / 1440) + ' days ago';
};
const lastRead = (at, now) => (at ? 'last read ' + ago(at, now) : 'never read');

/** Gives an ISO time as local `YYYY-MM-DD HH:MM`. */
const localTime = (iso) => {
  const d = new Date(iso), two = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
};

const countsText = (c) => {
  const all = TICKET_STATES.reduce((n, s) => n + (s === 'dropped' ? 0 : c[s]), 0);
  return [c.done + ' of ' + all + ' done',
    ...TICKET_STATES.filter((s) => s !== 'done' && c[s]).map((s) => c[s] + ' ' + STATE_WORDS[s])].join(', ');
};

const ticketLine = (t) => '  ' + STATE_WORDS[t.state].padEnd(STATE_WIDTH) + t.key + ' ' + t.title
  + (t.note ? ' (' + t.note + ')' : '') + (t.reason ? ': ' + t.reason : '');

const looseText = (n) => (n === 1 ? '1 open ticket has no epic' : n + ' open tickets have no epic');

/**
 * Gives the text of `dash epics` from the answer `d` of GET /api/epics. `group` keeps the whole epics that have the
 * group and the group's tickets with no epic; `noEpic` prints the tickets with no epic in place of the epics. The first
 * line has the age of the oldest good repo read. Control characters are removed: titles come from GitHub.
 */
export function epicsText(d, { group = null, noEpic = false, now = Date.now() } = {}) {
  const inGroup = (x) => !group || x.groups.includes(group);
  const epics = d.epics.filter(inGroup), loose = d.loose.filter(inGroup);
  const reads = d.repos.map((r) => r.at).filter(Boolean);
  const out = [];
  if (reads.length) {
    out.push(epics.length + (epics.length === 1 ? ' epic' : ' epics') + ', read ' + ago(Math.min(...reads), now) + (d.everyMs ? '' : ', refresh off'));
  } else {
    out.push(d.everyMs ? 'not read yet: the dashboard that runs the watcher reads GitHub in the first minutes after its start' : 'off (DASH_EPICS_MS=0)');
  }

  for (const r of d.repos) if (r.error) out.push(r.repo + ': ' + r.error + ', ' + lastRead(r.at, now));
  for (const p of d.prErrors) out.push('the PRs of ' + p.project + ' are not known: ' + p.error);
  if (d.unread.length) {
    out.push(d.unread.length + (d.unread.length === 1 ? ' parent issue is' : ' parent issues are') + ' not read yet or not readable');
    for (const u of d.unread) if (u.error) out.push('  ' + u.key + ' ' + u.title + ': ' + u.error + ', ' + lastRead(u.at, now));
  }

  if (noEpic) {
    if (reads.length) out.push(looseText(loose.length) + (loose.length ? ':' : ''), ...loose.map(ticketLine));
  } else {
    for (const e of epics) {
      out.push(e.key + ' ' + e.title + ' [' + e.groups.join(', ') + ']: ' + countsText(e.counts));
      out.push(e.moved ? '  last movement ' + localTime(e.moved.at) + ': ' + MOVE_WORDS[e.moved.kind](e.moved) + ' (' + e.moved.ticket + ')' : '  no movement found');
      if (e.error) out.push('  read failed: ' + e.error + ', ' + lastRead(e.at, now));
      if (e.missing) out.push('  ' + e.missing + (e.missing === 1 ? ' ticket' : ' tickets') + ' cannot be read');
      out.push(...e.tickets.map(ticketLine));
    }
    if (loose.length) out.push(looseText(loose.length) + ' (--no-epic lists them)');
  }
  return out.map((l) => l.replace(/[\u0000-\u001f\u007f-\u009f]/g, '')).join('\n');
}
