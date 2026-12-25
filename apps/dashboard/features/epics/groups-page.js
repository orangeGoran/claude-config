// The Groups page (/groups): the epics, the slots, sprints and blocked plans of each group, and the merge list of the PRs
// that wait for the owner. It only shows GET /api/all-groups: it sends no other request (docs/plans-dashboard.md, "The Groups page").
import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';
import { scopeHas } from '../../page/js/shell/scope.js';
import { routerState } from '../../page/js/shell/router.js';
import { STATE_WORDS, MOVE_WORDS, ago, lastRead, countsText } from './epics-words.js';

/** The wait from an answer to the next question. The page shows runs, and each question can cost the server a state build. */
const RELOAD_MS = 15000;
/** A request with no answer after this time is a failed load, so the reload goes on. */
const ANSWER_MS = 60000;
const STATE_CHIP = { done: ' ok', running: ' live', owner: ' warn' };

const escA = (x) => esc(x).replace(/"/g, '&quot;');
const count = (n, one, many) => String(n) + ' ' + (n === 1 ? one : many);
const dot = (parts) => parts.filter(Boolean).join(' <span class="dim">·</span> ');
const badLine = (text) => '<div class="bad">' + esc(text) + '</div>';
/** Gives a plan name without its time stamp: `20261223-101500-export-mail` → `export-mail`. */
const shortSlug = (slug) => slug.replace(/^\d{8}-\d{6}-/, '');
/** Gives the repo part of a GitHub issues or PR URL in lower case, or '': `https://github.com/Example/Web/pull/9` → `https://github.com/example/web`. */
const repoUrl = (url) => (/^https:\/\/[^/]+\/[^/]+\/[^/]+(?=\/)/.exec(url || '') || [''])[0].toLowerCase();
/** Gives a link that opens the item `project`/`slug` in the dashboard. `k` is its focus key; `html` is escaped by the caller. */
const openLink = (project, slug, k, html, title = '') => {
  const key = project + '/' + slug;
  return '<a href="/dashboard?sel=' + escA(encodeURIComponent(key)) + '" data-open="' + escA(key) + '" data-k="' + escA(k) + '"'
    + (title ? ' title="' + escA(title) + '"' : '') + '>' + html + '</a>';
};
/** Gives a link to GitHub, or only the text when `url` is not an https URL. `html` is escaped by the caller. */
const hubLink = (url, k, html) => (/^https:\/\//.test(url || '')
  ? '<a href="' + escA(url) + '" target="_blank" rel="noopener" data-k="' + escA(k) + '">' + html + icon('external', 'after') + '</a>' : html);

/** Gives a fold with the key `k`. The owner's last click on it (`openFolds`) wins over `open`. */
const fold = (k, open, openFolds, summary, body) => '<details class="gp-fold" data-fold="' + escA(k) + '"'
  + ((openFolds.has(k) ? openFolds.get(k) : open) ? ' open' : '') + '><summary data-k="' + escA('fold ' + k) + '">' + summary + '</summary>' + body + '</details>';

/** Gives the row of one ticket: its state, title, reason and note, and a link for each of its plans. */
const ticketRow = (t) => '<div class="gp-row"><span class="chip' + (STATE_CHIP[t.state] || '') + '">' + esc(STATE_WORDS[t.state] || t.state) + '</span><div class="gp-main">'
  + dot([hubLink(t.url, 'ticket ' + t.key, esc(t.title)), t.reason && esc(t.reason), t.note && '<span class="dim">' + esc(t.note) + '</span>',
    ...t.plans.map((p) => openLink(p.project, p.slug, 'ticket ' + t.key + ' ' + p.project + '/' + p.slug, 'plan ' + esc(shortSlug(p.slug)), p.project + '/' + p.slug))])
  + '</div></div>';

/** Gives the fold of one epic. Its read error and its missing tickets are in the summary, so a closed fold never looks complete. */
function epicFold(e, now, openFolds) {
  const moved = e.moved ? 'last movement ' + ago(Date.parse(e.moved.at), now) + ': ' + MOVE_WORDS[e.moved.kind](e.moved) : 'no movement found';
  const summary = '<b>' + esc(e.title) + '</b> ' + dot(['<span class="dim">' + esc(e.groups.join(', ')) + '</span>', esc(countsText(e.counts)), '<span class="dim">' + esc(moved) + '</span>'])
    + (e.error ? badLine('read failed: ' + e.error + ', ' + lastRead(e.at, now)) : '')
    + (e.missing ? badLine(count(e.missing, 'ticket', 'tickets') + ' cannot be read') : '');
  const open = e.tickets.some((t) => t.state !== 'done' && t.state !== 'dropped');
  return fold('epic ' + e.key, open, openFolds, summary, '<div class="ck-list">' + e.tickets.map(ticketRow).join('') + '</div>');
}

/** Gives the section Epics, with the read age and the read errors above the epics (the rules of epicsText()). */
function epicsHtml(d, { now, openFolds, inPick, groupIn }) {
  const reads = d.repos.map((r) => r.at).filter(Boolean);
  const mine = (x) => x.groups.some(groupIn);
  const epics = d.epics.filter(mine), loose = d.loose.filter(mine);
  const age = reads.length ? 'read ' + ago(Math.min(...reads), now) + (d.everyMs ? '' : ', refresh off')
    : d.everyMs ? 'not read yet: the dashboard that runs the watcher reads GitHub in the first minutes after its start' : 'off (DASH_EPICS_MS=0)';
  const problems = [
    ...d.repos.filter((r) => r.error).map((r) => r.repo + ': ' + r.error + ', ' + lastRead(r.at, now)),
    ...d.prErrors.filter((p) => inPick(p.project)).map((p) => 'the PRs of ' + p.project + ' are not known: ' + p.error),
    ...(d.unread.length ? [count(d.unread.length, 'parent issue is', 'parent issues are') + ' not read yet or not readable'] : []),
    ...d.unread.filter((u) => u.error).map((u) => u.key + ' ' + u.title + ': ' + u.error + ', ' + lastRead(u.at, now)),
  ];
  return '<div class="gp-sec"><h2>Epics <span class="dim">' + esc(age) + '</span></h2>' + problems.map(badLine).join('')
    + epics.map((e) => epicFold(e, now, openFolds)).join('')
    + (reads.length && !epics.length ? '<div class="dim">No epics.</div>' : '')
    + (loose.length ? fold('loose', false, openFolds, esc(count(loose.length, 'open ticket has no epic', 'open tickets have no epic')), '<div class="ck-list">' + loose.map(ticketRow).join('') + '</div>') : '')
    + '</div>';
}

/** Gives the box of one group: its slots, its sprints, and its running and blocked plans in the pick. */
function groupBox(g, { scope, inPick, projPill }) {
  const running = g.running.filter((p) => inPick(p.project)), blocked = g.blocked.filter((p) => inPick(p.project));
  const one = scope && !scope.startsWith('group:') ? count(running.length, 'run', 'runs') + ' in ' + scope : '';
  const slots = g.owned === null ? count(g.used, 'run', 'runs') : g.used + ' of ' + g.owned + ' slots in use';
  const plan = (word, p) => '<div class="gp-row"><span class="gp-word">' + word + '</span>' + projPill(p.project) + '<div class="gp-main">'
    + dot([openLink(p.project, p.slug, word + ' ' + p.project + '/' + p.slug, esc(p.title)), p.reason && esc(p.reason)]) + '</div></div>';
  const sprints = g.sprintError ? '<div class="bad">The sprints cannot be read.</div>'
    : g.sprints.map((s) => '<div class="gp-row"><span class="gp-word">Sprint</span><div class="gp-main">'
      + dot([esc(s.name), esc(s.ticketsDone + ' of ' + count(s.ticketsTotal, 'ticket', 'tickets') + ' done'), esc(s.status || ''), s.deadlineText && 'deadline ' + esc(s.deadlineText)]) + '</div></div>').join('');
  return '<div class="ck-box"><h3>' + esc(g.group || 'No group') + ' <span class="dim">' + esc([slots, one].filter(Boolean).join(' · ')) + '</span></h3>'
    + '<div class="ck-list">' + sprints + running.map((p) => plan('Running:', p)).join('') + blocked.map((p) => plan('Blocked:', p)).join('') + '</div></div>';
}

/** Gives one row of the merge list. `n` is its number in the whole list, so a project pick does not change it. */
function mergeRow(m, n, now, projPill) {
  const text = 'PR #' + esc(String(m.pr.number)) + ' ' + esc(m.title), k = 'merge ' + m.pr.url;
  const made = Date.parse(m.pr.createdAt || '');
  return '<div class="gp-row"><span class="gp-num">' + String(n) + '.</span>' + projPill(m.project) + '<div class="gp-main">' + dot([
    m.slug ? openLink(m.project, m.slug, k, text) : hubLink(m.pr.url, k, text),
    m.waiting.length && esc(count(m.waiting.length, 'plan waits for it', 'plans wait for it') + ': ' + m.waiting.map((w) => w.title).join(', ')),
    m.before && esc('before PR #' + m.before.number + ' of ' + m.before.project),
    made && '<span class="dim">open since ' + esc(ago(made, now).replace(/ ago$/, '')) + '</span>']) + '</div></div>';
}

/**
 * Gives the HTML of the Groups page from the answer `d` of GET /api/all-groups. `scope` is the project pick, `projects` the
 * /api/state list, `projPill(name)` the HTML of a project pill, and `openFolds` a Map fold key → open, of the owner's clicks.
 * A pick hides the other groups, PRs and plans. It keeps the row numbers, the waiting counts and the slots of a group.
 * Example: `scope: 'group:beta'` → the epics, the box and the PRs of `beta`; its PR in place 2 still shows `2.`.
 */
export function groupsHtml(d, { scope = '', projects = [], now = Date.now(), projPill, openFolds = new Map() }) {
  const inPick = (project) => scopeHas(scope, project, projects);
  const groupIn = (group) => !scope || projects.some((p) => (p.group || '') === group && inPick(p.name));
  const o = { scope, now, openFolds, projPill, inPick, groupIn };
  const used = d.groups.reduce((n, g) => n + g.used, 0);
  // a PR shows one time, with one project; a pick of another project with the same repo shows it too
  const ofRepo = (url) => { const r = repoUrl(url); return !!r && projects.some((p) => repoUrl(p.issuesUrl) === r && inPick(p.name)); };
  const merge = d.merge.map((m, i) => ({ m, n: i + 1 })).filter(({ m }) => inPick(m.project) || ofRepo(m.pr.url));
  return epicsHtml(d.epics, o)
    + '<div class="gp-sec"><h2>Groups' + (scope ? '' : ' <span class="dim">' + esc(used + ' of ' + d.maxRuns + ' slots') + '</span>') + '</h2>'
    + d.groups.filter((g) => groupIn(g.group)).map((g) => groupBox(g, o)).join('') + '</div>'
    + '<div class="gp-sec"><h2>Merge list</h2>'
    + d.prErrors.filter((p) => inPick(p.project)).map((p) => badLine('the PRs of ' + p.project + ' are not known: ' + p.error)).join('')
    + (merge.length ? '<div class="ck-list">' + merge.map(({ m, n }) => mergeRow(m, n, now, projPill)).join('') + '</div>' : '<div class="dim">No PR waits for you.</div>')
    + '</div>';
}

let ctx, data = null, error = '', loading = false, timer = null, paintTimer = null, painted = null;
const openFolds = new Map();
const onPage = () => routerState.pageNow === 'groups';

/** Sets the page operations of the Groups page, and binds its clicks and the reload when the tab shows again. */
export function initGroupsPage(operations) {
  ctx = operations;
  ctx.byId('groups').addEventListener('click', (e) => {
    const link = e.target.closest('[data-open]');
    if (link) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // a new tab or window, as each link
      e.preventDefault();
      return ctx.openSession(link.dataset.open);
    }
    // the browser turns the fold after this click (also for Enter and Space)
    const box = e.target.closest('summary')?.closest('[data-fold]');
    if (box) openFolds.set(box.dataset.fold, !box.open);
  });
  document.addEventListener('visibilitychange', () => { if (onPage() && !document.hidden) loadGroups(); });
}

function nextTick() {
  clearTimeout(timer);
  timer = setTimeout(() => { if (onPage() && !document.hidden) loadGroups(); else nextTick(); }, RELOAD_MS);
}

/** Shows the last answer and asks for a new one, one request at a time. It asks again 15 s after the answer, while the page shows. */
export async function loadGroups() {
  renderGroups();
  if (loading) return;
  loading = true;
  clearTimeout(timer);
  try {
    const r = await fetch('/api/all-groups?stale=1', { signal: AbortSignal.timeout(ANSWER_MS) });
    // only a text that is no JSON gives null: a time-out or a lost connection while the body loads keeps its own error
    const body = await r.json().catch((e) => { if (e.name === 'SyntaxError') return null; throw e; });
    if (!r.ok || !body) throw new Error((body && body.error) || 'HTTP ' + r.status);
    data = body; error = '';
  } catch (e) {
    error = e.name === 'TimeoutError' ? 'no answer in ' + ANSWER_MS / 1000 + ' s' : e.message || String(e);
  } finally { loading = false; }
  nextTick();
  renderGroups();
}

/**
 * Paints the page when its HTML changed. It never paints over a text selection, and it keeps the scroll place and the focus.
 * The project pick needs the state list, so the answer waits for the first paint of the dashboard.
 */
export function renderGroups() {
  if (!onPage()) return;
  const el = ctx.byId('groups'), ready = data && ctx.firstPaint;
  clearTimeout(paintTimer);
  if (data && !ready) paintTimer = setTimeout(renderGroups, 200);
  const html = (error ? badLine('Cannot load the groups: ' + error) : '')
    + (ready ? groupsHtml(data, { scope: ctx.projScope, projects: ctx.state, now: Date.now(), projPill: ctx.projPill, openFolds })
      : error && !data ? '' : '<div class="dim">Loading the groups…</div>');
  if (html === painted || ctx.selectionIn(el)) return;
  const top = el.scrollTop, active = document.activeElement;
  const k = active && el.contains(active) ? active.dataset.k : null;
  el.innerHTML = painted = html;
  if (k) [...el.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k)?.focus({ preventScroll: true });
  el.scrollTop = top;
}
