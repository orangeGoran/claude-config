import { icon } from '../../page/js/icons.js';
import { autoMergeHtml } from './sprint-auto-merge.js';
import { sprintMergingNext } from './sprint-merging.js';
import { sprintSyncProblems } from './sprint-problems.js';
let ctx;
export function initSprints(operations) { ctx = operations; }

const CK_SOON_MS = 2 * 3600e3;
/** Gives a short span for `ms` milliseconds, for "in …" texts: "45 min", "3 h 20 min", "20 h", "3 days". */
function ckSpan(ms) {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (m < 60) return m + ' min';
  if (m < 360) return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  if (m < 2880) return Math.round(m / 60) + ' h';
  return Math.round(m / 1440) + ' days';
}
/** Gives the time `at` (ms or ISO text) short: "14:00" on the day of `now`, "Fri 12:00" within 6 days, else "4 Dec 12:00"; '' for no time. */
function ckWhen(at, now) {
  const t = new Date(at);
  if (isNaN(t)) return '';
  const hm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  if (new Date(now).toDateString() === t.toDateString()) return hm;
  if (Math.abs(t - now) < 6 * 864e5) return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getDay()] + ' ' + hm;
  return t.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getMonth()] + ' ' + hm;
}
/**
 * Gives the counts of the sprint `s` (an item of GET /api/ledger `sprints`) at `now` (ms): `total` and `done` tickets,
 * `going` (not done, with a plan that is not done), `missed` (the missed checkpoints), `next` (the first checkpoint
 * that is not reached, not missed and still ahead, or null) and `soon` (`next` is due in CK_SOON_MS or less).
 */
function sprintFacts(s, now) {
  const tickets = s.tickets || [], cps = s.checkpoints || [];
  const next = cps.filter((c) => !c.reached && !c.missed && c.at != null && c.at > now).sort((a, b) => a.at - b.at)[0] || null;
  return {
    total: tickets.length, done: tickets.filter((t) => t.done).length,
    going: tickets.filter((t) => !t.done && (t.plans || []).some((p) => p.step !== 'done')).length,
    missed: cps.filter((c) => c.missed), next, soon: !!next && next.at - now <= CK_SOON_MS,
  };
}
/**
 * Gives the short name of the checkpoint `c`: "deadline" or its ticket refs, each as "#n" like the Ticket cell
 * ("owner/repo#41" → "#41"); with `max`, at most `max` refs and then "+<n>" ("#41, #42, #43 +3").
 */
const cpName = (c, max = Infinity) => {
  if (String(c.id || '').startsWith('deadline ')) return 'deadline';
  const refs = (c.refs || []).map((r) => String(r).replace(/^.*(?=#)/, ''));
  return refs.slice(0, max).join(', ') + (refs.length > max ? ' +' + (refs.length - max) : '');
};
/**
 * Gives the HTML of the time line of the sprint `s` at `now` (ms): one marker per checkpoint with a time (the deadline
 * last) and a "now" mark. A marker is ✓ (reached), ✗ (missed), ! (due soon) or ○ (ahead; ◎ for the deadline), with its
 * name, its time and "in 20 h" / "missed 14:00" / "reached 12:30". Gives '' when only the deadline (or no checkpoint) has a
 * time: the header line of the card names the deadline.
 */
function sprintLineHtml(s, now) {
  const cps = (s.checkpoints || []).filter((c) => c.at != null).sort((a, b) => a.at - b.at);
  if (!cps.some((c) => !String(c.id || '').startsWith('deadline '))) return '';
  const times = [now, ...cps.map((c) => c.at), ...cps.flatMap((c) => [c.reachedAt, c.missedAt]).filter(Boolean).map((x) => Date.parse(x))].filter(Number.isFinite);
  const lo = Math.min(...times), hi = Math.max(...times);
  const pos = (t) => (hi > lo ? ((t - lo) / (hi - lo)) * 100 : 50);
  let h = '<div class="ck-line"><div class="ck-axis"></div><div class="ck-past" style="width:' + pos(now).toFixed(1) + '%"></div>';
  if (s.status === 'active') h += '<div class="ck-now" style="left:' + pos(now).toFixed(1) + '%"><span>now</span></div>';
  let last = -100, low = false;
  for (const c of cps) {
    const p = pos(c.at);
    // two markers close together: the second label goes one row lower, so the texts do not cover each other
    low = p - last < 40 ? !low : false;
    last = p;
    const deadline = String(c.id || '').startsWith('deadline ');
    const [cls, sym, sub] = c.reached ? ['ok', icon('check', 'solo'), 'reached' + (c.reachedAt ? ' ' + ckWhen(c.reachedAt, now) : '')]
      : c.missed ? ['bad', icon('x', 'solo'), 'missed ' + ckWhen(c.missedAt || c.at, now)]
      : c.at - now <= CK_SOON_MS ? ['warn', '!', 'in ' + ckSpan(c.at - now)]
      : ['', deadline ? icon('flag', 'solo') : '', 'in ' + ckSpan(c.at - now)];
    h += '<div class="ck-mk' + (p < 15 ? ' ck-l' : p > 85 ? ' ck-r' : '') + (low ? ' ck-low' : '') + '" style="left:' + p.toFixed(1) + '%">' +
      '<span class="ck-dot' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + sym + '</span>' +
      // a checkpoint of many tickets names 3 of them; the full list is in the title
      '<span class="ck-mk-t" title="' + ctx.escA((c.refs || []).join(', ')) + '">' + ctx.esc(cpName(c, 3) + ' · ' + ckWhen(c.at, now)) + '</span>' +
      '<span class="ck-mk-s' + (cls ? ' ' + cls : '') + '">' + ctx.esc(sub) + '</span></div>';
  }
  return h + '</div>';
}
// the order in which a ticket shows the step of its plans: what needs the owner first
const CK_STEP_RANK = ['needs-you', 'failed', 'closed', 'running', 'waiting', 'planned', 'done'];
// the sections of a sprint card, in the order it shows them: [key, title, dot color, hint]
const CK_TK_BUCKETS = [
  ['you', 'Needs you', 'bad', 'open the plan to unblock it'],
  ['review', 'Review PR', 'warn', 'review and merge the open PR'],
  ['failed', 'Failed', 'bad', 'open the plan to see why'],
  ['plan', 'Needs plan', 'warn', 'a lead writes each plan'],
  ['going', 'In progress', 'run', ''],
  ['planned', 'Planned & ready', 'ok', ''],
  ['done', 'Done', 'dim', ''],
];
// the section of a plan step (CK_TK_BUCKETS key)
const CK_STEP_BUCKET = { 'needs-you': 'you', failed: 'failed', closed: 'failed', running: 'going', waiting: 'going', planned: 'planned', done: 'done' };
// the filter of each sprint card (sprint name → CK_TK_BUCKETS key or 'all'), for the open page only

/**
 * Gives the repos of the sprint ticket `t` that still need a plan: its `@project` names with no plan, but none once a
 * plan of the ticket that is not a parent plan is done (tickets often name both repos when only one needs work; the
 * server's done rule in sprintView() is the same). Example: `@acme-api @acme-web` with one done acme-api plan gives [].
 */
function sprintNeed(t) {
  const plans = t.plans || [];
  if (plans.some((p) => !p.parent && p.step === 'done')) return [];
  return (t.projects || []).filter((p) => !plans.some((x) => x.project === p));
}
/**
 * Gives true when the sprint ticket `t` matches the search text `q`: each word of `q` (trimmed, lower case, split at
 * spaces) is in its label, its ref, its projects, or the slug or title of one of its plans. An empty `q` gives true.
 * Example: `invoice acme-web` matches a ticket of acme-web with the plan `20261201-090000-invoice-filter`.
 */
function sprintTicketHit(t, q) {
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [t.label, t.ref, ...(t.projects || []), ...(t.plans || []).flatMap((p) => [p.slug, p.title])]
    .filter((x) => x != null).map(String).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}
/**
 * Gives the keys (`project/slug`) of the plans of the sprint `s` that are not done, in the order of its table: ticket by
 * ticket, and in a ticket in the order its row shows them (CK_STEP_RANK). Each plan comes once. The peek steps through them.
 */
function sprintPeekKeys(s) {
  const out = [];
  for (const t of (s && s.tickets) || []) {
    const open = (t.plans || []).filter((p) => p.step !== 'done').sort((a, c) => CK_STEP_RANK.indexOf(a.step) - CK_STEP_RANK.indexOf(c.step));
    for (const p of open) {
      const k = p.project + '/' + p.slug;
      if (!out.includes(k)) out.push(k);
    }
  }
  return out;
}
/**
 * Gives the number of tickets that match the search text `q` (sprintTicketHit()) in the sprints of `list` that are
 * active, paused, merging, proposed or ended: the sprints that the search view shows.
 */
function ckMatchCount(list, q) {
  return (Array.isArray(list) ? list : []).filter((s) => ['active', 'paused', 'merging', 'proposed', 'ended'].includes(s.status))
    .reduce((n, s) => n + (s.tickets || []).filter((t) => sprintTicketHit(t, q)).length, 0);
}
/**
 * Gives the section key (CK_TK_BUCKETS) of the sprint ticket `t`: done; review PR when each plan that needs you has an
 * open PR (it waits for the owner's review and merge); needs you or failed when a plan is in that step;
 * needs plan when a repo of the ticket has no plan; in progress when a plan runs or waits; planned when its plans are
 * planned. A ticket whose plans are all done but that is not done (it waits for its last merge) is in progress.
 */
function sprintBucket(t) {
  if (t.done) return 'done';
  const plans = t.plans || [];
  const steps = plans.filter((p) => p.step !== 'done').map((p) => p.step);
  const you = plans.filter((p) => p.step === 'needs-you');
  if (you.length) return you.every((p) => p.pr && p.pr.state === 'OPEN') ? 'review' : 'you';
  if (steps.includes('failed') || steps.includes('closed')) return 'failed';
  if (!plans.length || sprintNeed(t).length) return 'plan';
  if (steps.includes('planned') && !steps.some((s) => s === 'running' || s === 'waiting')) return 'planned';
  return 'going';
}
// the State cell of a sprint ticket per sprintBucket() key: [text, chip class]
const CK_TK_STATE = { you: ['needs you', 'chip bad'], review: ['review PR', 'chip warn'], failed: ['failed', 'chip bad'], plan: ['needs plan', 'chip warn'],
  going: ['in progress', 'chip warn'], planned: ['planned', 'chip'], done: ['✓ done', 'chip ok'] };
/**
 * Gives the HTML of the ref of the sprint ticket `t` (`{ ref, repo, number, projects }`): a link to its GitHub issue, or the
 * escaped ref when the address is not known. The link shows only #n (the Repo column names the repo; the full ref is the
 * tooltip). A full ref links by its repo; a bare #n by the issues address of the ticket's first project. Example:
 * `example/acme-web#42` gives `<a href="https://github.com/example/acme-web/issues/42" … title="example/acme-web#42">#42</a>`.
 */
function sprintRefHtml(t) {
  const ref = String(t.ref || ''), m = ref.match(/^(?:([\w.-]+\/[\w.-]+))?#(\d+)$/);
  if (!m) return ctx.esc(ref);
  const sp = ctx.state.find((x) => x.name === (t.projects || [])[0]);
  const url = ctx.ticketUrl({ repo: m[1] || null, number: +m[2] }, sp && sp.issuesUrl);
  if (!url) return ctx.esc(ref);
  return '<a href="' + ctx.escA(url) + '" target="_blank" rel="noopener" title="' + ctx.escA(ref) + '">#' + m[2] + '</a>';
}
/**
 * Gives true when a lead chat of a project of the sprint ticket `t` writes a plan for it now (the "Planning now" group
 * of the run strip, `planning` of /api/state). The ticket and the lead's tickets match by their GitHub issue address.
 * Example: ticket `#516` of acme-web (issues at `example/acme-web`) and a planning acme-api lead with
 * `example/acme-web#516` give true.
 */
function sprintPlanning(t) {
  const m = String(t.ref || '').match(/^(?:([\w.-]+\/[\w.-]+))?#(\d+)$/);
  if (!m) return false;
  const projects = t.projects || [], first = ctx.state.find((x) => x.name === projects[0]);
  const url = ctx.ticketUrl({ repo: m[1] || null, number: +m[2] }, first && first.issuesUrl).toLowerCase();
  return !!url && ctx.state.some((s) => projects.includes(s.name) && (s.planning || [])
    .some((l) => (l.tickets || []).some((k) => ctx.ticketUrl(k, s.issuesUrl).toLowerCase() === url)));
}
/**
 * Gives the plain facts of one row of the sprint table for the ticket `t`, with no HTML, so the sprint card and the
 * sprint issue (features/sprints/sprint-issue.mjs) show the same text: `bucket` (sprintBucket()), `open` (the plans that
 * are not done, in CK_STEP_RANK order), `missing` (sprintNeed()), `many` (more than one repo), `prs` (at most 4 plans
 * with a PR), `state` (the State text; a plan in progress names its step, plans that are all done but not merged say
 * "waits for merge") and `waits` (what the state waits for, '' for none). Example: a ticket of acme-api with no plan gives
 * `{ bucket: 'plan', state: 'needs plan', waits: 'a plan from the acme-api lead', … }`.
 */
function sprintRowFacts(t) {
  const plans = t.plans || [], bucket = sprintBucket(t), projects = t.projects || [];
  const open = plans.filter((p) => p.step !== 'done').sort((a, c) => CK_STEP_RANK.indexOf(a.step) - CK_STEP_RANK.indexOf(c.step));
  const missing = sprintNeed(t);
  const many = projects.length > 1 || new Set(plans.map((p) => p.project)).size > 1;
  const prs = plans.filter((p) => p.pr && p.pr.number).slice(0, 4);
  let state = CK_TK_STATE[bucket][0];
  if (bucket === 'going') state = open.length ? String(open[0].step).replace(/-/g, ' ') : 'waits for merge';
  const prNums = open.filter((p) => p.step === 'needs-you' && p.pr && p.pr.number).map((p) => '#' + p.pr.number);
  const waits = { you: 'you: open the plan', review: 'you: review and merge PR ' + prNums.join(', '), failed: 'you: open the plan to see why', plan: (missing.length || projects.length) ? 'a plan from the ' + (missing.length ? missing : projects).join(' and ') + ' lead' : 'a plan from its lead',
    planned: 'its launch', going: open.length ? '' : 'the last merge', done: '' }[bucket];
  return { bucket, open, missing, many, prs, state, waits };
}
/**
 * Gives the HTML of the ticket `t` (number `n` in the sprint) as one row of the sprint table at `now` (ms): #, Item (the
 * label and its `also in` chips), Ticket, Repo (its `@project` pills), Plan, State and Waits for. Plan links the plans that
 * are not done by their short name (the slug without its time stamp; the title is the tooltip) (with their repo when the ticket has more than one, and a "held" chip while the owner holds the plan) and names the repos with no plan; a ticket whose plans
 * are all done shows their PR links (or the count). State is the sprintBucket() chip; a plan in progress names its step,
 * and plans that are all done but not merged say "waits for merge". Waits for is the conductor's note (`t.note`, with its
 * time), else what the state waits for, dimmed. `next` marks the row of the Next card. `live` is the name of the sprint
 * when it is proposed, active or paused (else ''): then a "needs plan" row gets ✓ Mark done (work done with no plan,
 * POST /api/sprint/done) and a ticket marked done by hand (`t.doneByHand`) gets Undo. `sname` is the name of the sprint
 * whose plan links open the peek (`data-peek-sprint`), or '' (the links open the full plan page). All text is escaped.
 */
function sprintRowHtml(t, n, now, next, live, sname) {
  const plans = t.plans || [], projects = t.projects || [];
  const { bucket: b, open, missing, many, prs, waits: auto } = sprintRowFacts(t);
  // the short name of a plan: its slug without the time stamp; the title is the tooltip
  const short = (slug) => String(slug).replace(/^\d{8}-\d{6}-/, '');
  const link = (p) => '<span class="ck-tk-p">' + (many ? ctx.projPill(p.project) : '') + '<a href="#" ' + (sname ? 'data-peek-sprint="' + ctx.escA(sname) + '" ' : '') + 'data-sopen="' + ctx.escA(p.project + '/' + p.slug) + '" title="' + ctx.escA(p.title || p.slug) + '">' + ctx.esc(short(p.slug)) + '</a>' +
    (p.pr && p.pr.number ? ' <a class="dim" href="' + ctx.escA(p.pr.url || '#') + '" target="_blank" rel="noopener">#' + ctx.esc(String(p.pr.number)) + '</a>' : '') + (p.hold ? ' <span class="chip warn" title="Held: nothing starts it until you click ▶ Release">' + icon('pause') + 'held</span>' : '') + '</span>';
  let plan = open.map(link).join('');
  if (!open.length && plans.length) plan = prs.length
    ? '<span class="dim">merged:</span> ' + prs.map((p) => (many ? ctx.projPill(p.project) : '') + '<a href="' + ctx.escA(p.pr.url || '#') + '" target="_blank" rel="noopener">#' + ctx.esc(String(p.pr.number)) + '</a>').join(' ')
    : '<span class="dim">' + plans.length + ' done plan' + (plans.length > 1 ? 's' : '') + '</span>';
  if (missing.length && b !== 'done') plan += '<span class="ck-tk-p dim">no plan: ' + missing.map((p) => ctx.projPill(p)).join('') + '</span>';
  if (!plan) plan = '<span class="dim">' + (t.doneByHand ? 'done by hand' : 'no plan yet') + '</span>';
  let [, cls] = CK_TK_STATE[b], { state } = sprintRowFacts(t);
  // a lead writes a plan for the ticket now: it is planning, not waiting (a running plan still says running)
  if ((b === 'plan' || (b === 'going' && (!open.length || open[0].step !== 'running'))) && sprintPlanning(t)) [state, cls] = ['planning', 'chip warn'];
  let waits = t.note && t.note.text ? ctx.esc(t.note.text) + (t.note.at ? ' <span class="dim">· ' + ctx.esc(ckWhen(Date.parse(t.note.at), now)) + '</span>' : '')
    : auto ? '<span class="dim">' + ctx.esc(auto) + '</span>' : '';
  // work done with no plan: the owner marks the ticket done by hand (and can take the mark back)
  const mark = (done, label, tip) => ' <button class="mini" data-sprint-done="' + (done ? '1' : '0') + '" data-sprint="' + ctx.escA(live) + '" data-ref="' + ctx.escA(t.ref || '') + '" title="' + ctx.escA(tip) + '">' + label + '</button>';
  if (live && b === 'plan') waits += mark(true, icon('check') + 'Mark done', 'The work was done with no plan: count this ticket as done');
  else if (live && t.doneByHand) waits += '<span class="dim">marked done by hand' + (Date.parse(t.doneByHand) ? ' · ' + ctx.esc(ckWhen(Date.parse(t.doneByHand), now)) : '') + '</span>' + mark(false, 'Undo', 'Remove the done-by-hand mark');
  return '<tr class="ck-tr ck-tr-' + b + (next ? ' ck-tr-next' : '') + '"><td class="ck-tk-n">' + n + '</td>' +
    '<td class="ck-tk-l">' + ctx.esc(t.label || '') + (t.alsoIn || []).map((a) => ' <span class="chip warn">also in ' + ctx.esc(a.name) + '</span>').join('') + '</td>' +
    '<td class="ck-tk-ref">' + sprintRefHtml(t) + '</td><td class="ck-tk-repo">' + projects.map((p) => ctx.projPill(p)).join('') + '</td>' +
    '<td class="ck-tk-plan">' + plan + '</td><td class="ck-tk-st"><span class="' + cls + '">' + ctx.esc(state) + '</span></td><td class="ck-tk-w">' + waits + '</td></tr>';
}
/**
 * Gives what happens next in the sprint `s` at `now` (ms) and who acts, or null (an ended sprint, nothing open):
 * `{ i, who, cls, text, btns, note }`. `i` is the index of the ticket it is about (-1: the whole sprint), `btns` holds at
 * most one main button. `cond` is the conductor of GET /api/ledger (or null: no conductor field). The first rule that
 * fits wins: proposed (Confirm, with the info line of sprintConfirmHtml()); paused (Resume); errors (✎ Edit); every ticket done (End
 * sprint); the conductor is off (Turn on the conductor); a plan of the sprint needs you (Open plan); a missed checkpoint
 * (the cut rule); the first open ticket has no plan for one of its projects (sprintNeedPlan(): what the leads and the
 * conductor do now, and whether you must act); else the step of that ticket's plans. All text is escaped.
 */
function sprintNext(s, now, cond) {
  const name = String(s.name || '');
  const act = (a, label, cls = 'mini primary') => '<button class="' + cls + '" data-sprint-act="' + a + '" data-sprint="' + ctx.escA(name) + '">' + label + '</button>';
  const you = (text, btns = '', note = '') => ({ i: -1, who: 'you', cls: 'warn', text, btns, note });
  if (s.status === 'proposed') {
    // Discard removes the proposal (POST /api/sprint/discard): the owner never has to confirm a sprint they do not want
    const discard = ' ' + act('discard', 'Discard…', 'mini');
    if ((s.errors || []).length) return you('Fix the errors in the file, then confirm the sprint.', act('open', icon('edit') + 'Edit') + discard);
    // the server refuses a Confirm after the deadline or a checkpoint time (POST /api/sprint/status)
    const late = !(s.deadline > now) ? 'The deadline' : (s.checkpoints || []).some((c) => c.at != null && c.at <= now && !String(c.id || '').startsWith('deadline ')) ? 'A checkpoint time' : '';
    if (late) return you(late + ' has passed, so Confirm is refused. Change the time in the file first.', act('open', icon('edit') + 'Edit') + discard);
    const n = (s.tickets || []).length;
    return you('Check the ' + n + ' ticket' + (n === 1 ? '' : 's') + ' and the deadline' + (s.deadlineText ? ' (' + ctx.esc(s.deadlineText) + ')' : '') + ', then click Confirm.',
      '<button class="mini primary" data-sprint-act="confirm" data-sprint="' + ctx.escA(name) + '" title="' + ctx.escA('Start the sprint: makes sprint/' + name + ' in each repo of the group, then the conductor begins work.') + '">Confirm</button>' + discard, sprintConfirmHtml(s));
  }
  // a paused sprint starts no plan and gets no new work from the conductor; runs that are already going finish
  if (s.status === 'paused') return you('Paused: its plans do not start and the conductor gives it no new work. Runs that are already going finish. Other plans can run' +
    (s.everythingElse === 'runs' ? '.' : ', also while the sprint says everything else waits.'), act('active', icon('play') + 'Resume'));
  // an ended sprint with a branch: its merge-back PRs come next
  if (s.status === 'merging') return sprintMergingNext(s, ctx.esc, ctx.escA);
  if (s.status !== 'active') return null;
  if ((s.errors || []).length) return you('Fix the errors in the file: until then the sprint holds nothing and its plans cannot start.', act('open', icon('edit') + 'Edit'));
  const f = sprintFacts(s, now);
  if (f.total && f.done === f.total) return you('All ' + f.total + ' tickets are done. End the sprint, so the other plans run again.', act('ended', 'End sprint…'));
  if (cond && !cond.on) return you('Nobody works on this sprint: the conductor is off.', '<button class="mini primary" data-ck-cond-on="1">Turn on the conductor</button>');
  const tickets = s.tickets || [];
  for (let i = 0; i < tickets.length; i++) {
    const p = (tickets[i].plans || []).find((x) => x.step === 'needs-you');
    const pr = p && p.pr && p.pr.state === 'OPEN' && p.pr.number ? p.pr : null;
    if (p) return { i, who: 'you', cls: 'warn', text: pr ? 'PR #' + ctx.esc(String(pr.number)) + ' of plan “' + ctx.esc(p.title || p.slug) + '” waits for your review and merge.'
      : 'Plan “' + ctx.esc(p.title || p.slug) + '” needs you.',
      btns: '<button class="mini primary" data-sopen="' + ctx.escA(p.project + '/' + p.slug) + '">Open plan</button>', note: '' };
  }
  if (f.missed.length) return { i: -1, who: 'conductor', cls: 'bad', text: ctx.esc(f.missed.map((c) => cpName(c)).join(', ')) + ' missed' + (s.cut ? ' — cut rule: ' + ctx.esc(s.cut) : '') +
    '. The conductor proposes the cut: answer it in the conductor chat.', btns: '', note: '' };
  const i = tickets.findIndex((x) => !x.done);
  if (i < 0) return null;
  const plans = tickets[i].plans || [];
  const need = sprintNeed(tickets[i]);
  if (!plans.length || need.length) return sprintNeedPlan(tickets[i], i, need, cond);
  const live = plans.filter((x) => x.step !== 'done').sort((a, b) => CK_STEP_RANK.indexOf(a.step) - CK_STEP_RANK.indexOf(b.step));
  if (!live.length) return { i, who: 'waits for merge', cls: 'dim', text: 'Its plans are done; the ticket waits for its last merge.', btns: '', note: '' };
  return { i, who: 'on its way', cls: 'run', text: 'On its way: ' + live.map((x) => ctx.esc(x.project) + ' ' + ctx.esc(String(x.step).replace(/-/g, ' '))).join(', ') + '.', btns: '', note: '' };
}
/**
 * Gives the "Next" item (sprintNext()) of the ticket `t` (index `i`) when the projects `need` have no plan yet. It reads
 * the lead chats and the conductor of `cond` and says what really happens: a lead waits for your answer (Open lead), a
 * lead writes the plan now, the conductor sends the request now, or nobody works on it (Ask the conductor sends the plan
 * request to the conductor chat, which also starts a closed chat; the lead buttons stay for a manual
 * plan). With no conductor data it says only who must write the plan. All text is escaped.
 */
function sprintNeedPlan(t, i, need, cond) {
  const ref = ctx.esc(t.ref || 'this ticket');
  const names = (ps) => 'the ' + ps.map(ctx.esc).join(' and ') + ' lead' + (ps.length > 1 ? 's' : '');
  const leadBtn = (p, cls = 'mini') => '<button class="' + cls + ' ck-wide ck-lead-btn" data-lead="' + ctx.escA(p) + '">' + ctx.projPill(p) + 'Open ' + ctx.esc(p) + ' lead</button>';
  // at most one main button: the first lead in `main`
  const btns = (ps, main = []) => ps.map((p) => leadBtn(p, p === main[0] ? 'mini primary' : 'mini')).join('');
  if (!need.length) return { i, who: 'needs plan', cls: 'acc', text: 'No plan yet for ' + ref + ': the lead of its repo must write one.', btns: '', note: '' };
  const leads = (cond && cond.leads) || null;
  if (!leads) return { i, who: 'needs plan', cls: 'acc', text: 'No plan yet for ' + ref + ': ' + names(need) + ' must write one.', btns: btns(need), note: '' };
  const st = (p) => { const l = leads.find((x) => x.project === p); return l ? ctx.ckLeadState(l) : 'closed'; };
  const asks = need.filter((p) => st(p) === 'asks you');
  if (asks.length) return { i, who: 'you', cls: 'warn', text: names(asks).replace(/^t/, 'T') + ' wait' + (asks.length > 1 ? '' : 's') +
    ' for your answer in ' + (asks.length > 1 ? 'their chats' : 'its chat') + '. Open ' + (asks.length > 1 ? 'them' : 'it') + ' and answer, so the plan for ' + ref + ' can go on.', btns: btns(need, asks), note: '' };
  const working = need.filter((p) => st(p) === 'working'), idle = need.filter((p) => st(p) !== 'working');
  const parts = [];
  if (working.length) parts.push(names(working).replace(/^t/, 'T') + (working.length > 1 ? ' write' : ' writes') + ' the plan for ' + ref + ' now.');
  if (idle.length && cond.busy) parts.push('The conductor is working: it sends the plan request to ' + names(idle) + '.');
  if (!idle.length || cond.busy) return { i, who: working.length ? 'lead' : 'conductor', cls: 'run', text: parts.join(' ') + ' Nothing to do: the plan shows here when it is saved.', btns: btns(need), note: '' };
  parts.push('Nobody asked ' + names(idle) + ' for a plan yet' + (cond.live ? ', and the conductor is idle' : ', and the conductor chat is closed') +
    '. Click Ask the conductor: it sends the plan request to the lead and takes it from there.');
  // the main button sends this message to the conductor chat (it starts a closed chat); the lead buttons stay for a manual plan
  const raw = String(t.ref || 'this ticket'), who = idle.join(' and ');
  const msg = 'Sprint ticket ' + raw + (t.label ? ' (' + t.label + ')' : '') + ' has no plan yet for ' + who + '. Ask the ' + who + ' lead' + (idle.length > 1 ? 's' : '') +
    ' for the plan now and take it from there.';
  const ask = '<button class="mini primary ck-wide" data-ck-cond-plan="' + ctx.escA(msg) + '" title="' + ctx.escA(msg) + '">Ask the conductor to plan ' + ref + '</button>';
  return { i, who: 'you', cls: 'warn', text: parts.join(' '), btns: ask + btns(need), note: '' };
}
/**
 * Gives the HTML of the "Next" card of the sprint `s` at `now` (ms): sprintNext() with `cond`, the conductor. A card
 * about one ticket shows that ticket (its number, ref and label) on top; the card names who acts on the right, then
 * says what happens, then its buttons. Gives '' when nothing is next.
 */
function sprintNextHtml(s, now, cond) {
  const x = sprintNext(s, now, cond);
  if (!x) return '';
  const t = x.i >= 0 ? (s.tickets || [])[x.i] : null;
  return '<div class="ck-nx' + (t ? ' ck-nx-t' : '') + '"><div class="ck-nx-top"><span class="ck-nx-tag">Next' + (t ? ' · item ' + (x.i + 1) : '') + '</span>' +
    (t ? '<span class="ck-tk-ref">' + ctx.esc(t.ref) + '</span><b class="ck-nx-l">' + ctx.esc(t.label || '') + '</b>' : '') +
    '<span class="ck-nx-who ' + x.cls + '">' + ctx.esc(x.who) + '</span></div>' +
    '<div class="ck-nx-say">' + x.text + '</div>' + (x.btns ? '<div class="ck-nx-btns">' + x.btns + '</div>' : '') + x.note + '</div>';
}
/**
 * Gives the one-line info text of the proposed sprint `s`: what Confirm does (docs/plans-dashboard.md, "Sprints").
 * It names the ticket count, says that other plans wait when the sprint says "everything else waits", and that the owner
 * pushes the plans and merges the PRs (the conductor never does), and that Confirm makes the branch sprint/<name>, where
 * the plans run, while the base branch stays clean until the merge-back. All text is escaped.
 */
function sprintConfirmHtml(s) {
  const n = (s.tickets || []).length;
  return '<div class="ck-confirm" role="note"><span class="ck-i" aria-hidden="true">' + icon('info', 'solo') + '</span> ' + ctx.esc('Confirm starts the sprint: the conductor begins work on these ' + n +
    ' ticket' + (n === 1 ? '' : 's') + ' in this order, and their plans start before ' + (s.everythingElse === 'runs' ? 'any other plans.' : 'other plans, which wait until the sprint ends.') +
    ' You push the plans and merge the PRs; each step that needs you shows in Needs you now.' +
    ' The dashboard makes the branch sprint/' + (s.name || '') + ' in each repo of the group; the plans run and open PRs there, and the base branch stays clean until the merge-back.') + '</div>';
}
/**
 * Gives the HTML of the filter pills of a card: `items` are [key, label, count]; `cur` is the key shown now; `attr` is the
 * data attribute a pill sets (with `extra`, more attributes); `right` is HTML on the right of the row.
 */
function ckPillsHtml(items, cur, attr, extra, right) {
  return '<div class="ck-pills"><div class="ck-pills-l" role="tablist">' + items.map(([k, label, n]) => '<button class="ck-pill' + (k === cur ? ' cur' : '') +
    '" role="tab" aria-selected="' + (k === cur) + '" ' + attr + '="' + k + '"' + extra + '>' + ctx.esc(label) + ' (' + n + ')</button>').join('') + '</div>' +
    (right ? '<span class="ck-pills-r">' + right + '</span>' : '') + '</div>';
}
/**
 * Gives the status sentence of the sprint `s` (an item of GET /api/ledger `sprints`), or '' when it has no ticket. It
 * counts the plans of the tickets that are not done, each plan once (a plan under several tickets) and no parent plan
 * (it is never launched): the runs still needed (plans written but not run, planned or waiting, plus the repos of a
 * ticket that still need a plan, sprintNeed(), which a lead must write first), the plans that run now, and the
 * open PRs that wait for the owner's merge (a needs-you plan with an open PR). Example: 7 planned plans, 3 repos with no
 * plan and 4 open PRs give "The sprint needs 10 more runs. 7 plans are already written, and 3 still have to be written.
 * 4 PRs from finished runs are also waiting for your merge."
 */
function sprintStatus(s) {
  const c = sprintCounts(s);
  if (!c) return '';
  if (!c.open) return 'All tickets are done.';
  const { written, write, running, merge } = c, runs = written + write;
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const out = [];
  if (runs) {
    out.push('The sprint needs ' + pl(runs, 'more run', 'more runs') + '.');
    const parts = [];
    if (written) parts.push(pl(written, 'plan is', 'plans are') + ' already written');
    if (write) parts.push((written ? write + ' still ' + (write === 1 ? 'has' : 'have') : pl(write, 'plan still has', 'plans still have')) + ' to be written');
    out.push(parts.join(', and ').replace(/^./, (ch) => ch.toUpperCase()) + '.');
  } else out.push('No more runs to start.');
  if (running) out.push(pl(running, 'run is', 'runs are') + ' going now.');
  if (merge) out.push(pl(merge, 'PR', 'PRs') + ' from finished runs ' + (merge === 1 ? 'is' : 'are') + (runs || running ? ' also' : '') + ' waiting for your merge.');
  return out.join(' ');
}
/**
 * Gives the HTML of the short counts of the sprint `s` for the right side of the pill row of its card: the open PRs that
 * wait for the owner's merge (in yellow), the runs still to start and the runs that go now, the same counts as
 * sprintStatus(). Gives '' when no count is above 0. Example: 9 open PRs, 24 runs to start → "<b class="ck-c-warn">9 to
 * merge</b> · 24 runs to start".
 */
function sprintCountsHtml(s) {
  const c = sprintCounts(s);
  if (!c || !c.open) return '';
  const runs = c.written + c.write;
  return [c.merge ? '<b class="ck-c-warn">' + c.merge + ' to merge</b>' : '', runs ? runs + ' run' + (runs === 1 ? '' : 's') + ' to start' : '',
    c.running ? c.running + ' running' : ''].filter(Boolean).join(' · ');
}
/**
 * Gives the counts of the sprint `s` that sprintStatus() and sprintCountsHtml() say, or null when it has no ticket:
 * `open` (tickets not done), `written` (plans written but not run), `write` (repos of a ticket that still need a plan),
 * `running` and `merge` (needs-you plans with an open PR). Each plan counts once; a parent plan does not count.
 */
function sprintCounts(s) {
  const tickets = s.tickets || [], open = tickets.filter((t) => !t.done);
  if (!tickets.length) return null;
  // one plan can be under several tickets: count it once; a parent plan is never launched, so it is no run
  const seen = new Set(), plans = open.flatMap((t) => t.plans || []).filter((p) => {
    const k = p.project + '/' + p.slug;
    if (p.parent || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const written = plans.filter((p) => p.step === 'planned' || p.step === 'waiting').length;
  const running = plans.filter((p) => p.step === 'running').length;
  const merge = plans.filter((p) => p.step === 'needs-you' && p.pr && p.pr.state === 'OPEN').length;
  const write = open.reduce((n, t) => n + sprintNeed(t).length, 0);
  return { open: open.length, written, write, running, merge };
}
/**
 * Gives the HTML of the goal of the sprint `s`, with its links clickable (inline() of page/js/markdown.js): a bare address,
 * a Markdown link `[text](https://…)` and a bare `#123`, which goes to the issues address of the first project of the
 * sprint's tickets. The rest of the text is escaped. Example: goal `Review page: http://localhost:4898/x.html, see #1202`
 * of a sprint whose first ticket is in acme-web (issues at `https://github.com/example/acme-web/issues/`) gives two links,
 * the second to `https://github.com/example/acme-web/issues/1202`.
 */
function sprintGoalHtml(s) {
  const proj = (s.tickets || []).flatMap((t) => t.projects || [])[0];
  const sp = proj ? ctx.state.find((x) => x.name === proj) : null;
  const keep = ctx.mdState.issues;
  ctx.mdState.issues = (sp && sp.issuesUrl) || '';
  try { return goalShortLinks(ctx.inline(String(s.goal))); } finally { ctx.mdState.issues = keep; }
}
// a GitHub issue or PR address: its repo and number make the short name
const GOAL_GH = /^https:\/\/github\.com\/[^/]+\/([^/]+)\/(?:issues|pull)\/(\d+)\/?$/;
/**
 * Gives the goal HTML `html` (from inline()) with a short name for each bare address, so a long address does not fill the
 * card; the full address stays in the link and in its tooltip. A GitHub issue or PR gets `<repo>#<n>`; another address
 * with a label of 1 to 3 words and a colon right before it gets the label as its text (the label and colon go); another
 * address gets its host and its last path part (cut at 24 characters). A link with its own text (`[text](…)`, `#12`)
 * does not change. Example: `Review page: http://localhost:4898/x/review.html Ticket: https://github.com/example/acme-web/issues/1202`
 * → `<a …>Review page</a> Ticket: <a …>acme-web#1202</a>`.
 */
function goalShortLinks(html) {
  return String(html).replace(/(?:((?:[A-Za-z]+ ){0,2}[A-Za-z]+):\s*)?<a href="([^"]+)" target="_blank">([^<]+)<\/a>/g, (all, label, href, text) => {
    if (text !== href) return all;
    const raw = href.replace(/&amp;/g, '&');
    const a = (t) => '<a href="' + href + '" target="_blank" title="' + ctx.escA(raw) + '">' + t + '</a>';
    const gh = GOAL_GH.exec(raw);
    if (gh) return (label ? label + ': ' : '') + a(ctx.esc(gh[1] + '#' + gh[2]));
    if (label) return a(label);
    let u;
    try { u = new URL(raw); } catch { return all; }
    const last = u.pathname.split('/').filter(Boolean).pop() || '';
    const cut = last.length > 24 ? last.slice(0, 23) + '…' : last;
    return a(ctx.esc(u.host + (cut ? (u.pathname.split('/').filter(Boolean).length > 1 ? '/…/' : '/') + cut : '')));
  });
}
/**
 * Gives the HTML of the body of the sprint card of `s` at `now` (ms): its goal, the filter pills of its sections
 * (ctx.ckSprintTab) with the done count and the short counts (sprintCountsHtml()) and a progress line, the time line of its checkpoints, `next` (the HTML of the Next
 * card, or ''), the Copy image and Copy text buttons, and the table of its tickets in the sprint's order (the row `nxI`
 * is marked as next; -1 marks none). An active sprint and the fold of an ended sprint both use it. With the search text
 * `q` (not only spaces), it shows only the rows that match (sprintTicketHit(); the pill filter does not apply, each row
 * keeps its number) and leaves out the goal, the pills with the progress line, the time line and
 * `next`. With `peek`, the plan links of the rows open the peek of this sprint (`data-peek-sprint`). All text is escaped.
 */
function sprintDetailHtml(s, now, nxI, next, q = '', peek = false) {
  const name = String(s.name || ''), tickets = s.tickets || [], f = sprintFacts(s, now);
  const sname = peek ? name : '';
  // a search shows only the matching rows, with no goal, pills, time line or Next card
  const search = !!String(q || '').trim();
  let h = !search && s.goal ? '<div class="ck-sprint-goal">' + sprintGoalHtml(s) + '</div>' : '';
  // the sections and their counts; the filter shows one section (or all); a filter whose section went empty shows all
  const by = new Map(CK_TK_BUCKETS.map(([k]) => [k, []]));
  tickets.forEach((t, i) => by.get(sprintBucket(t)).push(i));
  const secs = CK_TK_BUCKETS.filter(([k]) => by.get(k).length);
  const want = ctx.ckSprintTab.get(name);
  const tab = secs.some(([k]) => k === want) ? want : 'all';
  if (f.total && !search) {
    const pc = (k) => ((k / f.total) * 100).toFixed(1);
    h += ckPillsHtml([['all', 'All', f.total], ...secs.map(([k, label]) => [k, label, by.get(k).length])], tab, 'data-sprint-tab', ' data-sprint="' + ctx.escA(name) + '"',
      [f.done + '/' + f.total + ' done', sprintCountsHtml(s)].filter(Boolean).join(' · ')) +
      // the status sentence is not shown; Copy image and Copy text read it (sprintShareData() of ./sprint-share.js)
      '<div class="ck-bar" role="progressbar" aria-label="Tickets done" aria-valuemin="0" aria-valuemax="' + f.total + '" aria-valuenow="' + f.done + '"' +
      ' data-sprint-status="' + ctx.escA(sprintStatus(s)) + '">' +
      '<i class="ck-bar-done" style="width:' + pc(f.done) + '%"></i><i class="ck-bar-go" style="left:' + pc(f.done) + '%;width:' + pc(f.going) + '%"></i></div>';
  }
  if (!search) h += sprintLineHtml(s, now) + next;
  const rows = tickets.map((t, i) => [t, i]).filter(([t]) => (search ? sprintTicketHit(t, q) : tab === 'all' || sprintBucket(t) === tab));
  // copy the table as a picture or as text, to share it in a chat (Telegram)
  if (rows.length) h += '<div class="ck-tt-tools"><button class="mini" data-sprint-copy="img" title="Copy the table as a picture">' + icon('copy') + 'Copy image</button>' +
    '<button class="mini" data-sprint-copy="text" title="Copy the table as plain text">Copy text</button>' +
    // the sprint label on GitHub (docs/plans-dashboard.md, "The sprint label"): the labelled tickets in a GitHub search
    (s.label && s.label.url ? '<button class="mini" data-sprint-label="' + ctx.escA(s.label.url) + '" title="' +
      ctx.escA('Open the ' + s.label.count + ' tickets with the label ' + s.label.name + ' on GitHub') + '">' + ctx.esc(s.label.name) + icon('external', 'after') + '</button>' : '') +
    '</div>' +
    '<div class="ck-tt-wrap"><table class="ck-tt"><thead><tr><th>#</th><th>Item</th><th>Ticket</th><th>Repo</th><th>Plan</th><th>State</th><th>Waits for</th></tr></thead><tbody>' +
    rows.map(([t, i]) => sprintRowHtml(t, i + 1, now, i === nxI, ['proposed', 'active', 'paused'].includes(s.status) ? name : '', sname)).join('') + '</tbody></table></div>';
  if (!search) h += followUpsHtml(s.followUps);
  return h;
}
/**
 * Gives the HTML of the Follow-ups list of a sprint card for `list` (the `followUps` field of a GET /api/ledger sprint):
 * a `.ck-other-h` heading with the count and a note, then one `.ck-row ck-fu` row per item with its ref (a link to the
 * issue in a new tab; no link when the item has no `url`), ` from <origin refs>` and a chip `planned` or `not planned`.
 * Gives '' for an empty or missing list. All text is escaped. It has no side effects.
 */
function followUpsHtml(list) {
  const items = Array.isArray(list) ? list.filter((x) => x && x.ref) : [];
  if (!items.length) return '';
  return '<div class="ck-other-h"><b>Follow-ups (' + items.length + ')</b> <span class="dim">tickets made by this work; planned only when something is broken</span></div>' +
    items.map((x) => '<div class="ck-row ck-fu">' +
      (x.url ? '<a href="' + ctx.escA(x.url) + '" target="_blank" rel="noopener">' + ctx.esc(x.ref) + '</a>' : ctx.esc(x.ref)) +
      ((x.origin || []).length ? ' <span class="dim">from ' + ctx.esc(x.origin.join(', ')) + '</span>' : '') +
      ' <span class="chip">' + (x.planned ? 'planned' : 'not planned') + '</span></div>').join('');
}
/**
 * Gives the HTML of the PO review lines of a sprint card: one `<div class="bad">PO review: #<n> <error></div>` per item
 * of `reviews` (the `reviews` field of a GET /api/ledger sprint) that has an error. The PR number links to the PR in a
 * new tab; an item with no url gets no link. Gives '' when no item has an error. All text is escaped.
 */
function reviewLinesHtml(reviews) {
  return (reviews || []).filter((r) => r && r.error).map((r) => {
    const n = '#' + String(r.pull || '').split('#').pop();
    const pr = r.url ? '<a href="' + ctx.escA(r.url) + '" target="_blank" rel="noopener">' + ctx.esc(n) + '</a>' : r.pull ? ctx.esc(n) : '';
    return '<div class="bad">PO review: ' + (pr ? pr + ' ' : '') + ctx.esc(r.error) + '</div>';
  }).join('');
}
/**
 * Gives the HTML of the engine row of the live sprint `s` (an item of GET /api/ledger `sprints`): one select per item of
 * `s.engineChoices` (data-sprint-engine = the step, data-sprint = the name), with the option of `s.engines[step]`
 * selected, else `global` (the ⚙ setting; its option text names that engine, `Settings: Codex`). bindSprintBox() saves a pick at once (POST /api/sprint/engines).
 * Gives '' when the item has no `engineChoices`. All text is escaped. It has no side effects.
 * Example: `engines: { test: 'codex' }` → four selects, test on `codex`, the others on `global`.
 */
function sprintEnginesHtml(s) {
  const choices = Array.isArray(s && s.engineChoices) ? s.engineChoices : [];
  if (!choices.length) return '';
  const name = String(s.name || ''), engines = s.engines || {};
  return '<div class="ck-sp-eng"><div class="ck-sp-eng-h"><b>Engines</b> <span class="dim">· “Settings: …” = the engine of ⚙ Settings; a pick here is for this sprint only</span></div>' +
    '<div class="ck-sp-eng-g">' + choices.map((c) => {
    // no pick of the sprint: the first option, the `global` value of engineChoices() (the server's ENGINE_GLOBAL)
    const opts = c.options || [];
    const cur = opts.some((o) => o.value === engines[c.step]) ? engines[c.step] : (opts[0] && opts[0].value);
    // a step that the sprint sets (not global) gets the accent, so the sprint's own picks stand out
    const own = opts.length && cur !== opts[0].value;
    return '<label class="ck-sp-eng-i' + (own ? ' own' : '') + '"><span class="ck-sp-eng-l">' + ctx.esc(String(c.label || c.step)) + '</span>' +
      '<select class="mini" data-sprint-engine="' + ctx.escA(c.step) + '" data-sprint="' + ctx.escA(name) + '" aria-label="' +
      ctx.escA(String(c.label || c.step) + ' engine for sprint ' + name) + '">' +
      (c.options || []).map((o) => '<option value="' + ctx.escA(o.value) + '"' + (o.value === cur ? ' selected' : '') + '>' + ctx.esc(String(o.label || o.value)) + '</option>').join('') +
      '</select></label>';
  }).join('') + '</div></div>';
}
/**
 * Gives the parts of the sync state of the live long sprint `s` (`s.sync` of GET /api/ledger: one entry per pipeline
 * repo, syncOf() of ./sprint-merge.mjs), or null when `s` has no `sync`: the repos that merge now (`running`), that lack
 * base commits (`behind`), that are not checked yet (`unknown`), and that are still behind after a conflict or a stop
 * (`problems`). `calm` is true when none merges, none is behind and none has a problem.
 */
function sprintSyncParts(s) {
  const repos = Array.isArray(s && s.sync) ? s.sync : [];
  if (!repos.length) return null;
  const bases = [...new Set(repos.map((r) => r.base).filter(Boolean))];
  const running = repos.filter((r) => r.running);
  const behind = repos.filter((r) => r.behind > 0);
  const unknown = repos.filter((r) => r.behind == null);
  const problems = sprintSyncProblems(repos);
  return { repos, baseText: bases.join(' / ') || 'the base branch', running, behind, unknown, problems,
    calm: !running.length && !behind.length && !problems.length };
}
/**
 * Gives the footer note of the sync state of the live long sprint `s` at `now` (ms), for the deadline line of its card:
 * ` · up to date with <base> (<time>)`, ` · <base>: not checked yet`, or '' when the sprint has no `sync` or its sync
 * line shows (sprintSyncHtml()). Plain text: the caller escapes it.
 * Example: every repo 0 behind, checked 09:40 → " · up to date with develop (09:40)".
 */
function sprintSyncNote(s, now = Date.now()) {
  const x = sprintSyncParts(s);
  if (!x || !x.calm) return '';
  if (x.unknown.length) return ' · ' + x.baseText + ': not checked yet';
  const checked = x.repos.map((r) => Date.parse(r.checkedAt)).filter(Number.isFinite);
  return ' · up to date with ' + x.baseText + (checked.length ? ' (' + ckWhen(Math.min(...checked), now) + ')' : '');
}
/**
 * Gives the HTML of the sync line of the live long sprint `s` (sprintSyncParts()) at `now` (ms), or '' when `s` has no
 * `sync` or its state is calm (up to date or not checked yet: sprintSyncNote() puts that into the footer). The line says
 * which repos lack commits of the base branch (with the count) or names a running merge, and names the last conflict or
 * stop of a repo that is still behind. Its button (data-sprint-act="merge") starts the merge now (POST
 * /api/sprint/merge), also when the daily merge already ran; it is off while a merge runs.
 * Example: web 3 behind develop → "Not up to date: sprint/demo lacks 3 commits of develop in acme-web." + "Merge develop now".
 */
function sprintSyncHtml(s, now = Date.now()) {
  const x = sprintSyncParts(s);
  if (!x || x.calm) return '';
  const { repos, baseText, running, behind, problems } = x;
  const name = String(s.name || ''), branch = 'sprint/' + name;
  const many = repos.length > 1;
  const pl = (n) => n + ' commit' + (n === 1 ? '' : 's');
  const btn = (label, cls, off) => '<button class="' + cls + '" data-sprint-act="merge" data-sprint="' + ctx.escA(name) + '"' +
    (off ? ' disabled' : '') + ' title="Merge origin/' + ctx.escA(baseText) + ' into ' + ctx.escA(branch) + ' in each repo now, also when the daily merge ran today">' + label + '</button>';
  let cls = 'dim', text;
  if (running.length) {
    text = icon('refresh') + 'Merging ' + ctx.esc(baseText) + ' into ' + ctx.esc(branch) + (many ? ' in ' + ctx.esc(running.map((r) => r.project).join(', ')) : '') + '…';
  } else if (behind.length) {
    cls = 'warn';
    text = icon('warn') + '<b>Not up to date:</b> ' + ctx.esc(branch) + ' lacks ' +
      behind.map((r) => ctx.esc(pl(r.behind) + ' of ' + r.base) + (many ? ' in ' + ctx.esc(r.project) : '')).join(', ') + '.';
  } else {
    // only a problem of a repo that is not checked yet is left: the problem lines below say it
    text = 'Not checked yet if ' + ctx.esc(branch) + ' has all of ' + ctx.esc(baseText) + '.';
  }
  const button = running.length ? btn('Merging…', 'mini', true) : btn('Merge ' + ctx.esc(baseText) + ' now', behind.length ? 'mini primary' : 'mini', false);
  return '<div class="ck-sp-sync ' + cls + '"><span class="ck-sp-sync-t">' + text + '</span>' + button + '</div>' +
    problems.map((r) => '<div class="ck-sp-sync-bad bad">' + (many ? ctx.esc(r.project) + ': ' : '') +
      ctx.esc(r.result === 'conflicts' ? 'the last merge had a conflict in ' + (r.files || []).join(', ') + ': run /merge-parent ' + r.base + ' in the sprint worktree'
        : 'the last merge stopped: ' + (r.reason || 'no reason saved')) + '</div>').join('');
}
/**
 * Gives the HTML of the "Sprints" box for the `sprints` items of GET /api/ledger (docs/plans-dashboard.md, "Sprints")
 * at `now` (ms), or '' when no sprint is active or proposed and no plan names a sprint that is not active. The cards are
 * grouped by state (active, paused, merging: an ended sprint whose merge-back is not done, proposed, then the warning cards); with more than one card, the heading counts them
 * and each group has its own heading. Each active, paused or proposed sprint is one open card (no fold): its head holds
 * its name (a click copies it, data-sprint-name), status, priority, time left, ✎ Edit and ⋯ (End); its goal; the
 * filter pills of its sections (ctx.ckSprintTab) with the done count and a progress line; the time line of its checkpoints;
 * the "Next" card (sprintNextHtml() with `cond`, the conductor); the table of the tickets in the sprint's order
 * (sprintRowHtml(); the pill filter shows the tickets of one CK_TK_BUCKETS key); the go plans of `go` (the conductor's go list) that it holds; its errors;
 * in the footer the holds and cut rule, the deadline (with "sprint/<name>" for a sprint with a branch, "on the base branch" for a live one with no branch), the engine row (sprintEnginesHtml()) and the merge setting (autoMergeHtml()); and after the
 * footer one red line per PO review request with an error (reviewLinesHtml()). Ended sprints are in sprintHistoryHtml(); an ended sprint
 * that a plan still names gets a warning card here, with a closed fold (ckFolds key `sprint:<name>`) that shows its
 * table (sprintDetailHtml(), with no Next card). With `pick` (a sprint name; the sprint pill that is selected), only that
 * sprint gets its card and the warning cards stay; there is no count line and no group heading. The
 * plan links of a live card open the peek; the table in the fold of a warning card opens the full plan page. With the
 * search text `q` (not only spaces), `pick` does not apply: each live sprint with a matching ticket gets a card
 * with only the matching rows, and the warning cards, "Held by this sprint", the errors,
 * the warnings and the footer are left out. All text is escaped. It has no side effects.
 */
function sprintBoxHtml(list, now = Date.now(), go = [], cond = null, pick = null, q = '') {
  const search = !!String(q || '').trim();
  // a plan that names a missing or ended sprint is a warning too, also with no active or proposed sprint
  const card = (s) => s.status === 'active' || s.status === 'paused' || s.status === 'merging' || s.status === 'proposed';
  if (!Array.isArray(list) || !list.some((s) => card(s) || (s.others || []).length)) return '';
  const btn = (act, name, label, cls = 'mini') => '<button class="' + cls + '" data-sprint-act="' + act + '" data-sprint="' + ctx.escA(name) + '">' + label + '</button>';
  // the name of a card with its state dot; a click copies the name (bindSprintBox())
  const nameHtml = (name, dot) => '<span class="ck-sp-name" role="button" tabindex="0" data-sprint-name="' + ctx.escA(name) + '" title="Click to copy the sprint name">' +
    '<i class="ck-sdot ' + dot + '" aria-hidden="true"></i><span class="ck-sp-nm">' + ctx.esc(name) + '</span></span>';
  // a plan that names a proposed sprint waits for its Confirm; a plan that names a missing or ended sprint is a warning
  const warn = (s) => {
    const wait = s.status === 'proposed';
    // under a proposed sprint, a plan that already shows under its ticket is not listed again
    const shown = new Set((s.tickets || []).flatMap((t) => (t.plans || []).map((p) => p.project + '/' + p.slug)));
    const o = (s.others || []).filter((x) => !wait || !shown.has(x.project + '/' + x.slug));
    if (!o.length) return '';
    return (wait ? '<div class="ck-other-h"><b>Waiting for Confirm (' + o.length + ')</b> <span class="dim">these plans name this sprint but no ticket of it; they can launch after Confirm</span></div>' : '') +
      o.map((x) => '<div class="ck-row ck-other' + (wait ? ' ck-wait' : '') + '">' + ctx.projPill(x.project) + '<a href="#" data-sopen="' + ctx.escA(x.project + '/' + x.slug) + '">' +
        ctx.esc(x.title || x.slug) + '</a>' + (wait ? '' : ' <span class="dim">' + ctx.esc(s.status === 'missing' ? 'names sprint ' + (s.name || '') + ', which has no file: the plan gets no sprint priority. Fix its Sprint line.'
          : 'names the ' + (s.status || 'inactive') + ' sprint ' + (s.name || '') + ': the plan gets no sprint priority. Move it to an active sprint or remove its Sprint line.') + '</span>') + '</div>').join('');
  };
  // the cards by state, in this order; each group keeps the order of `list` (priority, then name)
  const groups = { active: [], paused: [], merging: [], proposed: [], fix: [] };
  for (const s of list) {
    const name = String(s.name || '');
    let h = '';
    if (s.status === 'missing' || !card(s)) {
      if (!search && (s.status === 'missing' || (s.others || []).length)) {
        h += '<div class="ck-box ck-sprint ck-sp-fix"><div class="ck-sp-head">' + nameHtml(name, 'bad') + ' ' +
          '<span class="chip' + (s.status === 'missing' ? ' bad' : '') + '">' + ctx.esc(s.status === 'missing' ? 'missing' : String(s.status || 'no status')) + '</span></div>' + warn(s) +
          // an ended sprint keeps its tickets: the fold shows its table, with Copy image and Copy text
          ((s.tickets || []).length ? '<details class="ck-sp-more" data-ckfold="' + ctx.escA('sprint:' + name) + '"' + ctx.ckOpenAttr('sprint:' + name, false) + '><summary>Show the sprint (' +
            s.tickets.length + ' ticket' + (s.tickets.length > 1 ? 's' : '') + ')</summary>' + sprintDetailHtml(s, now, -1, '') + '</details>' : '') + '</div>';
        groups.fix.push(h);
      }
      continue;
    }
    // a selected pill shows only its own sprint; a search shows each sprint with a matching ticket
    if (search ? !(s.tickets || []).some((t) => sprintTicketHit(t, q)) : pick != null && name !== pick) continue;
    const f = sprintFacts(s, now), merging = s.status === 'merging';
    const errs = s.errors || [];
    const left = merging || !Number.isFinite(s.deadline) ? '' : s.deadline > now ? ckSpan(s.deadline - now) + ' left' : 'deadline passed';
    // the Next of the sprint: the Next card on top of the table
    const nx = s.status === 'active' || s.status === 'paused' || merging ? sprintNext(s, now, cond) : null;
    // one card per sprint, always open; a click on the name copies it
    h += '<div class="ck-box ck-sprint ck-spf"><div class="ck-sp-top">' +
      '<div class="ck-sp-head">' + nameHtml(name, s.status === 'active' ? 'ok' : 'warn') +
      '<span class="' + (s.status === 'active' ? 'chip ok' : 'chip warn') + '">' + ctx.esc(s.status) + '</span>' +
      '<span class="ck-sp-meta">priority ' + ctx.esc(String(s.priority ?? '?')) + (left ? ' · ' + ctx.esc(left) : '') + '</span>' +
      (merging ? '' : f.missed.length ? '<span class="ck-sp-meta bad">' + ctx.esc(f.missed.map((c) => cpName(c)).join(', ')) + ' missed</span>'
        : f.soon ? '<span class="ck-sp-meta ck-soon">' + ctx.esc(cpName(f.next)) + ' due in ' + ctx.esc(ckSpan(f.next.at - now)) + '</span>' : '') +
      '<span class="ck-sp"></span>' +
      // Pause holds the sprint's plans and the conductor's work on it; Resume makes it active again (POST /api/sprint/status)
      (s.status === 'active' ? btn('paused', name, icon('pause') + 'Pause') : s.status === 'paused' ? btn('active', name, icon('play') + 'Resume', 'mini primary') : '') +
      btn('open', name, icon('edit') + 'Edit') +
      '<details class="ck-menu"><summary class="mini" title="More actions" aria-label="More actions for sprint ' + ctx.escA(name) + '">' + icon('more', 'solo') + '</summary>' +
      '<div class="ck-menu-pop">' + (s.status === 'proposed' ? btn('discard', name, 'Discard proposal…', 'mini ck-danger')
        : merging ? '<button class="mini" data-sprint-force="' + ctx.escA(name) + '" title="Open the next merge-back PR even when the full suite of sprint/' +
          ctx.escA(name) + ' is red or has not run.">' + icon('warn') + 'Force merge-back…</button>'
        : btn('ended', name, 'End sprint…', 'mini ck-danger')) + '</div></details></div></div>';
    // the Next card on top; its ticket's row is marked in the table, one row per ticket in the sprint's order
    if (search) {
      h += sprintDetailHtml(s, now, -1, '', q, true) + '</div>';
      groups[s.status].push(h);
      continue;
    }
    // a live long sprint: is sprint/<name> behind its base, with "Merge <base> now"
    h += sprintSyncHtml(s, now);
    h += sprintDetailHtml(s, now, nx && nx.i >= 0 ? nx.i : -1, sprintNextHtml(s, now, cond), '', true);
    // the go plans of dash launch that this sprint holds (the reason text of sprintHold() names the sprint)
    const held = (go || []).filter((g) => g.held && String(g.held).includes('sprint ' + name + ' '));
    if (held.length) {
      h += '<details class="ck-sp-held"><summary>Held by this sprint (' + held.length + ' plan' + (held.length > 1 ? 's' : '') + ')</summary><ul>' +
        held.map((g) => '<li>' + ctx.projPill(g.project) + '<a href="#" data-sopen="' + ctx.escA(g.project + '/' + g.slug) + '">' + ctx.esc(g.slug) + '</a> <span class="dim">' + ctx.esc(g.held) + '</span></li>').join('') +
        '</ul></details>';
    }
    h += errs.map((e) => '<div class="bad">' + ctx.esc(e) + '</div>').join('');
    h += warn(s);
    h += '<div class="ck-sp-foot">' + ((s.holds || []).length || s.cut
      ? '<details><summary>' + ((s.holds || []).length ? 'Holds (' + s.holds.length + ')' + (s.cut ? ' and cut rule' : '') : 'Cut rule') + '</summary>' +
        ((s.holds || []).length ? '<ul>' + s.holds.map((x) => '<li>' + ctx.esc(x) + '</li>').join('') + '</ul>' : '') +
        (s.cut ? '<div><b>Cut rule:</b> ' + ctx.esc(s.cut) + '</div>' : '') + '</details>'
      : '<span></span>') +
      '<span class="ck-sp-dl">deadline ' + ctx.esc(String(s.deadlineText || '?')) + ' · everything else ' + (s.everythingElse === 'runs' ? 'runs' : 'waits') +
        (s.kind === 'long' ? ' · ' + ctx.esc('sprint/' + name + sprintSyncNote(s, now)) : s.status !== 'proposed' ? ' · on the base branch' : '') +
        // the sprint issue on GitHub (docs/plans-dashboard.md, "The sprint issue"), and its last error
        (s.issue && s.issue.url ? ' · <a href="' + ctx.escA(s.issue.url) + '" target="_blank" rel="noopener">issue #' + ctx.esc(String(s.issue.number || '')) + '</a>' : '') +
        (s.issue && s.issue.error ? ' · <span class="bad">issue: ' + ctx.esc(s.issue.error) + '</span>' : '') +
        (s.label && s.label.error ? ' · <span class="bad">label: ' + ctx.esc(s.label.error) + '</span>' : '') + '</span>' + (merging ? '' : sprintEnginesHtml(s) + autoMergeHtml(s, ctx)) + '</div>' +
      // the PO review requests that failed or are not confirmed (docs/plans-dashboard.md, "PO review handoff")
      reviewLinesHtml(s.reviews) + '</div>';
    groups[s.status].push(h);
  }
  const heads = [['active', 'Active'], ['paused', 'Paused'], ['merging', 'Merging back'], ['proposed', 'Proposed'], ['fix', 'Plans that name no live sprint']].filter(([k]) => groups[k].length);
  if (search && !heads.length) return '';
  const many = (search || pick == null) && heads.reduce((n, [k]) => n + groups[k].length, 0) > 1;
  // with more than one card: one count line on top, and a heading over each state
  return '<div class="ck-sprints" id="ckSprints"><h3 class="ck-vh">Sprints' +
    (many ? ' <span class="ck-sp-count dim">' + ctx.esc(heads.map(([k, label]) => groups[k].length + ' ' + label.toLowerCase()).join(' · ')) + '</span>' : '') + '</h3>' +
    heads.map(([k, label]) => (many ? '<div class="ck-sp-grp">' + ctx.esc(label) + ' <span class="dim">(' + groups[k].length + ')</span></div>' : '') + groups[k].join('')).join('') + '</div>';
}
/**
 * Gives the HTML of the folded "Sprint history" box for the ended items of `list` (GET /api/ledger `sprints`) at
 * `now` (ms), or '' with no ended sprint. Each sprint is one closed fold (ckFolds key `hist:<name>`). Its summary has
 * the name, the result chip ("done on time", "deadline missed" or "ended with <n> open"), the start and end time with
 * the span between them (only the end when the start is not known), ✎ Edit, Force merge-back… for a long sprint
 * (data-sprint-force: the next merge-back PR opens past the full suite hold), and one line of numbers from its `report`
 * (sprintReport() of the server): tickets done, plans, PRs merged, run time, tokens and cost (a number that is not
 * known is left out). The fold shows the result of each checkpoint, the 3 tickets with the most tokens, and the sprint
 * table (sprintDetailHtml(), with no Next card; its plan links open the peek). It has no `also in` chips: an ended
 * sprint shares no ticket. With the search text `q` (not only spaces), it shows only the ended sprints with a matching
 * ticket, with only the matching rows, and the box and each fold are open (their fold state is not saved). All text is escaped.
 */
function sprintHistoryHtml(list, now = Date.now(), q = '') {
  const search = !!String(q || '').trim();
  const ended = (Array.isArray(list) ? list : []).filter((s) => s.status === 'ended' && (!search || (s.tickets || []).some((t) => sprintTicketHit(t, q))));
  if (!ended.length) return '';
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // a search opens the folds and does not save their state (no data-ckfold)
  const fold = (cls, key) => '<details class="' + cls + '"' + (search ? ' open' : ' data-ckfold="' + ctx.escA(key) + '"' + ctx.ckOpenAttr(key, false)) + '>';
  return fold('ck-box ck-hist', 'hist') + '<summary><b>Sprint history</b> <span class="dim">(' + ended.length + ')</span></summary>' +
    ended.map((s) => {
      const name = String(s.name || ''), f = sprintFacts(s, now), r = s.report || {};
      const dl = (s.checkpoints || []).find((c) => String(c.id || '').startsWith('deadline '));
      const open = f.total - f.done;
      const [cls, result] = dl && dl.missed ? ['bad', 'deadline missed'] : open ? ['warn', 'ended with ' + open + ' open'] : ['ok', dl && dl.reached ? 'done on time' : 'done'];
      const start = Date.parse(r.startedAt || ''), end = Date.parse(s.endedAt || '');
      const when = Number.isFinite(end) ? (Number.isFinite(start) && start <= end
        ? ckWhen(start, now) + ' → ' + ckWhen(end, now) + ' · ' + ckSpan(end - start) : 'ended ' + ckWhen(end, now)) : '';
      const nums = [f.done + '/' + f.total + ' tickets done', r.plans ? pl(r.plans, 'plan', 'plans') : '', r.merged ? pl(r.merged, 'PR', 'PRs') + ' merged' : '',
        r.minutes != null ? ctx.insMin(r.minutes) + ' of runs' : '', r.tokens != null ? ctx.insTok(r.tokens) + ' tokens' : '', r.cost != null ? ctx.insUsd(r.cost) : ''].filter(Boolean);
      const cps = (s.checkpoints || []).map((c) => {
        if (String(c.id || '').startsWith('deadline ')) return c.reached ? 'deadline reached' : c.missed ? 'deadline missed' : 'ended before the deadline';
        return cpName(c) + (c.reached ? ' ✓' + (c.reachedAt ? ' ' + ckWhen(c.reachedAt, now) : '') : c.missed ? ' missed' : ' not reached');
      });
      // a long ref (owner/repo#530) shows its number only; the table under it has the whole ref
      const top = (r.top || []).map((t) => String(t.ref).slice(String(t.ref).includes('/') ? String(t.ref).lastIndexOf('#') : 0) + (t.label ? ' ' + t.label : '') + ' (' + ctx.insTok(t.tokens) + ' tokens' + (t.cost != null ? ' · ' + ctx.insUsd(t.cost) : '') + ')');
      return fold('ck-hrow ck-sprint', 'hist:' + name) + '<summary>' +
        '<span class="ck-hhead"><b class="ck-sp-name">' + ctx.esc(name) + '</b> <span class="chip ' + cls + '">' + ctx.esc(result) + '</span>' +
        (when ? ' <span class="dim">' + ctx.esc(when) + '</span>' : '') +
        '<button class="mini" data-sprint-act="open" data-sprint="' + ctx.escA(name) + '">' + icon('edit') + 'Edit</button>' +
        // a long sprint merges back through PRs: the owner can force the next PR past the full suite hold
        (s.kind === 'long' ? '<button class="mini" data-sprint-force="' + ctx.escA(name) + '" title="Open the next merge-back PR even when the full suite of sprint/' +
          ctx.escA(name) + ' is red or has not run.">' + icon('warn') + 'Force merge-back…</button>' : '') + '</span>' +
        '<span class="ck-hnums">' + ctx.esc(nums.join(' · ')) + '</span></summary>' +
        (cps.length ? '<div class="ck-hline"><b>Checkpoints:</b> ' + ctx.esc(cps.join(' · ')) + '</div>' : '') +
        (top.length ? '<div class="ck-hline"><b>Most tokens:</b> ' + ctx.esc(top.join(' · ')) + '</div>' : '') +
        // an ended sprint shares no ticket: its table has no `also in` chips
        sprintDetailHtml({ ...s, tickets: (s.tickets || []).map((t) => ({ ...t, alsoIn: [] })) }, now, -1, '', q, true) + '</details>';
    }).join('') + '</details>';
}
/**
 * Binds the Confirm, Pause, Resume, End, ✎ Edit and "Turn on the conductor" buttons and the filter pills of the sprints of `group` in
 * `body`, after each paint of the checklist.
 */

export { sprintSyncHtml, sprintSyncNote, sprintGoalHtml, sprintCountsHtml, sprintRowFacts, sprintStatus, ckSpan, ckWhen, sprintFacts, cpName, sprintNext, ckPillsHtml, sprintConfirmHtml, sprintBoxHtml, sprintHistoryHtml, sprintTicketHit, sprintPeekKeys, ckMatchCount };
