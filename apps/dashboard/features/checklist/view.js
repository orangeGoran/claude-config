import { icon } from '../../page/js/icons.js';
import { mhHeadHtml, mhBarHtml, mhBoxHtml, mhStateHtml } from '../merge-handover/handover.js';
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
 * Gives the HTML of the lead tabs of the conductor `K` (GET /api/ledger `conductor`) for the tab row of the conductor dock
 * (dock.js puts them right after the tab of their group, whose tab shows the conductor). One tab per lead chat slot
 * (plan 3f D6: `data-lead` the project, `data-slot` the slot, the label the project and the slot) in the markup of the plan
 * tabs (.stab, class `sub`: a child of the group tab), with the state dot (red: asks you, blue: working, none: idle or closed)
 * and the state word for screen readers and the tooltip. The tab of `ckChat` (`{ project, slug }`; null: the conductor) is
 * the open one. An idle or closed lead has no tab: only a lead that works or asks you shows, and the open lead tab. The open
 * tab of an idle or closed lead gets a ✕ (`data-closelead`) that shows the conductor again, and so removes the tab.
 * Gives '' with no conductor field.
 * Example: leads acme-api/lead (idle) and acme-web/lead (working), with the conductor open, give one tab: acme-web lead.
 */
function ckChatTabsHtml(K, ckChat) {
  if (!K) return '';
  return (K.leads || []).map((l) => {
    const slot = ckLeadSlot(l), st = ckLeadState(l), quiet = st === 'idle' || st === 'closed';
    const cur = !!ckChat && ckChat.project === l.project && ckChat.slug === slot;
    if (quiet && !cur) return '';
    const dot = st === 'asks you' ? 'bad' : st === 'working' ? 'live' : '';
    return '<div class="stab sub' + (cur ? ' on' : '') + '" role="presentation"><button class="stabgo" data-lead="' + ctx.escA(l.project) + '" data-slot="' + ctx.escA(slot) + '"' +
      (cur ? ' aria-current="true"' : '') + ' title="' + ctx.escA('The lead ' + l.project + ' ' + slot + ': ' + st) + '">' + ctx.projPill(l.project) +
      '<span class="stabn">' + ctx.esc(slot) + '</span><span class="dot stabdot ' + dot + '"></span><span class="srt">' + ctx.esc(st) + '</span></button>' +
      (quiet ? '<button type="button" class="stabx" data-closelead="1" aria-label="Close the tab of ' + ctx.escA(l.project + ' ' + slot) +
        '" title="Close this tab. It shows again when the lead works or asks you.">' + icon('x', 'solo') + '</button>' : '') + '</div>';
  }).join('');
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
 * The page is one column: "Needs you now" (the now part), then the sprint cards, the history and the goals (the sprint
 * part). The head holds the search box #ckq (ctx.ckSearch.q). With a query, only the sprint part shows: every live sprint
 * and the ended sprints, only the tickets that match, a match count under the box, or a no-match line.
 * `part` picks what it gives: 'all' (the drawer of a phone), 'now' (only the now part, for the conductor dock) or
 * 'sprint' (the head, the sprint pills and the sprint part, for the checklist tab of a pane).
 * It changes nothing outside itself: mdState.issues is empty while it runs (a bare #41 is not linked to the open plan's repo)
 * and has its old value again when it returns.
 */
function checklistHtml(d, ckChat, part = 'all') {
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
    // the sprint pills start the checklist
    const now = Date.now();
    const youN = (ask ? 1 : 0) + leadAsks.length + you.length + tItems.length + proposed.length;
    // the top row: one pill per live sprint (a click shows it in the sprint part)
    // the selected pill: the owner's last pick while that sprint is live, else the first pill (an active sprint first)
    const pills = ['active', 'paused', 'merging', 'proposed'].flatMap((st) => (d.sprints || []).filter((s) => s.status === st)).map((s) => String(s.name || ''));
    const pick = pills.includes(ctx.ckSprintPick) ? ctx.ckSprintPick : pills[0] || null;
    h += sprintPillsHtml(d.sprints || [], now, pick || '');
    // the two parts of the checklist: the now part, then the sprint part (a query hides the now part)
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
      // the server gives the merge queues (merge-queue.mjs): one per repo and target branch, each PR with its status; a
      // PR that no queue has (its plan row is newer than the queues) goes into a queue of its own project at the end
      const byPr = new Map(merge.map((r) => [r.project + '#' + r.pr.number, r]));
      const queues = (d.merge || []).map((q) => ({ ...q, prs: q.prs.flatMap((x) => {
        const k = x.project + '#' + x.number, r = byPr.get(k);
        byPr.delete(k);
        return r ? [{ r, x }] : [];
      }) })).filter((q) => q.prs.length);
      for (const r of [...byPr.values()].sort((a, b) => rank(a) - rank(b) || (+a.pr.number || 0) - (+b.pr.number || 0))) {
        let q = queues.find((y) => y.project === r.project && !y.base);
        if (!q) queues.push(q = { project: r.project, base: '', next: null, answer: null, prs: [] });
        q.prs.push({ r, x: null });
      }
      const nAnswer = (ask ? 1 : 0) + leadAsks.length;
      const kinds = [['answer', 'Answer', nAnswer], ['confirm', 'Confirm', proposed.length], ['merge', 'Merge', merge.length],
        ['review', 'Review plan', review.length], ['triage', 'Triage', tItems.length]].filter((k) => k[2] || (k[0] === 'triage' && tErrors.length));
      const yTab = kinds.some((k) => k[0] === ctx.ckYouTab) ? ctx.ckYouTab : 'all';
      const shows = (k) => yTab === 'all' || yTab === k;
      // where the items come from: the sprints of the rows, and "backlog" for rows in no sprint
      const from = [...new Set([...proposed.map((s) => s.name), ...you.map((r) => (where(r) || {}).name || r.sprint || '')])];
      const scope = from.filter(Boolean).concat(from.includes('') ? ['backlog'] : []).join(' + ');
      const sec = (key, label, n, hint, body, act = '') => '<div class="ck-sec ck-ysec-' + key + '"><div class="ck-sec-h"><b>' + ctx.esc(label) + ' (' + n + ')</b>' +
        (hint ? '<span class="ck-sec-hint">' + ctx.esc(hint) + '</span>' : '') + act + '</div><div class="ck-list">' + body + '</div></div>';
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
            (s.kind === 'long' ? ' · ' + ctx.esc('sprint/' + (s.name || '')) : '') + (also ? ' · also in other sprints: ' + also + ' tickets' : '') + '</span>' +
            (errs ? ' <span class="bad">· ' + errs + (errs > 1 ? ' errors' : ' error') + ': fix the file first</span>' : '') + '</span>' +
            '<span class="ck-ybtns">' + (!errs ? '<button class="mini primary" data-sprint-act="confirm" data-sprint="' + ctx.escA(s.name) + '">Confirm</button>' : '') +
            '<button class="mini" data-sprint-act="open" data-sprint="' + ctx.escA(s.name) + '">' + icon('edit') + 'Edit</button>' +
            '<button class="mini" data-sprint-act="discard" data-sprint="' + ctx.escA(s.name) + '">Discard…</button></span>' +
            // what Confirm does, as on the Next card (sprintConfirmHtml() of the sprints feature)
            (!errs ? ctx.sprintConfirmHtml(s) : '') + '</div>';
        }).join(''));
      }
      if (merge.length && shows('merge')) {
        // the tickets of each plan (chain ticket keys `<repo>#<n>`), shown as #<n> after the PR, as the conductor writes them
        const tks = new Map();
        for (const t of C.tickets || []) for (const p of t.plans || []) {
          const k = p.project + '/' + p.slug;
          if (!tks.has(k)) tks.set(k, []);
          if (!tks.get(k).includes(t.key)) tks.get(k).push(t.key);
        }
        // every part of a Merge row opens inside the dashboard, no GitHub link: the PR number opens the plan on its
        // Plan tab, a ticket number opens the plan's sprint, the title opens the plan
        const tkHtml = (r) => {
          const sp = (where(r) || {}).name || r.sprint || '';
          return (tks.get(r.project + '/' + r.slug) || []).map((key) => {
            const n = ctx.esc('#' + String(key).split('#').pop());
            return sp ? '<a class="ck-mtk" href="#" data-ck-tk-sprint="' + ctx.escA(sp) + '" title="' + ctx.escA(key + ' · open sprint ' + sp) + '">' + n + '</a>'
              : '<span class="ck-mtk" title="' + ctx.escA(key) + '">' + n + '</span>';
          }).join(' ');
        };
        const prHtml = (r) => '<a class="ck-pr" href="#" data-sopen="' + ctx.escA(r.project + '/' + r.slug) + '" data-ptab="plan" title="Open the plan of PR #' +
          ctx.escA(String(r.pr.number)) + '">PR #' + ctx.esc(String(r.pr.number)) + '</a>';
        // one row: the project, the PR, its tickets, the title (it gets the rest of the line), then the status
        // while the owner picks PRs for "Finish and merge", a tick box comes first; the hand-over state goes under the row
        const E = { esc: ctx.esc, escA: ctx.escA };
        const mRow = ({ r, x }) => {
          const box = mhBoxHtml(d.group, x, E), state = mhStateHtml(d.group, x, E);
          return '<div class="ck-yrow ck-mrow' + (box ? ' mh-pick' : '') + '">' + box + ctx.projPill(r.project) + prHtml(r) + '<span class="ck-mtks">' + tkHtml(r) + '</span>' +
          '<a class="ck-yt" href="#" data-sopen="' + ctx.escA(r.project + '/' + r.slug) + '" title="' + ctx.escA(r.title || r.slug) + '">' + ctx.inline(r.title || r.slug) + '</a>' +
          (x ? '<span class="chip' + (x.cls ? ' ' + ctx.escA(x.cls) : '') + '" title="' + ctx.escA(x.why) + '">' + ctx.esc(x.label) + '</span>' : '') + (state ? '<div class="mh-row2">' + state + '</div>' : '') + '</div>';
        };
        // the line over a queue: its target branch, its count, and what the owner does next there
        const qLine = (q) => '<div class="ck-msp">' + (q.base ? ctx.esc(q.project) + ' → <b>' + ctx.esc(q.base) + '</b>' : ctx.esc(q.project)) +
          ' <span class="dim">· ' + q.prs.length + '</span>' + (q.next ? ' · <b class="ck-mnext">merge next: #' + ctx.esc(String(q.next)) + '</b>'
            : q.answer ? ' · answer next: #' + ctx.esc(String(q.answer)) : '') + '</div>';
        const nReady = queues.filter((q) => q.next).length;
        h += sec('merge', 'Merge', merge.length, nReady ? 'one queue per target branch' : 'one queue per target branch · none is ready now',
          mhBarHtml(d.group, queues) + queues.map((q) => qLine(q) + q.prs.map(mRow).join('')).join(''), mhHeadHtml(d.group, queues));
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
    h += ctx.jumpCardHtml(d.contracts, ctx.ckJumpOff);
    const vNow = h;
    // the sprint part: the sprint cards, the folded history of the ended sprints, and the folded goals
    // with a query: every live sprint (the pick does not apply), only the matching rows
    h = q ? ctx.sprintBoxHtml(d.sprints || [], now, (K && K.go) || [], K || null, null, q) + ctx.sprintHistoryHtml(d.sprints || [], now, q) +
      (hits ? '' : '<div class="ck-box ck-calm">No ticket matches “' + ctx.esc(q) + '”.</div>')
      : ctx.sprintBoxHtml(d.sprints || [], now, (K && K.go) || [], K || null, pick) + ctx.sprintHistoryHtml(d.sprints || [], now);
    const vSprint = h;
    h = '';
    // the reference part folds at the end of the sprint part: the goals
    const L = d.ledger || {};
    const text = L.error ? '' : ctx.ledgerBody(L.text);
    // the Edit button is beside the fold, not in its summary: a button in a summary is a control inside a control
    h += '<div class="ck-goals"><details class="ck-box ck-fold" data-ckfold="goals"' + ckOpenAttr('goals', false) + '><summary><h3>Goals &amp; rules</h3></summary>' +
      (L.error ? '<div class="bad">' + ctx.esc(L.error) + '</div>'
        : text ? '<div class="ck-ledger">' + ctx.md(text) + '</div>'
        : '<div class="dim">Nothing written yet. ✎ Edit adds the goals and the rules (holds) of this group. Agents read them too.</div>') +
      (L.truncated ? '<p class="hint">The file is larger than 256 KB: only its start is shown.</p>' : '') + '</details>' +
      '<button class="mini" id="ckEdit" title="Open ' + ctx.escA(L.path || 'ledger.md') + ' in VS Code (it is made when it is missing)">' + icon('edit') + 'Edit</button></div>';
    const vw = (v, body, off) => '<div class="ck-view" data-ckv="' + v + '"' + (off ? ' hidden' : '') + '>' + body + '</div>';
    if (part === 'now') return '<div class="ckv">' + vw('now', vNow, false) + '</div>';
    if (part === 'sprint') return top + vw('sprint', vSprint + h, false) + '</div>';
    return top + vw('now', vNow, !!q) + vw('sprint', vSprint + h, false) + '</div>';
  } finally { ctx.mdState.issues = keep; }
}
// the kind of item that "Needs you now" shows (answer, confirm, merge, review, triage or all), for the open page only

// the sprint whose pill the owner clicked last (the sprint part shows only that sprint), for the open page only

/**
 * Gives the HTML of the sprint pills on top of the checklist for the `sprints` items of GET /api/ledger at `now` (ms):
 * one button per active, paused, merging (ended, its merge-back is not done) or proposed sprint, in that order (each group keeps the order of `list`). A pill holds a
 * state dot, the name, the state word, the done count with a small progress line, "<n> need you" (the plans of its
 * tickets in the needs-you step, each once; a proposed sprint: its Confirm), its errors (sprintProblems(): the name of one error or "<n> errors", in red; the texts are in the tooltip), and a missed or due-soon checkpoint. Its last
 * line is the branch that its plans merge into: `sprint/<name>`, or the base branches of the repos (`s.bases`) for a sprint with no branch. The
 * pill of `cur` (a sprint name; the one the sprint part shows) is the current one. A click (`data-ckspr`) selects it. Gives
 * '' with no such sprint. All text is escaped.
 */
function sprintPillsHtml(list, now, cur) {
  const live = (Array.isArray(list) ? list : []);
  const order = ['active', 'paused', 'merging', 'proposed'].flatMap((st) => live.filter((s) => s.status === st));
  if (!order.length) return '';
  return '<div class="ck-strip ck-sppills" role="list" aria-label="Sprints">' + order.map((s) => {
    const name = String(s.name || ''), f = ctx.sprintFacts(s, now);
    const seen = new Set();
    (s.tickets || []).forEach((t) => (t.plans || []).forEach((p) => { if (p.step === 'needs-you' && !p.archived) seen.add(p.project + '/' + p.slug); }));
    // a merge-back PR that is open waits for the owner's merge
    const merging = s.status === 'merging', backPr = merging && ((s.mergeBack || {}).repos || []).some((r) => r.result === 'open' || r.result === 'opened');
    const you = seen.size + (s.status === 'proposed' || backPr ? 1 : 0);
    const pc = (k) => (f.total ? ((k / f.total) * 100).toFixed(1) : '0');
    const tag = merging ? '' : f.missed.length ? '<span class="ck-spp-tag bad">' + ctx.esc(ctx.cpName(f.missed[0])) + ' missed</span>'
      : f.soon ? '<span class="ck-spp-tag ck-soon">' + ctx.esc(ctx.cpName(f.next)) + ' in ' + ctx.esc(ctx.ckSpan(f.next.at - now)) + '</span>' : '';
    // the errors of the sprint: one by its name, more as a count; the tooltip holds each text
    const errs = ctx.sprintProblems(s), errText = errs.map((e) => e.full).join('\n');
    const err = errs.length ? '<span class="ck-spp-tag bad">' + ctx.esc(errs.length === 1 ? errs[0].short : errs.length + ' errors') + '</span>' : '';
    const branch = s.kind === 'long' ? 'sprint/' + name : (s.bases || []).join(' / ');
    return '<button class="ck-spp' + (name === cur ? ' cur' : '') + '" role="listitem" data-ckspr="' + ctx.escA(name) + '" title="Show sprint ' + ctx.escA(name + (errText ? '\n' + errText : '')) + '">' +
      '<span class="ck-spp-h"><i class="ck-sdot ' + (s.status === 'active' ? 'ok' : 'warn') + '" aria-hidden="true"></i><b>' + ctx.esc(name) + '</b>' +
      '<span class="chip ' + (s.status === 'active' ? 'ok' : 'warn') + '">' + ctx.esc(s.status) + '</span></span>' +
      '<span class="ck-spp-l"><span class="ck-bar ck-bar-mini" aria-hidden="true"><i class="ck-bar-done" style="width:' + pc(f.done) + '%"></i>' +
      '<i class="ck-bar-go" style="left:' + pc(f.done) + '%;width:' + pc(f.going) + '%"></i></span>' +
      '<span>' + f.done + '/' + f.total + ' done</span>' +
      (you ? '<span class="ck-spp-tag hot">' + you + ' need' + (you === 1 ? 's' : '') + ' you</span>' : '') + err + tag + '</span>' +
      (branch ? '<span class="ck-spp-b" title="The plans of this sprint merge into ' + ctx.escA(branch) + '">' + icon('branch') + '<span>' + ctx.esc(branch) + '</span></span>' : '') + '</button>';
  }).join('') + '</div>';
}
/**
 * Shows the sprint `name` in `body`: it selects its pill (ckSprintPick), marks its row in the sidebar and paints the
 * checklist again, so the sprint part holds only that sprint.
 */
function ckShowSprint(body, name) {
  ctx.ckSprintPick = name;
  body._ck = null;
  ctx.renderList();   // the sprint rows of the sidebar mark the new pick
  ctx.renderChecklist(true);
}
/**
 * Gives the HTML of the conductor bar above the conductor chat for the conductor `K` of GET /api/ledger
 * (docs/plans-dashboard.md, "The conductor"): its state (the events that wait in its tooltip), its on/off switch, the
 * "paused" chip, and a ⚙ button that opens the Settings popover #ckCondSet (Auto mode for lead chats; the validation rounds, the range from the server,
 * K.rounds; the fresh-session limit; the board with Set board / Change; the extra trusted PO logins K.trusted with
 * Add / Change). The settings are set once, so they take no room in the bar. Gives '' with no conductor. All text is escaped.
 */
function ckCondBarHtml(K) {
  if (!K) return '';
  const st = K.asks ? 'asks you' : K.busy ? 'working' : K.live ? 'idle' : 'closed';
  // the tab above names the conductor and shows its dot; the context is in the chat footer: the bar keeps only the state,
  // the switch and ⚙, and sits in the chat tab row (paintCkChats()). The events that wait are in the state's tooltip; the plans
  // it started show their wait in the plan list
  return '<div class="ck-cond-top"><span class="' + (K.asks ? 'chip bad' : 'ck-cond-st') + '" title="' +
    ctx.escA(String(K.queued || 0) + ' events wait') + '">' + ctx.esc(st) + '</span>' +
    '<label class="ck-switch" title="On: the conductor gets the events of this group and starts by itself">' +
    '<input type="checkbox" id="ckCond"' + (K.on ? ' checked' : '') + ' aria-label="Conductor on: it gets the events of this group and starts by itself">' +
    '<i aria-hidden="true"></i>' + (K.on ? 'on' : 'off') + '</label>' +
    '<button type="button" class="mini ck-cond-gear" popovertarget="ckCondSet" aria-haspopup="true" title="Conductor settings" aria-label="Conductor settings">' +
    icon('settings', 'solo') + '</button>' +
    // the past lead sessions of the group, in a dialog (lead-history.js)
    // the shadow compare (shadow-view.js): only while a shadow engine gets the batches too
    (K.shadow ? '<button type="button" class="mini" data-sh-open title="Shadow: what ' + ctx.escA(K.shadow) + ' would do with each batch, next to what the conductor did" aria-label="Shadow compare">' +
      icon('split') + 'Shadow</button>' : '') +
    '<button type="button" class="mini" data-lh-open title="Lead history: every past lead chat of this group. Open one as a chat and continue it." aria-label="Lead history">' +
    icon('history', 'solo') + '</button>' +
    // the bar sits in the chat tab row: "paused" is a chip there, its tooltip says what to do
    (K.paused ? '<span class="chip bad" title="Send the conductor a message to go on">paused</span>' : '') +
    // a Claude usage limit stopped the last delivery: the events go out by themselves after the reset
    (!K.paused && K.limitUntil ? '<span class="chip" title="' + ctx.escA('A Claude usage limit stopped the last delivery. The events go out by themselves after ' +
      new Date(K.limitUntil).toLocaleString() + ', or now when you send the conductor a message.') + '">waits for the limit</span>' : '') + '</div>' +
    '<div class="hdmenu ck-cond-set" id="ckCondSet" popover aria-label="Conductor settings"><b>Conductor settings</b>' +
    '<label class="ck-rounds" title="On: the lead chats run in the permission mode Auto, so most commands run without a card">' +
    '<input type="checkbox" id="ckLeadAuto"' + (K.leadAuto ? ' checked' : '') + '> Auto mode for lead chats</label>' +
    '<label class="ck-rounds" title="On: Codex gets each event batch too, in a read-only sandbox with no network, and lists what it would do. It never acts.">' +
    '<input type="checkbox" id="ckShadow"' + (K.shadow ? ' checked' : '') + '> Codex shadow (advises only)</label>' +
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
    ' <button class="mini" id="ckTrusted" data-trusted="' + ctx.escA((K.trusted || []).join(', ')) + '">' + ((K.trusted || []).length ? 'Change' : 'Add') + '</button></div></div>';
}

export { ckFolds, ckOpenAttr, ckLeadState, ckLeadSlot, ckChatTabsHtml, CK_ASK_SHORT, ckAskLines, ckAskHtml, checklistHtml, sprintPillsHtml, ckShowSprint, ckCondBarHtml };
