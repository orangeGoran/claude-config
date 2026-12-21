/** Gives a time as `HH:MM` in local time, or `--:--` for a value that is not a date. */
const hhmm = (at) => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '--:--';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

// the longest text of an owner question that the status card shows
const QUESTION_MAX = 160;

/** Cuts a text to one line of at most QUESTION_MAX characters. */
const oneLine = (s) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > QUESTION_MAX ? t.slice(0, QUESTION_MAX - 1) + '…' : t;
};

/** Drops the date prefix of a plan slug: `20261215-101010-0413-export` → `0413-export`. */
const shortSlug = (slug) => String(slug || '').replace(/^\d{8}-\d{6}-/, '');

/**
 * Gives the Telegram status card of one group from the ledger state `d` (GET /api/ledger), in the order the owner
 * reads it: what needs the owner, what runs now, the queue, what is done, then the settings. Each line is one fact
 * with a number or a name. The full list is behind the card's link, not in the text.
 * Example: a group `shop` with one open owner question since 12:10 and one running plan gives
 * `shop · status · 12:15`, then `NEEDS YOU (1)`, then `- Conductor asks: Merge PR 12? (open since 12:10)`.
 */
export function statusText(d) {
  const tickets = d.chain?.tickets || [];
  const rows = [...tickets.flatMap((t) => t.plans || []), ...(d.chain?.untracked || [])];
  const c = d.conductor || {};

  const needs = [];
  if (c.ask) needs.push('- Conductor asks: ' + oneLine(c.ask.text) + ' (open since ' + hhmm(c.ask.at) + ')');
  for (const l of c.leads || []) if (l.asks) needs.push('- Lead ' + l.project + ' asks you');
  for (const g of c.go || []) if (g.held) needs.push('- Held: ' + g.project + ' ' + shortSlug(g.slug) + ' (' + g.held + ')');

  const running = rows.filter((r) => r.run?.startedAt && r.pr?.state !== 'MERGED').map((r) => {
    const eta = r.run.eta?.at ? ', PR expected ' + hhmm(r.run.eta.at) : '';
    return '- ' + r.project + ' ' + shortSlug(r.slug) + ': ' + (r.run.phase || r.step) + ', started ' + hhmm(r.run.startedAt) + eta;
  });

  const planned = rows.filter((r) => !r.run?.startedAt && !r.pr).length;
  const queued = c.queued || 0;
  const next = (c.go || []).slice(0, 3).map((g) => g.project + ' ' + shortSlug(g.slug));
  const queue = [];
  if (queued) queue.push('- ' + queued + ' queued' + (c.paused ? ', paused' : '') + (next.length ? ', next: ' + next.join(', ') : ''));
  if (planned) queue.push('- ' + planned + ' plans planned, not started');

  const merged = new Set(rows.filter((r) => r.pr?.state === 'MERGED').map((r) => r.pr.number));
  const doneTickets = tickets.filter((t) => t.done).length;
  const done = merged.size || doneTickets ? ['- ' + merged.size + ' PRs merged, ' + doneTickets + ' of ' + tickets.length + ' tickets done'] : [];

  const settings = ['- Validation rounds: ' + (c.maxRounds ?? 'ask'), '- Board: ' + (c.board || 'none'),
    '- Conductor: ' + (c.on ? 'on' : 'off')];

  // the earliest PR time of a running plan: the first change the owner will see
  const soonest = rows.filter((r) => r.run?.startedAt && r.run.eta?.at && r.pr?.state !== 'MERGED')
    .sort((a, b) => Date.parse(a.run.eta.at) - Date.parse(b.run.eta.at))[0];
  const eta = soonest
    ? 'ETA for next first change: ' + hhmm(soonest.run.eta.at) + ' (' + soonest.project + ' ' + shortSlug(soonest.slug) + ')'
    : 'ETA for next first change: none expected';

  const block = (title, lines) => (lines.length ? [title, ...lines, ''] : []);
  return [
    (d.group || '?') + ' · status · ' + hhmm(Date.now()),
    eta,
    '',
    ...(needs.length ? block('NEEDS YOU (' + needs.length + ')', needs) : ['NEEDS YOU', '- Nothing right now', '']),
    ...block('RUNNING (' + running.length + ')', running.length ? running : ['- Nothing running']),
    ...block('QUEUE', queue.length ? queue : ['- Empty']),
    ...block('DONE', done.length ? done : ['- Nothing merged yet']),
    'SETTINGS',
    ...settings,
  ].join('\n').trimEnd();
}
