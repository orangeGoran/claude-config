import { FEATURE_PAGES } from './features.js';
import { jumpToBottom, jumpToTop, pinLastAsk, keepReadingPlace } from './shell/list-helpers.js';
import { initCopy, selectionIn, selectionLive, copyText } from './shell/copy.js';
import { initStatePoll, refresh } from './shell/state-poll.js';
import { initEscapeKeys, initKeys, nativeMenu, keysOwnedNow, goNextAsk } from './shell/keys.js';
import { initLanes, lanesAllBusy, openSuggest, openSuggestAll } from './drawers/lanes.js';
import { initStickyNote, noteClamp } from './shell/sticky-note.js';

import { initBoard, boardF, applyView, openBoard, leaveBoard, openFromBoard, renderBoard, drawPlansBtn } from './ship/board.js';
import { initHome, goHome } from './shell/home.js';
import { redrawMermaid } from "./mermaid.js";
import { initFaviconRing, unseen, setMood, setSelTitle, paintTitle } from './shell/favicon-ring.js';
import { initPrTabs, openRunLink, prStateWord, prNumChip, prChip, saveViewed, localOnly, marksKey, isViewed, saveRecheck, isRecheck, marksText, prTabs, filesBtn, drawHdTabs, bindPrTabs, PR_CHIP } from './pr/tabs.js';
import { initPlans, renderList, modeLabel, ago, visibleWts, wtChips } from './ship/plans.js';
import { initPlanRows, starting, notStarted, inLine, lineWhy, waitsStart, startRank, shownStartKeys, startKeys, dotClass, chatAnswered, chatUnread, markAnswered, markUnread, chatChip, autoChips, matchesFields, keyOfPrLink, matchesQ, visiblePlans, archivedMatches, doneOnly, setDoneOnly } from './ship/plan-rows.js';
import { initAlerts, alertBody, alertUser, checkAlerts, setTodoCards } from './alerts/alerts.js';
import { scopeHas, scopeFor, scopeValid, scopeOpenSwitch, alertMuted } from './shell/scope.js';
import { initScopeMenu, scopeSet, setProjScope, drawScopeBtn, drawScopeMenu, muteSave, muteLocal, muteBusy } from './shell/scope-menu.js';
import { initTopMenu } from './shell/top-menu.js';
import { initActivityBar } from './shell/activity-bar.js';
import { watchPageDividers } from './shell/divider-value.js';
import { viewBind } from './shell/view.js';
import { initPanes, panesApi } from './shell/panes.js';
import { ckTabItem } from './shell/ck-tab.js';
import { routerState, initRouter, applyPage, setPage, syncUrl, readUrl, linkActions } from './shell/router.js';
// The page sections live in page/js/ as browser modules; main.js is the entry module and imports them.
import { BT, esc } from './text.js';
import { mdState, inline, md, mdLive, foldKeys } from './markdown.js';
import { slotWaiting, slotLabel } from './slot-wait.js';
import { setReady, stopIfNotReady, clearHint } from './not-ready.js';
import { detailSig, detailTyping } from './detail-sig.js';
import { icon, setIconText } from './icons.js';

const emptyFeature = () => '';
const { initSessionTabs = emptyFeature, bindTabStrip = emptyFeature, tabsOpen = emptyFeature, tabsPreview = emptyFeature, tabsPrune = emptyFeature, tabsShown = emptyFeature, saveTabViews = emptyFeature, saveTabs = emptyFeature, sideDoubleClick = emptyFeature, keepTab = emptyFeature, tabTitle = emptyFeature, shownTabs = emptyFeature, drawSessionTabs = emptyFeature, openSession = emptyFeature, closeSession = emptyFeature, touchTab = emptyFeature, switchSession = emptyFeature, nextSession = emptyFeature, reopenSession = emptyFeature, IS_MAC = false } = FEATURE_PAGES.tabs || {};
const { initPalette = emptyFeature, byLastActive = emptyFeature, paletteOpen = emptyFeature, paletteDraw = emptyFeature, openSearch = emptyFeature, closeSearch = emptyFeature, tabSwStep = emptyFeature, tabSwEnd = emptyFeature, getTabSw = emptyFeature } = FEATURE_PAGES.palette || {};
const { initGuide = emptyFeature, onbOpenCards = emptyFeature, markDetailProject = emptyFeature, renderEmptyDetail = emptyFeature, openGuide = emptyFeature, closeGuide = emptyFeature, paintDemo = emptyFeature, initTour = emptyFeature, startTour = emptyFeature, initLauncher = emptyFeature, openLauncherSetup = emptyFeature, initSettings = emptyFeature, openSettings = emptyFeature, bootstrapUpgradeChip = emptyFeature, bootstrapRunButtons = emptyFeature, renderUpgradeDetail = emptyFeature, renderProjectChatDetail = emptyFeature, upgradeStripOf = emptyFeature, bootstrapCollectChip = emptyFeature, openUpgradeReport = emptyFeature } = FEATURE_PAGES.settings || {};
const { initInsightsPage = emptyFeature, renderInsights = emptyFeature, insState = {}, initInsightsFilters = emptyFeature, loadInsights = emptyFeature, insPrKey = emptyFeature, runUsageHtml = null } = FEATURE_PAGES.insights || {};
const { insUsd = emptyFeature, insMin = emptyFeature, insPlanUsage = emptyFeature, insTok = emptyFeature, pageFromUrl = () => 'dashboard' } = FEATURE_PAGES.insights || {};
const { dockPush = emptyFeature, initChecklistPanel = emptyFeature, showChecklist = emptyFeature, showAllChat = emptyFeature, showSprint = emptyFeature, renderChecklist = emptyFeature, markDockPlan = emptyFeature, openGroupForm = emptyFeature, initChecklistView = emptyFeature, ckFolds = emptyFeature, ckOpenAttr = emptyFeature, ckLeadState = emptyFeature, ckChatTabsHtml = emptyFeature, checklistHtml = emptyFeature, ckShowSprint = emptyFeature, ckCondBarHtml = emptyFeature, initChecklistPeek = emptyFeature, ckSearch = { q: '' } } = FEATURE_PAGES.checklist || {};
const { initNewSession = emptyFeature, openNewSession = emptyFeature } = FEATURE_PAGES.chat || {};
const { initChatsSide = emptyFeature, renderChatSide = emptyFeature, chatGroups = () => [] } = FEATURE_PAGES.chat || {};
const { initAfterMerge = emptyFeature, paintAfterMerge = emptyFeature } = FEATURE_PAGES['after-merge'] || {};
const { chatsModel = () => ({ conductors: [], chats: [], archived: [] }), openChatRow = emptyFeature, revealChatRow = emptyFeature } = FEATURE_PAGES.chat || {};
const { initLog = emptyFeature, drawerBackNow = () => null, setBack = emptyFeature, openLog = emptyFeature, closeLog = emptyFeature, dropLogForm = emptyFeature, loadLog = emptyFeature } = FEATURE_PAGES.chat || {};
const { initChatComposer = emptyFeature, chatMenu = emptyFeature, chatKey = emptyFeature, chatImgLoad = emptyFeature, chatAddImgs = emptyFeature, paintImgs = emptyFeature } = FEATURE_PAGES.chat || {};
const { initChatPanel = emptyFeature, hasChat = emptyFeature, chatNoPlan = emptyFeature, isEventMsg = emptyFeature, chatWho = emptyFeature, chatQs = emptyFeature, chatMetaKey = emptyFeature, chatHistPush = emptyFeature, focusChat = emptyFeature, setChatWidth = emptyFeature, syncChat = emptyFeature, chatUnbind = emptyFeature, boundChats = () => [], watchChat = emptyFeature, paintContext = emptyFeature, paintIdle = emptyFeature, paintSync = emptyFeature, paintSend = emptyFeature, chatSetMode = emptyFeature } = FEATURE_PAGES.chat || {};
const { initChatStream = emptyFeature, chatLoad = emptyFeature, chatTime = emptyFeature, runningFor = emptyFeature, minutesText = emptyFeature, ticketUrl = emptyFeature, planIssues = emptyFeature, chatState = emptyFeature, paintLive = emptyFeature, chatSendMsg = emptyFeature } = FEATURE_PAGES.chat || {};
const { initPlanDetail = emptyFeature, renderDetail = emptyFeature, addCopyRow = emptyFeature, initLeftMenu = emptyFeature, collapsedProjects = new Set(), foldedParents = new Set(), saveCollapsed = emptyFeature, saveFoldedParents = emptyFeature, revealInSide = emptyFeature, scrollToSelected = emptyFeature, groupFold = emptyFeature, groupFoldNext = emptyFeature, groupFoldToggle = emptyFeature, groupBarHtml = emptyFeature, grpSprintsHtml = () => '', groupOffer = emptyFeature, saveGroups = emptyFeature, ROW0 = emptyFeature, planRows = emptyFeature, kidChips = emptyFeature, treeGuides = emptyFeature, planSprintInfo = () => null } = FEATURE_PAGES.plans || {};
const {  initDividers  = emptyFeature,  initDiff = emptyFeature, parseDiff = emptyFeature, fullHunks = emptyFeature, diffHtml = emptyFeature, narrowDiff = emptyFeature, watchNarrow = emptyFeature, drawFiles  = emptyFeature,  initPrView = emptyFeature, drawPr  = emptyFeature,  initWorktreeView = emptyFeature, renderWtDetail  = emptyFeature,  initImageView  = emptyFeature,  initPrBodySections = emptyFeature, savePrSec = emptyFeature, prSecIsOpen = emptyFeature, prSections = emptyFeature, prTaskRender = emptyFeature, prBodyHtml  = emptyFeature,  initMergedCard = emptyFeature, mergedLine = emptyFeature, paintMergedCard  = emptyFeature,  initMonaco = emptyFeature, monoTheme = emptyFeature, drawFilesView  = emptyFeature,  initNotPushed = emptyFeature, loadLocal = emptyFeature, localOn = emptyFeature, viewFiles = emptyFeature, localStrip = emptyFeature, bindStrip = emptyFeature, localSoon = emptyFeature, chatJump  = emptyFeature,  initSelectedLines = emptyFeature, bindChatDivider = emptyFeature, setChatSel = emptyFeature, paintSel = emptyFeature, chatPickFromEditor = emptyFeature, loadPr = emptyFeature, renderLocalTab = emptyFeature, renderPrTab = emptyFeature, drawBarAction = emptyFeature, busy = emptyFeature, prAct = emptyFeature, closePr = emptyFeature, splitPrBody  = emptyFeature } = FEATURE_PAGES.pr || {};
const { initJumpCard = emptyFeature, ledgerBody = emptyFeature, ckJumpOff = emptyFeature, jumpCardHtml = emptyFeature, bindJumpCard = emptyFeature } = FEATURE_PAGES['contracts-jump'] || {};
const { initSprints = emptyFeature, ckSpan = emptyFeature, sprintFacts = () => ({ missed: [], total: 0, done: 0, going: 0 }), cpName = emptyFeature, sprintNext = emptyFeature, ckPillsHtml = emptyFeature, sprintConfirmHtml = emptyFeature, sprintBoxHtml = emptyFeature, sprintHistoryHtml = emptyFeature, initSprintShare = emptyFeature, bindSprintBox = emptyFeature, sprintTicketHit = () => true, ckMatchCount = () => 0, sprintProblems = () => [], sprintPeekKeys = () => [] } = FEATURE_PAGES.sprints || {};
const { initLaunchBar = emptyFeature, saveMetaFor = emptyFeature, queuedLabel = emptyFeature, renderBar = emptyFeature, laneSaved = emptyFeature, fastUntilNow = () => 0, afterLaunch = emptyFeature, startNow = emptyFeature, showLaunchError = emptyFeature, cleanupRun = emptyFeature, clearRun = emptyFeature, archive = emptyFeature, moveNext = emptyFeature } = FEATURE_PAGES.launch || {};
const { initScout = emptyFeature, scoutPeek = emptyFeature, openScout = emptyFeature } = FEATURE_PAGES.scout || {};
const { initFleet = emptyFeature, openFleet = emptyFeature } = FEATURE_PAGES.fleet || {};
const { initGroupsPage = emptyFeature, loadGroups = emptyFeature, renderGroups = emptyFeature } = FEATURE_PAGES.epics || {};
const { initTestLine = emptyFeature } =FEATURE_PAGES['test-line'] || {};
const { initTelegram = emptyFeature } = FEATURE_PAGES.telegram || {};
const { initLinkCards = emptyFeature, linkCardsHtml = (text, draw) => draw(text) } = FEATURE_PAGES['global-chat'] || {};
const { initPauseAll = emptyFeature } = FEATURE_PAGES['pause-all'] || {};
const { fastLaneChip = emptyFeature, fastLaneSwitch = emptyFeature, fastLaneSaves = () => ({ set: async () => true, ready: async () => true }) } = FEATURE_PAGES['fast-lane'] || {};
if (!FEATURE_PAGES.scout) document.getElementById('scoutBtn').hidden = true;
if (!FEATURE_PAGES.fleet) document.getElementById('fleetBtn').hidden = true;
if (!FEATURE_PAGES.epics) document.getElementById('pageGroups').hidden = true;
if (!FEATURE_PAGES['test-line']) document.getElementById('testLineBtn').hidden = true;
if (!FEATURE_PAGES.telegram) document.getElementById('telegramBtn').hidden = true;
// the VS Code logo (its official blue mark) on every button that opens a folder in VS Code
const VSCODE_SVG = '<svg class="vsc-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#007ACC" d="M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z"/></svg>';
// the GitHub mark (its octicon) on every link that opens a PR on GitHub; it takes the text colour
const GITHUB_SVG = '<svg class="vsc-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
const VSC_OPEN = { html: VSCODE_SVG + ' Code' };

// theme: remembered per browser, defaults to system preference
const applyTheme = (t) => {
  document.documentElement.dataset.theme = t;
  setIconText(document.getElementById('themeBtn'), t === 'light' ? 'moon' : 'sun', t === 'light' ? 'Dark theme' : 'Light theme');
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
let state = [], plans = [], wts = [], ups = [], pcs = [], selected = null, logKey = null, planCache = {};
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
initCopy();
// view: the plan view of the focused pane (shell/view.js, shell/panes.js); lastDetailSig and lastPrDraw read its sig and prDraw
let view = viewBind(byId('detail'));
const find = (key) => plans.find((p) => p.key === key) || wts.find((w) => w.key === key) || ups.find((u) => u.key === key)
  || pcs.find((c) => c.key === key) || ckTabItem(key, state);   // ck:<group>: the sprints of a group (shell/ck-tab.js)
// the name of an item's kind on its tabs: a plan, a worktree, the chat of a bootstrap upgrade run, or a project chat
const kindName = (p) => p.kind === 'ck' ? 'Checklist' : p.kind === 'wt' ? 'Worktree' : p.kind === 'upgrade' ? 'Upgrade' : p.kind === 'chat' ? 'Chat' : 'Plan';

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
const openMark = '<span class="openmk">' + icon('play') + 'open</span>';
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

initFaviconRing(byId);
// --- pull request tabs: the PR on the plan's branch (auto/<slug>), its text and its diff ---
const prTab = {}, prData = {}, prDiff = {}, prFile = {}, prClosedDirs = {}, prFileQ = {}, prNotes = {};
const moreOpen = new Set(), planOpen = new Set();   // plan tab: what the user unfolded, kept across repaints
let mergeMethod = null;
try { mergeMethod = localStorage.getItem('dash-merge-method'); } catch {}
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
let chatW = 0, chatMode = 'default';
try {
  chatW = +localStorage.getItem('dash-chat-w') || 0;
  chatMode = localStorage.getItem('dash-chat-mode') || 'default';
} catch {}
let ch = null;        // the chat on screen: { p, key, items, first, total, session, st, es }
const chatDraft = {}, chatImgs = {}, chatMetas = {};   // plan key -> unsent text, unsent images; project -> commands and models
// sent messages per chat (plan key -> texts, oldest first); ArrowUp on the first line steps back through them, like a terminal.
// the step place of ArrowUp is per chat (c.hist in features/chat/panel.js)
let chatHist = {};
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
const dividers = initDividers(byId);
watchPageDividers(byId);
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

let monoDragging = false;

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
initLog({ byId, find, selectionIn, copyText, md, runUsageHtml, get logKey() { return logKey; }, set logKey(v) { logKey = v; } });
const laneSaves = initLaunchBar({ fastLaneSaves, post, renderList, renderDetail, picked, find, byId, modeLabel, modeOf, refresh, setBack,
  get projScope() { return projScope; }, get state() { return state; },
  startKeys, shownStartKeys, get startDrag() { return startDrag; }, set startDrag(v) { startDrag = v; }, get stripStale() { return stripStale; }, set stripStale(v) { stripStale = v; },
  get selected() { return selected; }, set selected(v) { selected = v; }, set logKey(v) { logKey = v; } });
const escA = (x) => esc(x).replace(/"/g, '&quot;');
initEscapeKeys({ get view() { return view; }, byId, closeGuide, paintDemo, closeLog, goHome, get drawerBack() { return drawerBackNow(); }, get selected() { return selected; } });
initImageView(escA);
initHome({ closeLog, applyView, renderList, renderDetail, renderBoard, set selected(v) { selected = v; } });
initLeftMenu({
  get byId() { return byId; }, get find() { return find; }, get state() { return state; },
  get answer() { return answer; }, get refresh() { return refresh; },
  get matchesQ() { return matchesQ; }, get visibleWts() { return visibleWts; },
  get renderList() { return renderList; }, get renderBoard() { return renderBoard; }, doneOnly, setDoneOnly,
});
byId('suggestAll').addEventListener('click', openSuggestAll);
let lastStateRaw = '', firstPaint = false, ticking = false;
const connMsg = (m) => {
  const el = byId('connmsg');
  if (m) setIconText(el, 'warn', m); else el.textContent = '';
  el.style.display = m ? '' : 'none';
};
initStatePoll({ panes: panesApi, planSprintInfo, connMsg, byId, selectionLive, muteLocal, scopeValid, scopeHas, scopeFor, knownPr, byLastActive, detailTyping, drawScopeBtn, renderChatSide, drawScopeMenu, checkAlerts, revealInSide, renderList, scrollToSelected, tabsPrune, find, drawSessionTabs, paletteOpen, paletteDraw, detailSig, renderDetail, renderEmptyDetail, renderBoard, routerState, projLook, insState, insPrKey, renderInsights, openGuide, renderBar, paintSync, loadLog, renderChecklist, saveScope: () => saveScope(), saveTabs,
  get state() { return state; }, set state(v) { state = v; }, get plans() { return plans; }, set plans(v) { plans = v; }, get wts() { return wts; }, set wts(v) { wts = v; }, get ups() { return ups; }, set ups(v) { ups = v; }, get pcs() { return pcs; }, set pcs(v) { pcs = v; },
  get projScope() { return projScope; }, set projScope(v) { projScope = v; }, get selected() { return selected; }, get sessionTabs() { return sessionTabs; }, set sessionTabs(v) { sessionTabs = v; }, get lastDetailSig() { return view.sig; }, get logKey() { return logKey; }, get projLookKey() { return projLookKey; },
  get firstPaint() { return firstPaint; }, set firstPaint(v) { firstPaint = v; }, get lastStateRaw() { return lastStateRaw; }, set lastStateRaw(v) { lastStateRaw = v; }, get ticking() { return ticking; }, set ticking(v) { ticking = v; } });
// Session tabs share their state with the page.
let sessionTabs, previewTab, tabPreviewNext, closedTabs, tabMru;
initSessionTabs({ panes: panesApi, post, refresh, prTab, prFile, chatAnswered, starting, inLine, outOf, notStarted, projPill, esc, escA, find, scopeHas, dotClass, byId, setProjScope, revealInSide, renderList, renderDetail, scrollToSelected, renderBoard, goHome, get selected() { return selected; }, set selected(v) { selected = v; }, get projScope() { return projScope; }, get state() { return state; }, get boardOn() { return boardOn; }, get sessionTabs() { return sessionTabs; }, set sessionTabs(v) { sessionTabs = v; }, get previewTab() { return previewTab; }, set previewTab(v) { previewTab = v; }, get tabPreviewNext() { return tabPreviewNext; }, set tabPreviewNext(v) { tabPreviewNext = v; }, get closedTabs() { return closedTabs; }, set closedTabs(v) { closedTabs = v; }, get tabMru() { return tabMru; }, set tabMru(v) { tabMru = v; } });
initPalette({ byId, find, post, refresh, kindName, projPill, escA, openNewSession, renderDetail, prTab, goNextAsk, get selected() { return selected; }, get tabMru() { return tabMru; }, get pcs() { return pcs; }, get plans() { return plans; }, get wts() { return wts; }, set lastPrDraw(v) { view.prDraw = v; } });
initKeys({ tabs: { switchSession, nextSession, closeSession, reopenSession, IS_MAC }, palette: { getTabSw, tabSwStep, tabSwEnd, paletteOpen, openSearch, closeSearch }, byId, chatDraft, chatImgs, chatGroups, chatsModel, openChatRow, openSession, chatAnswered, find, revealInSide, renderList, scrollToSelected, revealChatRow, PAGE_BOOT, get selected() { return selected; }, get projScope() { return projScope; }, get state() { return state; }, get plans() { return plans; }, get pcs() { return pcs; } });
let boardOn = false;
initBoard({ byId, closeLog, renderList, renderEmptyDetail, renderDetail, outOf, STATUSES, escA, projPill, picked, queuedLabel, find, scoutAct, renderBar, renderChatSide,
  get boardOn() { return boardOn; }, set boardOn(v) { boardOn = v; }, get selected() { return selected; }, set selected(v) { selected = v; },
  set tabPreviewNext(v) { tabPreviewNext = v; }, get plans() { return plans; }, get projScope() { return projScope; }, get state() { return state; } });
// Make the row of a plan or worktree item show in the side list: open its project section (and
// the Worktrees fold of a worktree item), and clear a search that hides it. Call renderList after it.
initAlerts({ panes: panesApi,
  byId, esc, escA, focusChat, prTab, renderList, renderDetail, find, revealInSide, scrollToSelected, projLook, tabTitle, SERVER_RINGS, alertMuted, unseen, paintTitle, starting, outOf, markAnswered,
  post, keepTab, openSession, upgradeStripOf, paintAfterMerge,
  get ch() { return ch; }, get selected() { return selected; }, set selected(value) { selected = value; },
  set lastPrDraw(value) { view.prDraw = value; }, get state() { return state; }, get plans() { return plans; }, get pcs() { return pcs; },
});
initAfterMerge({ byId, esc, escA, projLook, alertMuted, post, setTodoCards, get state() { return state; } });
initRouter({ pageFromUrl, byId, loadInsights, loadGroups, hasGroups: !!FEATURE_PAGES.epics, closeLog, applyView, renderEmptyDetail, readUrl, revealInSide, drawScopeBtn,
  renderList, renderDetail, renderBoard, scrollToSelected, saveTabViews, saveScope: () => saveScope(), drawSessionTabs, openSettings, openScout, openFleet, get ckGroups() { return ckGroups; }, scopeSet, showChecklist, startTour, openGuide,
  get firstPaint() { return firstPaint; }, get state() { return state; },
  get prTab() { return prTab; }, get prFile() { return prFile; }, get sessionTabs() { return sessionTabs; },
  get projScope() { return projScope; }, set projScope(v) { projScope = v; },
  get scopePush() { return scopePush; }, set scopePush(v) { scopePush = v; }, get urlReplaceNext() { return urlReplaceNext; }, set urlReplaceNext(v) { urlReplaceNext = v; },
  set lastPrDraw(v) { view.prDraw = v; },
  get logKey() { return logKey; }, get selected() { return selected; }, set selected(v) { selected = v; },
  get boardOn() { return boardOn; }, set boardOn(v) { boardOn = v; } });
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
initWorktreeView({ get view() { return view; }, byId, esc, projPill, inline, wtChips, ago, mergedLine, bindPrTabs, filesBtn, VSC_OPEN, post, addCopyRow, prTab, prData, drawBarAction, drawPr, busy, loadPr, get selected() { return selected; } });
initSettings({ get view() { return view; }, loadLocal, drawHdTabs, get prLocal() { return prLocal; }, byId, esc, escA, projPill, inline, chatTime, mergedLine, bindPrTabs, filesBtn, md, drawBarAction, drawPr, busy, loadPr, post, closeSession, refresh, setBack, addCopyRow, projAutoHex, projLook, closeLog, openGuide, dropLogForm, goHome, get selected() { return selected; }, get prTab() { return prTab; }, get prData() { return prData; }, set logKey(value) { logKey = value; } });
initScout({ byId, closeLog, setBack, scopeSet, openBoard, find, esc, escA, copyText, openFromBoard, renderList, renderDetail, post, refresh,
  get boardF() { return boardF; }, get plans() { return plans; }, get boardOn() { return boardOn; }, set selected(value) { selected = value; } });
initFleet({ byId, closeLog, setBack, esc, escA, scopeHas, post, get projScope() { return projScope; }, get state() { return state; } });
initTelegram({ byId, closeLog, setBack, esc, escA, post });
initTestLine({ byId, closeLog, setBack, esc, escA, scopeHas, find, renderList, renderDetail, get projScope() { return projScope; }, get state() { return state; },
  set selected(v) { selected = v; }, set tabPreviewNext(v) { tabPreviewNext = v; } });
initLanes({ byId, find, escA, esc, inline, projLook, starting, inLine, ago, picked, renderBar, renderList, closeLog, renderDetail, copyText, setBack, drawScopeBtn,
  get projScope() { return projScope; }, set selected(v) { selected = v; }, set tabPreviewNext(v) { tabPreviewNext = v; }, set logKey(v) { logKey = v; } });
initNewSession({ byId, paletteOpen, closeSearch, find, scopeHas, esc, escA, projPill, chatImgLoad, post, refresh, openSession, keepTab, focusChat, IS_MAC, get state() { return state; }, get projScope() { return projScope; }, get selected() { return selected; }, get chatMode() { return chatMode; } });

// --- ☑ Checklist: one group of repos — what needs you, each ticket with its plans and PRs, the goals and rules
// (ledger.md) and the questions. It shows in the conductor dock at the right edge (features/checklist/dock.js); the group bar in the sidebar picks its group.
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
// the lead chat that shows in the conductor dock, { project, slug } (null: the conductor chat), and the group it was opened in
let ckChat = null, ckChatGroup = null;
let ckSprintPick = '';
let ckYouTab = 'all';
byId('checkBtn').addEventListener('click', () => showChecklist());
scoutPeek();
setInterval(scoutPeek, 60000);
initStickyNote(byId);
byId('boardBtn').addEventListener('click', () => boardOn ? leaveBoard() : openBoard());
byId('bpClose').addEventListener('click', () => goHome());
byId('boardExit').addEventListener('click', () => leaveBoard());
initPlans({
  markDockPlan,
  drawPlansBtn,
  get ROW0() { return ROW0; },
  get STATUSES() { return STATUSES; },
  get VSCODE_SVG() { return VSCODE_SVG; },
  get archivedMatches() { return archivedMatches; },
  doneOnly, setDoneOnly,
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
  get grpSprintsHtml() { return grpSprintsHtml; },
  get showSprint() { return showSprint; },
  get ckSprintPick() { return ckSprintPick; },
  get groupFold() { return groupFold; },
  get groupFoldNext() { return groupFoldNext; },
  get groupFoldToggle() { return groupFoldToggle; },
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
  get startNow() { return startNow; },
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
initPlanRows({ fastLaneChip, byId, outOf, OUT_CLASS, escA, prChip, projLook, get plans() { return plans; }, get wts() { return wts; }, get ups() { return ups; }, get selected() { return selected; }, get projScope() { return projScope; }, get state() { return state; } });
initScopeMenu({ saveScope, find, renderList, drawSessionTabs, renderBoard, renderBar, renderChatSide, renderInsights, renderGroups, tabsShown,
  applyView, showChecklist, renderDetail, renderEmptyDetail, byId, projPill, projLook, escA, outOf, muteSave, answer, selectionLive, refresh,
  get projScope() { return projScope; }, set projScope(v) { projScope = v; },
  get state() { return state; }, get plans() { return plans; },
  get selected() { return selected; }, set selected(v) { selected = v; },
  get boardOn() { return boardOn; }, get sessionTabs() { return sessionTabs; },
  set scopePush(v) { scopePush = v; }, get insData() { return insState.insData; },
  get lanesAllBusy() { return lanesAllBusy; }, get muteBusy() { return muteBusy; } });
initInsightsFilters({ byId, escA, ckGroups, projLook, renderInsights, get projScope() { return projScope; }, get state() { return state; }, get plans() { return plans; } });
initInsightsPage({ byId, escA, projLook, get projLookKey() { return projLookKey; }, get plans() { return plans; } });
initGroupsPage({ byId, projPill, selectionIn, openSession, get firstPaint() { return firstPaint; }, get state() { return state; }, get projScope() { return projScope; } });
initTour({ byId, esc, setPage, syncUrl, renderList, renderDetail, IS_MAC, get nativeMenu() { return nativeMenu; }, get selected() { return selected; }, set selected(value) { selected = value; }, get plans() { return plans; } });
initGuide({ panes: panesApi, get view() { return view; }, byId, esc, escA, projLook, syncUrl, ckGroups, routerState, chatNoPlan, syncChat, drawHdTabs, drawSessionTabs, renderChecklist, groupOffer, refresh, hueHex, PROJ_HUES, autoShort, copyText, answer, openLauncherSetup, closeLog, startTour, get scopeKey() { return scopeKey; }, set scopeKey(value) { scopeKey = value; }, get checkGroup() { return checkGroup; }, set checkGroup(value) { checkGroup = value; }, get projScope() { return projScope; }, get boardOn() { return boardOn; }, get state() { return state; }, get ch() { return ch; } });
initTopMenu({ byId, post, escA, ago });
initPauseAll({ byId, post, afterLaunch });
initChatsSide({ byId, escA, selectionIn, openSession, openNewSession, showChecklist, showAllChat, find, post, closeSession, refresh, chatAnswered, chatUnread, markUnread, markAnswered, unreadChanged: () => renderList(), get openChatKey() { return ch && ch.key; }, get state() { return state; }, get pcs() { return pcs; }, get projScope() { return projScope; }, get selected() { return selected; }, set ckChat(v) { ckChat = v; }, set ckChatGroup(v) { ckChatGroup = v; } });
initActivityBar({ byId, openSettings, leaveBoard, renderChatSide, get boardOn() { return boardOn; }, get view() { return view; } });
const chatOperations = {
  get EVENTS_HEAD() { return EVENTS_HEAD; },
  get chatMetaKey() { return chatMetaKey; },
  get prDiff() { return prDiff; },
  get chatSetMode() { return chatSetMode; },
  get linkCardsHtml() { return linkCardsHtml; },
  get find() { return find; },
  get byId() { return byId; },
  get chatAnswered() { return chatAnswered; },
  get markAnswered() { return markAnswered; },
  get renderList() { return renderList; },
  get renderChatSide() { return renderChatSide; },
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
  get ch() { return ch; }, set ch(v) { ch = v; },
  get chatHist() { return chatHist; }, set chatHist(v) { chatHist = v; },
  get state() { return state; }, set state(v) { state = v; },
  get plans() { return plans; }, set plans(v) { plans = v; },
  get wts() { return wts; }, set wts(v) { wts = v; },
  get selected() { return selected; }, set selected(v) { selected = v; },
};

const selectedLinesOperations = { panes: panesApi, get view() { return view; },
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
  get ch() { return ch; }, set ch(v) { ch = v; },
  get chatW() { return chatW; }, set chatW(v) { chatW = v; },
  get selected() { return selected; }, set selected(v) { selected = v; },
  get lastPrDraw() { return view.prDraw; }, set lastPrDraw(v) { view.prDraw = v; },
  get ticking() { return ticking; }, set ticking(v) { ticking = v; },
};
const notPushedOperations = { get view() { return view; },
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
  get lastPrDraw() { return view.prDraw; }, set lastPrDraw(v) { view.prDraw = v; },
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
const monacoOperations = { get view() { return view; },
  get byId() { return byId; },
  get diffSplit() { return diffSplit; } , set diffSplit(v) { diffSplit = v; },
  get diffRatio() { return dividers.diffRatio; },
  get setDiffRatio() { return dividers.setDiffRatio; },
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
  get treeWidth() { return dividers.treeWidth; },
  get splitObs() { return dividers.splitObs; },
  get layoutSplit() { return dividers.layoutSplit; },
  get diffHtml() { return diffHtml; },
  get narrowDiff() { return narrowDiff; },
  get watchNarrow() { return watchNarrow; },
  get marksKey() { return marksKey; },
  get prViewed() { return prViewed; },
  get prRecheck() { return prRecheck; },
  get saveViewed() { return saveViewed; },
  get saveRecheck() { return saveRecheck; },
  get monoDragging() { return monoDragging; } , set monoDragging(v) { monoDragging = v; },
};
const prOperations = { get view() { return view; },
  get prNotes() { return prNotes; }, get prErr() { return prErr; },
  get prMoreOpen() { return prMoreOpen; }, get prStatusOpen() { return prStatusOpen; },
  get prFoldOpen() { return prFoldOpen; }, get prMdOpen() { return prMdOpen; },
  get mergeMethod() { return mergeMethod; }, set mergeMethod(v) { mergeMethod = v; },
  prSections, splitPrBody, closePr, prAct, setReady, clearHint, stopIfNotReady,
  prTaskRender, mdState, prSecIsOpen, prBodyHtml, savePrSec, foldKeys,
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
  get lastPrDraw() { return view.prDraw; } , set lastPrDraw(v) { view.prDraw = v; },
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
initPrView(prOperations);
initPrTabs(prOperations);
initPrBodySections(prOperations);
initMergedCard(prOperations);
initDiff({ esc, prDiff, drawFilesView, loadLocal, byId, get diffSplit() { return diffSplit; }, get diffRatio() { return dividers.diffRatio; }, get view() { return view; } });
initMonaco(monacoOperations);
initNotPushed(notPushedOperations);
initSelectedLines(selectedLinesOperations);
initChatComposer(chatOperations);
initChatPanel(chatOperations);
initChatStream(chatOperations);
initLinkCards({ post });
const checklistOperations = { LEAD_SLUG, prTab, md, inline, mdState, get ckSprintPick() { return ckSprintPick; }, set ckSprintPick(v) { ckSprintPick = v; }, get ckYouTab() { return ckYouTab; }, set ckYouTab(v) { ckYouTab = v; }, ckPillsHtml, sprintConfirmHtml, jumpCardHtml, ckJumpOff, sprintBoxHtml, sprintHistoryHtml, sprintProblems, ledgerBody, sprintFacts, cpName, ckSpan, sprintNext, byId, get scopeKey() { return scopeKey; }, set scopeKey(v) { scopeKey = v; }, ckGroups, get projScope() { return projScope; }, set projScope(v) { projScope = v; }, ckPick, get checkGroup() { return checkGroup; }, set checkGroup(v) { checkGroup = v; }, closeLog, get selected() { return selected; }, set selected(v) { selected = v; }, get boardOn() { return boardOn; }, set boardOn(v) { boardOn = v; }, applyView, scopeSet, renderList, markDetailProject, syncChat, watchChat, drawHdTabs, drawSessionTabs, paintMergedCard, syncUrl, setPage, renderEmptyDetail, get ckBusy() { return ckBusy; }, set ckBusy(v) { ckBusy = v; }, get ckPending() { return ckPending; }, set ckPending(v) { ckPending = v; }, get ckGen() { return ckGen; }, set ckGen(v) { ckGen = v; }, get ckChatGroup() { return ckChatGroup; }, set ckChatGroup(v) { ckChatGroup = v; }, routerState, selectionIn, checklistHtml, ckFolds, ckShowSprint, renderDetail, bindJumpCard, bindSprintBox, ckChatTabsHtml, ckCondBarHtml, groupNameFor, saveGroups, refresh, esc, escA, projPill, ticketUrl, ckLeadState, ckOpenAttr, insMin, insTok, insUsd, ckSprintTab, copyText, post, renderChecklist, find, openSession, planIssues, keysOwned: () => keysOwnedNow(),paletteOpen, ckSearch, sprintTicketHit, ckMatchCount, sprintPeekKeys, get ch() { return ch; }, get state() { return state; }, get ckChat() { return ckChat; }, set ckChat(v) { ckChat = v; } };
initJumpCard(checklistOperations);
initChecklistView(checklistOperations);
initChecklistPanel(checklistOperations);
initSprints(checklistOperations);
initChecklistPeek(checklistOperations);
initSprintShare(checklistOperations);
initPlanDetail({ panes: panesApi, showSprint, get view() { return view; }, ticketUrl, applyView, routerState, setPage, find, detailSig, scopeOpenSwitch, scopeSet, syncUrl, paintMergedCard, renderEmptyDetail, tabsPreview, tabsOpen, scopeHas, saveTabs, touchTab, drawSessionTabs, markDetailProject, mdState, planIssues, prTab, localOnly, syncChat, drawHdTabs, renderProjectChatDetail, renderPrTab, renderLocalTab, renderWtDetail, renderUpgradeDetail, modeOf, esc, outOf, escA, autoChips, planOpen, byId, projPill, inline, filesBtn, moreOpen, STATUSES, TAG_SUGGESTIONS, mergedLine, fastLaneSwitch, bindPrTabs, saveMetaFor, pickMode, renderBar, renderList, laneSaves, openLauncherSetup, starting, inLine, openLog, post, cleanupRun, clearRun, notStarted, showLaunchError, openRunLink, scoutAct, VSC_OPEN, lineWhy, waitsForAnswer, afterLaunch, startNow, laneSaved, picked, archive, slotWaiting, prData, drawBarAction, drawPr, busy, loadPr, planCache, md, copyText, renderChecklist, set checkGroup(v) { checkGroup = v; }, get selected() { return selected; }, get lastDetailSig() { return view.sig; }, set lastDetailSig(v) { view.sig = v; }, get projScope() { return projScope; }, get scopeKey() { return scopeKey; }, set scopeKey(v) { scopeKey = v; }, get state() { return state; }, get tabPreviewNext() { return tabPreviewNext; }, set tabPreviewNext(v) { tabPreviewNext = v; }, get sessionTabs() { return sessionTabs; }, set sessionTabs(v) { sessionTabs = v; }, get previewTab() { return previewTab; }, set previewTab(v) { previewTab = v; }, get lastPrDraw() { return view.prDraw; }, set lastPrDraw(v) { view.prDraw = v; } });
initPanes({ dockPush, byId, find, icon, renderChecklist, set checkGroup(v) { checkGroup = v; }, applyView, syncUrl, renderList, renderDetail, drawSessionTabs, drawHdTabs, saveTabs, tabsPrune, detailSig, syncChat, chatUnbind, boundChats, watchChat, bindTabStrip, bindChatDivider,
  get state() { return state; }, get view() { return view; }, set view(v) { view = v; }, get selected() { return selected; }, set selected(v) { selected = v; }, get sessionTabs() { return sessionTabs; }, set sessionTabs(v) { sessionTabs = v; }, get previewTab() { return previewTab; }, set previewTab(v) { previewTab = v; }, get ch() { return ch; }, set ch(v) { ch = v; } });
readUrl(true);
drawScopeBtn();   // the stored or linked pick shows before the first state arrives
applyView();
applyPage();
byId('side').innerHTML = '<div class="dim" style="padding:14px">loading plans…</div>';
refresh();
let lastTick = Date.now();
setInterval(() => {
  const fast = Date.now() < fastUntilNow() || plans.some(starting);
  // a hidden window asks less often; it asks at once when it shows again
  if (!fast && Date.now() - lastTick < (document.hidden ? 30000 : 5000)) return;
  lastTick = Date.now(); refresh();
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastTick = Date.now(); refresh(); } });
linkActions(location.search);
jumpToBottom(byId('logbody'));
jumpToTop(document.querySelector('aside > .sidescroll'));   // the plan list
