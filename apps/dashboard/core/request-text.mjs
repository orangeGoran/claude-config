// The text of `dash requests`: one table per kind of request. Pure helper.

const KINDS = [['in', 'Requests to the server'], ['out', 'Requests to other hosts'], ['run', 'Commands the server started'],
  ['server', 'Time the server could not answer']];
const time = (ms) => (ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms');

/** Gives the text of the answer `d` of GET /api/requests (`{ hours, rows }`). */
export function requestsText(d) {
  const out = ['The last ' + d.hours + ' h, the largest total time first.'];
  for (const [kind, title] of KINDS) {
    const rows = d.rows.filter((r) => r.kind === kind);
    if (!rows.length) continue;
    out.push('', title, ['count', 'average', 'slowest', 'total', 'slow', 'failed'].map((h) => h.padStart(9)).join('') + '  name');
    for (const r of rows) {
      out.push([r.count, time(r.avgMs), time(r.maxMs), time(r.totalMs), r.slow, r.bad].map((v) => String(v).padStart(9)).join('')
        + '  ' + r.name + (r.bad ? ' ' + JSON.stringify(r.status) : ''));
    }
  }
  return d.rows.length ? out.join('\n') : 'No requests in the last ' + d.hours + ' h.';
}
