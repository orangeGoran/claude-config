import { icon } from '../../page/js/icons.js';
let ctx;
export function initChecklistView(operations) { ctx = operations; }

// the folds of the checklist that the owner opened or closed, by their data-ckfold key: a refresh paints them the same way
const ckFolds = new Map();
/** Gives ' open' when the checklist fold `key` is open: the owner's last toggle in this tab, else `dflt`. */
const ckOpenAttr = (key, dflt) => ((ckFolds.has(key) ? ckFolds.get(key) : dflt) ? ' open' : '');
/** Gives the state word of the lead chat `l` (GET /api/ledger `conductor.leads`): closed, asks you, working or idle. */
const ckLeadState = (l) => (!l.live ? 'closed' : l.asks ? 'asks you' : l.busy ? 'working' : 'idle');
/** Gives the slot of the lead chat `l` (plan 3f D6); an answer of an older server has none: slot 1 (LEAD_SLUG). */
const ckLeadSlot = (l) => l.lead || ctx.LEAD_SLUG;
/**
 * Gives the HTML of the chat tabs above the chat beside the checklist: one tab for the conductor `K` (GET /api/ledger
 * `conductor`) and one per lead chat slot (plan 3f D6: `data-lead` the project, `data-slot` the slot, the label the
 * project and the slot), each with a dot for its state (red: asks you, blue: working, green: idle, grey: closed); a working
 * or asking tab also shows its state word, and a working dot pulses. The
 * tab of `ckChat` (`{ project, slug }`; null: the conductor) is the current one. Gives '' with no conductor field.
 * An idle or closed lead tab gets a ✕ (`data-hidelead`, `project/slot`) that hides it; a key of `hidden` hides its tab
 * while the lead is idle or closed and its tab is not the current one.
 */
function ckChatTabsHtml(K, ckChat, hidden = new Set()) {
  if (!K) return '';
  const dot = (st) => '<i class="ckdot ' + (st === 'asks you' ? 'asks' : st === 'working' ? 'busy' : st === 'idle' ? 'idle' : 'off') + '" aria-hidden="true"></i>';
  const tab = (lead, slot, label, st) => {
    const cur = lead ? !!ckChat && ckChat.project === lead && ckChat.slug === slot : !ckChat;
    return '<button class="cktab' + (cur ? ' cur' : '') + '" data-lead="' + ctx.escA(lead) + '"' + (lead ? ' data-slot="' + ctx.escA(slot) + '"' : '') +
      ' aria-pressed="' + cur + '" title="' + ctx.escA(st) + '">' + dot(st) + label +
      (st === 'working' || st === 'asks you' ? '<span class="cktab-st ' + (st === 'working' ? 'busy' : 'asks') + '">' + ctx.esc(st) + '</span>' : '') + '</button>';
  };
  const cst = K.asks ? 'asks you' : K.busy ? 'working' : K.live ? 'idle' : 'closed';
  return tab('', '', 'Conductor', cst) + (K.leads || []).map((l) => {
    const slot = ckLeadSlot(l), st = ckLeadState(l), key = l.project + '/' + slot, quiet = st === 'idle' || st === 'closed';
    const cur = !!ckChat && ckChat.project === l.project && ckChat.slug === slot;
    if (quiet && !cur && hidden.has(key)) return '';
    const name = l.project + ' ' + slot;
    return tab(l.project, slot, ctx.projPill(l.project) + ' ' + ctx.esc(slot), st) +
      (quiet ? '<button type="button" class="cktab-x" data-hidelead="' + ctx.escA(key) + '" aria-label="Hide the tab of ' + ctx.escA(name) +
        '" title="Hide this tab. It shows again when the lead works or asks you.">' + icon('x', 'solo') + '</button>' : '');
  }).join('');
}
/** Gives the keys of `hidden` (`project/slot`) without the leads of `K` that work or ask you: their tab shows again for good. */
function ckHiddenLeads(K, hidden) {
  const loud = new Set(((K && K.leads) || []).filter((l) => l.live && (l.busy || l.asks)).map((l) => l.project + '/' + ckLeadSlot(l)));
  return new Set([...hidden].filter((k) => !loud.has(k)));
}
/**
 * Gives the lines of the conductor's owner message `text` for the checklist. A message in one long paragraph (no line
 * break, more than CK_ASK_SHORT characters) gets a line break before each lettered item " (A) ", " (B) " …, so each
 * item starts its own line. Other text is kept as it is.
 */
const CK_ASK_SHORT = 280;
function ckAskLines(text) {
  const t = String(text || '').trim();
  const one = !t.includes('\n') && t.length > CK_ASK_SHORT ? t.replace(/ \(([A-Z])\) /g, '\n($1) ') : t;
  return one.split('\n').map((x) => x.trim()).filter(Boolean);
}
/**
 * Gives the HTML of the Answer card of the conductor's owner message `text` (since `since`, a HH:MM text) in "Needs you
 * now": an Answer badge, the title and the time on top. A short message shows whole. A long one shows its first line (at
 * most 200 characters) and folds the rest under "Show the whole message" (the fold `ask`, closed by default), so the
 * list below it stays in view. The foot has "Reply in chat" (data-ck-reply), which shows the conductor chat beside the
 * checklist and puts the cursor in its box; a narrow screen has no chat there, so it hides the button.
 */
function ckAskHtml(text, since) {
  const lines = ckAskLines(text);
  const top = '<div class="ck-ask-top"><span class="ck-badge warn">Answer</span><b>The conductor asks you</b>' +
    '<span class="ck-ask-at" title="since ' + ctx.escA(since) + ' · answer in the conductor chat">' + ctx.esc(since) + '</span></div>';
  const reply = '<button class="mini ck-wide" data-ck-reply="1">Reply in chat</button>';
  if (lines.join(' ').length <= CK_ASK_SHORT && lines.length <= 3)
    return '<div class="ck-ask">' + top + '<div class="ck-ask-sum">' + ctx.md(lines.join('\n'), true) + '</div><div class="ck-ask-foot"><span></span>' + reply + '</div></div>';
  const first = lines[0].length > 200 ? lines[0].slice(0, 199) + '…' : lines[0];
  return '<div class="ck-ask">' + top + '<div class="ck-ask-sum">' + ctx.inline(first) + '</div><div class="ck-ask-foot">' +
    '<details class="ck-ask-more" data-ckfold="ask"' + ckOpenAttr('ask', false) + '><summary>Show the whole message (' + lines.length + ' lines)</summary>' +
    ctx.md(lines.join('\n'), true) + '</details>' + reply + '</div></div>';
}
/**
 * Gives the HTML of the checklist for the GET /api/ledger answer `d`. `ckChat` is the lead chat slot that shows beside
 * the checklist, `{ project, slug }`, or null for the conductor chat.
 * The head holds the search box #ckq (ctx.ckSearch.q). With a query, the Sprint view shows (ckView does not change): every
 * live sprint and the ended sprints, only the tickets that match, a match count under the box, or a no-match line.
 * It changes nothing outside itself: mdState.issues is empty while it runs (a bare #41 is not linked to the open plan's repo)
 * and has its old value again when it returns.
 */
function checklistHtml(d, ckChat) {
  const keep = ctx.mdState.issues; ctx.mdState.issues = '';
  try {
    const hm = (at) => { const t = new Date(at); return isNaN(t) ? '--:--' : String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
    const C = d.chain || { tickets: [], untracked: [] };
    // the search text as typed (a space at the end stays in the box); a query of only spaces is no query
    const raw = String(ctx.ckSearch.q || ''), q = raw.trim();
    const hits = q ? ctx.ckMatchCount(d.sprints || [], q) : 0;
    let h = '<div class="ckv"><div class="ck-head"><h2>' + icon('checklist') + ctx.esc(d.group) + '</h2><div class="dim">' +
      (d.projects || []).map((p) => ctx.esc(p.name)).join(' · ') + ' — updates every 5 s</div>' +
      '<input id="ckq" class="ck-q" type="search" autocomplete="off" spellcheck="false" placeholder="Search the tickets of all sprints…  /" aria-label="Search the tickets of all sprints" value="' + ctx.escA(raw) + '">' +
      (q ? '<div class="ck-q-n">' + (hits === 1 ? '1 ticket matches' : hits + ' tickets match') + ' · Esc clears</div>' : '') + '</div>';
    // the plans that wait for the owner come first, each once (a plan can be in two tickets)
    const seen = new Set();
    const you = [...C.tickets.flatMap((t) => t.plans), ...C.untracked].filter((r) => {
      const k = r.project + '/' + r.slug;
      if (r.step !== 'needs-you' || r.archived || seen.has(k)) return false;
      seen.add(k); return true;
    });
    // the open pipeline tickets with needs-triage: a run could not tell which repo has the defect
    const T = d.triage || { items: [], errors: [] };
    const tItems = T.items || [], tErrors = T.errors || [];
    // the conductor's one open owner message comes first, then the lead chats that wait for a permission answer
    const K0 = d.conductor || {}, ask = K0.ask, leadAsks = (K0.leads || []).filter((l) => l.asks);
    // a sprint that the conductor proposed waits for the owner's Confirm (docs/plans-dashboard.md, "Sprints")
    const proposed = (d.sprints || []).filter((s) => s.status === 'proposed');
    // the sprint pills and the view tabs (ckView: now or sprint) start the checklist
    const now = Date.now();
    const youN = (ask ? 1 : 0) + leadAsks.length + you.length + tItems.length + proposed.length;
    const active = (d.sprints || []).filter((s) => s.status === 'active');
    // two views: Now and Sprint (the Sprint view also holds the goals and the questions, so it is always there)
    const views = ['now', 'sprint'];
    // a query shows the Sprint view; ckView keeps the owner's tab, so a clear brings it back
    const cur = q ? 'sprint' : views.includes(ctx.ckView) ? ctx.ckView : 'now';
    // the top row: one pill per live sprint (a click shows it in the Sprint view); the Now tab counts what needs you
    // the selected pill: the owner's last pick while that sprint is live, else the first pill (an active sprint first)
    const pills = ['active', 'paused', 'proposed'].flatMap((st) => (d.sprints || []).filter((s) => s.status === st)).map((s) => String(s.name || ''));
    const pick = pills.includes(ctx.ckSprintPick) ? ctx.ckSprintPick : pills[0] || null;
    h += sprintPillsHtml(d.sprints || [], now, pick || '') +
      '<div class="ck-pills ck-views" role="tablist" aria-label="Views of the checklist">' + [['now', 'Now'], ['sprint', 'Sprint']].map(([v, label]) =>
        '<button class="ck-pill' + (v === cur ? ' cur' : '') + (v === 'now' && youN ? ' hot' : '') + '" role="tab" aria-selected="' + (v === cur) + '" data-ckview="' + v + '">' + label +
        (v === 'now' && youN ? ' · ' + youN + ' need' + (youN === 1 ? 's' : '') + ' you' : '') + '</button>').join('') + '</div>';
    // the views: each part of the checklist is in one view; only the view of ckView shows (the others are hidden)
    const K = d.conductor;
    const top = h;
    h = '';
    if (youN || tErrors.length) {
      // "Needs you now" sorts its items by what the owner does: answer, confirm, merge, review a plan, triage;
      // the pills show one kind (ckYouTab) or all of them
      // the place of a plan in the active and proposed sprints: the Merge rows follow the sprint's ticket order
      const inSprint = new Map();
      (d.sprints || []).filter((s) => s.status === 'active' || s.status === 'paused' || s.status === 'proposed').forEach((s, si) => (s.tickets || []).forEach((t, ti) =>
        (t.plans || []).forEach((p) => { const k = p.project + '/' + p.slug; if (!inSprint.has(k)) inSprint.set(k, { name: s.name, n: ti + 1, rank: si * 1000 + ti }); })));
      const where = (r) => inSprint.get(r.project + '/' + r.slug);
      const yRow = (r, act) => {
        const sp = where(r);
        const tag = sp ? 'sprint ' + sp.name + ' · item ' + sp.n : r.sprint ? 'sprint ' + r.sprint : '';
        return '<div class="ck-yrow">' + ctx.projPill(r.project) +
          '<a class="ck-yt" href="#" data-sopen="' + ctx.escA(r.project + '/' + r.slug) + '" title="' + ctx.escA(r.title || r.slug) + '">' + ctx.inline(r.title || r.slug) + '</a>' +
          '<span class="ck-ytag">' + (tag ? '<span class="chip">' + ctx.esc(tag) + '</span>' : '') + '</span>' + act + '</div>';
      };
      const merge = you.filter((r) => r.pr && String(r.pr.state || '').toUpperCase() === 'OPEN');
      const review = you.filter((r) => !merge.includes(r));
      const rank = (r) => (where(r) ? where(r).rank : 1e9);
      merge.sort((a, b) => rank(a) - rank(b) || (+a.pr.number || 0) - (+b.pr.number || 0));
      const nAnswer = (ask ? 1 : 0) + leadAsks.length;
      const kinds = [['answer', 'Answer', nAnswer], ['confirm', 'Confirm', proposed.length], ['merge', 'Merge', merge.length],
        ['review', 'Review plan', review.length], ['triage', 'Triage', tItems.length]].filter((k) => k[2] || (k[0] === 'triage' && tErrors.length));
      const yTab = kinds.some((k) => k[0] === ctx.ckYouTab) ? ctx.ckYouTab : 'all';
      const shows = (k) => yTab === 'all' || yTab === k;
      // where the items come from: the sprints of the rows, and "backlog" for rows in no sprint
      const from = [...new Set([...proposed.map((s) => s.name), ...you.map((r) => (where(r) || {}).name || r.sprint || '')])];
      const scope = from.filter(Boolean).concat(from.includes('') ? ['backlog'] : []).join(' + ');
      const sec = (key, label, n, hint, body) => '<div class="ck-sec ck-ysec-' + key + '"><div class="ck-sec-h"><b>' + ctx.esc(label) + ' (' + n + ')</b>' +
        (hint ? '<span class="ck-sec-hint">' + ctx.esc(hint) + '</span>' : '') + '</div><div class="ck-list">' + body + '</div></div>';
      h += '<div class="ck-box ck-you" id="ckYou"><div class="ck-you-h"><h3>Needs you now <span class="ck-cnt">' + youN + '</span></h3>' +
        (scope ? '<span class="ck-you-scope">' + ctx.esc(scope) + '</span>' : '') + '</div>' +
        (kinds.length > 1 ? ctx.ckPillsHtml([['all', 'All', youN], ...kinds], yTab, 'data-ck-you-tab', '', '') : '');
      if (nAnswer && shows('answer')) {
        // breaks: the owner message keeps its lines (a git add line must not run into the text)
        h += (ask ? ckAskHtml(String(ask.text || ''), hm(ask.at)) : '') +
          leadAsks.map((l) => '<div class="ck-ask ck-lead-ask"><div class="ck-ask-top"><span class="ck-badge warn">Answer</span>' + ctx.projPill(l.project) +
            '<b>' + ctx.esc(l.project) + ' ' + ctx.esc(ckLeadSlot(l)) + ' asks you</b><button class="mini ck-wide" data-lead="' + ctx.escA(l.project) + '" data-slot="' + ctx.escA(ckLeadSlot(l)) + '">Open</button></div>' +
            // the first permission card of the slot: its command; Allow / Deny only when the server says the whole input shows
            ((l.waits || []).slice(0, 1).map((w) => '<div class="ck-lead-wait">' + (w.description ? '<div class="dim">' + ctx.esc(w.description) + '</div>' : '') +
              '<code>' + ctx.esc(w.tool) + (w.what ? ' ' + ctx.esc(w.what) : '') + '</code>' + (w.buttons ? '<div class="ck-lead-btns">' +
              ['Allow', 'Deny'].map((x) => '<button class="mini" data-ck-perm="' + (x === 'Allow' ? '1' : '0') + '" data-p="' + ctx.escA(l.project) + '" data-s="' + ctx.escA(ckLeadSlot(l)) +
                '" data-id="' + ctx.escA(w.id) + '">' + x + '</button>').join('') + '</div>' : '') + '</div>').join('')) + '</div>').join('');
      }
      if (proposed.length && shows('confirm')) {
        h += sec('confirm', 'Confirm', proposed.length, 'starts the sprint', proposed.map((s) => {
          const also = (s.tickets || []).filter((t) => (t.alsoIn || []).length).length;
          const errs = (s.errors || []).length;
          return '<div class="ck-yrow ck-sprint-ask"><span class="ck-yt">Sprint <b>' + ctx.esc(s.name) + '</b> waits for your confirm' +
            '<span class="dim">' + (s.deadlineText ? ' · deadline ' + ctx.esc(s.deadlineText) : '') +
            (s.kind === 'long' ? ' · long · ' + ctx.esc('sprint/' + (s.name || '')) : '') + (also ? ' · also in other sprints: ' + also + ' tickets' : '') + '</span>' +
            (errs ? ' <span class="bad">· ' + errs + (errs > 1 ? ' errors' : ' error') + ': fix the file first</span>' : '') + '</span>' +
            '<span class="ck-ybtns">' + (!errs ? '<button class="mini primary" data-sprint-act="active" data-sprint="' + ctx.escA(s.name) + '">Confirm</button>' : '') +
            '<button class="mini" data-sprint-act="open" data-sprint="' + ctx.escA(s.name) + '">' + icon('edit') + 'Edit</button>' +
            '<button class="mini" data-sprint-act="discard" data-sprint="' + ctx.escA(s.name) + '">Discard…</button></span>' +
            // what Confirm does, as on the Next card (sprintConfirmHtml() of the sprints feature)
            (!errs ? ctx.sprintConfirmHtml(s) : '') + '</div>';
        }).join(''));
      }
      if (merge.length && shows('merge')) {
        h += sec('merge', 'Merge', merge.length, 'sprint items first',
          merge.map((r) => yRow(r, r.pr.url ? '<a class="ck-pr" href="' + ctx.escA(r.pr.url) + '" target="_blank">PR #' + ctx.esc(String(r.pr.number)) + icon('external', 'after') + '</a>'
            : '<span class="ck-pr">PR #' + ctx.esc(String(r.pr.number)) + '</span>')).join(''));
      }
      if (review.length && shows('review')) {
        h += sec('review', 'Review a plan', review.length, 'open the plan to unblock it',
          review.map((r) => yRow(r, '<button class="mini ck-review" data-sopen="' + ctx.escA(r.project + '/' + r.slug) + '">Review</button>')).join(''));
      }
      if ((tItems.length || tErrors.length) && shows('triage')) {
        h += sec('triage', 'Triage', tItems.length, 'a run could not tell which repo has the defect',
          // an issue title is text from anyone who can open an issue: escaped, no links
          tItems.map((i) => '<div class="ck-yrow ck-triage">' + ctx.projPill(i.project) + '<span class="ck-yt">' + ctx.esc(i.title) + '</span><span class="ck-ytag"></span>' +
            '<a class="ck-pr" href="' + ctx.escA(i.url) + '" target="_blank">#' + ctx.esc(String(i.number)) + icon('external', 'after') + '</a></div>').join('') +
          tErrors.map((e) => '<div class="bad">' + ctx.esc('Cannot read the triage tickets of ' + e.project + ': ' + e.error) + '</div>').join('') +
          (T.full ? '<p class="hint">A repo has more triage tickets: only its newest 100 are shown.</p>' : ''));
      }
      h += '</div>';
    }
    if (!youN && !tErrors.length) h += '<div class="ck-box ck-calm">Nothing needs you now.</div>';
    h += ckNowSprintHtml(active, now, K || null);
    h += ctx.jumpCardHtml(d.contracts, ctx.ckJumpOff);
    const vNow = h;
    // the Sprint view: the sprint cards, the folded history of the ended sprints, and the folded goals
    // with a query: every live sprint (the pick does not apply), only the matching rows
    h = q ? ctx.sprintBoxHtml(d.sprints || [], now, (K && K.go) || [], K || null, null, q) + ctx.sprintHistoryHtml(d.sprints || [], now, q) +
      (hits ? '' : '<div class="ck-box ck-calm">No ticket matches “' + ctx.esc(q) + '”.</div>')
      : ctx.sprintBoxHtml(d.sprints || [], now, (K && K.go) || [], K || null, pick) + ctx.sprintHistoryHtml(d.sprints || [], now);
    const vSprint = h;
    h = '';
    // the reference part folds at the end of the Sprint view: the goals
    const L = d.ledger || {};
    const text = L.error ? '' : ctx.ledgerBody(L.text);
    h += '<details class="ck-box ck-fold" data-ckfold="goals"' + ckOpenAttr('goals', false) + '><summary><h3>Goals &amp; rules <button class="mini" id="ckEdit" title="Open ' + ctx.escA(L.path || 'ledger.md') +
      ' in VS Code (it is made when it is missing)">' + icon('edit') + 'Edit</button></h3></summary>' +
      (L.error ? '<div class="bad">' + ctx.esc(L.error) + '</div>'
        : text ? '<div class="ck-ledger">' + ctx.md(text) + '</div>'
        : '<div class="dim">Nothing written yet. ✎ Edit adds the goals and the rules (holds) of this group. Agents read them too.</div>') +
      (L.truncated ? '<p class="hint">The file is larger than 256 KB: only its start is shown.</p>' : '') + '</details>';
    const vw =(v, body) => '<div class="ck-view" data-ckv="' + v + '"' + (v === cur ? '' : ' hidden') + '>' + body + '</div>';
    return top + vw('now', vNow) + vw('sprint', vSprint + h) + '</div>';
  } finally { ctx.mdState.issues = keep; }
}
// the kind of item that "Needs you now" shows (answer, confirm, merge, review, triage or all), for the open page only

// the view of the checklist: now or sprint (saved per browser)

/**
 * Shows the view `v` (now or sprint) of the checklist in `body` with no new request: it saves the view, shows
 * its part, hides the others and marks its tab as the current one.
 */
function ckShowView(body, v) {
  if (!body.querySelector('.ck-view[data-ckv="' + v + '"]')) return;
  ctx.ckView = v;
  try { localStorage.setItem('dash-ck-view', v); } catch {}
  body.querySelectorAll('.ck-view').forEach((el) => { el.hidden = el.dataset.ckv !== v; });
  body.querySelectorAll('.ck-views [data-ckview]').forEach((b) => { b.classList.toggle('cur', b.dataset.ckview === v); b.setAttribute('aria-selected', String(b.dataset.ckview === v)); });
  body.scrollTop = 0;
}
// the sprint whose pill the owner clicked last (its fold opens in the Sprint view), for the open page only

/**
 * Gives the HTML of the sprint pills on top of the checklist for the `sprints` items of GET /api/ledger at `now` (ms):
 * one button per active, paused or proposed sprint, in that order (each group keeps the order of `list`). A pill holds a
 * state dot, the name, the state word, the done count with a small progress line, "<n> need you" (the plans of its
 * tickets in the needs-you step, each once; a proposed sprint: its Confirm), and a missed or due-soon checkpoint. The
 * pill of `cur` (a sprint name; the one the Sprint view shows) is the current one. A click (`data-ckspr`) selects it. Gives
 * '' with no such sprint. All text is escaped.
 */
function sprintPillsHtml(list, now, cur) {
  const live = (Array.isArray(list) ? list : []);
  const order = ['active', 'paused', 'proposed'].flatMap((st) => live.filter((s) => s.status === st));
  if (!order.length) return '';
  return '<div class="ck-strip ck-sppills" role="list" aria-label="Sprints">' + order.map((s) => {
    const name = String(s.name || ''), f = ctx.sprintFacts(s, now);
    const seen = new Set();
    (s.tickets || []).forEach((t) => (t.plans || []).forEach((p) => { if (p.step === 'needs-you' && !p.archived) seen.add(p.project + '/' + p.slug); }));
    const you = seen.size + (s.status === 'proposed' ? 1 : 0);
    const pc = (k) => (f.total ? ((k / f.total) * 100).toFixed(1) : '0');
    const tag = f.missed.length ? '<span class="ck-spp-tag bad">' + ctx.esc(ctx.cpName(f.missed[0])) + ' missed</span>'
      : f.soon ? '<span class="ck-spp-tag ck-soon">' + ctx.esc(ctx.cpName(f.next)) + ' in ' + ctx.esc(ctx.ckSpan(f.next.at - now)) + '</span>' : '';
    return '<button class="ck-spp' + (name === cur ? ' cur' : '') + '" role="listitem" data-ckspr="' + ctx.escA(name) + '" title="Show sprint ' + ctx.escA(name) + '">' +
      '<span class="ck-spp-h"><i class="ck-sdot ' + (s.status === 'active' ? 'ok' : 'warn') + '" aria-hidden="true"></i><b>' + ctx.esc(name) + '</b>' +
      '<span class="chip ' + (s.status === 'active' ? 'ok' : 'warn') + '">' + ctx.esc(s.status) + '</span></span>' +
      '<span class="ck-spp-l"><span class="ck-bar ck-bar-mini" aria-hidden="true"><i class="ck-bar-done" style="width:' + pc(f.done) + '%"></i>' +
      '<i class="ck-bar-go" style="left:' + pc(f.done) + '%;width:' + pc(f.going) + '%"></i></span>' +
      '<span>' + f.done + '/' + f.total + ' done</span>' +
      (you ? '<span class="ck-spp-tag hot">' + you + ' need' + (you === 1 ? 's' : '') + ' you</span>' : '') + tag + '</span></button>';
  }).join('') + '</div>';
}
/**
 * Shows the sprint `name` in `body`: it selects its pill (ckSprintPick), shows the Sprint view and paints the
 * checklist again, so the Sprint view holds only that sprint.
 */
function ckShowSprint(body, name) {
  ctx.ckSprintPick = name;
  ctx.ckView = 'sprint';
  try { localStorage.setItem('dash-ck-view', 'sprint'); } catch {}
  body._ck = null;
  ctx.renderChecklist(true);
}
/**
 * Gives the HTML of the one sprint line at the end of the Now view: the first active sprint of `active` at `now` (ms),
 * its done count and time left, what is next (sprintNext() with `cond`, the conductor) and an "Open sprint" button that
 * shows that sprint in the Sprint view (ckShowSprint()). Gives '' with no active sprint. All text is escaped.
 */
function ckNowSprintHtml(active, now, cond) {
  const s = (active || [])[0];
  if (!s) return '';
  const f = ctx.sprintFacts(s, now), x = ctx.sprintNext(s, now, cond);
  const t = x && x.i >= 0 ? (s.tickets || [])[x.i] : null;
  const left = Number.isFinite(s.deadline) ? (s.deadline > now ? ' · ' + ctx.ckSpan(s.deadline - now) + ' left' : ' · deadline passed') : '';
  return '<div class="ck-nowsp"><div class="ck-nowsp-h"><i class="ck-sdot ok" aria-hidden="true"></i><b>Sprint ' + ctx.esc(String(s.name || '')) + '</b>' +
    '<span class="dim">' + f.done + '/' + f.total + ' done' + ctx.esc(left) + '</span><span class="ck-sp"></span><button class="mini" data-ckspr="' + ctx.escA(String(s.name || '')) + '">Open sprint</button></div>' +
    (x ? '<div class="ck-nowsp-next"><b>Next:</b> ' + (t ? '<span class="ck-tk-ref">' + ctx.esc(t.ref) + '</span> ' + ctx.esc(t.label || '') : x.text) +
      ' <span class="ck-nx-who ' + x.cls + '">' + ctx.esc(x.who) + '</span></div>' : '') + '</div>';
}
/**
 * Gives the HTML of the conductor bar above the conductor chat for the conductor `K` of GET /api/ledger
 * (docs/plans-dashboard.md, "The conductor"): its state, the events that wait, its context, its on/off switch, the
 * "paused" line, and a fold (ckFolds key `cond`) with the plans it started (each with its decisions) and the Settings
 * (the validation rounds, the range from the server, K.rounds; the board with Set board / Change; the extra trusted PO logins
 * K.trusted with Add / Change). Gives '' with no conductor. All text is escaped.
 */
function ckCondBarHtml(K) {
  if (!K) return '';
  const used = K.context && Number.isFinite(K.context.used) ? K.context.used : null;
  const contextHtml = used == null ? '' : K.freshAtTokens > 0
    ? ' · <span title="' + ctx.escA(used + '/' + K.freshAtTokens + ' tokens: the conductor starts a fresh chat at the limit') + '">context ' + Math.round((used / K.freshAtTokens) * 100) + '%</span>'
    : ' · context ' + ctx.esc(String(used));
  const st = K.asks ? 'asks you' : K.busy ? 'working' : K.live ? 'idle' : 'closed';
  const go = K.go || [];
  return '<div class="ck-cond-top"><span class="ck-cond-name"><i class="ckdot ' + (st === 'asks you' ? 'asks' : st === 'working' ? 'busy' : st === 'idle' ? 'idle' : 'off') +
    '" aria-hidden="true"></i><b>Conductor</b></span><span class="' + (K.asks ? 'chip bad' : 'ck-cond-st') + '">' + ctx.esc(st) + '</span>' +
    '<label class="ck-switch" title="On: the conductor gets the events of this group and starts by itself">' +
    '<input type="checkbox" id="ckCond"' + (K.on ? ' checked' : '') + ' aria-label="Conductor on: it gets the events of this group and starts by itself">' +
    '<i aria-hidden="true"></i>' + (K.on ? 'on' : 'off') + '</label>' +
    '<span class="ck-cond-n">' + ctx.esc(String(K.queued || 0)) + ' events wait' + contextHtml + '</span></div>' +
    (K.paused ? '<div class="bad">paused — send the conductor a message to go on</div>' : '') +
    '<details class="ck-cond-more" data-ckfold="cond"' + ckOpenAttr('cond', false) + '><summary>' + (go.length ? 'Started by the conductor (' + go.length + ') · ' : '') + 'Settings</summary>' +
    (go.length ? '<div class="ck-list ck-go">' + go.map((g) => {
      const ds = g.decisions || [];
      return '<div class="ck-gorow"><div class="ck-yrow">' + ctx.projPill(g.project) + '<span class="ck-yt" title="' + ctx.escA(g.slug) + '">' + ctx.esc(g.slug) + '</span>' +
        (g.held ? '<span class="chip warn">held: ' + ctx.esc(g.held) + '</span>' : '<span class="dim">starts at the next check</span>') + '</div>' +
        // a decision is a Markdown bullet of the plan: inline() escapes it and shows its code and bold
        (ds.length ? '<details><summary>' + ds.length + ' decision' + (ds.length > 1 ? 's' : '') + ' taken for you</summary><ul>' + ds.map((x) => '<li>' + ctx.inline(x) + '</li>').join('') + '</ul></details>'
          : '<div class="ck-go-none">no decisions taken for you</div>') + '</div>';
    }).join('') + '</div>' : '') +
    '<label class="ck-rounds" title="On: the lead chats run in the permission mode Auto, so most commands run without a card">' +
    '<input type="checkbox" id="ckLeadAuto"' + (K.leadAuto ? ' checked' : '') + '> Auto mode for lead chats</label>' +
        '<label class="ck-rounds">Validation rounds <select id="ckRounds">' + ['ask', ...(K.rounds && K.rounds.max >= K.rounds.min
      ? Array.from({ length: K.rounds.max - K.rounds.min + 1 }, (_, i) => String(K.rounds.min + i)) : [])].map((v) =>
      '<option value="' + v + '"' + (String(K.maxRounds ?? 'ask') === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
    // the token limit of a fresh session, in thousands of tokens; the range comes from the server (K.fresh)
    (K.fresh && K.fresh.max >= K.fresh.min ? '<label class="ck-rounds">Fresh session at <input type="number" id="ckFresh" min="' + ctx.escA(String(K.fresh.min / 1000)) +
      '" max="' + ctx.escA(String(K.fresh.max / 1000)) + '" step="10" value="' + ctx.escA(String(Math.round((K.freshAtTokens || 0) / 1000))) +
      '" aria-label="Fresh session at, in thousands of tokens">k tokens</label>' : '') +
    // the GitHub Projects board that dash board reads (plan 3c-2): plain text, as the owner can be a user or an organization
    '<div class="ck-rounds">' + (K.board ? 'Board: ' + ctx.esc(K.board) : '<span class="dim">No board</span>') +
    ' <button class="mini" id="ckBoard" data-board="' + ctx.escA(K.board || '') + '">' + (K.board ? 'Change' : 'Set board') + '</button></div>' +
    // the extra trusted PO logins (`K.trusted`, GET /api/ledger questions.trusted): their 1A / 1B answers reach the conductor
    // as po-answer events also when GitHub does not show them as members of the repo
    '<div class="ck-rounds" title="Answers of these GitHub logins count as PO answers, also when GitHub does not show them as members of the repo">' +
    ((K.trusted || []).length ? 'PO logins: ' + ctx.esc(K.trusted.join(', ')) : '<span class="dim">No extra PO logins</span>') +
    ' <button class="mini" id="ckTrusted" data-trusted="' + ctx.escA((K.trusted || []).join(', ')) + '">' + ((K.trusted || []).length ? 'Change' : 'Add') + '</button></div></details>';
}

export { ckFolds, ckOpenAttr, ckLeadState, ckLeadSlot, ckChatTabsHtml, ckHiddenLeads, CK_ASK_SHORT, ckAskLines, ckAskHtml, checklistHtml, ckShowView, sprintPillsHtml, ckShowSprint, ckNowSprintHtml, ckCondBarHtml };
