import { icon } from '../../page/js/icons.js';

/**
 * Gives the short sprint facts of a plan row from the live sprints `sprints` of its group (`chatsInfo.sprints` of
 * /api/state): `{ status, done, total }`, or null when the plan has no sprint or its sprint is not live (it ended).
 * Example: plan with `sprint: 'lang-demo'`, 1 of 4 tickets done → `{ status: 'active', done: 1, total: 4 }`.
 */
export function planSprintInfo(plan, sprints) {
  const s = plan.sprint ? (sprints || []).find((x) => x.name === plan.sprint) : null;
  return s ? { status: s.status, done: +s.ticketsDone || 0, total: +s.ticketsTotal || 0 } : null;
}

/**
 * Gives the HTML of the facts row under the title of the plan page: the sprint of the plan `p` as the sprint pill of the
 * checklist (`data-dspr`: a click opens the sprint; a sprint that is not live is no button), then its parent branch (the
 * base of its PR, else `baseBranch`: its Base line or the base of the project's runs), then its tickets `tickets`
 * (`[{ t: { repo, number }, url }]`, `data-tkt`: a click opens the ticket on GitHub). A plan with no sprint says "No
 * sprint". Gives '' for a plan with no sprint, no parent branch and no ticket. `esc` and `escA` escape the texts.
 * Example: sprint a3-method and ticket acme-web#42 → "[a3-method active, 1/4 done] [Parent branch sprint/a3-method] [Ticket acme-web#42]".
 */
export function planFactsHtml(p, tickets, esc, escA) {
  const parent = (p.pr && p.pr.base) || p.baseBranch || '';
  if (!p.sprint && !parent && !tickets.length) return '';
  const i = p.sprintInfo, name = String(p.sprint || '');
  const pc = i && i.total ? ((i.done / i.total) * 100).toFixed(1) : '0';
  const body = '<span class="ck-spp-l">Sprint</span><span class="ck-spp-h">' + icon('flag', 'solo') + '<b>' + esc(name) + '</b>' +
    (i ? '<span class="chip ' + (i.status === 'active' ? 'ok' : 'warn') + '">' + esc(i.status) + '</span>' : '') + '</span>' +
    (i ? '<span class="ck-spp-l"><span class="ck-bar ck-bar-mini" aria-hidden="true"><i class="ck-bar-done" style="width:' + pc + '%"></i></span><span>' + i.done + '/' + i.total + ' done</span></span>' : '');
  const sprint = !p.sprint ? '<span class="ck-spp dfact none"><span class="ck-spp-l">Sprint</span><span class="ck-spp-h">No sprint</span></span>'
    : i ? '<button class="ck-spp dfact cur" data-dspr="' + escA(name) + '" title="' + escA('Open sprint ' + name) + '">' + body + '</button>'
    : '<span class="ck-spp dfact" title="' + escA('Sprint ' + name + ' is not live') + '">' + body + '</span>';
  const tks = tickets.map(({ t, url }) => {
    const label = (t.repo ? String(t.repo).split('/')[1] : '') + '#' + t.number;
    return url ? '<a class="dtk" href="' + escA(url) + '" data-tkt="' + escA(url) + '" title="' + escA('Open ticket ' + (t.repo || '') + '#' + t.number + ' on GitHub') + '">' + esc(label) + '</a>'
      : '<span class="dtk">' + esc(label) + '</span>';
  }).join('');
  const branch = parent ? '<span class="ck-spp dfact" title="' + escA('This plan merges into ' + parent) + '"><span class="ck-spp-l">Parent branch</span><span class="ck-spp-h"><b>' + esc(parent) + '</b></span></span>' : '';
  return '<div class="dfacts">' + sprint + branch + (tks ? '<div class="ck-spp dfact dtks"><span class="ck-spp-l">' + (tickets.length > 1 ? 'Tickets' : 'Ticket') + '</span><span class="ck-spp-h">' + tks + '</span></div>' : '') + '</div>';
}
