import { tabsByUse, switchStart, tabLabelHtml, tabTitle, tabStatus, shownTabs, openSession, closeSession, moveSession, reopenSession, tabControlOf, findTabControl, IS_MAC } from '../tabs/session-tabs.js';
import { matchesFields, matchesQ } from '../../page/js/ship/plan-rows.js';
import { ago } from '../../page/js/ship/plans.js';
import { prNumChip } from '../../page/js/pr/tabs.js';
import { hasChat, focusChat } from '../chat/panel.js';
import { openSettings } from '../settings/panel.js';
import { openGuide } from '../settings/guide.js';
import { esc } from '../../page/js/text.js';
import { ARCHIVE_ICON, setChatArchived } from '../../page/js/chat-archive.js';
import { icon } from '../../page/js/icons.js';

let ctx, byId, find, post, refresh, kindName, projPill, escA, openNewSession, renderDetail;
// --- Ctrl+Tab switcher, as in VS Code: the tabs in the order of last use. Ctrl+Tab once and let go:
// the tab you had open before. Hold Ctrl and press Tab again: go down the list; Shift+Tab goes up.
// Letting go of Ctrl opens the highlighted tab; Esc or a click outside closes the list.
export let tabSw = null;   // { list, i, timer } while Ctrl is held after Ctrl+Tab
/** Returns the current tab switcher state. */
export function getTabSw() { return tabSw; }
let tabSwBox;
function makeTabSwBox() {
  const el = document.createElement('div');
  el.id = 'tabsw'; el.className = 'tabsw'; el.hidden = true; el.setAttribute('role', 'listbox'); el.setAttribute('aria-label', 'Recently used tabs');
  document.body.appendChild(el);
  // mousedown, so the pick wins over the blur of the window
  el.addEventListener('mousedown', (e) => {
    const r = e.target.closest('[data-sw]');
    if (!r || !tabSw) return;
    e.preventDefault(); tabSw.i = +r.dataset.sw; tabSwEnd(true);
  });
  return el;
}
/** Gives the kind mark of a Ctrl+Tab row, so the chats and the plans differ in the one list: a chat icon and "Chat"
 *  (accent color) for a project chat, a document icon and the kind (Plan, Worktree, Upgrade) for the other tabs, and
 *  only "Checklist" for a checklist tab (its label has its own icon). */
function tabSwKind(p) {
  const chat = p.kind === 'chat';
  return '<span class="tabswk' + (chat ? ' chat' : '') + '">' + (p.kind === 'ck' ? '' : icon(chat ? 'chat' : 'log')) + kindName(p) + '</span>';
}
function tabSwDraw() {
  tabSwBox.innerHTML = '<div class="tabswh">Recently used tabs</div>' + tabSw.list.map((key, i) => {
    const p = find(key);
    return '<div class="tabswi' + (i === tabSw.i ? ' on' : '') + '" role="option" aria-selected="' + (i === tabSw.i) + '" data-sw="' + i + '">' +
      tabSwKind(p) + tabLabelHtml(p) + '<span class="tabswt">' + esc(tabTitle(p)) + '</span>' + (key === ctx.selected ? '<span class="dim">open</span>' : '') + '</div>';
  }).join('');
  tabSwBox.querySelector('.tabswi.on')?.scrollIntoView({ block: 'nearest' });
}
/** Ctrl+Tab (back: Ctrl+Shift+Tab): opens the switcher, or moves its highlight one row. */
export function tabSwStep(back) {
  if (!tabSw) {
    const list = tabsByUse(shownTabs(), ctx.tabMru);
    const i = switchStart(list, ctx.selected, back);
    if (i < 0) return;
    tabSw = { list, i, timer: 0 };
    // a quick Ctrl+Tab opens the last tab without a flash of the list
    tabSw.timer = setTimeout(() => { if (tabSw) { tabSwDraw(); tabSwBox.hidden = false; } }, 150);
    return;
  }
  const n = tabSw.list.length;
  tabSw.i = (tabSw.i + (back ? -1 : 1) + n) % n;
  if (!tabSwBox.hidden) tabSwDraw();
}
/** Closes the switcher; go true opens the highlighted tab. */
export function tabSwEnd(go) {
  if (!tabSw) return;
  const { list, i, timer } = tabSw;
  clearTimeout(timer); tabSw = null; tabSwBox.hidden = true;
  if (go && list[i] != null && find(list[i])) openSession(list[i]);
}
// --- command palette ---
// ⌘K (Ctrl+K off macOS) finds plans and worktree items and runs the header actions.
/** Sorts chats by their last activity, the latest first; a chat with no time goes last. */
export function byLastActive(a, b) {
  return (Date.parse(b.lastActive || b.createdAt) || 0) - (Date.parse(a.lastActive || a.createdAt) || 0);
}
/**
 * Gives the palette rows for the query q: the matching actions, then at most 50 matching plans
 * (open tabs first, in tab order, then not archived, then archived newest first). An empty q gives
 * the open tabs, then all actions. In mode 'chat' (the 💬 Chats button) an empty q gives every item,
 * not archived first (the latest active first), then archived; the caller gives only the chats and no actions.
 * A chat also matches the words "chat" and its type ("question" or "new plan").
 */
function paletteMatch(q, plans, actions, tabs, mode) {
  const byKey = new Map(plans.map((p) => [p.key, p]));
  const inTabs = tabs.filter((k) => byKey.has(k));
  if (!q.trim() && mode === 'chat')
    return [...plans.filter((p) => !p.archived).sort(byLastActive), ...plans.filter((p) => p.archived)].slice(0, 50).map((p) => ({ kind: 'plan', key: p.key }));
  if (!q.trim()) return [...inTabs.slice(0, 50).map((key) => ({ kind: 'plan', key })), ...actions.map((a) => ({ kind: 'action', id: a.id }))];
  const acts = actions.filter((a) => matchesFields([a.label], q)).map((a) => ({ kind: 'action', id: a.id }));
  // a worktree item matches by its branch too, as in the sidebar
  const hit = (p) => p.kind === 'wt' && p.branch ? matchesQ({ ...p, tags: [...(p.tags || []), p.branch] }, q)
    : p.kind === 'chat' ? matchesQ({ ...p, tags: [...(p.tags || []), 'chat', p.type === 'plan' ? 'new plan' : 'question'] }, q)
    : matchesQ(p, q);
  const tabbed = inTabs.filter((k) => hit(byKey.get(k)));
  const rest = plans.filter((p) => !tabs.includes(p.key) && hit(p));
  const live = rest.filter((p) => !p.archived);
  const arch = rest.filter((p) => p.archived).sort((a, b) => String(b.slug).localeCompare(String(a.slug)));
  let keys = [...tabbed, ...live.map((p) => p.key), ...arch.map((p) => p.key)];
  // a PR number ("901", "#901", "pr 901") puts the plans of exactly that PR first
  const prNum = /^\s*(?:#|pr\s*)?(\d+)\s*$/i.exec(q);
  if (prNum) {
    const isPr = (k) => !!byKey.get(k).pr && +byKey.get(k).pr.number === +prNum[1];
    keys = [...keys.filter(isPr), ...keys.filter((k) => !isPr(k))];
  }
  keys = keys.slice(0, 50);
  return [...acts, ...keys.map((key) => ({ kind: 'plan', key }))];
}
/**
 * Splits the palette rows into titled sections, in a fixed order, and keeps the row order inside each section.
 * Typed query: Actions, Open tabs, Plans, Chats, Worktrees, Upgrades, Archived, New chat. Empty query: New chat,
 * Open tabs, then Actions (the 💬 Chats list: New chat, Chats, then Archived). `items` finds a row's item by key;
 * empty sections are left out. The row { kind: 'new' } starts a new chat.
 */
function paletteSections(rows, items, tabs, q) {
  const KIND = { wt: 'Worktrees', upgrade: 'Upgrades', chat: 'Chats' };
  const order = q.trim() ? ['Actions', 'Open tabs', 'Plans', 'Chats', 'Worktrees', 'Upgrades', 'Archived', 'New chat']
    : ['New chat', 'Open tabs', 'Chats', 'Archived', 'Actions'];
  const of = (r) => {
    if (r.kind === 'new') return 'New chat';
    if (r.kind === 'action') return 'Actions';
    const p = items.get(r.key);
    return tabs.includes(r.key) ? 'Open tabs' : p && p.archived ? 'Archived' : KIND[p && p.kind] || 'Plans';
  };
  const out = order.map((title) => ({ title, rows: [] }));
  for (const r of rows) { const sec = out.find((x) => x.title === of(r)); (sec || out[out.length - 1]).rows.push(r); }
  return out.filter((x) => x.rows.length);
}
// --- end palette match ---
/** Gives the inside of a palette row for item p: its kind (Plan, Chat, Worktree, Upgrade), the PR number (big),
 *  project pill, title and status word, then a small line with the last run status (no links), the file name
 *  and the tags. A chat shows 💬 and, on the small line, its type and age in place of its file name. */
function paletteRowHtml(p) {
  const [stc, stw] = tabStatus(p);
  const run = p.run && p.run.status ? String(p.run.status).replace(/\s*[—–-]?\s*https?:\/\/\S+/g, '').trim() : '';
  const chat = p.kind === 'chat';
  const at = chat && (p.lastActive || p.createdAt);
  const facts = chat ? [p.type === 'plan' ? 'New plan' : 'Question', at ? 'active ' + ago(at) : '']
    : [run, p.file, ...(p.tags || [])].filter(Boolean);
  // the kind comes first, as "Action" on the action rows: a chat and a plan can have the same words
  // the PR number comes next and big: people look a PR up by its number
  return '<span class="palk">' + kindName(p) + '</span><div class="palp"><div class="pal1">' +
    (p.pr ? prNumChip(p.pr) : '') +
    projPill(p.project) + '<b>' + (chat ? icon('chat') : '') + esc(tabTitle(p)) + '</b><span class="chip stabst ' + stc + '">' + esc(stw) + '</span>' +
    (p.archived ? '<span class="chip">' + ARCHIVE_ICON + 'archived</span>' : '') + '</div>' +
    '<div class="pal2 dim">' + facts.filter(Boolean).map(esc).join(' · ') + '</div></div>' +
    (chat ? '<button type="button" class="palarch" data-palarch="' + escA(p.key) + '" tabindex="-1" title="' +
      (p.archived ? 'Show this chat in Chats again' : 'Move this chat to Archived (the transcript stays)') + '">' +
      (p.archived ? icon('unarchive') + 'Unarchive' : ARCHIVE_ICON + 'Archive') + '</button>' : '');
}
/** Archives (or unarchives) the project chat `key` from the palette row; the palette stays open and draws again. */
async function paletteArchive(key) {
  const p = find(key);
  if (!p || p.kind !== 'chat') return;
  if (!(await setChatArchived(p, !p.archived, { post, closeSession, refresh }))) return;
  if (paletteOpen()) { byId('palq').focus(); paletteDraw(true); }
}
// the open plan's PR view switch, as the Plan · PR / Files changed buttons do
const palettePrTab = (tab) => { ctx.prTab[ctx.selected] = tab; ctx.lastPrDraw = null; renderDetail(false); };
const openHasPr = () => { const p = find(ctx.selected); return !!(p && p.pr); };
const PALETTE_ACTIONS = [
  { id: 'new', label: 'New session: ask or plan', keys: IS_MAC ? '⌃N' : 'Alt+N', run: () => openNewSession() },
  { id: 'chats', label: 'Chats: show all', run: () => openSearch('chat') },
  // the fallback where the browser keeps Control+Shift+A (Chrome on Windows and Linux)
  { id: 'nextask', label: 'Next ask: the next chat that asks you', keys: IS_MAC ? '⌃⇧A' : '', run: () => ctx.goNextAsk() },
  { id: 'board', label: 'Board', run: () => byId('boardBtn').click() },
  { id: 'groups', label: 'Groups', run: () => byId('pageGroups').click(), when: () => !byId('pageGroups').hidden },
  { id: 'scout', label: 'Scout',run: () => byId('scoutBtn').click() },
  { id: 'checklist', label: 'Checklist', run: () => byId('checkBtn').click() },
  { id: 'fleet', label: 'Fleet', run: () => byId('fleetBtn').click() },
  { id: 'test-line', label: 'Test line', run: () => byId('testLineBtn').click() },
  { id: 'telegram', label: 'Telegram', run: () => byId('telegramBtn').click() },
  { id: 'note', label: 'Sticky note: show or hide', run: () => byId('noteBtn').click() },
  { id: 'settings', label: 'Settings', run: () => openSettings() },
  { id: 'guide', label: 'Add project', run: () => openGuide(1) },
  { id: 'chat', label: 'Chat: type a message', run: () => focusChat(), when: () => hasChat(find(ctx.selected)) },
  { id: 'plantab', label: 'Plan tab', run: () => palettePrTab('plan'), when: openHasPr },
  { id: 'files', label: 'Files changed', run: () => palettePrTab('files'), when: openHasPr },
  { id: 'close', label: 'Close tab', keys: IS_MAC ? '⌃W' : '', run: () => closeSession() },
  { id: 'tableft', label: 'Move tab left', run: () => moveSession(-1), when: () => shownTabs().length > 1 },
  { id: 'tabright', label: 'Move tab right', run: () => moveSession(1), when: () => shownTabs().length > 1 },
  { id: 'reopen', label: 'Reopen closed tab', keys: IS_MAC ? '⌃⇧T' : '', run: () => reopenSession() },
  { id: 'theme', label: 'Theme light/dark', run: () => byId('themeBtn').click() },
  { id: 'alerts', label: 'Alerts on/off', run: () => byId('alertBtn').click() },
];
// paletteBackTab: the tab button paletteBack is, so the focus finds it again after a strip redraw
// paletteMode: '' finds everything, 'chat' finds only the project chats (the 💬 Chats button)
let paletteRows = [], palettePick = 0, paletteBack = null, paletteBackTab = null, paletteMode = '';
export const paletteOpen = () => !byId('palette').hidden;
/** Opens the palette with an empty query; mode 'chat' lists only the project chats. When it is open already
 *  in the same mode, selects the query text. */
export function openSearch(mode = '') {
  const inp = byId('palq');
  if (paletteOpen() && mode === paletteMode) { inp.select(); return; }
  const label = mode === 'chat' ? 'Search chats' : 'Search plans, chats and actions';
  inp.placeholder = label + '…'; inp.setAttribute('aria-label', label);
  paletteMode = mode;
  if (!paletteOpen()) {
    paletteBack = document.activeElement;
    paletteBackTab = tabControlOf(paletteBack);
    byId('palette').hidden = false;
  }
  inp.value = ''; palettePick = 0;
  inp.focus();
  paletteDraw();
}
/** Closes the palette. With back, the focus goes back where it was when the palette opened. */
export function closeSearch(back) {
  byId('palette').hidden = true;
  // a tab button that a strip redraw replaced is found again by its key
  const to = paletteBack && !document.contains(paletteBack) ? findTabControl(paletteBackTab) : paletteBack;
  paletteBack = paletteBackTab = null;
  if (back && to && to !== document.body && document.contains(to) && to.focus) to.focus();
  // the hidden box must not keep the focus: Esc and the typed keys go to the page again
  else if (document.activeElement === byId('palq')) byId('palq').blur();
}
// the key of the chat row that is being dragged; the list does not draw again during a drag
let palDrag = null;
/** Gives true (Archived), false (Chats) or null for the drop target el of a chat drag: a section head or a chat row. */
function palDropArchived(el) {
  const sec = el.closest('[data-sec]');
  if (sec) return sec.dataset.sec === 'Archived' ? true : sec.dataset.sec === 'Chats' ? false : null;
  const row = el.closest('[data-key]');
  const p = row && find(row.dataset.key);
  return p && p.kind === 'chat' ? !!p.archived : null;
}
/** Wires the drag and drop of the chat rows of list L: a chat dropped on Archived is archived, one dropped on Chats is unarchived. */
function paletteDragWire(L) {
  const clear = () => L.querySelectorAll('.dropon').forEach((x) => x.classList.remove('dropon'));
  L.querySelectorAll('[data-key][draggable]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      palDrag = el.dataset.key;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', palDrag);
      L.classList.add('dragging');
      // the other section may be empty: a drop zone stands in for it
      const to = find(palDrag)?.archived ? 'Chats' : 'Archived';
      if (!L.querySelector('[data-sec="' + to + '"]'))
        L.insertAdjacentHTML('beforeend', '<div class="palsec paldrop" data-sec="' + to + '">' +
          (to === 'Archived' ? ARCHIVE_ICON + 'Drop here to archive' : icon('unarchive') + 'Drop here to unarchive') + '</div>');
    });
    el.addEventListener('dragend', () => {
      palDrag = null; L.classList.remove('dragging'); clear();
      L.querySelectorAll('.paldrop').forEach((x) => x.remove());
      if (paletteOpen()) { byId('palq').focus(); paletteDraw(true); }
    });
  });
  L.ondragover = (e) => {
    if (!palDrag) return;
    const want = palDropArchived(e.target);
    if (want === null || want === !!find(palDrag)?.archived) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    clear(); (e.target.closest('[data-sec]') || e.target.closest('[data-key]')).classList.add('dropon');
  };
  L.ondragleave = (e) => { if (!L.contains(e.relatedTarget)) clear(); };
  L.ondrop = (e) => {
    const key = palDrag, want = key ? palDropArchived(e.target) : null;
    if (want === null || want === !!find(key)?.archived) return;
    e.preventDefault();
    paletteArchive(key);
  };
}
/** Fills the palette list from the query. With keep, the picked row stays picked when it is still in the list. */
export function paletteDraw(keep) {
  if (palDrag) return;
  const inp = byId('palq'), L = byId('pall');
  const onlyChats = paletteMode === 'chat';
  const acts = onlyChats ? [] : PALETTE_ACTIONS.filter((a) => !a.when || a.when());
  const was = keep ? paletteRows[palettePick] : null;
  // the chats first: they are few, and the 50-row cap must not cut them behind many plans
  const items = onlyChats ? ctx.pcs : [...ctx.pcs, ...ctx.plans, ...ctx.wts];
  // the 💬 Chats list shows every chat in its section, also the chats in open tabs
  const tabs = onlyChats ? [] : shownTabs();
  const rows = paletteMatch(inp.value.toLowerCase(), items, acts, tabs, paletteMode);
  // the 💬 Chats list, or any typed query: one row starts a new chat with the typed words
  if (onlyChats || inp.value.trim()) rows.push({ kind: 'new' });
  const secs = paletteSections(rows, new Map(items.map((p) => [p.key, p])), tabs, inp.value);
  paletteRows = secs.flatMap((x) => x.rows);
  if (was) {
    const n = paletteRows.findIndex((r) => r.kind === was.kind && r.key === was.key && r.id === was.id);
    if (n >= 0) palettePick = n;
  }
  inp.setAttribute('aria-controls', 'pall');
  if (!paletteRows.length) {
    L.innerHTML = '<div class="pali none" role="option" aria-disabled="true">' +
      (onlyChats && !ctx.pcs.length ? 'No chats yet. Press ＋ New in 💬 Chats, or ' + (IS_MAC ? '⌃N' : 'Alt+N') + '.' : 'No matches') + '</div>';
    inp.removeAttribute('aria-activedescendant');
    return;
  }
  palettePick = Math.min(palettePick, paletteRows.length - 1);
  const firstOf = new Map(secs.map((x) => [x.rows[0], x]));
  L.innerHTML = paletteRows.map((r, n) => {
    const sec = firstOf.get(r);
    const hd = sec ? '<div class="palsec" role="presentation" data-sec="' + escA(sec.title) + '">' + esc(sec.title) + '<span class="cnt">' + sec.rows.length + '</span></div>' : '';
    const on = n === palettePick;
    // a chat row can be dragged onto Archived (or back onto Chats)
    const drag = r.kind === 'plan' && find(r.key)?.kind === 'chat' ? ' draggable="true" data-key="' + escA(r.key) + '"' : '';
    const head = '<div class="pali' + (on ? ' on' : '') + '" role="option" id="pali-' + n + '" data-n="' + n + '"' + drag + (on ? ' aria-selected="true"' : '') + '>';
    if (r.kind === 'new') {
      const q = inp.value.trim();
      return hd + head + '<span class="palk">New</span><b>' + icon('plus') + (q ? 'New chat: “' + esc(q) + '”' : 'New chat') + '</b><kbd>' + (IS_MAC ? '⌃N' : 'Alt+N') + '</kbd></div>';
    }
    if (r.kind === 'action') {
      const a = acts.find((x) => x.id === r.id);
      return hd + head + '<span class="palk">Action</span><b>' + esc(a.label) + '</b>' + (a.keys ? '<kbd>' + esc(a.keys) + '</kbd>' : '') + '</div>';
    }
    return hd + head + paletteRowHtml(find(r.key)) + '</div>';
  }).join('');
  inp.setAttribute('aria-activedescendant', 'pali-' + palettePick);
  // a row opens on mousedown (the box keeps the focus); a draggable chat row opens on click, so a drag can start
  L.querySelectorAll('[data-n]').forEach((el) => {
    if (el.draggable) el.addEventListener('click', () => paletteUse(+el.dataset.n));
    else el.addEventListener('mousedown', (e) => { e.preventDefault(); paletteUse(+el.dataset.n); });
  });
  // the Archive button of a chat row: the row must not open
  L.querySelectorAll('[data-palarch]').forEach((el) => {
    el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('click', (e) => { e.stopPropagation(); paletteArchive(el.dataset.palarch); });
  });
  paletteDragWire(L);
  const on = L.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}
/** Runs row n: a plan row opens the plan, an action row runs its handler, the New chat row opens the sheet with the typed words. The palette closes first. */
function paletteUse(n) {
  const r = paletteRows[n], q = byId('palq').value.trim();
  if (!r) return;
  closeSearch(false);
  if (r.kind === 'new') return openNewSession('ask', q);
  if (r.kind === 'plan') return openSession(r.key);
  const a = PALETTE_ACTIONS.find((x) => x.id === r.id);
  if (a) a.run();
}
/** The keys inside the palette box: arrows move, Enter runs, Tab stays in the box. Esc is in the global handler. */
function paletteKey(e) {
  if (e.isComposing) return;   // an input method is still building the word
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && paletteRows.length) {
    e.preventDefault();
    palettePick = (palettePick + (e.key === 'ArrowDown' ? 1 : -1) + paletteRows.length) % paletteRows.length;
    return paletteDraw();
  }
  if (e.key === 'Enter') { e.preventDefault(); return paletteUse(palettePick); }
  if (e.key === 'Tab') e.preventDefault();
}

export function initPalette(value) {
  ctx = value;
  ({ byId, find, post, refresh, kindName, projPill, escA, openNewSession, renderDetail } = ctx);
  tabSwBox = makeTabSwBox();
document.addEventListener('keyup', (e) => { if (tabSw && e.key === 'Control') tabSwEnd(true); }, true);
window.addEventListener('blur', () => tabSwEnd(false));
document.addEventListener('mousedown', (e) => { if (tabSw && !tabSwBox.contains(e.target)) tabSwEnd(false); }, true);
byId('palq').addEventListener('input', () => { palettePick = 0; paletteDraw(); });
byId('palq').addEventListener('keydown', paletteKey);
document.addEventListener('mousedown', (e) => {
  if (paletteOpen() && !byId('palette').contains(e.target)) closeSearch(true);
});
}
