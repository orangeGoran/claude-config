// The words of the epics, for the text of `dash epics` (epics-text.mjs) and the Groups page (groups-page.js).
// No imports and no browser global: the server and the browser load it. Guide: docs/plans-dashboard.md, "Epics".

/** The states of a ticket, in the order in which an epic lists its tickets. */
export const TICKET_STATES = ['done', 'running', 'owner', 'waits', 'no-plan', 'dropped'];

/** The word of each ticket state. */
export const STATE_WORDS = {
  done: 'done', running: 'running', owner: 'waits for you', waits: 'planned, waits', 'no-plan': 'no plan yet', dropped: 'closed, not done',
};

/** The words of each kind of movement: a function of the `moved` object of an epic. */
export const MOVE_WORDS = {
  plan: () => 'new plan', run: () => 'run started', 'pr-opened': (m) => 'PR #' + m.pr + ' opened',
  'pr-merged': (m) => 'PR #' + m.pr + ' merged', closed: () => 'ticket closed',
};

/** Gives the age of the time `at` (ms) as words, for example `4 min ago`. */
export const ago = (at, now) => {
  const min = Math.max(0, Math.floor((now - at) / 60000));
  if (min < 60) return min + ' min ago';
  return min < 48 * 60 ? Math.floor(min / 60) + ' h ago' : Math.floor(min / 1440) + ' days ago';
};

/** Gives the age of a read at `at` (ms), or `never read` with no time. */
export const lastRead = (at, now) => (at ? 'last read ' + ago(at, now) : 'never read');

/** Gives an ISO time as local `YYYY-MM-DD HH:MM`. */
export const localTime = (iso) => {
  const d = new Date(iso), two = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
};

/** Gives the `counts` of an epic as words, for example `2 of 5 done, 1 running`. A dropped ticket is not in the total. */
export const countsText = (c) => {
  const all = TICKET_STATES.reduce((n, s) => n + (s === 'dropped' ? 0 : c[s]), 0);
  return [c.done + ' of ' + all + ' done',
    ...TICKET_STATES.filter((s) => s !== 'done' && c[s]).map((s) => c[s] + ' ' + STATE_WORDS[s])].join(', ');
};
