import { initChecklistPanel, showChecklist, renderChecklist, openGroupForm } from './js/checklist/panel.js';
import { initChecklistView, ckFolds, ckOpenAttr, ckLeadState, ckChatTabsHtml, checklistHtml, ckShowView, ckShowSprint, ckCondBarHtml } from './js/checklist/view.js';
import { initJumpCard, ledgerBody, ckJumpOff, jumpCardHtml, bindJumpCard } from './js/checklist/jump-card.js';
import { initSprints, ckSpan, sprintFacts, cpName, sprintNext, ckPillsHtml, sprintBoxHtml, sprintHistoryHtml } from './js/checklist/sprints.js';
import { initSprintShare, bindSprintBox } from './js/checklist/sprint-share.js';
import { initPrTabs, openRunLink, prStateWord, prNumChip, prChip, saveViewed, localOnly, marksKey, isViewed, saveRecheck, isRecheck, marksText, prTabs, drawHdTabs, bindPrTabs, PR_CHIP } from './js/pr/tabs.js';
import { initPrBodySections, savePrSec, prSecIsOpen, prSections, prTaskRender, prBodyHtml } from './js/pr/body-sections.js';
import { initMergedCard, mergedLine, paintMergedCard } from './js/pr/merged-card.js';
import { initMonaco, monoTheme, drawFilesView } from './js/files/monaco.js';
import { initNotPushed, loadLocal, localOn, viewFiles, localStrip, bindStrip, localSoon, chatJump } from './js/files/not-pushed.js';
import { initSelectedLines, setChatSel, paintSel, chatPickFromEditor, loadPr, renderLocalTab, renderPrTab, drawBarAction, busy, prAct, closePr, splitPrBody } from './js/files/selected-lines.js';
import { initChatComposer, chatMenu, chatKey, chatImgLoad, chatAddImgs, paintImgs } from './js/chat/composer.js';
import { initChatPanel, hasChat, chatNoPlan, isEventMsg, chatWho, chatQs, chatMetaKey, chatHistPush, focusChat, setChatWidth, syncChat, paintContext, paintIdle, paintSync, paintSend, chatSetMode } from './js/chat/panel.js';
import { initChatStream, chatLoad, chatTime, runningFor, minutesText, ticketUrl, planIssues, chatItemHtml, chatState, paintLive, chatSendMsg } from './js/chat/stream.js';
import { initLeftMenu, collapsedProjects, foldedParents, saveCollapsed, saveFoldedParents, revealInSide, scrollToSelected, groupFold, groupFoldNext, groupBarHtml } from './js/ship/left-menu.js';
import { initPlans, renderList, modeLabel, ago, visibleWts, wtChips } from './js/ship/plans.js';
import { ROW0, planRows, kidChips, treeGuides } from './js/ship/plan-tree.js';
import { initPlanRows, starting, notStarted, inLine, lineWhy, waitsStart, startRank, shownStartKeys, startKeys, dotClass, chatAnswered, markAnswered, chatChip, autoChips, matchesFields, keyOfPrLink, matchesQ, visiblePlans, archivedMatches } from './js/ship/plan-rows.js';
import { initInsightsPage, renderInsights } from './js/stats/page.js';
import { insState, initInsightsFilters, loadInsights, insPrKey } from './js/stats/filters.js';
import { initAlerts, alertBody, alertUser, checkAlerts } from './js/alerts/alerts.js';
import { initGuide, guideState, onbOpenCards, markDetailProject, renderEmptyDetail, openGuide, closeGuide, paintDemo } from './js/setup/guide.js';
import { initTour, tourState, startTour, endTour, tourGo } from './js/setup/tour.js';
import { initLauncher, openLauncherSetup } from './js/settings/launcher.js';
import { initSettings, openSettings, settingsDirty, bootstrapUpgradeChip, bootstrapRunButtons, renderUpgradeDetail, renderProjectChatDetail, upgradeStripOf, bootstrapCollectChip, openUpgradeReport } from './js/settings/panel.js';
import { initScout, scoutPeek, openScout } from './js/drawers/scout.js';
import { initFleet, openFleet } from './js/drawers/fleet.js';
import { scopeHas, scopeFor, scopeRecentShown, scopeValid, scopeFromUrl, scopeToUrl, scopeOpenSwitch, alertMuted, applyMuteLocal } from './js/shell/scope.js';
import { initScopeMenu, scopeRecent, scopeSet, setProjScope, drawScopeBtn, drawScopeMenu } from './js/shell/scope-menu.js';
import { initTopMenu, drawChatsBtn } from './js/shell/top-menu.js';
import { routerState, initRouter, applyPage, setPage } from './js/shell/router.js';
// The page sections live in page/js/ as browser modules; app.js is the entry module and imports them.
import { pageFromUrl, insUsd, insMin, insPlanUsage, insTok } from './js/insights-math.js';
import { BT, esc } from './js/text.js';
import { mdState, inline, md, mdLive, foldKeys } from './js/markdown.js';
import { moveNext } from './js/start-order.js';
import { slotWaiting, slotLabel } from './js/slot-wait.js';
import { fastLaneChip, fastLaneSwitch, fastLaneSaves } from './js/fast-lane.js';
import { setReady, stopIfNotReady, clearHint } from './js/not-ready.js';
import { detailSig, detailTyping } from './js/detail-sig.js';
// the VS Code logo (its official blue mark) on every button that opens a folder in VS Code
const VSCODE_SVG = '<svg class="vsc-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#007ACC" d="M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z"/></svg>';
// the GitHub mark (its octicon) on every link that opens a PR on GitHub; it takes the text colour
const GITHUB_SVG = '<svg class="vsc-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
const VSC_OPEN = { html: VSCODE_SVG + ' Code' };

// theme: remembered per browser, defaults to system preference
const applyTheme = (t) => {
  document.documentElement.dataset.theme = t;
  document.getElementById('themeBtn').textContent = t === 'light' ? '🌙 Dark theme' : '☀️ Light theme';
  if (window.monaco && typeof monoTheme === 'function') monoTheme();
  redrawMermaid();
};
let theme;
try { theme = localStorage.getItem('dash-theme'); } catch {}
theme = theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
applyTheme(theme);
document.getElementById('themeBtn').addEventListener('click', () => {
  theme = theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('dash-theme', theme); } catch {}
  applyTheme(theme);
});
// only what the dashboard cannot see by itself: validation rounds, a merged PR and archiving show on their own,
// so an old saved "needs-validation" or "done" is not shown
const STATUSES = ['proposed', 'in-refinement', 'ready', 'waiting-on-external', 'parked'];
const TAG_SUGGESTIONS = ['small', 'big', 'db-migration', 'frontend-needed', 'ai', 'risky', 'tech-debt'];

// wts: the worktrees section's items, apart from plans so the run strip, alerts and queue never count them
let state = [], plans = [], wts = [], ups = [], pcs = [], selected = null, logKey = null, logKind = 'log', planCache = {};
// the key of the Starting row in a drag, and a render that waits for the drag's end (the drag code after renderList)
let startDrag = null, stripStale = false;
// the boot id of the server that served this page; Shipyard reloads the page when the server's boot differs
const PAGE_BOOT = /*@BOOT*/'';
// the events the server rings on the Mac itself ({ asks, runs }); the page then skips its own notification of them
const SERVER_RINGS = /*@RINGS*/{};
const picked = new Set(); // keys: "<project>/<slug>"
const modes = {};         // per key: a mode id from the project's modes (pipeline) or launcher index (generic)
// per project: the last mode picked in this browser, so a new plan starts on it
let lastModes = {};
try { lastModes = JSON.parse(localStorage.getItem('dash-modes') || '{}'); } catch {}
const pickMode = (p, v) => {
  modes[p.key] = v;
  lastModes[p.project] = v;
  try { localStorage.setItem('dash-modes', JSON.stringify(lastModes)); } catch {}
};
// a run that was launched keeps its mode, so Resume continues the same way; otherwise
// the last pick for the project, then the project's default (--describe), then the first
const modeOf = (p) => {
  if (modes[p.key] != null) return modes[p.key];
  const last = lastModes[p.project];
  if (!p.hasPipeline) return last != null && +last < (p.launchers || []).length ? last : 0;
  const ms = p.modes || [];
  const known = (id) => ms.some((m) => m.id === id);
  return p.run && known(p.run.mode) ? p.run.mode : known(last) ? last
    : (ms.find((m) => m.default) || ms[0] || {}).id;
};
const byId = (i) => document.getElementById(i);
/**
 * Wraps fetch so that the button that started a request shows a spinner and takes no more clicks until the request answers.
 * A click on a button marks it for the rest of that turn (until `later` runs); each request started in that turn holds the button.
 * Returns the wrapped fetch.
 */
/** Tells if a button shows only an icon: each child is an svg or text with no letters. Used by trackButtonFetches. */
function iconOnly(b) {
  return [...b.childNodes].some((n) => n.nodeName.toLowerCase() === 'svg')
    && [...b.childNodes].every((n) => n.nodeName.toLowerCase() === 'svg' || !n.textContent.trim());
}
function trackButtonFetches(doc, realFetch, later) {
  let clicked = null;
  const held = new Map(); // button -> requests still open
  doc.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && held.has(b)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    clicked = b;
    if (b) later(() => { if (clicked === b) clicked = null; });
  }, true);
  return function (...args) {
    const b = clicked, res = realFetch(...args);
    if (!b) return res;
    held.set(b, (held.get(b) || 0) + 1);
    b.classList.add('loading');
    // a button that shows only an icon: the spinner takes the icon's place, so the button keeps its size
    b.classList.toggle('iconload', iconOnly(b));
    b.setAttribute('aria-busy', 'true');
    const done = () => {
      const n = held.get(b) - 1;
      if (n > 0) { held.set(b, n); return; }
      held.delete(b);
      b.classList.remove('loading', 'iconload');
      b.removeAttribute('aria-busy');
    };
    res.then(done, done);
    return res;
  };
}
window.fetch = trackButtonFetches(document, window.fetch.bind(window), (f) => setTimeout(f, 0));
// A "Jump to bottom" button over the foot of a scrolling list, shown while the list is not at its end.
// It sits in a zero-height box right after the list, so a repaint of the list keeps it.
function jumpToBottom(L) {
  const wrap = document.createElement('div');
  wrap.className = 'jumpwrap';
  wrap.innerHTML = '<button class="jumpbtn" hidden title="Jump to the latest" aria-label="Jump to bottom">↓ Jump to bottom</button>';
  L.after(wrap);
  const b = wrap.firstChild;
  let queued = false;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; b.hidden = L.scrollHeight - L.scrollTop - L.clientHeight < 80; });
  };
  b.addEventListener('click', () => L.scrollTo({ top: L.scrollHeight, behavior: 'smooth' }));
  L.addEventListener('scroll', update, { passive: true });
  new MutationObserver(update).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(update).observe(L);
  update();
}
/** Gives the index of the message to pin: the last one whose bottom is above the top of the view (viewTop),
 *  or -1 when every message is still in or below the view. Each box is { top, bottom } in screen pixels, in page order. */
function pinnedAsk(boxes, viewTop) {
  let at = -1;
  boxes.forEach((b, n) => { if (b.bottom <= viewTop) at = n; });
  return at;
}
// Your last message, pinned over the top of the chat log once it has scrolled out of view: a long answer
// does not hide what you asked. A click on it scrolls back to the message. Built like jumpToBottom.
function pinLastAsk(L) {
  const wrap = document.createElement('div');
  wrap.className = 'pinwrap';
  wrap.innerHTML = '<button class="pinask" hidden title="Your message: click to scroll to it"><span></span></button>';
  L.before(wrap);
  const b = wrap.firstChild, label = b.firstChild;
  let queued = false, target = null;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const asks = [...L.querySelectorAll('.cyou')];
      // a message under the pin is hidden too: it counts as scrolled out, so the pin never covers a newer message
      const at = pinnedAsk(asks.map((el) => el.getBoundingClientRect()), L.getBoundingClientRect().top + (b.hidden ? 0 : b.offsetHeight) + 4);
      target = at < 0 ? null : asks[at];
      b.hidden = !target;
      if (!target) return;
      const msg = target.querySelector('.amsg.you'), text = (msg ? msg.textContent : '').replace(/\s+/g, ' ').trim();
      label.textContent = text || 'Your message (image)';
    });
  };
  b.addEventListener('click', () => { if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  L.addEventListener('scroll', update, { passive: true });
  new MutationObserver(update).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(update).observe(L);
  update();
}
/** Gives the index of the first item whose bottom is below the top of the view (viewTop), or -1 when none is.
 *  rect(item) gives the item's { top, bottom } in screen pixels; the items are in page order. */
function firstInView(items, viewTop, rect) {
  for (let n = 0; n < items.length; n++) if (rect(items[n]).bottom > viewTop) return n;
  return -1;
}
// A list keeps the line you read when its box changes size (a window or pane resize, a taller composer). The text
// wraps again and every line moves, so a kept scrollTop would show another part of the list. At the end, it stays at the end.
function keepReadingPlace(L) {
  let place = null;
  const rect = (el) => el.getBoundingClientRect();
  const remember = (force) => {
    if (!L.clientHeight) return;   // a hidden list keeps the last place
    // a scroll or repaint between the resize and its observer would record the place that already moved
    if (!force && place && (place.w !== L.clientWidth || place.h !== L.clientHeight)) return;
    const top = rect(L).top;
    let el = L;
    for (let depth = 0; depth < 8 && el.children.length; depth++) {   // down to the paragraph or table row at the top
      const kids = el.children, at = firstInView(kids, top, rect);
      if (at < 0) break;
      el = kids[at];
    }
    place = { end: L.scrollHeight - L.scrollTop - L.clientHeight < 80, el, off: rect(el).top - top, w: L.clientWidth, h: L.clientHeight };
  };
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; remember(); });
  };
  L.addEventListener('scroll', () => remember(), { passive: true });
  new MutationObserver(later).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(() => {
    if (!place || !L.clientHeight) return;
    if (place.end) L.scrollTop = L.scrollHeight;
    else if (place.el !== L && L.contains(place.el)) L.scrollTop += rect(place.el).top - rect(L).top - place.off;
    remember(true);
  }).observe(L);
  remember();
}
// Every repaint assigns innerHTML, which replaces the nodes a selection is
// anchored in and so silently drops whatever the user had highlighted. These
// let a repaint hold off until the selection is released.
const selectionIn = (el) => {
  const s = window.getSelection();
  if (!el || !s || !s.rangeCount || s.isCollapsed) return false;
  return !!s.anchorNode && el.contains(s.anchorNode);
};
const selectionLive = () =>
  ['detail', 'side', 'logbody', 'runstrip', 'board'].some((id) => selectionIn(byId(id)));
// navigator.clipboard exists only in a secure context. 127.0.0.1 and *.localhost
// qualify; a vanity domain like http://shipyard.test does not — and that is the URL
// this server prefers when /etc/hosts has it. Fall back to the legacy path there.
// the text a chat chip stands for: the selected lines that went (or go) with a message
document.addEventListener('click', (e) => {
  const chip = e.target.closest && e.target.closest('.cview[data-seltext]');
  if (!chip) return;
  e.preventDefault();
  const D = byId('seldlg');
  byId('seldlgt').textContent = (chip.querySelector('b') || chip).textContent.replace(/^⧉s*/, '').trim();
  byId('seldlgnote').hidden = true;
  byId('seldlgbody').textContent = chip.dataset.seltext;
  D.showModal();
});
// A click on the file name in the detail head copies it. The name stays; a small
// tooltip above it says the result for 2 s, and a live region tells screen readers.
// A drag-select keeps the normal browser selection and copies nothing.
let fnameTipT = 0;
document.addEventListener('click', async (e) => {
  const h = e.target.closest && e.target.closest('#detail h2.fname');
  if (!h || selectionIn(h)) return;
  const ok = await copyText(h.textContent);
  h.dataset.tip = ok ? 'Copied!' : 'Copy failed';
  let live = byId('copylive');
  if (!live) {
    live = document.createElement('span');
    live.id = 'copylive'; live.className = 'srOnly'; live.setAttribute('aria-live', 'polite');
    document.body.appendChild(live);
  }
  live.textContent = h.dataset.tip;
  clearTimeout(fnameTipT);
  fnameTipT = setTimeout(() => { delete h.dataset.tip; live.textContent = ''; }, 2000);
});
byId('seldlgx').addEventListener('click', () => byId('seldlg').close());
byId('seldlg').addEventListener('click', (e) => { if (e.target.id === 'seldlg') e.currentTarget.close(); });
byId('seldlgcopy').addEventListener('click', async (e) => {
  const b = e.currentTarget, ok = await copyText(byId('seldlgbody').textContent);
  b.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { b.textContent = 'Copy'; }, 1400);
});
async function copyText(text) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
// lastDetailSig: detailSig() of the item that renderDetail() drew last; refreshOnce() draws again only when it changed
let lastDetailSig = '';
const find = (key) => plans.find((p) => p.key === key) || wts.find((w) => w.key === key) || ups.find((u) => u.key === key)
  || pcs.find((c) => c.key === key);
// the name of an item's kind on its tabs: a plan, a worktree, the chat of a bootstrap upgrade run, or a project chat
const kindName = (p) => p.kind === 'wt' ? 'Worktree' : p.kind === 'upgrade' ? 'Upgrade' : p.kind === 'chat' ? 'Chat' : 'Plan';

// the server sets run.outcome: 'running' | 'needs-you' | 'failed'
const outOf = (p) => p.run ? p.run.outcome : null;
/** Gives true when the run stopped on owner questions (NEEDS DECISION): it waits on you, but after the answer it continues with Resume. */
const waitsForAnswer = (p) => /^NEEDS DECISION/.test(String((p.run && p.run.status) || ''));
const OUT_CLASS = { 'needs-you': 'ok', failed: 'bad', running: 'warn' };

// --- rendering ---
// Project look: every project gets a color and a short tag, so cards from different projects
// tell apart at a glance. Registry "color" / "short" win. Otherwise the color comes from PROJ_HUES in
// registry order (no red, yellow or green: those mean blocked, waiting and done), and the tag is the
// name minus the dash parts it shares with another project of the same client (acme-solver-api → api).
const PROJ_HUES = [205, 320, 25, 170, 265, 290];
let projLookKey = null, projLookMap = {};
// the name minus the dash parts it shares with another project of the same client
function autoShort(name, client) {
  const parts = name.split('-');
  let shared = 0;
  for (const o of state) {
    if (o.name === name || o.client !== client) continue;
    const op = o.name.split('-');
    let k = 0;
    while (k < parts.length - 1 && op[k] === parts[k]) k++;
    shared = Math.max(shared, k);
  }
  return parts.slice(shared).join('-');
}
function projLook(name) {
  const key = state.map((s) => [s.name, s.client, s.color, s.short].join('|')).join(',');
  if (key !== projLookKey) {
    projLookKey = key; projLookMap = {};
    state.forEach((s, i) => {
      projLookMap[s.name] = { style: s.color ? '--pc:' + s.color : '--ph:' + PROJ_HUES[i % PROJ_HUES.length],
        short: s.short || autoShort(s.name, s.client) };
    });
  }
  return projLookMap[name] || { style: '--ph:210', short: name };
}
const projStyle = (name) => ' style="' + escA(projLook(name).style) + '"';
const projPill = (name) => '<span class="ppill pcx"' + projStyle(name) + ' title="' + escA(name) + '">' +
  esc(projLook(name).short) + '</span>';
const openMark = '<span class="openmk">▶ open</span>';
// the automatic project color as #rrggbb (a color input takes only hex); same hsl as the .pcx rule
function projAutoHex(name) {
  const m = /--ph:(\d+)/.exec(projLook(name).style);
  return hueHex(m ? +m[1] : 210);
}
function hueHex(hue) {
  const sat = theme === 'light' ? 0.45 : 0.40, lit = theme === 'light' ? 0.48 : 0.66;
  const a = sat * Math.min(lit, 1 - lit);
  const f = (n) => { const k = (n + hue / 30) % 12;
    return Math.round(255 * (lit - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}

// ---- favicon mood ring ----
// the 16px tab should answer "is the fleet working, or does it want me?" on its own.
// running/waiting = machine's turn; dead/done = your turn, most urgent first.
// idle shows the Shipyard icon itself (the href the page starts with), not an emoji
const MOODS = [['live', '🏃'], ['inflight', '⏳'], ['bad', '💀'],
               ['ready', '✅'], ['idle', '']];
const APP_ICON = byId('favicon').href;
let lastMood = '', baseTitle = 'Shipyard', countTitle = '', selTitle = '';
const unseen = [];   // alerts that rang while you were away, newest last
function setMood(counts) {
  const [key, face] = MOODS.find(([k]) => k === 'idle' || counts[k]);
  const n = counts[key] || 0;
  const mood = face + n;
  if (mood === lastMood) return;   // the 5s poll must not churn the DOM
  lastMood = mood;
  byId('favicon').href = face ? 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<text x="32" y="46" font-size="56" text-anchor="middle">' + face + '</text></svg>') : APP_ICON;
  countTitle = n ? '(' + n + ') ' : '';
  paintTitle();
}
// the open plan names the tab: "(4) #667 navigation-settings-help", so a row of Plans tabs tells apart
function setSelTitle(p) {
  // a project chat has no file name: its slug (chat-<stamp>) says nothing, so its title names the tab
  selTitle = p ? (p.pr ? '#' + p.pr.number + ' ' : '') + (p.kind === 'chat' ? p.title || p.slug
    : (p.file || p.name || '').replace(/^\d{8}-\d{6}-/, '').replace(/\.md$/, '')) : '';
  paintTitle();
}
// While you are in another app, each alert also goes in front of the tab title, so you can
// see which tab rang. Coming back to the tab clears it.
function paintTitle() {
  baseTitle = countTitle + (selTitle || 'Shipyard');
  const last = unseen[unseen.length - 1];
  document.title = last ? '🔔 ' + (unseen.length > 1 ? '+' + (unseen.length - 1) + ' ' : '') + last + ' — ' + baseTitle : baseTitle;
}
function clearUnseen() { if (unseen.length) { unseen.length = 0; paintTitle(); } }
window.addEventListener('focus', clearUnseen);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.hasFocus()) clearUnseen(); });
// The address bar follows the open plan, tab and file, so a reload reopens them and Back
// goes to the previous plan or tab. A new plan or tab is a history entry; a file is not.
// The pick (proj) is a history entry only when the owner picked it (scopePush); a pick that follows a plan or a state
// change replaces the entry. A start link (urlReplaceNext) replaces the entry for any change.
function syncUrl() {
  if (routerState.pageNow === 'insights') return;   // Insights has its own address; the Dashboard query waits in routerState.dashSearch
  const pickPush = scopePush, replaceAll = urlReplaceNext;
  scopePush = urlReplaceNext = false;
  const q = new URLSearchParams(location.search);
  const want = { sel: selected, tab: selected && prTab[selected] !== 'plan' ? prTab[selected] : null,
    file: selected && prTab[selected] === 'files' ? prFile[selected] : null, view: boardOn ? 'board' : null,
    proj: scopeToUrl(projScope) };
  if (selected && sessionTabs.includes(selected)) saveTabViews();   // the tab remembers its Plan or Files view and its file
  const same = (k) => (q.get(k) || null) === (want[k] || null);
  const here = location.pathname === '/dashboard';
  if (here && same('sel') && same('tab') && same('file') && same('view') && same('proj')) return;
  const push = !here || !same('sel') || !same('tab') || !same('view') || (pickPush && !same('proj'));
  for (const [k, v] of Object.entries(want)) v ? q.set(k, v) : q.delete(k);
  const url = '/dashboard' + (q.toString() ? '?' + q : '');
  push && !replaceAll ? history.pushState(null, '', url) : history.replaceState(null, '', url);
}
// `atStart` is true at page start: a URL with no proj then keeps the stored pick
function readUrl(atStart) {
  let stored = null;
  try { stored = localStorage.getItem('dash-page'); } catch {}
  routerState.pageNow = pageFromUrl(location.pathname, location.search, stored);
  if (routerState.pageNow === 'insights') {
    // the path wins over a query: the plan of /insights?sel=… waits in routerState.dashSearch for the Dashboard item
    selected = null; boardOn = false;
    if (logKey) closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
    if (location.search) routerState.dashSearch = location.search;
    if (location.pathname !== '/insights') history.replaceState(null, '', '/insights');
    lastPrDraw = null;
    return;
  }
  if (location.pathname !== '/dashboard') history.replaceState(null, '', '/dashboard' + location.search);
  routerState.dashSearch = location.search;
  const q = new URLSearchParams(location.search);
  projScope = scopeFromUrl(q.get('proj'), projScope, atStart);
  selected = q.get('sel') || null;
  boardOn = q.get('view') === 'board';
  if (selected) {
    prTab[selected] = q.get('tab') || 'plan';
    if (q.get('file')) prFile[selected] = q.get('file');
  }
  lastPrDraw = null;
}
window.addEventListener('popstate', () => {
  readUrl(false); if (selected) revealInSide(selected);
  saveScope(); drawScopeBtn(); applyView(); applyPage(); renderList(); renderDetail(true); renderBoard(); drawSessionTabs(); scrollToSelected();
});
/**
 * Opens a link of this origin in the page that is open, with no reload: the open chats, tabs and drafts stay.
 * Shipyard calls it (window.dashboard.openUrl) for a notification click. It adds a history entry, draws the page of
 * the link as Back does (a link with no proj keeps the pick), then runs the one-time actions of its query (linkActions).
 * Gives true when it opened the link; false for a link of another origin or a bad link (the caller then loads it).
 */
function openUrl(href) {
  let u;
  try { u = new URL(String(href), location.href); } catch { return false; }
  if (u.origin !== location.origin) return false;
  history.pushState(null, '', u.pathname + u.search + u.hash);
  readUrl(true); if (selected) revealInSide(selected);
  saveScope(); drawScopeBtn(); applyView(); applyPage(); renderList(); renderDetail(true); renderBoard(); drawSessionTabs(); scrollToSelected();
  linkActions(u.search);
  return true;
}
async function renderDetail(loadPlan) {
  applyView();
  // every way to open a plan ends here: a plan opened from Insights switches to the Dashboard
  if (selected && routerState.pageNow !== 'dashboard') setPage('dashboard');
  const p = find(selected);
  lastDetailSig = detailSig(selected, p);   // a state tick skips the next drawing while this stays the same
  // a plan of another project (an alert, a link, the palette, Back) switches the pick to its project; a redraw of the
  // same plan never does. Before syncUrl(), so the URL holds the new pick
  const sw = p ? scopeOpenSwitch(projScope, scopeKey, p.key, p.project, state) : null;
  scopeKey = p ? p.key : null;
  if (sw !== null) scopeSet(sw);
  syncUrl();
  if (!p) { tabPreviewNext = false; paintMergedCard(null); return renderEmptyDetail(); }
  // every way to open a plan ends here, so this one place adds its tab
  const was = sessionTabs, wasPreview = previewTab, look = tabPreviewNext;
  tabPreviewNext = false;
  // a preview tab that the pick hides stays open as a kept tab: the next look must not close it out of sight
  const pv = previewTab && find(previewTab);
  if (look && pv && !scopeHas(projScope, pv.project, state)) previewTab = null;
  if (look) ({ tabs: sessionTabs, preview: previewTab } = tabsPreview(sessionTabs, previewTab, p.key));
  else sessionTabs = tabsOpen(sessionTabs, p.key);
  if (sessionTabs !== was || previewTab !== wasPreview) saveTabs();
  touchTab(p.key);
  drawSessionTabs();
  paintMergedCard(p);
  markDetailProject(p.project);
  mdState.issues = planIssues(p.project, p.issuesUrl);
  let tab = prTab[p.key] || 'plan';
  // the Ask tab is now the chat panel: an old ?tab=ask link opens it beside the diff
  if (tab === 'ask') prTab[p.key] = tab = p.pr ? 'files' : 'plan';
  if (tab === 'pr') prTab[p.key] = tab = 'plan';   // the plan and its PR are one tab
  if (tab !== 'plan' && !p.pr && !(tab === 'files' && localOnly(p))) tab = 'plan';
  syncChat(p);
  drawHdTabs(p, tab);
  if (p.kind === 'chat') { lastPrDraw = null; return renderProjectChatDetail(p); }
  if (tab !== 'plan') return p.pr ? renderPrTab(p, tab, loadPlan) : renderLocalTab(p);
  lastPrDraw = null;
  if (p.kind === 'wt') return renderWtDetail(p, loadPlan);
  if (p.kind === 'upgrade') return renderUpgradeDetail(p, loadPlan);
  // a proposal launches nothing until it is confirmed and planned
  const launcherModes = p.status !== 'proposed' && !p.hasPipeline && !p.archived
    ? ((p.launchers || []).length ? `
    <div class="modes"><b>Launcher:</b>
      ${p.launchers.map((l, i) => '<label><input type="radio" name="m" value="' + i + '" ' +
        (String(modeOf(p)) === String(i) ? 'checked' : '') + '>' +
        esc(l.label || 'launcher ' + (i + 1)) + '</label>').join('')}
      <button id="editL">⚙ edit launchers</button></div>` : `
    <div class="modes"><b>No launcher configured for ${esc(p.project)} yet.</b>
      <button id="editL" class="primary">⚙ Set up launcher</button></div>`)
    : '';
  const pipelineModes = p.status !== 'proposed' && p.hasPipeline && !p.archived &&
    ((!p.run && !p.live) || (!p.live && outOf(p) === 'failed')) ? `
    <div class="modes"><b>Where to stop:</b>
      ${(p.modes || []).map((m) => '<label><input type="radio" name="m" value="' + escA(m.id) + '" ' +
        (modeOf(p) === m.id ? 'checked' : '') + '>' + esc(m.label) + '</label>').join('')}</div>` : '';
  const withPr = !!p.pr;
  const badges = '<div class="badges">' + autoChips(p) + '</div>';
  const lastStep = p.run && p.run.lastEvent ? '<div class="laststep">last: ' + esc(p.run.lastEvent.slice(0, 200)) + '</div>' : '';
  const planFold = '<details class="planfold" id="planfold" ' + (planOpen.has(p.key) ? 'open' : '') + '><summary>Show the full plan</summary>' +
    '<div class="planview"><div class="mdc" id="planmd">loading plan…</div></div></details>';
  byId('detail').innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)}</div>
      <h2 class="fname">${p.file}</h2>
      <div class="subtitle">${inline(p.title)}</div></div>
      <div class="btns" id="actions"></div></div>
    ${withPr ? '<div class="prtabsrow"><div class="prtabs"></div><span class="btns" id="ract"></span></div>' : prTabs(p, 'plan') + badges}
    <div id="morebox" ${moreOpen.has(p.key) ? '' : 'hidden'}>
    ${withPr ? badges + lastStep : ''}
    <div class="metabox"><b>Status:</b>
      <select id="stSel"><option value="">—</option>
        ${STATUSES.map((s) => '<option ' + (p.status === s ? 'selected' : '') + '>' + s + '</option>').join('')}
      </select>
      <b>Tags:</b><span id="tagRow" class="chiprow">
        ${p.tags.map((t) => '<span class="chip x" data-del="' + escA(t) + '">' + esc(t) + ' ✕</span>').join('')}</span>
      <input id="tagIn" list="tagOpts" placeholder="+ add tag ⏎" size="12">
      <datalist id="tagOpts">${TAG_SUGGESTIONS.map((t) => '<option>' + t + '</option>').join('')}</datalist>
    </div>
    <div id="sessbox"></div>
    ${withPr ? planFold : ''}
    </div>
    ${mergedLine(p)}
    ${p.summary ? '<div class="summary">💡 ' + esc(p.summary) + '</div>'
      : p.summarizing ? '<div class="summary dim">💭 plain-language summary is being generated…</div>' : ''}
    ${withPr ? '' : lastStep}
    ${p.live ? '' : launcherModes}${pipelineModes}${fastLaneSwitch(p)}
    ${!p.pr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '. Run <code>' +
      (/not installed/.test(p.prError) ? 'brew install gh &amp;&amp; gh auth login' : 'gh auth login') + '</code> in a terminal.</div>' : ''}
    ${withPr ? '<div id="prview" class="pvpr"></div>' : planFold}`;
  document.body.classList.remove('review');
  bindPrTabs(p);
  byId('planfold').addEventListener('toggle', () =>
    byId('planfold').open ? planOpen.add(p.key) : planOpen.delete(p.key));
  byId('stSel').addEventListener('change', () => saveMetaFor(p, byId('stSel').value || null, p.tags));
  byId('tagIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.value.trim())
      saveMetaFor(p, p.status, [...p.tags, e.target.value.trim()]);
  });
  byId('detail').querySelectorAll('[data-del]').forEach((el) =>
    el.addEventListener('click', () => saveMetaFor(p, p.status, p.tags.filter((t) => t !== el.dataset.del))));
  byId('detail').querySelectorAll('input[name=m]').forEach((el) =>
    el.addEventListener('change', () => { pickMode(p, el.value); renderBar(); renderList(); }));
  byId('detail').querySelectorAll('input[name=fl]').forEach((el) =>
    el.addEventListener('change', () => laneSaves.set(p.key, { project: p.project, slug: p.slug, lane: el.value })));
  const editL = byId('editL');
  if (editL) editL.addEventListener('click', () => openLauncherSetup(p.project));
  // state-aware actions: primary buttons only; the rest behind "⋯ more"
  const A = byId('actions');
  const moreWrap = document.createElement('span');
  moreWrap.style.cssText = 'display:none;gap:8px;flex-wrap:wrap';
  const btn = (label, fn, cls, parent) => {
    const b = document.createElement('button');
    if (label.html) b.innerHTML = label.html; else b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', fn); (parent || A).appendChild(b);
    return b;
  };
  const stt = p.live ? 'live'
    : starting(p) ? 'starting'
    : inLine(p) ? 'inline'
    : p.run ? (outOf(p) === 'needs-you' ? 'review' : 'stuck')
    : 'fresh';
  const rep = () => openLog(p.key, 'report');
  const log = () => openLog(p.key, 'log');
  const vsc = () => post('/api/vscode', { project: p.project, slug: p.slug });
  const clean = () => p.hasPipeline ? cleanupRun(p) : clearRun(p);
  const launchNow = () => post('/api/launch-generic',
    { project: p.project, slug: p.slug, launcher: +modeOf(p) }, true);
  if (notStarted(p)) btn('⚠ Why it didn’t start', () => showLaunchError(p), 'danger');
  for (const l of (p.run && p.run.links) || []) {
    // the run's link to its own PR would open this tab: the GitHub button in the bar is the PR on the web
    if (p.pr && l.url.replace(/[/]+$/, '') === p.pr.url.replace(/[/]+$/, '')) continue;
    btn(l.label.replace(/^Ticket\s+(?=#)/i, ''), () => openRunLink(p, l.url), 'primary');
  }
  if (p.status === 'proposed' && !p.archived && stt === 'fresh') {
    btn('✓ Confirm: plan it', () => scoutAct(p, 'confirm'), 'primary');
    btn('✕ Dismiss', () => scoutAct(p, 'dismiss'), 'danger');
    btn(VSC_OPEN, vsc, null, moreWrap);
  } else if (stt === 'starting') {
    btn('⏳ Starting… setting up the worktree', () => {}).disabled = true;
  } else if (stt === 'inline') {
    btn('🚦 In line #' + (p.launch.position || '?') + ' — ' + lineWhy(p), () => {}).disabled = true;
    btn('✕ Remove from line', () => post('/api/unqueue', { project: p.project, slug: p.slug }, true), 'danger');
  } else if (p.archived) {
    btn('↩ Unarchive plan', () => post('/api/unarchive', { project: p.project, slug: p.slug }, true));
    btn(VSC_OPEN, vsc, null, moreWrap);
  } else if (p.hasPipeline) {
    if (stt === 'live') {
      // the worktree exists while the run works: its files are open to read in VS Code
      btn('📋 Report', rep); btn('📄 Log', log); btn(VSC_OPEN, vsc);
    } else if (stt === 'review') {
      btn('📋 Report', rep); btn(VSC_OPEN, vsc);
      // a run that stopped on questions continues after the answer (the skill says "the owner answers and resumes")
      if (waitsForAnswer(p)) btn('⟳ Resume', () => post('/api/resume', { project: p.project, slug: p.slug, mode: modeOf(p) }).then(afterLaunch), 'primary');
      btn('📄 Log', log, null, moreWrap);
      btn('🗑 Clean up run', clean, 'danger', moreWrap);
    } else if (stt === 'stuck') {
      btn('📋 Report', rep); btn('📄 Log', log);
      btn('⟳ Resume', () => post('/api/resume', { project: p.project, slug: p.slug, mode: modeOf(p) }).then(afterLaunch));
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn('🗑 Clean up run', clean, 'danger', moreWrap);
    } else { // fresh: launch this one (it goes in the launch line when the queue is on), or queue it with others via the checkbox
      if (p.worktree) { btn(VSC_OPEN, vsc); btn('🗑 Clean up run', clean, 'danger', moreWrap); }
      else {
        // a held plan cannot launch (the server answers 409): its ▶ Release below comes first
        if (!p.hold) btn('▶ Launch', async () => {
          if (!(await laneSaved(p))) return;
          picked.delete(p.key); renderBar();
          post('/api/launch', { project: p.project, items: [{ slug: p.slug, mode: modeOf(p) }] }).then(afterLaunch);
        }, 'primary');
        btn('📦 Archive plan → done/', () => archive(p), 'danger', moreWrap);
      }
    }
  } else {
    if (stt === 'live') {
      btn('📄 Log', log); btn(VSC_OPEN, vsc, null, moreWrap);
    } else if (stt === 'review') {
      btn('📄 Log', log); btn(VSC_OPEN, vsc);
      btn('🗑 Clear run record', clean, 'danger', moreWrap);
      btn('📦 Archive plan → done/', () => archive(p), 'danger', moreWrap);
    } else if (stt === 'stuck') {
      btn('📄 Log', log);
      if ((p.launchers || []).length) btn('▶ Launch again', launchNow);
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn('🗑 Clear run record', clean, 'danger', moreWrap);
    } else { // fresh
      if ((p.launchers || []).length) btn('▶ Launch now', launchNow, 'primary');
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn('📦 Archive plan → done/', () => archive(p), 'danger', moreWrap);
    }
  }
  // ▶ Release on a held plan (also one that ran since); ⏸ Hold on a plan that waits for a run slot (docs/plans-dashboard.md, "Launch queue")
  if (p.hold || slotWaiting(p))
    btn(p.hold ? '▶ Release' : '⏸ Hold', () => {
      // a held plan leaves the ▶ Launch queued pick (the server refuses a batch with a held plan)
      if (!p.hold && picked.delete(p.key)) renderBar();
      post('/api/hold', { project: p.project, slug: p.slug, hold: !p.hold }, true);
    });
  // "⋯ more" also unfolds status, tags and session history: the plan tab opens on the summary
  const showMore = (on) => {
    moreWrap.style.display = on ? 'inline-flex' : 'none';
    byId('morebox').hidden = !on;
    mb.textContent = on ? '⋯ less' : '⋯ more';
  };
  const mb = btn('⋯ more', () => {
    moreOpen.has(p.key) ? moreOpen.delete(p.key) : moreOpen.add(p.key);
    showMore(moreOpen.has(p.key));
  });
  A.appendChild(moreWrap);
  showMore(moreOpen.has(p.key));
  // AI session history: reopen-the-chat + independent-evaluation commands
  if (p.sessions && p.sessions.length) {
    const box = document.createElement('div');
    box.className = 'metabox';
    box.style.flexDirection = 'column';
    box.style.alignItems = 'stretch';
    const last = p.sessions[p.sessions.length - 1];
    const addCmd = (label, cmd) => addCopyRow(box, label, cmd);
    addCmd('Reopen the latest session with its full history (ask it why it did things):',
      'cd ' + p.wtPath + ' && claude --resume ' + last.id);
    addCmd('Independent evaluation of what it produced (fresh reviewer, diff + transcript cross-check):',
      'cd ' + p.wtPath + ' && claude "Critically evaluate the uncommitted work here, produced '
      + 'by an automated session for the plan ' + p.file + '. Review the full diff for correctness, '
      + 'convention compliance, and test honesty (do the claimed tests exist and pass?). Then '
      + 'cross-check the transcript at ' + p.transcriptDir + '/' + last.id + '.jsonl for skipped '
      + 'steps, unverified claims, or decisions that deviate from the plan. Report findings ranked by severity."');
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = '🧠 AI session history — ' + p.sessions.length + ' session(s), latest '
      + new Date(last.mtime).toLocaleString();
    det.appendChild(sum);
    det.appendChild(box);
    byId('sessbox').appendChild(det);
  }
  // the PR under the summary: what is loaded now, at once, so a repaint does not jump
  const prNow = () => selected === p.key && byId('prview') && (prTab[p.key] || 'plan') === 'plan';
  const prOld = withPr && (loadPlan || !prData[p.key] || prData[p.key].from !== JSON.stringify(p.pr));
  if (withPr && prData[p.key]) { drawBarAction(p, 'plan'); drawPr(p); }
  else if (withPr) byId('prview').innerHTML = '<div class="dim">loading PR #' + p.pr.number + '…</div>';
  if (prOld) {
    busy(true);
    loadPr(p).then(() => { if (prNow()) { drawBarAction(p, 'plan'); drawPr(p); } }).finally(() => busy(false));
  }
  // full plan, folded under "Show the full plan", rendered as markdown
  if (loadPlan || !planCache[p.key])
    planCache[p.key] = await (await fetch('/api/plan?project=' + p.project + '&slug=' + p.slug)).text();
  const pm = byId('planmd');   // gone when another plan or tab opened while the text loaded
  if (pm && selected === p.key) pm.innerHTML = md(planCache[p.key]);
}

// a label and a read-only command with a copy button, under it
function addCopyRow(box, label, cmd) {
  const l = document.createElement('div'); l.className = 'dim'; l.style.marginTop = '6px';
  l.textContent = label; box.appendChild(l);
  const row = document.createElement('div');
  row.style.display = 'flex'; row.style.gap = '8px';
  const inp = document.createElement('input');
  inp.readOnly = true; inp.value = cmd; inp.style.flex = '1';
  inp.style.font = '12px ui-monospace,monospace';
  inp.addEventListener('focus', () => inp.select());
  const b = document.createElement('button'); b.textContent = 'copy';
  b.addEventListener('click', async () => {
    const ok = await copyText(cmd);
    b.textContent = ok ? '✓' : 'press ⌘C';
    if (!ok) { inp.focus(); inp.select(); }   // leave it selected to copy by hand
    setTimeout(() => (b.textContent = 'copy'), 1600);
  });
  row.appendChild(inp); row.appendChild(b); box.appendChild(row);
}
// A worktree from the worktrees section: where it is, the agent that worked in it, and its PR
// (the same PR view and Files changed as a plan's). No plan text, status, tags or launch.
function renderWtDetail(p, loadPr0) {
  const withPr = !!p.pr;
  byId('detail').innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)} / worktree</div>
      <h2 class="fname">${esc(p.name)}</h2>
      <div class="subtitle">${inline(p.title)}</div></div>
      <div class="btns" id="actions"></div></div>
    ${withPr ? '<div class="prtabsrow"><div class="prtabs"></div><span class="btns" id="ract"></span></div>' : ''}
    <div class="badges">${wtChips(p)}</div>
    <div class="metabox" style="flex-direction:column;align-items:stretch;gap:4px">
      <div><b>Branch:</b> <code>${esc(p.branch || '(detached)')}</code></div>
      <div><b>Folder:</b> <code>${esc(p.path)}</code></div>
      ${p.subject ? '<div><b>Last commit:</b> ' + esc(p.subject) + (p.committedAt ? ' <span class="dim">· ' + ago(p.committedAt) + '</span>' : '') + '</div>' : ''}
      ${p.dirty ? '<div><b>Not committed:</b> ' + p.dirty + ' file' + (p.dirty === 1 ? '' : 's') + '</div>' : ''}
    </div>
    <div id="sessbox"></div>
    ${!withPr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '.</div>' : ''}
    ${mergedLine(p)}
    ${withPr ? '<div id="prview" class="pvpr"></div>'
      : '<div class="summary dim">No PR for <code>' + esc(p.branch || p.name) + '</code> yet.</div>'}`;
  document.body.classList.remove('review');
  bindPrTabs(p);
  const A = byId('actions');
  const vs = document.createElement('button');
  vs.innerHTML = VSC_OPEN.html;
  vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
  A.appendChild(vs);
  if (p.sessions && p.sessions.length) {
    const box = document.createElement('div');
    box.className = 'metabox';
    box.style.flexDirection = 'column';
    box.style.alignItems = 'stretch';
    const last = p.sessions[p.sessions.length - 1];
    addCopyRow(box, 'Reopen the latest session with its full history:', 'cd ' + last.dir + ' && claude --resume ' + last.id);
    for (const s of p.sessions.slice(0, -1).reverse())
      addCopyRow(box, 'Older session, last written ' + new Date(s.mtime).toLocaleString() + ':',
        'cd ' + s.dir + ' && claude --resume ' + s.id);
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = '🧠 Agent sessions — ' + p.sessions.length + ', latest ' + new Date(last.mtime).toLocaleString();
    det.appendChild(sum); det.appendChild(box);
    byId('sessbox').appendChild(det);
  }
  if (!withPr) return;
  const prNow = () => selected === p.key && byId('prview') && (prTab[p.key] || 'plan') === 'plan';
  const prOld = loadPr0 || !prData[p.key] || prData[p.key].from !== JSON.stringify(p.pr);
  if (prData[p.key]) { drawBarAction(p, 'plan'); drawPr(p); }
  else byId('prview').innerHTML = '<div class="dim">loading PR #' + p.pr.number + '…</div>';
  if (prOld) {
    busy(true);
    loadPr(p).then(() => { if (prNow()) { drawBarAction(p, 'plan'); drawPr(p); } }).finally(() => busy(false));
  }
}

// --- pull request tabs: the PR on the plan's branch (auto/<slug>), its text and its diff ---
const prTab = {}, prData = {}, prDiff = {}, prFile = {}, prClosedDirs = {}, prFileQ = {}, prNotes = {};
const moreOpen = new Set(), planOpen = new Set();   // plan tab: what the user unfolded, kept across repaints
let mergeMethod = null;
try { mergeMethod = localStorage.getItem('dash-merge-method'); } catch {}
// what the PR tab was last drawn from: a 5s poll with nothing new for it must not
// throw away the open file and the scroll position
let lastPrDraw = null;
let prViewed = {};   // PR url -> { path: hash of its diff } — a file changed since is unviewed again
try { prViewed = JSON.parse(localStorage.getItem('dash-pr-viewed') || '{}'); } catch {}
let prRecheck = {};   // PR url -> { path: true }
try { prRecheck = JSON.parse(localStorage.getItem('dash-pr-recheck') || '{}'); } catch {}
let diffSplit = true, diffFull = true;
try { diffSplit = localStorage.getItem('dash-diff-split') !== '0'; } catch {}
try { diffFull = localStorage.getItem('dash-diff-full') !== '0'; } catch {}

/** The slug of lead chat slot 1: the server fills it from conductor.mjs LEAD_SLUG (plan 3f D6). */
const LEAD_SLUG = /*@LEAD_SLUG*/'lead';
/** The start of an event message: the server fills it from conductor.mjs EVENTS_HEAD. */
const EVENTS_HEAD = /*@EVENTS_HEAD*/'Events since ';
/** Tells if the "you" message `text` of chat `p` is an event message of the dashboard: a conductor chat, and the text (or the part after the intro of a fresh session) starts with EVENTS_HEAD. */
// the modes are the server's; only their names on the picker are the page's
const CHAT_MODE_NAMES = { default: 'Ask before edits', acceptEdits: 'Edit automatically', plan: 'Plan mode', auto: 'Auto' };
const CHAT_MODES = /*@CHAT_MODES*/[].map((m) => [m, CHAT_MODE_NAMES[m] || m]);
let chatW = 0, chatMode = 'default', chatModel = '';
try {
  chatW = +localStorage.getItem('dash-chat-w') || 0;
  chatMode = localStorage.getItem('dash-chat-mode') || 'default';
  chatModel = localStorage.getItem('dash-chat-model') || '';
} catch {}
let ch = null;        // the chat on screen: { p, key, items, first, total, session, st, es }
let chatLock = null;  // the lock on that chat: { key, release }
let chatSel = null;   // the lines that go with the next message
const chatDraft = {}, chatImgs = {}, chatMetas = {};   // plan key -> unsent text, unsent images; project -> commands and models
// sent messages per chat (plan key -> texts, oldest first); ArrowUp on the first line steps back through them, like a terminal.
// chatHistList is fixed while you step: this chat's sends from the dashboard, then its messages from its log
let chatHist = {}, chatHistAt = -1, chatHistDraft = '', chatHistList = [];
try {
  const h = JSON.parse(localStorage.getItem('dash-chat-hist') || '{}');
  chatHist = h && !Array.isArray(h) && typeof h === 'object' ? h : {};   // the old shared list cannot be split per chat: drop it
} catch {}
const prErr = {};
const knownPr = {};

// --- pr body sections ---
// A body with the "Checks and details" block (the evidence-first PR body) shows each ## section open
// and each top-level <details> block folded. The viewer's fold choice per section title is kept here.
let prSecOpen = {};
try {
  const v = JSON.parse(localStorage.getItem('dash-pr-sections') || '{}');
  if (v && typeof v === 'object' && !Array.isArray(v)) prSecOpen = v;
} catch {}

// PR tab: what was unfolded, kept across repaints (plan key -> open); prFoldOpen: the <details> folds of the
// new layout (plan key + '\n' + title -> open), in memory only, so they start folded after a reload;
// prMdOpen: the folds inside the text (the "Why, with an example" fold of a question), plan key + '\n' + foldKeys() key
const prMoreOpen = {}, prStatusOpen = new Set(), prFoldOpen = {}, prMdOpen = {};
function drawPr(p) {
  const d = prData[p.key], v = byId('prview');
  if (!v) return;
  if (d.error) { v.innerHTML = '<div class="metabox">⚠️ ' + esc(d.error) + '</div>'; return; }
  const open = d.state === 'OPEN', c = d.checks;
  v.className = 'pvpr';
  v.style.padding = '';
  // what GitHub checks before a merge: one line each, folded under one status line.
  // why: the short reasons on the status line; warns: what the merge confirm repeats
  const lines = [], warns = [], why = [];
  const line = (cls, ic, html, warn, short) => {
    lines.push('<div class="mline ' + cls + '"><span class="ic">' + ic + '</span><span>' + html + '</span></div>');
    if (warn) warns.push(warn);
    if (short) why.push(short);
  };
  if (open) {
    if (d.isDraft) line('warn', '!', '<b>Draft</b> · mark it ready for review first', null, 'draft');
    if (c.failed.length) line('bad', '✕', '<b>' + c.failed.length + ' check' + (c.failed.length > 1 ? 's' : '') + ' failed:</b> ' +
      esc(c.failed.join(', ')) + (c.passed ? ' <span class="dim">· ' + c.passed + ' passed</span>' : ''), c.failed.join(', ') + ' failed',
      c.failed.length + ' check' + (c.failed.length > 1 ? 's' : '') + ' failed');
    else if (c.running) line('warn', '●', '<b>' + c.running + ' check' + (c.running > 1 ? 's' : '') + ' still running</b>' +
      (c.passed ? ' <span class="dim">· ' + c.passed + ' passed</span>' : ''), c.running + ' checks still running', 'checks running');
    else if (c.passed) line('ok', '✓', 'All ' + c.passed + ' checks passed');
    if (d.reviewDecision === 'APPROVED') line('ok', '✓', 'Approved');
    else if (d.reviewDecision === 'CHANGES_REQUESTED') line('bad', '✕', '<b>Changes requested</b>', 'changes were requested', 'changes requested');
    else if (d.reviewDecision === 'REVIEW_REQUIRED') line('warn', '!', '<b>Review required</b> <span class="dim">· nobody has approved yet</span>', 'nobody has approved', 'review required');
    if (d.mergeable === 'CONFLICTING') line('bad', '✕', '<b>Conflicts with ' + esc(d.baseRefName) + '</b> · resolve them in the worktree, then push', null, 'conflicts');
    else if (d.mergeable === 'MERGEABLE') line('ok', '✓', 'No conflicts with <code>' + esc(d.baseRefName) + '</code>');
    else line('dim', '…', 'GitHub is still checking for conflicts', null, 'checking conflicts');
  }
  // GitHub's own verdict: BLOCKED means a branch rule is not met (usually a required approval);
  // BEHIND means the rules want the branch up to date with the base, and the base has moved on
  // (no admin way past BEHIND: merging the base in is the fix)
  const behind = open && !d.isDraft && d.mergeable !== 'CONFLICTING' && d.mergeStateStatus === 'BEHIND';
  const rules = open && !d.isDraft && d.mergeable !== 'CONFLICTING' && d.mergeStateStatus === 'BLOCKED';
  const admin = !!(d.merge && d.merge.admin);
  if (behind) line('bad', '✕', '<b>Not up to date with <code>' + esc(d.baseRefName) + '</code></b> · ' +
    (d.behindBy > 0 ? esc(d.baseRefName) + ' has ' + d.behindBy + ' commit' + (d.behindBy > 1 ? 's' : '') + ' this branch does not have, and ' : '') +
    'the branch rules need them merged in first. Click <b>/merge-parent</b> in the chat to merge ' + esc(d.baseRefName) + ' in.',
    null, 'behind ' + d.baseRefName);
  else if (rules) line('bad', '✕', '<b>GitHub blocks the merge</b> · ' + (d.reviewDecision === 'REVIEW_REQUIRED'
    ? 'the branch rules need an approving review' : c.failed.length || c.running ? 'the branch rules need the checks to pass'
    : 'a branch rule is not met yet') + (admin ? '' : '. Ask someone to approve it on GitHub.'), null, 'blocked by branch rules');
  const blocked = d.isDraft || d.mergeable === 'CONFLICTING' || behind;
  const canMerge = open && !blocked && !(rules && !admin);
  const methods = (d.merge && d.merge.methods.length) ? d.merge.methods : ['merge'];
  const pick = methods.includes(mergeMethod) ? mergeMethod : methods.includes(d.merge && d.merge.default) ? d.merge.default : methods[0];
  const LABEL = { merge: 'Merge commit', squash: 'Squash and merge', rebase: 'Rebase and merge' };
  const notes = prNotes[p.key], err = prErr[p.key];
  // the status line: ready or not, and why, in a few words; the full list unfolds under it
  const head = canMerge
    ? (why.length ? ['warn', '!', '<b>Ready to merge</b> <span class="dim">· ' + esc(why.join(' · ')) + '</span>']
      : ['ok', '✓', '<b>Ready to merge</b>'])
    : ['bad', '✕', '<b>Not ready to merge:</b> ' + esc(why.join(' · '))];
  // the evidence-first body (a top-level "Checks and details" block) gets the section layout; any other body the old one
  const secs = prSections(d.body || '');
  const parts = secs ? null : splitPrBody(d.body || '');
  const moreOpen = parts && (prMoreOpen[p.key] != null ? prMoreOpen[p.key] : !parts.dec);
  const meta = '<div class="prmeta"><b class="prtitle">' + esc(d.title) + '</b> <span class="dim">#' + d.number + '</span>' +
    '<span style="flex:1"></span><span class="btns" id="practs"></span></div>';
  const size = (lead) => '<span class="dim">' + lead + '<code>' + esc(d.baseRefName) + '</code> ← <code>' + esc(d.headRefName) + '</code> · </span>' +
    '<span class="add">+' + d.additions + '</span> <span class="del">−' + d.deletions + '</span>' +
    ' <span class="dim">· ' + d.changedFiles + ' files · ' + d.commits + ' commits</span>';
  v.innerHTML =
    (err ? '<div class="merr" role="alert"><b>GitHub refused' + (err.action === 'merge' ? ' the merge' : '') + ':</b> ' +
      esc(err.text) + '</div>' : '') +
    (d.state === 'MERGED' && notes ? '<div class="mergednote"><b>Merged into ' + esc(d.baseRefName) + '.</b>' +
      notes.map((n) => '<div' + (n.startsWith('Not pulled') ? ' class="notpulled"' : '') + '>' + esc(n) + '</div>').join('') + '</div>' : '') +
    (open ? '<div class="mbox" id="mbox"><details id="mstat"' + (prStatusOpen.has(p.key) ? ' open' : '') + '>' +
      '<summary class="mline mhead ' + head[0] + '"><span class="ic">' + head[1] + '</span><span>' + head[2] + '</span>' +
        '<span style="flex:1"></span><span class="dim mtoggle">details</span></summary>' + lines.join('') + '</details>' +
      (canMerge ? '<div class="mfoot">' +
        '<select id="mmethod" aria-label="merge method">' + methods.map((m) => '<option value="' + m + '"' + (m === pick ? ' selected' : '') + '>' + LABEL[m] + '</option>').join('') + '</select>' +
        '<label><input type="checkbox" id="mdel" checked> Delete the branch on GitHub</label><span style="flex:1"></span>' +
        (rules ? '<label id="madminl" title="You are an admin of this repo: gh pr merge --admin"><input type="checkbox" id="madmin"> Merge as admin, past the branch rules</label>' : '') +
        '<button class="merge" id="mgo" aria-describedby="mwhy">Merge into ' + esc(d.baseRefName) + '</button>' +
        '<div class="whyoff" id="mwhy" role="status" hidden></div></div>' : '') +
      '</div>' : '') +
    (secs ? '<div class="prhead">' + meta + '<div class="prsize">' + size('') + '</div></div>' +
      '<div class="mdc prbody" id="prbody"></div>'
    : (parts.dec ? '<div class="mdc prbody prdec" id="prdec"></div>' : '') +
      '<details class="prmore" id="prmore"' + (moreOpen ? ' open' : '') + '><summary>' +
        (parts.dec ? 'Full PR description' : 'PR description') + ' ' + size('· ') + '</summary>' +
        meta + '<div class="mdc prbody" id="prbody"></div></details>');
  byId('mstat')?.addEventListener('toggle', (e) => e.target.open ? prStatusOpen.add(p.key) : prStatusOpen.delete(p.key));
  byId('prmore')?.addEventListener('toggle', (e) => { prMoreOpen[p.key] = e.target.open; });
  const A = byId('practs');
  if (open) {
    const btn = (label, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label; if (cls) b.className = cls;
      b.addEventListener('click', () => { A.querySelectorAll('button').forEach((x) => (x.disabled = true)); fn(); });
      A.appendChild(b);
    };
    if (!d.isDraft) btn('Back to draft', () => prAct(p, { action: 'draft' }));
    btn('Close PR', () => closePr(p).then(() => drawPr(p)), 'danger');
  }
  // GitHub blocks a normal merge: the button waits for the admin box, and a click on it points at the box
  const go = byId('mgo'), adm = byId('madmin'), mwhy = byId('mwhy');
  const mergeReady = () => {
    setReady(go, adm && !adm.checked ? 'GitHub blocks a normal merge. Tick "Merge as admin" first, or get an approval on GitHub.' : '');
    clearHint(go, mwhy);
  };
  if (go) mergeReady();
  if (adm) adm.addEventListener('change', mergeReady);
  if (go) go.addEventListener('click', async () => {
    if (stopIfNotReady(go, mwhy, byId('madminl'))) return;
    const method = byId('mmethod').value, del = byId('mdel').checked, asAdmin = !!(adm && adm.checked);
    if (!confirm('Merge PR #' + d.number + ' into ' + d.baseRefName + ' (' + LABEL[method].toLowerCase() + ')' +
      (asAdmin ? ' as admin, past the branch rules' : '') + '?' +
      (warns.length ? '\n\nWarnings: ' + warns.join('; ') + '.' : '') +
      '\n\nAfter the merge, ' + d.baseRefName + ' is pulled in ' + p.project + ' (fast-forward only, not in the worktree).')) return;
    mergeMethod = method;
    try { localStorage.setItem('dash-merge-method', method); } catch {}
    go.disabled = true; go.textContent = 'Merging…';
    await prAct(p, { action: 'merge', method, deleteBranch: del, head: d.headRefOid, admin: asAdmin });
  });
  // GitHub task lists: each box writes the description back, like ticking it on github.com.
  // The boxes are numbered in the order of the description, as the server counts them.
  const { render, count } = prTaskRender(open);
  // the PR's own repo, for the pictures of its body (not mdState.issues, which other renderers swap for a moment)
  mdState.prImg = { project: p.project, number: d.number,
    repo: ((p.issuesUrl || '').match(/github\.com\/([^/]+\/[^/]+)\/issues\/$/) || [])[1] || '' };
  try {
    if (secs) {
      const isOpen = (t, def) => def ? prSecIsOpen(t)
        : (Object.hasOwn(prFoldOpen, p.key + '\n' + t) && !!prFoldOpen[p.key + '\n' + t]);
      byId('prbody').innerHTML = prBodyHtml(secs, render, isOpen) || '<p class="dim">No description.</p>';
    } else {
      const pre = render(parts.pre), dec = render(parts.dec), post = render(parts.post);
      if (byId('prdec')) byId('prdec').innerHTML = dec;
      byId('prbody').innerHTML = pre + post || '<p class="dim">No description.</p>';
    }
  } finally { mdState.prImg = null; }
  // a section fold choice is saved per title for every PR; the event at insert time repeats the value and saves nothing
  v.querySelectorAll('details.prsec[data-sec]').forEach((el) => el.addEventListener('toggle', () => {
    const t = el.dataset.sec;
    if (el.open !== prSecIsOpen(t)) { prSecOpen[t] = el.open; savePrSec(); }
  }));
  v.querySelectorAll('details.prfold[data-sec]').forEach((el) => el.addEventListener('toggle', () => {
    prFoldOpen[p.key + '\n' + el.dataset.sec] = el.open;
  }));
  // a fold inside the text opens again after a repaint (new PR data from GitHub, an action, a change of the open plan)
  const mdFolds = [...v.querySelectorAll('details.mdfold')];
  foldKeys(mdFolds.map((el) => el.querySelector('summary')?.textContent || '')).forEach((k, i) => {
    const el = mdFolds[i], key = p.key + '\n' + k;
    if (prMdOpen[key]) el.open = true;
    el.addEventListener('toggle', () => { prMdOpen[key] = el.open; });
  });
  // a picture that does not load becomes a link to the original address
  v.querySelectorAll('img.primg').forEach((img) => img.addEventListener('error', () => {
    const a = document.createElement('a'), orig = img.dataset.orig || '';
    if (orig.startsWith('https://')) { a.href = orig; a.target = '_blank'; }
    a.textContent = 'Picture did not load: ' + (img.alt || orig);
    img.replaceWith(a);
  }, { once: true }));
  v.querySelectorAll('[data-task]').forEach((el) => el.addEventListener('change', () => {
    v.querySelectorAll('[data-task]').forEach((x) => (x.disabled = true));
    prAct(p, { action: 'task', index: +el.dataset.task, count: count(), was: !el.checked });
  }));
}
// unified diff (gh pr diff) -> [{ path, st: M|A|D|R, hunks: [{ head, lines: [[kind, old, new, text]] }] }]
function parseDiff(txt) {
  const files = []; let f = null, h = null, o = 0, nn = 0, body = [];
  const done = () => { if (f) { f.hash = hashStr(body.join('\n')); body = []; } };
  for (const line of txt.split('\n')) {
    if (line.startsWith('diff --git ')) {
      done();
      f = { path: line.slice(line.lastIndexOf(' b/') + 3), st: 'M', hunks: [], add: 0, del: 0, n: 0 };
      files.push(f); h = null; continue;
    }
    if (!f) continue;
    if (!h) {
      if (line.startsWith('new file mode')) f.st = 'A';
      else if (line.startsWith('deleted file mode')) f.st = 'D';
      else if (line.startsWith('rename to ')) { f.st = 'R'; f.path = line.slice(10); }
      else if (line.startsWith('Binary files')) f.binary = true;
      else if (line === 'GitHub sends no patch for this file') f.noPatch = true;
    }
    const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (m) { h = { head: line, lines: [], o: +m[1], n: +m[2] }; f.hunks.push(h); o = +m[1]; nn = +m[2]; body.push(line); continue; }
    if (!h) continue;
    const k = line[0];
    if (k === '+') { h.lines.push(['+', null, nn++, line.slice(1)]); f.add++; }
    else if (k === '-') { h.lines.push(['-', o++, null, line.slice(1)]); f.del++; }
    else if (k === ' ') h.lines.push([' ', o++, nn++, line.slice(1)]);
    else continue;   // "\ No newline at end of file"
    f.n++; body.push(line);
  }
  done();
  return files;
}
function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
const KIND = { '+': 'a', '-': 'd', ' ': '' };
// the whole file: the head version's unchanged lines around the hunks, as one hunk with no header
function fullHunks(f, text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const out = [];
  let nn = 1, delta = 0;   // delta = old line number minus new, for unchanged lines
  const same = (upTo) => { for (; nn < upTo; nn++) out.push([' ', nn + delta, nn, lines[nn - 1]]); };
  for (const hk of f.hunks) {
    // a side with 0 lines ("-10,0" or "+12,0") names the line before the change, not the first one
    const oldN = hk.lines.filter((l) => l[1] != null).length, newN = hk.lines.filter((l) => l[2] != null).length;
    same(newN ? hk.n : hk.n + 1);
    out.push(...hk.lines);
    nn = newN ? hk.n + newN : hk.n + 1;
    delta = (oldN ? hk.o + oldN : hk.o + 1) - nn;
  }
  same(lines.length + 1);
  return [{ head: null, lines: out }];
}
function diffHtml(f) {
  const cell = (cls, num, t) => '<td class="ln ' + cls + '">' + (num == null ? '' : num) + '</td><td class="' + cls + '">' +
    esc(t == null ? '' : t) + '</td>';
  // fixed layout takes its widths from the first row, a colspan hunk header — so set them here
  let h = (diffSplit ? '<div class="dwrap">' : '') +
    '<table class="dtab' + (diffSplit ? ' split' : '') + '"><colgroup>' +
    (diffSplit ? '<col class="lnc"><col class="dlc"><col class="lnc"><col>' : '<col class="lnc"><col class="lnc"><col>') + '</colgroup>';
  for (const hk of f.hunks) {
    if (hk.head) h += '<tr class="hk"><td colspan="' + (diffSplit ? 4 : 3) + '">' + esc(hk.head) + '</td></tr>';
    if (!diffSplit) {
      for (const [k, o, nw, t] of hk.lines)
        h += '<tr><td class="ln ' + KIND[k] + '">' + (o == null ? '' : o) + '</td>' + cell(KIND[k], nw, t) + '</tr>';
      continue;
    }
    // side by side: a run of removed lines sits next to the run of added lines after it
    let dels = [], adds = [];
    const flush = () => {
      for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
        const a = dels[j], b = adds[j];
        h += '<tr>' + (a ? cell('d', a[1], a[3]) : cell('e')) + (b ? cell('a', b[2], b[3]) : cell('e')) + '</tr>';
      }
      dels = []; adds = [];
    };
    for (const l of hk.lines) {
      if (l[0] === '-') { if (adds.length) flush(); dels.push(l); }
      else if (l[0] === '+') adds.push(l);
      else { flush(); h += '<tr>' + cell('', l[1], l[3]) + cell('', l[2], l[3]) + '</tr>'; }
    }
    flush();
  }
  return h + '</table>' + (diffSplit ? '<div class="dsplit" role="separator" aria-orientation="vertical" tabindex="0" ' +
    'aria-label="Divider between the two sides" title="Drag to resize the two sides. Double-click: equal halves."></div></div>' : '');
}
// Two dividers in Files changed, both dragged, both remembered in this browser: the file
// list's right edge (its width in px) and the line between the two sides of a diff (the
// share of the width the old side gets, in Monaco and in the table). A fixed-layout table ignores a calc() column
// width, so the diff's columns are sized in px here and again whenever its box resizes.
let diffRatio = 0.5, treeWidth = 0;
const clampRatio = (r) => Math.min(0.9, Math.max(0.1, r));   // the range Monaco accepts
try { diffRatio = clampRatio(+localStorage.getItem('dash-diff-ratio') || 0.5); } catch {}
try { treeWidth = +localStorage.getItem('dash-tree-w') || 0; } catch {}
const layoutSplit = (w) => {
  const ln = w.querySelector('td.ln'), col = w.querySelector('col.dlc'), bar = w.querySelector('.dsplit');
  if (!col || !bar) return;
  const g = ln ? ln.offsetWidth : 46, room = w.clientWidth - 2 * g;
  col.style.width = Math.round(room * diffRatio) + 'px';
  bar.style.left = Math.round(g + room * diffRatio) + 'px';
};
const splitObs = new ResizeObserver((es) => es.forEach((e) => layoutSplit(e.target)));
new MutationObserver(() => document.querySelectorAll('.dwrap:not([data-obs])').forEach((w) => {
  w.dataset.obs = '1'; splitObs.observe(w);
})).observe(document.body, { childList: true, subtree: true });
/** Shows the sprint table in the wrap `w` as a full table when all its columns fit the room, else as stacked cards (.stack). */
const fitSprintTable = (w) => {
  const t = w.querySelector('.ck-tt');
  if (!t) return;
  w.classList.remove('stack');
  w.classList.toggle('stack', t.offsetWidth > w.clientWidth + 1);
};
const sprintObs = new ResizeObserver((es) => es.forEach((e) => fitSprintTable(e.target)));
new MutationObserver(() => document.querySelectorAll('.ck-tt-wrap:not([data-obs])').forEach((w) => {
  w.dataset.obs = '1'; sprintObs.observe(w);
})).observe(document.body, { childList: true, subtree: true });
const setDiffRatio = (r, save) => {
  diffRatio = Math.round(clampRatio(r) * 1000) / 1000;
  document.querySelectorAll('.dwrap').forEach(layoutSplit);
  if (save) try { localStorage.setItem('dash-diff-ratio', diffRatio); } catch {}
};
const setTreeWidth = (px, save) => {
  const t = byId('ptree');
  if (!t) return;
  t.style.width = px ? Math.round(Math.max(200, Math.min(px, window.innerWidth * 0.6))) + 'px' : '';
  treeWidth = px ? t.offsetWidth : 0;
  if (save) try { treeWidth ? localStorage.setItem('dash-tree-w', treeWidth) : localStorage.removeItem('dash-tree-w'); } catch {}
};
const dividerOf = (el) => el && el.closest && el.closest('.dsplit, .tsplit');
document.addEventListener('pointerdown', (e) => {
  const bar = dividerOf(e.target);
  if (!bar) return;
  e.preventDefault();
  const diff = bar.classList.contains('dsplit');
  const move = diff ? (ev) => {
    const w = bar.parentElement, r = w.getBoundingClientRect(), ln = w.querySelector('td.ln');
    const g = ln ? ln.offsetWidth : 46;
    setDiffRatio((ev.clientX - r.left - g) / (r.width - 2 * g));
  } : (ev) => setTreeWidth(ev.clientX - byId('ptree').getBoundingClientRect().left);
  const up = () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging'); bar.classList.remove('on');
    diff ? setDiffRatio(diffRatio, true) : setTreeWidth(treeWidth, true);
  };
  document.body.classList.add('dragging'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up, { once: true });
});
document.addEventListener('dblclick', (e) => {
  const bar = dividerOf(e.target);
  if (bar) bar.classList.contains('dsplit') ? setDiffRatio(0.5, true) : setTreeWidth(0, true);
});
document.addEventListener('keydown', (e) => {
  const bar = dividerOf(e.target);
  if (!bar || !/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  const d = e.key === 'ArrowLeft' ? -1 : 1;
  bar.classList.contains('dsplit') ? setDiffRatio(diffRatio + d * 0.05, true)
    : setTreeWidth(byId('ptree').offsetWidth + d * 40, true);
});
async function drawFiles(p, force) {
  const sig = lastPrDraw;
  let df = prDiff[p.key];
  if (force || !df || df.from !== JSON.stringify(p.pr)) {
    const r = await (await fetch('/api/pr-diff?project=' + p.project + '&number=' + p.pr.number)).json();
    df = prDiff[p.key] = r.ok ? { files: parseDiff(r.diff), from: JSON.stringify(p.pr) }
      : { error: r.output || r.error, from: JSON.stringify(p.pr) };
  }
  if (lastPrDraw !== sig) return;
  drawFilesView(p);
  // the local layer comes after: a slow git (a fetch) must not keep the PR's files off the screen
  if (await loadLocal(p) && lastPrDraw === sig && byId('prview')) drawFilesView(p);
}
// --- Not pushed yet: the worktree's own changes (the chat's agent edits, commits and merges
// there), read every few seconds while Files changed is open and at once when the chat says a
// tool ran. They sit above the PR's files until Push sends them to GitHub.
const prLocal = {};   // plan key -> { sig, d: the server's answer, pr: files vs the PR head, base: files vs the base, fresh }
let localCmp = 'pr', localShow = 'all';
try { localCmp = localStorage.getItem('dash-local-cmp') === 'base' ? 'base' : 'pr'; } catch {}
try { localShow = localStorage.getItem('dash-local-show') || 'all'; } catch {}
// the parts of the file list folded away, remembered per browser
let closedGroups = new Set();
try { closedGroups = new Set(JSON.parse(localStorage.getItem('dash-closed-groups') || '[]')); } catch {}
const FRESH_MS = 10000;   // a file the agent changed this recently has a yellow edge

// --- Mermaid: a block fenced as mermaid is drawn above its code, which folds under "Mermaid
// code". The library loads from a CDN the first time a page has one, like Monaco. The chat
// and the plan view redraw their HTML often, so drawings are kept by theme and source.
const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs';
let mermaidLoad = null, mermaidN = 0;
const mermaidSvg = new Map(); // theme + source -> svg, or '' when it does not parse
const loadMermaid = () => mermaidLoad || (mermaidLoad = import(MERMAID).then((m) => m.default,
  (e) => { mermaidLoad = null; throw e; }));
async function drawMermaid() {
  const todo = [...document.querySelectorAll('.mmd:not([data-drawn])')];
  if (!todo.length) return;
  todo.forEach((el) => { el.dataset.drawn = '1'; });
  let mermaid;
  try { mermaid = await loadMermaid(); } catch { todo.forEach((el) => { delete el.dataset.drawn; }); return; }
  const theme = document.documentElement.dataset.theme === 'light' ? 'default' : 'dark';
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme });
  for (const el of todo) {
    const src = el.querySelector('code')?.textContent || '';
    const key = theme + '\n' + src;
    if (!mermaidSvg.has(key)) {
      let svg = '';
      // a diagram still arriving in the chat does not parse yet: its code shows until it does
      try {
        if (await mermaid.parse(src, { suppressErrors: true })) svg = (await mermaid.render('mmd' + ++mermaidN, src)).svg;
      } catch { document.getElementById('dmmd' + mermaidN)?.remove(); }
      mermaidSvg.set(key, svg);
    }
    const svg = mermaidSvg.get(key);
    if (!svg || !el.isConnected) continue;
    const code = document.createElement('details');
    code.innerHTML = '<summary>Mermaid code</summary>';
    code.append(...el.childNodes);
    el.innerHTML = '<div class="mmdsvg" role="button" tabindex="0" title="Open full screen: drag a table to move it, drag the background to pan, scroll or pinch to zoom">' + svg + '</div>';
    el.append(code);
  }
}
// full screen: a copy of the drawing in its own layer, so a chat redraw under it does not close
// it. Drag on the background moves it, drag on a table moves the table; scroll pans; pinch or Ctrl/⌘ + scroll zooms at the pointer; + − 0 and the
// arrow keys do the same from the keyboard.
function openMermaidFull(svgHtml) {
  const box = document.createElement('div');
  box.className = 'mmdfull';
  box.innerHTML = '<div class="mmdstage"><div class="mmdpan">' + svgHtml + '</div></div>' +
    '<div class="mmdbar"><button data-z="out" title="Zoom out (−)">−</button><span class="mmdpct"></span>' +
    '<button data-z="in" title="Zoom in (+)">+</button><button data-z="fit" title="Fit to the screen (0)">Fit</button>' +
    '<button data-z="reset" title="Put moved tables back (R)">Reset</button><button data-z="close" title="Close (Esc)">✕</button></div>';
  const stage = box.querySelector('.mmdstage'), pan = box.querySelector('.mmdpan'), svg = pan.querySelector('svg');
  // the drawing at its own size; the view scales it
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const w = vb && vb.width || svg.getBoundingClientRect().width || 800, h = vb && vb.height || svg.getBoundingClientRect().height || 600;
  svg.removeAttribute('style'); svg.setAttribute('width', w); svg.setAttribute('height', h);
  let s = 1, tx = 0, ty = 0;
  const draw = () => {
    pan.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
    box.querySelector('.mmdpct').textContent = Math.round(s * 100) + '%';
  };
  const fit = () => {
    const r = stage.getBoundingClientRect();
    s = Math.min(r.width / w, r.height / h) * 0.95;
    tx = (r.width - w * s) / 2; ty = (r.height - h * s) / 2;
    draw();
  };
  // zoom by f, keeping the point (px, py) of the stage where it is
  const zoom = (f, px, py) => {
    const r = stage.getBoundingClientRect();
    if (px == null) { px = r.width / 2; py = r.height / 2; }
    const n = Math.min(20, Math.max(0.05, s * f));
    tx = px - (px - tx) * n / s; ty = py - (py - ty) * n / s; s = n;
    draw();
  };
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    // a pinch sends small steps, a mouse wheel ~100 per notch: at most ×1.65 per step
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), e.clientX - r.left, e.clientY - r.top);
    else { tx -= e.deltaX; ty -= e.deltaY; draw(); }
  }, { passive: false });
  // a table or box moves by hand: its lines bend to follow, their labels go along. Reset (R)
  // puts everything back. Positions are in the drawing's own units, whatever the zoom.
  const NODE = 'g.node, g[id^="entity-"]';
  const edges = [...new Set(svg.querySelectorAll('path.relationshipLine, .edgePaths > path, path.flowchart-link, path.relation'))];
  const labels = [...svg.querySelectorAll('g.edgeLabel, g.edgeTerminals, rect.relationshipLabelBox, text.relationshipLabel')];
  const rel = (el) => svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
  const at = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const area = (el) => {
    const b = el.getBBox(), m = rel(el);
    const c = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
    const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
  };
  const orig = new Map(); // element -> [attribute, value before the first move]
  const keep = (el, a) => { if (!orig.has(el)) orig.set(el, [a, el.getAttribute(a)]); };
  // move el by (dx, dy) of the drawing, on top of its transform `base`
  const shift = (el, dx, dy, base) => {
    const v = new DOMPoint(dx, dy, 0, 0).matrixTransform(rel(el.parentNode).inverse());
    el.setAttribute('transform', 'translate(' + v.x + ',' + v.y + ')' + (base ? ' ' + base : ''));
  };
  const startMove = (node, e) => {
    const nb = area(node), pad = 14;
    const near = (p) => p.x > nb.x - pad && p.x < nb.r + pad && p.y > nb.y - pad && p.y < nb.b + pad;
    // every line as points; the ones that end at this node bend, the far end stays put
    const all = edges.map((path) => {
      const L = path.getTotalLength(), m = rel(path), n = Math.max(12, Math.min(80, Math.round(L / 8)));
      const pts = [];
      for (let i = 0; i <= n; i++) pts.push(path.getPointAtLength(L * i / n).matrixTransform(m));
      const a = near(pts[0]), b = near(pts[n]);
      return { path, pts, inv: m.inverse(), w: a && b ? () => 1 : a ? (i) => 1 - i / n : b ? (i) => i / n : null };
    });
    const lines = all.filter((l) => l.w);
    // a label belongs to the closest line and moves as much as that point of the line
    const tags = [];
    for (const el of labels) {
      const lb = area(el);
      if (lb.r - lb.x < 1) continue;
      const cx = (lb.x + lb.r) / 2, cy = (lb.y + lb.b) / 2;
      let best = null, bd = 40;
      for (const l of all) l.pts.forEach((p, i) => { const d = Math.hypot(p.x - cx, p.y - cy); if (d < bd) { bd = d; best = [l, i]; } });
      if (best && best[0].w) { keep(el, 'transform'); tags.push({ el, base: el.getAttribute('transform'), w: best[0].w(best[1]) }); }
    }
    keep(node, 'transform');
    node.parentNode.append(node); // the moved table draws over the others
    lines.forEach((l) => keep(l.path, 'd'));
    move = { node, base: node.getAttribute('transform'), p: at(e), lines, tags };
  };
  const moveTo = (e) => {
    const p = at(e), dx = p.x - move.p.x, dy = p.y - move.p.y;
    shift(move.node, dx, dy, move.base);
    for (const l of move.lines) l.path.setAttribute('d', 'M' + l.pts.map((q, i) => {
      const r = new DOMPoint(q.x + dx * l.w(i), q.y + dy * l.w(i)).matrixTransform(l.inv);
      return r.x.toFixed(2) + ',' + r.y.toFixed(2);
    }).join('L'));
    for (const t of move.tags) shift(t.el, dx * t.w, dy * t.w, t.base);
  };
  const reset = () => {
    for (const [el, [a, v]] of orig) v == null ? el.removeAttribute(a) : el.setAttribute(a, v);
    orig.clear();
  };
  let drag = null, move = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const node = e.target.closest(NODE);
    if (node && svg.contains(node)) startMove(node, e);
    else drag = { x: e.clientX - tx, y: e.clientY - ty };
    stage.setPointerCapture(e.pointerId); stage.classList.add('drag');
  });
  stage.addEventListener('pointermove', (e) => {
    if (move) moveTo(e);
    else if (drag) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; draw(); }
  });
  const endDrag = () => { drag = null; move = null; stage.classList.remove('drag'); };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('dblclick', (e) => {
    const r = stage.getBoundingClientRect();
    zoom(e.shiftKey ? 0.5 : 2, e.clientX - r.left, e.clientY - r.top);
  });
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    if (document.fullscreenElement === box) document.exitFullscreen().catch(() => {});
    box.remove();
  };
  const onKey = (e) => {
    const k = e.key, step = 60;
    if (k === 'Escape') close();
    else if (k === '+' || k === '=') zoom(1.25);
    else if (k === '-' || k === '_') zoom(0.8);
    else if (k === '0') fit();
    else if (k === 'r' || k === 'R') reset();
    else if (k === 'ArrowLeft') { tx += step; draw(); } else if (k === 'ArrowRight') { tx -= step; draw(); }
    else if (k === 'ArrowUp') { ty += step; draw(); } else if (k === 'ArrowDown') { ty -= step; draw(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  box.querySelector('.mmdbar').addEventListener('click', (e) => {
    const z = e.target.closest('button')?.dataset.z;
    if (z === 'in') zoom(1.25); else if (z === 'out') zoom(0.8); else if (z === 'fit') fit();
    else if (z === 'reset') reset(); else if (z === 'close') close();
  });
  // Esc in browser full screen only leaves full screen: close the layer with it
  box.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); else fit(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  fit();
  // the fixed layer already fills the window; browser full screen is a bonus where allowed
  box.requestFullscreen?.().catch(() => {});
}
// a click (or Enter) on a drawing opens it full screen
const mermaidOpen = (e) => {
  const d = e.target.closest('.mmdsvg');
  if (!d || (e.type === 'keydown' && e.key !== 'Enter')) return;
  const svg = d.querySelector('svg');
  if (!svg || (e.type === 'click' && String(getSelection()))) return;
  e.preventDefault(); e.stopPropagation();
  openMermaidFull(svg.outerHTML);
};
document.addEventListener('click', mermaidOpen);
document.addEventListener('keydown', mermaidOpen);
let mermaidTimer = null;
new MutationObserver(() => {
  if (mermaidTimer || !document.querySelector('.mmd:not([data-drawn])')) return;
  mermaidTimer = setTimeout(() => { mermaidTimer = null; drawMermaid(); }, 200);
}).observe(document.body, { childList: true, subtree: true });
// a theme switch draws them again in the new colours
function redrawMermaid() {
  document.querySelectorAll('.mmd[data-drawn]').forEach((el) => {
    const code = el.querySelector('details');
    if (!code) return;
    el.replaceChildren(...[...code.childNodes].filter((n) => n.nodeName !== 'SUMMARY'));
    delete el.dataset.drawn;
  });
}
let monoDragging = false;

async function saveMetaFor(p, status, tags) {
  p.status = status; p.tags = [...new Set(tags)];
  await post('/api/meta', { project: p.project, slug: p.slug, status: p.status, tags: p.tags });
  renderList(); renderDetail(false);
}
/** Gives the queue count text: "3 queued", with "(2 in other projects)" for queued plans that the project picker hides (they still launch). */
function queuedLabel() {
  const hidden = [...picked].filter((k) => { const p = find(k); return p && !scopeHas(projScope, p.project, state); }).length;
  return picked.size + ' queued' + (hidden ? ' (' + hidden + ' in other projects)' : '');
}
function renderBar() {
  const label = queuedLabel();
  byId('selcount').textContent = label;
  if (byId('bqcount')) { byId('bqcount').textContent = label; byId('bLaunch').disabled = !picked.size; }
  byId('selmodes').textContent = [...picked].map((k) => {
    const p = find(k);
    return (p ? p.slug.slice(0, 18) : k.slice(0, 18)) + '…(' + (p ? modeLabel(p) : '?') + ')';
  }).join('  ');
}
// An action's answer. Caddy answers with an empty page when the server is down (during `npm run restart`),
// and reading that as JSON gave only "Unexpected end of JSON input": say what happened instead.
async function answer(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch {
    return { ok: false, output: res.ok
      ? 'The dashboard sent an answer that is not JSON: ' + text.slice(0, 160)
      : 'The dashboard server did not answer (HTTP ' + res.status + '). It may be restarting: wait a few seconds, reload the page and try again.' };
  }
}
async function post(url, data, thenRefresh) {
  const r = await answer(await fetch(url, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }));
  if (r.output) alert((r.ok ? '✅ ' : '⚠️ ') + r.output);
  if (thenRefresh) setTimeout(refresh, 1200);
  return r;
}
// the saves of the Lane switch: a launch waits until the plan's last pick is saved
const laneSaves = fastLaneSaves((u, b) => post(u, b, true));
const laneSaved = async (p) => (await laneSaves.ready(p.key)) || (alert('The lane pick of ' + p.slug + ' did not save. Check the Lane switch, then launch again.'), false);
byId('launchbtn').addEventListener('click', async () => {
  if (!picked.size) return alert('Tick at least one plan in the left list.');
  const byProj = {};
  for (const k of picked) { const p = find(k); if (p) (byProj[p.project] = byProj[p.project] || []).push(p); }
  const unsaved = new Set(); // plans whose lane pick did not save: not launched, they stay ticked
  for (const [proj, all] of Object.entries(byProj)) {
    if (all[0].hasPipeline) {
      const items = [];
      for (const p of all) if (await laneSaved(p)) items.push(p); else unsaved.add(p.key);
      if (items.length)
        await post('/api/launch', { project: proj,
          items: items.map((p) => ({ slug: p.slug, mode: modeOf(p) })) });
    } else
      for (const p of all) {
        if (!(p.launchers || []).length) { alert('No launcher configured for ' + proj + ' — set one up first.'); continue; }
        await post('/api/launch-generic', { project: proj, slug: p.slug, launcher: +modeOf(p) });
      }
  }
  for (const k of [...picked]) if (!unsaved.has(k)) picked.delete(k);
  renderBar();
  afterLaunch();
});
// show the launch at once, then check every second while anything is still starting
let fastUntil = 0;
function afterLaunch() { fastUntil = Date.now() + 15000; refresh(); }
function showLaunchError(p) {
  if (!p || !p.launch) return;
  logKey = null;
  setBack(null);
  byId('logtitle').textContent = '⚠ didn’t start — ' + p.slug;
  byId('logpane').classList.add('open');
  byId('logbody').textContent = p.launch.output +
    '\n\n(the launcher’s full output is in ' + p.project + '/.plans/auto-runs/_dashboard.log)';
}
async function cleanupRun(p) {
  if (!confirm('Clean up "' + p.slug + '"?\n\nRemoves its worktree and auto/ branch.\n(Automatically refused if the worktree has uncommitted changes or the branch is unmerged — nothing can be lost.)')) return;
  const artifacts = confirm('Also delete its breadcrumbs — report, log and settings in auto-runs/?\n\nOK = delete too · Cancel = keep for history');
  await post('/api/cleanup', { project: p.project, slug: p.slug, artifacts }, true);
}
async function clearRun(p) {
  if (!confirm('Clear the run record and log for "' + p.slug + '"?\n\nThe repo itself is untouched — this only deletes the dashboard\u2019s tracking of this run.')) return;
  await post('/api/clear-run', { project: p.project, slug: p.slug }, true);
}
async function archive(p) {
  if (!confirm('Archive "' + p.slug + '" to done/ ?\n\nThe plan file moves out of the active list. You commit the move yourself if the folder is tracked.')) return;
  await post('/api/archive', { project: p.project, slug: p.slug }, true);
  if (selected === p.key) selected = null;
}

// drawer back-navigation: set when a drawer view was opened from another one
let drawerBack = null;
const setBack = (fn) => {
  drawerBack = fn || null;
  byId('backBtn').style.display = drawerBack ? '' : 'none';
};
byId('backBtn').addEventListener('click', () => { const f = drawerBack; if (f) f(); });
function openLog(key, kind) {
  setBack(null);
  logKey = key; logKind = kind; lg = null; byId('logbody')._raw = null; byId('logpane').classList.add('open'); loadLog();
}
function closeLog() { setBack(null); logKey = null; lg = null; byId('logpane').classList.remove('open'); }
byId('logClose').addEventListener('click', () => closeLog());
/** Empties the log pane after a saved form, so its fields do not count as unsent work in appStatus(). */
function dropLogForm() { const el = byId('logbody'); el.innerHTML = ''; el._raw = null; }
async function loadLog() {
  const p = find(logKey);
  if (!p) return;
  byId('logtitle').textContent = logKind + ': [' + p.project + '] ' + p.slug;
  if (logKind === 'log') return loadLogItems(p);
  const t = await (await fetch('/api/' + logKind + '?project=' + p.project + '&slug=' + p.slug)).text();
  const el = byId('logbody');
  if (el._raw === t || selectionIn(el)) return;
  const stick = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
  el._raw = t;
  // a run report is a Markdown file: show it formatted, like the plan
  if (logKind === 'report' && !/^(no report yet)$/.test(t.trim())) {
    const top = el.scrollTop;
    el.innerHTML = '<div class="mdc logmd">' + md(t) + '</div>';
    el.scrollTop = top;   // reports are read from the top; a 5 s reload keeps the place
  } else {
    el.textContent = t;
    if (stick) el.scrollTop = el.scrollHeight;
  }
}
// --- the log: a run's steps as chat rows; finished tool calls in a row fold into one line ---
let lg = null;   // { key, p, items, first, total, open, loading, wantOld, painted }
const logFolds = (it) => it.k === 'think' || (it.k === 'tool' && it.done && !it.err) || (it.k === 'note' && it.sub);
const logItemHtml = (it, c) => it.k === 'raw' ? '<pre class="lograw">' + esc(it.text) + '</pre>' : chatItemHtml(it, c);
function logListHtml(c) {
  let h = '', run = [];
  const flush = () => {
    const tools = run.filter((it) => it.k === 'tool');
    if (tools.length < 2) h += run.map((it) => logItemHtml(it, c)).join('');
    else {
      const names = {};
      tools.forEach((it) => { names[it.name] = (names[it.name] || 0) + 1; });
      const g = 'g' + run[0].i;
      h += '<details class="ctool cgroup" data-g="' + g + '"' + (c.open.has(g) ? ' open' : '') + '><summary><b>' + tools.length + ' tool calls</b> <span>' +
        esc(Object.entries(names).map(([n, k]) => n + (k > 1 ? ' ×' + k : '')).join(', ')) + '</span></summary>' +
        run.map((it) => logItemHtml(it, c)).join('') + '</details>';
    }
    run = [];
  };
  for (let i = c.first; i < c.total; i++) {
    const it = c.items[i];
    if (!it) continue;
    if (logFolds(it)) run.push(it);
    else { flush(); h += logItemHtml(it, c); }
  }
  flush();
  return h;
}
function paintLog(c, older) {
  const el = byId('logbody');
  const stick = !c.painted || el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
  const top = el.scrollTop, height = el.scrollHeight;
  el.innerHTML = c.total ? '<div class="logitems">' +
    (c.first > 0 ? '<button class="logmore" data-older="1">Load earlier (' + c.first + ' earlier steps)</button>' : '') +
    logListHtml(c) + '</div>' : 'No output yet.';
  el.scrollTop = older ? top + el.scrollHeight - height : stick ? el.scrollHeight : top;
  c.painted = true;
}
async function loadLogItems(p, older) {
  const el = byId('logbody');
  if (!lg) lg = { key: logKey, p: {}, items: {}, first: 0, total: null, open: new Set() };
  const c = lg;
  if (c.loading) { if (older) c.wantOld = true; return; }
  if (!older && selectionIn(el)) return;
  let q = '';
  if (older) q = '&before=' + c.first;
  else if (c.total) {
    // from the first tool call still waiting for its result, else the last row: plain output grows
    let from = c.total - 1;
    for (let i = Math.max(c.first, c.total - 300); i < c.total; i++)
      if (c.items[i] && c.items[i].k === 'tool' && !c.items[i].done) { from = i; break; }
    q = '&from=' + from;
  }
  c.loading = true;
  const r = await fetch('/api/log?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) + q)
    .then((x) => x.json()).catch(() => null);
  c.loading = false;
  if (lg !== c || !r || !r.items) return;
  if (c.total != null && r.total < c.total) { lg = null; return loadLogItems(p); }   // the file was replaced
  const changed = !c.painted || older || r.total !== c.total || r.items.some((it) => JSON.stringify(c.items[it.i]) !== JSON.stringify(it));
  if (older || c.total == null) c.first = r.first;
  r.items.forEach((it) => { c.items[it.i] = it; });
  c.total = r.total;
  if (changed) paintLog(c, older);
  if (c.wantOld) { c.wantOld = false; if (c.first > 0) loadLogItems(p, true); }
}
byId('logbody').addEventListener('click', async (e) => {
  if (!lg || !e.target.closest) return;
  if (e.target.closest('[data-older]')) { const p = find(logKey); if (p) loadLogItems(p, true); return; }
  const b = e.target.closest('.ccopy');
  if (!b || b.dataset.copymsg == null) return;
  const ok = await copyText(lg.items[+b.dataset.copymsg].text);
  b.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { b.textContent = 'Copy'; }, 1400);
});
// rows and groups keep their open state when the list repaints
byId('logbody').addEventListener('toggle', (e) => {
  const d = e.target.dataset;
  const k = d && (d.g || (d.i != null ? +d.i : null));
  if (!lg || k == null) return;
  e.target.open ? lg.open.add(k) : lg.open.delete(k);
}, true);
const escA = (x) => esc(x).replace(/"/g, '&quot;');
// suggest-batch: deterministic lane analysis (plan-lanes.mjs), rendered in the drawer as grouped lists.
// The last run per scope ('*' = all projects, else a project name) stays in localStorage together with
// the plans you ticked (none by default), so reopening shows it at once. Re-run fetches a fresh analysis and clears the ticks.
let lanesRuns = {};
let lanesAllBusy = false;   // an all-projects request (/api/lanes-all) is on its way: ⚡ All stays disabled
try { lanesRuns = JSON.parse(localStorage.getItem('dash-lanes') || '{}'); } catch {}
const saveLanes = () => { try { localStorage.setItem('dash-lanes', JSON.stringify(lanesRuns)); } catch {} };
const lanesTitle = (scope) => '⚡ suggested launch batch — ' + (scope === '*' ? 'all projects' : scope);
// inline() turns #123 into a link to the repo of the plan opened last, and a link inside the
// clickable subtitle would also unfold it: the subtitle shows the text only
function noLinks(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  d.querySelectorAll('a').forEach((a) => a.replaceWith(a.textContent));
  return d.innerHTML;
}
// one plan of a recommended batch; plans started or archived since the run can no longer be ticked
function laneRowHtml(projName, b, run) {
  const k = projName + '/' + b.slug, pl = find(k), v = b.validation || {};
  const gone = !pl ? 'no longer listed' : pl.live || pl.worktree ? 'already started' : '';
  const areas = b.areas || [];
  // the skill takes the plan file as its argument, so bake it into the copied command
  const vcmd = '/skill-auto-validate-plan ' + (b.file || '.plans/' + b.slug + '.md');
  return '<div class="lrow' + (gone ? ' gone' : '') + '">' +
    '<input type="checkbox" aria-label="queue this plan" data-bpick="' + escA(k) + '" data-bproj="' + escA(projName) + '"' +
    (!gone && (run.on || []).includes(k) ? ' checked' : '') + (gone ? ' disabled' : '') + '>' +
    '<div class="t">' + (gone ? '<span class="lname">' : '<span class="plink lname" data-open="' + escA(k) + '">') + esc(b.slug) + '</span>' +
    // the title as a one-line subtitle; a click unfolds the full title and the summary
    (pl && (pl.title || pl.summary) ? '<div class="lsubt" role="button" tabindex="0" aria-expanded="false" data-lexp>' +
      (pl.title ? noLinks(inline(pl.title)) : 'details') + '</div>' : '') +
    (pl && pl.summary ? '<div class="ldesc">' + esc(pl.summary) + '</div>' : '') +
    '<div class="lmeta">' +
    (gone ? '<span class="chip live">' + gone + '</span>'
      : (v.claude || v.codex)
        ? '<span class="chip ok">✓ validated ' + (v.claude || 0) + '× claude · ' + (v.codex || 0) + '× codex</span>'
        : '<span class="chip warn copycmd" data-copy="' + escA(vcmd) + '" title="click to copy: ' + escA(vcmd) + '">not validated · copy command</span>') +
    // the watcher can start a waiting plan by itself while this plan runs on the same files
    (b.sharesWithWaiting || []).map((w) => '<span class="chip warn" title="' +
      escA((w.files || []).join(', ') + '; starts by itself when: ' + (w.conditions || []).join('; ')) + '">!! shares ' +
      (w.files || []).length + ' file(s) with waiting ' + esc(w.slug) + '</span>').join('') +
    '<span class="lareas" title="' + escA(areas.join(', ')) + '">' +
    esc(areas.slice(0, 3).join(' · ') || 'no areas') + (areas.length > 3 ? ' +' + (areas.length - 3) + ' more' : '') + '</span>' +
    '</div></div></div>';
}
// one project as a grouped card: header with a select-all tick, the batch rows, then folded extras
function laneCardHtml(p, run) {
  const look = escA(projLook(p.name).style);
  if (p.error) return '<div class="lcard pcx" style="' + look + '"><div class="lhead"><b>' + esc(p.name) + '</b></div>' +
    '<div class="lnote">⚠️ ' + esc(p.error) + '</div></div>';
  // a plan that is starting or waits in the launch line (the gate holds it) is no suggestion any more:
  // it leaves the batch and shows under In flight, also in an analysis saved before its launch
  const launching = (b) => { const pl = find(p.name + '/' + b.slug); return !!pl && (starting(pl) || inLine(pl)); };
  const all = p.recommendedBatch || [];
  const batch = all.filter((b) => !launching(b));
  const multi = (p.lanes || []).filter((l) => (l.members || []).length > 1);
  const fl = [...all.filter(launching).map((b) => {
    const pl = find(p.name + '/' + b.slug);
    return { slug: b.slug, autoRunStatus: starting(pl) ? 'starting' : 'in the launch line' };
  }), ...(p.inFlight || []).filter((f) => !all.some((b) => b.slug === f.slug && launching(b)))];
  const link = (s) => '<span class="plink" data-open="' + escA(p.name + '/' + s) + '">' + esc(s) + '</span>';
  let h = '<div class="lcard pcx" style="' + look + '"><div class="lhead">' +
    (batch.length ? '<input type="checkbox" aria-label="select all plans of ' + escA(p.name) + '" data-ball="' + escA(p.name) + '">' : '') +
    '<div class="lhtx"><b>' + esc(p.name) + '</b><span class="lstat">' + p.schedulableCount + ' ready · ' + p.laneCount +
    ' lanes · up to ' + p.maxParallel + ' in parallel' + (p.waitingCount > 0 ? ' · ' + esc(String(p.waitingCount)) + ' waiting' : '') +
    '</span></div></div>';
  h += batch.length ? batch.map((b) => laneRowHtml(p.name, b, run)).join('') : '<div class="lnote">Nothing to start right now.</div>';
  if (multi.length)
    h += '<details class="lmore" open><summary>One at a time — same files (' + multi.length + ')</summary><ul>' +
      multi.map((l) => '<li><span class="dim">' + esc(l.label || 'lane ' + l.lane) + ':</span> ' +
        (l.members || []).map((m) => link(m.slug || m)).join(' → ') + '</li>').join('') + '</ul></details>';
  if (fl.length)
    h += '<details class="lmore"><summary>In flight / awaiting review (' + fl.length + ')</summary><ul>' +
      fl.map((f) => '<li>' + link(f.slug) + ' <span class="dim">— ' +
        esc((f.autoRunStatus || '').split(/[.—]/)[0].trim()) + '</span></li>').join('') + '</ul></details>';
  // plans with a Waits for line the watcher has not seen met: never in the batch, the watcher starts them
  const wt = p.waiting || [];
  if (wt.length)
    h += '<details class="lmore"><summary>Waiting for a condition (' + wt.length + ')</summary><ul>' +
      wt.map((w) => '<li>' + link(w.slug) + ' <span class="dim">— ' + esc((w.conditions || []).join('; ')) + '</span>' +
        (w.note ? '<div class="dim">' + esc(w.note) + '</div>' : '') + '</li>').join('') + '</ul></details>';
  return h + '</div>';
}
function renderLanes(scope) {
  const run = lanesRuns[scope];
  const idle = [];
  let cards = '';
  for (const p of run.projects) {
    const empty = !p.error && !(p.recommendedBatch || []).length && !(p.inFlight || []).length && !(p.waiting || []).length &&
      !(p.lanes || []).some((l) => (l.members || []).length > 1);
    if (empty && scope === '*') idle.push(p.name);
    else cards += laneCardHtml(p, run);
  }
  byId('logbody').innerHTML = '<div class="lanes">' +
    '<div class="lbar"><div class="lsum"><b id="lcount"></b><span class="lsub">analyzed ' + ago(run.at) + '</span></div>' +
    '<button id="lrerun" title="Analyze the backlog again. Your ticks are cleared.">↻ Re-run</button>' +
    '<button class="primary" id="queueAll"></button></div>' +
    cards + (idle.length ? '<p class="lidle">Nothing to start in ' + idle.map(esc).join(', ') + '.</p>' : '') + '</div>';
  wireLanes(scope);
}
// queues the ticked plans (keys "<project>/<slug>") and closes the drawer
function queueBatches(keys) {
  for (const k of keys) {
    const pl = find(k);
    if (pl && !pl.live && !pl.worktree && !starting(pl) && !inLine(pl) && !pl.hold) picked.add(pl.key);
  }
  renderBar(); renderList(); closeLog();
}
// clicks inside the drawer: open a plan, copy a command, tick plans, queue the ticked ones, re-run
function wireLanes(scope) {
  const run = lanesRuns[scope], body = byId('logbody');
  const boxes = [...body.querySelectorAll('[data-bpick]')].filter((el) => !el.disabled);
  const relabel = () => {
    const n = boxes.filter((el) => el.checked).length, all = byId('queueAll');
    byId('lcount').textContent = boxes.length ? n + ' of ' + boxes.length + ' plans selected' : 'No plans can start now';
    all.textContent = n && n === boxes.length && n > 1 ? '✓ Queue all ' + n : '✓ Queue ' + n;
    all.disabled = !n;
    body.querySelectorAll('[data-ball]').forEach((el) => {
      const mine = boxes.filter((b) => b.dataset.bproj === el.dataset.ball), on = mine.filter((b) => b.checked).length;
      el.disabled = !mine.length;
      el.checked = !!mine.length && on === mine.length;
      el.indeterminate = on > 0 && on < mine.length;
    });
  };
  const remember = () => {
    const on = new Set(run.on || []);
    for (const el of boxes) el.checked ? on.add(el.dataset.bpick) : on.delete(el.dataset.bpick);
    run.on = [...on]; saveLanes(); relabel();
  };
  boxes.forEach((el) => el.addEventListener('change', remember));
  body.querySelectorAll('[data-ball]').forEach((el) => el.addEventListener('change', () => {
    for (const b of boxes) if (b.dataset.bproj === el.dataset.ball) b.checked = el.checked;
    remember();
  }));
  body.querySelectorAll('[data-lexp]').forEach((el) => {
    const flip = () => el.setAttribute('aria-expanded', el.closest('.lrow').classList.toggle('open'));
    el.addEventListener('click', flip);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  });
  body.querySelectorAll('[data-open]').forEach((el) =>
    el.addEventListener('click', () => {
      const k = el.dataset.open;
      if (!find(k)) return; // e.g. archived plans no longer listed
      selected = k; tabPreviewNext = true; renderList(); renderDetail(true); // drawer stays open for browsing
    }));
  body.querySelectorAll('[data-copy]').forEach((el) =>
    el.addEventListener('click', async () => {
      if (el.dataset.busy) return;
      const was = el.textContent, cmd = el.dataset.copy;
      el.dataset.busy = '1';
      const ok = await copyText(cmd);
      if (ok) el.textContent = '✓ copied';
      else {
        el.textContent = cmd;               // show the real command so ⌘C grabs it
        const r = document.createRange(); r.selectNodeContents(el);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      }
      setTimeout(() => { el.textContent = was; delete el.dataset.busy; }, 1600);
    }));
  byId('queueAll').addEventListener('click', () => queueBatches(boxes.filter((el) => el.checked).map((el) => el.dataset.bpick)));
  byId('lrerun').addEventListener('click', () => openLanes(scope, true));
  relabel();
}
// opens the drawer for one project or for all ('*'). Shows the remembered run unless fresh is set.
// For all projects the server refuses until each project has a lane checker; then a dialog gives the prompt that adds them.
// Plans in different repos never share files, so the batches of all projects just add up.
async function openLanes(scope, fresh) {
  logKey = null;
  setBack(null);
  const title = lanesTitle(scope);
  byId('logtitle').textContent = title;
  byId('logpane').classList.add('open');
  if (lanesRuns[scope] && !fresh) return renderLanes(scope);
  byId('logbody').textContent = 'analyzing plan backlog…';
  if (scope === '*') { lanesAllBusy = true; drawScopeBtn(); }
  let d;
  try { d = await (await fetch(scope === '*' ? '/api/lanes-all' : '/api/lanes?project=' + encodeURIComponent(scope))).json(); }
  catch (e) { d = { error: String(e) }; }
  // a project request that ends first leaves the all-projects flag set
  finally { if (scope === '*') lanesAllBusy = false; drawScopeBtn(); }
  // the drawer may show something else by now: then keep a good result, show nothing
  const here = byId('logtitle').textContent === title && byId('logpane').classList.contains('open');
  if (d.missing) {
    if (!here) return;
    closeLog();
    byId('seldlgt').textContent = '⚠️ Can’t suggest a batch for all projects';
    const note = byId('seldlgnote');
    note.textContent = d.missing.map((m) => m.name).join(', ') + (d.missing.length === 1 ? ' has' : ' have') +
      ' no lane checker (.claude/scripts/plan-lanes.mjs), so the dashboard can’t tell which plans can run in parallel. ' +
      'Copy this prompt into Claude Code to add ' + (d.missing.length === 1 ? 'it' : 'them') + ', then click ⚡ All again.';
    note.hidden = false;
    byId('seldlgbody').textContent = d.prompt;
    return byId('seldlg').showModal();
  }
  if (d.error) { if (here) byId('logbody').textContent = '⚠️ ' + d.error; return; }
  lanesRuns[scope] = { at: Date.now(), projects: scope === '*' ? d.projects : [{ ...d, name: scope }], on: [] };
  saveLanes();
  if (here) renderLanes(scope);
}
const openSuggest = (projName) => projName && openLanes(projName);
// a project pick asks for that project's batch; all projects and a group pick ask for all projects (no group endpoint)
const openSuggestAll = () => {
  if (byId('suggestAll').disabled) return;
  if (projScope && !projScope.startsWith('group:')) openLanes(projScope);
  else if (!lanesAllBusy) openLanes('*');
};
document.addEventListener('keydown', (e) => {
  if (tourState.tourStep >= 0) {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') tourGo(1);
    else if (e.key === 'ArrowLeft') tourGo(-1);
    return;
  }
  if (byId('demohost') && byId('onb').classList.contains('open') && /^Arrow(Left|Right)$/.test(e.key)) {
    guideState.demoScene = Math.min(2, Math.max(0, guideState.demoScene + (e.key === 'ArrowRight' ? 1 : -1)));
    return paintDemo();
  }
  if (e.key !== 'Escape') return;
  if (byId('hdmenu').matches(':popover-open')) return;   // Esc closes only the ⋯ menu (the browser closes it)
  if (byId('scopemenu').matches(':popover-open')) return;   // the same for the project picker
  if (byId('insperpop').matches(':popover-open')) return;   // the same for the period popover of Insights
  if (document.querySelector('dialog[open]')) return;   // Esc closes only the open dialog (the browser closes it), not the plan, the log or Files changed behind it
  if (e.target.closest && e.target.closest('.monaco-editor') && document.querySelector('.monaco-editor .find-widget.visible')) return;
  if (byId('onb').classList.contains('open')) return closeGuide();
  if (e.target.closest && e.target.closest('#chat')) return;   // Esc in the chat closes only its menu
  // Files changed fills the window; Esc goes back to the plan, as ‹ Plan does
  if (document.body.classList.contains('review') && !byId('logpane').classList.contains('open'))
    return byId('rback')?.click();
  if (byId('logpane').classList.contains('open')) return drawerBack ? drawerBack() : closeLog();
  // nothing else is open: Esc closes the open plan (not while typing in a box)
  if (selected && !(e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) goHome();
});
// a click on a picture in a chat message, one waiting to be sent, or one in a PR body shows it full size; a click or Esc closes it
document.addEventListener('click', (e) => {
  const im = e.target.closest && e.target.closest('.amsg .cimg img, #cimgs .cimg img, .ctimgs .cimg img, .prbody img.primg');
  if (!im) return;
  e.preventDefault(); e.stopPropagation();
  const v = document.createElement('div');
  v.className = 'imgview';
  v.innerHTML = '<img alt="' + escA(im.alt) + '">';
  v.firstChild.src = im.src;
  const close = () => { v.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); close(); } };
  v.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(v);
}, true);
// the empty home screen: no plan open, no drawer
// on the board it closes the plan panel and stays on the board
function goHome() { closeLog(); selected = null; applyView(); renderList(); renderDetail(false); renderBoard(); }
initLeftMenu({
  get byId() { return byId; }, get find() { return find; }, get state() { return state; },
  get matchesQ() { return matchesQ; }, get visibleWts() { return visibleWts; },
  get renderList() { return renderList; }, get renderBoard() { return renderBoard; },
});
byId('suggestAll').addEventListener('click', openSuggestAll);
let lastStateRaw = '', firstPaint = false, ticking = false;
const connMsg = (m) => {
  const el = byId('connmsg');
  el.textContent = m || '';
  el.style.display = m ? '' : 'none';
};
// A cold /api/state builds every plan in every project and can take ~9s — far longer
// than the 5s tick. Without this guard the ticks pile up and their responses can land
// out of order, repainting the list from a stale payload.
async function refresh() {
  if (ticking) return;
  ticking = true;
  try { await refreshOnce(); } finally { ticking = false; }
}
async function refreshOnce() {
  // This used to be a bare unguarded await on fetch('/api/state'). A rejected
  // fetch (the server restarts under launchd --watch) or any non-200 made the very
  // first refresh() throw, so renderList() never ran even once and the page sat on
  // its static markup — an empty sidebar that looks exactly like "no plans".
  let raw;
  try {
    const res = await fetch('/api/state');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    raw = await res.text();
  } catch (e) {
    connMsg('⚠️ reconnecting… ' + String((e && e.message) || e));
    if (!firstPaint) byId('side').innerHTML =
      '<div class="dim" style="padding:14px">waiting for the server…</div>';
    return; // leave lastStateRaw alone: a failed tick must not suppress the next good one
  }
  byId('clock').textContent = new Date().toLocaleTimeString();
  // Most ticks carry a byte-identical payload, and repainting one of those is
  // pure destruction: it rebuilds the whole list and detail pane and throws away
  // the user's selection. Repaint only on a real change, and if something is
  // selected right now, leave it alone and take the change on a later tick.
  // The very first paint always goes through — there is nothing to protect yet,
  // and a stray selection must not be able to leave the dashboard blank.
  if (raw !== lastStateRaw && (!firstPaint || !selectionLive())) {
    let next;
    try {
      next = JSON.parse(raw);
      if (!Array.isArray(next)) throw new Error('expected an array of projects');
    } catch (e) {
      // e.g. the 500 path returning {error}. Report it and keep lastStateRaw unset,
      // so a later good payload still repaints instead of being deduped away.
      connMsg('⚠️ bad /api/state payload — ' + String((e && e.message) || e));
      return;
    }
    state = next;
    // a bell save of the last 15 s wins over an answer that started before it, until the server state agrees
    applyMuteLocal(state, muteLocal, Date.now());
    // a picked project or group that is gone falls back to all projects; the next syncUrl() replaces the URL
    const sv = scopeValid(projScope, state);
    if (sv !== projScope) { projScope = sv; saveScope(); }
    // the open plan left the pick (its project left the picked group): the pick follows the plan, as when it opens
    const sp = selected && state.find((s) => s.plans.some((pl) => s.name + '/' + pl.slug === selected) || (s.worktrees || []).some((w) => s.name + '/' + w.slug === selected)
      || (!!s.upgradeChat && s.name + '/' + s.upgradeChat.slug === selected) || (s.chats || []).some((c) => s.name + '/' + c.slug === selected));
    if (sp && !scopeHas(projScope, sp.name, state)) { projScope = scopeFor(projScope, sp.name, state); saveScope(); }
    plans = state.flatMap((proj) => proj.plans.map((p) => ({
      ...p, pr: p.pr || knownPr[proj.name + '/' + p.slug] || null, project: proj.name, client: proj.client,
      hasPipeline: proj.hasPipeline, fastLaunch: !!proj.fastLaunch, modes: proj.modes, launchers: proj.launchers, issuesUrl: proj.issuesUrl,
      prError: proj.prError,
    })));
    // a worktree item looks like a plan to the PR tabs: key, slug ("wt.<name>"), file, title, pr
    wts = state.flatMap((proj) => (proj.worktrees || []).map((w) => {
      const key = proj.name + '/' + w.slug;
      return { ...w, kind: 'wt', key, file: w.name, title: w.pr ? w.pr.title : w.branch || w.name,
        pr: w.pr || knownPr[key] || null, worktree: true, wtPath: w.path, tags: [], status: null,
        project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError };
    }).sort((a, b) => (b.agent === 'working') - (a.agent === 'working')   // working first, then the latest active
      || (Date.parse(b.lastActive || b.committedAt) || 0) - (Date.parse(a.lastActive || a.committedAt) || 0)));
    // the chat of the last bootstrap upgrade run (💬 on the project row): an item with a session but no plan file
    // its PR (from the PR list, with state and base) gets the same PR view and Files tab as a worktree's
    ups = state.flatMap((proj) => proj.upgradeChat ? [((u, key) => ({ ...u, kind: 'upgrade', key, file: u.slug,
      title: u.pr && u.pr.title || 'bootstrap upgrade ' + u.hash.slice(0, 8), pr: (u.pr && u.pr.state ? u.pr : null) || knownPr[key] || null,
      wtPath: u.worktree, worktree: false, sessions: [{ id: u.session }], tags: [], status: null,
      project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError }))(proj.upgradeChat, proj.name + '/' + proj.upgradeChat.slug)] : []);
    // the project chats of the ⌘N sheet: a chat in the repo root with no plan file and no PR
    pcs = state.flatMap((proj) => (proj.chats || []).map((c) => ({ ...c, kind: 'chat', key: proj.name + '/' + c.slug, file: c.slug,
      worktree: false, sessions: [], tags: [], status: null, pr: null, asked: true,
      project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError }))).sort(byLastActive);
    for (const p of [...plans, ...wts, ...ups, ...pcs]) if (p.pr) knownPr[p.key] = p.pr;
    // don't clobber the pane (and steal focus) while the user is typing or ticking in it; a clicked radio (the Lane switch) is no typing
    const typing = byId('detail').contains(document.activeElement) && detailTyping(document.activeElement);
    drawScopeBtn();   // the picker label and the ⚡ button follow the state
    drawChatsBtn();
    if (byId('scopemenu').matches(':popover-open')) drawScopeMenu();   // an open picker list keeps its counts current
    checkAlerts();
    // a link with ?sel= opens a plan that may sit in a folded project or far down the list
    const reveal = !firstPaint && selected;
    if (reveal) revealInSide(selected);
    renderList();
    if (reveal) scrollToSelected();
    // a tab goes only when its project is in the state and its plan is not; the dots follow the state
    const kept = tabsPrune(sessionTabs, (k) => !!find(k), state.map((s) => s.name));
    if (kept.length !== sessionTabs.length) { sessionTabs = kept; saveTabs(); }
    drawSessionTabs();
    if (paletteOpen()) paletteDraw(true);   // an open palette lists the plans of this state; the picked row stays picked
    // only a change of the open item draws its view again: a tick of another plan's run (its token count) does not
    if (selected && !typing) { if (detailSig(selected, find(selected)) !== lastDetailSig) renderDetail(false); }
    else if (!selected) renderEmptyDetail();
    renderBoard();
    // the chip colours follow projLook() of the new state; a state with the same colours keeps the page (and its tooltip)
    if (routerState.pageNow === 'insights') { projLook(''); if (projLookKey !== insState.insLookDrawn || insPrKey() !== insState.insPrDrawn) renderInsights(); }
    if (!firstPaint && !state.length && !byId('onb').classList.contains('open')) {
      let closed = null;
      try { closed = sessionStorage.getItem('dash-guide-closed'); } catch {}
      if (!closed) openGuide(0);
    }
    renderBar();
    paintSync();
    lastStateRaw = raw;   // only once a full repaint has actually landed
    firstPaint = true;
  }
  connMsg('');
  if (logKey) loadLog();
  // every good tick: the chain changes with each run and PR, and an edit of ledger.md does not change /api/state
  renderChecklist();
}
// --- session tabs ---
// Each plan or worktree item you open becomes a tab in the strip in the header row. A tab is its key
// ("<project>/<slug>"). Closing a tab never stops an agent or a run. These pure functions take and give
// plain lists, so the test can run them without the page.
/** Gives the list with key added at the end. Gives the same list when key is in it. */
function tabsOpen(tabs, key) { return tabs.includes(key) ? tabs : [...tabs, key]; }
/**
 * Gives { tabs, preview } after a look at key from the list (a sidebar row, a board card). The preview
 * tab is one tab that the next look replaces, so browsing makes no new tabs. A key in the list keeps
 * the list and the preview as they are. Else key takes the place of the preview tab, or goes at the end.
 */
function tabsPreview(tabs, preview, key) {
  if (tabs.includes(key)) return { tabs, preview };
  const i = preview == null ? -1 : tabs.indexOf(preview);
  return { tabs: i < 0 ? [...tabs, key] : tabs.map((k, n) => (n === i ? key : k)), preview: key };
}
/** Gives { tabs, next }: the list without key, and the key to show next (right, else left, else null). */
function tabsClose(tabs, key) {
  const i = tabs.indexOf(key);
  if (i < 0) return { tabs, next: null };
  const rest = tabs.filter((k) => k !== key);
  return { tabs: rest, next: rest[i] ?? rest[i - 1] ?? null };
}
/** Gives the key of tab n (1-based). n 9 gives the last tab. Out of range gives null. */
function tabAt(tabs, n) { return (n === 9 ? tabs[tabs.length - 1] : tabs[n - 1]) ?? null; }
/** Gives the key d places (1 or -1) from key, with wrap-around. A key not in the list gives the first tab. */
function tabStep(tabs, key, d) {
  if (!tabs.length) return null;
  const i = tabs.indexOf(key);
  return i < 0 ? tabs[0] : tabs[(i + d + tabs.length) % tabs.length];
}
/** Gives the list without the keys that known() rejects while their project is in projects. Other keys stay. */
function tabsPrune(tabs, known, projects) {
  return tabs.filter((k) => known(k) || !projects.includes(k.split('/')[0]));
}
/** Gives the keys that known() accepts, in order: the tabs that show and get a number. */
function tabsShown(tabs, known) { return tabs.filter((k) => known(k)); }
/** Gives a clean tab list from the saved JSON text: strings only, no duplicates. Bad text gives []. */
function tabsLoad(raw) {
  let v;
  try { v = JSON.parse(raw); } catch { return []; }
  return Array.isArray(v) ? v.filter((k, i) => typeof k === 'string' && v.indexOf(k) === i) : [];
}
/** Gives the list with key moved next to target: before it, or after it when after is true.
 *  A key or target not in the list, or key === target, gives the same list. */
function tabsMove(tabs, key, target, after) {
  if (key === target || !tabs.includes(key) || !tabs.includes(target)) return tabs;
  const rest = tabs.filter((k) => k !== key);
  const i = rest.indexOf(target) + (after ? 1 : 0);
  return [...rest.slice(0, i), key, ...rest.slice(i)];
}
/** Gives the closed-tab stack with key on top, an older copy of key removed, at most 10 keys. */
function closedPush(closed, key) { return [...closed.filter((k) => k !== key), key].slice(-10); }
/** Gives the recently-used list with key first, an older copy of key removed, at most 50 keys. */
function mruTouch(mru, key) { return mru[0] === key ? mru : [key, ...mru.filter((k) => k !== key)].slice(0, 50); }
/** Gives the shown tabs in the order of last use (as VS Code's Ctrl+Tab): the used tabs newest first,
 *  then the tabs never opened in strip order. */
function tabsByUse(shown, mru) {
  const used = mru.filter((k) => shown.includes(k));
  return [...used, ...shown.filter((k) => !used.includes(k))];
}
/** Gives the place to highlight first in the Ctrl+Tab switcher of list: the tab before the open one
 *  (back is true: the oldest tab). When no tab of the list is open, the first (back: the last) tab. */
function switchStart(list, open, back) {
  if (!list.length) return -1;
  if (back) return list.length - 1;
  return list[0] === open ? Math.min(1, list.length - 1) : 0;
}
/** Gives the saved views of the tabs from the JSON text: { key: { tab, file } }, only for the keys in tabs.
 *  A bad text or a bad entry is left out. */
function viewsLoad(raw, tabs) {
  let v;
  try { v = JSON.parse(raw); } catch { return {}; }
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const k of tabs) {
    const e = v[k];
    if (!e || typeof e.tab !== 'string') continue;
    out[k] = { tab: e.tab, file: typeof e.file === 'string' ? e.file : null };
  }
  return out;
}
/** Gives the tab list after a bulk close from the tab menu of key. only: the tabs the strip shows (the project pick);
 *  the tabs it hides ("+N other") stay. what: 'others' closes the shown tabs but key, 'right' the shown tabs right of key,
 *  'all' every shown tab. Gives { tabs, closed } (closed in strip order). A key that does not show closes nothing. */
function tabsCloseMany(tabs, shown, key, what) {
  const i = shown.indexOf(key);
  if (i < 0) return { tabs, closed: [] };
  const closed = what === 'all' ? shown : what === 'right' ? shown.slice(i + 1) : shown.filter((k) => k !== key);
  return { tabs: tabs.filter((k) => !closed.includes(k)), closed };
}
// --- end session tabs ---
let sessionTabs = [];
try { sessionTabs = tabsLoad(localStorage.getItem('dash-tabs')); } catch {}
// the preview tab: the next plan opened from the list takes its place; a click on it or a chat message keeps it
let previewTab = null;
try { previewTab = localStorage.getItem('dash-tab-preview'); } catch {}
if (!sessionTabs.includes(previewTab)) previewTab = null;
let tabPreviewNext = false;   // set just before renderDetail by an open that only looks (a sidebar row, a board card)
let closedTabs = [];   // in memory only: Ctrl+Shift+T after a reload has nothing to reopen
// the tabs in the order of last use, for Ctrl+Tab; kept across reloads
let tabMru = [];
try { tabMru = tabsLoad(localStorage.getItem('dash-tab-mru')).filter((k) => sessionTabs.includes(k)); } catch {}
/** Puts key first in the recently-used list and saves the list when it changed. */
function touchTab(key) {
  const was = tabMru;
  tabMru = mruTouch(tabMru, key);
  if (tabMru !== was) try { localStorage.setItem('dash-tab-mru', JSON.stringify(tabMru.filter((k) => sessionTabs.includes(k)))); } catch {}
}
// what each tab showed last (Plan or Files changed, and the open file), so a switch back or a reload opens it again.
// The address bar keeps it only for the open plan.
try {
  const views = viewsLoad(localStorage.getItem('dash-tab-views'), sessionTabs);
  for (const [k, v] of Object.entries(views)) {
    if (prTab[k] == null) prTab[k] = v.tab;
    if (v.file && prFile[k] == null) prFile[k] = v.file;
  }
} catch {}
/** Saves what the open tabs show now (their Plan or Files tab and their open file). */
function saveTabViews() {
  const out = {};
  for (const k of sessionTabs) if (prTab[k]) out[k] = { tab: prTab[k], file: prFile[k] || null };
  try { localStorage.setItem('dash-tab-views', JSON.stringify(out)); } catch {}
}
const saveTabs = () => {
  if (!sessionTabs.includes(previewTab)) previewTab = null;
  try {
    localStorage.setItem('dash-tabs', JSON.stringify(sessionTabs));
    previewTab ? localStorage.setItem('dash-tab-preview', previewTab) : localStorage.removeItem('dash-tab-preview');
  } catch {}
};
/** True when a click on key at now is the second click of a double-click: the same row within 400 ms. */
function sideDoubleClick(last, key, now) { return last.key === key && now - last.at < 400; }
/** Makes the preview tab of key a kept tab. A key that is not the preview changes nothing. */
function keepTab(key) {
  if (key == null || key !== previewTab) return;
  previewTab = null; saveTabs(); drawSessionTabs();
}
// the status word of a tab: what the agent or the run does now, and whose turn it is
function tabStatus(p) {
  if (p.chatWaits) return ['bad', 'asks you'];
  if (p.kind === 'wt') return p.agent === 'working' ? ['live', 'working'] : ['', 'idle'];
  if (p.kind === 'upgrade') return p.chatting ? ['live', 'working'] : ['', 'idle'];
  if (p.kind === 'chat') return p.chatting ? ['live', 'working'] : chatAnswered.has(p.key) ? ['ok', 'answered'] : ['', 'idle'];
  if (p.chatting || p.live || starting(p) || inLine(p) || outOf(p) === 'running') return ['live', 'working'];
  if (notStarted(p) || outOf(p) === 'failed') return ['bad', 'failed'];
  if (outOf(p) === 'needs-you') return ['ok', 'your turn'];
  if (chatAnswered.has(p.key)) return ['ok', 'answered'];
  if (p.pr && p.pr.state === 'MERGED') return ['', 'merged'];
  return ['', 'idle'];
}
// the readable name of a tab: the plan or PR title without the date the file name starts with
const tabTitle = (p) => String(p.title && p.title !== p.slug ? p.title : p.slug || p.file || '').replace(/^\d{8}-\d{6}-/, '');
/** Gives the label HTML of a tab: the project pill, then the PR number, or the title when the plan has no PR,
 *  then the status as a colored dot (the word is in its tooltip and for screen readers). The tab is short,
 *  so many tabs fit in the header row; the full title is in the tab's tooltip. */
function tabLabelHtml(p) {
  const [stc, stw] = tabStatus(p);
  return projPill(p.project) + (p.pr ? '<span class="stabpr">#' + esc(String(p.pr.number)) + '</span>'
    : '<span class="stabn">' + esc(tabTitle(p)) + '</span>') +
    '<span class="dot stabdot ' + stc + '" title="' + escA(stw) + '"></span><span class="srt">' + esc(stw) + '</span>';
}
// only the tabs of the pick show and get a number; the other tabs stay open, hidden
const shownTabs = () => tabsShown(sessionTabs, (k) => !!find(k) && scopeHas(projScope, find(k).project, state));
const IS_MAC = /Mac/.test(navigator.platform);
// the key hint of the tab at index i of n tabs: ⌃1–⌃8, and ⌃9 on the last one after the 8th
const tabHint = (i, n) => !IS_MAC ? '' : i === n - 1 && n > 8 ? '⌃9' : i < 8 ? '⌃' + (i + 1) : '';
// the dot of a tab or a palette row: a working worktree agent, a chat that asks you, else the run's dot
const sessionDot = (p) => p.kind === 'wt' ? (p.agent === 'working' ? 'live' : '') : p.chatWaits ? 'warn'
  : p.kind === 'upgrade' || p.kind === 'chat' ? (p.chatting ? 'live' : '') : dotClass(p);
/** Gives [attribute, key] of a tab-strip button (its go or close control), or null for any other element. */
const tabControlOf = (el) => !el || !el.dataset ? null : el.dataset.goTab != null ? ['data-go-tab', el.dataset.goTab]
  : el.dataset.closeTab != null ? ['data-close-tab', el.dataset.closeTab] : null;
/** Gives the tab-strip button that tabControlOf() named, or null when the strip has none. */
const findTabControl = (c) => !c ? null
  : [...byId('stabs').querySelectorAll('[' + c[0] + ']')].find((el) => el.getAttribute(c[0]) === c[1]) || null;
let stabsShownSel = null;   // the open tab that the strip last scrolled into view
/** Draws the tab strip from the shown tabs. The tab of the open plan is marked. */
function drawSessionTabs() {
  const S = byId('stabs');
  if (!S) return;
  const list = shownTabs();
  // the button that has the focus, so the redraw can give it back
  const a = S.contains(document.activeElement) ? document.activeElement : null;
  const focused = tabControlOf(a);
  // the open tabs that the pick hides: one "+N other" button brings them back (all projects)
  const hidden = sessionTabs.filter((k) => !!find(k) && !list.includes(k));
  S.hidden = !list.length && !hidden.length;
  S.innerHTML = list.map((key, i) => {
    const p = find(key), on = key === selected, prev = key === previewTab;
    const hint = tabHint(i, list.length);
    return '<div class="stab' + (on ? ' on' : '') + (prev ? ' prev' : '') + '" role="presentation" draggable="true" data-drag-tab="' + escA(key) + '">' +
      '<button class="stabgo" data-go-tab="' + escA(key) + '"' + (on ? ' aria-current="true"' : '') + ' title="' +
        escA((p.title || p.file) + ' · ' + tabStatus(p)[1] + (hint ? ' · ' + hint : '') + '\n' + p.file +
          (prev ? '\nPreview: the next plan you open from the list takes this tab. Click the tab to keep it.' : '')) + '">' +
      tabLabelHtml(p) + '</button>' +
      '<button class="stabx" data-close-tab="' + escA(key) + '" aria-label="Close tab" title="Close tab' + (IS_MAC ? ' (⌃W)' : '') + '">×</button></div>';
  }).join('') + (hidden.length ? '<button class="stabmore" data-scope-all title="' + escA('Open tabs of other projects (click: all projects):\n' +
    hidden.map((k) => find(k).project + ' · ' + tabTitle(find(k))).join('\n')) + '">+' + hidden.length + ' other</button>' : '');
  S.querySelector('[data-scope-all]')?.addEventListener('click', () => setProjScope(''));
  S.querySelectorAll('[data-go-tab]').forEach((el) => el.addEventListener('click', () => { keepTab(el.dataset.goTab); openSession(el.dataset.goTab); }));
  S.querySelectorAll('[data-close-tab]').forEach((el) => el.addEventListener('click', () => closeSession(el.dataset.closeTab)));
  // a newly opened tab comes into view (a redraw for a state tick keeps the strip where you scrolled it),
  // and the strip keeps the keyboard focus the redraw took away
  const cur = S.querySelector('.stab.on .stabgo');
  if (cur && selected !== stabsShownSel) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  stabsShownSel = cur ? selected : null;
  if (a) (findTabControl(focused) || cur)?.focus();
}
/** Opens the plan or worktree item of key, as a click on its sidebar row does. A folded project
 *  or a search that hides the plan opens, so the side list shows the open plan, as an alert does. */
function openSession(key) {
  if (key === selected) return;
  selected = key; revealInSide(key); renderList(); renderDetail(true); scrollToSelected();
  if (boardOn) renderBoard();
}
/** Closes the tab of key (default: the open plan). The plan stays in the sidebar; its run goes on. */
function closeSession(key = selected) {
  const shown = shownTabs();
  if (key == null || !shown.includes(key)) return;
  const { next } = tabsClose(shown, key);
  sessionTabs = sessionTabs.filter((k) => k !== key);
  closedTabs = closedPush(closedTabs, key);
  saveTabs();
  if (key !== selected) return drawSessionTabs();
  if (next) openSession(next); else goHome();
}
/** Closes many tabs from the tab menu of key (see tabsCloseMany): only the tabs of the project pick.
 *  When the open plan closes, key opens (Close all: the home page). */
function closeSessions(key, what) {
  const { tabs, closed } = tabsCloseMany(sessionTabs, shownTabs(), key, what);
  if (!closed.length) return;
  sessionTabs = tabs;
  for (const k of closed) closedTabs = closedPush(closedTabs, k);
  saveTabs();
  if (!closed.includes(selected)) return drawSessionTabs();
  if (what !== 'all') openSession(key); else goHome();
}
// right-click on a tab: Close, Close others, Close to the right, Close all, as in VS Code.
// Only the tabs of the project pick close; the "+N other" tabs stay open.
byId('stabs').addEventListener('contextmenu', (e) => {
  const t = e.target.closest && e.target.closest('[data-drag-tab]');
  if (!t) return;
  e.preventDefault();
  const key = t.dataset.dragTab, shown = shownTabs(), i = shown.indexOf(key), M = byId('tabmenu');
  const item = (what, label, off) => '<button role="menuitem" data-tabmenu="' + what + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';
  M.innerHTML = item('one', 'Close' + (IS_MAC ? ' <kbd>⌃W</kbd>' : '')) + item('others', 'Close others', shown.length < 2) +
    item('right', 'Close to the right', i === shown.length - 1) + '<hr>' + item('all', 'Close all');
  M.dataset.key = key;
  M.style.left = Math.min(e.clientX, innerWidth - 220) + 'px';
  M.style.top = e.clientY + 'px';
  if (!M.matches(':popover-open')) M.showPopover();
  M.querySelector('button:not([disabled])')?.focus();
});
// a manual popover: on macOS the right-click opens the menu on mouse down, and an auto popover took the mouse up
// as a click outside and closed at once. This menu closes on a press outside it, Esc or a blur (not on a scroll:
// the press on a tab can scroll the strip).
const tabMenuHide = () => { const M = byId('tabmenu'); if (M.matches(':popover-open')) M.hidePopover(); };
document.addEventListener('pointerdown', (e) => { if (!byId('tabmenu').contains(e.target)) tabMenuHide(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && byId('tabmenu').matches(':popover-open')) { e.preventDefault(); e.stopPropagation(); tabMenuHide(); } }, true);
window.addEventListener('blur', tabMenuHide);
byId('tabmenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tabmenu]'), M = byId('tabmenu');
  if (!b || b.disabled) return;
  M.hidePopover();
  if (b.dataset.tabmenu === 'one') closeSession(M.dataset.key); else closeSessions(M.dataset.key, b.dataset.tabmenu);
});
/** Moves the open plan's tab d places (1 or -1) along the strip, without wrap-around. */
function moveSession(d) {
  const shown = shownTabs(), i = shown.indexOf(selected), j = i + d;
  if (i < 0 || j < 0 || j >= shown.length) return;
  keepTab(selected);
  sessionTabs = tabsMove(sessionTabs, selected, shown[j], d > 0); saveTabs(); drawSessionTabs();
}
// drag a waiting row of the Starting list onto another one to start it before (upper half) or after (lower half) it
const dropBelow = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
const clearDropMarks = () => byId('runstrip').querySelectorAll('.dropt, .dropb').forEach((el) => el.classList.remove('dropt', 'dropb'));
byId('runstrip').addEventListener('dragstart', (e) => {
  const t = e.target.closest && e.target.closest('[data-drag-start]');
  if (!t) return;
  startDrag = t.dataset.dragStart;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', startDrag);
  t.classList.add('dragging');
});
byId('runstrip').addEventListener('dragover', (e) => {
  const t = startDrag && e.target.closest('[data-drag-start]');
  clearDropMarks();
  if (!t || t.dataset.dragStart === startDrag) return;
  e.preventDefault();
  t.classList.add(dropBelow(t, e) ? 'dropb' : 'dropt');
});
byId('runstrip').addEventListener('drop', async (e) => {
  const t = startDrag && e.target.closest('[data-drag-start]');
  if (!t) return;
  e.preventDefault();
  const key = startDrag, dir = dropBelow(t, e) ? 'down' : 'up';
  // the whole order of all projects: the rows that the picker or the search hides keep their places
  const r = await post('/api/start-order', { order: moveNext(startKeys(), key, t.dataset.dragStart, dir, shownStartKeys()) });
  if (r.ok) refresh(); else alert('⚠️ ' + (r.error || 'The start order was not saved.'));
});
byId('runstrip').addEventListener('dragend', () => {
  startDrag = null;
  byId('runstrip').querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
  clearDropMarks();
  if (stripStale) { stripStale = false; renderList(); }
});
// drag a tab onto another tab to move it there: the left half of a tab puts it before, the right half after
let dragTab = null;
const dropSide = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
byId('stabs').addEventListener('dragstart', (e) => {
  const t = e.target.closest && e.target.closest('[data-drag-tab]');
  if (!t) return;
  dragTab = t.dataset.dragTab;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragTab);
  t.classList.add('dragging');
});
byId('stabs').addEventListener('dragover', (e) => {
  const t = dragTab && e.target.closest('[data-drag-tab]');
  byId('stabs').querySelectorAll('.dropl, .dropr').forEach((el) => el.classList.remove('dropl', 'dropr'));
  if (!t || t.dataset.dragTab === dragTab) return;
  e.preventDefault();
  t.classList.add(dropSide(t, e) ? 'dropr' : 'dropl');
});
byId('stabs').addEventListener('drop', (e) => {
  const t = dragTab && e.target.closest('[data-drag-tab]');
  if (!t) return;
  e.preventDefault();
  keepTab(dragTab);
  sessionTabs = tabsMove(sessionTabs, dragTab, t.dataset.dragTab, dropSide(t, e)); saveTabs(); drawSessionTabs();
});
byId('stabs').addEventListener('dragend', () => {
  dragTab = null;
  byId('stabs').querySelectorAll('.dragging, .dropl, .dropr').forEach((el) => el.classList.remove('dragging', 'dropl', 'dropr'));
});
/** Opens the last closed tab that still exists and is not open. */
function reopenSession() {
  while (closedTabs.length) {
    const key = closedTabs.pop();
    if (find(key) && !sessionTabs.includes(key)) return openSession(key);
  }
}
/** Opens tab n (1-based; 9 is the last tab). */
function switchSession(n) {
  const key = tabAt(shownTabs(), n);
  if (key != null) openSession(key);
}
/** Opens the tab d places (1 or -1) from the open one, with wrap-around. */
function nextSession(d) {
  const key = tabStep(shownTabs(), selected, d);
  if (key != null) openSession(key);
}
// --- Ctrl+Tab switcher, as in VS Code: the tabs in the order of last use. Ctrl+Tab once and let go:
// the tab you had open before. Hold Ctrl and press Tab again: go down the list; Shift+Tab goes up.
// Letting go of Ctrl opens the highlighted tab; Esc or a click outside closes the list.
let tabSw = null;   // { list, i, timer } while Ctrl is held after Ctrl+Tab
const tabSwBox = (() => {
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
})();
function tabSwDraw() {
  tabSwBox.innerHTML = '<div class="tabswh">Recently used tabs</div>' + tabSw.list.map((key, i) => {
    const p = find(key);
    return '<div class="tabswi' + (i === tabSw.i ? ' on' : '') + '" role="option" aria-selected="' + (i === tabSw.i) + '" data-sw="' + i + '">' +
      tabLabelHtml(p) + '<span class="tabswt">' + esc(tabTitle(p)) + '</span>' + (key === selected ? '<span class="dim">open</span>' : '') + '</div>';
  }).join('');
  tabSwBox.querySelector('.tabswi.on')?.scrollIntoView({ block: 'nearest' });
}
/** Ctrl+Tab (back: Ctrl+Shift+Tab): opens the switcher, or moves its highlight one row. */
function tabSwStep(back) {
  if (!tabSw) {
    const list = tabsByUse(shownTabs(), tabMru);
    const i = switchStart(list, selected, back);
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
function tabSwEnd(go) {
  if (!tabSw) return;
  const { list, i, timer } = tabSw;
  clearTimeout(timer); tabSw = null; tabSwBox.hidden = true;
  if (go && list[i] != null && find(list[i])) openSession(list[i]);
}
document.addEventListener('keyup', (e) => { if (tabSw && e.key === 'Control') tabSwEnd(true); }, true);
window.addEventListener('blur', () => tabSwEnd(false));
document.addEventListener('mousedown', (e) => { if (tabSw && !tabSwBox.contains(e.target)) tabSwEnd(false); }, true);
// --- command palette ---
// ⌘K (Ctrl+K off macOS) finds plans and worktree items and runs the header actions.
/** Sorts chats by their last activity, the latest first; a chat with no time goes last. */
function byLastActive(a, b) {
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
    projPill(p.project) + '<b>' + (chat ? '💬 ' : '') + esc(tabTitle(p)) + '</b><span class="chip stabst ' + stc + '">' + esc(stw) + '</span>' +
    (p.archived ? '<span class="chip">📦 archived</span>' : '') + '</div>' +
    '<div class="pal2 dim">' + facts.filter(Boolean).map(esc).join(' · ') + '</div></div>' +
    (chat ? '<button type="button" class="palarch" data-palarch="' + escA(p.key) + '" tabindex="-1" title="' +
      (p.archived ? 'Show this chat in Chats again' : 'Move this chat to Archived (the transcript stays)') + '">' +
      (p.archived ? '↩ Unarchive' : '📦 Archive') + '</button>' : '');
}
/** Archives (or unarchives) the project chat `key` from the palette row; the palette stays open and draws again. */
async function paletteArchive(key) {
  const p = find(key);
  if (!p || p.kind !== 'chat') return;
  const r = await post('/api/project-chat/archive', { project: p.project, slug: p.slug, archived: !p.archived });
  if (!r || !r.ok) return;
  if (!p.archived && shownTabs().includes(p.key)) closeSession(p.key);
  await refresh();
  if (paletteOpen()) { byId('palq').focus(); paletteDraw(true); }
}
// the open plan's PR view switch, as the Plan · PR / Files changed buttons do
const palettePrTab = (tab) => { prTab[selected] = tab; lastPrDraw = null; renderDetail(false); };
const openHasPr = () => { const p = find(selected); return !!(p && p.pr); };
const PALETTE_ACTIONS = [
  { id: 'new', label: 'New session: ask or plan', keys: IS_MAC ? '⌃N' : 'Alt+N', run: () => openNewSession() },
  { id: 'chats', label: 'Chats: show all', run: () => openSearch('chat') },
  { id: 'board', label: 'Board', run: () => byId('boardBtn').click() },
  { id: 'scout', label: 'Scout', run: () => byId('scoutBtn').click() },
  { id: 'checklist', label: 'Checklist', run: () => byId('checkBtn').click() },
  { id: 'fleet', label: 'Fleet', run: () => byId('fleetBtn').click() },
  { id: 'note', label: 'Sticky note: show or hide', run: () => byId('noteBtn').click() },
  { id: 'settings', label: 'Settings', run: () => openSettings() },
  { id: 'guide', label: 'Add project', run: () => openGuide(1) },
  { id: 'chat', label: 'Chat: type a message', run: () => focusChat(), when: () => hasChat(find(selected)) },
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
const paletteOpen = () => !byId('palette').hidden;
/** Opens the palette with an empty query; mode 'chat' lists only the project chats. When it is open already
 *  in the same mode, selects the query text. */
function openSearch(mode = '') {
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
function closeSearch(back) {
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
          (to === 'Archived' ? '📦 Drop here to archive' : '↩ Drop here to unarchive') + '</div>');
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
function paletteDraw(keep) {
  if (palDrag) return;
  const inp = byId('palq'), L = byId('pall');
  const onlyChats = paletteMode === 'chat';
  const acts = onlyChats ? [] : PALETTE_ACTIONS.filter((a) => !a.when || a.when());
  const was = keep ? paletteRows[palettePick] : null;
  // the chats first: they are few, and the 50-row cap must not cut them behind many plans
  const items = onlyChats ? pcs : [...pcs, ...plans, ...wts];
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
      (onlyChats && !pcs.length ? 'No chats yet. Press ＋ (' + (IS_MAC ? '⌃N' : 'Alt+N') + ') to ask about a project.' : 'No matches') + '</div>';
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
      return hd + head + '<span class="palk">New</span><b>＋ ' + (q ? 'New chat: “' + esc(q) + '”' : 'New chat') + '</b><kbd>' + (IS_MAC ? '⌃N' : 'Alt+N') + '</kbd></div>';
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
byId('palq').addEventListener('input', () => { palettePick = 0; paletteDraw(); });
byId('palq').addEventListener('keydown', paletteKey);
document.addEventListener('mousedown', (e) => {
  if (paletteOpen() && !byId('palette').contains(e.target)) closeSearch(true);
});
// an overlay that owns the keys: the guide, the tour, a full-screen diagram or picture, the selection dialog
const keysOwned = () => byId('onb').classList.contains('open') || tourState.tourStep >= 0 ||
  !!document.querySelector('.mmdfull, .imgview') || byId('seldlg').open || byId('grpdlg').open || byId('newdlg').open || byId('boarddlg').open;
// the global keys, in the capture phase so they work in text boxes too (on macOS, Ctrl with a digit, W or T types nothing)
document.addEventListener('keydown', (e) => {
  if (keysOwned()) return;
  // the Ctrl+Tab switcher owns the keys while Ctrl is held
  if (tabSw) {
    if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return tabSwStep(e.shiftKey); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); return tabSwStep(e.key === 'ArrowUp'); }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); return tabSwEnd(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return tabSwEnd(false); }
    if (e.key !== 'Control' && e.key !== 'Shift') tabSwEnd(false);
  }
  const open = paletteOpen();
  // Esc while an input method builds a word only stops the word
  if (open && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); return closeSearch(true); }
  if ((IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyK' && !e.altKey && !e.shiftKey) { e.preventDefault(); return openSearch(); }
  // ⌃N on macOS, Alt+N elsewhere (the browsers keep Ctrl+N there): the new-session sheet, also over the palette
  if (newKeyOf(e, IS_MAC)) { e.preventDefault(); return openNewSession(); }
  if (open) return;
  const ctrlOnly = e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (ctrlOnly && digit) { e.preventDefault(); return switchSession(+digit[1]); }
  if (ctrlOnly && e.code === 'KeyW') { e.preventDefault(); return closeSession(); }
  // Ctrl+`: back to the previous project or group pick, as Alt+Tab; a second press comes back
  if (ctrlOnly && e.code === 'Backquote') {
    const prev = scopeRecentShown(scopeRecent, projScope, state, 1)[0];
    e.preventDefault();
    if (prev) setProjScope(prev);
    return;
  }
  // Ctrl+Tab and Ctrl+Shift+Tab: the recently used tabs, as in VS Code (most browsers keep these keys; Shipyard gives them
  // to the page). ⌘⇧[ and ⌘⇧] in Shipyard still step along the strip (nextSession).
  if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab') { e.preventDefault(); return tabSwStep(e.shiftKey); }
  if (e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey && e.code === 'KeyT') { e.preventDefault(); return reopenSession(); }
}, true);
/** Opens the board, or closes it when it is open. */
function toggleBoard() { byId('boardBtn').click(); }
// the hooks the Mac app (apps/plans-mac) calls from its menu shortcuts. They obey the same gates as the keys:
// nothing while an overlay owns the keys, and no tab hook while the palette is open
const tabHook = (f) => (...a) => { if (!keysOwned() && !paletteOpen()) f(...a); };
const searchHook = () => { if (!keysOwned()) openSearch(); };
// ⌘N in Shipyard: works while the palette is open (openNewSession closes it), as ⌘K does
const newHook = () => { if (!keysOwned()) openNewSession(); };
// Shipyard shows the ⋯ menu items in the macOS menu bar: useNativeMenu hides the ⋯ button, and each item has its hook
// (openQaReports loads the other origin in the main frame: Shipyard opens that in the default browser, and a script
// click on a target=_blank link is a pop-up that WebKit can block)
let nativeMenu = false;
function openQaReports() { location.href = byId('qaLink').href; }
function useNativeMenu() { nativeMenu = true; document.documentElement.classList.add('nativemenu'); }
/**
 * Gives what Shipyard reads every 5 s, also while its window is hidden; it only reads and changes nothing.
 * needs: the plans in the Board column "Needs you", plus the plans whose chat asks (in another column), plus the
 * project chats (⌘N) that ask; working: live or starting runs, busy plan chats and busy project chats; typing: true when the page holds unsent work (a text field, on screen
 * or not, that is not read-only or disabled and differs from the value the page drew it with, except the sticky note
 * #notetext and the search filters (#q, #palq, the project picker's filter: type=search), which are not work; a chat
 * draft or pasted image of any plan; open Settings with unsaved rows); boot: the boot id of the server that served this page.
 */
function appStatus() {
  const needs = plans.filter((p) => boardCol(p) === 'needs' || p.chatWaits > 0).length + pcs.filter((c) => c.chatWaits > 0).length;
  const working = plans.filter((p) => p.live || starting(p) || p.chatting).length + pcs.filter((c) => c.chatting).length;
  const skip = new Set(['q', 'palq', 'notetext']);
  const fields = [...document.querySelectorAll('textarea, input:not([type]), input[type=text]')];
  // a field off screen counts too (a closed form can hold unsent text); a filter keeps its old value in a closed
  // popover and is no work, so the search inputs are not in the list
  const typing = fields.some((f) => !f.readOnly && !f.disabled && !skip.has(f.id) && f.value !== f.defaultValue)
    || Object.values(chatDraft).some((t) => typeof t === 'string' && t.trim() !== '')
    || Object.values(chatImgs).some((l) => Array.isArray(l) && l.length > 0)
    || (byId('logpane').classList.contains('open') && !!byId('saveReg') && settingsDirty());
  return { needs, working, typing, boot: PAGE_BOOT };
}
const menuHook = (id) => tabHook(() => byId(id).click());
window.dashboard = { switchSession: tabHook(switchSession), nextSession: tabHook(nextSession),
  closeSession: tabHook(() => closeSession()), reopenSession: tabHook(reopenSession), openSearch: searchHook,
  focusChat: tabHook(focusChat), toggleBoard: tabHook(toggleBoard), openSettings: tabHook(() => openSettings()),
  toggleScout: menuHook('scoutBtn'), toggleChecklist: menuHook('checkBtn'), toggleFleet: menuHook('fleetBtn'), toggleNote: menuHook('noteBtn'), openQaReports: tabHook(openQaReports),
  addProject: menuHook('guidebtn'), toggleAlerts: menuHook('alertBtn'), toggleTheme: menuHook('themeBtn'), useNativeMenu,
  newSession: newHook, appStatus, openUrl };
// --- Board: every plan of the header pick (all projects, one project or one group) in one column, by where it stands. Every column fills in by itself:
// from the run, the PR, archiving and the validation rounds. The sidebar is hidden (the board is the list), and
// a card opens its plan in a panel beside the board (#detail), so the board stays in view. The filters, the
// search box and the launch queue sit in the board's own toolbar.
let boardOn = false;
/** Gives the Board filters { tag, archived } from the saved JSON text: a string and a boolean only. Bad text gives the defaults. */
function boardFLoad(text) {
  const f = { tag: '', archived: false };
  let v;
  try { v = JSON.parse(text); } catch { return f; }
  if (!v || typeof v !== 'object') return f;
  if (typeof v.tag === 'string') f.tag = v.tag;
  if (typeof v.archived === 'boolean') f.archived = v.archived;
  return f;
}
let boardF = { tag: '', archived: false };
try { boardF = boardFLoad(localStorage.getItem('dash-board-f') || '{}'); } catch {}
const saveBoardF = () => { try { localStorage.setItem('dash-board-f', JSON.stringify(boardF)); } catch {} };
const BOARD_COLS = [
  ['proposed', 'Proposed', 'Found by the scout (apps/scout/scout.mjs). Confirm starts /skill-1-plan in a new chat; Dismiss archives it.'],
  ['backlog', 'Backlog', 'Not ready yet: no validation round, or its status says in refinement, waiting or parked.'],
  ['ready', 'Ready', 'Validated and not started. Tick queue, then ▶ Launch queued.'],
  ['running', 'Running', 'Starting, running now, or launched and still in progress.'],
  ['needs', 'Needs you', 'The run stopped and waits for your review, or the chat asks for a permission.'],
  ['failed', 'Failed', 'Did not start, or stopped blocked or failed.'],
  ['done', 'Done', 'PR merged or plan archived in the last 14 days. Tick archived for older ones.'],
];
const DONE_MAX = 40, DAY = 864e5, RECENT = 14 * DAY;
const NOT_READY = new Set(['proposed', 'in-refinement', 'waiting-on-external', 'parked']);
// the date a plan file name starts with (20261116-150648-…), or null
const slugDate = (slug) => { const m = /^(\d{4})(\d{2})(\d{2})-/.exec(slug); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const doneAt = (p) => (p.pr && p.pr.mergedAt && Date.parse(p.pr.mergedAt)) || (slugDate(p.slug) || 0).valueOf();
// first match wins: a merged plan is done even if its old run report still says "waiting on you"
const boardCol = (p) => p.archived || (p.pr && p.pr.state === 'MERGED') ? 'done'
  : p.status === 'proposed' && !p.live && !starting(p) && !inLine(p) && !p.run ? 'proposed'
  : p.live || starting(p) || inLine(p) || outOf(p) === 'running' ? 'running'
  : notStarted(p) || outOf(p) === 'failed' ? 'failed'
  : outOf(p) === 'needs-you' || p.chatWaits ? 'needs'
  : !NOT_READY.has(p.status) && (p.status === 'ready' || p.validations) ? 'ready' : 'backlog';
// the board hides the sidebar; #detail shows only while a card's plan is open beside it
function applyView() {
  document.body.classList.toggle('boardview', boardOn);
  document.body.classList.toggle('bpanel', boardOn && !!selected);
  byId('board').hidden = !boardOn;
  byId('detail').hidden = boardOn && !selected;
  const b = byId('boardBtn');
  b.classList.toggle('on', boardOn); b.setAttribute('aria-pressed', String(boardOn));
  byId('bpClose').hidden = !(boardOn && selected);
  byId('boardExit').hidden = !boardOn;   // the Board button is in the ⋯ menu: the way out stays in the header row
}
function showBoard(on) { boardOn = on; applyView(); renderBoard(); }
function openBoard() {
  setPage('dashboard');   // the Board is a view of the Dashboard: from Insights it switches back
  closeLog(); selected = null; boardOn = true;
  renderList(); renderEmptyDetail(); showBoard(true);
}
function leaveBoard() { boardOn = false; selected = null; applyView(); renderList(); renderEmptyDetail(); }
// Make the row of a plan or worktree item show in the side list: open its project section (and
// the Worktrees fold of a worktree item), and clear a search that hides it. Call renderList after it.
initAlerts({
  byId, esc, escA, focusChat, prTab, renderList, renderDetail, find, revealInSide, scrollToSelected, projLook, tabTitle, SERVER_RINGS, alertMuted, unseen, paintTitle, starting, outOf, markAnswered,
  get ch() { return ch; }, get selected() { return selected; }, set selected(value) { selected = value; },
  set lastPrDraw(value) { lastPrDraw = value; }, get state() { return state; }, get plans() { return plans; }, get pcs() { return pcs; },
});
initRouter({ byId, loadInsights, closeLog, applyView, renderEmptyDetail, readUrl, revealInSide, drawScopeBtn,
  renderList, renderDetail, renderBoard, scrollToSelected,
  get logKey() { return logKey; }, get selected() { return selected; }, set selected(v) { selected = v; },
  get boardOn() { return boardOn; }, set boardOn(v) { boardOn = v; } });
function openFromBoard(key) {
  if (selected === key) return;
  selected = key; tabPreviewNext = true; applyView(); renderDetail(true); renderBoard();
}
const boardCard = (p, col) => {
  // a held plan cannot launch (POST /api/launch answers 409 for the whole batch): no queue box for it
  const noQueue = p.live || starting(p) || inLine(p) || p.worktree || p.hold;
  const own = STATUSES.includes(p.status) && p.status !== 'ready' ? '<span class="chip st">' + esc(p.status) + '</span>' : '';
  const unval = (col === 'backlog' || col === 'ready') && !p.validations ? '<span class="chip" title="No validation round in .validations yet">not validated</span>' : '';
  const d = slugDate(p.slug);
  const when = d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  // #123 in a title links to the card's own repo, not to the repo of the plan open in the panel
  const keep = mdState.issues; mdState.issues = planIssues(p.project, p.issuesUrl);
  const title = inline(p.title);
  mdState.issues = keep;
  // an article, not a button: it holds links and the queue box (a button may not hold controls)
  return '<article class="bcard ' + dotClass(p) + (p.key === selected ? ' sel' : '') + '" data-go="' + escA(p.key) + '" tabindex="0"' +
    ' aria-label="' + escA(p.title + ', ' + p.project) + '"' + (p.key === selected ? ' aria-current="true"' : '') + '>' +
    '<div class="bctop">' + projPill(p.project) + '<span class="bcfile" title="' + escA(p.file) + '">' + esc(when) + '</span></div>' +
    '<div class="bctitle">' + title + '</div>' +
    '<div class="chiprow">' + own + unval + p.tags.map((t) => '<span class="chip">' + esc(t) + '</span>').join('') + autoChips(p) + '</div>' +
    (col === 'ready' ? '<div class="bcacts"><label title="' + (p.hold ? 'Held: click ▶ Release first' : noQueue ? 'It has a worktree or runs already' : 'Queue it for ▶ Launch queued') +
      '"><input type="checkbox" data-bq="' + escA(p.key) + '"' + (picked.has(p.key) ? ' checked' : '') + (noQueue ? ' disabled' : '') + '> queue</label></div>' : '') +
    (col === 'proposed' ? '<div class="bcacts"><button class="mini primary" data-sc="confirm" data-k="' + escA(p.key) +
      '" title="Start /skill-1-plan in a new chat that turns this proposal into a plan">✓ Confirm</button>' +
      '<button class="mini" data-sc="dismiss" data-k="' + escA(p.key) + '" title="Archive it. The scout proposes it again only if it gets 2× worse.">✕ Dismiss</button></div>' : '') +
    '</article>';
};
function renderBoard() {
  const b = byId('board');
  if (!boardOn || !b) return;
  const q = byId('q').value.toLowerCase();
  // archived plans: the last 14 days always, older ones when asked for or found by the search (as in the sidebar)
  const now = Date.now();
  const shownArch = (p) => !p.archived || boardF.archived || q || now - doneAt(p) < RECENT;
  // the Board follows the header picker
  const base = plans.filter((p) => scopeHas(projScope, p.project, state) && shownArch(p) && (!q || matchesQ(p, q)));
  const tags = [...new Set([...base.flatMap((p) => p.tags), boardF.tag].filter(Boolean))].sort();
  const list = base.filter((p) => !boardF.tag || p.tags.includes(boardF.tag));
  const cols = Object.fromEntries(BOARD_COLS.map(([id]) => [id, []]));
  for (const p of list) cols[boardCol(p)].push(p);
  // newest first; a live run before one that only waits; Done by when it was merged
  for (const id in cols) cols[id].sort((x, y) => (y.live - x.live) || y.slug.localeCompare(x.slug));
  cols.done.sort((x, y) => doneAt(y) - doneAt(x));
  const tagOpts = '<option value="">All tags</option>' + tags.map((t) => '<option' + (boardF.tag === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const filtered = boardF.tag || q;
  const pickName = projScope.startsWith('group:') ? projScope.slice(6) : projScope;
  const bar = '<div class="bbar">' +
    '<input id="bq" type="search" autocomplete="off" spellcheck="false" placeholder="' +
      escA(pickName ? 'search in ' + pickName + '…' : 'search plans, archived too…') + '" aria-label="Search plans" value="' + escA(byId('q').value) + '">' +
    '<select id="bfTag" aria-label="Tag">' + tagOpts + '</select>' +
    '<label title="Archived plans older than 14 days"><input type="checkbox" id="bfArch"' + (boardF.archived ? ' checked' : '') + '> older archived</label>' +
    (filtered ? '<button class="mini" id="bfClear">✕ clear filters</button>' : '') +
    '<span class="dim">' + list.length + ' plan' + (list.length === 1 ? '' : 's') + '</span>' +
    '<span style="flex:1"></span><span class="dim" id="bqcount">' + esc(queuedLabel()) + '</span>' +
    '<button class="primary" id="bLaunch"' + (picked.size ? '' : ' disabled') + '>▶ Launch queued</button></div>';
  const colHtml = BOARD_COLS.map(([id, name, why]) => {
    const all = cols[id], shown = id === 'done' ? all.slice(0, DONE_MAX) : all;
    return '<div class="bcol ' + id + '" data-col="' + id + '"><div class="bchead" title="' + escA(why) + '">' + name +
      ' <span class="n">' + all.length + '</span></div><div class="bclist">' +
      (shown.length ? shown.map((p) => boardCard(p, id)).join('') : '<div class="bcempty">' + (id === 'needs' ? 'Nothing waits for you.' : id === 'proposed' ? 'No proposals.' : 'None') + '</div>') +
      (all.length > shown.length ? '<div class="bcempty">+ ' + (all.length - shown.length) + ' older. Search to find them.</div>' : '') +
      '</div></div>';
  }).join('');
  // keep the scroll places and the search box's focus through a repaint (it runs every few seconds)
  const old = b.querySelector('.bcols');
  const sx = old ? old.scrollLeft : 0;
  const sy = old ? [...old.querySelectorAll('.bclist')].map((l) => l.scrollTop) : [];
  const typing = document.activeElement && document.activeElement.id === 'bq' ? document.activeElement.selectionStart : null;
  b.innerHTML = bar + '<div class="bcols">' + colHtml + '</div>';
  const cw = b.querySelector('.bcols');
  cw.scrollLeft = sx;
  cw.querySelectorAll('.bclist').forEach((l, i) => { l.scrollTop = sy[i] || 0; });
  if (typing != null) { const i = byId('bq'); i.focus(); i.setSelectionRange(typing, typing); }

  byId('bq').addEventListener('input', (e) => { byId('q').value = e.target.value; renderList(); renderBoard(); });
  byId('bfTag').addEventListener('change', (e) => { boardF.tag = e.target.value; saveBoardF(); renderBoard(); });
  byId('bfArch').addEventListener('change', (e) => { boardF.archived = e.target.checked; saveBoardF(); renderBoard(); });
  byId('bfClear')?.addEventListener('click', () => {
    boardF.tag = ''; saveBoardF();
    if (q) { byId('q').value = ''; renderList(); }
    renderBoard();
  });
  byId('bLaunch').addEventListener('click', () => byId('launchbtn').click());
  b.querySelectorAll('.bcard').forEach((el) => {
    // a link in the title (an issue) and the queue box do their own thing, not open the plan
    el.addEventListener('click', (e) => { if (!e.target.closest('a, label, button, input')) openFromBoard(el.dataset.go); });
    el.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openFromBoard(el.dataset.go); }
    });
  });
  b.querySelectorAll('[data-sc]').forEach((el) => el.addEventListener('click', () => {
    const p = find(el.dataset.k);
    if (p) scoutAct(p, el.dataset.sc);
  }));
  b.querySelectorAll('[data-bq]').forEach((el) => el.addEventListener('change', () => {
    el.checked ? picked.add(el.dataset.bq) : picked.delete(el.dataset.bq);
    renderBar(); renderList(); renderBoard();
  }));
}
// a scout proposal: Confirm starts /skill-1-plan in a new chat in the repo root and opens that chat;
// Dismiss archives the proposal, and the scout remembers it
async function scoutAct(p, act) {
  const r = await post('/api/scout/' + act, { project: p.project, slug: p.slug });
  if (!r.ok) return;
  if (act === 'confirm') {
    if (boardOn) openFromBoard(p.key);
    else { selected = p.key; renderList(); renderDetail(true); }
    focusChat();
  } else if (selected === p.key) selected = null;
  refresh();
}
initLauncher({ setBack, byId, esc, post, refresh, dropLogForm, closeLog, renderDetail, get state() { return state; }, set logKey(value) { logKey = value; } });
initSettings({ byId, esc, escA, projPill, inline, chatTime, mergedLine, bindPrTabs, md, drawBarAction, drawPr, busy, loadPr, post, closeSession, refresh, setBack, addCopyRow, projAutoHex, projLook, closeLog, openGuide, dropLogForm, get selected() { return selected; }, get prTab() { return prTab; }, get prData() { return prData; }, set logKey(value) { logKey = value; } });
initScout({ byId, closeLog, setBack, scopeSet, openBoard, find, esc, escA, copyText, openFromBoard, renderList, renderDetail, post, refresh,
  get boardF() { return boardF; }, get plans() { return plans; }, get boardOn() { return boardOn; }, set selected(value) { selected = value; } });
initFleet({ byId, closeLog, setBack, esc, escA, scopeHas, post, get projScope() { return projScope; }, get state() { return state; } });

// --- ☑ Checklist: one group of repos — what needs you, each ticket with its plans and PRs, the goals and rules
// (ledger.md) and the questions. It fills the big right area when no plan is open; the group bar in the sidebar opens it.
// Data: GET /api/ledger. Guide: docs/plans-dashboard.md, "Groups and the checklist".
let checkGroup = null;   // the group picked last, remembered per browser
try { checkGroup = localStorage.getItem('dash-check-group'); } catch {}
// the pick of the header picker (see the project scope block), remembered per browser
let projScope = '';
try { projScope = localStorage.getItem('dash-scope') || ''; } catch {}
let scopeKey = null;         // the plan key the last scope check in renderDetail saw
let scopePush = false;       // the next syncUrl() adds a history entry for a pick of the owner
let urlReplaceNext = false;  // the next syncUrl() replaces the entry for any change (a start link)
const saveScope = () => { try { localStorage.setItem('dash-scope', projScope); } catch {} };
let ckGen = 0;           // each render takes a number: only the newest request paints
let ckBusy = 0;          // requests on their way: a refresh tick does not start one while another is on its way
let ckPending = '';      // the groups and pick of the newest request on its way ("<groups>|<pick>")
const CK_CHIP = { done: 'chip ok', failed: 'chip bad', closed: 'chip bad', 'needs-you': 'chip warn', running: 'chip warn', waiting: 'chip warn', planned: 'chip' };
/** Gives the sorted group names of the projects in `projects` (the /api/state list). */
const ckGroups = (projects) => [...new Set(projects.map((p) => p.group).filter(Boolean))].sort();
/** Gives the group the checklist shows: the group picked last when it still exists, else the first one, else undefined. */
const ckPick = (groups) => (groups.includes(checkGroup) ? checkGroup : groups[0]);
/** Gives a group name made from a client name: lower case, other characters become "-", at most 40; "group" when nothing is left. */
const groupNameFor = (client) =>
  String(client || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 40) || 'group';
// a checkpoint due in this time or less is "soon": the time line and the status row show it in yellow
// the filter of each sprint card, for the open page only
const ckSprintTab = new Map();
// the lead chat that shows beside the checklist, { project, slug } (null: the conductor chat), and the group it was opened in
let ckChat = null, ckChatGroup = null;
let ckSprintPick = '';
let ckView = (() => { try { return localStorage.getItem('dash-ck-view') || 'now'; } catch { return 'now'; } })();
let ckYouTab = 'all';
// --- new session sheet ---
// Pure functions of the ⌘N sheet (no document, no state), so the test runs them outside the page.
/**
 * Gives the project names of `state` in two lists: `pick`, the projects that the pick `scope` holds (`has(scope, name, state)`),
 * with `openProject` first when it is one of them, and `other`, the rest, in the state order.
 */
function sheetProjects(state, scope, openProject, has) {
  const all = state.map((s) => s.name), names = all.filter((n) => has(scope, n, state));
  const pick = names.includes(openProject) ? [openProject, ...names.filter((n) => n !== openProject)] : names;
  return { pick, other: all.filter((n) => !names.includes(n)) };
}
/** Gives true for the key that opens the sheet: ⌃N on macOS, Alt+N on another system (its browsers keep Ctrl+N). */
function newKeyOf(e, isMac) {
  if (e.code !== 'KeyN' || e.metaKey || e.shiftKey) return false;
  return isMac ? e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey;
}
/**
 * Gives true for the key that starts the sheet's chat: Enter, as in the chat box (Shift+Enter makes a new line).
 * ⌘Enter on macOS and Ctrl+Enter elsewhere also start. Never while an input method builds a word.
 */
function submitKeyOf(e, isMac) {
  if (e.key !== 'Enter' || e.altKey || e.shiftKey || e.isComposing) return false;
  if (!e.metaKey && !e.ctrlKey) return true;
  return isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
/**
 * Refreshes until `find(key)` gives the item, at most 20 more times with `wait(250)` between. One refresh is not enough:
 * refresh() returns at once while another refresh runs. Gives true when the item is there, else false.
 */
async function waitForItem(key, refresh, find, wait) {
  await refresh();
  for (let n = 0; n < 20 && !find(key); n++) { await wait(250); await refresh(); }
  return !!find(key);
}
// --- end new session sheet ---
const NEW_CHOICES = [['ask', 'Ask about the project'], ['plan', 'New plan']];
let sheetBusy = false;
// the typed text, the picked project and the pasted images of the open sheet: a switch to another choice keeps them; a new open starts empty
let sheetDraft = { text: '', proj: '', imgs: [] };
// goes up at each new open of the sheet: a start that answers after the sheet was closed and opened again leaves the new sheet alone
let sheetGen = 0;
/**
 * Opens the new-session sheet (＋, ⌃N or Alt+N, ⌘N in Shipyard, the palette) on the last choice used in this browser.
 * With text (the palette's "New chat" row), a new open starts with that text in the box.
 */
function openNewSession(choice, text) {
  if (paletteOpen()) closeSearch(false);
  const D = byId('newdlg');
  if (!D.open) { sheetDraft = { text: '', proj: '', imgs: [] }; sheetGen++; if (text) sheetDraft.text = text; }
  let pick = choice;
  if (!pick) { try { pick = localStorage.getItem('dash-new-choice'); } catch {} }
  if (!NEW_CHOICES.some(([id]) => id === pick)) pick = 'ask';
  try { localStorage.setItem('dash-new-choice', pick); } catch {}
  const { pick: inPick, other } = sheetProjects(state, projScope, find(selected)?.project, scopeHas);
  const projs = [...inPick, ...other];
  const head = '<h3 id="newdlgt">New session</h3><div class="newchoices" role="group" aria-label="What to start">' +
    NEW_CHOICES.map(([id, label]) => '<button type="button" data-choice="' + id + '" aria-pressed="' + (id === pick) + '">' + esc(label) + '</button>').join('') + '</div>';
  const plan = pick === 'plan';
  const projOf = (n) => state.find((s) => s.name === n) || {};
  const okFor = (n) => !plan || projOf(n).hasPlanSkill;
  // the draft's project stays picked across a switch of the choice; else the first project that can start
  const firstOk = sheetDraft.proj && projs.includes(sheetDraft.proj) && okFor(sheetDraft.proj) ? sheetDraft.proj : projs.find(okFor);
  // one button per project: the projects of the pick first, then the projects that the project picker hides
  const projBtn = (n) => {
    const off = !okFor(n);
    return '<button type="button" class="newpj" data-newproj="' + escA(n) + '" aria-pressed="' + (n === firstOk) + '"' +
      (off ? ' disabled title="This project has no /skill-1-plan. Set it up with /bootstrap-project first."' : ' title="' + escA(n) + '"') + '>' +
      projPill(n) + esc(n) + '</button>';
  };
  const body = '<form id="newform" class="newform">' +
    (projs.length ? '<div class="newf-proj"><span>Project</span><input type="hidden" id="newproj" value="' + escA(firstOk || '') + '">' +
      '<div class="newpjs" role="group" aria-label="Project">' + inPick.map(projBtn).join('') + '</div>' +
      (other.length ? '<div class="newpjo dim">' + (inPick.length ? 'Other projects' : 'All projects') + '</div><div class="newpjs" role="group" aria-label="Other projects">' +
        other.map(projBtn).join('') + '</div>' : '') + '</div>'
      : '<p class="dim">No project yet.</p>') +
    '<textarea id="newtext" aria-label="' + (plan ? 'What should the plan do?' : 'Your question') + '" placeholder="' +
      (plan ? 'What should the plan do?' : 'Ask about the project… (paste or drop images here)') + '"></textarea>' +
    '<div id="newimgs" class="cimgs"></div>' +
    '<p class="bad" id="newerr" hidden></p>' +
    '<div class="newf-acts"><span class="hint dim">Enter starts, Shift+Enter new line</span>' +
    '<button type="button" id="newcancel">Cancel</button><button class="primary" type="submit" id="newgo"' +
      (firstOk ? '' : ' disabled') + '>Start chat</button></div></form>';
  D.innerHTML = '<div class="newform">' + head + body + '</div>';
  D.querySelectorAll('[data-choice]').forEach((el) => el.addEventListener('click', () => openNewSession(el.dataset.choice)));
  byId('newcancel').addEventListener('click', () => D.close());
  const ta = byId('newtext');
  D.querySelectorAll('[data-newproj]').forEach((el) => el.addEventListener('click', () => {
    sheetDraft.proj = byId('newproj').value = el.dataset.newproj;
    D.querySelectorAll('[data-newproj]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    byId('newgo').disabled = false;
    ta.focus();
  }));
  if (ta) {
    ta.value = sheetDraft.text;
    ta.addEventListener('input', () => { sheetDraft.text = ta.value; });
    byId('newform').addEventListener('submit', (e) => { e.preventDefault(); sheetStart(pick); });
    // a pasted or dropped picture goes with the first message, as in the chat box
    ta.addEventListener('paste', (e) => {
      const d = e.clipboardData, fs = [...(d ? d.files : [])].filter((f) => f.type.startsWith('image/'));
      if (!fs.length) return;
      if (!d.types.includes('text/plain')) e.preventDefault();
      sheetAddImgs(fs);
    });
    const form = byId('newform');
    form.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    form.addEventListener('drop', (e) => {
      const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
      if (!fs.length) return;
      e.preventDefault();
      sheetAddImgs(fs);
    });
    paintSheetImgs();
    // its own listener: the global keydown listener returns while the sheet owns the keys
    ta.addEventListener('keydown', (e) => { if (submitKeyOf(e, IS_MAC)) { e.preventDefault(); sheetStart(pick); } });
  }
  if (!D.open) D.showModal();
  (ta || byId('newcancel')).focus();
}
/** Adds the image files `files` to the sheet's draft, scaled as in the chat box; a sheet opened again meanwhile keeps its own. */
async function sheetAddImgs(files) {
  const gen = sheetGen;
  const got = await Promise.all(files.map(chatImgLoad));
  if (gen !== sheetGen) return;
  if (got.includes(null)) alert('⚠️ An image could not be read, or it is larger than 5 MB. It is not attached.');
  const list = sheetDraft.imgs = [...sheetDraft.imgs, ...got.filter(Boolean)];
  if (list.length > 10) { list.length = 10; alert('⚠️ One message takes at most 10 images. The rest are not attached.'); }
  paintSheetImgs();
}
/** Draws the sheet's pasted images, each with a ✕ that takes it out. */
function paintSheetImgs() {
  const S = byId('newimgs');
  if (!S) return;
  S.innerHTML = sheetDraft.imgs.map((x, n) => '<span class="cimg"><img src="' + escA(x.url) + '" alt="Pasted image ' + (n + 1) + '" title="Goes with the first message.">' +
    '<button type="button" data-imgx="' + n + '" aria-label="Do not send image ' + (n + 1) + '" title="Do not send this image">✕</button></span>').join('');
  S.querySelectorAll('[data-imgx]').forEach((b) => b.addEventListener('click', () => {
    sheetDraft.imgs.splice(+b.dataset.imgx, 1);
    paintSheetImgs();
    byId('newtext').focus();
  }));
}
/** Starts the project chat of the sheet; a second click or Enter while a start runs does nothing. */
async function sheetStart(type) {
  if (sheetBusy) return;
  const D = byId('newdlg'), go = byId('newgo'), errEl = byId('newerr'), gen = sheetGen;
  const project = byId('newproj')?.value, text = byId('newtext').value;
  const images = sheetDraft.imgs.map((x) => ({ media_type: x.media_type, data: x.data }));
  if (!project) return;
  sheetBusy = true; go.disabled = true; errEl.hidden = true;
  let r;
  try {
    r = await post('/api/project-chat', { project, type, text, images, mode: chatMode, model: chatModel || 'default' });
  } catch (e) {
    r = { error: String((e && e.message) || e) };
  } finally { sheetBusy = false; if (document.contains(go)) go.disabled = false; }
  // the sheet was closed and opened again while the start ran: the new sheet and its text are not this start's
  const same = gen === sheetGen;
  if (!r || !r.ok) {
    // post() alerts r.output; a 400 answer ({ error }) has no output, so it shows here
    // (in the form on screen now: a switch of the choice during the start made a new one)
    const shown = !same ? null : document.contains(errEl) ? errEl : byId('newerr');
    if (r && r.error && !r.output) { if (shown) { shown.textContent = r.error; shown.hidden = false; } else alert('⚠️ ' + r.error); }
    return;
  }
  if (!same) { refresh(); return; }   // the chat shows in the Chats section; the open sheet stays as it is
  // empty, so no typed text stays in a closed text box
  D.close(); D.innerHTML = ''; sheetDraft = { text: '', proj: '', imgs: [] };
  const key = project + '/' + r.slug;
  if (!await waitForItem(key, refresh, find, (ms) => new Promise((res) => setTimeout(res, ms))))
    return alert('The chat started. Open it from the Chats section of ' + project + ' when it shows.');
  openSession(key); keepTab(key); focusChat();
}
byId('newdlg').addEventListener('click', (e) => {
  const out = e.target === e.currentTarget && newDownOut && outsideOf(e.currentTarget, e);
  newDownOut = false;
  if (out) e.currentTarget.close();
});
// a click closes the sheet only when it starts and ends on the backdrop: a click in the sheet's padding,
// or a text selection dragged out of the box, keeps the sheet and its typed text
let newDownOut = false;
/** Gives true when the mouse event `e` is outside the box of element `el` (on a dialog's backdrop). */
const outsideOf = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
byId('newdlg').addEventListener('mousedown', (e) => { newDownOut = e.target === e.currentTarget && outsideOf(e.currentTarget, e); });
/** Tells if the sidebar offers "＋ Group these repos" for `client`: two or more of its projects in `projects` have no group. */
const groupOffer = (client, projects) => projects.filter((s) => s.client === client && !s.group).length >= 2;
/**
 * Puts the registered projects `names` in group `group` ('' takes them out of their group) through POST /api/registry,
 * the save of ⚙ Settings, so the same name rules apply. Gives the answer: { ok, output, warnings } or { error }.
 */
async function saveGroups(names, group) {
  const reg = await (await fetch('/api/registry')).json();
  for (const entry of reg) if (names.includes(entry.name)) entry.group = group;
  return answer(await fetch('/api/registry', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projects: reg }) }));
}
const MUTE_MAX = 100;   // the most names that one POST /api/mute takes (MUTE_MAX in server.mjs; a test keeps them equal)
let muteBusy = false;   // one bell save at a time from this page
let muteLocal = {};     // name → { on, at }: the bell saves of the last 15 s, which refreshOnce() keeps over an older answer
/**
 * Mutes (`on`) or unmutes the registered projects `names` through POST /api/mute. While the save is on its way,
 * every bell and every sidebar 🔕 is disabled. On success the page state and the open picker change at once.
 */
async function muteSave(names, on) {
  if (muteBusy || !names.length) return;
  muteBusy = true;
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.mute : undefined;
  const btns = () => document.querySelectorAll('[data-mute], [data-unmute]');
  btns().forEach((b) => { b.disabled = true; });
  try {
    // POST /api/mute takes at most MUTE_MAX names: a larger group goes in parts; `done` holds the saved names
    let r = { ok: true };
    const done = [];
    for (let i = 0; r.ok && i < names.length; i += MUTE_MAX) {
      const part = names.slice(i, i + MUTE_MAX);
      try {
        r = await answer(await fetch('/api/mute', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projects: part, mute: on }) }));
      } catch (e) { r = { ok: false, output: 'Cannot save the mute: ' + String((e && e.message) || e) }; }
      if (r.ok) done.push(...part);
    }
    if (done.length) {
      for (const s of state) {
        if (!done.includes(s.name)) continue;
        if (on) s.mute = true; else delete s.mute;
        muteLocal[s.name] = { on, at: Date.now() };
      }
      if (!selectionLive()) renderList();
      if (byId('scopemenu').matches(':popover-open')) drawScopeMenu();
    }
    if (!r.ok) alert('⚠️ ' + (r.error || r.output || 'Cannot save the mute.'));
  } finally {
    muteBusy = false;
    btns().forEach((b) => { b.disabled = false; });
    // a disabled button loses the focus: give it back to the bell that had it
    if (focused != null) [...document.querySelectorAll('[data-mute]')].find((el) => el.dataset.mute === focused)?.focus();
    setTimeout(refresh, 1200);
  }
}
// drag a project header onto a group box to put the project in that group, or onto a client name to take it out
let dragProj = null;
/**
 * Gives the group that the project `proj` (a /api/state project) joins when it is dropped on `el`: the group of the
 * group box under it, or '' (no group) on a client name when the project has a group. Gives null when the drop changes nothing.
 */
function projDropGroup(el, proj) {
  if (!el || !el.closest || !proj) return null;
  const box = el.closest('[data-grp]');
  if (box) return box.dataset.grp === (proj.group || '') ? null : box.dataset.grp;
  return el.closest('.ghead[data-client]') && proj.group ? '' : null;
}
const dragClear = () => byId('side').querySelectorAll('.dropok').forEach((el) => el.classList.remove('dropok'));
byId('side').addEventListener('dragstart', (e) => {
  const h = e.target.closest && e.target.closest('[data-drag-proj]');
  dragProj = h ? state.find((s) => s.name === h.dataset.dragProj) || null : null;
  if (!dragProj) return;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragProj.name);
  document.body.classList.toggle('pdrag-out', !!dragProj.group);   // the client names say "drop here to take it out"
});
byId('side').addEventListener('dragover', (e) => {
  dragClear();
  if (projDropGroup(e.target, dragProj) === null) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  e.target.closest('[data-grp], .ghead[data-client]').classList.add('dropok');
});
byId('side').addEventListener('drop', async (e) => {
  const g = projDropGroup(e.target, dragProj), proj = dragProj;
  dragClear(); document.body.classList.remove('pdrag-out'); dragProj = null;
  if (g === null) return;
  e.preventDefault();
  try {
    const r = await saveGroups([proj.name], g);
    if (!r.ok) alert('⚠️ ' + (r.error || r.output || 'Cannot save the group.'));
    else if (r.warnings && r.warnings.length) alert('⚠️ ' + r.warnings.join('\n'));
  } catch (err) { alert('⚠️ Cannot save the group: ' + String((err && err.message) || err)); }
  refresh();
});
byId('side').addEventListener('dragend', () => { dragClear(); document.body.classList.remove('pdrag-out'); dragProj = null; });
byId('checkBtn').addEventListener('click', () => showChecklist());
scoutPeek();
setInterval(scoutPeek, 60000);
// --- sticky note ---
// One sticky note over the whole page, the same on every tab. It is kept in this browser
// (localStorage dash-note): { text, color, x, y, w, h, open, min }. 📝 Note in the ⋯ menu shows or hides it;
// A line that starts with ☐ or ☑ is a checkbox (see noteEdit); the mirror under the textarea strikes ☑ lines through.
// × hides it and keeps the text; – minimizes it to a small yellow button at its top-left corner: drag the button to move it, click it to open the note again.
// Drag it by its top bar; drag the grip at its bottom-right corner to resize it (noteSize). A click on the page under the note moves the note off that part (noteDodge).
/** Keeps a note (or the merged card) of size w × h fully inside a vw × vh window. Returns the new top-left corner. */
function noteClamp(x, y, w, h, vw, vh) {
  return { x: Math.max(0, Math.min(x, vw - w)), y: Math.max(0, Math.min(y, vh - h)) };
}
/**
 * Applies one checkbox edit to the note text. key ' ': a "-" alone at the start of a line becomes "☐ ".
 * key 'Enter' on a checkbox line: a new line with "☐ ", or, on an empty checkbox line, the box goes away.
 * key 'click' on the box at the start of a line: ☐ becomes ☑ and back. Returns { text, pos } or null (no change).
 */
function noteEdit(text, pos, key) {
  const ls = text.lastIndexOf('\n', pos - 1) + 1, le = text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos);
  const line = text.slice(ls, le), box = /^[☐☑] /.test(line);
  if (key === ' ' && text.slice(ls, pos) === '-') return { text: text.slice(0, ls) + '☐ ' + text.slice(pos), pos: ls + 2 };
  if (key === 'Enter' && box) {
    if (line.length === 2) return { text: text.slice(0, ls) + text.slice(ls + 2), pos: ls };
    return { text: text.slice(0, pos) + '\n☐ ' + text.slice(pos), pos: pos + 3 };
  }
  if (key === 'click' && box && pos - ls <= 1) return { text: text.slice(0, ls) + (line[0] === '☐' ? '☑' : '☐') + text.slice(ls + 1), pos };
  return null;
}
/** Returns the HTML of the note mirror: the text, escaped, with each ☑ line struck through. */
function noteMirrorHtml(text) {
  const e = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text.split('\n').map((l) => (/^☑ /.test(l) ? '<s>' + e(l) + '</s>' : e(l))).join('\n') + '\n';
}
/**
 * Finds a new place for a note of size w × h at (x, y) that does not cover the focus box f ({ l, t, r, b }) in a vw × vh window.
 * The places it tries: left, right, above and below f, then the four window corners, each gap px from the edge.
 * Returns null when the note does not cover f, or when no place covers less of f. Else returns the place that covers the least of f, the nearest one first.
 */
function noteDodge(x, y, w, h, f, vw, vh, gap) {
  const cover = (px, py) => Math.max(0, Math.min(px + w, f.r) - Math.max(px, f.l)) * Math.max(0, Math.min(py + h, f.b) - Math.max(py, f.t));
  const now = cover(x, y);
  if (!now) return null;
  const tries = [[f.l - gap - w, y], [f.r + gap, y], [x, f.t - gap - h], [x, f.b + gap],
    [gap, gap], [vw - w - gap, gap], [gap, vh - h - gap], [vw - w - gap, vh - h - gap]];
  let best = null, bc = now, bd = Infinity;
  for (const [px, py] of tries) {
    const p = noteClamp(px, py, w, h, vw, vh), c = cover(p.x, p.y), d = Math.hypot(p.x - x, p.y - y);
    if (c < bc || (c === bc && best && d < bd)) { best = p; bc = c; bd = d; }
  }
  return best;
}
/**
 * Moves a note of size w × h at (x, y) to another district (section) when you click the district it is in.
 * ds: the visible districts [{ id, l, t, r, b, at }], at = the time of the last click in it (0 = never). clicked: the id of the clicked district.
 * The note goes to the district you clicked longest ago (on a tie: the one farthest away), at the same relative place.
 * A note that is mostly in another district but hangs over the clicked one moves fully into its own district.
 * Returns null when the note does not touch the clicked district, or when there is no other district.
 */
function noteDistrict(x, y, w, h, ds, clicked) {
  const cx = x + w / 2, home = ds.find((d) => cx >= d.l && cx < d.r), c = ds.find((d) => d.id === clicked);
  if (!home || !c || x + w <= c.l || x >= c.r) return null;
  const mid = (d) => (d.l + d.r) / 2;
  const to = home.id !== clicked ? home
    : ds.filter((d) => d.id !== clicked).sort((a, b) => a.at - b.at || Math.abs(mid(b) - mid(c)) - Math.abs(mid(a) - mid(c)))[0];
  if (!to) return null;
  const rel = (v, lo, span) => (span > 0 ? Math.min(1, Math.max(0, (v - lo) / span)) : 0.5);
  const fx = rel(x, home.l, home.r - home.l - w), fy = rel(y, home.t, home.b - home.t - h);
  return { x: Math.round(to.l + fx * Math.max(0, to.r - to.l - w)), y: Math.round(to.t + fy * Math.max(0, to.b - to.t - h)) };
}
/** Returns the new size of a note at (x, y) after a resize to w × h: at least 160 × 110 px, and never past the right or bottom edge of a vw × vh window. */
function noteSize(w, h, x, y, vw, vh) {
  return { w: Math.round(Math.max(160, Math.min(w, vw - x))), h: Math.round(Math.max(110, Math.min(h, vh - y))) };
}
// --- end sticky note math ---
let note = { text: '', color: 'yellow', x: null, y: null, w: 240, h: 180, open: false, min: false, tilt: -1.5 };
/** Gives the note a new small random tilt (1.2° to 2.2°, left or right), like paper stuck on by hand. */
const noteRetilt = () => { note.tilt = Math.round((Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random()) * 10) / 10; };
try { note = { ...note, ...JSON.parse(localStorage.getItem('dash-note') || '{}') }; } catch {}
const saveNote = () => { try { localStorage.setItem('dash-note', JSON.stringify(note)); } catch {} };
function placeNote() {
  const el = byId('note');
  if (note.x == null) { note.x = window.innerWidth - note.w - 40; note.y = 90; }
  const p = noteClamp(note.x, note.y, el.offsetWidth || note.w, el.offsetHeight || note.h, window.innerWidth, window.innerHeight);
  note.x = p.x; note.y = p.y;
  el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  el.style.setProperty('--tilt', note.tilt + 'deg');
}
function paintNote() {
  const el = byId('note'), fab = byId('notefab');
  el.hidden = !note.open || note.min;
  fab.hidden = !note.open || !note.min;
  el.dataset.color = note.color;   // the round button stays yellow
  el.style.width = note.w + 'px'; el.style.height = note.h + 'px';
  if (byId('notetext').value !== note.text) byId('notetext').value = note.text;
  paintMirror();
  fab.title = (note.text.trim().split('\n')[0] || 'Open the sticky note').slice(0, 80);
  byId('noteBtn').setAttribute('aria-pressed', String(note.open));
  if (!el.hidden) placeNote();
  if (!fab.hidden) placeFab();
}
/** Puts the round button of a minimized note at the note's top-left corner, kept inside the window. */
function placeFab() {
  const fab = byId('notefab');
  if (note.x == null) { note.x = window.innerWidth - note.w - 40; note.y = 90; }
  const p = noteClamp(note.x, note.y, fab.offsetWidth || 40, fab.offsetHeight || 40, window.innerWidth, window.innerHeight);
  fab.style.left = p.x + 'px'; fab.style.top = p.y + 'px';
}
function paintMirror() {
  const m = byId('notemirror');
  m.innerHTML = noteMirrorHtml(byId('notetext').value);
  m.scrollTop = byId('notetext').scrollTop;
}
function showNote(open) {
  note.open = open; note.min = false; saveNote(); paintNote();
  if (open) byId('notetext').focus();
}
// the ⋯ menu button: a minimized note opens again, else it shows or hides the note
byId('noteBtn').addEventListener('click', () => showNote(note.min || !note.open));
byId('notex').addEventListener('click', () => showNote(false));
byId('notemin').addEventListener('click', () => { note.min = true; saveNote(); paintNote(); });
// the round button: drag it to move it (the note opens at that place), a click without a drag opens the note
let fabDragged = false;
byId('notefab').addEventListener('pointerdown', (e) => {
  const fab = byId('notefab'), sx = e.clientX, sy = e.clientY, dx = sx - fab.offsetLeft, dy = sy - fab.offsetTop;
  fabDragged = false;
  const move = (ev) => {
    if (!fabDragged && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
    if (!fabDragged) { fabDragged = true; document.body.classList.add('notedrag'); }
    note.x = ev.clientX - dx; note.y = ev.clientY - dy; placeFab();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    if (fabDragged) saveNote();
  }, { once: true });
});
byId('notefab').addEventListener('click', () => { if (fabDragged) { fabDragged = false; return; } showNote(true); });
byId('notetext').addEventListener('input', (e) => { note.text = e.target.value; saveNote(); paintMirror(); });
byId('notetext').addEventListener('scroll', () => { byId('notemirror').scrollTop = byId('notetext').scrollTop; });
// checkboxes: "-" and a space at the start of a line makes a box, Enter continues the list, a click on a box checks it
const noteApply = (e, key) => {
  const ta = byId('notetext');
  if (ta.selectionStart !== ta.selectionEnd) return;
  const r = noteEdit(ta.value, ta.selectionStart, key);
  if (!r) return;
  e.preventDefault();
  ta.value = r.text; ta.setSelectionRange(r.pos, r.pos);
  note.text = r.text; saveNote(); paintMirror();
};
byId('notetext').addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) noteApply(e, e.key);
});
byId('notetext').addEventListener('click', (e) => noteApply(e, 'click'));
byId('note').querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
  note.color = b.dataset.color; saveNote(); paintNote();
}));
byId('notebar').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  e.preventDefault();
  const el = byId('note'), dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
  const move = (ev) => { note.x = ev.clientX - dx; note.y = ev.clientY - dy; placeNote(); };
  document.body.classList.add('notedrag');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    noteRetilt(); placeNote(); saveNote();
  }, { once: true });
});
// the resize grip at the bottom-right corner: drag it to change the size, the new size is kept
byId('notegrip').addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  const el = byId('note'), sx = e.clientX, sy = e.clientY, sw = el.offsetWidth, sh = el.offsetHeight;
  const move = (ev) => {
    const z = noteSize(sw + ev.clientX - sx, sh + ev.clientY - sy, note.x, note.y, window.innerWidth, window.innerHeight);
    note.w = z.w; note.h = z.h;
    el.style.width = z.w + 'px'; el.style.height = z.h + 'px';
  };
  document.body.classList.add('noteresize');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('noteresize');
    saveNote();
  }, { once: true });
});
window.addEventListener('resize', () => { if (note.open) paintNote(); });
// the note runs away from your focus: a click or a mouse-wheel scroll in the district the note is in (side pane, plan list, middle page, chat)
// sends the note (or its round button) to another district (noteDistrict). A click outside the districts (the header) moves it off
// the clicked part only (noteDodge); a scroll there does not move it. A click or a scroll on the note itself keeps it in place.
// The side pane (#logpane: logs, reports) lies over the right part of the page, so it comes first and cuts the districts under it.
// In the file view of a PR the file list (#ptree) is a district of its own: it cuts the middle page at its right edge.
const noteDistricts = [['pane', '#logpane'], ['list', 'aside'], ['tree', '#ptree'], ['main', '#detail'], ['main', '#board'], ['chat', '#chat']];
const noteClickAt = {};
/** Returns the visible districts of the page, with the time of the last click in each. An open side pane cuts the districts under it at its left edge.
 * The file list of the file view cuts the middle page at its right edge. */
function noteDistrictBoxes() {
  let boxes = noteDistricts.map(([id, sel]) => [id, document.querySelector(sel)])
    .filter(([, el]) => el && !el.hidden && el.offsetWidth)
    .map(([id, el]) => { const r = el.getBoundingClientRect(); return { id, l: r.left, t: r.top, r: r.right, b: r.bottom, at: noteClickAt[id] || 0 }; });
  const tree = boxes.find((d) => d.id === 'tree');
  if (tree) boxes = boxes.map((d) => (d.id === 'main' && d.l <= tree.l && d.r > tree.r ? { ...d, l: Math.max(d.l, tree.r) } : d));
  const pane = boxes.find((d) => d.id === 'pane');
  if (!pane) return boxes;
  return boxes.map((d) => (d === pane ? d : { ...d, r: Math.min(d.r, pane.l) })).filter((d) => d.r - d.l >= 40);
}
/** Returns the focus box of a click: the clicked block (at least 160 × 28 px), cut to 640 × 400 px around the click. */
function noteFocusBox(target, cx, cy) {
  let el = target instanceof Element ? target : target.parentElement;
  while (el && el.parentElement && el !== document.body) {
    const r = el.getBoundingClientRect();
    if (r.width >= 160 && r.height >= 28) break;
    el = el.parentElement;
  }
  const r = el.getBoundingClientRect();
  return { l: Math.max(r.left, cx - 320), t: Math.max(r.top, cy - 200), r: Math.min(r.right, cx + 320), b: Math.min(r.bottom, cy + 200) };
}
/** Moves the note away from the place of the click or the wheel scroll e (see above). scroll: true for a wheel event, which moves the note only inside a district. */
function noteRunAway(e, scroll) {
  if (!note.open || note.x == null || e.target.closest?.('#note, #notefab')) return;
  const el = byId(note.min ? 'notefab' : 'note');
  if (!el.offsetWidth) return;
  const hit = noteDistricts.find(([, sel]) => e.target.closest?.(sel));
  if (!hit && scroll) return;
  if (hit) noteClickAt[hit[0]] = Date.now();
  const p = hit ? noteDistrict(note.x, note.y, el.offsetWidth, el.offsetHeight, noteDistrictBoxes(), hit[0]) : noteDodge(note.x, note.y, el.offsetWidth, el.offsetHeight, noteFocusBox(e.target, e.clientX, e.clientY), window.innerWidth, window.innerHeight, 12);
  if (!p) return;
  el.classList.add('noteslide');
  note.x = p.x; note.y = p.y; noteRetilt();
  if (note.min) placeFab(); else placeNote();
  saveNote();
  setTimeout(() => el.classList.remove('noteslide'), 260);
}
document.addEventListener('pointerdown', (e) => noteRunAway(e, false), true);
document.addEventListener('wheel', (e) => noteRunAway(e, true), { capture: true, passive: true });
// another shipyard.test tab changed the note
window.addEventListener('storage', (e) => {
  if (e.key !== 'dash-note') return;
  try { note = { ...note, ...JSON.parse(e.newValue || '{}') }; } catch {}
  paintNote();
});
paintNote();
// --- end sticky note ---
byId('boardBtn').addEventListener('click', () => boardOn ? leaveBoard() : openBoard());
byId('bpClose').addEventListener('click', () => goHome());
byId('boardExit').addEventListener('click', () => leaveBoard());
// the tab strip has no scrollbar (it covered the tabs): an up/down mouse wheel scrolls it sideways
byId('stabs').addEventListener('wheel', (e) => {
  const S = byId('stabs');
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || S.scrollWidth <= S.clientWidth) return;
  e.preventDefault(); S.scrollLeft += e.deltaY;
}, { passive: false });
initPlans({
  get ROW0() { return ROW0; },
  get STATUSES() { return STATUSES; },
  get VSCODE_SVG() { return VSCODE_SVG; },
  get archivedMatches() { return archivedMatches; },
  get autoChips() { return autoChips; },
  get boardOn() { return boardOn; },
  get bootstrapCollectChip() { return bootstrapCollectChip; },
  get bootstrapRunButtons() { return bootstrapRunButtons; },
  get bootstrapUpgradeChip() { return bootstrapUpgradeChip; },
  get byId() { return byId; },
  get chatChip() { return chatChip; },
  get ckChat() { return ckChat; }, set ckChat(value) { ckChat = value; },
  get ckChatGroup() { return ckChatGroup; }, set ckChatGroup(value) { ckChatGroup = value; },
  get ckGroups() { return ckGroups; },
  get ckPick() { return ckPick; },
  get collapsedProjects() { return collapsedProjects; },
  get copyText() { return copyText; },
  get dotClass() { return dotClass; },
  get esc() { return esc; },
  get escA() { return escA; },
  get fastLaneChip() { return fastLaneChip; },
  get find() { return find; },
  get foldedParents() { return foldedParents; },
  get groupBarHtml() { return groupBarHtml; },
  get groupFold() { return groupFold; },
  get groupFoldNext() { return groupFoldNext; },
  get groupOffer() { return groupOffer; },
  get inLine() { return inLine; },
  get insPlanUsage() { return insPlanUsage; },
  get insTok() { return insTok; },
  get insUsd() { return insUsd; },
  get keepTab() { return keepTab; },
  get kidChips() { return kidChips; },
  get matchesFields() { return matchesFields; },
  get matchesQ() { return matchesQ; },
  get minutesText() { return minutesText; },
  get modeOf() { return modeOf; },
  get moveNext() { return moveNext; },
  get muteBusy() { return muteBusy; },
  get muteSave() { return muteSave; },
  get notStarted() { return notStarted; },
  get onbOpenCards() { return onbOpenCards; },
  get openGroupForm() { return openGroupForm; },
  get openGuide() { return openGuide; },
  get openLog() { return openLog; },
  get openMark() { return openMark; },
  get openRunLink() { return openRunLink; },
  get openSession() { return openSession; },
  get openSuggest() { return openSuggest; },
  get openUpgradeReport() { return openUpgradeReport; },
  get outOf() { return outOf; },
  get picked() { return picked; },
  get planRows() { return planRows; },
  get plans() { return plans; },
  get post() { return post; },
  get prChip() { return prChip; },
  get prNumChip() { return prNumChip; },
  get projLook() { return projLook; },
  get projPill() { return projPill; },
  get projScope() { return projScope; },
  get projStyle() { return projStyle; },
  get refresh() { return refresh; },
  get renderBar() { return renderBar; },
  get renderDetail() { return renderDetail; },
  get revealInSide() { return revealInSide; },
  get runningFor() { return runningFor; },
  get saveCollapsed() { return saveCollapsed; },
  get saveFoldedParents() { return saveFoldedParents; },
  get scopeHas() { return scopeHas; },
  get selected() { return selected; }, set selected(value) { selected = value; },
  get setMood() { return setMood; },
  get showChecklist() { return showChecklist; },
  get showLaunchError() { return showLaunchError; },
  get shownStartKeys() { return shownStartKeys; },
  get sideDoubleClick() { return sideDoubleClick; },
  get slotLabel() { return slotLabel; },
  get slotWaiting() { return slotWaiting; },
  get startDrag() { return startDrag; },
  get startKeys() { return startKeys; },
  get startRank() { return startRank; },
  get starting() { return starting; },
  get state() { return state; },
  get stripStale() { return stripStale; }, set stripStale(value) { stripStale = value; },
  get tabPreviewNext() { return tabPreviewNext; }, set tabPreviewNext(value) { tabPreviewNext = value; },
  get ticketUrl() { return ticketUrl; },
  get treeGuides() { return treeGuides; },
  get upgradeStripOf() { return upgradeStripOf; },
  get visiblePlans() { return visiblePlans; },
  get waitsStart() { return waitsStart; },
  get wts() { return wts; }
});
initPlanRows({ byId, outOf, OUT_CLASS, escA, prChip, projLook, get plans() { return plans; }, get wts() { return wts; }, get ups() { return ups; }, get selected() { return selected; }, get projScope() { return projScope; }, get state() { return state; } });
initScopeMenu({ saveScope, find, renderList, drawSessionTabs, renderBoard, renderBar, renderInsights, tabsShown,
  applyView, showChecklist, renderDetail, renderEmptyDetail, byId, projPill, projLook, escA, outOf, muteSave,
  get projScope() { return projScope; }, set projScope(v) { projScope = v; },
  get state() { return state; }, get plans() { return plans; },
  get selected() { return selected; }, set selected(v) { selected = v; },
  get boardOn() { return boardOn; }, get sessionTabs() { return sessionTabs; },
  set scopePush(v) { scopePush = v; }, get insData() { return insState.insData; },
  get lanesAllBusy() { return lanesAllBusy; }, get muteBusy() { return muteBusy; } });
initInsightsFilters({ byId, escA, ckGroups, projLook, renderInsights, get projScope() { return projScope; }, get state() { return state; }, get plans() { return plans; } });
initInsightsPage({ byId, escA, projLook, get projLookKey() { return projLookKey; }, get plans() { return plans; } });
// the week tooltip: the week, its runs and the spend per project
byId('insights').addEventListener('pointermove', (e) => {
  const tip = byId('insights').querySelector('.instip');
  if (!tip) return;
  const g = e.target.closest && e.target.closest('[data-tip]');
  if (!g) { tip.hidden = true; return; }
  tip.textContent = g.dataset.tip;
  tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = (e.clientY + 14) + 'px';
});
byId('insights').addEventListener('pointerleave', () => { const tip = byId('insights').querySelector('.instip'); if (tip) tip.hidden = true; });
initTour({ byId, esc, setPage, syncUrl, renderList, renderDetail, get nativeMenu() { return nativeMenu; }, get selected() { return selected; }, set selected(value) { selected = value; }, get plans() { return plans; } });
initGuide({ byId, esc, escA, projLook, syncUrl, ckGroups, routerState, chatNoPlan, syncChat, drawHdTabs, drawSessionTabs, renderChecklist, groupOffer, refresh, hueHex, PROJ_HUES, autoShort, copyText, answer, openLauncherSetup, closeLog, startTour, get scopeKey() { return scopeKey; }, set scopeKey(value) { scopeKey = value; }, get checkGroup() { return checkGroup; }, set checkGroup(value) { checkGroup = value; }, get projScope() { return projScope; }, get boardOn() { return boardOn; }, get state() { return state; }, get ch() { return ch; } });
initTopMenu({ byId, post, openNewSession, openSearch, escA, ago, get pcs() { return pcs; } });
const chatOperations = {
  get EVENTS_HEAD() { return EVENTS_HEAD; },
  get chatMetaKey() { return chatMetaKey; },
  get prDiff() { return prDiff; },
  get chatSetMode() { return chatSetMode; },
  get chatHistDraft() { return chatHistDraft; }, set chatHistDraft(v) { chatHistDraft = v; },
  get chatHistList() { return chatHistList; }, set chatHistList(v) { chatHistList = v; },
  get find() { return find; },
  get byId() { return byId; },
  get chatAnswered() { return chatAnswered; },
  get markAnswered() { return markAnswered; },
  get renderList() { return renderList; },
  get escA() { return escA; },
  get esc() { return esc; },
  get projPill() { return projPill; },
  get CHAT_MODES() { return CHAT_MODES; },
  get chatDraft() { return chatDraft; },
  get chatMenu() { return chatMenu; },
  get chatKey() { return chatKey; },
  get chatAddImgs() { return chatAddImgs; },
  get paintImgs() { return paintImgs; },
  get post() { return post; },
  get chatSendMsg() { return chatSendMsg; },
  get prData() { return prData; },
  get chatJump() { return chatJump; },
  get keyOfPrLink() { return keyOfPrLink; },
  get keepTab() { return keepTab; },
  get openSession() { return openSession; },
  get copyText() { return copyText; },
  get chatLoad() { return chatLoad; },
  get jumpToBottom() { return jumpToBottom; },
  get pinLastAsk() { return pinLastAsk; },
  get keepReadingPlace() { return keepReadingPlace; },
  get paintSel() { return paintSel; },
  get chatState() { return chatState; },
  get localSoon() { return localSoon; },
  get paintLive() { return paintLive; },
  get chatMetas() { return chatMetas; },
  get loadPr() { return loadPr; },
  get chatImgs() { return chatImgs; },
  get chatQs() { return chatQs; },
  get projLook() { return projLook; },
  get Boolean() { return Boolean; },
  get mdState() { return mdState; },
  get isEventMsg() { return isEventMsg; },
  get md() { return md; },
  get localOnly() { return localOnly; },
  get chatNoPlan() { return chatNoPlan; },
  get paintSend() { return paintSend; },
  get paintContext() { return paintContext; },
  get paintIdle() { return paintIdle; },
  get mdLive() { return mdLive; },
  get stopIfNotReady() { return stopIfNotReady; },
  get chatWho() { return chatWho; },
  get setReady() { return setReady; },
  get clearHint() { return clearHint; },
  get chatHistPush() { return chatHistPush; },
  get setChatSel() { return setChatSel; },
  get chatW() { return chatW; }, set chatW(v) { chatW = v; },
  get chatMode() { return chatMode; }, set chatMode(v) { chatMode = v; },
  get chatModel() { return chatModel; }, set chatModel(v) { chatModel = v; },
  get ch() { return ch; }, set ch(v) { ch = v; },
  get chatLock() { return chatLock; }, set chatLock(v) { chatLock = v; },
  get chatSel() { return chatSel; }, set chatSel(v) { chatSel = v; },
  get chatHist() { return chatHist; }, set chatHist(v) { chatHist = v; },
  get chatHistAt() { return chatHistAt; }, set chatHistAt(v) { chatHistAt = v; },
  get state() { return state; }, set state(v) { state = v; },
  get plans() { return plans; }, set plans(v) { plans = v; },
  get wts() { return wts; }, set wts(v) { wts = v; },
  get selected() { return selected; }, set selected(v) { selected = v; },
};

const selectedLinesOperations = {
  get byId() { return byId; },
  get escA() { return escA; },
  get esc() { return esc; },
  get chatNoPlan() { return chatNoPlan; },
  get prFile() { return prFile; },
  get setChatWidth() { return setChatWidth; },
  get answer() { return answer; },
  get prData() { return prData; },
  get drawHdTabs() { return drawHdTabs; },
  get paintSync() { return paintSync; },
  get projPill() { return projPill; },
  get inline() { return inline; },
  get VSCODE_SVG() { return VSCODE_SVG; },
  get post() { return post; },
  get prTab() { return prTab; },
  get renderDetail() { return renderDetail; },
  get loadLocal() { return loadLocal; },
  get drawFilesView() { return drawFilesView; },
  get prDiff() { return prDiff; },
  get prLocal() { return prLocal; },
  get bindPrTabs() { return bindPrTabs; },
  get prTabs() { return prTabs; },
  get drawPr() { return drawPr; },
  get drawFiles() { return drawFiles; },
  get prStateWord() { return prStateWord; },
  get PR_CHIP() { return PR_CHIP; },
  get prChip() { return prChip; },
  get GITHUB_SVG() { return GITHUB_SVG; },
  get refresh() { return refresh; },
  get prNotes() { return prNotes; },
  get alertUser() { return alertUser; },
  get alertBody() { return alertBody; },
  get prErr() { return prErr; },
  get chatSel() { return chatSel; }, set chatSel(v) { chatSel = v; },
  get ch() { return ch; }, set ch(v) { ch = v; },
  get chatW() { return chatW; }, set chatW(v) { chatW = v; },
  get selected() { return selected; }, set selected(v) { selected = v; },
  get lastPrDraw() { return lastPrDraw; }, set lastPrDraw(v) { lastPrDraw = v; },
  get ticking() { return ticking; }, set ticking(v) { ticking = v; },
};
const notPushedOperations = {
  get prLocal() { return prLocal; },
  get localCmp() { return localCmp; }, set localCmp(v) { localCmp = v; },
  get localShow() { return localShow; }, set localShow(v) { localShow = v; },
  get localOnly() { return localOnly; },
  get parseDiff() { return parseDiff; },
  get prData() { return prData; },
  get esc() { return esc; },
  get escA() { return escA; },
  get drawFilesView() { return drawFilesView; },
  get byId() { return byId; },
  get busy() { return busy; },
  get answer() { return answer; },
  get ticking() { return ticking; },
  get lastPrDraw() { return lastPrDraw; }, set lastPrDraw(v) { lastPrDraw = v; },
  get refresh() { return refresh; },
  get renderDetail() { return renderDetail; },
  get selected() { return selected; }, set selected(v) { selected = v; },
  get find() { return find; },
  get monoDragging() { return monoDragging; },
  get prTab() { return prTab; },
  get selectionLive() { return selectionLive; },
  get prDiff() { return prDiff; },
  get prFile() { return prFile; },
  get renderList() { return renderList; },
};
const monacoOperations = {
  get byId() { return byId; },
  get diffSplit() { return diffSplit; } , set diffSplit(v) { diffSplit = v; },
  get diffRatio() { return diffRatio; },
  get setDiffRatio() { return setDiffRatio; },
  get chatPickFromEditor() { return chatPickFromEditor; },
  get prDiff() { return prDiff; },
  get prLocal() { return prLocal; },
  get viewFiles() { return viewFiles; },
  get localStrip() { return localStrip; },
  get localShow() { return localShow; },
  get bindStrip() { return bindStrip; },
  get prFile() { return prFile; },
  get syncUrl() { return syncUrl; },
  get prClosedDirs() { return prClosedDirs; },
  get prFileQ() { return prFileQ; },
  get closedGroups() { return closedGroups; },
  get isViewed() { return isViewed; },
  get isRecheck() { return isRecheck; },
  get esc() { return esc; },
  get escA() { return escA; },
  get FRESH_MS() { return FRESH_MS; },
  get diffFull() { return diffFull; } , set diffFull(v) { diffFull = v; },
  get fullHunks() { return fullHunks; },
  get marksText() { return marksText; },
  get treeWidth() { return treeWidth; },
  get splitObs() { return splitObs; },
  get layoutSplit() { return layoutSplit; },
  get diffHtml() { return diffHtml; },
  get marksKey() { return marksKey; },
  get prViewed() { return prViewed; },
  get prRecheck() { return prRecheck; },
  get saveViewed() { return saveViewed; },
  get saveRecheck() { return saveRecheck; },
  get monoDragging() { return monoDragging; } , set monoDragging(v) { monoDragging = v; },
};
const prOperations = {
  get BT() { return BT; },
  get GITHUB_SVG() { return GITHUB_SVG; },
  get answer() { return answer; },
  get byId() { return byId; },
  get closeSession() { return closeSession; },
  get esc() { return esc; },
  get escA() { return escA; },
  get find() { return find; },
  get goHome() { return goHome; },
  get hasChat() { return hasChat; },
  get inline() { return inline; },
  get kindName() { return kindName; },
  get lastPrDraw() { return lastPrDraw; } , set lastPrDraw(v) { lastPrDraw = v; },
  get localOn() { return localOn; },
  get md() { return md; },
  get noteClamp() { return noteClamp; },
  get prData() { return prData; },
  get prDiff() { return prDiff; },
  get prLocal() { return prLocal; },
  get prRecheck() { return prRecheck; },
  get prSecOpen() { return prSecOpen; } , set prSecOpen(v) { prSecOpen = v; },
  get prTab() { return prTab; },
  get prViewed() { return prViewed; },
  get projLook() { return projLook; },
  get refresh() { return refresh; },
  get renderDetail() { return renderDetail; },
  get renderList() { return renderList; },
  get selected() { return selected; } , set selected(v) { selected = v; },
  get setSelTitle() { return setSelTitle; },
  get shownTabs() { return shownTabs; },
  get tabTitle() { return tabTitle; },
};
initPrTabs(prOperations);
initPrBodySections(prOperations);
initMergedCard(prOperations);
initMonaco(monacoOperations);
initNotPushed(notPushedOperations);
initSelectedLines(selectedLinesOperations);
initChatComposer(chatOperations);
initChatPanel(chatOperations);
initChatStream(chatOperations);
const checklistOperations = { LEAD_SLUG, md, inline, mdState, get ckView() { return ckView; }, set ckView(v) { ckView = v; }, get ckSprintPick() { return ckSprintPick; }, set ckSprintPick(v) { ckSprintPick = v; }, get ckYouTab() { return ckYouTab; }, set ckYouTab(v) { ckYouTab = v; }, ckPillsHtml, jumpCardHtml, ckJumpOff, sprintBoxHtml, sprintHistoryHtml, ledgerBody, sprintFacts, cpName, ckSpan, sprintNext, byId, get scopeKey() { return scopeKey; }, set scopeKey(v) { scopeKey = v; }, ckGroups, get projScope() { return projScope; }, set projScope(v) { projScope = v; }, ckPick, get checkGroup() { return checkGroup; }, set checkGroup(v) { checkGroup = v; }, closeLog, get selected() { return selected; }, set selected(v) { selected = v; }, get boardOn() { return boardOn; }, set boardOn(v) { boardOn = v; }, applyView, scopeSet, renderList, markDetailProject, syncChat, drawHdTabs, drawSessionTabs, paintMergedCard, syncUrl, setPage, renderEmptyDetail, get ckBusy() { return ckBusy; }, set ckBusy(v) { ckBusy = v; }, get ckPending() { return ckPending; }, set ckPending(v) { ckPending = v; }, get ckGen() { return ckGen; }, set ckGen(v) { ckGen = v; }, get ckChatGroup() { return ckChatGroup; }, set ckChatGroup(v) { ckChatGroup = v; }, routerState, selectionIn, checklistHtml, ckFolds, ckShowView, ckShowSprint, renderDetail, bindJumpCard, bindSprintBox, ckChatTabsHtml, ckCondBarHtml, groupNameFor, saveGroups, refresh, esc, escA, projPill, ticketUrl, ckLeadState, ckOpenAttr, insMin, insTok, insUsd, ckSprintTab, copyText, post, renderChecklist, get state() { return state; }, get ckChat() { return ckChat; }, set ckChat(v) { ckChat = v; } };
initJumpCard(checklistOperations);
initChecklistView(checklistOperations);
initChecklistPanel(checklistOperations);
initSprints(checklistOperations);
initSprintShare(checklistOperations);
readUrl(true);
drawScopeBtn();   // the stored or linked pick shows before the first state arrives
applyView();
applyPage();
byId('side').innerHTML = '<div class="dim" style="padding:14px">loading plans…</div>';
refresh();
let lastTick = Date.now();
setInterval(() => {
  const fast = Date.now() < fastUntil || plans.some(starting);
  if (!fast && Date.now() - lastTick < 5000) return;
  lastTick = Date.now(); refresh();
}, 1000);
/**
 * Runs the one-time actions of a link query `search` (a notification click, a shared link): ?settings, ?scout,
 * ?fleet, ?checklist (with q), ?tour and ?guide. The start of the page runs it for its own URL; openUrl() for a
 * link that opens in the page that is open. The drawers wait for the first paint, so they know the plans.
 */
function linkActions(search) {
  const q = new URLSearchParams(search);
  if (q.get('settings')) openSettings();
  // a click on a scout notification; after the first paint, so the drawer knows the plans
  if (q.get('scout')) {
    const scoutWhenPainted = () => (firstPaint ? openScout() : setTimeout(scoutWhenPainted, 200));
    scoutWhenPainted();
  }
  // a click on a fleet notification (?fleet=1&n=<notice key>): the fleet drawer, after the first paint
  if (q.get('fleet')) {
    const fleetWhenPainted = () => (firstPaint ? openFleet() : setTimeout(fleetWhenPainted, 200));
    fleetWhenPainted();
  }
  // a click on a "submodule behind" or "needs triage" notification: the checklist of that group (the first group when it is gone).
  // The link is about that group, so it always picks it, also from "All projects"; the start adds no history entry
  const ckq = q.get('checklist');
  if (ckq) {
    const checkWhenPainted = () => {
      if (!firstPaint) return setTimeout(checkWhenPainted, 200);
      // the link acts once: a reload must not pick the group again over a pick made after it
      const u = new URLSearchParams(location.search);
      u.delete('checklist');
      history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : ''));
      urlReplaceNext = true;
      if (ckGroups(state).includes(ckq)) scopeSet('group:' + ckq);
      showChecklist(ckq);
    };
    checkWhenPainted();
  }
  if (q.get('tour')) {
    const tourWhenPainted = () => (firstPaint ? startTour() : setTimeout(tourWhenPainted, 200));
    tourWhenPainted();
  }
  if (q.get('guide')) openGuide(+q.get('guide') - 1 || 0);
}
linkActions(location.search);
jumpToBottom(byId('logbody'));
