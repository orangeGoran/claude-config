// The page sections live in page/js/ as browser modules; app.js is the entry module and imports them.
import { INS_DAY, pageFromUrl, insDate, insDayStart, insDayText, INS_PRESETS, insSpan, INS_MON, insDayShort, insPeriodText, insShift, insSpanDays,
  insPick, insPrevious, insFmt, insKpis, insUnit, insBuckets, insPhases, insProjects, insUsd, insMin, insFilter, insGroupOff, insGroupOn, insOff,
  insToggle, insFreeHue, insPlanItems, insPrRows, insPrFlow, insPrBuckets, insPlanKpis, insPlanProjects, insDur, insTop, insPhaseMinutes,
  insLaunchToPr, insPrToMerge, insHave, insRounds, insFindings, insReverts,
  INS_CHAT_KINDS, insChatName, insChatPick, insChatKinds, insSum, insStep, insPlanUsage, insTok } from './js/insights-math.js';
import { BT, esc } from './js/text.js';
import { mdState, inline, md, mdLive, foldKeys } from './js/markdown.js';
import { moveNext } from './js/start-order.js';
import { slotWaiting, slotReason, slotLabel } from './js/slot-wait.js';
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
// collapsed project sections, remembered per browser
let collapsedProjects;
try { collapsedProjects = new Set(JSON.parse(localStorage.getItem('dash-collapsed') || '[]')); }
catch { collapsedProjects = new Set(); }
const saveCollapsed = () => {
  try { localStorage.setItem('dash-collapsed', JSON.stringify([...collapsedProjects])); } catch {}
};
// parent plans whose child plans are folded (open is the default), remembered per browser
let foldedParents;
try { foldedParents = new Set(JSON.parse(localStorage.getItem('dash-folded-parents') || '[]')); }
catch { foldedParents = new Set(); }
const saveFoldedParents = () => {
  try { localStorage.setItem('dash-folded-parents', JSON.stringify([...foldedParents])); } catch {}
};const modes = {};         // per key: a mode id from the project's modes (pipeline) or launcher index (generic)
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
// --- project scope ---
// The pick of the header picker: '' is all projects, '<project>' is one project, 'group:<group>' is one group of repos.
/** Gives true when the pick `scope` holds `project`. `projects` is the /api/state list ({ name, group, client, … }). */
function scopeHas(scope, project, projects) {
  if (!scope || scope === project) return true;
  if (!scope.startsWith('group:')) return false;
  const e = projects.find((s) => s.name === project);
  return !!e && e.group === scope.slice(6);
}
/** Gives `scope` when it holds `project`, else `project` (the pick that shows the project). */
function scopeFor(scope, project, projects) {
  return scopeHas(scope, project, projects) ? scope : project;
}
/**
 * Gives the list of recent picks `list` with the pick `v` first, without doubles, at most `max` long.
 * '' (all projects) is not a recent pick: it gives `list` unchanged.
 */
function scopeRecentAdd(list, v, max = 4) {
  if (!v) return list;
  return [v, ...list.filter((x) => x !== v)].slice(0, max);
}
/**
 * Gives the recent picks of `list` that the header shows as one-click chips: picks that are still in `projects`,
 * not the current pick `cur`, at most `n`. The first one is the pick that Ctrl+` goes back to.
 */
function scopeRecentShown(list, cur, projects, n = 2) {
  return list.filter((v) => v && v !== cur && scopeValid(v, projects) === v).slice(0, n);
}
/** Gives `scope` when its project or group is in `projects`, else '' (all projects). */
function scopeValid(scope, projects) {
  if (!scope) return '';
  const g = scope.startsWith('group:') ? scope.slice(6) : null;
  return projects.some((s) => (g ? s.group === g : s.name === scope)) ? scope : '';
}
/**
 * Gives the rows of the picker in sidebar order: all projects, then per client its name, then its projects.
 * The first project of a group puts the group row at its place, followed by every project of that group in that client.
 */
function scopeMenu(projects) {
  const rows = [{ kind: 'all', value: '' }];
  for (const c of [...new Set(projects.map((s) => s.client))]) {
    rows.push({ kind: 'client', label: c });
    const mine = projects.filter((s) => s.client === c), done = new Set();
    for (const s of mine) {
      if (!s.group) { rows.push({ kind: 'project', value: s.name, label: s.name, indent: false }); continue; }
      if (done.has(s.group)) continue;
      done.add(s.group);
      rows.push({ kind: 'group', value: 'group:' + s.group, label: s.group, repos: projects.filter((o) => o.group === s.group).length });
      for (const o of mine) if (o.group === s.group) rows.push({ kind: 'project', value: o.name, label: o.name, indent: true });
    }
  }
  return rows;
}
/**
 * Gives the pick from the `proj` URL value `param` (null when the URL has none): '*' gives '', another value stays.
 * With no value, it gives `stored` at page start (`atStart`), else '' (Back to an entry from before the picker).
 */
function scopeFromUrl(param, stored, atStart) {
  if (param === '*') return '';
  if (param != null) return param;
  return atStart ? stored : '';
}
/** Gives the `proj` URL value of the pick: '*' for all projects, else the pick. */
function scopeToUrl(scope) { return scope ? scope : '*'; }
/**
 * Gives the new pick when the open plan `key` of `project` is outside the pick `scope`, else null.
 * The same key as the last check (`lastKey`) gives null: a redraw of the same plan never changes the pick.
 */
function scopeOpenSwitch(scope, lastKey, key, project, projects) {
  if (key === lastKey || scopeHas(scope, project, projects)) return null;
  return scopeFor(scope, project, projects);
}
/**
 * Gives the project names that the bell of the picker value `value` changes: '' (all projects) gives [],
 * 'group:<g>' gives every project of group g, a project name gives [value] when it is in `projects`, else [].
 */
function muteNames(value, projects) {
  if (!value) return [];
  if (value.startsWith('group:')) { const g = value.slice(6); return projects.filter((s) => s.group === g).map((s) => s.name); }
  return projects.some((s) => s.name === value) ? [value] : [];
}
/** Gives true when muteNames(value, projects) is not empty and every one of those projects has `mute: true`. */
function scopeMuted(value, projects) {
  const names = muteNames(value, projects);
  return names.length > 0 && names.every((n) => projects.some((s) => s.name === n && s.mute === true));
}
/**
 * Tells if the alert of the item `it` is muted (its project has `mute: true` in `projects`). An item that left the
 * lists (`it` is null) still has its project in its key `key` (`<project>/<slug>`).
 */
function alertMuted(it, key, projects) {
  const k = String(key || ''), i = k.indexOf('/');
  return scopeMuted(it ? it.project : i > 0 ? k.slice(0, i) : k, projects);
}
/**
 * Puts the bell saves of the last 15 s (`local`: name → { on, at }) on the new /api/state list `projects`, so an
 * answer that started before a save does not bring back the old value. It removes from `local` each save that is
 * older than 15 s at `now`, whose project is gone, or that `projects` already shows.
 */
function applyMuteLocal(projects, local, now) {
  for (const [name, m] of Object.entries(local)) {
    const e = projects.find((s) => s.name === name);
    if (now - m.at > 15000 || !e || !!e.mute === m.on) { delete local[name]; continue; }
    if (m.on) e.mute = true; else delete e.mute;
  }
}
// --- end project scope ---
// the server sets run.outcome: 'running' | 'needs-you' | 'failed'
const outOf = (p) => p.run ? p.run.outcome : null;
/** Gives true when the run stopped on owner questions (NEEDS DECISION): it waits on you, but after the answer it continues with Resume. */
const waitsForAnswer = (p) => /^NEEDS DECISION/.test(String((p.run && p.run.status) || ''));
const OUT_CLASS = { 'needs-you': 'ok', failed: 'bad', running: 'warn' };

// --- rendering ---
const starting = (p) => !p.live && p.launch && p.launch.state === 'starting';
const notStarted = (p) => !p.live && p.launch && p.launch.state === 'failed';
// in the launch line: it starts when the launch gate is open (docs/plans-dashboard.md, "Launch queue")
const inLine = (p) => !p.live && p.launch && p.launch.state === 'queued';
// the reason a plan in line waits: held, start order, its chat, the last gate check (page/js/slot-wait.js)
const lineWhy = (p) => slotReason(p);
// a dash launch of the conductor (a go record) that the watcher has not started yet
const goWaits = (p) => !p.live && !p.launch && !p.run && !!p.go;
const goWhy = (p) => slotReason(p);
// a plan that waits to start (in the launch line, or a go of the conductor): the rows that ↑ ↓ can move
const waitsStart = (p) => inLine(p) || goWaits(p);
const startRank = (p) => (p.startRank == null ? Infinity : p.startRank);
// the keys of the waiting rows on the screen (🚦 Ready, waiting for a run slot): a move under a project pick or a search changes only their places
const shownStartKeys = () => [...byId('runstrip').querySelectorAll('[data-drag-start]')].map((el) => el.dataset.dragStart);
// the waiting plans of all projects in start order: the owner's order, then the place in the line
const startKeys = () => plans.filter(waitsStart)
  .sort((a, b) => startRank(a) - startRank(b) || (a.launch?.position || 0) - (b.launch?.position || 0)).map((p) => p.key);
const dotClass = (p) => p.live ? 'live'
  : starting(p) || inLine(p) || goWaits(p) ? 'warn' : notStarted(p) ? 'bad'
  : !p.run ? '' : OUT_CLASS[outOf(p)];

// chats whose agent answered while you looked elsewhere; the mark stays until you open that chat
const chatAnswered = new Set();
try { for (const k of JSON.parse(localStorage.getItem('dash-chat-answered') || '[]')) chatAnswered.add(k); } catch {}
function markAnswered(key, on) {
  if (chatAnswered.has(key) === on) return;
  on ? chatAnswered.add(key) : chatAnswered.delete(key);
  try { localStorage.setItem('dash-chat-answered', JSON.stringify([...chatAnswered])); } catch {}
}
// what the plan's chat is doing, for the sidebar rows: asking beats working beats answered
const chatChip = (p) => p.chatWaits ? '<span class="chip bad" title="The agent waits for your permission">🔐 asks you</span>'
  : p.chatting ? '<span class="chip live cwk" title="The agent is working on your message">💬 working…</span>'
  : chatAnswered.has(p.key) ? '<span class="chip ok" title="The agent answered. Open the chat to read it.">💬 answered</span>' : '';

const autoChips = (p) => {
  let c = chatChip(p);
  if (p.live) c += '<span class="chip live">● running</span>';
  else if (starting(p)) c += '<span class="chip warn">⏳ starting…</span>';
  else if (inLine(p)) c += '<span class="chip warn" title="' + escA(lineWhy(p)) + '">🚦 in line #' + esc(String(p.launch.position || '?')) + '</span>';
  else if (goWaits(p)) c += '<span class="chip warn" title="' + escA('Launched by the conductor: ' + goWhy(p)) + '">🚦 queued</span>';
  else if (notStarted(p)) c += '<span class="chip bad">⚠ didn’t start</span>';
  else if (p.run) c += '<span class="chip ' + OUT_CLASS[outOf(p)] +
    '">' + esc(String(p.run.status || outOf(p) || 'run').split(/[.—]/)[0].slice(0, 42)) + '</span>';
  if (p.hold) c += '<span class="chip warn" title="Held: nothing starts it until you click ▶ Release">⏸ held</span>';
  c += fastLaneChip(p);
  // a `Waits for:` plan the watcher has not started yet; a started plan never waits again
  if (p.waits && !p.waits.every((w) => w.met) && !p.run && !p.live && !p.launch)
    c += '<span class="chip warn" title="' + escA('Starts by itself when: ' + p.waits.map((w) =>
      w.text + ' ' + (w.met ? '✓' : '✗') + (w.error ? ' (' + w.error + ')' : '')).join('; ')) + '">⏳ waits</span>';
  if (p.validations) c += '<span class="chip ok">validated ×' + p.validations + '</span>';
  if (p.worktree) c += '<span class="chip">worktree</span>';
  if (p.archived) c += '<span class="chip">📦 archived</span>';
  if (p.pr) c += prChip(p.pr);
  return c;
};

// Search: every typed word must be in one of the fields. Dashes, dots, underscores and spaces
// don't count, so "casenotfound" finds "20261111-195633-security-case-not-found.md".
const squash = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const matchesFields = (fields, q) => {
  const hay = fields.map(squash);
  return q.split(/\s+/).map(squash).filter(Boolean).every((w) => hay.some((h) => h.includes(w)));
};
/** Gives { repo, number } of a GitHub PR link in q ("github.com/<owner>/<repo>/pull/<n>", with or without /files), or null. */
const prLinkOf = (q) => { const m = /github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/i.exec(String(q || '')); return m ? { repo: m[1].toLowerCase(), number: +m[2] } : null; };
/** Gives the key of the plan (else the worktree item) whose PR the GitHub link href names
 *  (".../<owner>/<repo>/pull/<n>" or ".../issues/<n>", which GitHub sends on to the PR), or null. */
const keyOfPrLink = (href) => {
  const m = /github\.com\/([^/\s]+\/[^/\s]+)\/(?:pull|issues)\/(\d+)/i.exec(String(href || ''));
  if (!m) return null;
  const repo = m[1].toLowerCase(), n = +m[2];
  const hit = (p) => !!p.pr && +p.pr.number === n && String(p.pr.url || '').toLowerCase().includes('/' + repo + '/pull/');
  return (plans.find(hit) || wts.find(hit) || {}).key || null;
};
// the short project tag ("gal-api") and the PR ("#213", its title) count too: they are what the row shows.
// A pasted PR link finds the plan or worktree of exactly that PR.
const matchesQ = (p, q) => {
  const link = prLinkOf(q);
  if (link) return !!p.pr && +p.pr.number === link.number && String(p.pr.url || '').toLowerCase().includes('/' + link.repo + '/pull/');
  return matchesFields([p.file, p.title, p.project, projLook(p.project).short, p.client, ...p.tags,
    ...(p.pr ? ['#' + p.pr.number, 'pr' + p.pr.number, p.pr.title] : [])], q);
};
function visiblePlans() {
  const q = byId('q').value.toLowerCase();
  return plans.filter((p) => !p.archived && (!q || matchesQ(p, q)) && scopeHas(projScope, p.project, state));
}
// Archived plans stay out of the list until a search asks for them — nobody browses
// hundreds of finished plans, they look one up. An open one stays listed.
function archivedMatches() {
  const q = byId('q').value.toLowerCase();
  // an upgrade chat whose PR is merged or closed is archived too
  // archived project chats are only in the 💬 list: the sidebar holds plans and worktrees
  return [...plans, ...ups].filter((p) => p.archived && (q ? matchesQ(p, q) : selected === p.key) && scopeHas(projScope, p.project, state))
    .sort((a, b) => b.slug.localeCompare(a.slug));   // slugs start with their date: newest first
}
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
// --- plan tree ---
// Child plans sit under their parent plan (`- **Parent**:` line, `p.parent` from the server).
// Guide: docs/plans-dashboard.md, "Parent plans in the sidebar".
const ROW0 = { depth: 0, shown: 0, drawn: 0, hidden: null, rails: [] };
/**
 * Gives the rows of one project card in the order to draw: [{ p, depth, shown, drawn, hidden, rails }].
 * `shown` is the number of child rows the row has, `drawn` the number of them drawn under it; `hidden`
 * ({ running, asks, queued }) counts the rows below a folded row that are not drawn. `rails` has one
 * entry per level above the row: true when the guide line of that level goes on below the row (the
 * last entry: true = ├, false = └). With `flat` (a search) every item is a top row.
 * A child shows under its parent only when its parent chain ends at a top row: a plan that names itself
 * or sits in a cycle is a top row. A parent is open unless `folded` has its key; under a folded parent only
 * the `selected` row and its parents show.
 */
function planRows(items, folded, selected, flat, picked) {
  if (flat) return items.map((p) => ({ p, ...ROW0 }));
  const bySlug = new Map(items.map((p) => [p.slug, p]));
  const up = (p) => (p.parent && p.parent !== p.slug && bySlug.get(p.parent)) || null;
  // true when the chain of parents above p ends at a row with no parent (no cycle)
  const rooted = (p) => {
    const seen = new Set([p.slug]);
    for (let q = up(p); q; q = up(q)) { if (seen.has(q.slug)) return false; seen.add(q.slug); }
    return true;
  };
  const kids = new Map();
  const tops = [];
  for (const p of items) {
    const par = up(p);
    if (par && rooted(p)) (kids.get(par.slug) || kids.set(par.slug, []).get(par.slug)).push(p);
    else tops.push(p);
  }
  for (const list of kids.values()) list.sort((a, b) => a.slug.localeCompare(b.slug));
  const onPath = new Set();
  for (let q = bySlug.get((items.find((p) => p.key === selected) || {}).slug); q; q = up(q)) {
    if (onPath.has(q.key)) break;
    onPath.add(q.key);
  }
  const out = [], drawn = new Set();
  const below = (p, f) => (kids.get(p.slug) || []).forEach((k) => { f(k); below(k, f); });
  const walk = (p, depth, rails) => {
    const isOpen = !folded.has(p.key);
    const show = (kids.get(p.slug) || []).filter((k) => isOpen || onPath.has(k.key));
    const row = { p, depth, shown: (kids.get(p.slug) || []).length, drawn: show.length, hidden: null, rails };
    out.push(row); drawn.add(p.key);
    show.forEach((k, i) => walk(k, depth + 1, [...rails, i < show.length - 1]));
    if (!isOpen && row.shown) {
      const h = { running: 0, asks: 0, queued: 0 };
      below(p, (k) => {
        if (drawn.has(k.key)) return;
        if (k.live) h.running++;
        if (k.chatWaits) h.asks++;
        if (picked && picked.has(k.key)) h.queued++;
      });
      row.hidden = h;
    }
  };
  tops.forEach((p) => walk(p, 0, []));
  return out;
}
/** Gives the fold button and the "N/M done" chip of a parent row, plus what a folded row hides. */
function kidChips(p, row, open) {
  if (!p.kids || !p.kids.total) return '';
  const { done, total } = p.kids, pct = Math.round(done / total * 100);
  let c = row.shown ? '<button class="kidfold" data-kidfold="' + escA(p.key) + '" aria-expanded="' + open +
    '" aria-label="' + (open ? 'Hide' : 'Show') + ' the child plans">' + (open ? '▾' : '▸') + '</button>' : '';
  const todo = p.kids.todo || 0;
  c += '<span class="chip kidsc" title="' + done + ' of ' + total + ' child plans are in .plans/done/' +
    (todo ? '; ' + todo + ' of them are not written yet' : '') + '"><span class="kbar"><i style="width:' +
    pct + '%"></i></span>' + done + '/' + total + ' done</span>';
  const h = row.hidden;
  if (h) {
    if (h.running) c += '<span class="chip live" title="Child plans that run now">● ' + h.running + ' running</span>';
    if (h.asks) c += '<span class="chip bad" title="A child plan waits for your permission">🔐 asks you</span>';
    if (h.queued) c += '<span class="chip st" title="Child plans ticked for the launch queue">☑ ' + h.queued + ' queued</span>';
  }
  return c;
}
/** Gives the guide lines of a child row: per level a straight line (│), a fork (├) or an end (└). */
function treeGuides(row) {
  if (!row.depth) return '';
  return '<span class="tree" aria-hidden="true">' + row.rails.map((on, i) => {
    const last = i === row.rails.length - 1;
    return '<i class="' + (last ? (on ? 'tg-t' : 'tg-l') : (on ? 'tg-v' : 'tg-n')) + '" style="--lv:' + i + '"></i>';
  }).join('') + '</span>';
}
// --- end plan tree ---
let lastItemClick = {};
const itemHtml = (p, withProject, row = ROW0) => `
    <div class="item ${selected === p.key ? 'sel' : ''} ${p.archived ? 'arch' : ''} ${row.depth ? 'kid' : ''} ${row.drawn ? 'popen' : ''} ${dotClass(p)}" data-key="${p.key}"${row.depth || row.drawn ? ' style="--kd:' + row.depth + '"' : ''}${selected === p.key ? ' aria-current="true"' : ''}>${treeGuides(row)}
      <input type="checkbox" aria-label="queue this plan" data-check="${p.key}" ${picked.has(p.key) ? 'checked' : ''}
             ${p.live || starting(p) || inLine(p) || p.worktree || p.archived || p.hold ? 'disabled' : ''}>
      <div class="t">
        <div class="name">${p.pr ? prNumChip(p.pr) : ''}${selected === p.key ? openMark : ''}${withProject ? projPill(p.project) : ''}${p.file}</div>
        <div class="chiprow">
          ${kidChips(p, row, !foldedParents.has(p.key))}
          ${STATUSES.includes(p.status) ? '<span class="chip st">' + esc(p.status) + '</span>' : ''}
          ${p.tags.map((t) => '<span class="chip">' + esc(t) + '</span>').join('')}
          ${autoChips({ ...p, pr: null }) /* the PR number starts the name line */}
          ${picked.has(p.key) ? '<span class="chip st">▶ ' + esc(modeLabel(p)) + '</span>' : ''}
        </div>
      </div>
      <div class="dot ${dotClass(p)}"></div>
    </div>`;
function modeLabel(p) {
  if (p.hasPipeline) return modeOf(p);
  const l = (p.launchers || [])[+modeOf(p)];
  return l ? (l.label || 'launcher ' + (+modeOf(p) + 1)) : 'no launcher';
}
// ---- worktrees section: worktrees a Claude Code session made itself, with their PR and sessions ----
const ago = (t) => {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago'
    : Math.round(s / 86400) + 'd ago';
};
// `all`: every project, not only the pick
function visibleWts(all) {
  const q = byId('q').value.toLowerCase();
  return wts.filter((w) => (all || scopeHas(projScope, w.project, state)) && (!q.trim() || matchesFields([w.name, w.branch, w.title, w.project, projLook(w.project).short, w.client, w.pr ? '#' + w.pr.number : ''], q)));
}
const agentChip = (w) => w.agent === 'working' ? '<span class="chip live">● agent working</span>'
  : w.agent === 'idle' ? '<span class="chip" title="the last session wrote ' + escA(new Date(w.lastActive).toLocaleString()) +
    '">agent idle · ' + ago(w.lastActive) + '</span>' : '';
// inRow: the sidebar row, where the PR number starts the name line
const wtChips = (w, inRow) => agentChip(w) + (w.pr ? (inRow ? '' : prChip(w.pr)) : '<span class="chip">no PR</span>') +
  (w.dirty ? '<span class="chip warn" title="files changed and not committed">' + w.dirty + ' uncommitted</span>' : '');
const wtItemHtml = (w) => `
    <div class="item wtrow ${selected === w.key ? 'sel' : ''} ${w.agent === 'working' ? 'live' : ''}" data-key="${escA(w.key)}"${selected === w.key ? ' aria-current="true"' : ''}>
      <div class="t">
        <div class="name">${w.pr ? prNumChip(w.pr) : ''}${selected === w.key ? openMark : ''}${esc(w.name)}</div>
        <div class="sub" title="${escA(w.title)}">${esc(w.title)}</div>
        <div class="chiprow">${wtChips(w, true)}</div>
      </div>
      <div class="dot ${w.agent === 'working' ? 'live' : ''}"></div>
    </div>`;
const wtSectionHtml = (proj, list) => {
  if (!list.length) return '';
  const closed = collapsedProjects.has('wt:' + proj);
  const working = list.filter((w) => w.agent === 'working').length;
  return '<div class="wthead" data-wtfold="' + escA(proj) + '" title="Worktrees made outside the plans, with their PRs">' +
    '<span class="chev">' + (closed ? '▸' : '▾') + '</span>Worktrees' +
    (working ? '<span class="chip live">● ' + working + '</span>' : '') +
    '<span class="cnt">' + list.length + '</span></div>' + (closed ? '' : list.map(wtItemHtml).join(''));
};
/** Draws the count on the 💬 Chats header button: the chats that ask you (red), else the chats that work. */
function drawChatsBtn() {
  const live = pcs.filter((c) => !c.archived);
  const asks = live.filter((c) => c.chatWaits).length, working = live.filter((c) => c.chatting).length;
  const n = asks || working;
  byId('chatsN').textContent = n ? String(n) : '';
  byId('chatsN').className = 'chip ' + (asks ? 'bad' : 'live');
  byId('chatsN').hidden = !n;
  byId('chatsBtn').title = 'All chats (' + live.length + ')' + (asks ? ', ' + asks + ' ask you' : '') + (working ? ', ' + working + ' working' : '');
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
function renderList() {
  // pinned "running now" strip + header counters — running must be unmissable
  // launched but between sessions: report/run exists, neither done nor failed, no live process
  const isInflight = (p) => !p.live && !p.launch && outOf(p) === 'running';
  const isReady = (p) => !p.live && !p.launch && outOf(p) === 'needs-you';
  const isBad = (p) => !p.live && !p.launch && outOf(p) === 'failed';
  // the tab icon counts every project, so nothing is missed; the strip and the header counters count the pick
  setMood({ live: plans.filter((p) => p.live).length, inflight: plans.filter(isInflight).length,
    bad: plans.filter(isBad).length, ready: plans.filter(isReady).length });
  const inPick = plans.filter((p) => scopeHas(projScope, p.project, state));
  const live = inPick.filter((p) => p.live);
  const inflight = inPick.filter(isInflight);
  const ready = inPick.filter(isReady);
  // the place of a plan in the launch line
  const linePos = (p) => (inLine(p) ? p.launch.position || 0 : 0);
  // the waiting plans in the owner's start order, then the rest by their place in the line
  const startSort = (a, b) => (starting(b) ? 1 : 0) - (starting(a) ? 1 : 0) || startRank(a) - startRank(b) || linePos(a) - linePos(b);
  // ⏳ Starting: only the plans whose launcher sets up now
  const launching = inPick.filter(starting);
  // 🚦 Ready, waiting for a run slot: in line, conductor go, Waits for met and held plans (page/js/slot-wait.js)
  const waiting = inPick.filter(slotWaiting).sort(startSort);
  const failed = inPick.filter(notStarted);
  const bad = inPick.filter(isBad);
  const rs = byId('runstrip');
  // the search box narrows the strip too; the header counters above keep the full counts
  const sq = byId('q').value.toLowerCase();
  const strip = (list) => sq ? list.filter((p) => matchesQ(p, sq)) : list;
  // the bootstrap upgrade runs of the pick, as rows of the same groups (running, failed, waiting on you)
  const ups = state.filter((s) => scopeHas(projScope, s.name, state)).map((s) => ({ sp: s, u: upgradeStripOf(s) }))
    .filter((x) => x.u && (!sq || (x.sp.name + ' bootstrap upgrade').toLowerCase().includes(sq)));
  const upsOf = (g) => ups.filter((x) => x.u.group === g);
  const uLive = upsOf('live'), uBad = upsOf('bad'), uReady = upsOf('ok');
  // the lead chats that write a plan now (state `planning`): no plan file yet, so no plan row
  const planning = state.filter((s) => scopeHas(projScope, s.name, state)).flatMap((s) => (s.planning || []).map((l) => ({ ...l, project: s.name, issuesUrl: s.issuesUrl })))
    .filter((l) => !sq || (l.project + ' ' + l.lead + ' ' + l.text).toLowerCase().includes(sq));
  const sLive = strip(live), sInflight = strip(inflight), sReady = strip(ready),
    sLaunching = strip(launching), sWaiting = strip(waiting), sFailed = strip(failed), sBad = strip(bad);
  rs.className = 'runstrip' + (planning.length || sLive.length || sInflight.length || sReady.length || sBad.length || sLaunching.length || sWaiting.length || sFailed.length ||
    ups.length ? ' on' : '');
  let sh = '';
  // the tickets of the plan (its Tickets line) after the name: a click opens the ticket on GitHub
  const ticketChips = (p) => (p.tickets || []).map((t) => {
    const label = (t.repo ? t.repo.split('/')[1] : '') + '#' + t.number, url = ticketUrl(t, p.issuesUrl);
    return '<span class="chip tkt"' + (url ? ' data-url="' + escA(url) + '"' : '') + ' title="' + escA('Ticket ' + (t.repo || '') + '#' + t.number) +
      '">' + esc(label) + '</span>';
  }).join('');
  // the lane chip shows here too, so a run that fell back to full (guard) is visible in the strip
  const stripName = (p) => (p.pr ? prNumChip(p.pr) : '') + (p.key === selected ? openMark : '') + projPill(p.project) + p.file + ticketChips(p) + chatChip(p) + fastLaneChip(p);
  // one plan row: dot, name, the run's status line, then its buttons
  const stripRow = (p, dot, sub, acts) => '<div class="rp" data-go="' + p.key + '"><span class="dot ' + dot + '"></span>' +
    '<div class="t"><div class="n">' + stripName(p) + '</div>' +
    (sub ? '<div class="rst" title="' + escA(sub) + '">' + esc(sub) + '</div>' : '') +
    (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div></div>';
  // each group is one section, so its caption sticks at the top while its rows scroll, as a project name does
  // `extra`: the bootstrap upgrade rows of the group (upRow), after its plans
  // `note`: HTML at the end of the caption line (the start order tag of Starting)
  const stripGroup = (cls, cap, list, row, extra = [], note = '') => list.length + extra.length ? '<div class="sgsec"><div class="cap ' + cls + '">' + cap +
    ' · ' + (list.length + extra.length) + note + '</div>' + '<div class="sgrp ' + cls + '">' + list.map(row).join('') + extra.map(upRow).join('') + '</div></div>' : '';
  // one upgrade row, built like a plan row (stripRow): PR chip, project pill and name (the slug of its chat),
  // the run status under it, then its buttons. A click opens the chat of the run (its Claude session), or its report.
  const upRow = ({ sp, u }) => {
    const run = sp.bootstrapRun, up = sp.upgradeChat && !sp.upgradeChat.archived && sp.upgradeChat.hash === run.hash ? sp.upgradeChat : null;
    const hasReport = /^[0-9a-f]{16}$/.test(String(run.hash)) && run.state !== 'running';
    const key = up ? sp.name + '/' + up.slug : '';
    // the upgrade opens its PR as a draft; the chat item has the PR as GitHub lists it
    const pr = up && up.pr || (run.pr && { ...run.pr, state: run.prState || 'OPEN', isDraft: run.prState !== 'MERGED' });
    const acts = (hasReport ? '<button class="mini" data-bsreport="' + escA(sp.name) + '" data-hash="' + escA(run.hash) + '">📋 report</button>' : '') +
      (u.group === 'bad' && sp.issuesUrl ? '<button class="mini" data-bsupgrade="' + escA(sp.name) + '">↻ start again</button>' : '');
    return '<div class="rp' + (key && key === selected ? ' sel' : '') + '" data-upgo="' + escA(key) + '" data-uprep="' + escA(hasReport ? sp.name : '') +
      '" data-hash="' + escA(run.hash || '') + '"><span class="dot ' + u.group + '"></span>' +
      '<div class="t"><div class="n">' + (pr && (u.group === 'ok' || u.stale) ? prNumChip(pr) : '') + (key && key === selected ? openMark : '') + projPill(sp.name) +
      'bootstrap-upgrade-' + esc(String(run.hash || '')) + (up ? chatChip({ ...up, key }) : '') + '</div>' +
      (u.sub ? '<div class="rst" title="' + escA(u.sub) + '">' + esc(u.sub) + '</div>' : '') + (u.group === 'live' ? upLive(run) : '') +
      (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div></div>';
  };
  // a running upgrade: how long it runs (runTicker keeps it current) and the tokens of its Claude session so far (run.usage)
  const upLive = (run) => {
    const since = run.startedAt, us = run.usage;
    const tok = us && us.tokens > 0 ? '<span class="rtok" title="' + escA('The Claude session of this upgrade so far: ' + insTok(us.tokens) + ' tokens' +
      (us.cost != null ? ', ' + insUsd(us.cost) : '') + '. The cost of the session that runs now counts at its end.') + '">' +
      esc(insTok(us.tokens) + ' tok' + (us.cost != null ? ' · ' + insUsd(us.cost) : '')) + '</span>' : '';
    return since || tok ? '<div class="rline"><span class="rtime"' + (since ? ' data-since="' + escA(since) + '" title="' +
      escA('Started ' + new Date(since).toLocaleString()) + '"' : '') + '>' + esc(runningFor(since)) + '</span>' + tok + '</div>' : '';
  };
  const repBtn = (p) => '<button class="mini" data-rep="' + p.key + '">' + (p.hasPipeline ? '📋 report' : '📄 log') + '</button>';
  // the run's own status says what it waits for ("VERIFIED", "PR OPEN — 3 DECISIONS WAITING",
  // "BLOCKED: step 10 …"); a run that stopped blocked or failed needs you as much as a finished one
  // the time the run took (run.minutes: its sessions, without the pauses between them) closes the button line
  // then the tokens of all sessions of the plan (run.usage: the pipeline run and the plan chat)
  const tookChip = (p) => {
    const u = insPlanUsage(p.run.usage);
    const took = p.run.minutes != null ? '<span title="The run took ' + escA(minutesText(p.run.minutes)) +
      ' (the time of its sessions, without the pauses between them)">took ' + esc(minutesText(p.run.minutes)) + '</span>' : '';
    const tok = u ? '<span title="' + escA(u.title) + '">' + esc(u.text) + '</span>' : '';
    return took || tok ? '<span class="rtime">' + took + (took && tok ? ' · ' : '') + tok + '</span>' : '';
  };
  const doneRow = (dot) => (p) => stripRow(p, dot, p.run.status || '',
    (p.run.links || []).map((l) => '<button class="mini" data-url="' + escA(l.url) + '">' +
      esc(p.pr && l.url === p.pr.url ? 'Open PR #' + p.pr.number : l.label.replace(/^Ticket\s+(?=#)/i, '')) + '</button>').join('') + repBtn(p) + tookChip(p));
  // the tokens of the plan so far on a live row (run.usage: the run log that grows, and the plan chat)
  const liveTok = (p) => {
    const u = p.run && insPlanUsage(p.run.usage);
    return u ? '<span class="rtok" title="' + escA(u.title) + '">' + esc(u.text) + '</span>' : '';
  };
  // a live row: the name, then one line with the phase steps, the phase name, the running time of the last
  // session (runningFor; runTicker keeps it current) and the log button
  const liveRow = (p) => {
    const since = p.run && p.run.startedAt, ph = p.run && p.run.phase, time = runningFor(since);
    const steps = ph ? '<span class="rsteps" title="' + escA('Phase ' + ph.n + ' of ' + ph.of + ': ' + ph.name) + '">' +
      Array.from({ length: ph.of }, (_, i) => '<i class="' + (i + 1 < ph.n ? 'done' : i + 1 === ph.n ? 'now' : '') + '"></i>').join('') +
      '</span><span class="rph">' + esc(ph.name) + '</span>' : '';
    return '<div class="rp" data-go="' + p.key + '"><span class="dot live"></span><div class="t"><div class="n">' + stripName(p) + '</div>' +
      '<div class="rline">' + steps + '<span class="rtime"' + (since ? ' data-since="' + escA(since) +
      '" title="' + escA('Started ' + new Date(since).toLocaleString()) + '"' : '') + '>' + esc(time) + '</span>' + liveTok(p) +
      '<button class="mini" data-log="' + p.key + '">📄 log</button></div></div></div>';
  };
  // one planning row: project pill, lead slot and tickets, the request, then how long it has been planning
  const planRow = (l) => {
    const tk = (l.tickets || []).map((t) => {
      const url = ticketUrl(t, l.issuesUrl);
      return '<span class="chip tkt"' + (url ? ' data-url="' + escA(url) + '"' : '') + '>' + esc((t.repo ? t.repo.split('/')[1] : '') + '#' + t.number) + '</span>';
    }).join('');
    return '<div class="rp" data-plead="' + escA(l.project) + '" data-pslot="' + escA(l.lead) + '" title="Open the ' + escA(l.project + ' ' + l.lead) + ' chat">' +
      '<span class="dot ' + (l.asks ? 'warn' : 'live') + '"></span><div class="t"><div class="n">' + projPill(l.project) + esc(l.lead) + tk + '</div>' +
      (l.text ? '<div class="rst" title="' + escA(l.text) + '">' + esc(l.text) + '</div>' : '') +
      '<div class="rline">' + (l.asks ? '<span class="rph">asks you</span>' : '') + '<span class="rtime"' + (l.at ? ' data-since="' + escA(l.at) +
      '" title="' + escA('Planning since ' + new Date(l.at).toLocaleString()) + '"' : '') + '>' + esc(runningFor(l.at)) + '</span></div></div></div>';
  };
  sh += planning.length ? '<div class="sgsec"><div class="cap">✎ Planning now · ' + planning.length + '</div><div class="sgrp">' + planning.map(planRow).join('') + '</div></div>' : '';
  sh += stripGroup('bc', '⚠ Didn’t start', sFailed, (p) => stripRow(p, 'bad', '', '<button class="mini" data-why="' + p.key + '">why?</button>'));
  // ↑ ↓ on each waiting row move it past the waiting row next to it on the screen (docs/plans-dashboard.md, "Start order")
  const sWait = sWaiting.filter(waitsStart);
  const ordBtns = (p) => {
    const i = sWait.indexOf(p);
    if (i < 0 || sWait.length < 2) return '';
    const b = (dir, to, label) => '<button class="mini ordbtn" data-ord="' + escA(p.key) + '" data-to="' + escA(to.key) + '" data-dir="' + dir +
      '" title="' + escA('Start ' + (dir === 'up' ? 'before ' : 'after ') + to.slug) + '" aria-label="' + escA('Move ' + p.slug + ' ' + dir) + '">' + label + '</button>';
    // the buttons show on hover and on keyboard focus only (CSS .ordb), so they take no line of the row
    return '<span class="ordb">' + (i > 0 ? b('up', sWait[i - 1], '↑') : '') + (i < sWait.length - 1 ? b('down', sWait[i + 1], '↓') : '') + '</span>';
  };
  // the caption tag says that the owner's order is in use; its ✕ clears it (docs/plans-dashboard.md, "Start order")
  const ordered = sWait.some((p) => p.startRank != null);
  const ordNote = ordered && sWait.length > 1 ? ' <span class="ordtag" title="Your start order: the top plan starts first. Drag a row to change it.">↕ your order' +
    '<button class="ordx" data-ordclear="1" title="Clear your order: the plans start in the line and conductor order again" aria-label="Clear your start order">✕</button></span>' : '';
  // the place of a plan in the order of all projects, so a project pick or a search does not change the numbers
  const allKeys = ordered ? startKeys() : [];
  const startText = (p) => (ordered && waitsStart(p) ? (allKeys.indexOf(p.key) + 1) + '. ' : '') + slotLabel(p);
  // ⏸ Hold on a row that is not held, ▶ Release on a held row (POST /api/hold)
  const holdBtn = (p) => '<button class="mini" data-hold="' + escA(p.key) + '" data-on="' + (p.hold ? '0' : '1') + '">' + (p.hold ? '▶ Release' : '⏸ Hold') + '</button>';
  // a waiting row can be dragged (data-drag-start); the drag code after renderList moves it
  const waitRow = (p) => {
    const html = stripRow(p, 'warn', startText(p), holdBtn(p));
    if (!waitsStart(p) || sWait.length < 2) return html;
    // the ↑ ↓ buttons go at the end of the row (outside its text column), the row gets the drag attributes
    return html.replace('<div class="rp" ', '<div class="rp" draggable="true" title="Drag to change the start order" data-drag-start="' + escA(p.key) + '" ')
      .replace(/<\/div><\/div>$/, '</div>' + ordBtns(p) + '</div>');
  };
  sh += stripGroup('wc', '⏳ Starting', sLaunching, (p) => stripRow(p, 'warn', 'setting up…', ''));
  sh += stripGroup('wc', '🚦 Ready, waiting for a run slot', sWaiting, waitRow, [], ordNote);
  sh += stripGroup('', '● Running now', sLive, liveRow, uLive);
  sh += stripGroup('wc', '⏳ Launched, in progress', sInflight, (p) => stripRow(p, 'warn', '', repBtn(p)));
  sh += stripGroup('bc', '✕ Stopped, blocked or failed', sBad, doneRow('bad'), uBad);
  sh += stripGroup('okc', '✓ Waiting on you', sReady, doneRow('ok'), uReady);
  // a drag in the Starting list keeps its rows: the next render after the drag draws the strip
  if (startDrag) stripStale = true;
  else {
    rs.innerHTML = sh;
    // a planning row opens its lead chat beside the checklist of the project's group
    rs.querySelectorAll('[data-plead]').forEach((el) => el.addEventListener('click', () => {
      const sp = state.find((x) => x.name === el.dataset.plead);
      ckChat = { project: el.dataset.plead, slug: el.dataset.pslot };
      ckChatGroup = sp && sp.group;
      showChecklist(sp && sp.group);
    }));
    rs.querySelectorAll('[data-upgo]').forEach((el) =>
      el.addEventListener('click', () => {
        if (el.dataset.upgo) { keepTab(el.dataset.upgo); openSession(el.dataset.upgo); }
        else if (el.dataset.uprep) openUpgradeReport(el.dataset.uprep, el.dataset.hash);
      }));
    rs.querySelectorAll('[data-bsreport]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); openUpgradeReport(el.dataset.bsreport, el.dataset.hash, el.dataset.kind || undefined); }));
    rs.querySelectorAll('[data-bsupgrade]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation(); el.textContent = 'starting…';
        await post('/api/bootstrap-upgrade', { project: el.dataset.bsupgrade }, true);
      }));
    rs.querySelectorAll('[data-go]').forEach((el) => {
      if (el.dataset.go === selected) { el.classList.add('sel'); el.setAttribute('aria-current', 'true'); }
      el.addEventListener('click', () => {
        // the clicked row is in view: the list does not scroll to the plan's row in its project section
        selected = el.dataset.go; revealInSide(selected); renderList(); renderDetail(true);
      });
    });
    rs.querySelectorAll('[data-ordclear]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        const r = await post('/api/start-order', { order: [] });
        if (r.ok) refresh(); else alert('⚠️ ' + (r.error || 'The start order was not cleared.'));
      }));
    rs.querySelectorAll('[data-ord]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        // the whole order of all projects: the rows that the picker or the search hides keep their places
        const r = await post('/api/start-order', { order: moveNext(startKeys(), el.dataset.ord, el.dataset.to, el.dataset.dir, shownStartKeys()) });
        if (r.ok) refresh(); else alert('⚠️ ' + (r.error || 'The start order was not saved.'));
      }));
    rs.querySelectorAll('[data-why]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); showLaunchError(find(el.dataset.why)); }));
    rs.querySelectorAll('[data-hold]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = find(el.dataset.hold);
        if (!p) return;
        // a held plan leaves the ▶ Launch queued pick (the server refuses a batch with a held plan)
        if (el.dataset.on === '1' && picked.delete(p.key)) renderBar();
        post('/api/hold', { project: p.project, slug: p.slug, hold: el.dataset.on === '1' }, true);
      }));
    rs.querySelectorAll('[data-log]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); openLog(el.dataset.log, 'log'); }));
    rs.querySelectorAll('[data-url]').forEach((el) =>
      el.addEventListener('click', (e) => {
        // a planning row has no plan: its ticket chips open the ticket
        const row = el.closest('[data-go]');
        e.stopPropagation(); openRunLink(row ? find(row.dataset.go) : null, el.dataset.url);
      }));
    rs.querySelectorAll('[data-rep]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = find(el.dataset.rep);
        openLog(el.dataset.rep, p && p.hasPipeline ? 'report' : 'log');
      }));
  }
  // grouped list: client → project → plans; project sections collapse on header click
  const vis = visiblePlans();
  // Unfiltered, every registered project shows — an empty one included, so a project
  // added a moment ago doesn't look like it failed to register.
  const filtering = byId('q').value;
  const arch = archivedMatches();
  const visWts = visibleWts();
  const shownProjs = state.filter((s) => scopeHas(projScope, s.name, state) && (!filtering || vis.some((p) => p.project === s.name)
    || visWts.some((w) => w.project === s.name)));
  const clients = [...new Set(shownProjs.map((s) => s.client))];
  byId('side').innerHTML = !state.length
    ? '<div class="emptyproj" style="padding:18px 16px">No projects on the dashboard yet.<br><br>' +
      '<button class="primary" data-guide="">Get started</button></div>'
    : clients.map((c) => {
    const projNames = shownProjs.filter((s) => s.client === c).map((s) => s.name);
    const groupOf = (pr) => (state.find((s) => s.name === pr) || {}).group || '';
    // the checklist shows in the right area when no plan is open; its group bar is then marked
    // (a group pick: that group; a project pick: no checklist; all projects: the group picked last)
    const ckOn = !selected && !boardOn ? (projScope.startsWith('group:') ? projScope.slice(6) : projScope ? null : ckPick(ckGroups(state))) : null;
    // the client name is also where a dragged project leaves its group (see the drag code after renderList)
    const head = '<div class="ghead" data-client="' + escA(c) + '"><span class="gname">' + esc(c) + '</span>' + (!filtering && groupOffer(c, state)
      ? ' <button class="grpadd" data-grpadd="' + escA(c) + '" title="Put repos of ' + escA(c) +
        ' in one group: they get one checklist together">＋ Group these repos</button>' : '') + '</div>';
    // the projects of one group sit in one box under its bar, at the place of the group's first project
    const done = new Set();
    return head + projNames.map((pr) => {
      const g = groupOf(pr);
      if (!g) return card(pr);
      if (done.has(g)) return '';
      done.add(g);
      const sp = state.find((s) => s.name === pr) || {};
      const all = state.filter((s) => s.group === g).map((s) => s.name);
      const fold = groupFold(g, all, collapsedProjects);
      // a search shows its matches in a hidden group too
      const cards = fold === 'hide' && !filtering ? '' : projNames.filter((n) => groupOf(n) === g).map(card).join('');
      return '<div class="grpbox' + (cards ? '' : ' folded') + '" data-grp="' + escA(g) + '">' + groupBarHtml(g, sp.groupInfo, ckOn === g, fold, all.length) + cards + '</div>';
    }).join('');
    function card(pr) {
      const items = vis.filter((p) => p.project === pr);
      const closed = collapsedProjects.has(pr);
      const sp = state.find((s) => s.name === pr) || {};
      const hasLanes = sp.hasLanes;
      // run counters for the whole project (not just filtered-visible plans)
      const projPlans = plans.filter((p) => p.project === pr);
      const liveN = projPlans.filter((p) => p.live).length;
      const flightN = projPlans.filter((p) => !p.live && outOf(p) === 'running').length;
      const runBadges =
        (liveN ? '<span class="chip live">● ' + liveN + ' running</span>' : '') +
        (flightN ? '<span class="chip warn">⏳ ' + flightN + '</span>' : '');
      // one card per project: header, plans and worktrees end together at its bottom edge
      return '<div class="pgrp pcx"' + projStyle(pr) + '><div class="phead pcx" data-toggle="' + escA(pr) + '" draggable="true" data-drag-proj="' +
        escA(pr) + '"' + projStyle(pr) + '><span class="chev">' +
        (closed ? '▸' : '▾') + '</span><span class="pname">' + esc(pr) + '</span>' +
        (sp.mute ? '<button class="pbtn" data-unmute="' + escA(pr) + '" title="Alerts muted for ' + escA(pr) +
          ': no sound, no notification. Click to turn them on" aria-label="Turn alerts on for ' + escA(pr) + '"' +
          (muteBusy ? ' disabled' : '') + '>🔕</button>' : '') +
        (hasLanes ? '<button class="pbtn" data-suggest="' + escA(pr) +
          '" title="Suggest a parallel launch batch" aria-label="Suggest a parallel launch batch">⚡</button>' : '') +
        '<button class="pbtn" data-vscode="' + escA(pr) + '" title="Open ' + escA(sp.root) +
          ' in VS Code" aria-label="Open in VS Code">' + VSCODE_SVG + '</button>' + bootstrapRunButtons(pr, sp) + runBadges +
        (sp.setupLevel === 'red' ? '<span class="chip bad x" data-guide="' + escA(sp.root) +
          '" title="something required is missing — see what and how to fix it">needs setup</span>'
          // the unattended upgrade ends in a GitHub PR: a repo with no GitHub origin keeps the copy-prompt chip
          : sp.bootstrap === 'outdated' && sp.issuesUrl ? bootstrapUpgradeChip(pr, sp)
          : sp.bootstrap ? '<span class="chip warn x" data-bscopy="' + escA(sp.bootstrapPrompt || '') + '" title="' +
            (sp.bootstrap === 'missing' ? 'never set up with /bootstrap-project'
              : sp.bootstrap === 'error' ? 'render.mjs could not check .claude/bootstrap.json'
              : 'the bootstrap-project templates changed since the last apply — run /bootstrap-project --upgrade') +
            ' — click to copy the prompt">' + (sp.bootstrap === 'missing' ? 'needs bootstrap'
              : sp.bootstrap === 'error' ? 'bootstrap error' : 'bootstrap update') + '</span>' : '') +
        bootstrapCollectChip(pr, sp) +
        '<span class="cnt">' + items.length + ' plan' + (items.length === 1 ? '' : 's') +
        '</span></div>' + (closed ? '' : (items.length ? planRows(items, foldedParents, selected, !!filtering, picked).map((r) => itemHtml(r.p, false, r)).join('')
          : filtering ? '' : '<div class="emptyproj">' + (projPlans.length ? 'All plans are archived.'
            : 'No plans yet — add a <code>.md</code> file to <code>' + esc(sp.plansDir) + '</code>.') + '</div>') +
          wtSectionHtml(pr, visWts.filter((w) => w.project === pr))) + '</div>';
    }
  }).join('') + (arch.length ? '<div class="ghead">📦 Archived' + (filtering ? ' — ' + arch.length + ' match' +
    (arch.length === 1 ? '' : 'es') : '') + '</div><div class="pgrp">' +
    arch.map((p) => itemHtml(p, true)).join('') + '</div>' : '');
  byId('side').querySelectorAll('[data-guide]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (el.dataset.guide) onbOpenCards.add(el.dataset.guide);
      openGuide(el.dataset.guide ? 1 : 0);
    }));
  byId('side').querySelectorAll('[data-bscopy]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!el.dataset.bscopy) { openGuide(1); return; }   // a server from before this field
      const was = el.textContent, ok = await copyText(el.dataset.bscopy);
      el.textContent = ok ? '✓ copied' : 'copy failed';
      setTimeout(() => { el.textContent = was; }, 1400);
    }));
  byId('side').querySelectorAll('[data-bsupgrade]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.textContent = 'starting…';
      await post('/api/bootstrap-upgrade', { project: el.dataset.bsupgrade }, true);
    }));
  // the "Collect template updates" chip of the collector repo's card (and its "collect failed" retry)
  byId('side').querySelectorAll('[data-bscollect]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.textContent = 'starting…';
      await post('/api/bootstrap-collect', el.dataset.bscollect ? { hash: el.dataset.bscollect } : {}, true);
    }));
  byId('side').querySelectorAll('[data-upchat]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); keepTab(el.dataset.upchat); openSession(el.dataset.upchat); }));
  byId('side').querySelectorAll('[data-bsreport]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); openUpgradeReport(el.dataset.bsreport, el.dataset.hash, el.dataset.kind || undefined); }));
  // the PR link opens in a new tab; the click must not fold the project card
  byId('side').querySelectorAll('[data-bspr]').forEach((el) =>
    el.addEventListener('click', (e) => e.stopPropagation()));
  byId('side').querySelectorAll('[data-ckgroup]').forEach((el) =>
    el.addEventListener('click', () => showChecklist(el.dataset.ckgroup)));
  byId('side').querySelectorAll('[data-grpfold]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = el.dataset.grpfold;
      groupFoldNext(g, state.filter((s) => s.group === g).map((s) => s.name), collapsedProjects);
      saveCollapsed(); renderList();
    }));
  byId('side').querySelectorAll('[data-grpadd]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); openGroupForm(el.dataset.grpadd); }));  byId('side').querySelectorAll('[data-suggest]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); openSuggest(el.dataset.suggest); }));
  byId('side').querySelectorAll('[data-vscode]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      post('/api/vscode-project', { project: el.dataset.vscode });
    }));
  // the 🔕 on a muted project's header turns its alerts on again; the click must not fold the project card
  byId('side').querySelectorAll('[data-unmute]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      muteSave([el.dataset.unmute], false);
    }));
  const allProjNames = state.map((s) => s.name);
  byId('collapseAll').textContent =
    allProjNames.length && allProjNames.every((n) => collapsedProjects.has(n))
      ? 'Expand all' : 'Collapse all';
  byId('side').querySelectorAll('.phead[data-toggle]').forEach((el) =>
    el.addEventListener('click', () => {
      const pr = el.dataset.toggle;
      collapsedProjects.has(pr) ? collapsedProjects.delete(pr) : collapsedProjects.add(pr);
      saveCollapsed(); renderList();
    }));
  // the fold button of a parent plan; the stop keeps the click from opening the parent plan
  byId('side').querySelectorAll('[data-kidfold]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = el.dataset.kidfold;
      foldedParents.has(k) ? foldedParents.delete(k) : foldedParents.add(k);
      saveFoldedParents(); renderList();
    }));
  byId('side').querySelectorAll('.wthead[data-wtfold]').forEach((el) =>
    el.addEventListener('click', () => {
      const k = 'wt:' + el.dataset.wtfold;
      collapsedProjects.has(k) ? collapsedProjects.delete(k) : collapsedProjects.add(k);
      saveCollapsed(); renderList();
    }));
  // a click opens the row in the preview tab; a double-click keeps that tab (only the box queues a plan).
  // Timed by hand because the first click re-renders the list, so the browser's dblclick never fires.
  byId('side').querySelectorAll('.item[data-key]').forEach((el) =>
    el.addEventListener('click', (e) => {
      if (e.target.dataset.check) return;
      const key = el.dataset.key, now = Date.now();
      if (sideDoubleClick(lastItemClick, key, now)) {
        lastItemClick = {};
        getSelection().removeAllRanges();
        keepTab(key);
        return;
      }
      lastItemClick = { key, at: now };
      selected = key; tabPreviewNext = true; renderList(); renderDetail(true);
    }));
  byId('side').querySelectorAll('input[data-check]').forEach((el) =>
    el.addEventListener('change', () => {
      el.checked ? picked.add(el.dataset.check) : picked.delete(el.dataset.check);
      renderBar(); renderList();
    }));
}

// The address bar follows the open plan, tab and file, so a reload reopens them and Back
// goes to the previous plan or tab. A new plan or tab is a history entry; a file is not.
// The pick (proj) is a history entry only when the owner picked it (scopePush); a pick that follows a plan or a state
// change replaces the entry. A start link (urlReplaceNext) replaces the entry for any change.
function syncUrl() {
  if (pageNow === 'insights') return;   // Insights has its own address; the Dashboard query waits in dashSearch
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
  pageNow = pageFromUrl(location.pathname, location.search, stored);
  if (pageNow === 'insights') {
    // the path wins over a query: the plan of /insights?sel=… waits in dashSearch for the Dashboard item
    selected = null; boardOn = false;
    if (logKey) closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
    if (location.search) dashSearch = location.search;
    if (location.pathname !== '/insights') history.replaceState(null, '', '/insights');
    lastPrDraw = null;
    return;
  }
  if (location.pathname !== '/dashboard') history.replaceState(null, '', '/dashboard' + location.search);
  dashSearch = location.search;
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
  if (selected && pageNow !== 'dashboard') setPage('dashboard');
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
// a run report's link to its own PR opens the PR tab here; any other link opens on the web
function openRunLink(p, url) {
  const same = (a, b) => String(a).replace(/\/+$/, '') === String(b).replace(/\/+$/, '');
  if (p && p.pr && same(p.pr.url, url)) {
    selected = p.key; prTab[p.key] = 'pr'; lastPrDraw = null;
    renderList(); renderDetail(true);
  } else window.open(url, '_blank', 'noopener');
}
let mergeMethod = null;
try { mergeMethod = localStorage.getItem('dash-merge-method'); } catch {}
// what the PR tab was last drawn from: a 5s poll with nothing new for it must not
// throw away the open file and the scroll position
let lastPrDraw = null;
const PR_CHIP = { OPEN: 'ok', MERGED: 'merged', CLOSED: 'bad' };
/** Gives the state word of PR pr: open, draft, merged or closed. */
const prStateWord = (pr) => pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : pr.isDraft ? 'draft' : 'open';
/** Gives the big PR number chip ("#900 draft") that starts a row: people find a PR by its number.
 *  The palette rows, the sidebar rows and the run strip use it. */
const prNumChip = (pr) => {
  const w = prStateWord(pr);
  return '<span class="chip palpr' + (w === 'merged' ? ' merged' : w === 'open' ? ' ok' : '') + '">#' + esc(String(pr.number)) +
    ' <small>' + w + '</small></span>';
};
const prChip = (pr) => {
  const draft = pr.isDraft && pr.state === 'OPEN';
  return '<span class="chip ' + (draft ? '' : PR_CHIP[pr.state] || '') + '">' + (pr.state === 'MERGED' ? '✓ ' : '') + 'PR #' + pr.number + ' · ' +
    (draft ? 'draft' : String(pr.state).toLowerCase()) + '</span>';
};
let prViewed = {};   // PR url -> { path: hash of its diff } — a file changed since is unviewed again
try { prViewed = JSON.parse(localStorage.getItem('dash-pr-viewed') || '{}'); } catch {}
const saveViewed = () => { try { localStorage.setItem('dash-pr-viewed', JSON.stringify(prViewed)); } catch {} };
// a run with a worktree and no PR yet: Files shows the worktree's changes against the base, read only
const localOnly = (p) => !!(p && !p.pr && p.worktree && p.kind !== 'wt');
// the key of a plan's viewed and recheck marks: its PR, or its worktree before the PR exists
const marksKey = (p) => p.pr ? p.pr.url : 'local:' + p.key;
const isViewed = (p, f) => (prViewed[marksKey(p)] || {})[f.path] === f.hash;
// a third mark next to viewed: "recheck" (⚑), a file to come back to. One file is unmarked,
// viewed or to recheck: flagging takes the viewed tick off, ticking viewed takes the flag off.
let prRecheck = {};   // PR url -> { path: true }
try { prRecheck = JSON.parse(localStorage.getItem('dash-pr-recheck') || '{}'); } catch {}
const saveRecheck = () => { try { localStorage.setItem('dash-pr-recheck', JSON.stringify(prRecheck)); } catch {} };
const isRecheck = (p, f) => !!(prRecheck[marksKey(p)] || {})[f.path];
const marksText = (p, files) => {
  const k = files.filter((x) => isRecheck(p, x)).length;
  return files.filter((x) => isViewed(p, x)).length + ' of ' + files.length + ' viewed' + (k ? ' · ⚑ ' + k + ' to recheck' : '');
};
let diffSplit = true, diffFull = true;
try { diffSplit = localStorage.getItem('dash-diff-split') !== '0'; } catch {}
try { diffFull = localStorage.getItem('dash-diff-full') !== '0'; } catch {}

// inBar ('hd'): the switch of the main header and of the Files changed bar, the same in both, at the same place.
// Without inBar: the switch row of a plan with no PR
const prTabs = (p, tab, inBar) => !p.pr && !hasChat(p) && !localOnly(p) ? '' : '<div class="prtabs">' + [
  // the plan and its PR are one tab; in the review bar it is the way back, beside ‹ Plan
  // short labels ("Plan #292", "Files 50"); the hover title keeps the full meaning
  (!inBar || p.pr || localOnly(p)) && ['plan', kindName(p) + (p.pr ? ' <span class="n">#' + p.pr.number + '</span>' : ''),
    kindName(p) + (p.pr ? ' and PR #' + p.pr.number : '')],
  p.pr && ['files', 'Files' + ((n) => n != null ? ' <span class="n">' + n + '</span>' : '')(
    prData[p.key] && prData[p.key].changedFiles != null ? prData[p.key].changedFiles
      : prDiff[p.key] && prDiff[p.key].files ? prDiff[p.key].files.length : null), 'Files changed in the PR'],
  localOnly(p) && ['files', 'Files' + (localOn(prLocal[p.key]) ? ' <span class="n">' + prLocal[p.key].base.length + '</span>' : ''),
    'Files the run changed in its worktree (no PR yet)'],
].filter(Boolean).map(([id, label, title]) => '<button class="' + (id === tab ? 'on' : '') + '" data-tab="' + id + '" title="' + title + '">' + label + '</button>').join('') + '</div>';
// the Plan / Files switch: it is only in the main header, which stays in Files changed too, so the switch never moves.
// `tab` is the open tab ('plan' or 'files').
function drawHdTabs(p, tab) {
  setSelTitle(p);
  const h = byId('hdtabs');
  if (!h) return;
  // an open plan with no PR gets the switch greyed out: its place in the row stays filled, and the tabs do not move
  h.innerHTML = p && (p.pr || localOnly(p)) ? prTabs(p, tab === 'files' ? 'files' : 'plan', 'hd') : p ? '<div class="prtabs off" title="No PR yet: Files changed opens when the plan has a PR">' +
    '<button class="on" disabled>' + kindName(p) + '</button><button disabled>Files</button></div>'
    // no plan open: the switch shows greyed, so the open-plan tabs keep their place
    : '<div class="prtabs off" title="No plan open"><button disabled>Plan</button><button disabled>Files</button></div>';
  h.querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => {
    prTab[p.key] = el.dataset.tab; lastPrDraw = null; renderDetail(false);
  }));
}
function bindPrTabs(p) {
  byId('detail').querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => {
    prTab[p.key] = el.dataset.tab; lastPrDraw = null; renderDetail(false);
  }));
}
// --- Chat panel: the Claude session that ran the plan, beside Files changed and the plan ---
// Like the VS Code extension's panel: the whole session (the run, then the chat) scrolls above
// the box, the answer streams in, an Allow / Deny card comes up when the agent needs a
// permission, / lists the session's skills and commands, @ the PR's files, and lines selected
// in the diff or the plan go with the next message. The panel lives outside #detail, so
// opening another file or tab does not touch it.
// a worktree item's sessions run outside the dashboard: they have resume commands, not the chat panel
// a group's conductor chat (p.group) and a project's lead chat (p.lead) always have one: the first message starts the session;
// the chat of an upgrade run always has its session (the server lists it only then)
const hasChat = (p) => !!(p && (p.group || p.lead || (p.kind !== 'wt' && (p.kind === 'upgrade' || p.kind === 'chat' || (p.sessions && p.sessions.length) || p.asked))));
/** Tells if the chat `p` has no plan: a conductor (`p.group`) or a lead chat (`p.lead`). It has no plan file and no worktree. */
const chatNoPlan = (p) => !!(p && (p.group || p.lead));
/** The slug of lead chat slot 1: the server fills it from conductor.mjs LEAD_SLUG (plan 3f D6). */
const LEAD_SLUG = /*@LEAD_SLUG*/'lead';
/** The start of an event message: the server fills it from conductor.mjs EVENTS_HEAD. */
const EVENTS_HEAD = /*@EVENTS_HEAD*/'Events since ';
/** Tells if the "you" message `text` of chat `p` is an event message of the dashboard: a conductor chat, and the text (or the part after the intro of a fresh session) starts with EVENTS_HEAD. */
const isEventMsg = (p, text) => !!(p && p.group && typeof text === 'string' && (text.startsWith(EVENTS_HEAD) || text.includes('\n\n' + EVENTS_HEAD)));
/** Gives the fields that name a chat in a request body: `{ lead, slug }` for a lead chat, `{ group, slug }` for a conductor, else `{ project, slug }`. */
const chatWho = (p) => (p.lead ? { lead: p.lead, slug: p.slug } : p.group ? { group: p.group, slug: p.slug } : { project: p.project, slug: p.slug });
/** Gives the same fields as a query string of the /api/chat* URLs. */
const chatQs = (p) => Object.entries(chatWho(p)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
/** Gives the key of a chat's commands and models in chatMetas: `lead:<project>`, `group:<group>` for a conductor, else the project. */
const chatMetaKey = (p) => (p.lead ? 'lead:' + p.lead : p.group ? 'group:' + p.group : p.project);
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
function chatHistPush(key, text) {
  chatHistAt = -1;
  const list = chatHist[key] || [];
  if (list[list.length - 1] === text) return;
  delete chatHist[key]; chatHist[key] = [...list, text].slice(-100);   // newest chat last, so the cap drops the oldest chats
  const keys = Object.keys(chatHist);
  for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete chatHist[k];
  try { localStorage.setItem('dash-chat-hist', JSON.stringify(chatHist)); } catch {}
}
// the chat panel's width (and its divider): the toasts stay left of it
const hdObs = new ResizeObserver(() => {
  document.body.style.setProperty('--chatw', (byId('chat').offsetWidth + byId('csplit').offsetWidth) + 'px');
});
hdObs.observe(byId('chat'));
/** Shows the open plan's chat (it is always open when the plan has a session) and puts the cursor in its box. */
function focusChat() {
  syncChat(find(selected));
  if (byId('cin')) byId('cin').focus();
}
function setChatWidth(px, save) {
  const C = byId('chat');
  C.style.width = px ? Math.round(Math.max(320, Math.min(px, window.innerWidth * 0.7))) + 'px' : '';
  chatW = px ? C.offsetWidth : 0;
  if (save) try { chatW ? localStorage.setItem('dash-chat-w', chatW) : localStorage.removeItem('dash-chat-w'); } catch {}
}
// always shown for the open plan when it has a session to talk to; there is no button to close it
function syncChat(p) {
  const show = hasChat(p);
  byId('chat').hidden = byId('csplit').hidden = !show;
  if (!show) { if (ch) { ch.es.close(); ch = null; } holdChatLock(); return; }
  if (ch && ch.key === p.key) { ch.p = p; return; }
  chatBind(p);
  holdChatLock();
}
// a lock tells the other tabs that this tab has the chat open, so they leave its alerts to this tab.
// The browser drops the lock when the tab closes.
function holdChatLock() {
  const key = ch ? ch.key : null;
  if ((chatLock ? chatLock.key : null) === key) return;
  if (chatLock) chatLock.release();
  chatLock = null;
  if (!key || !navigator.locks) return;
  let release;
  const held = new Promise((r) => { release = r; });
  chatLock = { key, release };
  navigator.locks.request('dash-chat:' + key, { mode: 'shared' }, () => held).catch(() => {});
}
function chatBind(p) {
  if (ch) ch.es.close();
  const c = ch = { p, key: p.key, items: {}, first: 0, total: 0, session: null, st: {}, open: new Set(), sent: [] };
  if (chatAnswered.has(p.key)) { markAnswered(p.key, false); renderList(); }
  const C = byId('chat');
  if (chatW) C.style.width = chatW + 'px';
  C.innerHTML =
    // a conductor or lead chat gets the chat tabs of its group above its head (paintCkChats() fills them)
    (p.group || p.lead ? '<div class="ckchats" id="ckchats" role="group" aria-label="Chats of this group" hidden></div>' : '') +
    // the conductor chat gets the conductor bar under the tabs: state, switch, started plans and settings (paintCkChats() fills it)
    (p.group ? '<div class="ckcond" id="ckcond" hidden></div>' : '') +
    '<div class="chead"><b>Chat</b>' + (p.lead ? '<span class="ppill ppgroup" title="' + escA('The lead chat ' + p.slug + ' of ' + p.lead) + '">' + esc(p.lead + ' ' + p.slug) + '</span>'
      : p.group ? '<span class="ppill ppgroup" title="' + escA('The conductor of the group ' + p.group) + '">☑ ' + esc(p.group) + ' conductor</span>' : projPill(p.project)) +
      '<span class="dim cwho" id="cwho"></span><span class="cbase" id="cbase" hidden></span><span style="flex:1"></span>' +
      '<button id="crefresh" class="cicon" aria-label="Refresh chat" title="Refresh: connect to the chat again and load its messages again. The rest of the page stays.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>' +
      '<button id="cfork" class="cicon" aria-label="Fork" title="Fork: the next message goes on in a copy of this session. The session so far stays as it is.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="6" cy="5" r="2.2"/><circle cx="18" cy="5" r="2.2"/><circle cx="12" cy="19" r="2.2"/><path d="M6 7.2v1.8a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.2M12 12v4.8"/></svg></button></div>' +
    '<div class="ctabs" id="ctabs" role="group" aria-label="Sessions of this chat" hidden></div>' +
    '<div class="clog" id="clog" aria-live="polite"><div class="dim cmore" id="cmore"></div><div id="citems"></div>' +
      '<div id="clive"></div></div>' +
    '<div id="cwaits"></div>' +
    // the branch status sits right above the box, so its /merge-parent button is next to where you type
    '<div class="csyncl" id="csyncl" role="status" hidden><span class="ic" id="csyncic" aria-hidden="true"></span><span class="tx" id="csynctx"></span>' +
      '<button id="csync" hidden>/merge-parent</button></div>' +
    '<div class="cbox"><div id="cmenu" class="cmenu" role="listbox" hidden></div><div id="csel"></div><div id="cimgs" class="cimgs"></div>' +
      '<div class="cinw"><textarea id="cin" rows="3" aria-label="Message for the agent" placeholder="Ask or tell the agent what to do. / for skills and commands, @ for a file. Enter sends, Shift+Enter starts a new line."></textarea>' +
        '<button id="cgo" class="csend" aria-label="Send" title="Send (Enter)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div>' +
      '<div class="crow"><select id="cmode" aria-label="Permission mode" title="What the agent may do without asking (Shift+Tab switches)">' +
        CHAT_MODES.map(([v, l]) => '<option value="' + v + '"' + (v === chatMode ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
        '<select id="cmodel" aria-label="Model"><option value="">Model: default</option></select>' +
        '<span class="cctx" id="cctx" hidden></span><span class="cidle" id="cidle" hidden></span></div></div>';
  const inp = byId('cin');
  inp.value = chatDraft[p.key] || '';
  chatHistAt = -1;
  inp.addEventListener('input', () => { chatDraft[c.key] = inp.value; chatHistAt = -1; chatMenu(); });
  inp.addEventListener('click', chatMenu);
  inp.addEventListener('keydown', chatKey);
  // a pasted or dropped picture goes with the next message, as in the VS Code extension
  inp.addEventListener('paste', (e) => {
    const d = e.clipboardData, fs = [...(d ? d.files : [])].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    if (!d.types.includes('text/plain')) e.preventDefault();
    chatAddImgs(fs);
  });
  const box = inp.closest('.cbox');
  box.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  box.addEventListener('drop', (e) => {
    const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    e.preventDefault();
    chatAddImgs(fs);
  });
  paintImgs();
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) byId('cmenu').hidden = true; }, 150));
  // one button: Send, Queue while the agent works, and Stop while it works and the box is empty
  byId('cgo').addEventListener('click', () => {
    if (sendIsStop()) post('/api/chat/stop', { ...chatWho(c.p) });
    else chatSendMsg();
  });
  inp.addEventListener('input', paintSend);
  byId('csync').addEventListener('click', (e) => {
    const d = prData[c.key];
    if (!d || !d.baseRefName) return;
    e.target.disabled = true;
    chatSendMsg('/merge-parent ' + d.baseRefName);
  });
  paintSync();
  paintSend();
  byId('cfork').addEventListener('click', () => post('/api/chat/fork', { ...chatWho(c.p) }));
  // a new event stream and a fresh history load, for when the view stops updating; the draft and pictures stay
  byId('crefresh').addEventListener('click', () => { if (ch === c) chatBind(find(c.key) || c.p); });
  byId('ctabs').addEventListener('click', (e) => {
    // × on a copy tab closes it; its claude stops, so a working copy asks first
    const x = e.target.closest('.ctabx');
    if (x) {
      const working = x.closest('.ctab')?.querySelector('.ctabdot, .ctabask');
      if (!working || confirm('This copy is still working. Close it and stop its agent?')) post('/api/chat/close-tab', { ...chatWho(c.p), id: x.dataset.close });
      return;
    }
    const b = e.target.closest('.ctab');
    if (b && !b.disabled) post('/api/chat/switch', { ...chatWho(c.p), id: b.dataset.id });
  });
  byId('cmode').addEventListener('change', (e) => chatSetMode(e.target.value, chatModel));
  byId('cmodel').addEventListener('change', (e) => chatSetMode(chatMode, e.target.value));
  const L = byId('clog');
  L.addEventListener('click', async (e) => {
    const j = e.target.closest && e.target.closest('.cjump');
    if (j && j.dataset.bg) {
      e.preventDefault();
      j.disabled = true;
      j.textContent = 'Moving…';
      const r = await post('/api/chat/background', { ...chatWho(c.p), id: j.dataset.bg });
      if (r.ok) j.remove();
      else { j.disabled = false; j.textContent = 'Run in background'; }
      return;
    }
    if (j) { e.preventDefault(); return chatJump(find(c.key) || c.p, j.dataset.jump); }
    // a link to the PR of a local plan opens that plan; Cmd or Ctrl-click still opens GitHub
    const a = e.target.closest && e.target.closest('a[href]');
    const go = a && !e.metaKey && !e.ctrlKey && !e.shiftKey && keyOfPrLink(a.getAttribute('href'));
    if (go) { e.preventDefault(); keepTab(go); return openSession(go); }
    const b = e.target.closest && e.target.closest('.ccopy');
    if (!b) return;
    const it = b.dataset.copymsg != null ? c.items[+b.dataset.copymsg] : null;
    const ok = await copyText(it ? it.text : b.parentElement.querySelector('pre').textContent);
    b.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { b.textContent = 'Copy'; }, 1400);
  });
  L.addEventListener('scroll', () => { if (L.scrollTop < 150) chatLoad('old'); }, { passive: true });
  jumpToBottom(L);
  pinLastAsk(L);
  keepReadingPlace(L);
  // a tool line keeps its open state when the list repaints
  L.addEventListener('toggle', (e) => {
    const i = e.target.dataset && e.target.dataset.i;
    if (i != null) e.target.open ? c.open.add(+i) : c.open.delete(+i);
  }, true);
  paintSel();
  chatLoad('init');
  chatMetaLoad(p);
  c.es = new EventSource('/api/chat/events?' + chatQs(p));
  // after a reconnect (sleep, dashboard restart) the events of the gap are lost: load the end of the log again
  c.es.addEventListener('open', () => { if (c.opened && ch === c) chatLoad('new'); c.opened = true; });
  c.es.addEventListener('state', (e) => { if (ch === c) { chatState(JSON.parse(e.data)); localSoon(); } });
  c.es.addEventListener('history', () => { if (ch === c) { chatLoad('new'); localSoon(); } });
  c.es.addEventListener('delta', (e) => {
    if (ch !== c) return;
    const d = JSON.parse(e.data);
    c.st.partial = d.reset ? '' : (c.st.partial || '') + d.text;
    if (d.landing) c.st.landing = d.landing;
    paintLive();
  });
}
async function chatMetaLoad(p) {
  let m = chatMetas[chatMetaKey(p)];
  if (!m) {
    m = await fetch('/api/chat/meta?' + chatQs(p))
      .then((r) => r.json()).catch(() => null);
    if (m && m.ok) chatMetas[chatMetaKey(p)] = m;
  }
  const S = byId('cmodel');
  if (!m || !S || !ch || chatMetaKey(ch.p) !== chatMetaKey(p)) return;
  S.innerHTML = (m.models.length ? m.models : [{ value: '', name: 'Model: default' }]).map((x) =>
    '<option value="' + escA(x.value === 'default' ? '' : x.value) + '" title="' + escA(x.description || '') + '">' + esc(x.name) + '</option>').join('');
  S.value = chatModel;
  if (S.value !== chatModel) S.value = '';
  paintContext();
}
// the context meter beside the pickers. The window size comes from the session, or before its
// first answer from the probe of that folder; without either it shows only the count.
function paintContext() {
  const c = ch, E = byId('cctx');
  if (!c || !E) return;
  const x = c.st.context, max = (x && x.max) || (chatMetas[chatMetaKey(c.p)] || {}).contextMax || 0;
  E.hidden = !x;
  if (!x) return;
  const tok = (n) => n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n);
  const pct = max ? Math.round(x.used / max * 100) : null;
  E.className = 'cctx' + (pct >= 90 ? ' bad' : pct >= 70 ? ' warn' : '');
  E.title = 'Context used: ' + x.used.toLocaleString() + (max ? ' of ' + max.toLocaleString() : '') + ' tokens. Type /compact to replace the earlier conversation with a summary.';
  E.setAttribute('aria-label', E.title);
  E.innerHTML = pct == null ? esc(tok(x.used)) + ' used'
    : pct + '% of ' + esc(tok(max));
}
// the time since the session's last activity; past an hour the prompt cache has likely expired,
// so the next message reads the whole context again at full price
const CACHE_TTL_MS = 60 * 60 * 1000;
function paintIdle() {
  const c = ch, E = byId('cidle');
  if (!c || !E) return;
  const from = c.st.idleFrom;
  E.hidden = !from || !!c.st.busy;
  if (E.hidden) return;
  const ms = Math.max(0, Date.now() - from), m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const ago = d ? d + 'd ' + (h % 24) + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
  const cold = ms >= CACHE_TTL_MS;
  E.className = 'cidle' + (cold ? ' warn' : '');
  E.textContent = 'idle ' + ago;
  E.title = cold ? 'Prompt cache likely expired (idle ' + ago + '). The next message reads the whole context again.'
    : 'Last activity ' + ago + ' ago. The prompt cache usually lasts 1 hour.';
  E.setAttribute('aria-label', E.title);
}
setInterval(paintIdle, 30000);

/** Shows the date and time in the header, for example "Wed 9 Dec · 14:32". */
function paintHdClock() {
  const d = new Date();
  byId('hdclock').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) +
    ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
paintHdClock();
setInterval(paintHdClock, 10000);
// a stream can die without an error while the Mac sleeps: a tab that comes back loads the end of the log again
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ch) chatLoad('new'); });
// The status line above the chat box: is the PR's branch up to date with its base? It reads the plan row's
// prUpdate (the watcher's PR update: running, queued or stopped) and the PR's behindBy and mergeable. The
// /merge-parent button sends /merge-parent <base>: the agent merges the base in, fixes the conflicts, checks and pushes.
const syncLoading = new Set();
/**
 * Gives what the status line shows, or null when it is hidden. `u` is the plan row's prUpdate, `d` the loaded PR
 * (prData), `base` the PR's base branch. Returns { cls, ic, text, title, button }; cls 'live', 'warn' or 'bad'.
 */
function syncView(u, d, base) {
  const commits = (n) => n + ' commit' + (n > 1 ? 's' : '');
  if (u && u.state === 'running') return { cls: 'live', ic: '⟳', text: 'Updating from ' + base + '…',
    title: 'The dashboard merges ' + base + ' into this branch and pushes. No agent and no tokens.', button: false };
  if (u && u.state === 'queued') return { cls: 'live', ic: '⟳', text: 'Update from ' + base + ' queued' +
    (u.reason === 'busy' ? ' · waits until the run, the chat or a Push ends' : u.reason === 'held' ? ' · waits for another update' : ''),
    title: 'The dashboard merges ' + base + ' into this branch at its next check' + (u.at ? ' (queued ' + new Date(u.at).toLocaleString() + ')' : '') + '.',
    button: false };
  if (u && u.state === 'stopped') return { cls: 'bad', ic: '✕', text: 'The auto-update stopped: ' + (u.reason || 'it could not merge ' + base),
    title: (u.at ? 'Stopped ' + new Date(u.at).toLocaleString() + '. ' : '') + 'Click /merge-parent: the agent merges ' + base + ' in, fixes the conflicts, runs the checks and pushes.',
    button: true };
  if (!d || d.error || d.state !== 'OPEN') return null;
  const conflicts = d.mergeable === 'CONFLICTING', behind = d.behindBy > 0;
  if (!conflicts && !behind) return null;
  return { cls: conflicts ? 'bad' : 'warn', ic: conflicts ? '✕' : '!',
    text: 'Not up to date with ' + base + (behind ? ' · ' + commits(d.behindBy) + ' behind' : '') + (conflicts ? ' · conflicts' : ''),
    title: (behind ? base + ' has ' + commits(d.behindBy) + ' this branch does not have. ' : '') + (conflicts ? 'GitHub reports conflicts with ' + base + '. ' : '') +
      'Click /merge-parent: the agent merges ' + base + ' in, fixes the conflicts, runs the checks and pushes.',
    button: true };
}
function paintSync() {
  const L = byId('csyncl'), B = byId('csync'), K = byId('cbase');
  if (!L || !B || !ch) return;
  const p = find(ch.key), pr = p && p.pr, d = prData[ch.key];
  // the PR of the chat changed (a push, an update) or was never loaded: load it once, loadPr paints again
  if (pr && pr.number && pr.state === 'OPEN' && (!d || d.from !== JSON.stringify(pr)) && !syncLoading.has(ch.key)) {
    const key = ch.key;
    syncLoading.add(key);
    loadPr(p).catch(() => {}).finally(() => syncLoading.delete(key));
  }
  const base = (d && d.baseRefName) || (pr && pr.base) || '';
  const v = pr && pr.state === 'OPEN' && base ? syncView(p.prUpdate, d, base) : null;
  L.hidden = !v;
  // up to date: no line, only a small check in the header
  K.hidden = !(pr && pr.state === 'OPEN' && base && !v && d && !d.error && d.state === 'OPEN');
  K.textContent = '✓ ' + base;
  K.title = 'Up to date with ' + base + ': no commits behind and no conflicts.';
  if (!v) return;
  L.className = 'csyncl ' + v.cls;
  byId('csyncic').textContent = v.ic;
  byId('csynctx').textContent = v.text;
  L.title = v.title;
  B.hidden = !v.button;
  B.disabled = false;
  B.title = 'Sends /merge-parent ' + base + ' to this chat: the agent merges it in, fixes the conflicts, runs the checks and pushes.';
}
/** True when the one button of the box stops the agent: it works and the box has no text and no image. */
function sendIsStop() {
  const inp = byId('cin');
  return !!(ch && ch.st.busy && inp && !inp.value.trim() && !(chatImgs[ch.key] || []).length);
}
// the button inside the box: ↑ Send, ↑ Queue while the agent works, ■ Stop while it works and the box is empty
function paintSend() {
  const B = byId('cgo');
  if (!B || !ch) return;
  const stop = sendIsStop(), inp = byId('cin');
  const empty = !inp.value.trim() && !(chatImgs[ch.key] || []).length;
  const label = stop ? 'Stop' : ch.st.busy ? 'Queue' : 'Send';
  if (B.dataset.mode !== label) {
    B.dataset.mode = label;
    B.innerHTML = stop ? '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  }
  B.className = 'csend' + (stop ? ' stop' : '');
  B.setAttribute('aria-label', label);
  B.title = stop ? 'Stop the agent' : ch.st.busy ? 'Queue: the agent reads it when it finishes this step (Enter)' : 'Send (Enter)';
  B.disabled = !stop && empty;
}
function chatSetMode(mode, model) {
  chatMode = mode; chatModel = model;
  try { localStorage.setItem('dash-chat-mode', mode); localStorage.setItem('dash-chat-model', model); } catch {}
  byId('cmode').value = mode;
  if (ch) post('/api/chat/mode', { ...chatWho(ch.p), mode, model: model || 'default' });
}
// 'init': the last page; 'old': the page before the first item shown; 'new': what changed at the end
async function chatLoad(how) {
  const c = ch;
  if (!c || (how === 'old' && (c.loadingOld || c.first <= 0))) return;
  // one reload of the end at a time: an older answer landing last would undo a newer one
  if (how !== 'old') {
    if (c.loading) { c.again = c.again === 'init' || how === 'init' ? 'init' : 'new'; return; }
    c.loading = true;
    try { await chatLoadEnd(c, how); } finally { c.loading = false; }
    if (ch === c && c.again) { const next = c.again; c.again = null; chatLoad(next); }
    return;
  }
  return chatLoadEnd(c, how);
}
async function chatLoadEnd(c, how) {
  let q = '';
  const was = { first: c.first, session: c.session };
  if (how === 'old') { c.loadingOld = true; q = '&before=' + c.first; }
  if (how === 'new' && c.session) {
    // from the first tool call still waiting for its result, else from the end
    let from = c.total;
    for (let i = Math.max(c.first, c.total - 300); i < c.total; i++)
      if (c.items[i] && c.items[i].k === 'tool' && !c.items[i].done) { from = i; break; }
    // a slash command's selection is written after the command, and the server puts it on the command's bubble
    let y = c.total - 1;
    while (y >= c.first && c.items[y] && c.items[y].k === 'note') y--;
    if (y >= c.first && c.items[y] && c.items[y].k === 'you' && !(c.items[y].sel || []).length
      && c.items[y].text.startsWith('/')) from = Math.min(from, y);
    q = '&from=' + from;
  }
  const r = await fetch('/api/chat/history?' + chatQs(c.p) + q)
    .then((x) => x.json()).catch(() => null);
  if (how === 'old') c.loadingOld = false;
  if (ch !== c || !r) return;
  if (how !== 'init' && r.session !== c.session) { if (how === 'old') chatLoad('init'); else c.again = 'init'; return; }
  if (how === 'old' && (c.first !== was.first || c.session !== was.session)) return;   // the list was redrawn meanwhile
  c.landed = Math.max(c.landed || 0, r.landed || 0);
  const L = byId('clog'), box = byId('citems');
  const atEnd = L.scrollHeight - L.scrollTop - L.clientHeight < 80;
  const html = (list) => list.map((it) => { c.items[it.i] = it; return chatItemHtml(it, c); }).join('');
  if (how === 'init') {
    c.session = r.session; c.items = {}; c.first = r.first; c.total = r.total;
    box.innerHTML = html(r.items);
    L.scrollTop = L.scrollHeight;
  } else if (how === 'old') {
    const h = L.scrollHeight;
    c.first = r.first;
    box.insertAdjacentHTML('afterbegin', html(r.items));
    L.scrollTop += L.scrollHeight - h;
  } else {
    box.querySelector('.askempty')?.remove();
    [...box.children].forEach((el) => { if (+el.dataset.i >= r.first) el.remove(); });
    for (let i = r.first; i < c.total; i++) delete c.items[i];
    box.insertAdjacentHTML('beforeend', html(r.items));
    c.total = r.total;
    if (atEnd) L.scrollTop = L.scrollHeight;
  }
  box.querySelectorAll('.amsg.agent pre:not([data-cp])').forEach((pre) => {
    pre.dataset.cp = '1';
    const w = document.createElement('div');
    w.className = 'cpre';
    pre.replaceWith(w);
    w.append(pre);
    w.insertAdjacentHTML('beforeend', '<button class="ccopy" data-copycode="1" title="Copy this block">Copy</button>');
  });
  byId('cmore').textContent = c.first > 0 ? 'Scroll up for earlier messages' : '';
  if (!c.total) box.innerHTML = '<div class="dim askempty">No messages in this session yet.</div>';
  // a sent message leaves the live area once the session log has it; when the agent is idle, it has read them all
  const said = Object.values(c.items).filter((it) => it.k === 'you');
  c.sent = c.sent.filter((s) => !(s.ok && !c.st.busy) && !said.some((it) => sentLanded(s, it)));
  paintLive();
}
// True when the log message `it` is the sent message `s`. The spaces are compared loosely: the log
// writes "/cmd\n\nargs" as "/cmd args", so an exact compare kept the bubble at the bottom for good.
function sentLanded(s, it) {
  const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return it.i >= s.from && flat(it.text) === flat(s.text);
}
// Give the HTML of the chat's session tabs: one button per tab, the open one (`on`) pressed.
// Gives '' when there is one tab and it is open, so the row stays hidden. `busy` disables every tab.
// A tab whose claude works (`t.working`) gets a dot, one that asks for a permission (`t.asks`) a "?",
// and with two or more working tabs the row ends with their count. A copy tab gets a × that closes it.
function chatTabsHtml(tabs, on, busy, runWord = 'run') {
  if (tabs.length < 2 && tabs.some((t) => t.id === on)) return '';
  const working = tabs.filter((t) => t.working).length;
  return tabs.map((t) => {
    const id = String(t.id), open = id === on;
    const state = t.asks ? '\nAsks for a permission: open this tab to answer.' : t.working ? '\nThe agent works in this tab.' : '';
    const title = 'Session ' + id + (t.last ? '\nLast message: ' + String(t.last) : '') + (t.at ? '\nLast change: ' + new Date(t.at).toLocaleString() : '') + state;
    const mark = t.asks ? '<span class="ctabask" aria-label="asks">?</span> ' : t.working ? '<span class="ctabdot" aria-label="working">●</span> ' : '';
    return '<button class="ctab' + (open ? ' on' : '') + '" data-id="' + escA(id) + '" aria-pressed="' + open + '"' + (busy ? ' disabled' : '') +
      ' title="' + escA(title) + '">' + mark + esc((t.kind === 'run' ? runWord + ' ' : 'copy ') + id.slice(0, 8)) +
      (t.kind === 'copy' && !busy ? ' <span class="ctabx" data-close="' + escA(id) + '" role="button" aria-label="Close this copy" title="Close this copy">×</span>' : '') + '</button>';
  }).join('') + (working > 1 ? '<span class="ctabsn">' + working + ' working</span>' : '');
}
// Tell if two paints of the tab row differ only in their tooltips (title), so the buttons can stay.
function tabsTitlesOnly(was, now) {
  const noTitles = (h) => String(h || '').replace(/ title="[^"]*"/g, '');
  return !!was && was !== now && noTitles(was) === noTitles(now);
}
const chatTime = (at) => at ? new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
// the hover time of an answer, a tool or a note: seconds, and the day only when it is not today
const clock = (at) => {
  const d = new Date(at), today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString([], { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const took = (ms) => ms < 60000 ? Math.floor(ms / 1000) + 's' : ms < 3600000 ? Math.floor(ms / 60000) + 'm ' + Math.floor(ms % 60000 / 1000) + 's'
  : Math.floor(ms / 3600000) + 'h ' + Math.floor(ms % 3600000 / 60000) + 'm';
/** Gives the running time since `since` (an ISO time) as "2h 05m" or "46m", or '' when the start is not known. */
function runningFor(since) {
  const t = Date.parse(since);
  if (!t) return '';
  return minutesText((Date.now() - t) / 60000);
}
/** Gives `m` minutes as "2h 05m" or "46m" (whole minutes, rounded down). */
function minutesText(m) {
  m = Math.max(0, Math.floor(m));
  return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
}
/** Gives the GitHub address of the ticket `t` ({ repo, number }) of a plan of the project with the issues address
 *  `issuesUrl` (".../issues/"), or '' when it is not known. */
function ticketUrl(t, issuesUrl) {
  if (t.repo) return 'https://github.com/' + t.repo + '/issues/' + t.number;
  return issuesUrl ? issuesUrl + t.number : '';
}
// the strip draws again only when the state changes, so the running times of its live rows count on here
setInterval(() => document.querySelectorAll('#runstrip .rtime[data-since]').forEach((el) => {
  const txt = runningFor(el.dataset.since);
  if (txt && el.textContent !== txt) el.textContent = txt;
}), 20000);
const atTitle = (it) => !it.at ? '' : ' title="' + escA(it.end && it.end !== it.at
  ? 'Started ' + clock(it.at) + ', finished ' + clock(it.end) + ' (' + took(new Date(it.end) - new Date(it.at)) + ')' : clock(it.at)) + '"';
// a click on the chip opens the text that went with the message
const selChip = (label, text) => text
  ? '<button type="button" class="cchip cview" data-seltext="' + escA(text) + '" title="Show the text that went with this message">⧉ ' + esc(label) + '</button>'
  : '<span class="cchip">⧉ ' + esc(label) + '</span>';
/**
 * Gives the mdState.issues value of the chat `p`: its own issues address, the issues address of a lead chat's project,
 * or for a conductor chat (`p.group`) a function that finds the repo of a bare #123. The conductor writes about several
 * repos ("Web #1035 and #1027. Api #336"): the number goes to the repo whose project name or short tag comes last before
 * it in the same text; with no name, to the one repo of the group, or to the one local PR with that number; else no link.
 */
/**
 * Gives one `{ sp, re }` per name of each repo of `repos`: its project name, its short tag and the last part of its name
 * ("web" of acme-solver-web; only when no other repo of `group` ends the same way). `re` finds the name as a whole word,
 * followed by `after` (a regex source). Example: `repoNames([web], group, '')` finds "Web" in "Web #1035".
 */
function repoNames(repos, group, after) {
  const tail = (nm) => nm.split('-').pop().toLowerCase();
  return repos.flatMap((x) => [...new Set([x.name, projLook(x.name).short,
    group.filter((o) => tail(o.name) === tail(x.name)).length === 1 ? tail(x.name) : ''].filter(Boolean).map((nm) => nm.toLowerCase()))]
    .map((nm) => ({ sp: x, re: new RegExp('(^|[^\\w-])' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])' + after, after ? '' : 'g') })));
}
/**
 * Gives the mdState.issues value of a plan of the project `project` with the issues address `own`. A plan can name a
 * ticket of a sibling repo of its group ("web #516" in a plan of the api repo): a bare #123 goes to the sibling repo whose
 * project name, short tag or last name part stands directly before it (only spaces or a colon between), else to `own`. A project with
 * no sibling repo gives `own` as it is.
 */
function planIssues(project, own) {
  const sp = state.find((x) => x.name === project);
  const sibs = sp && sp.group ? state.filter((x) => x.group === sp.group && x.name !== project && x.issuesUrl) : [];
  if (!sibs.length) return own || '';
  const names = repoNames(sibs, state.filter((x) => x.group === sp.group), '[\\s:]*$');
  return (n, before) => {
    const text = before.replace(/<[^>]*>/g, ' ').toLowerCase();
    const hit = names.find(({ re }) => re.test(text));
    return hit ? hit.sp.issuesUrl + n : own ? own + n : '';
  };
}
function chatIssues(p) {
  if (!p) return '';
  if (p.issuesUrl) return p.project ? planIssues(p.project, p.issuesUrl) : p.issuesUrl;
  if (p.lead) return planIssues(p.lead, (state.find((sp) => sp.name === p.lead) || {}).issuesUrl || '');
  if (!p.group) return '';
  const repos = state.filter((sp) => sp.group === p.group && sp.issuesUrl);
  if (!repos.length) return '';
  const names = repoNames(repos, repos, '');
  return (n, before) => {
    const text = before.replace(/<[^>]*>/g, ' ').toLowerCase();
    let best = null, at = -1;
    for (const { sp, re } of names) for (const m of text.matchAll(re)) if (m.index > at) { at = m.index; best = sp; }
    if (best) return best.issuesUrl + n;
    if (repos.length === 1) return repos[0].issuesUrl + n;
    const prs = new Set([...plans, ...wts].filter((x) => x.pr && +x.pr.number === n && repos.some((sp) => sp.name === x.project))
      .map((x) => x.pr.url));
    return prs.size === 1 ? [...prs][0] : '';
  };
}
function chatItemHtml(it, c) {
  const keep = mdState.issues; mdState.issues = chatIssues(c && c.p);
  try { return chatItemBody(it, c); } finally { mdState.issues = keep; }
}
function chatItemBody(it, c) {
  const open = c.open.has(it.i) ? ' open' : '';
  if (it.k === 'you') return '<div class="cyou" data-i="' + it.i + '">' + (it.at ? '<div class="ctime">' + esc(chatTime(it.at)) + '</div>' : '') +
    (isEventMsg(c.p, it.text) ? '<div class="amsg you event" title="Sent by the dashboard, not by you"><span class="evtag">event</span>' : '<div class="amsg you">') + (it.sel || []).map((s, n) => selChip(s, (it.selText || [])[n])).join('') +
    (it.urls && it.urls.length ? '<div class="cimgs">' + it.urls.map((u) => '<span class="cimg"><img src="' + escA(u) + '" alt="Pasted image"></span>').join('') + '</div>'
      : it.img ? '<div class="cimgs">' + Array.from({ length: it.imgs }, (_, n) => '<span class="cimg"><img loading="lazy" src="/api/chat/image?' +
        chatQs(c.p) + '&uuid=' + it.img + '&n=' + n + '" alt="Pasted image ' + (n + 1) + '"></span>').join('') + '</div>'
      : it.imgs ? '<span class="cchip">🖼 ' + (it.imgs === 1 ? 'image' : it.imgs + ' images') + '</span>' : '') +
    (it.text ? (/^\/[\w:-]+/.test(it.text) ? '<code>' + esc(it.text.split(' ')[0]) + '</code> ' + esc(it.text.split(' ').slice(1).join(' ')) : esc(it.text)) : '') + '</div></div>';
  if (it.k === 'agent') return '<div class="amsg agent mdc" data-i="' + it.i + '">' + md(it.text) +
    (it.at ? '<span class="cat">' + esc(clock(it.at)) + '</span>' : '') + '<button class="ccopy cmsg" data-copymsg="' + it.i + '" title="Copy the whole answer as Markdown">Copy</button></div>';
  if (it.k === 'think') return '<details class="cnote" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>Thinking</summary><div class="mdc">' + md(it.text) + '</div></details>';
  if (it.k === 'tool') return '<details class="ctool' + (it.err ? ' err' : '') + '" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + (it.sub ? '<i class="dim">subagent</i> ' : '') + '<b>' + esc(it.name) + '</b> ' +
    '<span>' + esc(it.sum) + '</span>' + (it.done ? '' : ' <i class="dim">running…</i>') +
    // a running shell or agent of the main agent can go on in the background, as Ctrl+B does in the terminal
    (!it.done && !it.sub && it.id && /^(Bash|Agent|Task)$/.test(it.name) && c.st && c.st.busy
      ? '<button class="cjump cbg" data-bg="' + escA(it.id) + '" title="Let this go on in the background, so the agent can continue">Run in background</button>' : '') +
    (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(it.name) && it.sum && it.sum[0] !== '/' && (c.p.pr || localOnly(c.p))
      ? '<button class="cjump" data-jump="' + escA(it.sum) + '" title="Open this file in Files changed">view in diff</button>' : '') + '</summary>' +
    (it.input ? '<pre>' + esc(it.input) + '</pre>' : '') + (it.out ? '<pre class="out">' + esc(it.out) + '</pre>' : '') + '</details>' +
    // a picture the tool gave back shows under its row, also when the row is closed
    (it.img && it.imgTool ? '<div class="cimgs ctimgs">' + Array.from({ length: it.imgs }, (_, n) => '<span class="cimg"><img loading="lazy" src="/api/chat/image?' +
      chatQs(c.p) + '&uuid=' + it.img + '&tool=' + encodeURIComponent(it.imgTool) + '&n=' + n +
      '" alt="' + escA(it.sum || 'Tool image') + '"></span>').join('') + '</div>' : '');
  if (it.report) return '<details class="cnote report" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + esc(it.text) + '</summary><div class="mdc">' + md(it.body) + '</div></details>';
  const err = it.err ? ' err' : '';
  return it.body ? '<details class="cnote' + err + '" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + esc(it.text) + '</summary><pre>' + esc(it.body) + '</pre></details>'
    : '<div class="cnote' + err + '" data-i="' + it.i + '"' + atTitle(it) + '>' + esc(it.text) + '</div>';
}
function chatState(st) {
  const c = ch, was = c.st;
  c.st = st;
  const short = (id) => String(id || '').slice(0, 8);
  // the first 8 characters of the session id tell the chats apart; the full id is in the tooltip
  byId('cwho').textContent = (st.live ? '● ' : '') + (st.session ? short(st.session) : '') +
    (st.startedAt ? ' · started ' + chatTime(st.startedAt) : '') +
    (st.fork ? ' · next message: a copy' : st.current && st.current.copy ? ' · copy of ' + short(st.current.base) : '');
  byId('cwho').title = 'Session ' + (st.session || 'not started yet') + '. ' +
    (st.startedAt ? 'Started ' + new Date(st.startedAt).toLocaleString() + '. ' : '') +
    (st.live ? 'The session is open. It closes after 15 minutes without a message.' : 'The next message opens the session.');
  // a plan chat's tabs stay open while its agent works: the working claude goes on in its own tab.
  // A conductor or a lead chat has one claude, so its tabs wait for the turn.
  const tabs = st.tabs || [], tabsHtml = chatTabsHtml(tabs, st.current ? st.current.id : st.latest, !!st.busy && chatNoPlan(c.p),
    // a conductor or a lead chat has no runs: its newest own session is its main tab
    chatNoPlan(c.p) ? 'session' : 'run');
  // paint the tabs only when they change: a new row on each state event drops the focus and the open tooltip.
  // During a turn only the open tab's tooltip changes (its last change time): then only the titles change.
  const T = byId('ctabs');
  if (T.dataset.html !== tabsHtml) {
    if (tabsTitlesOnly(T.dataset.html, tabsHtml)) {
      const fresh = document.createElement('div');
      fresh.innerHTML = tabsHtml;
      fresh.querySelectorAll('.ctab').forEach((b, i) => { const old = T.children[i]; if (old && old.title !== b.title) old.title = b.title; });
    } else T.innerHTML = tabsHtml;
    T.dataset.html = tabsHtml;
  }
  T.hidden = !tabsHtml;
  byId('cfork').disabled = !!st.fork;
  paintSend();
  if (st.mode && st.mode !== chatMode) { chatMode = st.mode; byId('cmode').value = st.mode; }
  if (st.session !== c.session && c.session != null) chatLoad('init');
  else if (was.busy && !st.busy) chatLoad('new');
  paintLive();
  paintContext();
  paintIdle();
  paintWaits(st.waits || []);
  if (c.p) { const p = find(c.key); if (p) p.chatWaits = (st.waits || []).length; }
}
function paintLive() {
  const c = ch, st = c.st, V = byId('clive');
  if (!V) return;
  const L = byId('clog'), atEnd = L.scrollHeight - L.scrollTop - L.clientHeight < 80;
  const sentHtml = (list) => list.map((s) => chatItemHtml({ k: 'you', i: '', text: s.text, sel: s.sel, selText: s.selText, urls: s.urls }, c)
    .replace('>', '><div class="ctime">' + (!s.ok ? 'sending…' : s.queued ? 'queued: the agent reads it after this step' : 'sent') + '</div>')).join('');
  // the answer being written comes after a message sent to an idle agent, and before one that waits in the queue
  const cut = c.sent.findLastIndex((s) => !s.queued) + 1;
  const keep = mdState.issues; mdState.issues = chatIssues(c.p);
  try {
  V.innerHTML = sentHtml(c.sent.slice(0, cut)) +
    (st.landing || []).filter((l) => l.id > (c.landed || 0)).map((l) => '<div class="amsg agent mdc live">' + md(l.text) + '</div>').join('') +
    (st.partial ? '<div class="amsg agent mdc live">' + mdLive(st.partial) + '</div>' : '') +
    sentHtml(c.sent.slice(cut)) +
    (st.busy && !(st.waits || []).length ? '<div class="aend cwork">working…</div>'
      // the turn ended, but a background agent or shell still runs: its end starts the next turn by itself
      : !st.busy && st.bg ? '<div class="aend cwork">waiting for ' + (st.bg === 1 ? 'a background task' : st.bg + ' background tasks') + '…</div>' : '') +
    (st.error ? '<div class="aend bad">' + esc(st.error) + '</div>' : '') +
    (!st.busy && st.last && !st.last.ok ? '<div class="aend bad">' + (st.last.subtype === 'error_during_execution' ? 'Stopped'
      : esc(st.last.subtype || 'Stopped')) + '</div>' : '');
  } finally { mdState.issues = keep; }
  if (atEnd) L.scrollTop = L.scrollHeight;
}
function paintWaits(waits) {
  const W = byId('cwaits'), c = ch;
  const sig = waits.map((w) => w.id).join();
  if (W.dataset.sig === sig) return;
  W.dataset.sig = sig;
  const keep = mdState.issues; mdState.issues = chatIssues(c && c.p);
  try {
  W.innerHTML = waits.map((w) => w.ask ? askHtml(w) : '<div class="cwait" data-w="' + escA(w.id) + '">' +
    (w.plan ? '<b>The agent has a plan and asks to start:</b><div class="mdc cplan">' + md(w.detail) + '</div>'
      : '<b>Allow ' + esc(w.tool) + '?</b>' + (w.description ? '<div class="dim">' + esc(w.description) + '</div>' : '') +
        (w.what && !(w.description && w.what.endsWith(w.description)) ? '<code>' + esc(w.what) + '</code>' : '') + (w.detail ? '<pre>' + esc(w.detail) + '</pre>' : '')) +
    '<div class="crow"><button class="primary" data-a="1">' + (w.plan ? 'Approve the plan' : 'Allow') + '</button>' +
      (w.always && !w.plan ? '<button data-a="2" title="Allow this command for the rest of this chat">Allow for this chat</button>' : '') +
      (w.edits && !w.plan ? '<button data-a="3" title="The agent edits files in this folder without asking until the chat closes. The mode picker shows Edit automatically.">Allow all edits in this chat</button>' : '') +
      '<button data-a="0">' + (w.plan ? 'Keep planning' : 'Deny') + '</button>' +
      '<span class="dim">' + (w.plan ? '' : 'To say what to do instead, type it below and click Deny.') + '</span></div></div>').join('');
  } finally { mdState.issues = keep; }
  W.querySelectorAll('.cask').forEach((Q) => {
    const multi = Q.dataset.multi === '1', other = Q.querySelector('.cother');
    Q.querySelectorAll('.copt').forEach((o) => o.addEventListener('click', () => {
      if (!multi) { Q.querySelectorAll('.copt').forEach((x) => x !== o && x.classList.remove('on')); other.value = ''; }
      o.classList.toggle('on');
      askReady(Q.closest('[data-w]'));
    }));
    other.addEventListener('input', () => {
      if (!multi && other.value.trim()) Q.querySelectorAll('.copt').forEach((x) => x.classList.remove('on'));
      askReady(Q.closest('[data-w]'));
    });
  });
  W.querySelectorAll('[data-w]').forEach((card) => { if (card.querySelector('.cask')) askReady(card); });
  W.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    const id = b.closest('[data-w]').dataset.w, a = +b.dataset.a, inp = byId('cin');
    if (a === 4) {
      const card = b.closest('[data-w]');
      if (stopIfNotReady(b, card.querySelector('.whyoff'), askOpen(card))) return;
      W.querySelectorAll('button').forEach((x) => (x.disabled = true));
      post('/api/chat/answer', { ...chatWho(c.p), id, allow: true, answers: askAnswers(b.closest('[data-w]')) })
        .then((r) => { if (!r.ok) { W.dataset.sig = ''; paintWaits(waits); } });
      return;
    }
    const message = a === 0 && inp.value.trim() ? inp.value.trim() : undefined;
    if (message) { inp.value = ''; delete chatDraft[c.key]; }
    W.querySelectorAll('button').forEach((x) => (x.disabled = true));
    post('/api/chat/answer', { ...chatWho(c.p), id, allow: a > 0, always: a === 2, edits: a === 3, message });
  }));
  if (waits.length) byId('clog').scrollTop = byId('clog').scrollHeight;
}
// AskUserQuestion: each question with its options as buttons (one or several, as the agent
// allows) and a box for an answer of your own. Send answers is ready when every question has one.
function askHtml(w) {
  return '<div class="cwait" data-w="' + escA(w.id) + '"><b>The agent asks you' + (w.ask.length > 1 ? ' ' + w.ask.length + ' questions' : '') + ':</b>' +
    w.ask.map((q) => '<div class="cask" data-q="' + escA(q.question) + '" data-multi="' + (q.multi ? 1 : 0) + '">' +
      '<div>' + (q.header ? '<span class="chip">' + esc(q.header) + '</span> ' : '') + esc(q.question) +
        (q.multi ? ' <span class="dim">(pick one or more)</span>' : '') + '</div>' +
      q.options.map((o) => '<button class="copt" data-o="' + escA(o.label) + '"><b>' + esc(o.label) + '</b>' +
        (o.description ? '<span class="dim">' + esc(o.description) + '</span>' : '') + '</button>').join('') +
      '<input class="cother" placeholder="Other: type your own answer">' +
    '</div>').join('') +
    '<div class="crow"><button class="primary" data-a="4">Send answers</button><button data-a="0">Deny</button>' +
      '<span class="dim">To stop and say something else, type it below and click Deny.</span>' +
      '<div class="whyoff" role="status" hidden></div></div></div>';
}
function askAnswers(card) {
  const out = {};
  card.querySelectorAll('.cask').forEach((Q) => {
    const picked = [...Q.querySelectorAll('.copt.on')].map((o) => o.dataset.o), own = Q.querySelector('.cother').value.trim();
    if (own) picked.push(own);
    if (picked.length) out[Q.dataset.q] = picked.join(', ');
  });
  return out;
}
/** Gives the first question of the card that has no answer yet, or null. */
function askOpen(card) {
  const got = askAnswers(card);
  return [...card.querySelectorAll('.cask')].find((Q) => !Object.hasOwn(got, Q.dataset.q)) || null;
}
function askReady(card) {
  const b = card.querySelector('[data-a="4"]'), n = card.querySelectorAll('.cask').length;
  setReady(b, askOpen(card) ? (n > 1 ? 'Answer every question first: pick an option or type your own answer.' : 'Pick an option or type your own answer first.') : '');
  clearHint(b, card.querySelector('.whyoff'));
}
// a command from a button goes as it is: the draft and the selected lines stay for the next message
async function chatSendMsg(command) {
  const c = ch, inp = byId('cin'), text = command || inp.value.trim();
  const imgs = command || !c ? [] : chatImgs[c.key] || [];
  if (!c || (!text && !imgs.length)) return;
  byId('cmenu').hidden = true;
  // a conductor chat takes no selected lines: it has no plan file and no worktree (D10)
  const s = command || chatNoPlan(c.p) ? null : chatSel;
  // shown at once; the session log has it only when the agent reads it
  const mine = { text, from: c.total, queued: !!c.st.busy,
    sel: s ? [(s.file ? s.file.slice(s.file.lastIndexOf('/') + 1) : 'selected text') +
      (s.start ? ':' + s.start + (s.end > s.start ? '-' + s.end : '') : '') + (s.side === 'old' ? ' (before)' : '')] : [],
    selText: s ? [s.text] : [], urls: imgs.map((x) => x.url) };
  c.sent.push(mine);
  paintLive();
  byId('clog').scrollTop = byId('clog').scrollHeight;
  const r = await post('/api/chat/send', { ...chatWho(c.p), text, mode: chatMode, model: chatModel || 'default',
    selection: s ? { file: s.file, side: s.side, start: s.start, end: s.end, text: s.text } : null,
    images: imgs.map((x) => ({ media_type: x.media_type, data: x.data })) });
  if (!r.ok) c.sent = c.sent.filter((x) => x !== mine);
  else { mine.ok = true; keepTab(c.key); }   // a message in a preview tab keeps it
  if (ch === c) paintLive();
  if (!r.ok || ch !== c) return;
  if (!command) {
    if (text) chatHistPush(c.key, text);
    inp.value = ''; delete chatDraft[c.key];
    delete chatImgs[c.key];
    if (ch === c) paintImgs();
    setChatSel(null);
  }
  c.st.partial = ''; c.st.busy = true; c.st.error = '';
  paintLive();
  paintIdle();
  paintSend();
}
// --- the / and @ menu above the box ---
let chatMenuItems = [], chatMenuAt = 0, chatMenuPick = 0;
function chatMenu() {
  const inp = byId('cin'), M = byId('cmenu');
  const before = inp.value.slice(0, inp.selectionStart);
  const meta = chatMetas[chatMetaKey(ch.p)] || { commands: [] };
  let m;
  chatMenuItems = [];
  // a / at the start of any line or after a space, so a skill can be named on a later line too
  if ((m = /(^|\s)\/([^\s]*)$/.exec(before))) {
    const f = m[2].toLowerCase();
    chatMenuItems = meta.commands.filter((x) => x.name.toLowerCase().includes(f))
      .sort((a, b) => (b.name.toLowerCase().startsWith(f) - a.name.toLowerCase().startsWith(f)))
      .slice(0, 60).map((x) => ({ ins: '/' + x.name + ' ', label: '/' + x.name, hint: x.hint, desc: x.description }));
    chatMenuAt = before.length - m[2].length - 1;
  } else if ((m = /(^|\s)@([^\s]*)$/.exec(before))) {
    const f = m[2].toLowerCase(), df = prDiff[ch.key];
    chatMenuItems = ((df && df.files) || []).map((x) => x.path).filter((x) => x.toLowerCase().includes(f))
      .slice(0, 60).map((x) => ({ ins: '@' + x + ' ', label: x.slice(x.lastIndexOf('/') + 1), desc: x }));
    chatMenuAt = before.length - m[2].length - 1;
  }
  if (!chatMenuItems.length) { M.hidden = true; return; }
  chatMenuPick = Math.min(chatMenuPick, chatMenuItems.length - 1);
  M.innerHTML = chatMenuItems.map((x, n) => '<div class="cmi' + (n === chatMenuPick ? ' on' : '') + '" role="option" data-n="' + n + '">' +
    '<b>' + esc(x.label) + '</b>' + (x.hint ? ' <span class="dim">' + esc(x.hint) + '</span>' : '') +
    (x.desc ? '<div class="dim">' + esc(x.desc) + '</div>' : '') + '</div>').join('');
  M.hidden = false;
  M.querySelectorAll('[data-n]').forEach((el) => el.addEventListener('mousedown', (e) => { e.preventDefault(); chatMenuUse(+el.dataset.n); }));
  const on = M.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}
function chatMenuUse(n) {
  const inp = byId('cin'), x = chatMenuItems[n];
  if (!x) return;
  const pos = inp.selectionStart;
  inp.value = inp.value.slice(0, chatMenuAt) + x.ins + inp.value.slice(pos).replace(/^\S*\s?/, '');
  const at = chatMenuAt + x.ins.length;
  inp.setSelectionRange(at, at);
  chatDraft[ch.key] = inp.value;
  chatMenuPick = 0;
  byId('cmenu').hidden = true;
  inp.focus();
}
/** Tells if the caret at position `at` of a textarea is on its first or its last screen line (wrapped lines count). It copies the text into a hidden box of the same width and font and compares the tops of marks. */
function chatCaretRow(inp, at) {
  const cs = getComputedStyle(inp), d = document.createElement('div');
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent', 'tabSize', 'wordBreak']) d.style[p] = cs[p];
  const w = inp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  Object.assign(d.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', boxSizing: 'content-box', padding: '0', border: '0', width: w + 'px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  const s = document.createElement('span'), c = document.createElement('span'), e = document.createElement('span');
  d.append(s, inp.value.slice(0, at), c, inp.value.slice(at), e);
  document.body.appendChild(d);
  const r = { first: c.offsetTop === s.offsetTop, last: c.offsetTop === e.offsetTop };
  d.remove();
  return r;
}
function chatKey(e) {
  const M = byId('cmenu');
  if (!M.hidden && chatMenuItems.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      chatMenuPick = (chatMenuPick + (e.key === 'ArrowDown' ? 1 : -1) + chatMenuItems.length) % chatMenuItems.length;
      return chatMenu();
    }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); return chatMenuUse(chatMenuPick); }
    if (e.key === 'Escape') { e.preventDefault(); M.hidden = true; return; }
  }
  if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault();
    const i = CHAT_MODES.findIndex(([v]) => v === chatMode);
    return chatSetMode(CHAT_MODES[(i + 1) % CHAT_MODES.length][0], chatModel);
  }
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
    const inp = e.target, v = inp.value, a = inp.selectionStart, b = inp.selectionEnd, nl = String.fromCharCode(10);
    const up = e.key === 'ArrowUp';
    // only on the first line (up) or the last line (down), so the arrows still move inside a long message
    if (a !== b || (up ? v.lastIndexOf(nl, a - 1) !== -1 : v.indexOf(nl, b) !== -1)) return;
    const row = chatCaretRow(inp, a);   // a long line wraps: the caret can be on its 2nd screen line with no newline before it
    if (up ? !row.first : !row.last) return;
    if (up && chatHistAt === -1) {
      const said = Object.values(ch.items || {}).filter((it) => it.k === 'you' && it.text.trim())
        .sort((x, y) => x.i - y.i).map((it) => it.text.trim());
      chatHistList = [...(chatHist[ch.key] || []).filter((t) => !said.includes(t)), ...said]
        .filter((t, n, all) => t !== all[n - 1]);
    }
    if (up ? !chatHistList.length || chatHistAt === 0 : chatHistAt === -1) return;
    e.preventDefault();
    if (up && chatHistAt === -1) { chatHistDraft = v; chatHistAt = chatHistList.length; }
    chatHistAt += up ? -1 : 1;
    if (chatHistAt >= chatHistList.length) chatHistAt = -1;
    inp.value = chatHistAt === -1 ? chatHistDraft : chatHistList[chatHistAt];
    chatDraft[ch.key] = inp.value;
    const at = up ? 0 : inp.value.length;
    inp.setSelectionRange(at, at);
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); chatSendMsg(); }
}
// --- pasted images: scaled to at most 2000 px on the long side, so each stays under the API's 5 MB ---
async function chatImgLoad(file) {
  const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.onerror = () => r(''); f.readAsDataURL(file); });
  if (!url) return null;
  let type = file.type, out = url;
  if (type !== 'image/gif') {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { return null; }
    const big = Math.max(img.naturalWidth, img.naturalHeight), k = big > 2000 ? 2000 / big : 1;
    if (k < 1 || url.length > 5e6 || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) {
      const cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      out = cv.toDataURL('image/png'); type = 'image/png';
      if (out.length > 5e6) {
        g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        out = cv.toDataURL('image/jpeg', 0.85); type = 'image/jpeg';
      }
    }
  }
  if (out.length > 6.9e6) return null;
  return { media_type: type, data: out.slice(out.indexOf(',') + 1), url: out };
}
async function chatAddImgs(files) {
  const c = ch;
  if (!c) return;
  const got = (await Promise.all(files.map(chatImgLoad)));
  if (got.includes(null)) alert('⚠️ An image could not be read, or it is larger than 5 MB. It is not attached.');
  const list = chatImgs[c.key] = [...(chatImgs[c.key] || []), ...got.filter(Boolean)];
  if (list.length > 10) { list.length = 10; alert('⚠️ One message takes at most 10 images. The rest are not attached.'); }
  if (ch === c) paintImgs();
}
function paintImgs() {
  const S = byId('cimgs');
  if (!S || !ch) return;
  S.innerHTML = (chatImgs[ch.key] || []).map((x, n) => '<span class="cimg"><img src="' + escA(x.url) + '" alt="Pasted image ' + (n + 1) + '" title="Goes with the next message. Click to see it full size.">' +
    '<button data-imgx="' + n + '" aria-label="Do not send image ' + (n + 1) + '" title="Do not send this image">✕</button></span>').join('');
  S.querySelectorAll('[data-imgx]').forEach((b) => b.addEventListener('click', () => {
    chatImgs[ch.key].splice(+b.dataset.imgx, 1);
    paintImgs();
    byId('cin').focus();
  }));
  paintSend();
}
// --- selected lines: from VS Code's diff view, the table diff or the plan text ---
function setChatSel(s) { chatSel = s; paintSel(); }
function paintSel() {
  const S = byId('csel');
  if (!S) return;
  const s = chatSel;
  if (!s) { S.innerHTML = ''; return; }
  const name = s.file ? s.file.slice(s.file.lastIndexOf('/') + 1) : 'selected text';
  const n = s.start ? s.end - s.start + 1 : s.text.split('\n').length;
  S.innerHTML = '<span class="cchip csel cview" data-seltext="' + escA(s.text) + '" title="Goes with the next message. Click to see all of it.">⧉ <b>' + esc(name) +
    (s.start ? ':' + s.start + (s.end > s.start ? '-' + s.end : '') : '') + '</b>' + (s.side === 'old' ? ' (before)' : '') +
    '<span class="dim">' + n + ' line' + (n === 1 ? '' : 's') + ' selected</span>' +
    '<button id="cselx" aria-label="Do not send the selected lines" title="Do not send the selected lines">✕</button></span>';
  byId('cselx').addEventListener('click', (e) => { e.stopPropagation(); setChatSel(null); });
}
function chatPickFromEditor(e, side, file, s) {
  if (s.isEmpty()) { if (chatSel && chatSel.from === 'mono') setChatSel(null); return; }
  let end = s.endLineNumber;
  if (s.endColumn === 1 && end > s.startLineNumber) end--;
  setChatSel({ from: 'mono', file, side, start: s.startLineNumber, end, text: e.getModel().getValueInRange(s) });
}
document.addEventListener('mouseup', (e) => {
  // a conductor chat takes no selected lines (D10): no chip that the send then drops
  if (!ch || chatNoPlan(ch.p) || !e.target.closest || !e.target.closest('#detail') || e.target.closest('.monaco-editor')) return;
  setTimeout(() => {
    const s = window.getSelection(), t = s ? String(s) : '';
    if (!t.trim()) { if (chatSel && chatSel.from === 'dom') setChatSel(null); return; }
    const n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
    const inPlan = n && n.closest('#planmd'), inDiff = n && n.closest('.pdbody');
    setChatSel({ from: 'dom', side: inPlan ? 'plan' : inDiff ? 'new' : 'text',
      file: inPlan ? ch.p.file : inDiff ? prFile[ch.key] || '' : '', text: t.slice(0, 20000) });
  });
});
byId('csplit').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const bar = e.currentTarget;
  const move = (ev) => setChatWidth(window.innerWidth - ev.clientX);
  document.body.classList.add('dragging'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging'); bar.classList.remove('on');
    setChatWidth(chatW, true);
  }, { once: true });
});
byId('csplit').addEventListener('dblclick', () => setChatWidth(0, true));
byId('csplit').addEventListener('keydown', (e) => {
  if (!/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  setChatWidth(byId('chat').offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
});
// the side pane's width (logs, reports): dragged at its left edge and remembered, like the chat
/** Sets the width of the side pane to px (320 px to 90% of the window); 0 gives the default width. save: true remembers it in this browser. */
function setLogWidth(px, save) {
  const L = byId('logpane');
  const w = px ? Math.round(Math.max(320, Math.min(px, window.innerWidth * 0.9))) : 0;
  L.style.width = w ? w + 'px' : ''; L.style.minWidth = w ? '0' : '';
  if (save) try { w ? localStorage.setItem('dash-log-w', w) : localStorage.removeItem('dash-log-w'); } catch {}
}
try { setLogWidth(+localStorage.getItem('dash-log-w') || 0); } catch {}
byId('lsplit').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const bar = e.currentTarget;
  const move = (ev) => setLogWidth(window.innerWidth - ev.clientX);
  document.body.classList.add('dragging'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging'); bar.classList.remove('on');
    setLogWidth(byId('logpane').offsetWidth, true);
  }, { once: true });
});
byId('lsplit').addEventListener('dblclick', () => setLogWidth(0, true));
byId('lsplit').addEventListener('keydown', (e) => {
  if (!/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  setLogWidth(byId('logpane').offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
});
// the plan list's width: --asw on the root, so the header's Plan / Files slot follows it. Dragged and remembered.
function setSideWidth(px, save) {
  const R = document.documentElement.style;
  const w = px ? Math.round(Math.max(280, Math.min(px, window.innerWidth * 0.5))) : 0;
  if (w) R.setProperty('--asw', w + 'px'); else R.removeProperty('--asw');
  if (save) try { w ? localStorage.setItem('dash-side-w', w) : localStorage.removeItem('dash-side-w'); } catch {}
}
try { setSideWidth(+localStorage.getItem('dash-side-w') || 0); } catch {}
/** Makes the header's left group reach the plan list's right edge, so the Plan / Files switch starts in line with it.
 *  It measures the boxes, so any header padding works (the Mac app adds room for the window buttons). With no room,
 *  or with the plan list hidden, the group fits its content. Files changed hides the plan list too, but keeps its last
 *  right edge (alignHeaderSwitch.edge), so the switch stays at the same x when you switch between Plan and Files, also
 *  when the header padding changes there (full screen, zoom). */
function alignHeaderSwitch() {
  const hdl = document.querySelector('.mainhd .hdl'), side = document.querySelector('aside');
  if (!hdl || !side) return;
  if (!(document.body && document.body.classList.contains('review'))) alignHeaderSwitch.edge = side.offsetWidth ? side.getBoundingClientRect().right : 0;
  else if (alignHeaderSwitch.edge === undefined) return;
  const gap = parseFloat(getComputedStyle(hdl.parentElement).columnGap) || 0;
  const edge = alignHeaderSwitch.edge || 0;
  const room = edge && window.innerWidth > 600 ? edge - hdl.getBoundingClientRect().left - gap : 0;
  const min = room > 0 ? Math.round(room) + 'px' : '';
  if (hdl.style.minWidth !== min) hdl.style.minWidth = min;
}
// the plan list's width, the window, the zoom and the Mac app's header room (a root style or class) move the edge
new ResizeObserver(alignHeaderSwitch).observe(document.querySelector('aside'));
new MutationObserver(alignHeaderSwitch).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
window.addEventListener('resize', alignHeaderSwitch);
alignHeaderSwitch();
byId('asplit').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const bar = e.currentTarget;
  const move = (ev) => setSideWidth(ev.clientX);
  document.body.classList.add('dragging'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging'); bar.classList.remove('on');
    setSideWidth(document.querySelector('aside').offsetWidth, true);
  }, { once: true });
});
byId('asplit').addEventListener('dblclick', () => setSideWidth(0, true));
byId('asplit').addEventListener('keydown', (e) => {
  if (!/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  setSideWidth(document.querySelector('aside').offsetWidth + (e.key === 'ArrowLeft' ? -40 : 40), true);
});
async function loadPr(p) {
  const r = await answer(await fetch('/api/pr?project=' + p.project + '&number=' + p.pr.number));
  prData[p.key] = r.ok ? { ...r.pr, from: JSON.stringify(p.pr) } : { error: r.output || r.error, from: JSON.stringify(p.pr) };
  if (selected === p.key) drawHdTabs(p, prTab[p.key]);   // the header switch shows the file count
  paintSync();
}
// Files of a run with no PR yet: the review layout of Files changed, filled only from the worktree
// (its commits and edits against the base). Read only: Push and Discard need a PR.
async function renderLocalTab(p) {
  const sig = p.key + 'files#local';
  document.body.classList.add('review');
  if (lastPrDraw === sig && byId('prview')) return;   // a state refresh: the 3-second tick redraws the files
  lastPrDraw = sig;
  prDiff[p.key] = { files: [], from: 'local' };
  byId('detail').innerHTML = `
    <div class="rbar">
      <div class="rleft"><button id="rback" title="Back to the plan and the plan list (Esc)">‹ Plan</button>${projPill(p.project)}</div>
      <span class="rname" title="${escA((p.title || p.slug) + '\n' + p.client + ' / ' + p.project + ' / ' + p.file)}">${inline(p.title || p.slug)}</span>
      <div class="rright"><span class="seen" id="rseen"></span><span class="btns" id="ract"></span></div></div>
    <div id="prview" class="dim" style="padding:16px 24px" data-of="${escA(sig)}">reading the worktree…</div>`;
  byId('rback').addEventListener('click', () => { prTab[p.key] = 'plan'; renderDetail(false); });
  const vs = document.createElement('button');
  vs.innerHTML = VSCODE_SVG; vs.className = 'rfbtn vsbtn'; vs.title = 'Open the plan’s worktree in VS Code';
  vs.setAttribute('aria-label', 'Open the plan’s worktree in VS Code');
  vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
  byId('ract').appendChild(vs);
  delete prLocal[p.key];   // read it again: the run changes it all the time
  busy(true);
  try {
    await loadLocal(p);
    if (lastPrDraw === sig) { drawHdTabs(p, 'files'); drawFilesView(p); }
  } finally { busy(false); }
}
async function renderPrTab(p, tab, force) {
  // a new PR or a new commit redraws the tab; a state change (draft, ready, merged) only the bar
  // and the PR text, so Ready for review does not reload the diff
  const sig = p.key + tab + p.pr.number + p.pr.head;
  if (!force && lastPrDraw === sig && byId('prview')) {
    if (prData[p.key] && prData[p.key].from !== JSON.stringify(p.pr)) {
      // after an action here the tab already shows the new state: draw only what GitHub changed since
      const was = JSON.stringify({ ...prData[p.key], from: 0 });
      await loadPr(p);
      if (lastPrDraw !== sig || JSON.stringify({ ...prData[p.key], from: 0 }) === was) return;
      drawBarAction(p, tab);
      if (tab === 'pr' && byId('prbody')) drawPr(p);
    }
    return;
  }
  lastPrDraw = sig;
  // the same tab of the same PR already open (⟳, or a new commit after a push or a pull): keep it
  // on screen while GitHub answers and redraw it in place, instead of a blank "loading" that flickers
  const pv = byId('prview'), again = pv && pv.dataset.of === p.key + tab + '#' + p.pr.number;
  // only Files changed needs the whole window; the Pull request tab keeps the normal layout
  const review = tab === 'files';
  document.body.classList.toggle('review', review);
  if (!again) byId('detail').innerHTML = (review ? `
    <div class="rbar">
      <div class="rleft"><button id="rback" title="Back to the plan and the plan list (Esc)">‹ Plan</button>${projPill(p.project)}</div>
      <span class="rname" title="${escA((p.title || p.slug) + '\n' + p.client + ' / ' + p.project + ' / ' + p.file)}">${inline(p.title || p.slug)}</span>
      <div class="rright"><span class="seen" id="rseen"></span><span class="btns" id="ract"></span></div></div>` : `
    <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)}</div>
    <h2 class="fname">${p.file}</h2>
    <div class="subtitle">${inline(p.title)}</div>
    <div class="prtabsrow">${prTabs(p, tab)}<span class="btns" id="ract"></span></div>
    ${p.summary ? '<div class="summary prsum">💡 ' + esc(p.summary) + '</div>' : ''}`) + `
    <div id="prview" class="dim" style="padding:16px 24px" data-of="${escA(p.key + tab + '#' + p.pr.number)}">loading PR #${p.pr.number}…</div>`;
  if (!again) {
    if (review) byId('rback').addEventListener('click', () => { prTab[p.key] = 'plan'; renderDetail(false); });
    bindPrTabs(p);
  }
  const d = prData[p.key];
  busy(true);
  try {
    if (force || !d || d.from !== JSON.stringify(p.pr)) await loadPr(p);
    if (lastPrDraw !== sig) return;   // another plan or tab was opened meanwhile
    drawBarAction(p, tab);
    if (tab === 'pr') drawPr(p);
    else await drawFiles(p, force);
  } finally { busy(false); }
}
// the one next step, always on the right of the bar: Ready for review, then Merge
function drawBarAction(p, tab) {
  const d = prData[p.key], R = byId('ract');
  if (!R || !d || d.error) return;
  // the PR's state when it is not simply open, then GitHub, then the one next step. In the Files changed bar the
  // switch beside it shows the PR number already: the state is one word and GitHub is its logo, so the bar fits
  const inBar = tab === 'files';
  R.innerHTML = (d.state === 'OPEN' && !d.isDraft ? '' : inBar ? '<span class="chip ' + (prStateWord(d) === 'draft' ? '' : PR_CHIP[d.state] || '') + '">' + prStateWord(d) + '</span>' : prChip(d)) +
    '<a class="ghbtn" href="' + escA(d.url) + '" target="_blank" rel="noopener" ' +
    'title="Open PR #' + d.number + ' on GitHub" aria-label="Open PR #' + d.number + ' on GitHub">' + GITHUB_SVG + (inBar ? '' : '&nbsp;#' + d.number) + '</a>';
  // Files changed has no header with the plan's actions: the worktree in VS Code is here
  if (tab === 'files') {
    const vs = document.createElement('button');
    vs.innerHTML = VSCODE_SVG; vs.className = 'rfbtn vsbtn'; vs.title = 'Open the plan’s worktree in VS Code';
    vs.setAttribute('aria-label', 'Open the plan’s worktree in VS Code');
    vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
    R.insertBefore(vs, R.querySelector('.ghbtn'));
  }
  // the PR list is read once a minute; after a push this reads it, the PR and the diff now
  const rf = document.createElement('button');
  rf.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
  rf.className = 'rfbtn'; rf.title = 'Reload the PR from GitHub, for example after a push';
  rf.setAttribute('aria-label', 'Reload the PR from GitHub');
  rf.addEventListener('click', async () => {
    rf.disabled = true; busy(true);
    await fetch('/api/pr-refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug }) }).catch(() => {});
    while (ticking) await new Promise((r) => setTimeout(r, 100));
    const before = lastPrDraw;
    await refresh();   // a new head commit redraws the tab from here already
    if (lastPrDraw === before) { lastPrDraw = null; await renderDetail(true); }
    busy(false);
  });
  R.appendChild(rf);
  if (d.state !== 'OPEN') return;
  const b = document.createElement('button');
  if (d.isDraft) {
    b.textContent = 'Ready for review'; b.className = 'primary';
    b.addEventListener('click', async () => {
      b.disabled = true;
      const ok = await prAct(p, { action: 'ready' });
      // in Files changed a PR marked ready sends you back to the plan, like ‹ Plan (only when you still look at this PR's files)
      if (ok && tab === 'files' && byId('prview')?.dataset.of === p.key + 'files#' + p.pr.number) byId('rback')?.click();
    });
  } else {
    b.textContent = 'Merge…'; b.className = 'merge';
    b.addEventListener('click', () => {
      const go = () => { const m = byId('mbox'); if (m) { if (!byId('mgo')) byId('mstat').open = true; m.scrollIntoView({ block: 'center' }); m.classList.add('flash'); byId('mmethod')?.focus(); } };
      if (tab === 'plan') return go();
      prTab[p.key] = 'plan'; lastPrDraw = null;
      renderDetail(false).then(go);
    });
  }
  R.appendChild(b);
}
// what GitHub said when it refused, shown in the PR tab until the next action
const prErr = {};
// a PR never goes away (closed ones stay listed), so a poll without it is a gap in the list,
// not news: the plan keeps the last PR it had instead of falling back to the plan tab
const knownPr = {};
// a thin bar under the header while the page waits for GitHub or the server
let busyN = 0;
const busy = (on) => { busyN = Math.max(0, busyN + (on ? 1 : -1)); document.body.classList.toggle('busy', busyN > 0); };
const LABEL_BUSY = { ready: 'Marking ready…', draft: 'Back to draft…', close: 'Closing…', merge: 'Merging…', task: 'Saving…' };
/** Runs one PR action (ready, draft, close, merge, task) through the server and redraws the PR. Returns true when GitHub did it. */
async function prAct(p, data) {
  busy(true);
  const label = LABEL_BUSY[data.action];
  document.querySelectorAll('#ract button:not(.rfbtn)').forEach((b) => { b.disabled = true; if (label) b.textContent = label; });
  let r;
  try {
    r = await answer(await fetch('/api/pr-action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, number: p.pr.number, ...data }) }));
  } catch (e) { r = { output: String((e && e.message) || e) }; }
  prErr[p.key] = r.ok ? null : { action: data.action, text: r.output || r.error || 'no message from gh' };
  if (!r.ok && !byId('prbody')) alert('⚠️ GitHub refused: ' + prErr[p.key].text);
  if (r.notes) prNotes[p.key] = r.notes;
  await loadPr(p);
  drawBarAction(p, prTab[p.key] || 'plan');
  if (byId('prbody')) drawPr(p);
  busy(false);
  refresh();
  // the merge worked but the main checkout did not move: say so wherever you are now
  const notPulled = (r.notes || []).find((n) => n.startsWith('Not pulled'));
  if (notPulled) {
    await alertUser('Merged, but not pulled', alertBody(p), p.key, 'pr');
    setTimeout(() => alert('⚠️ PR #' + p.pr.number + ' is merged. ' + notPulled), 100);   // after the merged page has painted
  }
  return !!r.ok;
}
async function closePr(p) {
  const d = prData[p.key];
  if (!confirm('Close PR #' + d.number + ' without merging?\n\n' + d.title)) return;
  const deleteBranch = p.worktree
    ? (alert('The branch ' + d.headRefName + ' stays: ' + (p.kind === 'wt' ? 'the worktree ' + p.name + ' still uses it.'
      : 'the run\u2019s worktree still uses it. Clean up run removes both.')), false)
    : confirm('Also delete the branch ' + d.headRefName + ' on GitHub and on this Mac?\n\nOK = delete · Cancel = keep the branch');
  await prAct(p, { action: 'close', deleteBranch });
}
// the PR description in three parts, by the decision sheet's markers (the sheet's contract, not
// its headings): the first ## section of the sheet (your decisions), and what came before and after
// it. No sheet: all of it is "rest", and the fold opens by itself.
function splitPrBody(body) {
  const s = body.indexOf('<!-' + '- decision-sheet:start');
  if (s < 0) return { pre: body, dec: '', post: '' };
  const e = body.indexOf('<!-' + '- decision-sheet:end', s);
  const sheet = e < 0 ? body.slice(s) : body.slice(s, e), after = e < 0 ? '' : body.slice(e);
  const h = sheet.search(/^## /m);
  if (h < 0) return { pre: body, dec: '', post: '' };
  const next = sheet.slice(h + 3).search(/^## /m);
  const cut = next < 0 ? sheet.length : h + 3 + next;
  return { pre: body.slice(0, s), dec: sheet.slice(0, cut), post: sheet.slice(cut) + after };
}
// --- pr body sections ---
// A body with the "Checks and details" block (the evidence-first PR body) shows each ## section open
// and each top-level <details> block folded. The viewer's fold choice per section title is kept here.
let prSecOpen = {};
try {
  const v = JSON.parse(localStorage.getItem('dash-pr-sections') || '{}');
  if (v && typeof v === 'object' && !Array.isArray(v)) prSecOpen = v;
} catch {}
const savePrSec = () => { try { localStorage.setItem('dash-pr-sections', JSON.stringify(prSecOpen)); } catch {} };
/** Tells if the section `title` starts open: the viewer's saved choice, else open. Only own keys count (`toString` too). */
const prSecIsOpen = (title) => Object.hasOwn(prSecOpen, title) ? !!prSecOpen[title] : true;
/**
 * Splits a PR body into items in body order, or gives null when no top-level line is
 * `<summary>Checks and details</summary>` (an older body: drawPr() keeps the old layout).
 * Items: `{ kind: 'text', src }`, `{ kind: 'sec', title, src, dec }` (a top-level `## ` section),
 * `{ kind: 'checks', text }` (a top-level `Checks: ` line) and `{ kind: 'fold', title, src }` (a top-level
 * `<details>` block). Fenced code and the inside of a fold are never split. No line moves, so the task boxes
 * keep the order of taskLines() in routes/github.mjs.
 */
function prSections(body) {
  const lines = String(body || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const fenceRe = new RegExp('^\\s*' + BT + BT + BT);
  const OPEN = /^<details\b[^>]*>/, CLOSE = /^<\/details>/, SUM = /^<summary>([\s\S]*?)<\/summary>/;
  // inComment: the lines after the line that opens a multi-line HTML comment, up to the line that closes it
  // (the same lines that taskLines() in routes/github.mjs skips): they never split, so render() drops the whole comment
  const CMT_OPEN = '<!-' + '-', CMT_CLOSE = '-' + '->', CMT_ONE = /<!-{2}[\s\S]*?-{2}>/g;
  // opens: a line that opens a multi-line comment; it is text too, so its heading or tag never splits the body.
  // A line that closes a comment and opens the next one keeps the comment going, as in taskLines().
  const inFence = [], inComment = [], opens = []; let fence = false, comment = false;
  const opensAfter = (s) => s.replace(CMT_ONE, '').includes(CMT_OPEN);
  lines.forEach((l, i) => {
    if (comment) {
      inComment[i] = true;
      const end = l.indexOf(CMT_CLOSE);
      if (end >= 0) comment = opensAfter(l.slice(end + 3));
      return;
    }
    if (fenceRe.test(l)) { fence = !fence; inFence[i] = true; return; }
    inFence[i] = fence;
    if (!fence && opensAfter(l)) comment = opens[i] = true;
  });
  // <details> pairs, outside fences and comments; a stray </details> or an opener with no match is text
  const closeOf = {}, stack = [];
  lines.forEach((l, i) => {
    if (inFence[i] || inComment[i] || opens[i]) return;
    const t = l.trim();
    if (OPEN.test(t)) stack.push(i);
    else if (CLOSE.test(t) && stack.length) closeOf[stack.pop()] = i;
  });
  const mark = lines.findIndex((l) => l.includes('<!-' + '- decision-sheet:start'));
  const items = []; let cur = null, decDone = false, found = false;
  const add = (l) => { if (!cur) { cur = { kind: 'text', src: [] }; items.push(cur); } cur.src.push(l); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], t = l.trim();
    if (inFence[i] || inComment[i] || opens[i]) { add(l); continue; }
    if (t === '<summary>Checks and details</summary>') found = true;
    // only a <details> at the start of the line is a fold of the body; an indented one (the "Why, with an
    // example" fold of a Needs you question) stays in its section, and md() draws it there
    if (closeOf[i] != null && l === t) {
      const end = closeOf[i], inner = [];
      let title = (t.replace(OPEN, '').trim().match(SUM) || [])[1];
      for (let k = i + 1; k < end; k++) {
        const s = lines[k].trim();
        if (title == null && !inFence[k] && !inComment[k] && SUM.test(s)) { title = s.match(SUM)[1]; continue; }
        inner.push(lines[k]);
      }
      title = title == null ? 'Details' : title.replace(CMT_ONE, '').trim();
      if (title === 'Checks and details') found = true;
      items.push({ kind: 'fold', title, src: inner });
      cur = null; i = end; continue;
    }
    if (/^## /.test(l)) {
      const dec = !decDone && mark >= 0 && i > mark;
      if (dec) decDone = true;
      // a one-line comment in the title or the Checks: line is hidden, as render() hides it in the text
      cur = { kind: 'sec', title: l.slice(3).replace(CMT_ONE, '').trim(), src: [], dec };
      items.push(cur); continue;
    }
    if (l.startsWith('Checks: ')) { items.push({ kind: 'checks', text: l.replace(CMT_ONE, '').trim() }); cur = null; continue; }
    add(l);
  }
  if (!found) return null;
  return items.map((it) => it.src ? { ...it, src: it.src.join('\n') } : it);
}
/** Gives the tone of the `Checks:` line: 'bad' (a failure), 'warn' (a skip), 'ok' (all passed) or 'dim'. */
function checksTone(text) {
  if (/\bfailed\b/i.test(text)) return 'bad';
  if (/\bskipped\b/i.test(text)) return 'warn';
  if (/^Checks: all passed\b/.test(text)) return 'ok';
  return 'dim';
}
/**
 * Makes the renderer of PR body parts: `render(src)` drops HTML comments, draws Markdown and turns each
 * GitHub task box into a numbered checkbox (disabled when the PR is not open). The numbers run on over
 * all calls, in call order, as the server counts the boxes; `count()` gives how many there are.
 */
function prTaskRender(open) {
  let n = 0;
  const render = (src) => {
    src = src.replace(/<!-{2}[\s\S]*?-{2}>/g, '');   // drop HTML comments, e.g. the decision-sheet markers
    return src.trim() ? md(src, true).replace(/<li>\[([ xX])\] /g, (m, x) => '<li class="task"><input type="checkbox" aria-label="I agree" data-task="' + (n++) + '"' +
      (x === ' ' ? '' : ' checked') + (open ? '' : ' disabled') + '>') : '';
  };
  return { render, count: () => n };
}
/**
 * Gives the HTML of the prSections() items in body order. `render(src)` is called once per text, sec and
 * fold item, in item order (the box numbers depend on it). `isOpen(title, def)` tells if a part starts open:
 * `def` is true for a section, false for a fold.
 */
function prBodyHtml(items, render, isOpen) {
  const attr = (t) => esc(t).replace(/"/g, '&quot;');
  return items.map((it) => {
    if (it.kind === 'sec' || it.kind === 'fold') {
      const sec = it.kind === 'sec', html = render(it.src);
      return '<details class="' + (sec ? 'prsec' + (it.dec ? ' prdec' : '') : 'prfold') + '" data-sec="' + attr(it.title) + '"' +
        (isOpen(it.title, sec) ? ' open' : '') + '><summary>' + inline(it.title) + '</summary>' + (sec ? prLabelNotes(html) : html) + '</details>';
    }
    if (it.kind === 'checks') return '<div class="prchecks ' + checksTone(it.text) + '">' + inline(it.text) + '</div>';
    return it.src.trim() ? render(it.src) : '';
  }).join('');
}
/**
 * Makes the rendered HTML of a PR section easy to scan. A paragraph that starts with a bold label
 * (`**Developer note:** ...`) gets the label on its own line above the text. A run of
 * `**Customer note (<locale>):**` paragraphs shows the first one and folds the others under one line
 * that names their locales. Other HTML stays as it is.
 */
function prLabelNotes(html) {
  const NOTE = /^<p><b>([^<]{1,60}?):<\/b>\s*([\s\S]*)<\/p>$/, LANG = /^Customer note \(([\w-]+)\)$/;
  const note = (k, v) => '<div class="prnote"><div class="prnote-k">' + k + '</div><p>' + v.replace(/^(<br>)+/, '') + '</p></div>';
  const out = []; let langs = [];
  const flush = () => {
    if (!langs.length) return;
    const [first, ...rest] = langs; langs = [];
    out.push(note(first.k, first.v));
    if (rest.length) out.push('<details class="prlangs"><summary>Customer note in ' + rest.map((r) => r.lang).join(', ') +
      '</summary>' + rest.map((r) => note(r.k, r.v)).join('') + '</details>');
  };
  for (const l of html.split('\n')) {
    const m = l.match(NOTE), g = m && m[1].match(LANG);
    if (g) { langs.push({ k: m[1], v: m[2], lang: g[1] }); continue; }
    flush();
    out.push(m ? note(m[1], m[2]) : l);
  }
  flush();
  return out.join('\n');
}
// --- end pr body sections ---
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
async function loadLocal(p) {
  if (!p.worktree || !(p.pr || localOnly(p))) return false;
  const L = prLocal[p.key];
  let r;
  try {
    r = await (await fetch('/api/local?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) +
      '&since=' + (L ? L.sig : ''))).json();
  } catch { return false; }
  if (r.same) return false;
  const live = r.ok && !r.none;
  const pr = live ? parseDiff(r.vsPr) : [], base = live ? parseDiff(r.vsBase) : [];
  for (const f of [...pr, ...base]) {
    f.src = 'local';
    // a submodule is a folder on disk: its diff is the whole story, there is no file to read
    if (f.hunks.length && f.hunks.every((h) => h.lines.every((l) => l[3].startsWith('Subproject commit')))) { f.full = null; f.fullErr = ''; }
  }
  const fresh = L ? L.fresh : {}, before = {};
  if (L) for (const f of L.pr) before[f.path] = f.hash;
  if (L) for (const f of pr) if (before[f.path] !== f.hash) fresh[f.path] = Date.now();
  prLocal[p.key] = { sig: r.sig, d: r, pr, base, fresh };
  return true;
}
const localCmpOf = (L) => (L.d.baseError ? 'pr' : localCmp);   // no base to compare with: vs PR
const localOn = (L) => !!(L && L.d.ok && !L.d.none && (L.d.ahead || L.d.dirty || L.pr.length));
// where each file's changes are: 'local' (only here), 'both' (in the PR, changed again here), 'pr'
function viewFiles(p, df) {
  const L = prLocal[p.key];
  if (!p.pr) return L && L.d.ok && !L.d.none ? L.base.map((f) => { f.where = null; return f; }) : [];
  if (!localOn(L)) { for (const f of df.files) f.where = null; return df.files; }
  const inPr = new Set(df.files.map((f) => f.path)), inLocal = new Set(L.pr.map((f) => f.path));
  const where = (f) => { f.where = inLocal.has(f.path) ? (inPr.has(f.path) ? 'both' : 'local') : 'pr'; return f; };
  // Only PR is what GitHub has: a file changed again here still shows the PR's own diff
  if (localShow === 'pr') return df.files.map(where);
  const list = (localCmpOf(L) === 'base' ? L.base : [...L.pr, ...df.files.filter((f) => !inLocal.has(f.path))]).map(where);
  return localShow === 'local' ? list.filter((f) => f.where !== 'pr') : list;
}
const plural = (k, one, many) => k + ' ' + (k === 1 ? one : many);
function localStrip(p) {
  const L = prLocal[p.key];
  if (!L || L.d.none) return '';
  const d = L.d;
  if (!d.ok) return '<div class="lstrip"><span class="lwarn">⚠️ Could not read the worktree: ' + esc(d.output || d.error || '') + '</span></div>';
  if (d.noPr) {
    const parts = [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' not committed'].filter(Boolean);
    return '<div class="lstrip"><span class="ldot' + (p.live ? ' live' : '') + '"></span><span><b>No PR yet:</b> ' +
      esc(parts.join(' + ') || 'no changes') + ' on ' + esc(d.branch) + ', compared with ' + esc(d.base) +
      (p.live ? ' <span class="dim">· the run is working</span>' : '') + '</span>' +
      (d.branch !== d.wanted ? '<span class="lwarn">⚠️ The worktree is on ' + esc(d.branch) + ', not ' + esc(d.wanted) + '.</span>' : '') + '</div>';
  }
  const has = localOn(L), off = d.branch !== d.wanted;
  if (!has && !d.behind && !off) return '';
  const working = d.agentBusy || p.live;
  const parts = [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' not committed'].filter(Boolean);
  let h = '<div class="lstrip"><span class="ldot' + (working ? ' live' : '') + '"></span><span><b>Not pushed yet:</b> ' +
    esc(parts.join(' + ') || 'nothing') + (working ? ' <span class="dim">· the agent is working</span>' : '') + '</span>';
  if (off) h += '<span class="lwarn">⚠️ The worktree is on ' + esc(d.branch) + ', not ' + esc(d.wanted) + '.</span>';
  if (d.behind) h += '<span class="lwarn">⚠️ The PR has ' + plural(d.behind, 'commit', 'commits') + ' that the worktree does not have. GitHub will refuse a push.</span>';
  h += '<span style="flex:1"></span>';
  if (!has) return h + '</div>';
  // an option with a reason it cannot be picked is shown, greyed out, with that reason
  const seg = (attr, cur, opts) => '<span class="lseg">' + opts.map(([v, l, t, off]) => '<button data-' + attr + '="' + v + '" class="' +
    (v === cur ? 'on' : '') + '" title="' + escA(off || t) + '"' + (off ? ' disabled' : '') + '>' + l + '</button>').join('') + '</span>';
  h += '<span class="dim">Show:</span>' + seg('lshow', localShow, [['all', 'All', 'Every changed file'],
    ['local', 'Only local', 'Only files changed in the worktree'], ['pr', 'Only PR', 'Only files the PR on GitHub changes']]) +
    seg('lcmp', localCmpOf(L), [['pr', 'vs PR (only new)', 'A local file shows only what changed after the last push'],
      ['base', 'vs ' + esc(prData[p.key] && prData[p.key].baseRefName || 'base') + ' (whole)', 'Every file shows the whole change, as reviewers will see it after the push', d.baseError]]);
  const why = working ? 'Wait until the agent stops.' : off ? 'The worktree is on another branch.'
    : d.behind ? 'The PR has commits the worktree does not have. Ask the agent to pull them first.'
    : !d.ahead ? 'Nothing is committed yet. Ask the agent to commit first.' : '';
  h += '<button id="ldiscard"' + (working ? ' disabled title="Wait until the agent stops."'
    : ' title="Put the worktree back to the PR\u2019s head commit. Unpushed commits, edits and new files are deleted."') + '>↶ Discard local changes</button>';
  h += '<button id="lpush" class="lpush"' + (why ? ' disabled title="' + escA(why) + '"'
    : ' title="' + escA('git push to ' + d.wanted + (d.dirty ? '. Edits that are not committed stay in the worktree.' : '')) + '"') +
    '>⬆ ' + (d.ahead ? 'Push ' + plural(d.ahead, 'commit', 'commits') + ' to PR #' + d.number
      : d.dirty ? 'Commit first, then push' : 'Nothing to push') + '</button>';
  return h + '</div>';
}
function bindStrip(p, v) {
  v.querySelectorAll('[data-lshow]').forEach((el) => el.addEventListener('click', () => {
    localShow = el.dataset.lshow;
    try { localStorage.setItem('dash-local-show', localShow); } catch {}
    drawFilesView(p);
  }));
  v.querySelectorAll('[data-lcmp]').forEach((el) => el.addEventListener('click', () => {
    localCmp = el.dataset.lcmp;
    try { localStorage.setItem('dash-local-cmp', localCmp); } catch {}
    drawFilesView(p);
  }));
  const push = byId('lpush'), discard = byId('ldiscard');
  if (push) push.addEventListener('click', () => localAct(p, 'push', push, 'Pushing…'));
  if (discard) discard.addEventListener('click', () => {
    const d = prLocal[p.key].d;
    if (!confirm('Discard everything that is not pushed in ' + d.wanted + '?\n\n' +
      [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' with edits or new'].filter(Boolean).join(', ') +
      ' will be deleted. The worktree goes back to PR #' + d.number + ' as it is on GitHub. This cannot be undone.')) return;
    localAct(p, 'discard', discard, 'Discarding…');
  });
}
async function localAct(p, what, btn, label) {
  const d = prLocal[p.key].d;
  busy(true);
  document.querySelectorAll('.lstrip button').forEach((b) => { b.disabled = true; });
  btn.textContent = label;
  let r;
  try {
    r = await answer(await fetch('/api/local-' + what, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, head: d.head, prHead: d.prHead, sig: prLocal[p.key].sig }) }));
  } catch (e) { r = { output: String((e && e.message) || e) }; }
  if (!r.ok) alert('⚠️ ' + (r.output || r.error || 'failed'));
  prLocal[p.key].sig = '';
  if (what === 'push' && r.ok) {
    // the PR has a new head now: read the state, then the PR and its diff, as ⟳ does
    while (ticking) await new Promise((res) => setTimeout(res, 100));
    const before = lastPrDraw;
    await refresh();
    if (lastPrDraw === before) { lastPrDraw = null; await renderDetail(true); }
  } else {
    await loadLocal(p);
    drawFilesView(p);
  }
  busy(false);
}
let localTicking = false, localTimer = null;
async function localTick() {
  const p = selected && find(selected), v = byId('prview');
  if (localTicking || monoDragging || document.hidden || !p || !p.worktree || !(p.pr || localOnly(p)) || prTab[p.key] !== 'files'
    || !v || !v.classList.contains('pvfiles') || selectionLive()) return;
  localTicking = true;
  try {
    const df = prDiff[p.key];
    if (await loadLocal(p) && selected === p.key && prTab[p.key] === 'files' && df && !df.error) drawFilesView(p);
  } finally { localTicking = false; }
}
const localSoon = () => { clearTimeout(localTimer); localTimer = setTimeout(localTick, 400); };
setInterval(localTick, 3000);
// "view in diff" on a chat tool line: that file in Files changed
function chatJump(p, file) {
  if (!p || !(p.pr || localOnly(p))) return;
  prFile[p.key] = file;
  if (localShow !== 'all') localShow = 'all';
  if (selected === p.key && prTab[p.key] === 'files' && byId('prview')) return drawFilesView(p);
  selected = p.key; prTab[p.key] = 'files'; lastPrDraw = null;
  renderList(); renderDetail(false);
}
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
// --- VS Code's diff view: Monaco, the editor inside VS Code, loaded from a CDN the first time
// Files changed opens. It gets the whole file at both sides, rebuilt from the head version and
// the diff (fullHunks), so no second gh call. Offline it fails once and the table above stays.
const MONACO = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min';
let monaco = null, monacoLoad = null, monacoFailed = false, monoEd = null, monoDragging = false;
function loadMonaco() {
  if (monacoLoad) return monacoLoad;
  // the workers come from the CDN too; a data: URL lets them start from this page's origin
  window.MonacoEnvironment = { getWorkerUrl: () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(
    'self.MonacoEnvironment={baseUrl:"' + MONACO + '/"};importScripts("' + MONACO + '/vs/base/worker/workerMain.js");') };
  monacoLoad = new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error('timeout')), 20000);
    const sc = document.createElement('script');
    sc.src = MONACO + '/vs/loader.js';
    sc.onerror = reject;
    sc.onload = () => {
      window.require.config({ paths: { vs: MONACO + '/vs' } });
      window.require(['vs/editor/editor.main'], () => resolve(window.monaco), reject);
    };
    document.head.appendChild(sc);
  }).then((m) => {
    monaco = m;
    // a lone file has no project around it: type errors would be false alarms
    for (const d of [m.languages.typescript.typescriptDefaults, m.languages.typescript.javascriptDefaults])
      d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true, noSuggestionDiagnostics: true });
    monoTheme();
    return m;
  }, (e) => { monacoFailed = true; throw e; });
  return monacoLoad;
}
// VS Code's Dark+ / Light+ colours on the dashboard's own background
function monoTheme() {
  const css = getComputedStyle(document.documentElement), light = document.documentElement.dataset.theme === 'light';
  const bg = css.getPropertyValue('--codebg').trim();
  monaco.editor.defineTheme('dash', { base: light ? 'vs' : 'vs-dark', inherit: true, rules: [],
    colors: bg ? { 'editor.background': bg, 'editorGutter.background': bg } : {} });
  monaco.editor.setTheme('dash');
}
const monoLang = (file) => {
  const name = file.slice(file.lastIndexOf('/') + 1).toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const l = monaco.languages.getLanguages().find((x) =>
    (x.filenames || []).some((f) => f.toLowerCase() === name) || (ext && (x.extensions || []).includes(ext)));
  return l ? l.id : 'plaintext';
};
function mountMonaco(cur, keepTop) {
  const rows = (cur.full || cur.hunks).flatMap((h) => h.lines);
  const text = (skip) => rows.filter((l) => l[0] !== skip).map((l) => l[3]).join('\n');
  const lang = monoLang(cur.path);
  const models = [monaco.editor.createModel(text('+'), lang), monaco.editor.createModel(text('-'), lang)];
  const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 1;
  const ed = monaco.editor.createDiffEditor(byId('mono'), {
    readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: diffSplit, splitViewDefaultRatio: diffRatio,
    useInlineViewWhenSpaceIsLimited: false, hideUnchangedRegions: { enabled: !diffFull && cur.hunks.length > 0 },
    wordWrap: 'on', diffWordWrap: 'on', scrollBeyondLastLine: false, fontSize: Math.round(12 * fs),
    minimap: { enabled: true }, renderOverviewRuler: true, ignoreTrimWhitespace: false,
  });
  ed.setModel({ original: models[0], modified: models[1] });
  monoEd = { dispose: () => ed.dispose(), models, getModifiedEditor: () => ed.getModifiedEditor() };
  // a repaint builds a new editor: the line dragged between the two sides is kept in diffRatio,
  // which the next editor opens with. Monaco's double-click goes back to the ratio it opened with,
  // so double-click is told to mean equal halves, as on the table's divider.
  const onSash = (e) => e.target.closest && e.target.closest('.monaco-sash.vertical');
  byId('mono').addEventListener('pointerdown', (e) => {
    if (!onSash(e)) return;
    monoDragging = true;
    window.addEventListener('pointerup', () => requestAnimationFrame(() => {
      monoDragging = false;
      const box = ed.getModifiedEditor().getContainerDomNode().getBoundingClientRect();
      const left = box.left - byId('mono')?.getBoundingClientRect().left;
      if (box.width && left > 0) setDiffRatio(left / (left + box.width), true);
    }), { capture: true, once: true });
  }, true);
  byId('mono').addEventListener('dblclick', (e) => {
    if (!onSash(e)) return;
    setDiffRatio(0.5, true);
    ed.updateOptions({ splitViewDefaultRatio: 0.5 });
  }, true);
  // lines selected on either side go with the next chat message, as in the VS Code extension
  for (const [e, side] of [[ed.getModifiedEditor(), 'new'], [ed.getOriginalEditor(), 'old']])
    e.onDidChangeCursorSelection((ev) => chatPickFromEditor(e, side, cur.path, ev.selection));
  // first diff: a new file opens at its first change, a repaint where it was
  const once = ed.onDidUpdateDiff(() => {
    once.dispose();
    const m = ed.getModifiedEditor();
    if (keepTop != null) return m.setScrollTop(keepTop);
    const c = (ed.getLineChanges() || [])[0];
    if (c) m.revealLineNearTop(Math.max(1, c.modifiedStartLineNumber || c.modifiedEndLineNumber || 1));
  });
}
// Overview ruler at the right of a diff, like VS Code's scrollbar: a mark for every run of
// removed (left half) and added (right half) lines at its place in the file, and a box for
// the part on screen. Click or drag on it to scroll there.
const diffShown = {};   // plan key -> the file and layout last opened, so a repaint keeps the scroll
const diffHeld = {};    // plan key -> { view, top }: the place kept while the whole file is read again
const rulerObs = new ResizeObserver((es) => es.forEach((e) => e.target._ruler && e.target._ruler()));
function bindRuler(body, ruler) {
  const tab = body.querySelector('.dtab');
  const view = document.createElement('div');
  view.className = 'dview';
  const paint = () => {
    if (!ruler.isConnected) return;
    const H = ruler.clientHeight, total = body.scrollHeight;
    const t0 = body.getBoundingClientRect().top - body.scrollTop;   // where the content's top is now
    const marks = [];
    let last = {};
    for (const td of tab.querySelectorAll('td.ln.a, td.ln.d')) {
      const side = td.classList.contains('a') ? 'a' : 'd';
      const r = td.getBoundingClientRect();
      const top = (r.top - t0) / total * H, h = Math.max(2, r.height / total * H);
      const m = last[side];
      if (m && top <= m.top + m.h + 1) m.h = Math.max(m.h, top + h - m.top);
      else marks.push(last[side] = { side, top, h });
    }
    ruler.innerHTML = marks.map((m) => '<i class="' + m.side + '" style="top:' + m.top.toFixed(1) + 'px;height:' +
      m.h.toFixed(1) + 'px"></i>').join('');
    ruler.appendChild(view);
    place();
  };
  const place = () => {
    const H = ruler.clientHeight, total = body.scrollHeight;
    view.style.top = (body.scrollTop / total * H) + 'px';
    view.style.height = Math.max(8, body.clientHeight / total * H) + 'px';
  };
  const go = (e) => {
    const r = ruler.getBoundingClientRect();
    body.scrollTop = (e.clientY - r.top) / r.height * body.scrollHeight - body.clientHeight / 2;
  };
  body.addEventListener('scroll', place, { passive: true });
  ruler.addEventListener('pointerdown', (e) => {
    e.preventDefault(); go(e);
    ruler.setPointerCapture(e.pointerId);
    const mv = (ev) => go(ev);
    ruler.addEventListener('pointermove', mv);
    ruler.addEventListener('pointerup', () => ruler.removeEventListener('pointermove', mv), { once: true });
  });
  tab._ruler = paint; body._ruler = paint;
  rulerObs.observe(tab); rulerObs.observe(body);
  paint();
}
function drawFilesView(p) {
  const v = byId('prview'), df = prDiff[p.key];
  if (!v || !df) return;
  v.className = 'pvfiles';
  v.style.padding = '';
  if (df.error) {
    v.innerHTML = '<div class="metabox">⚠️ ' + esc(df.error) + '</div>';
    return;
  }
  const L = prLocal[p.key], files = viewFiles(p, df), strip = localStrip(p);
  const cur = files.find((f) => f.path === prFile[p.key]) || files[0];
  if (!cur) {
    v.innerHTML = strip + '<div class="dim" style="padding:14px">No changed files' + (localShow !== 'all' ? ' in this filter' : '') + '.</div>';
    bindStrip(p, v);
    return;
  }
  prFile[p.key] = cur.path;
  syncUrl();
  const treeTop = byId('ptree') ? byId('ptree').scrollTop : 0;
  const treeW = byId('ptree') ? byId('ptree').style.width : '';   // a width dragged by hand
  // folder tree like VS Code's: folders first, a folder with one subfolder and no files
  // shares its row ("domains/ai"), and a folder's box ticks every file under it
  const closed = prClosedDirs[p.key] = prClosedDirs[p.key] || new Set();
  // the search box: every word typed must be somewhere in the file's path
  const fileQ = () => (prFileQ[p.key] || '').trim().toLowerCase();
  const fileShown = (f) => fileQ().split(' ').filter(Boolean).every((w) => f.path.toLowerCase().includes(w));
  const rootOf = (list) => {
    const root = { dirs: {}, files: [] };
    for (const f of list) {
      const parts = f.path.split('/');
      let node = root;
      for (const d of parts.slice(0, -1)) node = node.dirs[d] = node.dirs[d] || { dirs: {}, files: [] };
      node.files.push(f);
    }
    return root;
  };
  // with local changes the list has two parts: the files the PR does not have yet, then the PR's files.
  // A PR file changed again here stays in its place in the PR part, with its PR+local tag.
  const groups = localShow === 'all' && files.some((f) => f.where) ? [
    ['Not in the PR yet', files.filter((f) => f.where === 'local'), 'local'], ['In PR #' + (p.pr && p.pr.number), files.filter((f) => f.where !== 'local'), 'pr'],
  ].filter((g) => g[1].length) : [[null, files]];
  const fresh = (f) => f.where && f.where !== 'pr' && Date.now() - (L.fresh[f.path] || 0) < FRESH_MS;
  const LTAG = { local: '<span class="ltag local" title="Changed only in the worktree, not pushed">local</span>',
    both: '<span class="ltag both" title="In the PR, then changed again in the worktree">PR+local</span>' };
  const under = (node) => [...node.files, ...Object.values(node.dirs).flatMap(under)];
  let tree;
  const walk = (node, prefix, depth) => {
    for (let name of Object.keys(node.dirs).sort()) {
      let d = node.dirs[name];
      while (!d.files.length && Object.keys(d.dirs).length === 1) {
        const only = Object.keys(d.dirs)[0];
        name += '/' + only; d = d.dirs[only];
      }
      const full = prefix + name, all = under(d), nSeen = all.filter((f) => isViewed(p, f)).length;
      tree += '<div class="pf" tabindex="0" style="--d:' + depth + '" data-dir="' + escA(full) + '">' +
        '<span class="chev">' + (!fileQ() && closed.has(full) ? '▸' : '▾') + '</span>' +
        '<input type="checkbox" tabindex="-1" aria-label="mark the folder as viewed" data-seendir="' + escA(full) + '"' + (nSeen === all.length ? ' checked' : '') +
        (nSeen && nSeen < all.length ? ' data-some="1"' : '') + ' title="mark everything in this folder as viewed">' +
        '<span class="nm">' + esc(name) + '</span></div>';
      if (fileQ() || !closed.has(full)) walk(d, full + '/', depth + 1);
    }
    for (const f of node.files.slice().sort((a, b) => a.path.localeCompare(b.path))) {
      const seen = isViewed(p, f);
      tree += '<div class="pf ' + f.st + (f === cur ? ' on' : '') + (isRecheck(p, f) ? ' rk' : '') + (fresh(f) ? ' fresh' : '') + '" tabindex="0" style="--d:' + depth + '" data-file="' +
        escA(f.path) + '" title="' + escA(f.path) + '"><span class="chev"></span>' +
        '<input type="checkbox" tabindex="-1" aria-label="viewed" data-seen="' + escA(f.path) + '"' + (seen ? ' checked' : '') + ' title="viewed">' +
        '<span class="nm">' + esc(f.path.slice(f.path.lastIndexOf('/') + 1)) + '</span>' +
        '<button class="flag" tabindex="-1" data-flag="' + escA(f.path) + '" aria-pressed="' + isRecheck(p, f) + '" ' +
          'title="Recheck this file later (F)" aria-label="recheck later">⚑</button>' + (LTAG[f.where] || '') +
        '<span class="fst ' + f.st + '">' + f.st + '</span></div>';
    }
  };
  const treeHtml = () => {
    tree = '';
    for (const [label, list, grp] of groups) {
      const hits = list.filter(fileShown), shut = !fileQ() && closedGroups.has(grp);
      if (!hits.length) continue;
      if (label) tree += '<div class="pf pgrp" tabindex="0" role="button" aria-expanded="' + !shut + '" data-grp="' + grp + '" title="' + (shut ? 'Show' : 'Hide') + ' these files">' +
        '<span class="chev">' + (shut ? '▸' : '▾') + '</span><span class="nm">' + esc(label) + ' · ' + hits.length + '</span></div>';
      if (!label || !shut) walk(rootOf(hits), '', 0);
    }
    return tree || '<div class="dim" style="padding:8px 12px">No file matches this search.</div>';
  };
  treeHtml();
  const countText = () => fileQ() ? files.filter(fileShown).length + ' of ' + files.length : '';
  const nSeen = files.filter((f) => isViewed(p, f)).length;
  // VS Code's diff view (Monaco) when it loads; our own table is the fallback (offline, binary)
  // a rename with no edits has no diff lines: show its body, read from the head version
  const pureRename = cur.st === 'R' && !cur.hunks.length && !cur.binary && !cur.noPatch;
  const mono = !monacoFailed && !cur.binary && (cur.hunks.length > 0 || pureRename) && !(cur.full === null && cur.fullErr);
  if (mono && !monaco) loadMonaco().then(() => {}, () => {}).then(() => { if (prFile[p.key] === cur.path && byId('ptree')) drawFilesView(p); });
  const big = !mono && cur.n > 3000 && !cur.show;
  // whole file: added and deleted files are whole in the diff already; others need the head version
  const wantFull = pureRename || ((mono || diffFull) && cur.hunks.length && !big && (cur.st === 'M' || cur.st === 'R'));
  if (wantFull && cur.full === undefined && !cur.loading) {
    cur.loading = true;
    fetch(cur.src === 'local'
      ? '/api/local-file?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) + '&path=' + encodeURIComponent(cur.path)
      : '/api/pr-file?project=' + p.project + '&sha=' + p.pr.head + '&path=' + encodeURIComponent(cur.path))
      .then((r) => r.json()).catch((e) => ({ output: String(e) })).then((r) => {
        cur.loading = false;
        cur.full = r.ok ? fullHunks(cur, r.text) : null;
        cur.fullErr = r.ok ? '' : r.output || r.error;
        if (prFile[p.key] === cur.path && byId('ptree')) drawFilesView(p);
      });
  }
  if (byId('rseen')) byId('rseen').textContent = marksText(p, files);
  // a repaint of the same view keeps the diff where it was; a new file opens at its first change
  const view = cur.path + '|' + diffSplit + '|' + (wantFull && !!cur.full) + '|' + diffFull;
  const oldBody = v.querySelector('.pdbody');
  const topNow = monoEd ? monoEd.getModifiedEditor().getScrollTop() : oldBody ? oldBody.scrollTop : null;
  // the PR moved, so the whole file is read again: the Loading paint must not lose the place
  const loadingFull = wantFull && cur.full === undefined, fullView = cur.path + '|' + diffSplit + '|true|' + diffFull;
  const held = diffHeld[p.key];
  if (!loadingFull) delete diffHeld[p.key];
  else if (diffShown[p.key] === fullView && !(held && held.view === fullView)) diffHeld[p.key] = { view: fullView, top: topNow };
  const keepTop = held && held.view === view ? held.top : diffShown[p.key] !== view ? null : topNow;
  const showMono = mono && monaco && !(wantFull && cur.full === undefined);
  const rowKey = (r) => r.dataset.file || r.dataset.dir || r.dataset.grp;
  const focusKey = document.activeElement && document.activeElement.closest && document.activeElement.closest('.pf')
    ? rowKey(document.activeElement.closest('.pf')) : null;
  const caret = document.activeElement && document.activeElement.id === 'pfq' ? document.activeElement.selectionStart : null;
  v.innerHTML = strip + '<div class="prfiles"><div class="ptree" id="ptree">' +
    '<div class="pfsearch"><input id="pfq" type="search" autocomplete="off" spellcheck="false" placeholder="search files…" aria-label="Search the changed files" ' +
      'title="Type parts of a file name or folder. Esc clears." value="' + escA(prFileQ[p.key] || '') + '">' +
      '<span id="pfcount" role="status">' + countText() + '</span></div>' +
    '<div id="ptrows">' + tree + '</div></div>' +
    '<div class="tsplit" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Divider between the file list and the diff" ' +
    'title="Drag to resize the file list. Double-click: default width."></div>' +
    '<div class="pdiff"><div class="pdhead"><span class="pdpath" title="' + escA(cur.path) + '">' + esc(cur.path) + '</span>' +
      '<span class="add">+' + cur.add + '</span><span class="del">−' + cur.del + '</span>' +
      '<button data-full title="Click to show ' + (diffFull ? 'only the changes' : 'the whole file') + '">' +
        (diffFull ? 'Whole file' : 'Changes only') + '</button>' +
      '<button data-split title="Click to show ' + (diffSplit ? 'one column' : 'side by side') + '">' +
        (diffSplit ? 'Side by side' : 'One column') + '</button>' +
      '<button class="flagbtn" data-flag="' + escA(cur.path) + '" aria-pressed="' + isRecheck(p, cur) + '" title="Come back to this file later (F)">⚑ Recheck</button>' +
      '<label><input type="checkbox" data-seen="' + escA(cur.path) + '"' + (isViewed(p, cur) ? ' checked' : '') + '> Viewed</label></div>' +
    '<div class="pdmain"><div class="pdbody' + (showMono ? ' monoon' : '') + '" tabindex="0" aria-label="diff">' +
      (showMono ? '<div class="mono" id="mono"></div>'
      : cur.binary ? '<div class="dim">Binary file — no diff to show.</div>'
      : cur.noPatch ? '<div class="dim">GitHub sends no diff for this file (binary or too large).</div>'
      : !cur.hunks.length && !pureRename ? '<div class="dim">' + (cur.st === 'R' ? 'Renamed, no content changes.' : 'No content changes.') + '</div>'
      : mono && !monaco ? '<div class="dim">Loading VS Code’s diff view…</div>'
      : big ? '<div class="dim">Large diff (' + cur.n + ' lines). <button id="showbig">Show it</button></div>'
      : wantFull && cur.full === undefined ? '<div class="dim">Loading the whole file…</div>'
      : (wantFull && cur.fullErr ? '<div class="dim">⚠️ Could not load the whole file (' + esc(cur.fullErr) +
          '). Showing the changes only.</div>' : '') +
        diffHtml(wantFull && cur.full ? { hunks: cur.full } : cur)) + '</div>' +
      (showMono ? '' : '<div class="druler" aria-hidden="true" title="Where the changes are. Click or drag to move there."></div>') + '</div></div></div>';
  if (monoEd) { monoEd.dispose(); monoEd.models.forEach((m) => m.dispose()); monoEd = null; }
  if (showMono) { mountMonaco(cur, keepTop); diffShown[p.key] = view; }
  byId('ptree').style.width = treeW || (treeWidth ? treeWidth + 'px' : '');
  const body = v.querySelector('.pdbody'), tab = body.querySelector('.dtab');
  // size the two sides now: done later by the observer, the rewrap moves the lines after the jump
  body.querySelectorAll('.dwrap').forEach((w) => { w.dataset.obs = '1'; splitObs.observe(w); layoutSplit(w); });
  if (tab) {
    if (keepTop != null) body.scrollTop = keepTop;
    else {
      diffShown[p.key] = view;
      const first = tab.querySelector('td.a, td.d');
      if (first) body.scrollTop += first.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 4;
    }
    bindRuler(body, v.querySelector('.druler'));
  }
  byId('ptree').scrollTop = treeTop;
  // keyboard: ↑/↓ move, Enter opens a file or folds a folder, Space marks it viewed
  const back = focusKey && [...v.querySelectorAll('.pf')].find((r) => rowKey(r) === focusKey);
  if (back) back.focus({ preventScroll: true });
  const search = byId('pfq');
  // a repaint (a new local change, a file opened) must not take the box away from the typing
  if (caret != null) { search.focus({ preventScroll: true }); search.setSelectionRange(caret, caret); }
  // searching repaints only the tree: the open diff stays as it is
  const searchFiles = (text) => {
    prFileQ[p.key] = text;
    const rowsBox = byId('ptrows');
    rowsBox.innerHTML = treeHtml();
    bindRows(rowsBox);
    byId('pfcount').textContent = countText();
    byId('ptree').scrollTop = 0;
  };
  search.addEventListener('input', () => searchFiles(search.value));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) {   // only a second Esc leaves Files changed
      e.stopPropagation();
      search.value = '';
      searchFiles('');
    } else if (e.key === 'Enter') {
      const first = byId('ptrows').querySelector('[data-file]');
      if (first) first.click();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();   // the tree's own handler would move one row further
      const first = byId('ptrows').querySelector('.pf');
      if (first) first.focus();
    }
  });
  byId('ptree').addEventListener('keydown', (e) => {
    const rows = [...byId('ptree').querySelectorAll('.pf')];
    const i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const r = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (r) r.focus();
      else if (e.key === 'ArrowUp') byId('pfq').focus();
    } else if (e.key === 'Enter') { e.preventDefault(); rows[i].click(); }
    else if (e.key === ' ') {
      e.preventDefault();
      const cb = rows[i].querySelector('input');
      if (!cb) { rows[i].click(); return; }
      cb.checked = !cb.checked; cb.dispatchEvent(new Event('change'));
    } else if ((e.key === 'f' || e.key === 'F') && rows[i].dataset.file) {
      e.preventDefault(); rows[i].querySelector('.flag').click();
    }
  });
  const markSeen = (list, on) => {
    const k = marksKey(p), m = prViewed[k] = prViewed[k] || {}, r = prRecheck[k] = prRecheck[k] || {};
    for (const f of list) { if (on) { m[f.path] = f.hash; delete r[f.path]; } else delete m[f.path]; }
    saveViewed(); saveRecheck(); paintMarks();
  };
  const markRecheck = (f, on) => {
    const k = marksKey(p), m = prViewed[k] = prViewed[k] || {}, r = prRecheck[k] = prRecheck[k] || {};
    if (on) { r[f.path] = true; delete m[f.path]; } else delete r[f.path];
    saveViewed(); saveRecheck(); paintMarks();
  };
  // only the marks and the count change: rebuilding the tree and the diff made the screen flicker
  const paintMarks = () => {
    v.querySelectorAll('[data-flag]').forEach((b) => {
      const f = files.find((x) => x.path === b.dataset.flag), on = !!f && isRecheck(p, f);
      b.setAttribute('aria-pressed', String(on));
      if (b.classList.contains('flag')) b.closest('.pf').classList.toggle('rk', on);
    });
    v.querySelectorAll('[data-seen]').forEach((cb) => {
      const f = files.find((x) => x.path === cb.dataset.seen);
      if (f) cb.checked = isViewed(p, f);
    });
    v.querySelectorAll('[data-seendir]').forEach((cb) => {
      const all = files.filter((x) => x.path.startsWith(cb.dataset.seendir + '/') && fileShown(x)), n = all.filter((x) => isViewed(p, x)).length;
      cb.checked = n === all.length; cb.indeterminate = n > 0 && n < all.length;
    });
    if (byId('rseen')) byId('rseen').textContent = marksText(p, files);
  };
  // scope is the whole view on a full paint, only the tree when a folder folds
  const bindRows = (scope) => {
    scope.querySelectorAll('[data-file]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.matches('input')) return;
      prFile[p.key] = el.dataset.file; drawFilesView(p);
    }));
    scope.querySelectorAll('[data-flag]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const f = files.find((x) => x.path === el.dataset.flag);
      if (f) markRecheck(f, !isRecheck(p, f));
    }));
    scope.querySelectorAll('[data-seen]').forEach((el) => el.addEventListener('change', () =>
      markSeen(files.filter((x) => x.path === el.dataset.seen), el.checked)));
    scope.querySelectorAll('[data-seendir]').forEach((el) => {
      el.indeterminate = !!el.dataset.some;
      el.addEventListener('change', () =>
        markSeen(files.filter((x) => x.path.startsWith(el.dataset.seendir + '/') && fileShown(x)), el.checked));
    });
    // folding a folder or a group repaints only the tree: the open diff stays as it is
    const repaintTree = (attr, key) => {
      const pt = byId('ptree'), top = pt.scrollTop;
      const rowsBox = byId('ptrows');
      rowsBox.innerHTML = treeHtml();
      bindRows(rowsBox);
      pt.scrollTop = top;
      const row = [...pt.querySelectorAll('[data-' + attr + ']')].find((r) => r.dataset[attr] === key);
      if (row) row.focus({ preventScroll: true });
    };
    scope.querySelectorAll('[data-dir]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.matches('input') || fileQ()) return;   // a search keeps every folder open
      const d = el.dataset.dir;
      closed.has(d) ? closed.delete(d) : closed.add(d);
      repaintTree('dir', d);
    }));
    scope.querySelectorAll('[data-grp]').forEach((el) => el.addEventListener('click', () => {
      if (fileQ()) return;
      const g = el.dataset.grp;
      closedGroups.has(g) ? closedGroups.delete(g) : closedGroups.add(g);
      try { localStorage.setItem('dash-closed-groups', JSON.stringify([...closedGroups])); } catch {}
      repaintTree('grp', g);
    }));
  };
  bindRows(v);
  bindStrip(p, v);
  if (v.querySelector('.pf.fresh')) setTimeout(() => v.querySelectorAll('.pf.fresh').forEach((r) => r.classList.remove('fresh')), FRESH_MS);
  v.querySelectorAll('[data-split]').forEach((el) => el.addEventListener('click', () => {
    diffSplit = !diffSplit;
    try { localStorage.setItem('dash-diff-split', diffSplit ? '1' : '0'); } catch {}
    drawFilesView(p);
  }));
  v.querySelectorAll('[data-full]').forEach((el) => el.addEventListener('click', () => {
    diffFull = !diffFull;
    try { localStorage.setItem('dash-diff-full', diffFull ? '1' : '0'); } catch {}
    drawFilesView(p);
  }));
  if (byId('showbig')) byId('showbig').addEventListener('click', () => { cur.show = true; drawFilesView(p); });
}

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
// --- merged card ---
// When the open plan's PR is merged, a card on the right says so and offers the git step that is
// left (remove the worktree and the auto/ branch) and "Okay, close", which closes the tab. A plan
// whose card you closed keeps it closed (kept in this browser).
const MERGED_CARD_DAYS = 7;
/** True when the merged card shows for p: its PR is merged, you did not close the card, and the
 *  worktree is still on disk or the merge is at most MERGED_CARD_DAYS old (old plans stay quiet). */
function mergedCardShows(p, closed, now) {
  if (!p || !p.pr || p.pr.state !== 'MERGED' || closed.has(p.key)) return false;
  const at = Date.parse(p.pr.mergedAt || '');
  return !!p.worktree || (!isNaN(at) && now - at < MERGED_CARD_DAYS * 86400000);
}
const mergedClosed = new Set();
try { for (const k of JSON.parse(localStorage.getItem('dash-merged-ok') || '[]')) mergedClosed.add(k); } catch {}
const mergedOut = {};   // the cleanup output per plan key, shown in the card
let mergedBusy = null;  // the key whose cleanup runs now
const mergedSmall = new Set();   // plans whose card you hid with –, until the page reloads
/** Gives the merged line of a plan, worktree or upgrade run whose PR is merged (empty otherwise):
 *  the base and time of the merge, the "Merged card" button and the GitHub link. All detail views use it. */
const mergedLine = (p) => p && p.pr && p.pr.state === 'MERGED' ? '<div class="mergedline"><span>✓ PR #' + p.pr.number +
  ' was merged into <code>' + esc(p.pr.base || '?') + '</code>' + (p.pr.mergedAt ? ' on ' + esc(new Date(p.pr.mergedAt).toLocaleString()) : '') +
  '</span>' + mergedCardButton(p) + '<a href="' + escA(p.pr.url) + '" target="_blank" rel="noopener" title="Open the PR on GitHub">' + GITHUB_SVG + ' GitHub</a></div>' : '';
/** Gives the "Merged card" button for the plan's merged line: it shows the card again after – hid it. */
const mergedCardButton = (p) => mergedCardShows(p, mergedClosed, Date.now())
  ? '<button class="mini" data-mcopen="' + escA(p.key) + '" title="Show the merged card: clean up, or close the plan">Merged card</button>' : '';
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-mcopen]');
  if (!b) return;
  mergedSmall.delete(b.dataset.mcopen);
  const p = find(b.dataset.mcopen);
  if (p) paintMergedCard(p);
});
function paintMergedCard(p) {
  const M = byId('mergedcard');
  if (!M) return;
  if (!mergedCardShows(p, mergedClosed, Date.now())) { M.hidden = true; M.dataset.sig = ''; return; }
  const canClean = p.kind !== 'wt' && p.hasPipeline && p.worktree;
  const out = mergedOut[p.key], small = mergedSmall.has(p.key);
  const sig = [p.key, p.pr.number, canClean, mergedBusy === p.key, out ? out.text : '', small].join('|');
  if (M.dataset.sig === sig && !M.hidden) return;
  M.dataset.sig = sig;
  // made small: the card goes away, and the "Merged card" button in the plan's merged line brings it back
  if (small) { M.hidden = true; return; }
  M.innerHTML = '<div class="mchead"><h3>✓ PR #' + esc(String(p.pr.number)) + ' is merged</h3>' +
      '<button class="mcmin" id="mcMin" title="Hide the card to read the plan under it. The Merged card button in the merged line shows it again." aria-label="Hide the card">–</button></div>' +
    '<div class="mcname">' + esc(projLook(p.project).short) + ' · ' + esc(tabTitle(p)) + '</div>' +
    '<div class="dim">Into <code>' + esc(p.pr.base || '?') + '</code>' +
      (p.pr.mergedAt ? ' · ' + esc(new Date(p.pr.mergedAt).toLocaleString()) : '') + '</div>' +
    (canClean ? '<div class="dim" title="' + escA('Removes the worktree and the branch auto/' + p.slug + '. The run report stays. It refuses when the worktree has changes that are not committed.') +
        '">The worktree and its branch are still on this Mac.</div>'
      : p.kind === 'wt' ? '<div class="dim">Remove this worktree by hand when you no longer need it.</div>'
      : p.kind === 'upgrade' ? '<div class="dim">The chat of this upgrade run moves to the archived list.</div>'
      : '<div class="dim">Nothing left to clean up on this Mac.</div>') +
    (out ? '<pre class="' + (out.ok ? '' : 'bad') + '">' + esc(out.text) + '</pre>' : '') +
    '<div class="crow">' +
      (canClean ? '<button id="mcClean" title="Removes the worktree and its auto/ branch; the run report stays"' +
        (mergedBusy === p.key ? ' disabled>⏳ Cleaning up…' : '>🧹 Clean up') + '</button>' : '') +
      '<button class="primary" id="mcOk" title="' + (p.kind === 'upgrade' ? 'Closes this card and the tab of the upgrade run.' : 'Closes this card and the plan\u2019s tab. The plan stays in done/.') + '">Okay, close</button></div>';
  M.hidden = false;
  placeMergedCard();
  byId('mcMin')?.addEventListener('click', () => { mergedSmall.add(p.key); paintMergedCard(p); });
  byId('mcOk')?.addEventListener('click', () => mergedOkay(p.key));
  byId('mcClean')?.addEventListener('click', () => mergedCleanup(p));
}
// Drag the card by its title row. The place is kept in this browser (localStorage dash-merged-pos);
// until you move it, the card stays at its CSS place (top right, left of the chat).
let mergedPos = null;
try { mergedPos = JSON.parse(localStorage.getItem('dash-merged-pos') || 'null'); } catch {}
/** Puts the merged card at the place you dragged it to, kept inside the window (noteClamp). */
function placeMergedCard() {
  const M = byId('mergedcard');
  if (!M || M.hidden || !mergedPos) return;
  const at = noteClamp(mergedPos.x, mergedPos.y, M.offsetWidth, M.offsetHeight, window.innerWidth, window.innerHeight);
  M.style.left = at.x + 'px'; M.style.top = at.y + 'px'; M.style.right = 'auto';
}
byId('mergedcard')?.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.mchead') || e.target.closest('button')) return;
  e.preventDefault();
  const M = byId('mergedcard'), r = M.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const move = (ev) => { mergedPos = { x: ev.clientX - dx, y: ev.clientY - dy }; placeMergedCard(); };
  document.body.classList.add('notedrag');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    try { localStorage.setItem('dash-merged-pos', JSON.stringify(mergedPos)); } catch {}
  }, { once: true });
});
window.addEventListener('resize', placeMergedCard);
/** Closes the merged card of key for good, and closes its tab (or the plan when it has no tab). */
function mergedOkay(key) {
  mergedClosed.add(key);
  try { localStorage.setItem('dash-merged-ok', JSON.stringify([...mergedClosed].slice(-300))); } catch {}
  byId('mergedcard').hidden = true;
  if (shownTabs().includes(key)) closeSession(key);
  else if (selected === key) goHome();
}
/** Runs the project's --cleanup for p (worktree + auto/ branch; the run report stays) and shows its output in the card. */
async function mergedCleanup(p) {
  if (mergedBusy) return;
  mergedBusy = p.key; paintMergedCard(p);
  let r;
  try {
    r = await answer(await fetch('/api/cleanup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, artifacts: false }) }));
  } catch (e) { r = { ok: false, output: 'The dashboard server did not answer: ' + e.message }; }
  mergedOut[p.key] = { ok: !!r.ok, text: r.output || (r.ok ? 'Cleaned up.' : r.error || 'The cleanup failed.') };
  mergedBusy = null;
  const now = find(p.key);
  if (selected === p.key && now) paintMergedCard(now);
  refresh();
}
// --- end merged card ---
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
// --- launcher setup dialog (generic projects): pick a skill/script or write a command ---
// back: where ‹ Back and a save return to (the settings panel, the setup guide), or null
async function openLauncherSetup(projName, back) {
  logKey = null;
  setBack(back || null);
  byId('logtitle').textContent = '⚙ launchers — ' + projName;
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">scanning ' + esc(projName) + ' .claude folder…</div>';
  const d = await (await fetch('/api/discover?project=' + projName)).json();
  const proj = state.find((s) => s.name === projName) || { launchers: [] };
  const HEADLESS = ' --permission-mode acceptEdits --verbose --output-format stream-json';
  const tplSkill = (s) => 'claude -p "/' + s + ' {plan}"' + HEADLESS;
  const tplScript = (s) => s === 'run-skill.sh' ? 'bash .claude/scripts/run-skill.sh implement {plan}'
    : (s.endsWith('.sh') ? 'bash' : 'node') + ' .claude/scripts/' + s + ' {plan}';
  const tplGeneric = 'claude -p "Read the plan at {plan} and implement it in this repository. '
    + 'Follow the repo conventions and existing patterns. Run the relevant tests. '
    + 'Do not push, do not create PRs." ' + HEADLESS.trim();
  let h = '<div class="setup">';
  h += '<p class="hint"><b>What is a launcher?</b> The exact shell command the ▶ Launch button runs ' +
    'for a plan of this project — nothing runs until you launch a plan. Picking an option below only ' +
    '<b>pre-fills the command box</b> at the bottom; review or edit it there, give it a label, then save. ' +
    'You can save several (e.g. “Implement only”, “Implement + test”) and choose one per plan at launch time.</p>';
  if (d.hasPipeline)
    h += '<p style="border:1px solid var(--warn);border-radius:9px;padding:8px 12px;color:var(--warn)">' +
      '⚡ <b>This project has auto-pipeline.sh</b> — its plans launch through the pipeline ' +
      '(in the modes the script offers), and launchers here are <b>ignored</b>. ' +
      'You only need launchers for projects without the pipeline.</p>';
  h += '<p style="margin-top:10px"><b>Existing launchers</b> — what ▶ Launch currently offers (✕ deletes immediately):</p>';
  h += (proj.launchers || []).length
    ? (proj.launchers || []).map((l, i) =>
        '<div class="lrow"><span class="chip x" data-dl="' + i + '">✕</span><b>' +
        esc(l.label || 'launcher ' + (i + 1)) + '</b> — ' + esc(l.cmd) + '</div>').join('')
    : '<p class="dim">none yet — plans of this project cannot be launched until one is saved</p>';
  h += '<p style="margin-top:14px"><b>Add a launcher</b> — pick a starting point, then edit the command:</p>';
  const opt = (val, lab, desc) => '<div class="opt"><input type="radio" name="tpl" value="' +
    esc(val).replace(/"/g, '&quot;') + '" id="o' + (oid++) + '"><label for="o' + (oid - 1) + '">' + lab +
    (desc ? '<br><span class="dim" style="font-size:11px">' + desc + '</span>' : '') + '</label></div>';
  let oid = 0;
  if ((d.skills || []).length) {
    h += '<p class="dim">Skills in this repo — each runs headless as <code>claude -p "/skill {plan}"</code>:</p>';
    for (const s of d.skills) h += opt(tplSkill(s.name), '<code>/' + esc(s.name) + '</code>', esc(s.desc));
  }
  if ((d.scripts || []).length) {
    h += '<p class="dim">Scripts in this repo — run directly with the plan path as argument:</p>';
    for (const s of d.scripts) h += opt(tplScript(s.name), '<code>' + esc(s.name) + '</code>', esc(s.desc));
  }
  h += '<p class="dim">Or, for a repo with no skills at all:</p>';
  h += opt(tplGeneric, 'Generic headless Claude',
    'Plain claude session: reads the plan, implements it following repo conventions, runs tests, never pushes.');
  h += '<p style="margin-top:10px" class="dim">Command ({plan} = absolute plan path, {root} = repo root, {slug} = plan name):</p>';
  h += '<textarea id="lcmd"></textarea>';
  h += '<p style="margin-top:8px"><input type="text" id="llabel" placeholder="label, e.g. Implement headless" size="30"> ';
  h += '<button class="primary" id="lsave">💾 Save launcher</button></p>';
  h += '</div>';
  byId('logbody').innerHTML = h;
  byId('logbody').querySelectorAll('input[name=tpl]').forEach((el) =>
    el.addEventListener('change', () => { byId('lcmd').value = el.value; }));
  byId('logbody').querySelectorAll('[data-dl]').forEach((el) =>
    el.addEventListener('click', async () => {
      const ls = (proj.launchers || []).filter((_, i) => i !== +el.dataset.dl);
      await post('/api/launchers', { project: projName, launchers: ls });
      await refresh(); openLauncherSetup(projName, back);
    }));
  byId('lsave').addEventListener('click', async () => {
    const cmd = byId('lcmd').value.trim();
    if (!cmd) return alert('Pick a template or write a command first.');
    const ls = [...(proj.launchers || []),
      { label: byId('llabel').value.trim() || 'launcher', cmd }];
    await post('/api/launchers', { project: projName, launchers: ls });
    await refresh();
    if (back) back();
    else { dropLogForm(); closeLog(); renderDetail(false); }
  });
}
// --- settings panel: edit the project registry from the app ---
const escA = (x) => esc(x).replace(/"/g, '&quot;');
// the "bootstrap update" chip of an outdated project: it starts the unattended upgrade
// (POST /api/bootstrap-upgrade) and then shows the state of that run
function bootstrapUpgradeChip(project, sp) {
  return bootstrapRunChip(project, sp, sp.bootstrapRun || null);
}
/** Gives the buttons of the last upgrade run on the project row, also when the project is up to date:
 *  📄 opens its report, 💬 opens its Claude session as a chat. */
function bootstrapRunButtons(project, sp) {
  const run = sp.bootstrapRun || null, up = sp.upgradeChat || null;
  // the run report (upgrade-run.mjs writes it when a run ends): the result and the command that continues the Claude session
  const report = run && /^[0-9a-f]{16}$/.test(String(run.hash)) && ['pr', 'committed', 'failed'].includes(run.state)
    ? '<button class="pbtn" data-bsreport="' + escA(project) + '" data-hash="' + escA(run.hash) +
      '" title="the upgrade report and the command that continues its Claude session" aria-label="Upgrade report">📄</button>' : '';
  // an archived upgrade chat (its PR is merged or closed) is in the archived list only
  const chat = up && !up.archived ? '<button class="pbtn' + (up.chatting ? ' live' : '') + '" data-upchat="' + escA(project + '/' + up.slug) +
    '" title="Chat with the Claude session of the upgrade run (' + escA(up.hash) + ')" aria-label="Upgrade chat">💬</button>' : '';
  return report + chat;
}
/** Shows the upgrade run of an upgrade chat item like a worktree: its PR (the same PR view and Files tab),
 *  where it ran, and its run report. The chat panel beside it is the run's Claude session. */
function renderUpgradeDetail(p, loadPr0) {
  const withPr = !!p.pr;
  byId('detail').innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)} / bootstrap upgrade</div>
      <h2 class="fname">${esc(p.slug)}</h2>
      <div class="subtitle">${inline(p.title)}</div></div>
      <div class="btns" id="actions"></div></div>
    ${withPr ? '<div class="prtabsrow"><div class="prtabs"></div><span class="btns" id="ract"></span></div>' : ''}
    <div class="metabox" style="flex-direction:column;align-items:stretch;gap:4px">
      <div><b>Session:</b> <code>${esc(p.session)}</code>${p.endedAt ? ' <span class="dim">· the run ended ' + esc(chatTime(p.endedAt)) + '</span>' : ''}</div>
      <div><b>Run folder:</b> <code>${esc(p.runDir)}</code> <span class="dim">${p.runFolderGone ? '(cleaned by the OS: the chat makes it again, empty)' : '(current/, stage/, merged/, decisions.json)'}</span></div>
      ${p.wtPath ? '<div><b>Worktree:</b> <code>' + esc(p.wtPath) + '</code></div>' : ''}
      ${p.branch ? '<div><b>Branch:</b> <code>' + esc(p.branch) + '</code></div>' : ''}
    </div>
    <div id="sessbox"><details id="upreport"><summary>📄 Run report</summary><div class="mdc"><div class="dim">loading report…</div></div></details></div>
    ${!withPr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '.</div>' : ''}
    ${mergedLine(p)}
    ${withPr ? '<div id="prview" class="pvpr"></div>'
      : '<div class="summary dim">No PR for <code>' + esc(p.branch || p.slug) + '</code>' + (p.state === 'failed' ? ': the run failed.' : ' yet.') + '</div>'}`;
  document.body.classList.remove('review');
  bindPrTabs(p);
  const key = p.key;
  fetch('/api/report?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug))
    .then((r) => (r.ok ? r.text() : '')).catch(() => '').then((t) => {
      const box = selected === key && byId('upreport');
      if (!box) return;   // another item opened meanwhile
      // the PR view shows the PR body, and the chat is the session: the report keeps only the run facts
      const facts = t.replace(/^# .*\n/, '').replace(/\n## (Continue the Claude session|PR body)[\s\S]*$/, '').trim();
      box.querySelector('.mdc').innerHTML = facts ? md(facts) : '<div class="dim">No report for this run.</div>';
    });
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
/** Shows a project chat of the ⌘N sheet: its kind, when it started, and Archive (or Unarchive). The chat panel beside it is the chat. */
function renderProjectChatDetail(p) {
  byId('detail').innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)} / chat</div>
      <h2 class="fname pctitle">${esc(p.title)}</h2>
      <div class="subtitle dim">${p.type === 'plan' ? 'New plan' : 'Question'} · started ${esc(chatTime(p.createdAt))} · in the repo root</div></div>
      <div class="btns" id="actions">${p.archived
        ? '<button id="pcArch" data-arch="0" title="Show this chat in the Chats section of ' + escA(p.project) + ' again">↩ Unarchive</button>'
        : '<button id="pcArch" data-arch="1" title="Take this chat out of the sidebar. A search finds it in 📦 Archived; the transcript stays.">📦 Archive chat</button>'}</div></div>`;
  document.body.classList.remove('review');
  byId('pcArch').addEventListener('click', async () => {
    const archived = byId('pcArch').dataset.arch === '1';
    const r = await post('/api/project-chat/archive', { project: p.project, slug: p.slug, archived });
    if (!r || !r.ok) return;
    if (archived) closeSession(p.key);
    refresh();
  });
}
/**
 * Gives the run strip group of the bootstrap upgrade run of project `sp`, or null when the strip does not show it:
 * 'live' (it runs), 'bad' (it failed and the project is still outdated, or its open PR is of older templates:
 * `stale: true`) or 'ok' (its draft PR waits for a review, or the PR is merged and the main checkout needs a pull).
 * It uses the same rules as bootstrapRunChip; only the STALE row is the strip's own (the chip then offers a new run).
 * @returns {{ group: 'live' | 'bad' | 'ok', sub: string, stale?: true } | null}
 */
function upgradeStripOf(sp) {
  const run = sp && sp.bootstrapRun;
  if (!run) return null;
  if (run.state === 'running') return { group: 'live', sub: run.step ? 'step ' + run.step : '' };
  if (sp.bootstrap !== 'outdated') return null;   // the project is up to date: an old run needs nothing
  if (run.state === 'failed') return { group: 'bad', sub: 'FAILED: ' + (run.error || 'see the report') };
  if (run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState === 'MERGED')
    return { group: 'ok', sub: 'PR MERGED — pull the main checkout (git pull)' };
  if (run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState !== 'CLOSED')
    return { group: 'ok', sub: 'PR OPEN — ' + run.pr.url };
  // an open PR of older templates: a new run opens a newer PR and closes this one
  if (run.state === 'pr' && run.pr && /^[0-9a-f]{16}$/.test(String(run.hash)) && /^[0-9a-f]{16}$/.test(String(sp.bootstrapHash))
    && run.hash !== sp.bootstrapHash && run.prState === 'OPEN')
    return { group: 'bad', sub: 'STALE — the templates or the answers changed since PR #' + run.pr.number + '. Start the upgrade again.', stale: true };
  return null;
}
function bootstrapRunChip(project, sp, run) {
  if (run && run.state === 'running')
    return '<span class="chip warn" title="the upgrade runs in a worktree (step ' + escA(run.step || '') + ')">upgrading…</span>';
  if (run && run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState !== 'CLOSED' && run.prState !== 'MERGED') {
    // the run's chat shows the PR (body, Files tab) beside its Claude session: the chip opens it there;
    // with no chat for this run, the chip opens the PR on GitHub
    const up = sp.upgradeChat;
    if (up && !up.archived && up.hash === run.hash)
      return '<span class="chip warn x" data-upchat="' + escA(project + '/' + up.slug) + '" title="open the upgrade: its PR and the chat with its Claude session">upgrade PR #' +
        esc(String(run.pr.number)) + '</span>';
    return '<a class="chip warn x" data-bspr="1" href="' + escA(run.pr.url) + '" target="_blank" rel="noopener" title="open the draft PR of the upgrade">upgrade PR #' +
      esc(String(run.pr.number)) + '</a>';
  }
  // merged on GitHub, not pulled yet: a new run would fail ("push or pull .claude/bootstrap.json first")
  if (run && run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState === 'MERGED')
    return '<span class="chip warn" title="upgrade PR #' + escA(String(run.pr.number)) +
      ' is merged: pull the main checkout (git pull)">upgrade merged — pull</span>';
  if (run && run.state === 'failed')
    return '<span class="chip bad x" data-bsupgrade="' + escA(project) + '" title="' + escA(run.error || 'the upgrade failed') +
      ' — click to start again">upgrade failed</span>';
  return '<span class="chip warn x" data-bsupgrade="' + escA(project) + '" title="upgrade in a worktree and open a draft PR">bootstrap update ▶</span>';
}
/**
 * The "Collect template updates" chip of the collector repo's card (sp.bootstrapCollect, only on that card):
 * 📄 opens the report of the last run once it ended; the chip shows the run, its PR, a failure to retry,
 * a run to resume (bc.resume), or the newest pending wave to collect (POST /api/bootstrap-collect).
 */
function bootstrapCollectChip(project, sp) {
  const bc = sp.bootstrapCollect;
  if (!bc) return '';
  const run = bc.run || null, wave = bc.wave || null;
  // the report slug: from the branch, or (a run that failed before it picked its branch) the round-1 slug of its wave
  const m = run && (/^auto\/bootstrap-collect-([0-9a-f]{16}(?:-\d+)?)$/.exec(String(run.branch || '')) || /^([0-9a-f]{16})$/.exec(String(run.hash || '')));
  const report = m && ['pr', 'committed', 'failed', 'same'].includes(run.state)
    ? '<button class="pbtn" data-bsreport="' + escA(project) + '" data-hash="' + escA(m[1]) + '" data-kind="bootstrap-collect"' +
      ' title="the collector report: the projects behind each alias and the updates left out" aria-label="Collector report">📄</button>' : '';
  let chip = '';
  if (run && run.state === 'running')
    chip = '<span class="chip warn" title="the collector runs in a worktree (step ' + escA(run.step || '') + ')">collecting…</span>';
  else if (run && run.state === 'pr' && run.pr && run.prState !== 'MERGED' && run.prState !== 'CLOSED')
    chip = '<a class="chip warn x" data-bspr="1" href="' + escA(run.pr.url) + '" target="_blank" rel="noopener" title="open the draft PR of the collector">collect PR #' +
      esc(String(run.pr.number)) + '</a>';
  // a retry repeats the wave of the failed run (its own hash), else the newest pending wave
  else if (run && run.state === 'failed')
    chip = '<span class="chip bad x" data-bscollect="' + escA(/^[0-9a-f]{16}$/.test(String(run.hash || '')) ? run.hash : wave ? wave.hash : '') + '" title="' + escA(run.error || 'the collector failed') +
      ' — click to start again">collect failed</span>';
  // the last run left its branch unfinished (for example committed, not pushed): a start resumes it first
  else if (bc.resume)
    chip = '<span class="chip warn x" data-bscollect="' + escA(wave ? wave.hash : '') + '" title="the last collector run left ' +
      escA(String(run && run.branch || 'its branch')) + ' unfinished: a click publishes it or records its PR">resume collect ▶</span>';
  else if (wave)
    chip = '<span class="chip warn x" data-bscollect="' + escA(wave.hash) + '" title="write the template updates of ' + escA(String(wave.projects)) +
      ' project' + (wave.projects === 1 ? '' : 's') + ' into the templates and open one draft PR">Collect template updates (' + esc(String(wave.updates)) + ') ▶</span>';
  return report + chip;
}
/** Opens the report of an upgrade run (or, with kind 'bootstrap-collect', a collector run) in the side pane, with a copy row for the command that continues its Claude session. */
async function openUpgradeReport(project, hash, kind = 'bootstrap-upgrade') {
  logKey = null;   // no 5 s reload: the report does not change after the run ended
  setBack(null);
  const title = (kind === 'bootstrap-collect' ? 'collector report: [' : 'upgrade report: [') + project + '] ' + hash;
  byId('logtitle').textContent = title;
  byId('logpane').classList.add('open');
  const el = byId('logbody');
  el._raw = null;
  el.innerHTML = '<div class="setup">loading report…</div>';
  const t = await (await fetch('/api/report?project=' + encodeURIComponent(project) + '&slug=' + encodeURIComponent(kind + '-' + hash))).text();
  if (byId('logtitle').textContent !== title) return;   // another pane opened meanwhile
  el.innerHTML = '<div class="mdc logmd">' + md(t) + '</div>';
  const cmd = (t.match(/^mkdir -p .* && claude --resume [0-9a-f-]+$/m) || [])[0];
  if (cmd) {
    const box = document.createElement('div');
    box.className = 'metabox'; box.style.flexDirection = 'column'; box.style.alignItems = 'stretch';
    addCopyRow(box, 'Continue the Claude session of this upgrade in a terminal:', cmd);
    el.prepend(box);
  }
}
// true while the settings form shows edits that are not saved yet
let settingsDirty = () => false;
/** Opens the settings form. When the form is already open with unsaved edits, it keeps the form and does not load it again. */
async function openSettings() {
  if (byId('logpane').classList.contains('open') && byId('saveReg') && settingsDirty()) return;
  logKey = null;
  setBack(null);
  byId('logtitle').textContent = '⚙ settings — projects';
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading registry…</div>';
  const [reg, gi] = await Promise.all([
    fetch('/api/registry').then((r) => r.json()),
    // the launch queue's cap and the gate now (docs/plans-dashboard.md, "Launch queue"); null when it cannot be read
    fetch('/api/launch-gate').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  // _orig remembers the saved name so "Edit launchers" works even mid-rename
  const rows = reg.map((e) => ({ ...e, _orig: e.name }));
  const savedRows = JSON.stringify(rows);
  // kept outside render(), which runs again on edits
  let gateMax = gi ? gi.maxRuns : null, gateSaved = gateMax;
  settingsDirty = () => JSON.stringify(rows) !== savedRows || gateMax !== gateSaved;
  const gateHint = () => !gi ? 'The launch gate cannot be read now.'
    : !gi.on ? 'The launch queue is off (the watcher is off): plans start at once.'
    : 'A plan starts only when fewer runs run, the CPU load is below ' + (gi.gate ? gi.gate.cores : '?') +
      ' and more than ' + gi.minFreePct + ' % memory is free. Now: ' + ((gi.gate && gi.gate.reason) || 'room for a run') + '.';
  const render = () => {
    let h = '<div class="setup">';
    h += '<p class="hint">Stored in <code>~/.claude/pipeline-projects.json</code> · paths may start with ~ · ' +
      'changes appear in the list within seconds.</p>';
    if (gi) h += '<div class="pcard"><div class="pcard-body">' +
      '<span class="flabel">Runs at the same time (all projects)</span>' +
      '<input type="number" id="gateMax" min="1" max="50" step="1" value="' + escA(String(gateMax)) + '" aria-label="runs at the same time, all projects">' +
      '</div><div class="pcard-foot">' + esc(gateHint()) + '</div></div>';
    h += '<p class="hint"><b>How launching works:</b> if a repo contains ' +
      '<code>.claude/scripts/auto-pipeline.sh</code>, the dashboard detects it automatically and launches ' +
      'that project\u2019s plans through it (⚡ the script\u2019s own modes, worktrees, reports) — nothing to ' +
      'configure. Repos without it launch plans via the launcher commands you set up per project ' +
      '(⚙ Edit launchers below).</p>';
    rows.forEach((e, i) => {
      const ln = (e.launchers || []).length;
      h += '<div class="pcard">';
      h += '<div class="pcard-head">' +
        '<input type="text" data-f="name" data-i="' + i + '" value="' + escA(e.name || '') +
          '" placeholder="Project name" size="20" aria-label="project name">' +
        '<input type="text" data-f="client" data-i="' + i + '" value="' + escA(e.client || '') +
          '" placeholder="Client" size="12" aria-label="client">' +
        '<input type="text" data-f="group" data-i="' + i + '" value="' + escA(e.group || '') + '" placeholder="Group" size="12" maxlength="40" list="grplist" aria-label="group" title="group — repos that share work get one checklist">' +
        '<input type="text" data-f="watchSubmodules" data-i="' + i + '" value="' + escA([].concat(e.watchSubmodules || []).join(', ')) + '" placeholder="Watch submodules" size="14" aria-label="watch submodules" title="submodule paths to watch, for example contracts — the ☑ Checklist proposes a jump when one is behind">' +
        '<button class="rmbtn" data-rm="' + i + '">Remove</button></div>';
      h += '<div class="pcard-body">' +
        '<span class="flabel">Repo root</span>' +
        '<input type="text" class="mono" data-f="root" data-i="' + i + '" value="' + escA(e.root || '') +
          '" placeholder="~/Workspace/client/repo">' +
        '<span class="flabel">Plans folder</span>' +
        '<input type="text" class="mono" data-f="plansDir" data-i="' + i + '" value="' + escA(e.plansDir || '') +
          '" placeholder="default: &lt;repo root&gt;/.plans">' +
        '<span class="flabel">Done folder</span>' +
        '<input type="text" class="mono" data-f="doneDir" data-i="' + i + '" value="' + escA(e.doneDir || '') +
          '" placeholder="default: &lt;plans folder&gt;/done">' +
        // color + tag on the plan cards; empty means automatic (see projLook)
        '<span class="flabel">Look</span><span class="plook">' +
          '<input type="color" data-col="' + i + '" value="' + escA(e.color || projAutoHex(e._orig || '')) +
            '" aria-label="project color" title="project color on cards and the plan header">' +
          '<input type="text" data-f="short" data-i="' + i + '" value="' + escA(e.short || '') + '" maxlength="12"' +
            ' placeholder="' + escA(e._orig ? projLook(e._orig).short : 'tag') + '" aria-label="short tag">' +
          (e.color ? '<button class="pbtn" data-colauto="' + i + '" title="go back to the automatic color">↺ auto</button>'
            : '<span class="dim">auto</span>') + '</span>' +
        '</div>';
      h += '<div class="pcard-foot">' +
        (e._hasPipeline
          ? '⚡ launches via its own auto-pipeline.sh, in the modes it offers — launchers not needed' +
            // on by default: only false is stored (registry autoUpdatePrs)
            ' · <label title="After a PR merges, the dashboard merges the base into the other open auto/ PRs, sets the next version and pushes">' +
            '<input type="checkbox" data-upd="' + i + '"' + (e.autoUpdatePrs === false ? '' : ' checked') +
            '> update open auto/ PRs after a merge</label>'
          : ln + ' launcher' + (ln === 1 ? '' : 's') +
            (e._orig ? ' · <button class="pbtn" data-lset="' + escA(e._orig) + '">⚙ Edit launchers</button>'
                     : ' · save the project first, then configure launchers')) + '</div>';
      h += '</div>';
    });
    h += '<div class="setupbar"><button id="addProj" title="find repos on this machine and add them, with readiness checks">' +
      '＋ Add project</button><button class="pbtn" id="addManual" title="a blank project card: type name, client and paths yourself">' +
      'or type the paths</button>' +
      '<span style="flex:1"></span><button class="primary" id="saveReg">Save changes</button></div>' +
      // the Group boxes suggest the groups that exist, so a typo does not start a second group
      '<datalist id="grplist">' + [...new Set(rows.map((r) => r.group).filter(Boolean))].sort()
        .map((g) => '<option value="' + escA(g) + '">').join('') + '</datalist></div>';
    byId('logbody').innerHTML = h;
    byId('logbody').querySelectorAll('input[data-f]').forEach((el) =>
      el.addEventListener('input', () => { rows[+el.dataset.i][el.dataset.f] = el.value; }));
    byId('logbody').querySelectorAll('input[data-col]').forEach((el) =>
      el.addEventListener('change', () => { rows[+el.dataset.col].color = el.value; render(); }));
    byId('logbody').querySelectorAll('input[data-upd]').forEach((el) =>
      el.addEventListener('change', () => {
        if (el.checked) delete rows[+el.dataset.upd].autoUpdatePrs;
        else rows[+el.dataset.upd].autoUpdatePrs = false;
      }));
    byId('logbody').querySelectorAll('[data-colauto]').forEach((el) =>
      el.addEventListener('click', () => { delete rows[+el.dataset.colauto].color; render(); }));
    byId('logbody').querySelectorAll('[data-rm]').forEach((el) =>
      el.addEventListener('click', () => {
        const nm = rows[+el.dataset.rm].name || 'this project';
        if (!confirm('Remove "' + nm + '" from the dashboard?\n\nThe repo and its plans are untouched — only the registry entry goes away.')) return;
        rows.splice(+el.dataset.rm, 1); render();
      }));
    // the same window as the top-bar "＋ Add project"; unsaved edits here would be lost, so ask first
    byId('addProj').addEventListener('click', () => {
      if (settingsDirty() && !confirm('Leave settings without saving your changes?')) return;
      closeLog(); openGuide(1);
    });
    byId('addManual').addEventListener('click', () => {
      rows.push({ name: '', client: '', root: '', plansDir: '', launchers: [] }); render();
    });
    byId('logbody').querySelectorAll('[data-lset]').forEach((el) =>
      el.addEventListener('click', () => openLauncherSetup(el.dataset.lset, openSettings)));
    const gm = byId('gateMax');
    if (gm) gm.addEventListener('input', () => { gateMax = gm.value === '' ? null : Number(gm.value); });
    byId('saveReg').addEventListener('click', async () => {
      if (gi && gateMax !== gateSaved) {
        const g = await post('/api/launch-gate', { maxRuns: gateMax });
        if (!g.ok) { if (!g.output) alert('⚠️ ' + (g.error || 'The run limit was not saved.')); return; }
        gateSaved = gateMax;
      }
      const r = await post('/api/registry', { projects: rows });
      // the saved form leaves the pane: its edited fields are no unsent work for appStatus()
      if (r.ok) { dropLogForm(); closeLog(); refresh(); }
    });
  };
  render();
}
byId('settingsbtn').addEventListener('click', openSettings);
byId('dashCodeBtn').addEventListener('click', () => post('/api/vscode-dash', {}));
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
  if (tourStep >= 0) {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') tourGo(1);
    else if (e.key === 'ArrowLeft') tourGo(-1);
    return;
  }
  if (byId('demohost') && byId('onb').classList.contains('open') && /^Arrow(Left|Right)$/.test(e.key)) {
    demoScene = Math.min(2, Math.max(0, demoScene + (e.key === 'ArrowRight' ? 1 : -1)));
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
byId('q').addEventListener('input', () => { renderList(); renderBoard(); });
byId('suggestAll').addEventListener('click', openSuggestAll);
byId('collapseAll').addEventListener('click', () => {
  const names = state.map((s) => s.name);
  if (names.every((n) => collapsedProjects.has(n))) collapsedProjects.clear();
  else names.forEach((n) => collapsedProjects.add(n));
  saveCollapsed(); renderList();
});
// --- setup guide: what it does (demo) → pick a project; then a tour of the real screen ---
// Machine checks stay out of sight unless one fails: a list of green ticks is a screen
// with nothing to do on it.
const ONB_STEPS = ['How it works', 'Pick a project'];
let onbStep = 0, onbData = null, onbScan = null, onbScanDir = '', onbScanErr = '', onbCopies = [];
let demoScene = 0, onbPaintedStep = -1;
const onbOpenCards = new Set();   // project roots whose row is expanded
const CHECK_SVG = '<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const mark = (c) => '<span class="mk ' + (c.ok ? 'ok' : c.required ? 'bad' : 'warn') + '">' + (c.ok ? CHECK_SVG : '') + '</span>';
// the open plan's project color as a band on top of the detail pane
function markDetailProject(name) {
  const d = byId('detail');
  d.classList.toggle('pcx', !!name);
  d.style.removeProperty('--ph'); d.style.removeProperty('--pc');
  if (name) { const [k, v] = projLook(name).style.split(':'); d.style.setProperty(k, v); }
}
// with a group, the empty area shows its checklist (renderChecklist); `byUser` is true when the owner asked for it
// (all projects: the group picked last; a group pick: that group; a single-project pick: no checklist)
function renderEmptyDetail(byUser) {
  scopeKey = null;   // a plan opened again after this is checked against the pick again
  syncUrl();
  markDetailProject(null);
  const pickGroup = projScope.startsWith('group:') ? projScope.slice(6) : null;
  if (pickGroup) checkGroup = pickGroup;
  const checklist = !boardOn && ckGroups(state).length && (!projScope || pickGroup);
  // a group checklist keeps its conductor or lead chat (renderChecklist shows it); else the chat area is hidden
  // on Insights the right area is hidden: its chat stream closes too
  if (!checklist || pageNow === 'insights' || (ch && !chatNoPlan(ch.p))) syncChat(null);
  drawHdTabs(null);
  drawSessionTabs();
  document.body.classList.remove('review');
  const d = byId('detail');
  if (checklist) {
    // the checklist stays on screen while its next answer loads: only a first paint shows "loading…"
    if (!(d.firstElementChild && d.firstElementChild.classList.contains('ckmain'))) {
      d.innerHTML = '<div class="ckmain"><span class="dim">loading…</span></div>';
      d._ck = null;
    }
    renderChecklist(byUser);
    return;
  }
  d._ck = null;
  // two or more projects of one client without a group: say what a group is for and where to make one
  const canGroup = state.some((s) => groupOffer(s.client, state));
  d.innerHTML = state.length ? '<span class="dim">Select a plan on the left.</span>' + (canGroup
    ? '<div class="ck-tip"><b>Tip:</b> repos that work on one product can share one checklist: what needs you, what waits, ' +
      'and the goals of the product. Click <b>＋ Group these repos</b> next to a client name on the left.</div>' : '')
    : '<div class="welcome"><h2>Hand off the work. Review the result.</h2><p>Describe a change in a plan ' +
      'file. Claude Code implements and tests it in the background. You come back to a diff.</p>' +
      '<button class="primary" data-guide="">Get started</button></div>';
  byId('detail').querySelectorAll('[data-guide]').forEach((el) => el.addEventListener('click', () => openGuide(0)));
}
function openGuide(step) {
  onbStep = step || 0; onbPaintedStep = -1;
  demoScene = 0;
  byId('onb').classList.add('open');
  renderGuide();
  loadGuide(false);
}
function closeGuide() {
  byId('onb').classList.remove('open');
  try { sessionStorage.setItem('dash-guide-closed', '1'); } catch {}
  refresh();
}
// quiet: a background re-check — repaint only when a check changed, and never while
// the user is typing in one of the guide's inputs
async function loadGuide(rescan, quiet) {
  const scanUrl = '/api/scan' + (onbScanDir ? '?dir=' + encodeURIComponent(onbScanDir) : '');
  const before = JSON.stringify([onbData, onbScan, onbScanErr]);
  try {
    const [o, sc] = await Promise.all([
      fetch('/api/onboarding').then((r) => r.json()),
      rescan || !onbScan ? fetch(scanUrl).then((r) => r.json()) : null,
    ]);
    onbData = o;
    if (sc && sc.error) onbScanErr = sc.error;
    else if (sc) { onbScan = sc; onbScanErr = ''; }
  } catch (e) { if (!quiet) onbScanErr = 'Could not reach the server: ' + e; }
  if (!byId('onb').classList.contains('open')) return;
  if (quiet && (before === JSON.stringify([onbData, onbScan, onbScanErr])
    || byId('onbbody').contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) return;
  renderGuide();
}
// A fix made in another window (a pasted prompt, an edited settings.json) has to show
// up here without a click on "Check again".
let guideBusy = false;
async function recheckGuide() {
  if (guideBusy || onbStep !== 1 || document.hidden || !byId('onb').classList.contains('open')) return;
  guideBusy = true;
  try { await loadGuide(true, true); } finally { guideBusy = false; }
}
setInterval(recheckGuide, 5000);
addEventListener('focus', recheckGuide);
// every copyable string goes through an index, so no text has to survive an attribute
const cp = (t) => { onbCopies.push(t); return onbCopies.length - 1; };
const cmdRow = (t) => '<div class="cmdrow"><code>' + esc(t) + '</code><button class="sm" data-cp="' + cp(t) + '">Copy</button></div>';
function checkHtml(c, projName, root) {
  let h = '<div class="ck">' + mark(c) + '<div class="bd"><span class="lb">' + esc(c.label) + '</span>' +
    (c.required ? '' : '<span class="opt-tag">optional</span>') +
    (c.detail ? '<span class="dt">' + esc(c.detail) + '</span>' : '');
  if (!c.ok) {
    h += '<div class="why">' + esc(c.why || '') + '</div><div class="fix">';
    if (c.fixCmd) h += cmdRow(c.fixCmd);
    if (c.fixPrompt) h += '<details class="pr" data-pk="' + escA((root || '') + '|' + c.label) + '"><summary>Prompt for Claude Code, run in this repo ' +
      '<button class="sm" data-cp="' + cp(c.fixPrompt) + '">Copy prompt</button></summary>' +
      '<div class="promptbox">' + esc(c.fixPrompt) + '</div></details>';
    if (c.action === 'launchers' && projName)
      h += '<button class="sm" data-lset="' + escA(projName) + '">Set up a launcher by hand</button>';
    h += '</div>';
  }
  return h + '</div></div>';
}
function projRow(p, registered) {
  const open = onbOpenCards.has(p.root);
  const missing = p.checks.filter((c) => !c.ok);
  const req = missing.filter((c) => c.required);
  const stateTxt = p.level === 'green' ? 'Ready'
    : p.level === 'amber' ? 'Ready · ' + missing.length + ' tip' + (missing.length === 1 ? '' : 's')
    : 'Needs ' + req.length + ' thing' + (req.length === 1 ? '' : 's');
  let h = '<div class="prow"><div class="prow-head" data-card="' + escA(p.root) + '">' +
    '<div style="flex:1;min-width:0"><div class="prow-name">' + esc(p.name) + '</div>' +
    '<div class="prow-path">' + esc(p.display) + '</div></div>' +
    '<span class="prow-state ' + p.level + '">' + (p.level === 'green' ? CHECK_SVG.replace('<svg', '<svg width="13" height="13"') : '') +
    stateTxt + '</span>' +
    (registered ? '<span class="dim" style="font-size:12px">added</span>'
      : '<button class="sm ' + (p.level === 'red' ? '' : 'primary') + '" data-add="' + escA(p.root) + '">Add</button>') +
    '<span class="dim" style="width:12px">' + (open ? '−' : '+') + '</span></div>';
  if (!open) return h + '</div>';
  h += '<div class="prow-body">' + p.checks.map((c) => checkHtml(c, registered ? p.name : null, p.root)).join('');
  h += '<div class="prow-actions">';
  if (!registered)
    h += '<input data-nm="' + escA(p.root) + '" value="' + escA(p.name) + '" aria-label="project name" title="project name">' +
      '<input data-cl="' + escA(p.root) + '" value="' + escA(p.client) + '" aria-label="client" title="client — groups projects in the sidebar">' +
      // the color it would get as the next project; sent only when changed, so it stays automatic otherwise
      '<input type="color" data-gc="' + escA(p.root) + '" value="' + hueHex(PROJ_HUES[state.length % PROJ_HUES.length]) +
        '" aria-label="project color" title="project color on cards and the plan header">' +
      '<input data-gs="' + escA(p.root) + '" maxlength="12" size="8" placeholder="' + escA(autoShort(p.name, p.client)) +
        '" aria-label="short tag" title="short tag on the plan cards — empty means automatic">';
  if (p.fixAll)
    h += '<button class="sm" data-cp="' + cp(p.fixAll) + '" title="one prompt covering every item above that Claude can fix">' +
      'Copy one prompt that fixes all of it</button>';
  if (registered) h += '<button class="sm" data-recheck="1">Check again</button>';
  return h + '</div></div></div>';
}
const DEMO = [
  ['You write a plan', 'A markdown file in the repo that says what to change and how to check it.'],
  ['Claude does the work', 'In the background: it edits, runs the tests and reviews itself. No prompts, no babysitting.'],
  ['You review the diff', 'You come back to finished code, ready for you to check and commit.'],
];
const demoHtml = () =>
  '<div class="demo"><div><div class="win s' + demoScene + '"><div class="win-bar">' +
  ['.plans/rate-limit-login.md', 'rate-limit-login', 'rate-limit-login'][demoScene] +
  '<span class="st"><i></i>' + ['draft', 'running', 'ready for review'][demoScene] + '</span></div>' +
  '<div class="scene' + (demoScene === 0 ? ' on' : '') + '">' +
    '<div class="ln h"># Plan: Rate-limit the login endpoint</div>' +
    '<div class="ln m">## Goal</div><div class="ln">Five attempts per minute per IP, then 429.</div>' +
    '<div class="ln m">## Steps</div><div class="ln">1. Add a guard in src/auth/</div>' +
    '<div class="ln">2. Apply it to POST /login</div><div class="ln">3. Test the 6th attempt fails</div></div>' +
  '<div class="scene' + (demoScene === 1 ? ' on' : '') + '">' +
    '<div class="ln m">reading the plan</div><div class="ln">create  src/auth/rate-limit.guard.ts</div>' +
    '<div class="ln">edit    src/auth/login.controller.ts</div><div class="ln">create  test/auth/rate-limit.spec.ts</div>' +
    '<div class="ln">run     pnpm test <span class="pass">48 passed</span></div>' +
    '<div class="ln">review  <span class="pass">no findings</span></div></div>' +
  '<div class="scene' + (demoScene === 2 ? ' on' : '') + '">' +
    '<div class="ln m">src/auth/login.controller.ts</div>' +
    '<div class="ln del">-  @Post("login")</div><div class="ln add">+  @Post("login") @UseGuards(RateLimitGuard)</div>' +
    '<div class="ln m">src/auth/rate-limit.guard.ts  (new)</div>' +
    '<div class="ln add">+  const LIMIT = 5, WINDOW_MS = 60_000;</div>' +
    '<div class="ln add">+  if (hits(ip) > LIMIT) throw new TooManyRequests();</div></div>' +
  '</div><div class="demo-nav"><button class="sm" data-scene="' + (demoScene + 2) % 3 + '"' +
    (demoScene === 0 ? ' disabled' : '') + ' aria-label="previous">‹</button>' + (demoScene + 1) + ' of 3' +
    (demoScene < 2 ? '<button class="sm nx" data-scene="' + (demoScene + 1) + '">Next: ' +
      DEMO[demoScene + 1][0] + ' ›</button>' : '') + '</div>' +
  '</div><div class="caps">' + DEMO.map((d, i) => '<button data-scene="' + i + '" class="' +
    (i === demoScene ? 'on' : '') + '"><b>' + (i + 1) + '. ' + d[0] + '</b><span>' + d[1] + '</span></button>').join('') +
  '</div></div>';
function paintDemo() {
  const host = byId('demohost');
  if (!host) return;
  host.innerHTML = demoHtml();
  host.querySelectorAll('[data-scene]').forEach((el) => el.addEventListener('click', () => {
    demoScene = +el.dataset.scene; paintDemo();
  }));
}
// the reader moves the demo on — an autoplay kept turning the page before it was read
function startDemo() { paintDemo(); }
function renderGuide() {
  onbCopies = [];
  byId('onbsteps').innerHTML = ONB_STEPS.map((t, i) => '<span data-step="' + i + '" class="' +
    (i === onbStep ? 'on' : i < onbStep ? 'done' : '') + '"><b>' + (i + 1) + '</b>' + t + '</span>').join('');
  const d = onbData;
  const regd = d ? d.projects : [];
  let h = '', next = 'Continue', nextOff = false;
  if (onbStep === 0) {
    h += '<h2>Hand off the work. Review the result.</h2><p class="lead">Plans runs your Claude Code setup ' +
      'without you at the keyboard. You write down what to change, it does the work in the background, ' +
      'and you come back to code that is ready for review.</p><div id="demohost"></div>';
    const bad = d ? d.system.filter((c) => !c.ok) : [];
    if (bad.length) {
      const hard = bad.some((c) => c.required);
      h += '<div class="alert' + (hard ? '' : ' soft') + '"><p><b>' +
        (hard ? 'Fix this before your first run' : 'Optional, but worth doing') + '</b></p>' +
        bad.map((c) => checkHtml(c)).join('') + '</div>';
    }
    next = 'Get started';
  } else if (onbStep === 1) {
    h += '<h2>Which repo should Claude work in?</h2><p class="lead">These are the repos found next to this ' +
      'one. <b>Ready</b> ones can run plans now. For the others, open the row: each missing piece comes ' +
      'with a prompt you paste into Claude Code, and it sets it up for you.</p>';
    if (regd.length) h += '<h3>Added</h3>' + regd.map((p) => projRow(p, true)).join('');
    h += '<h3>Found in ' + (onbScan ? esc(onbScan.roots.join(', ')) : '…') + '</h3>';
    if (onbScanErr) h += '<p style="color:var(--bad)">' + esc(onbScanErr) + '</p>';
    if (!onbScan) h += '<p class="dim">Looking for repos…</p>';
    else if (!onbScan.candidates.length) h += '<p class="dim">Nothing new here.</p>';
    else h += onbScan.candidates.map((p) => projRow(p, false)).join('');
    h += '<div class="scanrow"><input id="scandir" placeholder="Look somewhere else, e.g. ~/code" value="' +
      escA(onbScanDir) + '"><button class="sm" id="scanbtn">Look</button></div>';
    nextOff = !regd.length;
    next = 'Show me around';
  }
  // a repaint must not close an open prompt, drop a typed name or jump the scroll
  const B0 = byId('onbbody'), top = onbStep === onbPaintedStep ? B0.scrollTop : 0;
  const openPk = new Set([...B0.querySelectorAll('details[open][data-pk]')].map((x) => x.dataset.pk));
  const typed = ['data-nm', 'data-cl'].flatMap((a) =>
    [...B0.querySelectorAll('[' + a + ']')].map((x) => [a, x.getAttribute(a), x.value]));
  B0.innerHTML = h;
  B0.querySelectorAll('details[data-pk]').forEach((x) => { if (openPk.has(x.dataset.pk)) x.open = true; });
  typed.forEach(([a, k, v]) => {
    const x = [...B0.querySelectorAll('[' + a + ']')].find((i) => i.getAttribute(a) === k);
    if (x) x.value = v;
  });
  B0.scrollTop = top;
  onbPaintedStep = onbStep;
  byId('onbback').style.visibility = onbStep ? '' : 'hidden';
  byId('onbnext').textContent = next;
  byId('onbnext').disabled = nextOff;
  byId('onbnext').title = nextOff ? 'Add a repo first' : '';
  if (onbStep === 0) startDemo();
  const B = byId('onbbody');
  B.querySelectorAll('[data-cp]').forEach((el) => el.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const was = el.textContent, ok = await copyText(onbCopies[+el.dataset.cp]);
    el.textContent = ok ? 'Copied' : 'Copy failed — select it by hand';
    setTimeout(() => (el.textContent = was), 1600);
  }));
  B.querySelectorAll('input[data-gc]').forEach((el) => el.addEventListener('input', () => { el.dataset.touched = '1'; }));
  B.querySelectorAll('[data-card]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.card;
    onbOpenCards.has(k) ? onbOpenCards.delete(k) : onbOpenCards.add(k);
    renderGuide();
  }));
  B.querySelectorAll('[data-add]').forEach((el) => el.addEventListener('click', async (e) => {
    e.stopPropagation();   // the button sits in the row header, which toggles on click
    const root = el.dataset.add;
    const cand = onbScan.candidates.find((c) => c.root === root);
    // a collapsed row has no inputs — add it under the suggested name and client
    const val = (attr, dflt) => {
      const inp = [...B.querySelectorAll('[' + attr + ']')].find((x) => x.getAttribute(attr) === root);
      return inp ? inp.value.trim() : dflt;
    };
    el.disabled = true; el.textContent = 'Adding…';
    const r = await answer(await fetch('/api/add-project', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ root, name: val('data-nm', cand.name), client: val('data-cl', cand.client),
        plansDir: cand.plansDir, short: val('data-gs', ''),
        color: B.querySelector('[data-gc="' + CSS.escape(root) + '"][data-touched]')?.value || '' }) }));
    if (!r.ok) { alert(r.output); el.disabled = false; el.textContent = 'Add'; return; }
    onbScan.candidates = onbScan.candidates.filter((c) => c.root !== root);
    await loadGuide(false);
    refresh();
  }));
  B.querySelectorAll('[data-lset]').forEach((el) => el.addEventListener('click', () => {
    byId('onb').classList.remove('open');
    openLauncherSetup(el.dataset.lset, () => { closeLog(); openGuide(onbStep); });
  }));
  B.querySelectorAll('[data-recheck]').forEach((el) => el.addEventListener('click', () => loadGuide(true)));
  const sb = byId('scanbtn');
  if (sb) {
    const go = () => { onbScanDir = byId('scandir').value.trim(); onbScan = null; renderGuide(); loadGuide(true); };
    sb.addEventListener('click', go);
    byId('scandir').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
}
byId('onbsteps').addEventListener('click', (e) => {
  const s = e.target.closest('[data-step]');
  if (s) { onbStep = +s.dataset.step; renderGuide(); }
});
byId('onbback').addEventListener('click', () => { onbStep = Math.max(0, onbStep - 1); renderGuide(); });
byId('onbnext').addEventListener('click', () => {
  if (onbStep === ONB_STEPS.length - 1) { closeGuide(); return startTour(); }
  onbStep++; renderGuide();
});
byId('onbskip').addEventListener('click', closeGuide);
byId('onb').addEventListener('click', (e) => { if (e.target === byId('onb')) closeGuide(); });
// returning users come to add a repo: open on "Pick a project" (step 1 "How it works" is one click back)
byId('guidebtn').addEventListener('click', () => openGuide(1));
// --- tour: after the guide, spotlight the real screen one region at a time ---
// What to do next stays the user's call; the tour only says what each part is for.
const TOUR = [
  { el: () => document.querySelector('aside'), title: 'Your plans',
    body: 'Every .md file in each repo’s plans folder, grouped by client and project. Click one to open it. ' +
      'Plans that are running, or finished and waiting for your review, pin to the top of this list.' },
  { el: () => byId('detail'), title: 'The open plan',
    body: 'A plain-language summary, its status and tags, the controls to launch it, and the full plan text. ' +
      'A launched plan runs in the background; you can close the tab.' },
  { el: () => document.querySelector('.launchbar'), title: 'Run several at once',
    body: 'Tick plans in the list (or double-click them) and they queue down here. One press starts them all.' },
  { el: () => byId(nativeMenu ? 'home' : 'hdmenuBtn'), get title() { return nativeMenu ? 'The menu bar' : 'The ⋯ menu'; },
    get body() {
      return (nativeMenu ? 'Board, Scout, Checklist, Sticky Note, QA Reports, alerts and the theme are in the View menu; Settings and Add Project are in the Shipyard menu. '
        : 'Board, Scout, Checklist, QA reports, alerts and the theme are here. ') +
        'Add project brings back the walkthrough and the list of repos found on this machine. ' +
        'Settings is where you rename projects, change folders and edit launchers.';
    } },
];
let tourStep = -1;
function startTour() {
  setPage('dashboard'); syncUrl();   // the tour shows the Dashboard: the address is /dashboard also when no plan opens
  // open a plan first, so the plan pane shows something real rather than "Select a plan"
  if (!selected) {
    const first = plans.find((p) => !p.archived);
    if (first) { selected = first.key; renderList(); renderDetail(true); }
  }
  tourStep = 0;
  byId('tour').classList.add('open');
  setTimeout(paintTour, 150);
}
function endTour() {
  tourStep = -1;
  byId('tour').classList.remove('open');
}
function paintTour() {
  if (tourStep < 0) return;
  const s = TOUR[tourStep];
  const els = [].concat(s.el()).filter(Boolean);
  if (!els.length) return endTour();
  const rs = els.map((e) => e.getBoundingClientRect());
  const pad = 6;
  const r = { left: Math.min(...rs.map((x) => x.left)) - pad, top: Math.min(...rs.map((x) => x.top)) - pad,
              right: Math.max(...rs.map((x) => x.right)) + pad, bottom: Math.max(...rs.map((x) => x.bottom)) + pad };
  const hole = byId('tourhole');
  hole.style.left = Math.max(0, r.left) + 'px'; hole.style.top = Math.max(0, r.top) + 'px';
  hole.style.width = (Math.min(innerWidth, r.right) - Math.max(0, r.left)) + 'px';
  hole.style.height = (Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) + 'px';
  const pop = byId('tourpop');
  pop.innerHTML = '<div class="tp-count">' + (tourStep + 1) + ' of ' + TOUR.length + '</div><b>' + s.title +
    '</b><p>' + esc(s.body) + '</p><div class="tp-foot"><button class="linkbtn" id="tourskip">' +
    (tourStep === TOUR.length - 1 ? '' : 'Skip tour') + '</button><span style="flex:1"></span>' +
    (tourStep ? '<button class="sm" id="tourprev">Back</button>' : '') +
    '<button class="sm primary" id="tournext">' + (tourStep === TOUR.length - 1 ? 'Done' : 'Next') + '</button></div>';
  // beside the region if it fits (right, left, below, above), else inside its top-left corner
  const pw = pop.offsetWidth, ph = pop.offsetHeight, gap = 14, W = innerWidth, H = innerHeight;
  const spots = [
    [r.right + gap, r.top], [r.left - gap - pw, r.top],
    [r.right - pw, r.bottom + gap], [r.right - pw, r.top - gap - ph],
  ];
  const fits = ([x, y]) => x >= 8 && x + pw <= W - 8 && y + ph <= H - 8 && y >= 8;
  let [x, y] = spots.find(fits) || [r.left + 24, r.top + 24];
  x = Math.min(Math.max(8, x), W - pw - 8); y = Math.min(Math.max(8, y), H - ph - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  byId('tourskip').addEventListener('click', endTour);
  byId('tournext').addEventListener('click', () => tourGo(1));
  if (byId('tourprev')) byId('tourprev').addEventListener('click', () => tourGo(-1));
  byId('tournext').focus();
}
function tourGo(d) {
  const n = tourStep + d;
  if (n >= TOUR.length) return endTour();
  tourStep = Math.max(0, n);
  paintTour();
}
addEventListener('resize', paintTour);
let lastStateRaw = '', firstPaint = false, ticking = false;
const connMsg = (m) => {
  const el = byId('connmsg');
  el.textContent = m || '';
  el.style.display = m ? '' : 'none';
};
// A cold /api/state builds every plan in every project and can take ~9s — far longer
// than the 5s tick. Without this guard the ticks pile up and their responses can land
// out of order, repainting the list from a stale payload.
// --- alerts: a sound, and a desktop notification when this tab is not in front, when a run
// stops (needs you, failed, finished), or the chat agent answers or asks for permission. Off until 🔔 is clicked,
// which is also the click the browser wants before it allows sound and notifications.
let alertsOn = false, audio = null;
try { alertsOn = localStorage.getItem('dash-alerts') === '1'; } catch {}
const wasBusy = {};   // plan key -> run / chat / waiting flags at the last state
function paintAlertBtn() {
  const b = byId('alertBtn');
  b.textContent = alertsOn ? '🔔 Alerts on' : '🔕 Alerts off';
  b.setAttribute('aria-pressed', String(alertsOn));
  b.title = alertsOn ? 'Alerts on: sound and notification when a run stops or the agent answers. Click to turn off.'
    : 'Alerts off. Click for a sound and a notification when a run stops or the agent answers.';
}
function chime() {
  try {
    audio = audio || new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    [[660, 0], [880, 0.16]].forEach(([f, at]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.35);
      o.connect(g).connect(audio.destination);
      o.start(t + at); o.stop(t + at + 0.4);
    });
  } catch {}
}
// With several tabs open, one tab rings: the tab with the plan's chat open, else the tab used last.
// The last used tab holds this lock; the other tabs wait in line, so closing it passes the lock on.
// Only a steal by another tab (AbortError) puts this tab back in line. Any other error means the locks do not work here
// (WebKit can reject every request after a reload): this tab then rings itself, as in a browser without locks,
// and it never asks again in a loop (a loop of rejected requests froze the Mac app's page).
let alertLead = false, alertLeadWait = null;
function claimAlertLead(steal) {
  if (!navigator.locks || alertLead) return;
  if (steal && alertLeadWait) alertLeadWait.abort();
  const wait = alertLeadWait = steal ? null : new AbortController();
  navigator.locks.request('dash-alert-lead', steal ? { steal: true } : { signal: wait.signal },
    () => { alertLead = true; return new Promise(() => {}); })
    .catch((e) => {
      if (wait && wait.signal.aborted) return;
      if (!e || e.name !== 'AbortError') { alertLead = true; return; }
      alertLead = false;   // another tab took it: wait in line again, not in the same microtask
      setTimeout(() => claimAlertLead(false), 0);
    });
}
claimAlertLead(document.hasFocus());
window.addEventListener('focus', () => claimAlertLead(true));
async function ringsHere(key) {
  if (!navigator.locks || (ch && ch.key === key)) return true;
  try {
    const { held } = await navigator.locks.query();
    if (held.some((l) => l.name === 'dash-chat:' + key)) return false;
  } catch { return true; }
  return alertLead;
}
function openFromAlert(key, tab) {
  selected = key;
  if (tab === 'chat') focusChat(); else if (tab) prTab[key] = tab;
  revealInSide(key);
  lastPrDraw = null; renderList(); renderDetail(true);
  scrollToSelected();
}
// Make the row of a plan or worktree item show in the side list: open its project section (and
// the Worktrees fold of a worktree item), and clear a search that hides it. Call renderList after it.
function revealInSide(key) {
  const p = find(key);
  // a project chat has no sidebar row: it is in its tab and the 💬 list
  if (!p || p.kind === 'chat') return;
  const folds = p.kind === 'wt' ? [p.project, 'wt:' + p.project] : [p.project];
  const g = (state.find((s) => s.name === p.project) || {}).group;
  if (g) folds.push('grp:' + g);   // a hidden group shows its projects again
  if (folds.some((f) => collapsedProjects.has(f))) { folds.forEach((f) => collapsedProjects.delete(f)); saveCollapsed(); }
  const q = byId('q').value.toLowerCase();
  // every project: the pick switches to the plan's project in renderDetail, so a match outside the pick keeps the search
  if (q && !(p.kind === 'wt' ? visibleWts(true).includes(p) : matchesQ(p, q))) byId('q').value = '';
}
// Scroll the side list so the open plan's row is on screen, below its project's sticky header
// (the header's height changes when its chips wrap, so it is measured each time).
function scrollToSelected() {
  // a plan in the run strip (running, launched, stopped, waiting on you) shows there, above its project section
  const strip = byId('runstrip').querySelector('.rp.sel');
  if (strip) {
    const cap = strip.closest('.sgsec')?.querySelector('.cap');   // the row lands below its group's sticky caption
    strip.style.scrollMarginTop = (cap ? cap.offsetHeight + 8 : 8) + 'px';
    strip.scrollIntoView({ block: 'nearest' }); return;
  }
  const el = byId('side').querySelector('.item.sel');
  if (!el) return;
  const head = el.closest('.pgrp')?.querySelector('.phead');
  el.style.scrollMarginTop = (head ? head.offsetHeight + 8 : 8) + 'px';
  el.scrollIntoView({ block: 'nearest' });
}
// A card in the page for each alert, so you see it while you read another plan, without the 🔔
// and without leaving what you do. A card stays open until you hide it with the – button; it never
// hides by itself. Hidden cards wait behind the 🔔 pill at the bottom right; a click on the pill
// shows them again. Only a click on the card (it opens the plan) or × removes it. The list is kept
// in the browser, so a reload or a dashboard restart keeps it. A newer card for the same plan and
// event replaces the older one.
let alertCards = [], trayOpen = false;
try { alertCards = JSON.parse(localStorage.getItem('dash-alert-cards') || '[]'); } catch {}
function saveCards() {
  alertCards = alertCards.slice(-30);
  try { localStorage.setItem('dash-alert-cards', JSON.stringify(alertCards)); } catch {}
}
function setCard(id, change) {
  const c = alertCards.find((x) => x.id === id);
  if (!c) return;
  if (change === 'remove') alertCards = alertCards.filter((x) => x !== c); else Object.assign(c, change);
  saveCards(); paintCards();
}
function paintCards() {
  const list = byId('toastList'), pill = byId('toastPill');
  const hidden = alertCards.filter((c) => !c.open);
  if (!hidden.length) trayOpen = false;
  const shown = alertCards.filter((c) => c.open || trayOpen);
  list.innerHTML = shown.map((c) => {
    const at = new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return '<div class="toast ' + escA(c.kind) + '" data-id="' + escA(c.id) + '"><div class="tt"><b>' + esc(c.title) +
      '<span class="tm">' + at + '</span></b><div class="tb">' + esc(c.body) + '</div></div>' +
      (c.open ? '<button class="th" title="Hide. It waits behind the 🔔 pill." aria-label="Hide">–</button>' : '') +
      '<button class="tx" title="Close" aria-label="Close">×</button></div>';
  }).join('');
  // the pill shows when cards are hidden, or when two or more cards are on screen, so "Clear all" is always in reach
  pill.hidden = !hidden.length && alertCards.length < 2;
  const clear = '<span class="clr" data-clear title="Close every alert">Clear all</span>';
  pill.innerHTML = !hidden.length ? clear.replace('class="clr"', 'class="clr solo"')
    : (trayOpen ? 'Hide ' + hidden.length : '🔔 ' + hidden.length + ' hidden alert' + (hidden.length > 1 ? 's' : '')) + ' ' + clear;
  pill.title = !hidden.length ? 'Close every alert'
    : trayOpen ? 'Hide these alerts again' : 'Show the alerts you hid or did not get to';
}
byId('toastList').addEventListener('click', (e) => {
  const el = e.target.closest('.toast');
  if (!el) return;
  const c = alertCards.find((x) => x.id === el.dataset.id);
  if (!c) return;
  if (e.target.closest('.th')) return setCard(c.id, { open: false });
  setCard(c.id, 'remove');
  if (!e.target.closest('.tx')) openFromAlert(c.key, c.tab);
});
byId('toastPill').addEventListener('click', (e) => {
  if (e.target.closest('[data-clear]') || !alertCards.some((c) => !c.open)) { alertCards = []; saveCards(); }
  else trayOpen = !trayOpen;
  paintCards();
});
// the list is one list across tabs
window.addEventListener('storage', (e) => {
  if (e.key !== 'dash-alert-cards') return;
  try { alertCards = JSON.parse(e.newValue || '[]'); } catch { alertCards = []; }
  paintCards();
});
function toast(title, body, key, tab, kind) {
  const id = key + '|' + title;
  alertCards = alertCards.filter((c) => c.id !== id);
  alertCards.push({ id, title, body, key, tab, kind, at: Date.now(), open: true });
  saveCards(); paintCards();
}
paintCards();
/** Gives the body of an alert about plan p, read like its tab: "acme-web · PR #903 / Claim type: empty and clear fields". */
const alertBody = (p) => projLook(p.project).short + (p.pr ? ' · PR #' + p.pr.number : '') + ' / ' + tabTitle(p);
/**
 * True when the server rings this alert on the Mac itself, so the page shows no system notification of it (the card
 * and the chime stay): a permission ask when the server rings asks, and a failed run or a run that needs you of a
 * pipeline project when the server's watcher rings run outcomes (it rings them only for pipeline projects).
 */
const serverRings = (title, p) => (title === 'The agent asks for permission' && !!SERVER_RINGS.asks)
  || ((title === 'Run failed' || title === 'Run needs you') && !!SERVER_RINGS.runs && !!(p && p.hasPipeline));
async function alertUser(title, body, key, tab, kind = 'ok', p = null) {
  if (!await ringsHere(key)) return;
  // a muted project (registry `mute`) gets no card, no sound and no notification; checkAlerts() still updates
  // wasBusy, so an unmute does not ring for old changes. After the await, so a mute that lands while it waits counts.
  if (alertMuted(find(key), key, state)) return;
  if (!document.hasFocus()) { unseen.push(title + ' · ' + body.split(' / ')[0]); paintTitle(); }
  // no card for an answer you are looking at: the plan's chat is open on screen
  if (!(tab === 'chat' && ch && ch.key === key && !document.hidden)) toast(title, body, key, tab, kind);
  if (!alertsOn) return;
  chime();
  if (serverRings(title, p)) return;
  if (document.hasFocus() || !('Notification' in window) || Notification.permission !== 'granted') return;
  const n = new Notification(title, { body, tag: key + title });
  n.onclick = () => { window.focus(); n.close(); openFromAlert(key, tab); };
}
function checkAlerts() {
  // a project chat rings "answered" and "asks for permission" as a plan chat; it has no run, so the run alert never fires
  for (const p of [...plans, ...pcs]) {
    const run = !!(p.live || starting(p)), ask = !!p.chatting, waits = p.chatWaits || 0, was = wasBusy[p.key];
    if (was && was.run && !run) {
      const o = outOf(p);
      alertUser(o === 'failed' ? 'Run failed' : o === 'needs-you' ? 'Run needs you' : 'Run finished',
        alertBody(p), p.key, null, o === 'failed' ? 'bad' : o === 'needs-you' ? 'warn' : 'ok', p);
    }
    if (was && was.ask && !ask) {
      alertUser('The agent answered', alertBody(p), p.key, 'chat');
      if (!(ch && ch.key === p.key)) markAnswered(p.key, true);   // not marked when its chat is on screen
    }
    if (ask) markAnswered(p.key, false);
    if (was && waits > was.waits) alertUser('The agent asks for permission', alertBody(p), p.key, 'chat', 'warn', p);
    wasBusy[p.key] = { run, ask, waits };
  }
}
byId('alertBtn').addEventListener('click', async () => {
  alertsOn = !alertsOn;
  try { localStorage.setItem('dash-alerts', alertsOn ? '1' : '0'); } catch {}
  paintAlertBtn();
  if (alertsOn) {
    chime();   // a sample, and it unlocks sound for this tab
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    if ('Notification' in window && Notification.permission === 'denied')
      alert('Notifications are blocked for this site, so you will only hear the sound. Allow them in the browser’s site settings.');
  }
});
// the 🔔 is one setting across tabs, so the tab that rings never has an old value
window.addEventListener('storage', (e) => { if (e.key === 'dash-alerts') { alertsOn = e.newValue === '1'; paintAlertBtn(); } });
// a browser keeps sound locked until the page gets a click; the first click anywhere unlocks it
document.addEventListener('pointerdown', () => { if (alertsOn && !audio) { try { audio = new AudioContext(); } catch {} } }, { once: true });
paintAlertBtn();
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
    if (pageNow === 'insights') { projLook(''); if (projLookKey !== insLookDrawn || insPrKey() !== insPrDrawn) renderInsights(); }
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
const keysOwned = () => byId('onb').classList.contains('open') || tourStep >= 0 ||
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
// --- page switch: the Dashboard (/dashboard) or Insights (/insights). The path names the page; `/` opens the page
// used last (dash-page). Insights hides the plan list, the plan and the chat; it keeps the Dashboard query in
// dashSearch and clears `selected`, so a state refresh cannot pull the page back. A new way to show something in
// #detail (a plan, the Board, a checklist) calls setPage('dashboard') first, as renderDetail, openBoard, startTour and
// showChecklist do: Insights hides that area.
let pageNow = 'dashboard', dashSearch = '';
/** Shows the page of pageNow, marks its menu item, saves it as the page used last, and loads the Insights data. */
function applyPage() {
  const ins = pageNow === 'insights';
  document.body.classList.toggle('insightsview', ins);
  byId('insights').hidden = !ins;
  for (const [id, on] of [['pageDash', !ins], ['pageIns', ins]])
    on ? byId(id).setAttribute('aria-current', 'page') : byId(id).removeAttribute('aria-current');
  byId('home').title = ins ? 'Stats. Click to go to Ship (the plans)' : 'Ship. Click to go to Stats (the run log)';
  try { localStorage.setItem('dash-page', pageNow); } catch {}
  if (ins) loadInsights();
}
/** Sets the page and shows it. It writes no history. */
function setPage(name) { pageNow = name; applyPage(); }
/** Leaves the Dashboard for Insights: keeps the Dashboard query, closes the open plan, its run log and the Board, and adds a history entry. */
function showInsights() {
  dashSearch = location.search;
  if (logKey) closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
  selected = null; boardOn = false; applyView();
  setPage('insights');
  renderEmptyDetail();   // after setPage: its syncUrl() returns at once; it clears the plan tabs and the chat stream
  history.pushState(null, '', '/insights');
}
/** Goes back to the Dashboard with the plan, tab or Board that was open when Insights opened. */
function showDashboard() {
  history.pushState(null, '', '/dashboard' + dashSearch);
  setPage('dashboard');
  readUrl(true); if (selected) revealInSide(selected);   // true: a Dashboard query with no proj keeps the pick
  drawScopeBtn();
  applyView(); renderList(); renderDetail(true); renderBoard(); scrollToSelected();
}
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
// --- 🔭 Scout drawer: the setup steps this Mac still needs, each project's last run, the log, ▶ Run now.
// The header button shows ○ while a step is missing and ⚠ when the last run had a failed check.
const SCOUT_TITLE = '🔭 scout';
const scoutHealth = (s) => !s.config || (s.mac && !s.installed) || s.projects.some((p) => !p.registered || (p.aws && !p.aws.ok)) ? 'off'
  : s.projects.some((p) => p.lastRun && p.lastRun.warnings && p.lastRun.warnings.length) ? 'warn' : 'ok';
function paintScoutBtn(s) {
  const h = scoutHealth(s), b = byId('scoutBtn');
  b.textContent = '🔭 Scout' + (h === 'off' ? ' ○' : h === 'warn' ? ' ⚠' : '');
  // the Scout button is in the ⋯ menu: a dot on the menu button shows that it needs a look
  byId('hdmenuBtn').classList.toggle('flag', h !== 'ok');
  b.title = h === 'off' ? 'The scout is not fully set up on this Mac: open it for the steps'
    : h === 'warn' ? 'A check failed in the last scout run: open it for the log' : 'The scout: last runs, log and setup';
}
const scoutPeek = () => fetch('/api/scout').then((r) => r.json()).then(paintScoutBtn).catch(() => {});
function openScout() {
  closeLog(); setBack(null);
  byId('logtitle').textContent = SCOUT_TITLE;
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderScout();
}
let scoutWasRunning = false;
let scoutPick = null, scoutPage = 0;   // the run shown (project + at; null = the newest) and the history page
const SC_PAGE = 8;
const scClock = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
const nextSeven = () => {
  const d = new Date(); d.setHours(7, 0, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  return (d.getDate() === new Date().getDate() ? 'today' : 'tomorrow') + ' 07:00';
};
// the Board, filtered to one tag: a check name ("security"), or "scout" for every proposal.
// The tag filter is not saved: the link filters this visit only, and a reload brings back the tag you set yourself.
// The pick goes to all projects (the link promises every proposal), and that pick is saved.
function boardWithTag(tag) {
  boardF.tag = tag;
  scopeSet('');
  closeLog(); openBoard();
}
// one run of one project as a card: its steps, the proposals it wrote, what resolved itself, what waits
function scoutRunCard(r, live) {
  const openLink = (slug, title) => find(r.project + '/' + slug)
    ? '<a href="#" data-sopen="' + escA(r.project + '/' + slug) + '">' + esc(title) + '</a>' : '<span>' + esc(title) + '</span>';
  let h = '<div class="sc-card"><div class="sc-head"><b>' + esc(r.project) + '</b><span class="dim">' +
    (live ? 'running now' : esc(new Date(r.at).toLocaleString()) + (r.seconds != null ? ' · ' + r.seconds + ' s' : '')) + '</span></div>';
  if (!live && r.summary) h += '<div class="sc-sum">' + (r.made && r.made.length
    ? '<a href="#" data-stag="scout">' + esc(r.summary) + ' →</a>' : esc(r.summary)) + '</div>';
  h += '<ol class="sc-steps">';
  for (const x of r.steps || []) {
    const st = !x.secs ? 'now' : x.failed ? 'bad' : 'ok';
    const tag = (x.tags || []).length === 1 ? x.tags[0] : 'scout';
    h += '<li class="' + st + '" data-stag="' + escA(tag) + '" title="Open the Board with the proposals of this check">' +
      '<span class="sc-ic">' + (st === 'now' ? '<span class="sc-spin"></span>' : st === 'bad' ? '⚠' : '✓') + '</span>' +
      '<div class="sc-body"><div class="sc-what">' + esc(x.what) + '<span class="sc-secs">' + esc(x.secs || '') + '</span></div>' +
      (x.result ? '<div class="sc-res">' + esc(x.result) + '</div>' : '') +
      (x.why ? '<div class="sc-why">' + esc(x.why) + '</div>' : '') +
      ((x.made || []).length ? '<ul class="sc-made">' + x.made.map((m) => '<li>' + openLink(m.slug, m.title) + '<span class="sc-secs">' + esc(m.secs || '') + '</span></li>').join('') + '</ul>' : '') +
      '</div></li>';
  }
  h += '</ol>';
  const fold = (cls, label, list, line) => list && list.length ? '<details class="sc-skip ' + cls + '"><summary>' + label + '</summary><ul>' + list.map(line).join('') + '</ul></details>' : '';
  h += fold('res', '✓ ' + (r.resolved || []).length + ' proposal(s) resolved on their own, archived', r.resolved, (k) => '<li>' + openLink(k.slug, k.title) + '</li>');
  h += fold('', '⏸ ' + (r.held || []).length + ' finding(s) wait for room: too many proposals wait for you', r.held, (k) => '<li>' + esc(k.title) + '</li>');
  h += fold('', '🔇 ' + (r.muted || []).length + ' finding(s) muted', r.muted, (k) => '<li>' + esc(k.title) + ' <span class="dim">— ' + esc(k.why) + '</span></li>');
  h += fold('', (r.skipped || []).length + ' finding(s) already proposed', r.skipped, (k) => '<li>' + esc(k.title) + ' <span class="dim">— ' + esc(k.why.replace(/ as \S+$/, '')) + '</span></li>');
  return h + '</div>';
}
async function renderScout() {
  const showing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === SCOUT_TITLE;
  if (!showing()) return;
  const s = await (await fetch('/api/scout')).json();
  if (!showing()) return;
  paintScoutBtn(s);
  // a project whose runs predate the run records (scout-runs.json) still has its lastRun
  const runs = s.projects.flatMap((p) => (p.runs && p.runs.length ? p.runs : p.lastRun ? [{ ...p.lastRun, project: p.name, steps: [],
    summary: p.lastRun.findings + ' finding(s), ' + p.lastRun.proposed + ' new proposal(s)' }] : [])).sort((x, y) => y.at.localeCompare(x.at));
  const last = runs[0];

  // 0. what the scout is: two lines always, how it works on demand (open until the first run)
  let h = '<div class="setup sc"><div class="sc-card sc-about"><div class="sc-sub">' +
    '<b>The scout looks for work in your projects once a day</b> (07:00): red or flaky CI, stuck PRs, security alerts, production errors and slow endpoints. ' +
    'Each new finding becomes a proposal in the <a href="#" data-stag="scout">Board\u2019s Proposed column</a>. Nothing is planned or built until you confirm it.</div>' +
    '<details class="sc-howto" id="scoutAbout"' + (scoutAboutOpen ?? !runs.length ? ' open' : '') + '><summary>How it works</summary><ul>' +
    '<li><b>✓ Confirm</b> on a proposal opens a new chat that runs <code>/skill-1-plan</code> on it; then your usual flow: validation, Ready, ▶ Launch.</li>' +
    '<li><b>✕ Dismiss</b> archives it. The scout proposes it again only when it gets 2× worse.</li>' +
    '<li>A finding is proposed once. A proposal whose problem goes away before you confirm it (PR merged, alert closed, CI green) is archived as <i>resolved</i>. At most 15 wait per project.</li>' +
    '<li>It learns: a check is muted after you dismiss its last 5 proposals, a finding after 3 proposals you never confirmed (see <b>Checks</b> below).</li>' +
    '<li>Below: the last run step by step (click a step to see its proposals on the Board), earlier runs, setup on this Mac and the raw log.</li>' +
    '</ul><p class="hint">Guide: <code>' + esc(s.docs) + '</code></p></details></div>';

  // 1. status
  if (s.running) {
    const took = s.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(s.startedAt)) / 1000)) : null;
    const cur = ((s.current && s.current.projects) || []).flatMap((p) => p.steps || []).filter((x) => !x.secs).pop();
    h += '<div class="sc-card sc-status run"><div class="sc-big"><span class="sc-spin"></span>Running' + (took != null ? ' <span class="sc-time">' + scClock(took) + '</span>' : '') + '</div>' +
      '<div class="sc-sub">' + esc(cur ? cur.what + '…' : 'starting…') + ' You can close this panel: the run goes on.</div></div>';
  } else {
    const warns = last && last.warnings && last.warnings.length;
    const waiting = plans.filter((p) => p.status === 'proposed' && !p.archived).length;
    h += '<div class="sc-card sc-status' + (warns ? ' warn' : '') + '"><div class="sc-row"><div>' +
      (last ? '<div class="sc-big">' + (warns ? '⚠ ' + last.warnings.length + ' check(s) failed' : '✓ Last run ok') + '</div>' +
        '<div class="sc-sub">' + esc(new Date(last.at).toLocaleString()) + ' · ' + esc(last.summary) + (s.installed ? ' · next ' + nextSeven() : '') + '</div>'
        : '<div class="sc-big">No run yet</div><div class="sc-sub">' + (s.installed ? 'First run ' + nextSeven() + ', or now.' : 'Finish the setup below, then run it.') + '</div>') +
      (waiting ? '<div class="sc-sub"><a href="#" data-stag="scout">' + waiting + ' proposal(s) wait for you on the Board →</a></div>' : '') +
      '</div><button class="primary" id="scoutRun"' + (!s.config ? ' disabled' : '') + '>▶ Run now</button></div></div>';
  }

  // 2. the run: the live one, the picked one, or the newest of each project
  if (s.running && s.current) for (const r of s.current.projects) h += scoutRunCard(r, true);
  else {
    const pick = scoutPick && runs.find((r) => r.project + '@' + r.at === scoutPick);
    for (const r of pick ? [pick] : s.projects.map((p) => runs.find((r) => r.project === p.name)).filter(Boolean)) h += scoutRunCard(r, false);
  }

  // 3. what the scout learned: per check, what it found and what you did with its proposals
  const NAMES = { 'ci-red': 'Red CI', flaky: 'Flaky tests', 'stuck-prs': 'Stuck PRs', security: 'Security alerts', 'prod-errors': 'Production errors', 'slow-endpoints': 'Slow endpoints' };
  for (const p of s.projects) {
    const L = p.learn || { mutedChecks: {}, mutedKeys: {}, stats: {} }, runsBy = p.checkRuns || {};
    const checks = (p.checksOn || Object.keys(NAMES)).filter((c) => NAMES[c]);
    if (!Object.keys(runsBy).length && !Object.keys(L.stats || {}).length) continue;
    h += '<div class="sc-card"><div class="sc-head"><b>Checks' + (s.projects.length > 1 ? ' · ' + esc(p.name) : '') + '</b>' +
      '<span class="dim">what each check found, and what you did with its proposals</span></div><table class="sc-hist sc-checks"><thead><tr>' +
      '<th>Check</th><th title="Runs without a failure">Runs</th><th>Found</th><th>Proposed</th><th title="Confirmed">✓</th><th title="Dismissed">✕</th><th title="Resolved on its own">↻</th><th></th></tr></thead><tbody>' +
      checks.map((c) => {
        const r = runsBy[c] || { runs: 0, found: 0, quiet: 0 }, st = (L.stats || {})[c] || {}, muted = (L.mutedChecks || {})[c];
        const note = muted ? '<span class="sc-mute" title="' + escA(muted) + '">🔇 muted</span> <button class="mini" data-sunmute="check" data-p="' + escA(p.name) + '" data-v="' + escA(c) + '">Unmute</button>'
          : r.quiet >= 14 ? '<span class="dim" title="It still runs: a green check costs almost nothing">0 found in ' + r.quiet + ' runs</span>' : '';
        return '<tr' + (muted ? ' class="muted"' : '') + '><td data-stag="' + escA(c) + '" title="Open the Board with this check\u2019s proposals">' + esc(NAMES[c]) + '</td><td>' + r.runs + '</td><td>' + r.found + '</td><td>' + (st.proposed || 0) + '</td>' +
          '<td>' + (st.confirmed || 0) + '</td><td>' + (st.dismissed || 0) + '</td><td>' + (st.resolved || 0) + '</td><td>' + note + '</td></tr>';
      }).join('') + '</tbody></table>';
    const keys = Object.entries(L.mutedKeys || {});
    if (keys.length) h += '<div class="sc-mkeys"><b>🔇 Muted findings</b><ul>' + keys.map(([k, v]) => '<li><span>' + esc(v.title) + ' <span class="dim">— ' + esc(v.why) + '</span></span>' +
      '<button class="mini" data-sunmute="key" data-p="' + escA(p.name) + '" data-v="' + escA(k) + '">Unmute</button></li>').join('') + '</ul></div>';
    h += '<p class="hint">A check is muted after you dismiss its last 5 proposals in a row; a finding after 3 proposals with no confirm. It still runs and counts. A confirm, or a proposal that resolves on its own, breaks the row.</p></div>';
  }

  // 4. earlier runs, a page at a time
  if (runs.length > 1) {
    const pages = Math.ceil(runs.length / SC_PAGE);
    scoutPage = Math.min(scoutPage, pages - 1);
    const shown = scoutPick || (runs[0].project + '@' + runs[0].at);
    h += '<div class="sc-card"><div class="sc-head"><b>Runs</b><span class="dim">' + runs.length + ' kept</span></div><table class="sc-hist">' +
      runs.slice(scoutPage * SC_PAGE, (scoutPage + 1) * SC_PAGE).map((r) => {
        const id = r.project + '@' + r.at;
        return '<tr data-srun="' + escA(id) + '"' + (id === shown ? ' class="on"' : '') + '><td>' + esc(new Date(r.at).toLocaleString()) + '</td>' +
          (s.projects.length > 1 ? '<td>' + esc(r.project) + '</td>' : '') +
          '<td>' + (r.made || []).length + ' new</td><td>' + (r.resolved || []).length + ' resolved</td>' +
          '<td>' + ((r.warnings || []).length ? '<span class="bad">⚠ ' + r.warnings.length + '</span>' : '<span class="okc">✓</span>') + '</td></tr>';
      }).join('') + '</table>' +
      (pages > 1 ? '<div class="sc-pager"><button class="mini" data-spage="-1"' + (scoutPage ? '' : ' disabled') + '>‹ Newer</button><span class="dim">' +
        (scoutPage + 1) + ' / ' + pages + '</span><button class="mini" data-spage="1"' + (scoutPage < pages - 1 ? '' : ' disabled') + '>Older ›</button></div>' : '') + '</div>';
  }

  // 4. setup: one line when every step is done
  const steps = [];
  const step = (ok, text, cmd, note) => steps.push({ ok, html: '<div class="sstep ' + (ok ? 'ok' : 'todo') + '"><span>' + (ok ? '✓' : '○') + '</span><div>' + text +
    (!ok && cmd ? '<div class="scmd"><code>' + esc(cmd) + '</code><button class="mini" data-scopy="' + escA(cmd) + '">Copy</button></div>' : '') +
    (!ok && note ? '<div class="hint">' + note + '</div>' : '') + '</div></div>' });
  step(s.config, 'Config file <code>' + esc(s.configPath) + '</code>', 'cp ' + s.example + ' ' + s.configPath, 'Then edit it: one entry per project, keyed by its dashboard name.');
  for (const p of s.projects) {
    step(p.registered, '<b>' + esc(p.name) + '</b> is on the dashboard', '', 'Add it in ⚙ settings, with the same name as in the config.');
    if (p.aws) step(p.aws.ok, '<b>' + esc(p.name) + '</b>: AWS profile <code>' + esc(p.aws.profile) + '</code>', 'aws configure --profile ' + p.aws.profile,
      'Paste the access key of the read-only scout user (guide → Read-only AWS access). Never a root or admin profile.');
  }
  if (s.mac) step(s.installed, 'Daily job at 07:00 (launchd)', 'node ' + s.script + ' --install');
  if (s.mac) step(s.notifier, 'Notifications open this page when clicked (optional)', 'npm run build-app (Shipyard, with its icon) or brew install terminal-notifier', 'Without one of them, a click on a scout notification opens Script Editor.');
  const missing = steps.filter((x) => !x.ok).length;
  h += '<details class="sc-card sc-fold"' + (missing ? ' open' : '') + '><summary>' + (missing ? '○ Setup: ' + missing + ' step(s) left' : '✓ Setup on this Mac: all ' + steps.length + ' steps done') + '</summary>' +
    steps.map((x) => x.html).join('') + '<p class="hint">Guide: <code>' + esc(s.docs) + '</code></p></details>';

  // 5. the raw log, for reading by hand
  h += '<details class="sc-card sc-fold" id="scoutRaw"' + (scoutRawOpen ? ' open' : '') + '><summary>Raw log <span class="dim">' + esc(s.logPath) + ' · last 200 lines</span></summary>' +
    '<pre class="slog" id="scoutLog" tabindex="0" aria-label="Scout log">' + esc(s.log || 'No runs yet.') + '</pre></details></div>';

  const body = byId('logbody');
  const top = body.scrollTop;
  body.innerHTML = h;
  body.scrollTop = top;
  const lg = byId('scoutLog'); lg.scrollTop = lg.scrollHeight;
  byId('scoutRaw').addEventListener('toggle', (e) => { scoutRawOpen = e.target.open; });
  byId('scoutAbout').addEventListener('toggle', (e) => { scoutAboutOpen = e.target.open; });
  body.querySelectorAll('[data-scopy]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await copyText(b.dataset.scopy);
    b.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  }));
  body.querySelectorAll('[data-sopen]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    closeLog();
    if (boardOn) openFromBoard(a.dataset.sopen);
    else { selected = a.dataset.sopen; renderList(); renderDetail(true); }
  }));
  body.querySelectorAll('[data-stag]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-sopen]')) return;
    e.preventDefault(); boardWithTag(el.dataset.stag);
  }));
  body.querySelectorAll('[data-sunmute]').forEach((el) => el.addEventListener('click', async () => {
    const r = await post('/api/scout/unmute', { project: el.dataset.p, [el.dataset.sunmute]: el.dataset.v });
    if (r.ok) renderScout();
  }));
  body.querySelectorAll('[data-srun]').forEach((el) => el.addEventListener('click', () => { scoutPick = el.dataset.srun; renderScout(); }));
  body.querySelectorAll('[data-spage]').forEach((el) => el.addEventListener('click', () => { scoutPage += +el.dataset.spage; renderScout(); }));
  byId('scoutRun')?.addEventListener('click', async () => { const r = await post('/api/scout/run', {}); if (r.ok) { scoutPick = null; renderScout(); } });
  // while it runs, follow it; when it ends, the new proposals come onto the board
  if (s.running) setTimeout(renderScout, 1500);
  else if (scoutWasRunning) refresh();
  scoutWasRunning = s.running;
}
let scoutRawOpen = false;
let scoutAboutOpen = null;   // null: open until the first run, then folded; after a click, what you chose
byId('scoutBtn').addEventListener('click', () => (byId('logpane').classList.contains('open') && byId('logtitle').textContent === SCOUT_TITLE ? closeLog() : openScout()));

// --- 🚢 Fleet drawer: the bootstrap upgrade wave of the current templates — the canary, each project's run and PR,
// and Start wave, Pause/Resume, Retry canary, Next canary. Data: GET /api/fleet. Guide: docs/plans-dashboard.md, "Fleet waves".
const FLEET_TITLE = '🚢 fleet';
let fleetTimer = null;   // the one reload timer of the drawer
const fleetShowing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === FLEET_TITLE;
/** Opens the 🚢 Fleet drawer in the side pane and draws it. */
function openFleet() {
  closeLog(); setBack(null);
  byId('logtitle').textContent = FLEET_TITLE;
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderFleet();
}
const FLEET_TONE = { merged: 'ok', pr: 'ok', same: 'ok', 'up-to-date': 'ok', running: 'warn', starting: 'warn', waiting: 'warn',
  failed: 'bad', closed: 'bad', 'status-error': 'bad' };
/**
 * Draws the Fleet drawer from GET /api/fleet: the templates and wave head, the buttons, and one row per project that
 * the project picker holds. While the drawer is open, it draws again every 5 s with one timer (fleetTimer).
 */
async function renderFleet() {
  clearTimeout(fleetTimer); fleetTimer = null;
  if (!fleetShowing()) return;
  let f;
  try { f = await (await fetch('/api/fleet')).json(); } catch { f = null; }
  if (!fleetShowing()) return;
  clearTimeout(fleetTimer);
  fleetTimer = setTimeout(renderFleet, 5000);
  const body = byId('logbody');
  // an error answer (for example HTTP 500 with { error }) has no project list: the same message as no answer
  if (!f || !Array.isArray(f.projects)) { body.innerHTML = '<div class="setup">The dashboard did not answer. It tries again in 5 s.</div>'; return; }
  const w = f.wave;
  const btn = (action, label) => '<button class="hdbtn" data-fleet="' + escA(action) + '">' + esc(label) + '</button>';
  let h = '<div class="fl-head"><div>Templates <code>' + esc(f.templatesHash || '?') + '</code>' +
    (f.ready ? '' : ' · <span class="fl-bad">Templates: ' + esc(f.why) + '</span>') + '</div>';
  if (w) {
    h += '<div>Wave <code>' + esc(w.hash) + '</code> · ' + esc(w.stage) + (w.canary ? ' · canary <b>' + esc(w.canary) + '</b>' : '') + '</div>';
    if (w.why) h += '<div class="fl-bad">' + esc(w.why) + '</div>';
    if (w.collect && w.collect.output) h += '<div class="dim">Collector: ' + esc(w.collect.output) + '</div>';
  } else h += '<div class="dim">No wave yet. Baseline <code>' + esc(f.baseline || '?') + '</code>: a later template change starts one.</div>';
  if (f.paused) h += '<div class="fl-warn">Paused: no new start. Live runs go on.</div>';
  h += '<div class="fl-btns">' + btn(f.paused ? 'resume' : 'pause', f.paused ? 'Resume' : 'Pause');
  if (f.ready && (!w || w.hash !== f.templatesHash || w.stage === 'superseded')) h += btn('start', 'Start wave');
  const canary = w && w.canary ? w.members[w.canary] : null;
  if (w && w.stage === 'blocked' && canary && canary.state === 'failed') h += btn('retry', 'Retry canary');
  if (w && w.stage === 'blocked') h += btn('next', 'Next canary');
  h += '</div></div>';
  const rows = f.projects.filter((r) => scopeHas(projScope, r.name, state));
  h += '<table class="fl-table"><thead><tr><th>Project</th><th>Role</th><th>State</th><th>PR</th><th>Files</th></tr></thead><tbody>';
  for (const r of rows) {
    const pr = r.pr && r.pr.url ? '<a href="' + escA(r.pr.url) + '" target="_blank" rel="noopener">#' + esc(String(r.pr.number)) + '</a>'
      : r.pr ? '#' + esc(String(r.pr.number)) : '';
    h += '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.role || '') + '</td><td><span class="fl-state ' + (FLEET_TONE[r.state] || '') + '"' +
      (r.error ? ' title="' + escA(r.error) + '"' : '') + '>' + esc(r.state) + '</span>' +
      (r.error ? '<div class="dim fl-err">' + esc(r.error) + '</div>' : '') + '</td><td>' + pr + '</td><td>' +
      (r.differ != null ? esc(String(r.differ)) : '') + '</td></tr>';
  }
  h += '</tbody></table>';
  const hidden = f.projects.length - rows.length;
  if (hidden) h += '<div class="dim">' + hidden + ' project' + (hidden === 1 ? '' : 's') + ' hidden by the picker</div>';
  body.innerHTML = h;
  body.querySelectorAll('[data-fleet]').forEach((el) => el.addEventListener('click', async () => {
    el.disabled = true;
    // a request that fails (the server restarts) still reloads the drawer, so the button does not stay off
    try { await post('/api/fleet', { action: el.dataset.fleet }); }
    catch { alert('⚠️ The dashboard did not answer. Try again in a few seconds.'); }
    renderFleet();
  }));
}
byId('fleetBtn').addEventListener('click', () => (fleetShowing() ? closeLog() : openFleet()));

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
// the recent picks of the owner, newest first: the header shows them as one-click chips, Ctrl+` goes to the first one
let scopeRecent = [];
try { const r = JSON.parse(localStorage.getItem('dash-scope-recent') || '[]'); if (Array.isArray(r)) scopeRecent = r.filter((x) => typeof x === 'string'); } catch {}
/**
 * Sets the pick, saves it, and draws the picker, the sidebar, the tabs and the Board again. It opens and closes nothing.
 * On Insights, the pick also goes into the waiting Dashboard query (dashSearch), so Ship does not bring back the old pick;
 * a waiting plan outside the pick leaves that query, as an open plan outside the pick closes.
 */
function scopeSet(v) {
  projScope = v; saveScope();
  if (pageNow === 'insights') {
    const q = new URLSearchParams(dashSearch), wp = q.get('sel') && find(q.get('sel'));
    q.set('proj', scopeToUrl(v));
    if (wp && !scopeHas(v, wp.project, state)) for (const k of ['sel', 'tab', 'file']) q.delete(k);
    dashSearch = '?' + q;
  }
  drawScopeBtn(); renderList(); drawSessionTabs(); renderBoard(); renderBar();
  if (pageNow === 'insights' && insData) renderInsights();   // the chips and every panel but Quota follow the pick
}
/**
 * Sets the pick that the owner made (a picker row, ✕, "+N other"). An open plan outside the pick closes: the first tab
 * of the pick opens, else nothing (on the Board, the panel closes). A group pick shows its checklist, except on the Board.
 */
function setProjScope(v) {
  scopePush = true;
  scopeRecent = scopeRecentAdd(scopeRecentAdd(scopeRecent, projScope), v);
  try { localStorage.setItem('dash-scope-recent', JSON.stringify(scopeRecent)); } catch {}
  const was = selected, p = selected && find(selected);
  if (p && !scopeHas(v, p.project, state))
    selected = boardOn ? null : tabsShown(sessionTabs, (k) => !!find(k) && scopeHas(v, find(k).project, state))[0] || null;
  applyView();
  scopeSet(v);
  // on Stats (Insights) a group pick only sets the pick, as a project pick does: the checklist is a part of Ship
  if (v.startsWith('group:') && !boardOn && pageNow !== 'insights') return showChecklist(v.slice(6));
  if (selected) renderDetail(selected !== was); else renderEmptyDetail();
}
/** Draws the picker label, its ✕, the search placeholder and the ⚡ button for the pick. */
function drawScopeBtn() {
  const b = byId('scopeBtn');
  if (!b) return;
  const s = projScope, g = s.startsWith('group:') ? s.slice(6) : null;
  b.innerHTML = !s ? 'All projects' : g ? '☑ ' + esc(g) : projPill(s) + ' ' + esc(s);
  b.title = !s ? 'All projects. Click to show one project or one group' : (g ? 'Group ' + g : s) + '. Click to pick another';
  b.closest('.scopebox')?.classList.toggle('on', !!s);
  byId('scopeClr').hidden = !s;
  const rc = byId('scopeRecent');
  if (rc) rc.innerHTML = scopeRecentShown(scopeRecent, s, state).map((v, i) => {
    const rg = v.startsWith('group:') ? v.slice(6) : null;
    const name = rg ? 'group ' + rg : v;
    return '<span class="scoperc"><button class="hdbtn scoperc-go" data-recent="' + escA(v) + '" title="' + escA((rg ? 'Group ' + rg : v) + (i ? '' : ' (Ctrl+`)')) + '">' +
      (rg ? '☑ ' + esc(rg) : projPill(v) + ' ' + esc(v)) + '</button>' +
      '<button class="hdbtn scoperc-x" data-recent-drop="' + escA(v) + '" title="' + escA('Remove ' + name + ' from the recent picks') + '" aria-label="' + escA('Remove ' + name + ' from the recent picks') + '">×</button></span>';
  }).join('');
  byId('q').placeholder = s ? 'search in ' + (g || s) + '…' : 'search plans, archived too…';
  const sa = byId('suggestAll');
  if (s && !g) {
    const e = state.find((x) => x.name === s);
    sa.textContent = '⚡ ' + projLook(s).short;
    sa.disabled = !(e && e.hasLanes);
    sa.title = e && e.hasLanes ? 'Suggest a parallel launch batch for ' + s
      : s + ' has no lane checker (.claude/scripts/plan-lanes.mjs), so no batch can be suggested';
  } else {
    sa.disabled = lanesAllBusy;
    sa.textContent = lanesAllBusy ? '⚡ …' : '⚡ All';
    sa.title = 'Suggest one parallel launch batch across all projects';
  }
}
let scopeMenuQ = '';   // the text in the picker's filter box
/** Fills the picker menu: a filter box, then the rows of scopeMenu() with a ✓ on the pick and their counts. */
function drawScopeMenu() {
  const M = byId('scopemenu');
  const q = scopeMenuQ.trim().toLowerCase();
  const rows = scopeMenu(state).filter((r) => r.kind === 'client' || !q || (r.kind === 'all' ? 'all projects' : r.label).toLowerCase().includes(q))
    // a client name shows only above a project or group row that is left
    .filter((r, i, a) => r.kind !== 'client' || (a[i + 1] && a[i + 1].kind !== 'client'));
  const counts = (v) => {
    const ps = plans.filter((p) => scopeHas(v, p.project, state));
    const wait = ps.filter((p) => !p.live && !p.launch && outOf(p) === 'needs-you').length, run = ps.filter((p) => p.live).length;
    return (wait ? '<span class="chip ok" title="waiting on you">✓ ' + wait + '</span>' : '') +
      (run ? '<span class="chip live" title="running">● ' + run + '</span>' : '');
  };
  const row = (r) => r.kind === 'client' ? '<div class="scopecl">' + esc(r.label) + '</div>'
    : '<button class="scoperow ' + r.kind + (r.indent ? ' ind' : '') + (r.value === projScope ? ' cur' : '') + '" data-scope="' + escA(r.value) + '"' +
      (r.value === projScope ? ' aria-current="true"' : '') + ' title="' + escA(r.kind === 'all' ? 'All projects' : r.kind === 'group' ? 'Group ' + r.label + ': ' + r.repos + (r.repos === 1 ? ' repo' : ' repos') : r.label) + '">' +
      '<span class="scopeck">' + (r.value === projScope ? '✓' : '') + '</span>' +
      (r.kind === 'all' ? '<span class="scopen">All projects</span>'
        : r.kind === 'group' ? '<span class="scopen">☑ ' + esc(r.label) + '</span><span class="dim scoperepos">' + r.repos + (r.repos === 1 ? ' repo' : ' repos') + '</span>'
        : projPill(r.value) + '<span class="scopen">' + esc(r.label) + '</span>') +
      '<span class="scopecnt">' + counts(r.value) + '</span></button>';
  // a project or group row gets a 🔔 that mutes its alerts; "All projects" has none (the ⋯ menu switch does that)
  const bell = (r) => {
    const muted = scopeMuted(r.value, state);
    const title = muted ? 'Alerts muted for ' + r.label + ': no sound, no notification. Click to turn them on'
      : r.kind === 'group' ? 'Mute the alerts of every repo in ' + r.label : 'Mute the alerts of ' + r.label;
    return '<button class="scopebell" data-mute="' + escA(r.value) + '" aria-pressed="' + muted + '"' + (muteBusy ? ' disabled' : '') +
      ' title="' + escA(title) + '" aria-label="' + escA(title) + '">' + (muted ? '🔕' : '🔔') + '</button>';
  };
  const line = (r) => r.kind === 'client' ? row(r) : '<div class="scopeline">' + row(r) + (r.kind === 'all' ? '' : bell(r)) + '</div>';
  let list = M.querySelector('.scoperows');
  if (!list) {
    M.innerHTML = '<input class="scopeq" type="search" autocomplete="off" spellcheck="false" placeholder="Filter projects…" aria-label="Filter projects">' +
      '<div class="scoperows"></div>';
    list = M.querySelector('.scoperows');
  }
  // a redraw for a state tick gives the focus back to the row or the bell that had it
  const act = list.contains(document.activeElement) ? document.activeElement : null;
  const had = act ? act.dataset.scope : null, hadBell = act ? act.dataset.mute : null;
  list.innerHTML = rows.some((r) => r.kind !== 'client') ? rows.map(line).join('') : '<div class="scopecl">No match</div>';
  if (had != null) [...list.querySelectorAll('[data-scope]')].find((el) => el.dataset.scope === had)?.focus();
  if (hadBell != null) [...list.querySelectorAll('[data-mute]')].find((el) => el.dataset.mute === hadBell)?.focus();
}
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
/**
 * Gives the part of a ledger.md text that the checklist shows: without `# ` title lines, without the help line
 * of the template ("Goals, holds and notes of this group. …"), and without `## ` sections that have no text.
 * Gives '' when nothing is written.
 */
function ledgerBody(text) {
  const parts = String(text || '').replace(/\r\n/g, '\n').split(/^(?=## )/m);
  const out = [];
  for (const part of parts) {
    const lines = part.split('\n').filter((l) => !/^# /.test(l) && !l.startsWith('Goals, holds and notes of this group.'));
    const head = lines[0] && lines[0].startsWith('## ') ? lines.shift() : null;
    const rest = lines.join('\n').trim();
    if (rest) out.push((head ? head + '\n\n' : '') + rest);
  }
  return out.join('\n\n');
}
/**
 * Gives the fold of group `g` whose projects are `names`, from the fold set `closed` (collapsedProjects):
 * 'hide' (only the group bar), 'min' (only the project headers) or 'open' (projects and plans).
 * A hidden group is the key 'grp:<g>' in the set; a project header alone is the project name in the set.
 */
const groupFold = (g, names, closed) =>
  closed.has('grp:' + g) ? 'hide' : names.length && names.every((n) => closed.has(n)) ? 'min' : 'open';
/** Moves group `g` one fold on: open → min → hide → open. It changes `closed` and gives the new fold. */
function groupFoldNext(g, names, closed) {
  const was = groupFold(g, names, closed);
  if (was === 'open') names.forEach((n) => closed.add(n));
  else if (was === 'min') closed.add('grp:' + g);
  else { closed.delete('grp:' + g); names.forEach((n) => closed.delete(n)); }
  return groupFold(g, names, closed);
}
// one 16 × 16 drawing per fold, so each sits in the middle of its button (text arrows have other sizes and baselines)
const FOLD_SVG = (d) => '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + d +
  '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const GROUP_FOLD = {
  open: [FOLD_SVG('M3.5 6 8 10.5 12.5 6'), 'Projects and plans shown. Click to show only the projects'],
  min: [FOLD_SVG('M6 3.5 10.5 8 6 12.5'), 'Only the projects shown. Click to hide them'],
  hide: [FOLD_SVG('M3.5 3.5 8 8 3.5 12.5M8.5 3.5 13 8 8.5 12.5'), 'Projects hidden. Click to show the projects and their plans'],
};
/**
 * Gives the HTML of the group bar of `group` in the sidebar: the fold button (fold `fold`, `repos` projects) and the
 * button that opens the checklist, with the counts `info` (state groupInfo); `on` marks the group shown now.
 */
function groupBarHtml(group, info, on, fold = 'open', repos = 0) {
  const n = (info && info.tickets) || 0, you = (info && info.needsYou) || 0;
  const [icon, tip] = GROUP_FOLD[fold] || GROUP_FOLD.open;
  return '<div class="grpbar' + (on ? ' on' : '') + '"><button class="grpfold" data-grpfold="' + escA(group) + '" data-fold="' + fold + '" title="' + tip +
    '" aria-label="' + escA(group) + ': ' + tip + '">' + icon + '</button>' +
    '<button class="grpopen" data-ckgroup="' + escA(group) + '" aria-pressed="' + !!on +
    '" title="Open the checklist of ' + escA(group) + ': what needs you, each ticket across its repos, and the goals">' +
    '<span class="grpname">☑ ' + esc(group) + '</span><span class="grpcnt">' + n + ' ticket' + (n === 1 ? '' : 's') +
    (fold === 'hide' ? ' · ' + repos + ' repo' + (repos === 1 ? '' : 's') + ' hidden' : '') + '</span>' +
    (you ? '<span class="grpyou">' + you + ' needs you</span>' : '') + '</button></div>';
}
// the PR boxes of the Contracts jump card that the owner unticked ("<project>\n<path>#<n>"), for the open page only
const ckJumpOff = new Set();
/**
 * Gives the HTML of the "Contracts jump" box for the `contracts` items of GET /api/ledger, or '' when there are none.
 * `off` holds the unticked PR boxes. It has no side effects.
 */
function jumpCardHtml(items, off) {
  if (!Array.isArray(items) || !items.length) return '';
  const n7 = (x) => esc(String(x || '').slice(0, 7) || '—');
  const prLink = (p) => (p.url ? '<a href="' + escA(p.url) + '" target="_blank">#' + esc(String(p.number)) + '</a>' : '#' + esc(String(p.number)));
  const nums = (list) => list.map((p) => '#' + String(p.number)).join(', ');
  let h = '<div class="ck-box"><h3>Contracts jump</h3>';
  for (const it of items) {
    const key = String(it.project) + '\n' + String(it.path);
    const branch = esc(String(it.branch || '?'));
    const confirm = '<button class="mini" data-jconfirm="' + escA(key) + '">Confirm</button>';
    h += '<div class="ck-jump"><div class="ck-key">' + projPill(it.project) + ' <b>' + esc(String(it.path)) + '</b> <span class="dim">' +
      n7(it.pin) + ' → ' + n7(it.tip) + ' (origin/' + branch + ')</span></div>';
    const st = it.state;
    // the drafts of the upstream are left out of a jump: say so, else "no open PR" is wrong while drafts are open
    const draftNote = (it.drafts || []).length ? ' (' + esc(nums(it.drafts)) + (it.drafts.length === 1 ? ' is a draft' : ' are drafts') + ', left out)' : '';
    if (st === 'unchecked') h += '<div class="dim">Not checked yet. The watcher checks once a minute.</div>';
    else if (st === 'error') h += '<div class="bad">' + esc(String(it.error || 'error')) + '</div>';
    else if (st === 'up-to-date') h += '<div class="dim">Not behind origin/' + branch + '. No open, non-draft PR upstream' + draftNote + '.</div>';
    else if (st === 'diverged') h += '<div class="dim">The pin is ahead of origin/' + branch + ' or on another line. No jump is offered.</div>';
    else if (st === 'blocked') {
      h += '<div>A jump plan is on its way:</div>';
      for (const b of it.blockers || []) {
        if (!b.slug) { h += '<div class="bad">Cannot read the open PRs of this repo: ' + esc(String(b.error || '')) + '. No jump is offered until they can be read.</div>'; continue; }
        h += '<div class="ck-row"><a href="#" data-sopen="' + escA(String(it.project) + '/' + b.slug) + '">' + esc(String(b.slug)) + '</a>' +
          (b.pr ? ' ' + prLink(b.pr) + ' <span class="dim">' + esc(String(b.pr.state || '').toLowerCase()) + '</span>' : '') +
          (b.pushed === true ? ' <span class="chip ok">pushed ✓</span>' : b.pushed === false ? ' <span class="chip warn">not on origin yet ✗</span>' : '') + '</div>' +
          (b.pushed === false && b.push ? '<pre class="ck-push">' + esc(String(b.push)) + '</pre>' : '');
      }
      h += '<div class="dim">Archive the plan to get a new recommendation.</div>';
    } else if (st === 'batch') {
      h += '<div>Recommended: one jump after ' + esc(nums(it.recommended || [])) + draftNote + '</div>';
      for (const p of it.recommended || []) {
        const n = String(p.number);
        h += '<label><input type="checkbox" data-jkey="' + escA(key) + '" data-jpr="' + escA(n) + '"' + (off && off.has(key + '#' + n) ? '' : ' checked') + '> ' +
          prLink(p) + ' ' + esc(String(p.title || '')) + '</label>';
      }
      h += confirm;
    } else if (st === 'now') h += '<div>No open, non-draft PR upstream' + draftNote + '. Jump now to ' + n7(it.tip) + '.</div>' + confirm;
    h += '</div>';
  }
  return h + '</div>';
}
/** Binds the PR boxes and the Confirm buttons of the Contracts jump box in `body`, after each paint of the checklist. */
function bindJumpCard(body) {
  body.querySelectorAll('[data-jpr]').forEach((c) => c.addEventListener('change', () => {
    const k = c.dataset.jkey + '#' + c.dataset.jpr;
    if (c.checked) ckJumpOff.delete(k); else ckJumpOff.add(k);
  }));
  body.querySelectorAll('[data-jconfirm]').forEach((btn) => btn.addEventListener('click', async () => {
    const [project, path] = btn.dataset.jconfirm.split('\n');
    // the key holds a line end: compared here, not in an attribute selector
    const prs = [...body.querySelectorAll('[data-jpr]')].filter((c) => c.dataset.jkey === btn.dataset.jconfirm && c.checked)
      .map((c) => +c.dataset.jpr);
    if (prs.length > 50) return alert('Pick at most 50 PRs.');
    try {
      const r = await post('/api/contracts/jump', { project, path, prs });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot write the jump plan: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
}
// a checkpoint due in this time or less is "soon": the time line and the status row show it in yellow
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
    const [cls, sym, sub] = c.reached ? ['ok', '✓', 'reached' + (c.reachedAt ? ' ' + ckWhen(c.reachedAt, now) : '')]
      : c.missed ? ['bad', '✗', 'missed ' + ckWhen(c.missedAt || c.at, now)]
      : c.at - now <= CK_SOON_MS ? ['warn', '!', 'in ' + ckSpan(c.at - now)]
      : ['', deadline ? '◎' : '○', 'in ' + ckSpan(c.at - now)];
    h += '<div class="ck-mk' + (p < 15 ? ' ck-l' : p > 85 ? ' ck-r' : '') + (low ? ' ck-low' : '') + '" style="left:' + p.toFixed(1) + '%">' +
      '<span class="ck-dot' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + sym + '</span>' +
      // a checkpoint of many tickets names 3 of them; the full list is in the title
      '<span class="ck-mk-t" title="' + escA((c.refs || []).join(', ')) + '">' + esc(cpName(c, 3) + ' · ' + ckWhen(c.at, now)) + '</span>' +
      '<span class="ck-mk-s' + (cls ? ' ' + cls : '') + '">' + esc(sub) + '</span></div>';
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
const ckSprintTab = new Map();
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
 * Gives the HTML of the ticket `t` (number `n` in the sprint) as one row of the sprint table at `now` (ms): #, Item (the
 * label and its `also in` chips), Ticket, Repo (its `@project` pills), Plan, State and Waits for. Plan links the plans that
 * are not done by their short name (the slug without its time stamp; the title is the tooltip) (with their repo when the ticket has more than one) and names the repos with no plan; a ticket whose plans
 * are all done shows their PR links (or the count). State is the sprintBucket() chip; a plan in progress names its step,
 * and plans that are all done but not merged say "waits for merge". Waits for is the conductor's note (`t.note`, with its
 * time), else what the state waits for, dimmed. `next` marks the row of the Next card. `live` is the name of the sprint
 * when it is proposed, active or paused (else ''): then a "needs plan" row gets ✓ Mark done (work done with no plan,
 * POST /api/sprint/done) and a ticket marked done by hand (`t.doneByHand`) gets Undo. All text is escaped.
 */
/**
 * Gives the HTML of the ref of the sprint ticket `t` (`{ ref, repo, number, projects }`): a link to its GitHub issue, or the
 * escaped ref when the address is not known. The link shows only #n (the Repo column names the repo; the full ref is the
 * tooltip). A full ref links by its repo; a bare #n by the issues address of the ticket's first project. Example:
 * `example/acme-web#42` gives `<a href="https://github.com/example/acme-web/issues/42" … title="example/acme-web#42">#42</a>`.
 */
function sprintRefHtml(t) {
  const ref = String(t.ref || ''), m = ref.match(/^(?:([\w.-]+\/[\w.-]+))?#(\d+)$/);
  if (!m) return esc(ref);
  const sp = state.find((x) => x.name === (t.projects || [])[0]);
  const url = ticketUrl({ repo: m[1] || null, number: +m[2] }, sp && sp.issuesUrl);
  if (!url) return esc(ref);
  return '<a href="' + escA(url) + '" target="_blank" rel="noopener" title="' + escA(ref) + '">#' + m[2] + '</a>';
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
  const projects = t.projects || [], first = state.find((x) => x.name === projects[0]);
  const url = ticketUrl({ repo: m[1] || null, number: +m[2] }, first && first.issuesUrl).toLowerCase();
  return !!url && state.some((s) => projects.includes(s.name) && (s.planning || [])
    .some((l) => (l.tickets || []).some((k) => ticketUrl(k, s.issuesUrl).toLowerCase() === url)));
}
function sprintRowHtml(t, n, now, next, live) {
  const plans = t.plans || [], b = sprintBucket(t), projects = t.projects || [];
  const open = plans.filter((p) => p.step !== 'done').sort((a, c) => CK_STEP_RANK.indexOf(a.step) - CK_STEP_RANK.indexOf(c.step));
  const missing = sprintNeed(t);
  const many = projects.length > 1 || new Set(plans.map((p) => p.project)).size > 1;
  // the short name of a plan: its slug without the time stamp; the title is the tooltip
  const short = (slug) => String(slug).replace(/^\d{8}-\d{6}-/, '');
  const link = (p) => '<span class="ck-tk-p">' + (many ? projPill(p.project) : '') + '<a href="#" data-sopen="' + escA(p.project + '/' + p.slug) + '" title="' + escA(p.title || p.slug) + '">' + esc(short(p.slug)) + '</a>' +
    (p.pr && p.pr.number ? ' <a class="dim" href="' + escA(p.pr.url || '#') + '" target="_blank" rel="noopener">#' + esc(String(p.pr.number)) + '</a>' : '') + '</span>';
  const prs = plans.filter((p) => p.pr && p.pr.number).slice(0, 4);
  let plan = open.map(link).join('');
  if (!open.length && plans.length) plan = prs.length
    ? '<span class="dim">merged:</span> ' + prs.map((p) => (many ? projPill(p.project) : '') + '<a href="' + escA(p.pr.url || '#') + '" target="_blank" rel="noopener">#' + esc(String(p.pr.number)) + '</a>').join(' ')
    : '<span class="dim">' + plans.length + ' done plan' + (plans.length > 1 ? 's' : '') + '</span>';
  if (missing.length && b !== 'done') plan += '<span class="ck-tk-p dim">no plan: ' + missing.map((p) => projPill(p)).join('') + '</span>';
  if (!plan) plan = '<span class="dim">' + (t.doneByHand ? 'done by hand' : 'no plan yet') + '</span>';
  let [state, cls] = CK_TK_STATE[b];
  if (b === 'going') state = open.length ? String(open[0].step).replace(/-/g, ' ') : 'waits for merge';
  // a lead writes a plan for the ticket now: it is planning, not waiting (a running plan still says running)
  if ((b === 'plan' || (b === 'going' && (!open.length || open[0].step !== 'running'))) && sprintPlanning(t)) [state, cls] = ['planning', 'chip warn'];
  const prNums = open.filter((p) => p.step === 'needs-you' && p.pr && p.pr.number).map((p) => '#' + p.pr.number);
  const auto = { you: 'you: open the plan', review: 'you: review and merge PR ' + prNums.join(', '), failed: 'you: open the plan to see why', plan: (missing.length || projects.length) ? 'a plan from the ' + (missing.length ? missing : projects).map(esc).join(' and ') + ' lead' : 'a plan from its lead',
    planned: 'its launch', going: open.length ? '' : 'the last merge', done: '' }[b];
  let waits = t.note && t.note.text ? esc(t.note.text) + (t.note.at ? ' <span class="dim">· ' + esc(ckWhen(Date.parse(t.note.at), now)) + '</span>' : '')
    : auto ? '<span class="dim">' + auto + '</span>' : '';
  // work done with no plan: the owner marks the ticket done by hand (and can take the mark back)
  const mark = (done, label, tip) => ' <button class="mini" data-sprint-done="' + (done ? '1' : '0') + '" data-sprint="' + escA(live) + '" data-ref="' + escA(t.ref || '') + '" title="' + escA(tip) + '">' + label + '</button>';
  if (live && b === 'plan') waits += mark(true, '✓ Mark done', 'The work was done with no plan: count this ticket as done');
  else if (live && t.doneByHand) waits += '<span class="dim">marked done by hand' + (Date.parse(t.doneByHand) ? ' · ' + esc(ckWhen(Date.parse(t.doneByHand), now)) : '') + '</span>' + mark(false, 'Undo', 'Remove the done-by-hand mark');
  return '<tr class="ck-tr ck-tr-' + b + (next ? ' ck-tr-next' : '') + '"><td class="ck-tk-n">' + n + '</td>' +
    '<td class="ck-tk-l">' + esc(t.label || '') + (t.alsoIn || []).map((a) => ' <span class="chip warn">also in ' + esc(a.name) + '</span>').join('') + '</td>' +
    '<td class="ck-tk-ref">' + sprintRefHtml(t) + '</td><td class="ck-tk-repo">' + projects.map((p) => projPill(p)).join('') + '</td>' +
    '<td class="ck-tk-plan">' + plan + '</td><td class="ck-tk-st"><span class="' + cls + '">' + esc(state) + '</span></td><td class="ck-tk-w">' + waits + '</td></tr>';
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
  const act = (a, label, cls = 'mini primary') => '<button class="' + cls + '" data-sprint-act="' + a + '" data-sprint="' + escA(name) + '">' + label + '</button>';
  const you = (text, btns = '', note = '') => ({ i: -1, who: 'you', cls: 'warn', text, btns, note });
  if (s.status === 'proposed') {
    // Discard removes the proposal (POST /api/sprint/discard): the owner never has to confirm a sprint they do not want
    const discard = ' ' + act('discard', 'Discard…', 'mini');
    if ((s.errors || []).length) return you('Fix the errors in the file, then confirm the sprint.', act('open', '✎ Edit') + discard);
    // the server refuses a Confirm after the deadline or a checkpoint time (POST /api/sprint/status)
    const late = !(s.deadline > now) ? 'The deadline' : (s.checkpoints || []).some((c) => c.at != null && c.at <= now && !String(c.id || '').startsWith('deadline ')) ? 'A checkpoint time' : '';
    if (late) return you(late + ' has passed, so Confirm is refused. Change the time in the file first.', act('open', '✎ Edit') + discard);
    const n = (s.tickets || []).length;
    return you('Check the ' + n + ' ticket' + (n === 1 ? '' : 's') + ' and the deadline' + (s.deadlineText ? ' (' + esc(s.deadlineText) + ')' : '') + ', then click Confirm.',
      '<button class="mini primary" data-sprint-act="active" data-sprint="' + escA(name) + '" title="Start the sprint: the conductor begins work on its tickets in order.">Confirm</button>' + discard, sprintConfirmHtml(s));
  }
  // a paused sprint starts no plan and gets no new work from the conductor; runs that are already going finish
  if (s.status === 'paused') return you('Paused: its plans do not start and the conductor gives it no new work. Runs that are already going finish. Other plans can run' +
    (s.everythingElse === 'runs' ? '.' : ', also while the sprint says everything else waits.'), act('active', '▶ Resume'));
  if (s.status !== 'active') return null;
  if ((s.errors || []).length) return you('Fix the errors in the file: until then the sprint holds nothing and its plans cannot start.', act('open', '✎ Edit'));
  const f = sprintFacts(s, now);
  if (f.total && f.done === f.total) return you('All ' + f.total + ' tickets are done. End the sprint, so the other plans run again.', act('ended', 'End sprint…'));
  if (cond && !cond.on) return you('Nobody works on this sprint: the conductor is off.', '<button class="mini primary" data-ck-cond-on="1">Turn on the conductor</button>');
  const tickets = s.tickets || [];
  for (let i = 0; i < tickets.length; i++) {
    const p = (tickets[i].plans || []).find((x) => x.step === 'needs-you');
    const pr = p && p.pr && p.pr.state === 'OPEN' && p.pr.number ? p.pr : null;
    if (p) return { i, who: 'you', cls: 'warn', text: pr ? 'PR #' + esc(String(pr.number)) + ' of plan “' + esc(p.title || p.slug) + '” waits for your review and merge.'
      : 'Plan “' + esc(p.title || p.slug) + '” needs you.',
      btns: '<button class="mini primary" data-sopen="' + escA(p.project + '/' + p.slug) + '">Open plan</button>', note: '' };
  }
  if (f.missed.length) return { i: -1, who: 'conductor', cls: 'bad', text: esc(f.missed.map((c) => cpName(c)).join(', ')) + ' missed' + (s.cut ? ' — cut rule: ' + esc(s.cut) : '') +
    '. The conductor proposes the cut: answer it in the conductor chat.', btns: '', note: '' };
  const i = tickets.findIndex((x) => !x.done);
  if (i < 0) return null;
  const plans = tickets[i].plans || [];
  const need = sprintNeed(tickets[i]);
  if (!plans.length || need.length) return sprintNeedPlan(tickets[i], i, need, cond);
  const live = plans.filter((x) => x.step !== 'done').sort((a, b) => CK_STEP_RANK.indexOf(a.step) - CK_STEP_RANK.indexOf(b.step));
  if (!live.length) return { i, who: 'waits for merge', cls: 'dim', text: 'Its plans are done; the ticket waits for its last merge.', btns: '', note: '' };
  return { i, who: 'on its way', cls: 'run', text: 'On its way: ' + live.map((x) => esc(x.project) + ' ' + esc(String(x.step).replace(/-/g, ' '))).join(', ') + '.', btns: '', note: '' };
}
/**
 * Gives the "Next" item (sprintNext()) of the ticket `t` (index `i`) when the projects `need` have no plan yet. It reads
 * the lead chats and the conductor of `cond` and says what really happens: a lead waits for your answer (Open lead), a
 * lead writes the plan now, the conductor sends the request now, or nobody works on it (Ask the conductor sends the plan
 * request to the conductor chat, which also starts a closed chat; the lead buttons stay for a manual
 * plan). With no conductor data it says only who must write the plan. All text is escaped.
 */
function sprintNeedPlan(t, i, need, cond) {
  const ref = esc(t.ref || 'this ticket');
  const names = (ps) => 'the ' + ps.map(esc).join(' and ') + ' lead' + (ps.length > 1 ? 's' : '');
  const leadBtn = (p, cls = 'mini') => '<button class="' + cls + ' ck-wide ck-lead-btn" data-lead="' + escA(p) + '">' + projPill(p) + 'Open ' + esc(p) + ' lead</button>';
  // at most one main button: the first lead in `main`
  const btns = (ps, main = []) => ps.map((p) => leadBtn(p, p === main[0] ? 'mini primary' : 'mini')).join('');
  if (!need.length) return { i, who: 'needs plan', cls: 'acc', text: 'No plan yet for ' + ref + ': the lead of its repo must write one.', btns: '', note: '' };
  const leads = (cond && cond.leads) || null;
  if (!leads) return { i, who: 'needs plan', cls: 'acc', text: 'No plan yet for ' + ref + ': ' + names(need) + ' must write one.', btns: btns(need), note: '' };
  const st = (p) => { const l = leads.find((x) => x.project === p); return l ? ckLeadState(l) : 'closed'; };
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
  const ask = '<button class="mini primary ck-wide" data-ck-cond-plan="' + escA(msg) + '" title="' + escA(msg) + '">Ask the conductor to plan ' + ref + '</button>';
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
    (t ? '<span class="ck-tk-ref">' + esc(t.ref) + '</span><b class="ck-nx-l">' + esc(t.label || '') + '</b>' : '') +
    '<span class="ck-nx-who ' + x.cls + '">' + esc(x.who) + '</span></div>' +
    '<div class="ck-nx-say">' + x.text + '</div>' + (x.btns ? '<div class="ck-nx-btns">' + x.btns + '</div>' : '') + x.note + '</div>';
}
/**
 * Gives the one-line info text of the proposed sprint `s`: what Confirm does (docs/plans-dashboard.md, "Sprints").
 * It names the ticket count, says that other plans wait when the sprint says "everything else waits", and that the owner
 * pushes the plans and merges the PRs (the conductor never does). All text is escaped.
 */
function sprintConfirmHtml(s) {
  const n = (s.tickets || []).length;
  return '<div class="ck-confirm" role="note"><span class="ck-i" aria-hidden="true">ⓘ</span> ' + esc('Confirm starts the sprint: the conductor begins work on these ' + n +
    ' ticket' + (n === 1 ? '' : 's') + ' in this order, and their plans start before ' + (s.everythingElse === 'runs' ? 'any other plans.' : 'other plans, which wait until the sprint ends.') +
    ' You push the plans and merge the PRs; each step that needs you shows in Needs you now.') + '</div>';
}
/**
 * Gives the HTML of the filter pills of a card: `items` are [key, label, count]; `cur` is the key shown now; `attr` is the
 * data attribute a pill sets (with `extra`, more attributes); `right` is HTML on the right of the row.
 */
function ckPillsHtml(items, cur, attr, extra, right) {
  return '<div class="ck-pills"><div class="ck-pills-l" role="tablist">' + items.map(([k, label, n]) => '<button class="ck-pill' + (k === cur ? ' cur' : '') +
    '" role="tab" aria-selected="' + (k === cur) + '" ' + attr + '="' + k + '"' + extra + '>' + esc(label) + ' (' + n + ')</button>').join('') + '</div>' +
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
  const tickets = s.tickets || [], open = tickets.filter((t) => !t.done);
  if (!tickets.length) return '';
  if (!open.length) return 'All tickets are done.';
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
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const out = [];
  const runs = written + write;
  if (runs) {
    out.push('The sprint needs ' + pl(runs, 'more run', 'more runs') + '.');
    const parts = [];
    if (written) parts.push(pl(written, 'plan is', 'plans are') + ' already written');
    if (write) parts.push((written ? write + ' still ' + (write === 1 ? 'has' : 'have') : pl(write, 'plan still has', 'plans still have')) + ' to be written');
    out.push(parts.join(', and ').replace(/^./, (c) => c.toUpperCase()) + '.');
  } else out.push('No more runs to start.');
  if (running) out.push(pl(running, 'run is', 'runs are') + ' going now.');
  if (merge) out.push(pl(merge, 'PR', 'PRs') + ' from finished runs ' + (merge === 1 ? 'is' : 'are') + (runs || running ? ' also' : '') + ' waiting for your merge.');
  return out.join(' ');
}
/**
 * Gives the HTML of the body of the sprint card of `s` at `now` (ms): its goal, its status sentence (sprintStatus()), the filter pills of its sections
 * (ckSprintTab) with the done count and a progress line, the time line of its checkpoints, `next` (the HTML of the Next
 * card, or ''), the Copy image and Copy text buttons, and the table of its tickets in the sprint's order (the row `nxI`
 * is marked as next; -1 marks none). An active sprint and the fold of an ended sprint both use it. All text is escaped.
 */
function sprintDetailHtml(s, now, nxI, next) {
  const name = String(s.name || ''), tickets = s.tickets || [], f = sprintFacts(s, now);
  let h = s.goal ? '<div class="ck-sprint-goal">' + esc(s.goal) + '</div>' : '';
  const status = sprintStatus(s);
  if (status) h += '<div class="ck-sprint-status">' + esc(status) + '</div>';
  // the sections and their counts; the filter shows one section (or all); a filter whose section went empty shows all
  const by = new Map(CK_TK_BUCKETS.map(([k]) => [k, []]));
  tickets.forEach((t, i) => by.get(sprintBucket(t)).push(i));
  const secs = CK_TK_BUCKETS.filter(([k]) => by.get(k).length);
  const want = ckSprintTab.get(name);
  const tab = secs.some(([k]) => k === want) ? want : 'all';
  if (f.total) {
    const pc = (k) => ((k / f.total) * 100).toFixed(1);
    h += ckPillsHtml([['all', 'All', f.total], ...secs.map(([k, label]) => [k, label, by.get(k).length])], tab, 'data-sprint-tab', ' data-sprint="' + escA(name) + '"',
      f.done + '/' + f.total + ' done' + (f.going ? ' · ' + f.going + ' in progress' : '')) +
      '<div class="ck-bar" role="progressbar" aria-label="Tickets done" aria-valuemin="0" aria-valuemax="' + f.total + '" aria-valuenow="' + f.done + '">' +
      '<i class="ck-bar-done" style="width:' + pc(f.done) + '%"></i><i class="ck-bar-go" style="left:' + pc(f.done) + '%;width:' + pc(f.going) + '%"></i></div>';
  }
  h += sprintLineHtml(s, now) + next;
  const rows = tickets.map((t, i) => [t, i]).filter(([t]) => tab === 'all' || sprintBucket(t) === tab);
  // copy the table as a picture or as text, to share it in a chat (Telegram)
  if (rows.length) h += '<div class="ck-tt-tools"><button class="mini" data-sprint-copy="img" title="Copy the table as a picture">⧉ Copy image</button>' +
    '<button class="mini" data-sprint-copy="text" title="Copy the table as plain text">Copy text</button></div>' +
    '<div class="ck-tt-wrap"><table class="ck-tt"><thead><tr><th>#</th><th>Item</th><th>Ticket</th><th>Repo</th><th>Plan</th><th>State</th><th>Waits for</th></tr></thead><tbody>' +
    rows.map(([t, i]) => sprintRowHtml(t, i + 1, now, i === nxI, ['proposed', 'active', 'paused'].includes(s.status) ? name : '')).join('') + '</tbody></table></div>';
  return h;
}
/**
 * Gives the HTML of the "Sprints" box for the `sprints` items of GET /api/ledger (docs/plans-dashboard.md, "Sprints")
 * at `now` (ms), or '' when no sprint is active or proposed and no plan names a sprint that is not active. The cards are
 * grouped by state (active, paused, proposed, then the warning cards); with more than one card, the heading counts them
 * and each group has its own heading. Each active, paused or proposed sprint is one fold (ckFolds key `sp:<name>`, open by
 * default only for an active sprint): its summary holds its name, status, priority, time left, ✎ Edit and ⋯ (End), and
 * while closed a brief line (a small progress line, the done count, and the next ticket or "waits for your Confirm"); its goal; the
 * filter pills of its sections (ckSprintTab) with the done count and a progress line; the time line of its checkpoints;
 * the "Next" card (sprintNextHtml() with `cond`, the conductor); the table of the tickets in the sprint's order
 * (sprintRowHtml(); the pill filter shows the tickets of one CK_TK_BUCKETS key); the go plans of `go` (the conductor's go list) that it holds; its errors;
 * and in the footer the holds and cut rule and the deadline. Ended sprints are in sprintHistoryHtml(); an ended sprint
 * that a plan still names gets a warning card here, with a closed fold (ckFolds key `sprint:<name>`) that shows its
 * table (sprintDetailHtml(), with no Next card). With `pick` (a sprint name; the sprint pill that is selected), only that
 * sprint gets its card (open by default) and the warning cards stay; there is no count line and no group heading. All
 * text is escaped. It has no side effects.
 */
function sprintBoxHtml(list, now = Date.now(), go = [], cond = null, pick = null) {
  // a plan that names a missing or ended sprint is a warning too, also with no active or proposed sprint
  const card = (s) => s.status === 'active' || s.status === 'paused' || s.status === 'proposed';
  if (!Array.isArray(list) || !list.some((s) => card(s) || (s.others || []).length)) return '';
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const btn = (act, name, label, cls = 'mini') => '<button class="' + cls + '" data-sprint-act="' + act + '" data-sprint="' + escA(name) + '">' + label + '</button>';
  // a plan that names a proposed sprint waits for its Confirm; a plan that names a missing or ended sprint is a warning
  const warn = (s) => {
    const wait = s.status === 'proposed';
    // under a proposed sprint, a plan that already shows under its ticket is not listed again
    const shown = new Set((s.tickets || []).flatMap((t) => (t.plans || []).map((p) => p.project + '/' + p.slug)));
    const o = (s.others || []).filter((x) => !wait || !shown.has(x.project + '/' + x.slug));
    if (!o.length) return '';
    return (wait ? '<div class="ck-other-h"><b>Waiting for Confirm (' + o.length + ')</b> <span class="dim">these plans name this sprint but no ticket of it; they can launch after Confirm</span></div>' : '') +
      o.map((x) => '<div class="ck-row ck-other' + (wait ? ' ck-wait' : '') + '">' + projPill(x.project) + '<a href="#" data-sopen="' + escA(x.project + '/' + x.slug) + '">' +
        esc(x.title || x.slug) + '</a>' + (wait ? '' : ' <span class="dim">' + esc(s.status === 'missing' ? 'names sprint ' + (s.name || '') + ', which has no file: the plan gets no sprint priority. Fix its Sprint line.'
          : 'names the ' + (s.status || 'inactive') + ' sprint ' + (s.name || '') + ': the plan gets no sprint priority. Move it to an active sprint or remove its Sprint line.') + '</span>') + '</div>').join('');
  };
  // the cards by state, in this order; each group keeps the order of `list` (priority, then name)
  const groups = { active: [], paused: [], proposed: [], fix: [] };
  for (const s of list) {
    const name = String(s.name || '');
    let h = '';
    if (s.status === 'missing' || !card(s)) {
      if (s.status === 'missing' || (s.others || []).length) {
        h += '<div class="ck-box ck-sprint ck-sp-fix"><div class="ck-sp-head"><span class="ck-sp-name"><i class="ck-sdot bad" aria-hidden="true"></i>' + esc(name) + '</span> ' +
          '<span class="chip' + (s.status === 'missing' ? ' bad' : '') + '">' + esc(s.status === 'missing' ? 'missing' : String(s.status || 'no status')) + '</span></div>' + warn(s) +
          // an ended sprint keeps its tickets: the fold shows its table, with Copy image and Copy text
          ((s.tickets || []).length ? '<details class="ck-sp-more" data-ckfold="' + escA('sprint:' + name) + '"' + ckOpenAttr('sprint:' + name, false) + '><summary>Show the sprint (' +
            s.tickets.length + ' ticket' + (s.tickets.length > 1 ? 's' : '') + ')</summary>' + sprintDetailHtml(s, now, -1, '') + '</details>' : '') + '</div>';
        groups.fix.push(h);
      }
      continue;
    }
    // a selected pill shows only its own sprint
    if (pick != null && name !== pick) continue;
    const f = sprintFacts(s, now);
    const errs = s.errors || [];
    const left =!Number.isFinite(s.deadline) ? '' : s.deadline > now ? ckSpan(s.deadline - now) + ' left' : 'deadline passed';
    // the Next of the sprint: in the one-line brief of the fold, and as the Next card in it
    const nx = s.status === 'active' || s.status === 'paused' ? sprintNext(s, now, cond) : null;
    const nt = nx && nx.i >= 0 ? (s.tickets || [])[nx.i] : null;
    const brief = s.status === 'proposed' ? pl(f.total, 'ticket', 'tickets') + ' · waits for your Confirm'
      : [f.done + '/' + f.total + ' done', f.going ? f.going + ' in progress' : '', s.status === 'paused' ? 'paused: its plans do not start' : '',
        nt ? 'next: ' + nt.ref + (nt.label ? ' ' + nt.label : '') + ' (' + nx.who + ')' : ''].filter(Boolean).join(' · ');
    const pc = (k) => (f.total ? ((k / f.total) * 100).toFixed(1) : '0');
    // one fold per sprint (ckFolds key `sp:<name>`): an active sprint is open by default, a paused or proposed one is closed
    h += '<details class="ck-box ck-sprint ck-spf" data-ckfold="' + escA('sp:' + name) + '"' + ckOpenAttr('sp:' + name, s.status === 'active' || pick != null) + '><summary>' +
      '<div class="ck-sp-head"><span class="ck-sp-name"><i class="ck-sdot ' + (s.status === 'active' ? 'ok' : 'warn') + '" aria-hidden="true"></i>' + esc(name) + '</span>' +
      '<span class="' + (s.status === 'active' ? 'chip ok' : 'chip warn') + '">' + esc(s.status) + '</span>' +
      '<span class="ck-sp-meta">priority ' + esc(String(s.priority ?? '?')) + (left ? ' · ' + esc(left) : '') + '</span>' +
      (f.missed.length ? '<span class="ck-sp-meta bad">' + esc(f.missed.map((c) => cpName(c)).join(', ')) + ' missed</span>'
        : f.soon ? '<span class="ck-sp-meta ck-soon">' + esc(cpName(f.next)) + ' due in ' + esc(ckSpan(f.next.at - now)) + '</span>' : '') +
      '<span class="ck-sp"></span>' +
      // Pause holds the sprint's plans and the conductor's work on it; Resume makes it active again (POST /api/sprint/status)
      (s.status === 'active' ? btn('paused', name, '⏸ Pause') : s.status === 'paused' ? btn('active', name, '▶ Resume', 'mini primary') : '') +
      btn('open', name, '✎ Edit') +
      '<details class="ck-menu"><summary class="mini" title="More actions" aria-label="More actions for sprint ' + escA(name) + '">⋯</summary>' +
      '<div class="ck-menu-pop">' + (s.status === 'proposed' ? btn('discard', name, 'Discard proposal…', 'mini ck-danger')
        : btn('ended', name, 'End sprint…', 'mini ck-danger')) + '</div></details></div>' +
      // the brief shows only while the fold is closed (CSS): a small progress line and one line of text
      '<div class="ck-sp-brief">' + (f.total ? '<span class="ck-bar ck-bar-mini" aria-hidden="true"><i class="ck-bar-done" style="width:' + pc(f.done) + '%"></i>' +
        '<i class="ck-bar-go" style="left:' + pc(f.done) + '%;width:' + pc(f.going) + '%"></i></span>' : '') + '<span class="dim">' + esc(brief) + '</span></div></summary>';
    // the Next card on top; its ticket's row is marked in the table, one row per ticket in the sprint's order
    h += sprintDetailHtml(s, now, nx && nx.i >= 0 ? nx.i : -1, sprintNextHtml(s, now, cond));
    // the go plans of dash launch that this sprint holds (the reason text of sprintHold() names the sprint)
    const held = (go || []).filter((g) => g.held && String(g.held).includes('sprint ' + name + ' '));
    if (held.length) {
      h += '<details class="ck-sp-held"><summary>Held by this sprint (' + held.length + ' plan' + (held.length > 1 ? 's' : '') + ')</summary><ul>' +
        held.map((g) => '<li>' + projPill(g.project) + '<a href="#" data-sopen="' + escA(g.project + '/' + g.slug) + '">' + esc(g.slug) + '</a> <span class="dim">' + esc(g.held) + '</span></li>').join('') +
        '</ul></details>';
    }
    h += errs.map((e) => '<div class="bad">' + esc(e) + '</div>').join('');
    h += warn(s);
    h += '<div class="ck-sp-foot">' + ((s.holds || []).length || s.cut
      ? '<details><summary>' + ((s.holds || []).length ? 'Holds (' + s.holds.length + ')' + (s.cut ? ' and cut rule' : '') : 'Cut rule') + '</summary>' +
        ((s.holds || []).length ? '<ul>' + s.holds.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        (s.cut ? '<div><b>Cut rule:</b> ' + esc(s.cut) + '</div>' : '') + '</details>'
      : '<span></span>') +
      '<span class="ck-sp-dl">deadline ' + esc(String(s.deadlineText || '?')) + ' · everything else ' + (s.everythingElse === 'runs' ? 'runs' : 'waits') + '</span></div></details>';
    groups[s.status].push(h);
  }
  const heads = [['active', 'Active'], ['paused', 'Paused'], ['proposed', 'Proposed'], ['fix', 'Plans that name no live sprint']].filter(([k]) => groups[k].length);
  const many = pick == null && heads.reduce((n, [k]) => n + groups[k].length, 0) > 1;
  // with more than one card: one count line on top, and a heading over each state
  return '<div class="ck-sprints" id="ckSprints"><h3 class="ck-vh">Sprints' +
    (many ? ' <span class="ck-sp-count dim">' + esc(heads.map(([k, label]) => groups[k].length + ' ' + label.toLowerCase()).join(' · ')) + '</span>' : '') + '</h3>' +
    heads.map(([k, label]) => (many ? '<div class="ck-sp-grp">' + esc(label) + ' <span class="dim">(' + groups[k].length + ')</span></div>' : '') + groups[k].join('')).join('') + '</div>';
}
/**
 * Gives the HTML of the folded "Sprint history" box for the ended items of `list` (GET /api/ledger `sprints`) at
 * `now` (ms), or '' with no ended sprint. Each sprint is one closed fold (ckFolds key `hist:<name>`). Its summary has
 * the name, the result chip ("done on time", "deadline missed" or "ended with <n> open"), the start and end time with
 * the span between them (only the end when the start is not known), ✎ Edit, and one line of numbers from its `report`
 * (sprintReport() of the server): tickets done, plans, PRs merged, run time, tokens and cost (a number that is not
 * known is left out). The fold shows the result of each checkpoint, the 3 tickets with the most tokens, and the sprint
 * table (sprintDetailHtml(), with no Next card). It has no `also in` chips: an ended sprint shares no ticket. All text is escaped.
 */
function sprintHistoryHtml(list, now = Date.now()) {
  const ended = (Array.isArray(list) ? list : []).filter((s) => s.status === 'ended');
  if (!ended.length) return '';
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  return '<details class="ck-box ck-hist" data-ckfold="hist"' + ckOpenAttr('hist', false) + '><summary><b>Sprint history</b> <span class="dim">(' + ended.length + ')</span></summary>' +
    ended.map((s) => {
      const name = String(s.name || ''), f = sprintFacts(s, now), r = s.report || {};
      const dl = (s.checkpoints || []).find((c) => String(c.id || '').startsWith('deadline '));
      const open = f.total - f.done;
      const [cls, result] = dl && dl.missed ? ['bad', 'deadline missed'] : open ? ['warn', 'ended with ' + open + ' open'] : ['ok', dl && dl.reached ? 'done on time' : 'done'];
      const start = Date.parse(r.startedAt || ''), end = Date.parse(s.endedAt || '');
      const when = Number.isFinite(end) ? (Number.isFinite(start) && start <= end
        ? ckWhen(start, now) + ' → ' + ckWhen(end, now) + ' · ' + ckSpan(end - start) : 'ended ' + ckWhen(end, now)) : '';
      const nums = [f.done + '/' + f.total + ' tickets done', r.plans ? pl(r.plans, 'plan', 'plans') : '', r.merged ? pl(r.merged, 'PR', 'PRs') + ' merged' : '',
        r.minutes != null ? insMin(r.minutes) + ' of runs' : '', r.tokens != null ? insTok(r.tokens) + ' tokens' : '', r.cost != null ? insUsd(r.cost) : ''].filter(Boolean);
      const cps = (s.checkpoints || []).map((c) => {
        if (String(c.id || '').startsWith('deadline ')) return c.reached ? 'deadline reached' : c.missed ? 'deadline missed' : 'ended before the deadline';
        return cpName(c) + (c.reached ? ' ✓' + (c.reachedAt ? ' ' + ckWhen(c.reachedAt, now) : '') : c.missed ? ' missed' : ' not reached');
      });
      // a long ref (owner/repo#530) shows its number only; the table under it has the whole ref
      const top = (r.top || []).map((t) => String(t.ref).slice(String(t.ref).includes('/') ? String(t.ref).lastIndexOf('#') : 0) + (t.label ? ' ' + t.label : '') + ' (' + insTok(t.tokens) + ' tokens' + (t.cost != null ? ' · ' + insUsd(t.cost) : '') + ')');
      return '<details class="ck-hrow ck-sprint" data-ckfold="' + escA('hist:' + name) + '"' + ckOpenAttr('hist:' + name, false) + '><summary>' +
        '<span class="ck-hhead"><b class="ck-sp-name">' + esc(name) + '</b> <span class="chip ' + cls + '">' + esc(result) + '</span>' +
        (when ? ' <span class="dim">' + esc(when) + '</span>' : '') +
        '<button class="mini" data-sprint-act="open" data-sprint="' + escA(name) + '">✎ Edit</button></span>' +
        '<span class="ck-hnums">' + esc(nums.join(' · ')) + '</span></summary>' +
        (cps.length ? '<div class="ck-hline"><b>Checkpoints:</b> ' + esc(cps.join(' · ')) + '</div>' : '') +
        (top.length ? '<div class="ck-hline"><b>Most tokens:</b> ' + esc(top.join(' · ')) + '</div>' : '') +
        // an ended sprint shares no ticket: its table has no `also in` chips
        sprintDetailHtml({ ...s, tickets: (s.tickets || []).map((t) => ({ ...t, alsoIn: [] })) }, now, -1, '') + '</details>';
    }).join('') + '</details>';
}
/**
 * Binds the Confirm, Pause, Resume, End, ✎ Edit and "Turn on the conductor" buttons and the filter pills of the sprints of `group` in
 * `body`, after each paint of the checklist.
 */
/**
 * Gives the plain text of the sprint table cell `td`: each project pill as `@<project>`, the plans of the Plan cell
 * separated by commas, and the white space made single.
 */
function ckCellText(td) {
  const c = td.cloneNode(true);
  c.querySelectorAll('button').forEach((b) => b.remove());
  c.querySelectorAll('.ppill').forEach((p) => p.replaceWith('@' + (p.getAttribute('title') || p.textContent) + ' '));
  c.querySelectorAll('.ck-tk-p').forEach((p, k) => { if (k) p.before(', '); });
  return c.textContent.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}
/**
 * Gives what Copy image and Copy text of the sprint card `card` share: `{ title, sub, status, head, rows }`. `title` is
 * the sprint name, `sub` the done count and the time left, `status` the status sentence (sprintStatus()), `head` the column names, and `rows` one `{ cells, bucket, next }`
 * per table row shown now (the pill filter applies): the cell texts, the sprintBucket() key and the Next card mark.
 */
function sprintShareData(card) {
  const txt = (sel) => { const e = card.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const sub = [txt('.ck-pills-r'), ...[...card.querySelectorAll('.ck-sp-head .ck-sp-meta')].map((e) => e.textContent.trim())].filter(Boolean).join(' · ');
  return { title: 'Sprint ' + txt('.ck-sp-name'), sub, status: txt('.ck-sprint-status'), head: [...card.querySelectorAll('.ck-tt thead th')].map((th) => th.textContent),
    rows: [...card.querySelectorAll('.ck-tt tbody tr')].map((tr) => ({ cells: [...tr.cells].map(ckCellText),
      bucket: ((tr.className.match(/ck-tr-(\w+)/) || [])[1]) || '', next: tr.classList.contains('ck-tr-next') })) };
}
/**
 * Gives the sprint table `d` (sprintShareData()) as plain text for a chat: the title line, the status sentence, then per ticket one line
 * `<#>. <ticket> <item> <repos> — <state>`, and indented lines for its plan and what it waits for. The Next ticket
 * gets "👉". Empty parts are left out.
 */
function sprintShareText(d) {
  const out = [d.title + (d.sub ? ' — ' + d.sub : '')];
  if (d.status) out.push(d.status, '');
  for (const r of d.rows) {
    const [n, item, ref, repo, plan, state, waits] = r.cells;
    out.push((r.next ? '👉 ' : '') + n + '. ' + [ref, item, repo].filter(Boolean).join(' ') + (state ? ' — ' + state : ''));
    if (plan) out.push('   Plan: ' + plan);
    if (waits) out.push('   Waits for: ' + waits);
  }
  return out.join('\n');
}
// the column widths (CSS px) of the shared picture, in the order of the table's columns
const SHARE_COLS = [30, 230, 70, 150, 280, 100, 250];
const SHARE_STATE = { you: '#cb2431', review: '#9a6700', failed: '#cb2431', plan: '#9a6700', going: '#0366d6', planned: '#586069', done: '#116329' };
/**
 * Gives a canvas with the sprint table `d` (sprintShareData()) drawn as a light picture at 2x: the title, the sub line,
 * the status sentence (bold, wrapped), the column names and one row per ticket. Long cell text wraps inside its column; the # column never wraps. The Next
 * row has a yellow background, and the State text has the color of its sprintBucket() key.
 */
function sprintShareCanvas(d) {
  const pad = 20, lh = 18, cellPad = 6, W = pad * 2 + SHARE_COLS.reduce((a, b) => a + b, 0), font = '-apple-system, "Segoe UI", sans-serif';
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const wrap = (text, w, bold) => {
    g.font = (bold ? '600 ' : '') + '13px ' + font;
    const lines = [];
    let line = '';
    for (const word of String(text).split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && g.measureText(t).width > w) { lines.push(line); line = word; } else line = t;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  // the status sentence wraps over the width of the picture, in bold, under the sub line
  const status = d.status ? wrap(d.status, W - pad * 2, true) : [];
  const layout = d.rows.map((r) => r.cells.map((c, k) => (k === 0 ? [c] : wrap(c, SHARE_COLS[k] - cellPad * 2, k === 2))));
  const rowH = layout.map((cells) => Math.max(...cells.map((l) => l.length)) * lh + cellPad * 2);
  const stTop = pad + 26 + (d.sub ? 20 : 0) + (status.length ? 6 : 0);
  const top = stTop + status.length * lh + 8, headH = 26;
  const H = top + headH + rowH.reduce((a, b) => a + b, 0) + pad;
  cv.width = W * 2; cv.height = H * 2;
  g.scale(2, 2);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  g.fillStyle = '#24292e'; g.font = '600 17px ' + font; g.fillText(d.title, pad, pad);
  if (d.sub) { g.fillStyle = '#586069'; g.font = '13px ' + font; g.fillText(d.sub, pad, pad + 26); }
  g.fillStyle = '#24292e'; g.font = '600 13px ' + font;
  status.forEach((l, j) => g.fillText(l, pad, stTop + j * lh));
  let x = pad;
  g.fillStyle = '#586069'; g.font = '600 12px ' + font;
  d.head.forEach((h, k) => { g.fillText(h, x + cellPad, top + 6); x += SHARE_COLS[k]; });
  let y = top + headH;
  g.fillStyle = '#d0d7de'; g.fillRect(pad, y - 1, W - pad * 2, 1);
  d.rows.forEach((r, i) => {
    if (r.next) { g.fillStyle = '#fff8c5'; g.fillRect(pad, y, W - pad * 2, rowH[i]); g.fillStyle = '#d4a72c'; g.fillRect(pad, y, 3, rowH[i]); }
    x = pad;
    layout[i].forEach((lines, k) => {
      g.font = (k === 2 ? '600 ' : '') + '13px ' + font;
      g.fillStyle = k === 0 ? '#586069' : k === 5 ? (SHARE_STATE[r.bucket] || '#24292e') : '#24292e';
      lines.forEach((l, j) => g.fillText(l, x + cellPad, y + cellPad + j * lh));
      x += SHARE_COLS[k];
    });
    y += rowH[i];
    g.fillStyle = '#eaeef2'; g.fillRect(pad, y - 1, W - pad * 2, 1);
  });
  return cv;
}
/**
 * Copies the sprint table of the card `card` as `kind` ('img': a PNG picture, else plain text) and gives true when
 * it worked. A picture goes through navigator.clipboard in a secure context, else through POST /api/clipboard-image
 * (the server puts it on the macOS clipboard).
 */
async function copySprint(card, kind) {
  const d = sprintShareData(card);
  if (kind !== 'img') return copyText(sprintShareText(d));
  const cv = sprintShareCanvas(d);
  if (window.isSecureContext && navigator.clipboard && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => cv.toBlob(r, 'image/png')) })]);
      return true;
    } catch {}
  }
  const url = cv.toDataURL('image/png');
  const r = await post('/api/clipboard-image', { png: url.slice(url.indexOf(',') + 1) });
  return !!(r && r.ok);
}
function bindSprintBox(body, group) {
  // Copy image / Copy text of a sprint table; the button says the result for 1.5 s
  body.querySelectorAll('[data-sprint-copy]').forEach((b) => b.addEventListener('click', async () => {
    const label = b.textContent, card = b.closest('.ck-sprint');
    b.disabled = true;
    let ok = false;
    try { ok = !!card && await copySprint(card, b.dataset.sprintCopy); } catch {}
    b.textContent = ok ? 'Copied ✓' : 'Copy failed';
    setTimeout(() => { b.textContent = label; b.disabled = false; }, 1500);
  }));
  body.querySelectorAll('[data-sprint-act]').forEach((b) => b.addEventListener('click', async (e) => {
    // a button in a fold's summary (✎ Edit of a history row) does not open or close the fold
    if (e) e.preventDefault();
    const act = b.dataset.sprintAct, name = b.dataset.sprint;
    if (act === 'ended' && !confirm('End sprint ' + name + '?')) return;
    if (act === 'discard' && !confirm('Discard the proposed sprint ' + name + '? Its file is removed; the conductor can propose it again.')) return;
    try {
      const r = act === 'open' ? await post('/api/sprint/open', { group, name })
        : act === 'discard' ? await post('/api/sprint/discard', { group, name })
        : await post('/api/sprint/status', { group, name, status: act });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot change the sprint: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
  // ✓ Mark done / Undo of a sprint row: a ticket whose work was done with no plan (POST /api/sprint/done)
  body.querySelectorAll('[data-sprint-done]').forEach((b) => b.addEventListener('click', async () => {
    const done = b.dataset.sprintDone === '1', name = b.dataset.sprint, ref = b.dataset.ref;
    if (done && !confirm('Mark ' + ref + ' done? Use it only when its work was done with no plan.')) return;
    b.disabled = true;
    try {
      const r = await post('/api/sprint/done', { group, name, ref, done });
      if (!r || r.error) alert('⚠️ ' + ((r && r.error) || 'Cannot mark the ticket.'));
    } catch (e) { alert('⚠️ Cannot mark the ticket: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
  // a filter pill of a sprint card shows one section of its tickets (or all of them)
  body.querySelectorAll('[data-sprint-tab]').forEach((b) => b.addEventListener('click', () => {
    ckSprintTab.set(b.dataset.sprint, b.dataset.sprintTab);
    body._ck = null;
    renderChecklist(true);
  }));
  // "Ask the conductor to plan" of a sprint's Next card: sends its message to the conductor chat and shows that chat
  body.querySelectorAll('[data-ck-cond-plan]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await post('/api/chat/send', { group, slug: 'conductor', text: b.dataset.ckCondPlan });
      if (!r || !r.ok) { alert('⚠️ ' + ((r && (r.output || r.error)) || 'The conductor did not get the message.')); b.disabled = false; return; }
    } catch (e) { alert('⚠️ Cannot send to the conductor: ' + String((e && e.message) || e)); b.disabled = false; return; }
    ckChat = null;
    body._ck = null;
    renderChecklist(true);
  }));
  // "Turn on the conductor" of a sprint's Next card: the same post as the conductor switch
  body.querySelectorAll('[data-ck-cond-on]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await post('/api/conductor', { group, on: true });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot save the conductor switch: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
}
// the folds of the checklist that the owner opened or closed, by their data-ckfold key: a refresh paints them the same way
const ckFolds = new Map();
/** Gives ' open' when the checklist fold `key` is open: the owner's last toggle in this tab, else `dflt`. */
const ckOpenAttr = (key, dflt) => ((ckFolds.has(key) ? ckFolds.get(key) : dflt) ? ' open' : '');
/** Gives the state word of the lead chat `l` (GET /api/ledger `conductor.leads`): closed, asks you, working or idle. */
const ckLeadState = (l) => (!l.live ? 'closed' : l.asks ? 'asks you' : l.busy ? 'working' : 'idle');
/** Gives the slot of the lead chat `l` (plan 3f D6); an answer of an older server has none: slot 1 (LEAD_SLUG). */
const ckLeadSlot = (l) => l.lead || LEAD_SLUG;
/**
 * Gives the HTML of the chat tabs above the chat beside the checklist: one tab for the conductor `K` (GET /api/ledger
 * `conductor`) and one per lead chat slot (plan 3f D6: `data-lead` the project, `data-slot` the slot, the label the
 * project and the slot), each with a dot for its state (red: asks you, blue: working, green: idle, grey: closed); a working
 * or asking tab also shows its state word, and a working dot pulses. The
 * tab of `ckChat` (`{ project, slug }`; null: the conductor) is the current one. Gives '' with no conductor field.
 */
function ckChatTabsHtml(K, ckChat) {
  if (!K) return '';
  const dot = (st) => '<i class="ckdot ' + (st === 'asks you' ? 'asks' : st === 'working' ? 'busy' : st === 'idle' ? 'idle' : 'off') + '" aria-hidden="true"></i>';
  const tab = (lead, slot, label, st) => {
    const cur = lead ? !!ckChat && ckChat.project === lead && ckChat.slug === slot : !ckChat;
    return '<button class="cktab' + (cur ? ' cur' : '') + '" data-lead="' + escA(lead) + '"' + (lead ? ' data-slot="' + escA(slot) + '"' : '') +
      ' aria-pressed="' + cur + '" title="' + escA(st) + '">' + dot(st) + label +
      (st === 'working' || st === 'asks you' ? '<span class="cktab-st ' + (st === 'working' ? 'busy' : 'asks') + '">' + esc(st) + '</span>' : '') + '</button>';
  };
  const cst = K.asks ? 'asks you' : K.busy ? 'working' : K.live ? 'idle' : 'closed';
  return tab('', '', 'Conductor', cst) + (K.leads || []).map((l) => tab(l.project, ckLeadSlot(l), projPill(l.project) + ' ' + esc(ckLeadSlot(l)), ckLeadState(l))).join('');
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
    '<span class="ck-ask-at" title="since ' + escA(since) + ' · answer in the conductor chat">' + esc(since) + '</span></div>';
  const reply = '<button class="mini ck-wide" data-ck-reply="1">Reply in chat</button>';
  if (lines.join(' ').length <= CK_ASK_SHORT && lines.length <= 3)
    return '<div class="ck-ask">' + top + '<div class="ck-ask-sum">' + md(lines.join('\n'), true) + '</div><div class="ck-ask-foot"><span></span>' + reply + '</div></div>';
  const first = lines[0].length > 200 ? lines[0].slice(0, 199) + '…' : lines[0];
  return '<div class="ck-ask">' + top + '<div class="ck-ask-sum">' + inline(first) + '</div><div class="ck-ask-foot">' +
    '<details class="ck-ask-more" data-ckfold="ask"' + ckOpenAttr('ask', false) + '><summary>Show the whole message (' + lines.length + ' lines)</summary>' +
    md(lines.join('\n'), true) + '</details>' + reply + '</div></div>';
}
/**
 * Gives the HTML of the checklist for the GET /api/ledger answer `d`. `ckChat` is the lead chat slot that shows beside
 * the checklist, `{ project, slug }`, or null for the conductor chat.
 * It changes nothing outside itself: mdState.issues is empty while it runs (a bare #41 is not linked to the open plan's repo)
 * and has its old value again when it returns.
 */
function checklistHtml(d, ckChat) {
  const keep = mdState.issues; mdState.issues = '';
  try {
    const hm = (at) => { const t = new Date(at); return isNaN(t) ? '--:--' : String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
    const C = d.chain || { tickets: [], untracked: [] };
    let h = '<div class="ckv"><div class="ck-head"><h2>☑ ' + esc(d.group) + '</h2><div class="dim">' +
      (d.projects || []).map((p) => esc(p.name)).join(' · ') + ' — updates every 5 s</div></div>';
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
    const cur = views.includes(ckView) ? ckView : 'now';
    // the top row: one pill per live sprint (a click shows it in the Sprint view); the Now tab counts what needs you
    // the selected pill: the owner's last pick while that sprint is live, else the first pill (an active sprint first)
    const pills = ['active', 'paused', 'proposed'].flatMap((st) => (d.sprints || []).filter((s) => s.status === st)).map((s) => String(s.name || ''));
    const pick = pills.includes(ckSprintPick) ? ckSprintPick : pills[0] || null;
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
        return '<div class="ck-yrow">' + projPill(r.project) +
          '<a class="ck-yt" href="#" data-sopen="' + escA(r.project + '/' + r.slug) + '" title="' + escA(r.title || r.slug) + '">' + inline(r.title || r.slug) + '</a>' +
          '<span class="ck-ytag">' + (tag ? '<span class="chip">' + esc(tag) + '</span>' : '') + '</span>' + act + '</div>';
      };
      const merge = you.filter((r) => r.pr && String(r.pr.state || '').toUpperCase() === 'OPEN');
      const review = you.filter((r) => !merge.includes(r));
      const rank = (r) => (where(r) ? where(r).rank : 1e9);
      merge.sort((a, b) => rank(a) - rank(b) || (+a.pr.number || 0) - (+b.pr.number || 0));
      const nAnswer = (ask ? 1 : 0) + leadAsks.length;
      const kinds = [['answer', 'Answer', nAnswer], ['confirm', 'Confirm', proposed.length], ['merge', 'Merge', merge.length],
        ['review', 'Review plan', review.length], ['triage', 'Triage', tItems.length]].filter((k) => k[2] || (k[0] === 'triage' && tErrors.length));
      const yTab = kinds.some((k) => k[0] === ckYouTab) ? ckYouTab : 'all';
      const shows = (k) => yTab === 'all' || yTab === k;
      // where the items come from: the sprints of the rows, and "backlog" for rows in no sprint
      const from = [...new Set([...proposed.map((s) => s.name), ...you.map((r) => (where(r) || {}).name || r.sprint || '')])];
      const scope = from.filter(Boolean).concat(from.includes('') ? ['backlog'] : []).join(' + ');
      const sec = (key, label, n, hint, body) => '<div class="ck-sec ck-ysec-' + key + '"><div class="ck-sec-h"><b>' + esc(label) + ' (' + n + ')</b>' +
        (hint ? '<span class="ck-sec-hint">' + esc(hint) + '</span>' : '') + '</div><div class="ck-list">' + body + '</div></div>';
      h += '<div class="ck-box ck-you" id="ckYou"><div class="ck-you-h"><h3>Needs you now <span class="ck-cnt">' + youN + '</span></h3>' +
        (scope ? '<span class="ck-you-scope">' + esc(scope) + '</span>' : '') + '</div>' +
        (kinds.length > 1 ? ckPillsHtml([['all', 'All', youN], ...kinds], yTab, 'data-ck-you-tab', '', '') : '');
      if (nAnswer && shows('answer')) {
        // breaks: the owner message keeps its lines (a git add line must not run into the text)
        h += (ask ? ckAskHtml(String(ask.text || ''), hm(ask.at)) : '') +
          leadAsks.map((l) => '<div class="ck-ask ck-lead-ask"><div class="ck-ask-top"><span class="ck-badge warn">Answer</span>' + projPill(l.project) +
            '<b>' + esc(l.project) + ' ' + esc(ckLeadSlot(l)) + ' asks you</b><button class="mini ck-wide" data-lead="' + escA(l.project) + '" data-slot="' + escA(ckLeadSlot(l)) + '">Open</button></div>' +
            // the first permission card of the slot: its command; Allow / Deny only when the server says the whole input shows
            ((l.waits || []).slice(0, 1).map((w) => '<div class="ck-lead-wait">' + (w.description ? '<div class="dim">' + esc(w.description) + '</div>' : '') +
              '<code>' + esc(w.tool) + (w.what ? ' ' + esc(w.what) : '') + '</code>' + (w.buttons ? '<div class="ck-lead-btns">' +
              ['Allow', 'Deny'].map((x) => '<button class="mini" data-ck-perm="' + (x === 'Allow' ? '1' : '0') + '" data-p="' + escA(l.project) + '" data-s="' + escA(ckLeadSlot(l)) +
                '" data-id="' + escA(w.id) + '">' + x + '</button>').join('') + '</div>' : '') + '</div>').join('')) + '</div>').join('');
      }
      if (proposed.length && shows('confirm')) {
        h += sec('confirm', 'Confirm', proposed.length, 'starts the sprint', proposed.map((s) => {
          const also = (s.tickets || []).filter((t) => (t.alsoIn || []).length).length;
          const errs = (s.errors || []).length;
          return '<div class="ck-yrow ck-sprint-ask"><span class="ck-yt">Sprint <b>' + esc(s.name) + '</b> waits for your confirm' +
            '<span class="dim">' + (s.deadlineText ? ' · deadline ' + esc(s.deadlineText) : '') + (also ? ' · also in other sprints: ' + also + ' tickets' : '') + '</span>' +
            (errs ? ' <span class="bad">· ' + errs + (errs > 1 ? ' errors' : ' error') + ': fix the file first</span>' : '') + '</span>' +
            '<span class="ck-ybtns">' + (!errs ? '<button class="mini primary" data-sprint-act="active" data-sprint="' + escA(s.name) + '">Confirm</button>' : '') +
            '<button class="mini" data-sprint-act="open" data-sprint="' + escA(s.name) + '">✎ Edit</button>' +
            '<button class="mini" data-sprint-act="discard" data-sprint="' + escA(s.name) + '">Discard…</button></span></div>';
        }).join(''));
      }
      if (merge.length && shows('merge')) {
        h += sec('merge', 'Merge', merge.length, 'sprint items first',
          merge.map((r) => yRow(r, r.pr.url ? '<a class="ck-pr" href="' + escA(r.pr.url) + '" target="_blank">PR #' + esc(String(r.pr.number)) + ' ↗</a>'
            : '<span class="ck-pr">PR #' + esc(String(r.pr.number)) + '</span>')).join(''));
      }
      if (review.length && shows('review')) {
        h += sec('review', 'Review a plan', review.length, 'open the plan to unblock it',
          review.map((r) => yRow(r, '<button class="mini ck-review" data-sopen="' + escA(r.project + '/' + r.slug) + '">Review</button>')).join(''));
      }
      if ((tItems.length || tErrors.length) && shows('triage')) {
        h += sec('triage', 'Triage', tItems.length, 'a run could not tell which repo has the defect',
          // an issue title is text from anyone who can open an issue: escaped, no links
          tItems.map((i) => '<div class="ck-yrow ck-triage">' + projPill(i.project) + '<span class="ck-yt">' + esc(i.title) + '</span><span class="ck-ytag"></span>' +
            '<a class="ck-pr" href="' + escA(i.url) + '" target="_blank">#' + esc(String(i.number)) + ' ↗</a></div>').join('') +
          tErrors.map((e) => '<div class="bad">' + esc('Cannot read the triage tickets of ' + e.project + ': ' + e.error) + '</div>').join('') +
          (T.full ? '<p class="hint">A repo has more triage tickets: only its newest 100 are shown.</p>' : ''));
      }
      h += '</div>';
    }
    if (!youN && !tErrors.length) h += '<div class="ck-box ck-calm">Nothing needs you now.</div>';
    h += ckNowSprintHtml(active, now, K || null);
    h += jumpCardHtml(d.contracts, ckJumpOff);
    const vNow = h;
    // the Sprint view: the sprint cards, the folded history of the ended sprints, and the folded goals
    h = sprintBoxHtml(d.sprints || [], now, (K && K.go) || [], K || null, pick) + sprintHistoryHtml(d.sprints || [], now);
    const vSprint = h;
    h = '';
    // the reference part folds at the end of the Sprint view: the goals
    const L = d.ledger || {};
    const text = L.error ? '' : ledgerBody(L.text);
    h += '<details class="ck-box ck-fold" data-ckfold="goals"' + ckOpenAttr('goals', false) + '><summary><h3>Goals &amp; rules <button class="mini" id="ckEdit" title="Open ' + escA(L.path || 'ledger.md') +
      ' in VS Code (it is made when it is missing)">✎ Edit</button></h3></summary>' +
      (L.error ? '<div class="bad">' + esc(L.error) + '</div>'
        : text ? '<div class="ck-ledger">' + md(text) + '</div>'
        : '<div class="dim">Nothing written yet. ✎ Edit adds the goals and the rules (holds) of this group. Agents read them too.</div>') +
      (L.truncated ? '<p class="hint">The file is larger than 256 KB: only its start is shown.</p>' : '') + '</details>';
    const vw =(v, body) => '<div class="ck-view" data-ckv="' + v + '"' + (v === cur ? '' : ' hidden') + '>' + body + '</div>';
    return top + vw('now', vNow) + vw('sprint', vSprint + h) + '</div>';
  } finally { mdState.issues = keep; }
}
// the kind of item that "Needs you now" shows (answer, confirm, merge, review, triage or all), for the open page only
let ckYouTab = 'all';
// the view of the checklist: now or sprint (saved per browser)
let ckView = (() => { try { return localStorage.getItem('dash-ck-view') || 'now'; } catch { return 'now'; } })();
/**
 * Shows the view `v` (now or sprint) of the checklist in `body` with no new request: it saves the view, shows
 * its part, hides the others and marks its tab as the current one.
 */
function ckShowView(body, v) {
  if (!body.querySelector('.ck-view[data-ckv="' + v + '"]')) return;
  ckView = v;
  try { localStorage.setItem('dash-ck-view', v); } catch {}
  body.querySelectorAll('.ck-view').forEach((el) => { el.hidden = el.dataset.ckv !== v; });
  body.querySelectorAll('.ck-views [data-ckview]').forEach((b) => { b.classList.toggle('cur', b.dataset.ckview === v); b.setAttribute('aria-selected', String(b.dataset.ckview === v)); });
  body.scrollTop = 0;
}
// the sprint whose pill the owner clicked last (its fold opens in the Sprint view), for the open page only
let ckSprintPick = '';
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
    const name = String(s.name || ''), f = sprintFacts(s, now);
    const seen = new Set();
    (s.tickets || []).forEach((t) => (t.plans || []).forEach((p) => { if (p.step === 'needs-you' && !p.archived) seen.add(p.project + '/' + p.slug); }));
    const you = seen.size + (s.status === 'proposed' ? 1 : 0);
    const pc = (k) => (f.total ? ((k / f.total) * 100).toFixed(1) : '0');
    const tag = f.missed.length ? '<span class="ck-spp-tag bad">' + esc(cpName(f.missed[0])) + ' missed</span>'
      : f.soon ? '<span class="ck-spp-tag ck-soon">' + esc(cpName(f.next)) + ' in ' + esc(ckSpan(f.next.at - now)) + '</span>' : '';
    return '<button class="ck-spp' + (name === cur ? ' cur' : '') + '" role="listitem" data-ckspr="' + escA(name) + '" title="Show sprint ' + escA(name) + '">' +
      '<span class="ck-spp-h"><i class="ck-sdot ' + (s.status === 'active' ? 'ok' : 'warn') + '" aria-hidden="true"></i><b>' + esc(name) + '</b>' +
      '<span class="chip ' + (s.status === 'active' ? 'ok' : 'warn') + '">' + esc(s.status) + '</span></span>' +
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
  ckSprintPick = name;
  ckFolds.delete('sp:' + name);   // a selected sprint opens, also when it was folded before
  ckView = 'sprint';
  try { localStorage.setItem('dash-ck-view', 'sprint'); } catch {}
  body._ck = null;
  renderChecklist(true);
}
/**
 * Gives the HTML of the one sprint line at the end of the Now view: the first active sprint of `active` at `now` (ms),
 * its done count and time left, what is next (sprintNext() with `cond`, the conductor) and an "Open sprint" button that
 * shows that sprint in the Sprint view (ckShowSprint()). Gives '' with no active sprint. All text is escaped.
 */
function ckNowSprintHtml(active, now, cond) {
  const s = (active || [])[0];
  if (!s) return '';
  const f = sprintFacts(s, now), x = sprintNext(s, now, cond);
  const t = x && x.i >= 0 ? (s.tickets || [])[x.i] : null;
  const left = Number.isFinite(s.deadline) ? (s.deadline > now ? ' · ' + ckSpan(s.deadline - now) + ' left' : ' · deadline passed') : '';
  return '<div class="ck-nowsp"><div class="ck-nowsp-h"><i class="ck-sdot ok" aria-hidden="true"></i><b>Sprint ' + esc(String(s.name || '')) + '</b>' +
    '<span class="dim">' + f.done + '/' + f.total + ' done' + esc(left) + '</span><span class="ck-sp"></span><button class="mini" data-ckspr="' + escA(String(s.name || '')) + '">Open sprint</button></div>' +
    (x ? '<div class="ck-nowsp-next"><b>Next:</b> ' + (t ? '<span class="ck-tk-ref">' + esc(t.ref) + '</span> ' + esc(t.label || '') : x.text) +
      ' <span class="ck-nx-who ' + x.cls + '">' + esc(x.who) + '</span></div>' : '') + '</div>';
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
  const ctx = used == null ? '' : K.freshAtTokens > 0
    ? ' · <span title="' + escA(used + '/' + K.freshAtTokens + ' tokens: the conductor starts a fresh chat at the limit') + '">context ' + Math.round((used / K.freshAtTokens) * 100) + '%</span>'
    : ' · context ' + esc(String(used));
  const st = K.asks ? 'asks you' : K.busy ? 'working' : K.live ? 'idle' : 'closed';
  const go = K.go || [];
  return '<div class="ck-cond-top"><span class="ck-cond-name"><i class="ckdot ' + (st === 'asks you' ? 'asks' : st === 'working' ? 'busy' : st === 'idle' ? 'idle' : 'off') +
    '" aria-hidden="true"></i><b>Conductor</b></span><span class="' + (K.asks ? 'chip bad' : 'ck-cond-st') + '">' + esc(st) + '</span>' +
    '<label class="ck-switch" title="On: the conductor gets the events of this group and starts by itself">' +
    '<input type="checkbox" id="ckCond"' + (K.on ? ' checked' : '') + ' aria-label="Conductor on: it gets the events of this group and starts by itself">' +
    '<i aria-hidden="true"></i>' + (K.on ? 'on' : 'off') + '</label>' +
    '<span class="ck-cond-n">' + esc(String(K.queued || 0)) + ' events wait' + ctx + '</span></div>' +
    (K.paused ? '<div class="bad">paused — send the conductor a message to go on</div>' : '') +
    '<details class="ck-cond-more" data-ckfold="cond"' + ckOpenAttr('cond', false) + '><summary>' + (go.length ? 'Started by the conductor (' + go.length + ') · ' : '') + 'Settings</summary>' +
    (go.length ? '<div class="ck-list ck-go">' + go.map((g) => {
      const ds = g.decisions || [];
      return '<div class="ck-gorow"><div class="ck-yrow">' + projPill(g.project) + '<span class="ck-yt" title="' + escA(g.slug) + '">' + esc(g.slug) + '</span>' +
        (g.held ? '<span class="chip warn">held: ' + esc(g.held) + '</span>' : '<span class="dim">starts at the next check</span>') + '</div>' +
        // a decision is a Markdown bullet of the plan: inline() escapes it and shows its code and bold
        (ds.length ? '<details><summary>' + ds.length + ' decision' + (ds.length > 1 ? 's' : '') + ' taken for you</summary><ul>' + ds.map((x) => '<li>' + inline(x) + '</li>').join('') + '</ul></details>'
          : '<div class="ck-go-none">no decisions taken for you</div>') + '</div>';
    }).join('') + '</div>' : '') +
    '<label class="ck-rounds" title="On: the lead chats run in the permission mode Auto, so most commands run without a card">' +
    '<input type="checkbox" id="ckLeadAuto"' + (K.leadAuto ? ' checked' : '') + '> Auto mode for lead chats</label>' +
        '<label class="ck-rounds">Validation rounds <select id="ckRounds">' + ['ask', ...(K.rounds && K.rounds.max >= K.rounds.min
      ? Array.from({ length: K.rounds.max - K.rounds.min + 1 }, (_, i) => String(K.rounds.min + i)) : [])].map((v) =>
      '<option value="' + v + '"' + (String(K.maxRounds ?? 'ask') === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
    // the token limit of a fresh session, in thousands of tokens; the range comes from the server (K.fresh)
    (K.fresh && K.fresh.max >= K.fresh.min ? '<label class="ck-rounds">Fresh session at <input type="number" id="ckFresh" min="' + escA(String(K.fresh.min / 1000)) +
      '" max="' + escA(String(K.fresh.max / 1000)) + '" step="10" value="' + escA(String(Math.round((K.freshAtTokens || 0) / 1000))) +
      '" aria-label="Fresh session at, in thousands of tokens">k tokens</label>' : '') +
    // the GitHub Projects board that dash board reads (plan 3c-2): plain text, as the owner can be a user or an organization
    '<div class="ck-rounds">' + (K.board ? 'Board: ' + esc(K.board) : '<span class="dim">No board</span>') +
    ' <button class="mini" id="ckBoard" data-board="' + escA(K.board || '') + '">' + (K.board ? 'Change' : 'Set board') + '</button></div>' +
    // the extra trusted PO logins (`K.trusted`, GET /api/ledger questions.trusted): their 1A / 1B answers reach the conductor
    // as po-answer events also when GitHub does not show them as members of the repo
    '<div class="ck-rounds" title="Answers of these GitHub logins count as PO answers, also when GitHub does not show them as members of the repo">' +
    ((K.trusted || []).length ? 'PO logins: ' + esc(K.trusted.join(', ')) : '<span class="dim">No extra PO logins</span>') +
    ' <button class="mini" id="ckTrusted" data-trusted="' + escA((K.trusted || []).join(', ')) + '">' + ((K.trusted || []).length ? 'Change' : 'Add') + '</button></div></details>';
}
// the lead chat that shows beside the checklist, { project, slug } (null: the conductor chat), and the group it was opened in
let ckChat = null, ckChatGroup = null;
// a screen of 600 px or less has no room for the right area: there the checklist opens in the drawer (full width)
const CK_DRAWER = '☑ checklist';
const ckDrawer = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === CK_DRAWER;
/**
 * Shows the checklist of `group` (or of the group picked last) in the big right area: it closes the open plan,
 * the drawer and the board. With no group, the area shows how to make one. On a narrow screen it opens in the drawer.
 */
function showChecklist(group) {
  scopeKey = null;   // the narrow branch returns before renderEmptyDetail
  // the group shown: `group`, else the group of the pick, else the group picked last (only groups that exist)
  const groups = ckGroups(state);
  const own = projScope.startsWith('group:') ? projScope.slice(6) : projScope ? (state.find((s) => s.name === projScope) || {}).group : null;
  const g = groups.includes(group) ? group : groups.includes(own) ? own : ckPick(groups);
  if (g) { checkGroup = g; try { localStorage.setItem('dash-check-group', g); } catch {} }
  closeLog(); selected = null; boardOn = false;
  applyView();
  // a single-project pick or another group's pick becomes this group, so the picker, the sidebar and the checklist agree
  if (g && projScope && projScope !== 'group:' + g) scopeSet('group:' + g);
  else renderList();
  if (window.matchMedia && matchMedia('(max-width: 600px)').matches && groups.length) {
    byId('logtitle').textContent = CK_DRAWER;
    byId('logpane').classList.add('open');
    byId('logbody').innerHTML = '<div class="ckmain"><span class="dim">loading…</span></div>';
    byId('logbody')._ck = null;
    renderChecklist(true);
    // the plan is closed: its view, its chat and the header switch go too, so closing the drawer shows no old plan
    markDetailProject(null); syncChat(null); drawHdTabs(null); drawSessionTabs(); paintMergedCard(null);
    document.body.classList.remove('review');
    byId('detail')._ck = null; byId('detail').innerHTML = '<span class="dim">Select a plan on the left.</span>';
    syncUrl();
    return;
  }
  setPage('dashboard');   // the big right area is a part of the Dashboard: from Insights it switches back
  byId('detail')._ck = null;
  renderEmptyDetail(true);
}
/**
 * Paints the checklist when the big right area shows it (no plan open, no board), or the drawer on a narrow screen.
 * `byUser` is true for a call the owner caused (a group bar click, an edit): it always paints a new answer.
 * A refresh tick paints only a changed answer, never over a text selection.
 */
async function renderChecklist(byUser) {
  const drawer = ckDrawer();
  const body = drawer ? byId('logbody') : byId('detail');
  const showing = () => (drawer ? ckDrawer()
    : !selected && !boardOn && !!body.firstElementChild && body.firstElementChild.classList.contains('ckmain'));
  if (!showing()) return;
  const groups = ckGroups(state);
  const pick = ckPick(groups);
  if (!pick) return;   // renderEmptyDetail shows how to make a group
  // a tick waits for the request on its way only when that request asks for the same groups and pick;
  // else (a group was removed or added) it starts a newer one, so the old answer can no longer paint
  const want = groups.join(',') + '|' + pick;
  if (!byUser && ckBusy && ckPending === want) return;
  const gen = ++ckGen;
  const paint = (h) => { const top = body.scrollTop; body.innerHTML = '<div class="ckmain">' + h + '</div>'; body.scrollTop = top; };
  let text = '', err = '';
  // a counter, not a flag: an older request that ends must not let a tick start over the owner's request
  ckBusy++;
  ckPending = want;
  try {
    const r = await fetch('/api/ledger?group=' + encodeURIComponent(pick));
    text = await r.text();
    if (!r.ok) { try { err = JSON.parse(text).error || ''; } catch {} err = err || 'HTTP ' + r.status; }
  } catch (e) { err = String(e.message || e); } finally { ckBusy--; }
  if (gen !== ckGen || !showing()) return;
  if (err) {
    body._ck = null;
    paint('<div class="ckv"><div class="bad">Cannot read the checklist: ' + esc(err) + '</div></div>');
    return;
  }
  const d = JSON.parse(text);
  // the lead chat shown stays only while the pick is the same group and its slot is one of the group's leads
  if (ckChat && (ckChatGroup !== pick || !((d.conductor && d.conductor.leads) || [])
    .some((l) => l.project === ckChat.project && (l.lead || LEAD_SLUG) === ckChat.slug))) ckChat = null;
  const key = want + '|' + (ckChat ? ckChat.project + '/' + ckChat.slug : '') + '|' + text;
  // the conductor chat (or a lead chat the owner opened) shows beside the checklist in the big right area, as a plan's
  // chat beside the plan (D8); on a screen of 600 px or less there is no room for it: the conductor box says so;
  // Insights hides the right area
  if (!drawer) syncChat(pageNow === 'insights' || (window.matchMedia && matchMedia('(max-width: 600px)').matches) ? null
    : ckChat ? { key: 'lead:' + ckChat.project + '/' + ckChat.slug, lead: ckChat.project, slug: ckChat.slug }
      : { key: 'group:' + pick + '/conductor', group: pick, slug: 'conductor' });
  if (!drawer) paintCkChats(d.conductor && { ...d.conductor, trusted: (d.questions && d.questions.trusted) || [] }, pick, body);
  if (key === body._ck || (!byUser && selectionIn(body))) return;
  body._ck = key;
  paint(checklistHtml(d, ckChat));
  body.querySelectorAll('[data-lead]').forEach((btn) => btn.addEventListener('click', () => {
    // a button with no data-slot (the sprint's Open <project> lead) opens slot 1; data-lead="" is the Conductor button
    ckChat = btn.dataset.lead ? { project: btn.dataset.lead, slug: btn.dataset.slot || LEAD_SLUG } : null;
    ckChatGroup = pick;
    body._ck = null;
    renderChecklist(true);
  }));
  // Allow / Deny of a lead chat's permission card, from its "asks you" card (the same answer as in the lead chat)
  body.querySelectorAll('[data-ck-perm]').forEach((btn) => btn.addEventListener('click', async () => {
    const d = btn.dataset;
    btn.disabled = true;
    try {
      const r = await post('/api/chat/answer', { lead: d.p, slug: d.s, id: d.id, allow: d.ckPerm === '1' });
      if (r && r.ok === false && r.output) alert('⚠️ ' + r.output);
    } catch (e) { alert('⚠️ Cannot send the answer: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
  // a pill of "Needs you now" shows one kind of item (or all of them)
  body.querySelectorAll('[data-ck-you-tab]').forEach((btn) => btn.addEventListener('click', () => {
    ckYouTab = btn.dataset.ckYouTab;
    body._ck = null;
    renderChecklist(true);
  }));
  // "Reply in chat" of the conductor's message: the conductor chat shows beside the checklist, with the cursor in its box
  body.querySelectorAll('[data-ck-reply]').forEach((btn) => btn.addEventListener('click', async () => {
    ckChat = null;
    body._ck = null;
    await renderChecklist(true);
    const inp = byId('cin');
    if (inp) inp.focus();
  }));
  // a fold keeps its state over the refresh; a view tab (or "Open sprint") shows its view of the checklist
  body.querySelectorAll('details[data-ckfold]').forEach((el) => el.addEventListener('toggle', () => ckFolds.set(el.dataset.ckfold, el.open)));
  body.querySelectorAll('[data-ckview]').forEach((b) => b.addEventListener('click', () => ckShowView(body, b.dataset.ckview)));
  body.querySelectorAll('[data-ckspr]').forEach((b) => b.addEventListener('click', () => ckShowSprint(body, b.dataset.ckspr)));
  byId('ckEdit').addEventListener('click', async (e) => {
    e.preventDefault();   // the button is in the summary of the Goals fold: a click edits, it does not fold
    // post() shows only `output`: a 400 { error } or a failed request must not end without a word
    try {
      const r = await post('/api/ledger/open', { group: pick });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot open the ledger: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  });
  body.querySelectorAll('[data-sopen]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (drawer) closeLog();
    selected = a.dataset.sopen; renderList(); renderDetail(true);
  }));
  bindJumpCard(body);
  bindSprintBox(body, pick);
}
/**
 * Paints the chat tabs (ckChatTabsHtml()) of the conductor `K` of group `pick` above the chat beside the checklist, in
 * `#ckchats` of a conductor or lead chat. A tab click shows that chat and paints the checklist `body` again. It paints
 * only a changed tab row.
 */
function paintCkChats(K, pick, body) {
  const el = byId('ckchats');
  const h = el ? ckChatTabsHtml(K, ckChat) : '';
  if (el && el._h !== h) {
    el._h = h;
    el.innerHTML = h;
    el.hidden = !h;
    el.querySelectorAll('[data-lead]').forEach((b) => b.addEventListener('click', () => {
      ckChat = b.dataset.lead ? { project: b.dataset.lead, slug: b.dataset.slot || LEAD_SLUG } : null;
      ckChatGroup = pick;
      body._ck = null;
      renderChecklist(true);
    }));
  }
  // the conductor bar is only in the conductor chat (a lead chat has no #ckcond)
  const bar = byId('ckcond');
  const b = bar ? ckCondBarHtml(K) : '';
  if (!bar || bar._h === b) return;
  bar._h = b;
  bar.innerHTML = b;
  bar.hidden = !b;
  bindCkCond(bar, pick, body);
}
/**
 * Binds the conductor bar `bar` of group `pick`: the on/off switch and the validation rounds post to /api/conductor and
 * paint the checklist `body` again; the fold keeps its state over a new paint.
 */
function bindCkCond(bar, pick, body) {
  const save = async (data, what) => {
    try {
      const r = await post('/api/conductor', { group: pick, ...data });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot save the ' + what + ': ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  };
  const cond = bar.querySelector('#ckCond'), rounds = bar.querySelector('#ckRounds');
  if (cond) cond.addEventListener('change', () => save({ on: cond.checked }, 'conductor switch'));
  if (rounds) rounds.addEventListener('change', () => save({ maxRounds: rounds.value === 'ask' ? null : +rounds.value }, 'validation rounds'));
  const leadAuto = bar.querySelector('#ckLeadAuto');
  if (leadAuto) leadAuto.addEventListener('change', () => save({ leadAuto: leadAuto.checked }, 'lead chat mode'));
  // the token limit: thousands in the field, tokens in the post; the server refuses a value out of its range
  const fresh = bar.querySelector('#ckFresh');
  if (fresh) fresh.addEventListener('change', () => {
    const k = Number(fresh.value);
    if (fresh.value === '' || !Number.isFinite(k)) return;
    return save({ freshAtTokens: Math.round(k * 1000) }, 'token limit');
  });
  const boardBtn = bar.querySelector('#ckBoard');
  // the board form: Cancel changes nothing, an empty answer removes the board; a refused save shows in the form
  if (boardBtn) boardBtn.addEventListener('click', () => openBoardForm(pick, boardBtn.dataset.board || '', async (board) => {
    try {
      const r = await post('/api/conductor', { group: pick, board });
      if (r && r.error) return r.error;
    } catch (e) { return 'Cannot save the board: ' + String((e && e.message) || e); }
    body._ck = null;
    renderChecklist(true);
    return '';
  }));
  // the PO logins form: Cancel changes nothing, an empty answer removes them all; a refused save shows in the form
  const trustBtn = bar.querySelector('#ckTrusted');
  if (trustBtn) trustBtn.addEventListener('click', () => openTrustedForm(pick, trustBtn.dataset.trusted || '', async (logins) => {
    try {
      const r = await post('/api/questions/trusted', { group: pick, trustedLogins: logins });
      if (!r || !r.ok) return (r && (r.error || r.output)) || 'Cannot save the PO logins.';
    } catch (e) { return 'Cannot save the PO logins: ' + String((e && e.message) || e); }
    body._ck = null;
    renderChecklist(true);
    return '';
  }));
  bar.querySelectorAll('details[data-ckfold]').forEach((el) => el.addEventListener('toggle', () => ckFolds.set(el.dataset.ckfold, el.open)));
}
/**
 * Opens the board form of `group` (#boarddlg, built like #grpdlg): one field with the board `current` as owner/number.
 * Save gives the trimmed text, or null for an empty field, to `save`, which gives '' when it saved or the error text to
 * show in the form. Cancel and Esc close it and save nothing. The group and the board are escaped.
 */
function openBoardForm(group, current, save) {
  const D = byId('boarddlg');
  D.innerHTML = '<form id="boardform" class="grpform"><h3 id="boarddlgt">GitHub board of ' + esc(group) + '</h3>' +
    '<label class="grpf-name">Board <input id="boardval" maxlength="60" placeholder="owner/number" autocomplete="off" spellcheck="false" value="' +
      escA(current) + '" aria-describedby="boardhint"></label>' +
    '<p class="hint" id="boardhint">The owner and the number of a GitHub Projects board, for example example/1. Empty: no board.</p>' +
    '<p class="bad" id="boarderr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="boardcancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>';
  byId('boardcancel').addEventListener('click', () => D.close());
  byId('boardform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = await save(byId('boardval').value.trim() || null);
    const errEl = byId('boarderr');
    if (err) { errEl.textContent = err; errEl.hidden = false; return; }
    D.close();
  });
  D.showModal();
  byId('boardval').select();
}
/**
 * Opens the PO logins form of `group` in #boarddlg (built like openBoardForm()): one field with the logins `current`
 * (comma separated). Save gives the list of logins (split at spaces, commas and semicolons) to `save`, which gives ''
 * when it saved or the error text to show in the form. Cancel and Esc close it and save nothing. All text is escaped.
 */
function openTrustedForm(group, current, save) {
  const D = byId('boarddlg');
  D.innerHTML = '<form id="trustform" class="grpform"><h3 id="boarddlgt">PO logins of ' + esc(group) + '</h3>' +
    '<label class="grpf-name">Logins <input id="trustval" maxlength="400" placeholder="ana-po, ben-po" autocomplete="off" spellcheck="false" value="' +
      escA(current) + '" aria-describedby="trusthint"></label>' +
    '<p class="hint" id="trusthint">GitHub logins, comma separated. Their 1A / 1B answers on a ticket count and go to the conductor, also when GitHub does not show them as members of the repo. Empty: none.</p>' +
    '<p class="bad" id="trusterr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="trustcancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>';
  byId('trustcancel').addEventListener('click', () => D.close());
  byId('trustform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = await save(byId('trustval').value.split(/[\s,;]+/).filter(Boolean));
    const errEl = byId('trusterr');
    if (err) { errEl.textContent = err; errEl.hidden = false; return; }
    D.close();
  });
  D.showModal();
  byId('trustval').select();
}
/**
 * Opens the "Group these repos" form for the projects of `client` that have no group: a name and one ticked box per project.
 * Create saves the group through POST /api/registry (the save of ⚙ Settings) and shows the new checklist.
 */
function openGroupForm(client) {
  const names = state.filter((s) => s.client === client && !s.group).map((s) => s.name);
  const D = byId('grpdlg');
  D.innerHTML = '<form id="grpform" class="grpform"><h3 id="grpdlgt">Group these repos</h3>' +
    '<p class="dim">They get one checklist together: what needs you, each ticket across the repos, and the goals.</p>' +
    '<label class="grpf-name">Name <input id="grpname" required maxlength="40" pattern="[A-Za-z0-9._\\-]{1,40}" value="' +
      escA(groupNameFor(client)) + '" aria-describedby="grpnamehint"></label>' +
    '<p class="hint" id="grpnamehint">1 to 40 letters, digits, dots, dashes or underscores.</p>' +
    names.map((n) => '<label class="grpf-pick"><input type="checkbox" value="' + escA(n) + '" checked> ' + esc(n) + '</label>').join('') +
    '<p class="bad" id="grperr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="grpcancel">Cancel</button><button class="primary" type="submit">Create group</button></div></form>';
  byId('grpcancel').addEventListener('click', () => D.close());
  byId('grpform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = byId('grpname').value.trim().toLowerCase();
    const picked = [...D.querySelectorAll('.grpf-pick input:checked')].map((b) => b.value);
    const errEl = byId('grperr');
    if (!picked.length) { errEl.textContent = 'Tick at least one repo.'; errEl.hidden = false; return; }
    try {
      const r = await saveGroups(picked, name);
      if (!r.ok) { errEl.textContent = r.error || r.output || 'Cannot save the group.'; errEl.hidden = false; return; }
      // a warning of another project (for example a root that is gone) is shown, but the group is saved
      if (r.warnings && r.warnings.length) alert('⚠️ ' + r.warnings.join('\n'));
    } catch (err) { errEl.textContent = 'Cannot save the group: ' + String((err && err.message) || err); errEl.hidden = false; return; }
    D.close();
    checkGroup = name;
    try { localStorage.setItem('dash-check-group', name); } catch {}
    await refresh();
    showChecklist(name);
  });
  D.showModal();
  byId('grpname').select();
}
byId('grpdlg').addEventListener('click', (e) => { if (e.target.id === 'grpdlg') e.currentTarget.close(); });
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
byId('newBtn').addEventListener('click', () => openNewSession());
byId('chatsBtn').addEventListener('click', () => openSearch('chat'));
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
// plan usage in the header: one pill per tool, its logo and the used percent, e.g. "✳ 88%".
// With two windows: the 5-hour one first, then the weekly one, "✳ 12% · 88%"; the tooltip names them. The logos are the ones the
// Claude Code and Codex VS Code extensions ship.
const USAGE_LONG = { five_hour: '5-hour', seven_day: 'Weekly' };
const USAGE_ICON = {
  Claude: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#D97757" d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>',
  Codex: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.795 23.856q-1.188 0-2.256-.448a6.1 6.1 0 0 1-1.9-1.247 5.8 5.8 0 0 1-1.875.306 5.8 5.8 0 0 1-2.944-.777 6.1 6.1 0 0 1-2.184-2.12q-.807-1.34-.808-2.99 0-.682.19-1.482a6.3 6.3 0 0 1-1.472-2.002 5.76 5.76 0 0 1 .024-4.85q.546-1.177 1.52-2.024a5.5 5.5 0 0 1 2.303-1.2A5.55 5.55 0 0 1 5.485 2.62 6.06 6.06 0 0 1 7.575.925 5.85 5.85 0 0 1 10.21.313q1.187 0 2.255.447a6.1 6.1 0 0 1 1.9 1.248 5.8 5.8 0 0 1 1.875-.306q1.59 0 2.944.776a5.9 5.9 0 0 1 2.16 2.12q.832 1.34.832 2.99 0 .682-.19 1.483a6.2 6.2 0 0 1 1.472 2.024q.522 1.13.522 2.378 0 1.272-.546 2.449a6.1 6.1 0 0 1-1.543 2.048 5.45 5.45 0 0 1-2.28 1.177 5.4 5.4 0 0 1-1.115 2.402 5.8 5.8 0 0 1-2.066 1.695 5.85 5.85 0 0 1-2.635.612M7.93 20.913q1.188 0 2.066-.495l4.463-2.542a.52.52 0 0 0 .238-.448v-2.024L8.95 18.676a.97.97 0 0 1-1.044 0L3.419 16.11a.7.7 0 0 1-.024.165v.282q0 1.201.57 2.213.594.99 1.639 1.554 1.044.59 2.326.589m.238-3.838q.143.07.26.07a.46.46 0 0 0 .238-.07l1.781-1.012-5.722-3.296q-.522-.306-.522-.918v-5.11a4.27 4.27 0 0 0-1.9 1.602 4.13 4.13 0 0 0-.712 2.354q0 1.155.594 2.213.593 1.06 1.543 1.601zm5.627 5.227q1.258 0 2.279-.565a4.25 4.25 0 0 0 1.614-1.554q.594-.99.594-2.213v-5.085q0-.283-.237-.424l-1.805-1.036v6.568q0 .613-.522.919l-4.487 2.566q1.163.825 2.564.824m.902-8.617v-3.202l-2.683-1.507-2.707 1.507v3.202l2.707 1.507zm-6.933-7.51q0-.612.522-.918l4.488-2.567a4.34 4.34 0 0 0-2.564-.824q-1.26 0-2.28.565a4.25 4.25 0 0 0-1.614 1.554q-.57.99-.57 2.213v5.062q0 .283.237.447l1.781 1.036zm12.061 11.253a4.13 4.13 0 0 0 1.876-1.6 4.2 4.2 0 0 0 .712-2.355q0-1.154-.593-2.213-.594-1.06-1.544-1.6l-4.44-2.543q-.142-.095-.26-.071a.46.46 0 0 0-.238.07l-1.78.99 5.745 3.319q.26.141.38.377a.9.9 0 0 1 .142.518zm-4.772-11.96q.522-.33 1.045 0l4.51 2.614v-.424q0-1.13-.57-2.142a4.1 4.1 0 0 0-1.59-1.648q-1.02-.613-2.374-.613-1.187 0-2.066.495L9.545 6.292a.52.52 0 0 0-.238.448v2.025z"/></svg>',
};
const usageWhen = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const usagePill = (label, u, none) => {
  const ws = (u && u.windows || []).slice().sort((a, b) => (a.name === 'five_hour' ? -1 : 0) - (b.name === 'five_hour' ? -1 : 0));
  if (!ws.length) return '<span title="' + escA(label + ': ' + none) + '">' + USAGE_ICON[label] + '–</span>';
  const top = Math.max(...ws.map((w) => w.pct));
  const tip = label + '\n' + ws.map((w) => (USAGE_LONG[w.name] || w.name) + ' limit: ' + w.pct + '% used'
    + (w.reset ? ' (reset since the last reading)' : w.resetsAt ? ', resets ' + usageWhen(w.resetsAt) : '')
    + (w.at ? ' · read ' + ago(w.at) : '')).join('\n') + (u.plan ? '\nPlan: ' + u.plan : '');
  return '<span class="' + (top >= 90 ? 'bad' : top >= 75 ? 'warn' : '') + '" title="' + escA(tip) + '" aria-label="' + escA(tip) + '">'
    + USAGE_ICON[label] + ws.map((w) => w.pct + '%').join(' · ') + '</span>';
};
// a failed request keeps the last reading in the header
const usagePeek = async () => {
  let u;
  try {
    const res = await fetch('/api/usage');
    if (!res.ok) return;
    u = await res.json();
  } catch { return; }
  if (!u || typeof u !== 'object') return;
  byId('hdusage').innerHTML = usagePill('Claude', u.claude, 'No reading yet: sign in to Claude Code, or send a chat turn on this dashboard')
    + usagePill('Codex', u.codex, 'No Codex session found in ~/.codex/sessions');
};
usagePeek();
setInterval(usagePeek, 60000);
byId('boardBtn').addEventListener('click', () => boardOn ? leaveBoard() : openBoard());
byId('bpClose').addEventListener('click', () => goHome());
byId('boardExit').addEventListener('click', () => leaveBoard());
// the tab strip has no scrollbar (it covered the tabs): an up/down mouse wheel scrolls it sideways
byId('stabs').addEventListener('wheel', (e) => {
  const S = byId('stabs');
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || S.scrollWidth <= S.clientWidth) return;
  e.preventDefault(); S.scrollLeft += e.deltaY;
}, { passive: false });
// the ⋯ menu opens under its button, and a pick in it closes it
byId('hdmenu').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const r = byId('hdmenuBtn').getBoundingClientRect(), M = byId('hdmenu');
  M.style.top = Math.round(r.bottom + 4) + 'px';
  M.style.left = Math.round(Math.min(r.left, innerWidth - M.offsetWidth - 8)) + 'px';
});
byId('hdmenu').addEventListener('click', (e) => { if (e.target.closest('button, a')) byId('hdmenu').hidePopover(); });
// the project picker opens under its box (popovertarget on #scopeBtn), with an empty filter and the focus in it
byId('scopemenu').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const M = byId('scopemenu');
  scopeMenuQ = ''; M.innerHTML = '';
  drawScopeMenu();
  const r = byId('scopeBtn').closest('.scopebox').getBoundingClientRect();
  M.style.top = Math.round(r.bottom + 4) + 'px';
  M.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - M.offsetWidth - 8))) + 'px';
  M.querySelector('.scopeq').focus();
});
byId('scopemenu').addEventListener('input', (e) => { if (e.target.matches('.scopeq')) { scopeMenuQ = e.target.value; drawScopeMenu(); } });
byId('scopemenu').addEventListener('click', async (e) => {
  // the 🔔 of a row mutes or unmutes; the menu stays open
  const bell = e.target.closest('[data-mute]');
  if (bell) { const v = bell.dataset.mute; await muteSave(muteNames(v, state), !scopeMuted(v, state)); return; }
  const r = e.target.closest('[data-scope]');
  if (!r) return;
  byId('scopemenu').hidePopover();
  setProjScope(r.dataset.scope);
});
// arrow keys move between the rows, Enter picks (in the filter box: the first row); Esc closes (the browser does it)
byId('scopemenu').addEventListener('keydown', (e) => {
  const rows = [...byId('scopemenu').querySelectorAll('[data-scope]')];
  // a focused 🔔 counts as its own row, so the arrows move to the row above or below it
  const act = document.activeElement;
  const i = rows.indexOf(act && act.matches('[data-mute]') ? act.closest('.scopeline')?.querySelector('[data-scope]') : act);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const j = i < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : i + (e.key === 'ArrowDown' ? 1 : -1);
    if (j < 0) byId('scopemenu').querySelector('.scopeq').focus(); else rows[Math.min(j, rows.length - 1)]?.focus();
  } else if (e.key === 'Enter' && e.target.matches('.scopeq') && rows.length) {
    e.preventDefault(); rows[0].click();
  }
});
byId('scopeClr').addEventListener('click', () => setProjScope(''));
byId('scopeRecent').addEventListener('click', (e) => {
  // × removes the pick from the recent picks; the current pick stays
  const x = e.target.closest('[data-recent-drop]');
  if (x) {
    scopeRecent = scopeRecent.filter((v) => v !== x.dataset.recentDrop);
    try { localStorage.setItem('dash-scope-recent', JSON.stringify(scopeRecent)); } catch {}
    return drawScopeBtn();
  }
  const b = e.target.closest('[data-recent]');
  if (b) setProjScope(b.dataset.recent);
});
// the page switch (Ship | Stats): a click anywhere on it goes to the other page, and the two labels swap with a 3D turn.
// The label behind lies behind the switch box in 3D, so its clicks land on the box, not on its link.
// ⌘, Ctrl or Shift opens a page in a new tab or window: the clicked link, or the other page from the box
const plainClick = (e) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);
byId('home').addEventListener('click', (e) => {
  if (!plainClick(e)) {
    if (!e.target.closest('a')) { e.preventDefault(); open(pageNow === 'insights' ? '/dashboard' : '/insights', '_blank'); }
    return;
  }
  e.preventDefault();
  byId('home').classList.add('anim');
  pageNow === 'insights' ? showDashboard() : showInsights();
});
// --- Insights drawing: the panels of /insights from GET /api/insights. The server sends the runs and the plan
// counts; the page does the sums (page/js/insights-math.js), so a period or chip click needs no request.
let insData = null, insErr = null, insReq = 0, insTable = false;
let insLookDrawn = null;   // the projLook() key of the last drawing with data; refreshOnce draws again only when it changes
let insPrDrawn = null;     // the insPrKey() of the last drawing with data; refreshOnce draws again when the PRs of the plans or the pick change
let insHidden = [];        // the project names that every sum leaves out: the chips that are off and the projects outside the header pick
let insF = { days: 30, off: [] };
try { insF = insFilter(localStorage.getItem('dash-insights')); } catch {}
const saveInsF = () => { try { localStorage.setItem('dash-insights', JSON.stringify(insF)); } catch {} };
// the view of Insights: 'usd' (the cost), 'tokens' or 'plans' (plans created and the PR flow); saved apart from the filter
let insMetric = 'usd';
const INS_METRICS = [['usd', '$'], ['tokens', 'Tokens'], ['plans', 'Plans']];
try { const v = localStorage.getItem('dash-insights-metric'); if (INS_METRICS.some(([k]) => k === v)) insMetric = v; } catch {}
/**
 * Loads GET /api/insights and draws it. An answer of an older request is dropped; an answer while Insights does not show is kept, not drawn.
 * A failed load shows its error only while no data came yet: a failed 60-second reload keeps the numbers on the page.
 */
async function loadInsights() {
  const n = ++insReq;
  if (!insData) renderInsights();
  let data;
  try {
    const res = await fetch('/api/insights');
    data = await res.json().catch(() => null);
    if (!res.ok || !data || !Array.isArray(data.runs)) throw new Error((data && data.error) || 'HTTP ' + res.status);
  } catch (e) {
    if (n !== insReq) return;
    insErr = String((e && e.message) || e);
    if (pageNow === 'insights' && !insData) renderInsights();
    return;
  }
  if (n !== insReq) return;
  insData = data; insErr = null;
  if (pageNow === 'insights') renderInsights();
}
setInterval(() => { if (pageNow === 'insights') loadInsights(); }, 60000);
// the chip names: every registered project, then every project that is only in the run log
function insNames() {
  const names = (insData.projects || []).map((p) => p.name);
  for (const r of insData.runs) if (!names.includes(r.project)) names.push(r.project);
  return names;
}
// the chip names that show: the names of insNames() that the header project pick holds (a run-log-only project shows only with All projects)
const insChipNames = () => insNames().filter((n) => scopeHas(projScope, n, state));
// the hidden chips of insF.off that the pick does not show (`names`: the chips that show): a chip click inside a pick keeps them hidden
const insOffOutside = (names) => { const all = insNames(); return insF.off.filter((n) => !names.includes(n) && all.includes(n)); };
// the key of the PR data of the plans, the pick and the groups of the projects: refreshOnce draws Insights again when it changes
// (Waiting for you, PR to merge; a project that joins or leaves the picked group changes the chips)
const insPrKey = () => projScope + '#' + state.map((s) => s.name + ':' + (s.group || '')).join(',') + '#' +
  plans.map((p) => p.key + ':' + (p.archived ? 'a' : '') + ':' +
  (p.pr ? [p.pr.number, p.pr.state, p.pr.isDraft, p.pr.createdAt, p.pr.mergedAt].join(',') : '')).join('|');
// the groups of the projects (Settings → group) that have a chip: [[group, member names]], sorted by group
function insGroups(names) {
  return ckGroups(state).map((g) => [g, state.filter((p) => p.group === g).map((p) => p.name).filter((n) => names.includes(n))])
    .filter(([, members]) => members.length);
}
// the project colour: projLook() for a registered project; a run-log-only project gets a hue that no registered project has
function insLook(name, names) {
  const reg = (insData.projects || []).length, i = names.indexOf(name);
  if (i < reg) return projLook(name).style;
  const used = names.slice(0, reg).map((n) => /--ph:(\d+)/.exec(projLook(n).style)).filter(Boolean).map((m) => +m[1]);
  return '--ph:' + insFreeHue(used, i - reg);
}
const insEmpty = '<p class="dim insnone">No runs in this period.</p>';
const insDay = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// the bar name of a step: "24 Nov" for a day and a week (its Monday), "Nov" for a month ("Nov 2025" in another year)
const insStepName = (t, unit, now) => unit !== 'month' ? insDay(t)
  : INS_MON[new Date(t).getMonth()] + (new Date(t).getFullYear() === new Date(now).getFullYear() ? '' : ' ' + new Date(t).getFullYear());
// Spend per day, week or month: stacked bars (one colour per project) or the same numbers as a table
function insWeekPanel(weeks, shown, look, unit = 'week', noun = 'run') {
  if (!weeks.length) return insEmpty;
  const fmt = insFmt(insMetric);   // the numbers follow the $ / Tokens switch
  const now = Date.now(), name = (t) => insStepName(t, unit, now), Unit = unit[0].toUpperCase() + unit.slice(1);
  if (insTable) {
    return '<div class="instscroll"><table class="instable"><tr><th>' + Unit + '</th><th>' + (insMetric === 'plans' ? 'Plans' : noun === 'turn' ? 'Turns' : 'Runs') + '</th>' +
      shown.map((n) => '<th>' + esc(n) + '</th>').join('') + '<th>Total</th></tr>' +
      weeks.map((w) => '<tr><td>' + esc(name(w.start)) + '</td><td>' + esc(String(w.runs)) + '</td>' +
        shown.map((n) => '<td>' + esc(fmt(w.by[n] || 0)) + '</td>').join('') + '<td><b>' + esc(fmt(w.total)) + '</b></td></tr>').join('') +
      '</table></div>';
  }
  const W = 640, H = 190, L = 44, B = 22, T = 8, top = Math.max(...weeks.map((w) => w.total), 0);
  const max = insMetric === 'plans' ? Math.max(2, Math.ceil(top / 2) * 2) : top || 0.01;   // counts: whole numbers on the axis
  const bw = (W - L) / weeks.length, gap = Math.min(6, bw * 0.25), y = (v) => H - B - (v / max) * (H - B - T);
  const every = Math.ceil(weeks.length / 8);
  let svg = '';
  // no spend at all (every value null or 0): only the 0 line, not a made-up $0.01 scale
  for (const f of top ? [0, 0.5, 1] : [0]) {
    const yy = y(max * f).toFixed(1);
    svg += '<line class="insgl" x1="' + L + '" x2="' + W + '" y1="' + yy + '" y2="' + yy + '"/>' +
      '<text class="insax" x="' + (L - 6) + '" y="' + yy + '" text-anchor="end" dominant-baseline="middle">' + esc(fmt(max * f)) + '</text>';
  }
  weeks.forEach((w, i) => {
    const x = L + i * bw + gap / 2, bwid = Math.max(1, bw - gap);
    let acc = 0, segs = '';
    for (const n of shown) {
      const v = w.by[n] || 0;
      if (!v) continue;
      const y1 = y(acc + v), y0 = y(acc);
      segs += '<rect class="pcx" style="' + escA(look(n)) + ';fill:var(--pc)" x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) +
        '" width="' + bwid.toFixed(1) + '" height="' + Math.max(0, y0 - y1).toFixed(1) + '"/>';
      acc += v;
    }
    const tip = [(unit === 'week' ? 'Week of ' : '') + name(w.start), insMetric === 'plans' ? w.total + (w.total === 1 ? ' plan' : ' plans')
      : w.runs + ' ' + noun + (w.runs === 1 ? '' : 's') + ' · ' + fmt(w.total),
      ...shown.filter((n) => w.by[n]).map((n) => n + ': ' + fmt(w.by[n]))].join('\n');
    svg += '<g class="insweek" data-tip="' + escA(tip) + '"><rect class="inshit" x="' + (L + i * bw).toFixed(1) + '" y="0" width="' +
      bw.toFixed(1) + '" height="' + (H - B) + '"/>' + segs + '</g>';
    if (i % every === 0) svg += '<text class="insax" x="' + (x + bwid / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(name(w.start)) + '</text>';
  });
  return '<svg class="insweeks" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (noun === 'turn' ? 'Chats' : insChartName()) + ' per ' + unit + '">' + svg + '</svg>';
}
// the start (local 00:00) of the first day of the chat usage log, or Infinity when it has no turn: the Chats panels start there
const insChatFrom = () => { const t = Math.min(...(insData.chats || []).map(insDate).filter((x) => !Number.isNaN(x)));
  return Number.isFinite(t) ? insStep(t, 'day') : Infinity; };
// the first day of the chat usage log with a cost (local 00:00): the backfilled days before it have tokens only
const insChatCostFrom = () => { const t = Math.min(...(insData.chats || []).filter((c) => c.cost != null).map(insDate).filter((x) => !Number.isNaN(x)));
  return Number.isFinite(t) ? insStep(t, 'day') : Date.now(); };
// the colour of a chat kind in the Chats panels (the hue of INS_CHAT_KINDS); `n` is the kind's name
const insChatLook = (n) => '--ph:' + ((INS_CHAT_KINDS.find(([, name]) => name === n) || [])[2] ?? 210);
// Chats by kind: one bar per chat kind with its spend or tokens, turns and share; then the chats and the pipeline runs
// of the same days (`since`: the first day that the chat usage log covers in the period)
function insChatKindPanel(rows, chatTotal, runTotal, since, noCost) {
  if (!rows.length) return '<p class="dim insnone">No chat turns in this period.</p>';
  const fmt = insFmt(insMetric), max = Math.max(...rows.map((r) => r.value)) || 1, all = chatTotal + runTotal;
  return rows.map((r) => '<div class="inshb" data-tip="' + escA(r.turns + (r.turns === 1 ? ' turn' : ' turns')) + '"><span class="n"><span class="pcx insdot" style="' +
    escA(insChatLook(r.name)) + '"></span>' + esc(r.name) + '</span><span class="bar pcx" style="' + escA(insChatLook(r.name)) + '"><i style="width:' +
    (Math.max(0, r.value / max) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(fmt(r.value)) + ' · ' + esc(String(Math.round(r.share * 100))) +
    '%</span></div>').join('') +
    '<p class="dim insnote">Since ' + esc(insDay(since)) + ': chats ' + esc(fmt(chatTotal)) + ' · pipeline runs ' + esc(fmt(runTotal)) +
    (all ? ' · chats are ' + esc(String(Math.round((chatTotal / all) * 100))) + '% of all' : '') + '</p>' +
    (noCost && insMetric === 'usd' ? '<p class="dim insnote">The chat days before ' + esc(insDay(noCost)) +
      ' have tokens only (the transcripts keep no cost): switch to Tokens to see them.</p>' : '');
}
// Cost by phase: one horizontal bar per phase, with its cost and share
function insPhasePanel(ph) {
  if (!ph.length) return insEmpty;
  const max = ph[0].cost || 1;
  return ph.map((p) => '<div class="inshb"><span class="n">' + esc(p.name) + '</span><span class="bar"><i style="width:' +
    (Math.max(0, p.cost / max) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(insUsd(p.cost)) + ' · ' +
    esc(String(Math.round(p.share * 100))) + '%</span></div>').join('');
}
// Projects: one row per project that is on
function insProjPanel(rows, look) {
  if (!rows.some((r) => r.runs)) return insEmpty;
  const fmt = insFmt(insMetric);   // the numbers follow the $ / Tokens switch
  return '<div class="instscroll"><table class="instable"><tr><th>Project</th><th>Runs</th><th>' + (insMetric === 'tokens' ? 'Tokens' : 'Spend') + '</th><th>Median / run</th><th>PRs</th><th>Failed</th></tr>' +
    rows.map((r) => '<tr><td><span class="pcx insdot" style="' + escA(look(r.name)) + '"></span>' + esc(r.name) + '</td><td>' +
      esc(String(r.runs)) + '</td><td>' + esc(fmt(r.spend)) + '</td><td>' + esc(fmt(r.median)) + '</td><td>' +
      esc(String(r.prs)) + '</td><td' + (r.failed ? ' class="bad"' : '') + '>' + esc(String(r.failed)) + '</td></tr>').join('') +
    '</table></div>';
}
/** Gives the name of the main chart of the view: Spend, Tokens or Plans created. */
const insChartName = () => (insMetric === 'tokens' ? 'Tokens' : insMetric === 'plans' ? 'Plans created' : 'Spend');
/**
 * PR flow: an outcome bar of the PRs opened in the period (merged, open, closed without merge, as on GitHub Pulse), then one
 * diverging bar per step: the PRs opened go up, the PRs merged and closed go down.
 */
function insPrPanel(f, steps, unit) {
  if (!f.opened && !f.merged && !f.closed) return '<p class="dim insnone">No PR activity in this period.</p>';
  const seg = (v, c, t) => (v ? '<i style="flex:' + v + ';background:var(' + c + ')" title="' + escA(v + ' ' + t) + '"></i>' : '');
  const key = (c, t, v) => '<span><i style="background:var(' + c + ')"></i>' + esc(t) + ' <b>' + v + '</b></span>';
  let out = '';
  if (f.opened) out += '<div class="insout" role="img" aria-label="' + escA(f.opened + ' PRs opened: ' + f.openedMerged + ' merged, ' +
    f.stillOpen + ' open, ' + f.openedClosed + ' closed without merge') + '">' + seg(f.openedMerged, '--merge', 'merged') +
    seg(f.stillOpen, '--ok', 'still open') + seg(f.openedClosed, '--bad', 'closed without merge') + '</div>' +
    '<div class="inskey dim">' + key('--merge', 'Merged', f.openedMerged) + key('--ok', 'Open', f.stillOpen) +
    key('--bad', 'Closed', f.openedClosed) + '<span>of ' + f.opened + ' opened</span></div>';
  const now = Date.now(), W = 320, H = 130, mid = H / 2, half = mid - 6;
  const top = Math.max(1, ...steps.map((e) => Math.max(e.opened, e.merged + e.closed)));
  const bw = W / Math.max(1, steps.length), gap = Math.min(4, bw * 0.25), h = (v) => (v / top) * half;
  let svg = '<line class="insgl" x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '"/>';
  steps.forEach((e, i) => {
    const x = (i * bw + gap / 2).toFixed(1), w = Math.max(1, bw - gap).toFixed(1);
    const name = insStepName(e.start, unit, now), tip = [(unit === 'week' ? 'Week of ' : '') + name, 'Opened ' + e.opened, 'Merged ' + e.merged, 'Closed without merge ' + e.closed].join('\n');
    svg += '<g class="insweek" data-tip="' + escA(tip) + '"><rect class="inshit" x="' + (i * bw).toFixed(1) + '" y="0" width="' + bw.toFixed(1) + '" height="' + H + '"/>' +
      (e.opened ? '<rect x="' + x + '" y="' + (mid - h(e.opened)).toFixed(1) + '" width="' + w + '" height="' + h(e.opened).toFixed(1) + '" style="fill:var(--ok)"/>' : '') +
      (e.merged ? '<rect x="' + x + '" y="' + mid + '" width="' + w + '" height="' + h(e.merged).toFixed(1) + '" style="fill:var(--merge)"/>' : '') +
      (e.closed ? '<rect x="' + x + '" y="' + (mid + h(e.merged)).toFixed(1) + '" width="' + w + '" height="' + h(e.closed).toFixed(1) + '" style="fill:var(--bad)"/>' : '') + '</g>';
  });
  return out + '<svg class="insweeks insflow" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="PRs opened and closed per ' + unit + '">' + svg + '</svg>' +
    '<div class="inskey dim"><span>▲ opened</span><span>▼ merged / closed</span><span>per ' + esc(unit) + '</span></div>';
}
// Projects in the Plans view: plans created, PRs opened, merged and closed, and the merge rate (merged of the closed PRs)
function insPlanProjPanel(rows, look) {
  if (!rows.some((r) => r.plans || r.opened || r.merged || r.closed)) return '<p class="dim insnone">No plans or PRs in this period.</p>';
  return '<div class="instscroll"><table class="instable"><tr><th>Project</th><th>Plans</th><th>PRs opened</th><th>Merged</th><th>Closed</th><th>Merge rate</th></tr>' +
    rows.map((r) => { const ended = r.merged + r.closed, rate = ended ? r.merged / ended : null;
      return '<tr><td><span class="pcx insdot" style="' + escA(look(r.name)) + '"></span>' + esc(r.name) + '</td><td>' + r.plans + '</td><td>' +
        r.opened + '</td><td>' + r.merged + '</td><td' + (r.closed ? ' class="bad"' : '') + '>' + r.closed + '</td><td>' +
        (rate == null ? '–' : '<span class="insrate"><i style="width:' + (rate * 100).toFixed(0) + '%"></i></span>' + Math.round(rate * 100) + '%') + '</td></tr>'; }).join('') +
    '</table></div>';
}
// Most expensive runs: the runs with the highest cost; the row tooltip names the launch day, the most expensive phase and the PR
function insTopPanel(list, look) {
  if (!list.length) return insEmpty;
  return '<div class="instscroll"><table class="instable"><tr><th>Plan</th><th>Project</th><th>Cost</th><th>Time</th></tr>' +
    list.map((r) => {
      const tip = [r.launched ? 'Launched ' + insDay(r.launched) : '', r.big ? 'Most expensive phase: ' + r.big.name + ' (' + insUsd(r.big.cost) + ')' : '',
        r.pr && r.pr.number != null ? 'Draft PR #' + r.pr.number : ''].filter(Boolean).join('\n');
      return '<tr' + (tip ? ' data-tip="' + escA(tip) + '"' : '') + '><td>' + esc(r.slug) + '</td><td><span class="pcx insdot" style="' + escA(look(r.project)) + '"></span>' +
        esc(r.project) + '</td><td>' + esc(insUsd(r.cost)) + '</td><td>' + esc(insMin(r.minutes)) + '</td></tr>';
    }).join('') + '</table></div>';
}
// Speed: launch to PR and PR to merge, then the median minutes per phase
function insSpeedPanel(l2p, p2m, mins) {
  const tile = (k, v, s) => '<div class="insstep"><div class="v">' + esc(v) + '</div><div class="k dim">' + esc(k) + ' · ' + esc(s) + '</div></div>';
  const max = mins.length ? mins[0].median || 1 : 1;
  return '<div class="insduo">' + tile('Launch to PR', insDur(l2p.median), l2p.n + (l2p.n === 1 ? ' run' : ' runs')) +
    tile('PR to merge', insDur(p2m.median), p2m.n + (p2m.n === 1 ? ' PR' : ' PRs')) + '</div>' +
    '<h3 class="inssub">Minutes per phase</h3>' + (!mins.length ? insEmpty : mins.map((p) => '<div class="inshb" data-tip="' +
      escA('median of ' + p.n + (p.n === 1 ? ' run' : ' runs') + ' · slowest ' + insMin(p.max)) + '"><span class="n">' + esc(p.name) +
      '</span><span class="bar"><i style="width:' + (Math.max(0, p.median / max) * 100).toFixed(1) + '%"></i></span><span class="v">' +
      esc(insMin(p.median)) + '</span></div>').join(''));
}
// the empty text of a quality panel: no run in the period, or no run with this data; null when there is data
function insQualityNone(q) {
  if (!q.of) return insEmpty;
  if (!q.have) return '<p class="dim insnone">No run in this period has this data.</p>';
  return null;
}
// one .inshb bar row of a quality panel: the name, the bar (width n / max) and the value text
const insQBar = (name, n, max, value, cls = '') => '<div class="inshb' + (cls ? ' ' + cls : '') + '"><span class="n">' + esc(name) +
  '</span><span class="bar"><i style="width:' + (Math.max(0, n / (max || 1)) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(value) + '</span></div>';
// Review rounds: one bar per round count, with the number of runs
function insRoundPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const max = Math.max(...q.bars.map((b) => b.n));
  return q.bars.map((b) => insQBar(String(b.k) + (b.k === 1 ? ' round' : ' rounds'), b.n, max, String(b.n) + (b.n === 1 ? ' run' : ' runs'))).join('');
}
// Findings: the review findings by state, with the share of the total
function insFindPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const rows = [['Fixed', q.fixed, ''], ['Deferred', q.deferred, 'warn'], ['Decided', q.decided, ''], ['Invalid or other', q.other, '']];
  const total = rows.reduce((s, r) => s + r[1], 0), max = Math.max(...rows.map((r) => r[1]));
  return rows.map(([k, n, cls]) => insQBar(k, n, max, String(n) + (total ? ' · ' + String(Math.round((n / total) * 100)) + '%' : ''), cls)).join('');
}
// Revert checks: killed, survived and invalid, and the share of the valid checks that killed
function insRevertPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const rows = [['Killed', q.killed, ''], ['Survived', q.survived, 'bad'], ['Invalid', q.invalid, '']];
  const max = Math.max(...rows.map((r) => r[1]));
  return rows.map(([k, n, cls]) => insQBar(k, n, max, String(n), cls)).join('') +
    (q.rate == null ? '' : '<p class="dim insnote">' + esc(String(Math.round(q.rate * 100))) + '% of the valid checks killed (' +
      esc(String(q.killed)) + ' of ' + esc(String(q.killed + q.survived)) + ')</p>');
}
/**
 * Draws the Insights page from insData and insF: the period and the chips, the KPI row and the panels. Before the first
 * answer it shows "loading…", or the error of the failed load. A focused period, chip or Table button keeps the focus.
 */
function renderInsights() {
  const el = byId('insights');
  if (!insData) {
    el.innerHTML = insErr ? '<div class="insmsg">Cannot load Insights: ' + esc(insErr) + '</div>' : '<div class="insmsg dim">loading…</div>';
    return;
  }
  const fa = el.contains(document.activeElement) ? document.activeElement : null;
  const focusSel = !fa ? null : fa.dataset.days != null ? '[data-days="' + fa.dataset.days + '"]'
    : fa.dataset.proj != null ? '[data-proj="' + CSS.escape(fa.dataset.proj) + '"]'
    : fa.dataset.group != null ? '[data-group="' + CSS.escape(fa.dataset.group) + '"]'
    : fa.dataset.insmetric != null ? '[data-insmetric="' + fa.dataset.insmetric + '"]'
    : fa.dataset.insstep != null ? '[data-insstep="' + fa.dataset.insstep + '"]'
    : fa.id === 'insPerBtn' ? '#insPerBtn' : fa.hasAttribute('data-instable') ? '[data-instable]' : null;
  projLook(''); insLookDrawn = projLookKey; insPrDrawn = insPrKey();
  // the chips are the projects of the header pick; the colours come from the whole list
  const all = insNames(), names = insChipNames();
  const off = insOff(insF.off, names);   // every chip off: all turn on
  insHidden = [...off, ...all.filter((n) => !names.includes(n))];
  const shown = names.filter((n) => !off.includes(n)), look = (n) => insLook(n, all);
  const now = Date.now(), days = insF.days, runs = insData.runs, span = insSpan(insF, now);
  const rs = insPick(runs, { span, off: insHidden }), prev = insPrevious(runs, { span, off: insHidden });
  // the chat turns of the period: the projects that are on, and a conductor when a project of its group is on
  const cs = insChatPick(insData.chats, { span, shown, groupShown: (g) => (insData.projects || []).some((p) => p.group === g && shown.includes(p.name)) });
  const cFrom = insChatFrom();
  // the plans of the PR panels: only the projects that have a chip (the chips are the projects of the pick). A project that came
  // after the last /api/insights answer has no chip yet, so it shows from the next load, as in every other panel
  const pickPlans = plans.filter((p) => names.includes(p.project));
  // the period button: the preset name and its days; it opens #insperpop (the presets and the range calendar)
  const pt = insPeriodText(insF, now);
  const step = (dir) => { const nx = insShift(insF, dir, now);
    return '<button class="insarrow" data-insstep="' + dir + '" aria-label="' + (dir < 0 ? 'Previous period' : 'Next period') + '"' +
      (nx ? ' title="' + escA(Object.values(insPeriodText(nx, now)).filter(Boolean).join(': ')) + '"' : ' disabled') + '>' + (dir < 0 ? '‹' : '›') + '</button>'; };
  const per = step(-1) + '<button id="insPerBtn" class="insperbtn" popovertarget="insperpop" aria-haspopup="true" title="Pick the period">' +
    '<b>' + esc(pt.label) + '</b>' + (pt.sub ? '<span class="dim">' + esc(pt.sub) + '</span>' : '') + '<span class="dim">▾</span></button>' + step(1);
  // the group chips: a click shows only the projects of the group, a second click shows all projects again
  const grps = insGroups(names).map(([g, members]) => { const on = insGroupOn(off, names, members);
    return '<button class="insgrp' + (on ? ' on' : '') + '" data-group="' + escA(g) + '" aria-pressed="' + on + '" title="' +
      escA(members.join(', ')) + '">' + esc(g) + '</button>'; }).join('');
  const chips = names.map((n) => '<button class="inschip pcx' + (off.includes(n) ? '' : ' on') + '" style="' + escA(look(n)) +
    '" data-proj="' + escA(n) + '" aria-pressed="' + !off.includes(n) + '"><span class="insdot"></span>' + esc(n) + '</button>').join('');
  // the chart step follows the length of the period (all time: from the first run of the period to now)
  const end = span ? Math.min(span.to, now) - 1 : now, firstRun = Math.min(...rs.map(insDate).filter((t) => !Number.isNaN(t)), end);
  const unit = insUnit(Math.round((end - (span ? span.from : firstRun)) / INS_DAY));   // whole days: a daylight-saving hour does not count
  // the Plans view: the plans created and the PR flow of the period, from the plan file names and the PR lists
  const projs = insData.projects || [], plansView = insMetric === 'plans';
  const pitems = plansView ? insPlanItems(projs, { span, off: insHidden }) : [], prRows = plansView ? insPrRows(projs, insHidden) : [];
  const pstart = span ? span.from : Math.min(...pitems.map(insDate), ...prRows.map((r) => r.open).filter((t) => !Number.isNaN(t)), end);
  const punit = plansView && !span ? insUnit(Math.round((end - pstart) / INS_DAY)) : unit;
  const flow = plansView ? insPrFlow(prRows, span) : null;
  const tiles = plansView
    ? insPlanKpis(pitems, span ? insPlanItems(projs, { span: { from: span.from - (span.to - span.from), to: span.from }, off: insHidden }) : null,
      flow, prRows.filter((r) => r.state === 'OPEN').length, insSpanDays(span))
    : insKpis(rs, prev, insSpanDays(span), insMetric);
  const kpis = tiles.map((t) => '<div class="inskpi"><div class="k">' + esc(t.k) + '</div><div class="v">' +
    esc(t.v) + '</div><div class="s dim">' + esc(t.s) + '</div></div>').join('');
  const panel = (cls, title, body, extra = '') => '<section class="inspanel ' + cls + '"><div class="insph"><h2>' + esc(title) +
    '</h2>' + extra + '</div>' + body + '</section>';
  // the quality panels: review rounds, findings and revert checks of the runs, each with "<have> of <of> runs have this data"
  const qr = insRounds(rs), qf = insFindings(rs), qv = insReverts(rs);
  const sub = (q) => '<span class="dim">' + esc(insHave(q.have, q.of)) + '</span>';
  const tbl = '<button class="insmini" data-instable aria-pressed="' + insTable + '">' + (insTable ? 'Chart' : 'Table') + '</button>';
  // the $ / Tokens / Plans switch (Cost by phase stays in dollars: the run log has no tokens per phase)
  const met = '<div class="insmet" role="group" aria-label="Show">' + INS_METRICS.map(([v, n]) =>
    '<button data-insmetric="' + v + '" aria-pressed="' + (insMetric === v) + '"' + (insMetric === v ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div>';
  el.innerHTML = '<div class="insbar"><div class="insper-g" role="group" aria-label="Period">' + per + '</div>' + met +
    (grps ? '<div class="inschips" role="group" aria-label="Groups">' + grps + '</div>' : '') +
    '<div class="inschips" role="group" aria-label="Projects">' + (chips || '<span class="dim">No project of this pick is in the run log or the registry.</span>') + '</div></div>' +
    (runs.length ? '' : '<p class="insmsg">The run log is empty. Run <code>node apps/dashboard/insights.mjs --migrate</code> once to add the old runs.</p>') +
    '<div class="inskpis">' + kpis + '</div><div class="insgrid">' +
    (plansView
      ? panel('w8', 'Plans created per ' + punit, pitems.length ? insWeekPanel(insBuckets(pitems, punit, pstart, end, 'plans'), shown, look, punit)
        : '<p class="dim insnone">No plans created in this period.</p>', tbl) +
        panel('w4', 'PR flow', insPrPanel(flow, insPrBuckets(prRows, punit, pstart, end), punit)) +
        panel('w7', 'Projects', insPlanProjPanel(insPlanProjects(shown, pitems, prRows, span), look))
      : panel('w8', insChartName() + ' per ' + unit, insWeekPanel(rs.length ? insBuckets(rs, unit, span ? span.from : null, end, insMetric) : [], shown, look, unit), tbl) +
        panel('w4', 'Cost by phase', insPhasePanel(insPhases(rs))) +
        panel('w8', 'Chats: ' + insChartName().toLowerCase() + ' per ' + unit + (cFrom > (span ? span.from : -Infinity) ? ' (since ' + insDay(cFrom) + ')' : ''), cs.length
          ? insWeekPanel(insBuckets(cs.map((c) => ({ ...c, project: insChatName(c.kind) })), unit, Math.max(cFrom, span ? span.from : -Infinity), end, insMetric),
            INS_CHAT_KINDS.map(([, n]) => n), insChatLook, unit, 'turn')
          : '<p class="dim insnone">No chat turns in this period. The dashboard counts the chats from ' + esc(Number.isFinite(cFrom) ? insDay(cFrom) : 'now on') + '.</p>', tbl) +
        panel('w4', 'Chats by kind', insChatKindPanel(insChatKinds(cs, insMetric), insSum(cs, insMetric),
          insSum(rs.filter((r) => insDate(r) >= cFrom), insMetric), Math.max(cFrom, span ? span.from : -Infinity),
          cs.some((c) => c.backfill) && insChatCostFrom())) +
        panel('w7', 'Projects', insProjPanel(insProjects(rs, shown, insMetric), look))) +
    panel('w6', 'Most expensive runs', insTopPanel(insTop(rs), look)) +
    panel('w6', 'Speed', insSpeedPanel(insLaunchToPr(rs, plans), insPrToMerge(pickPlans, { span, off: insHidden }), insPhaseMinutes(rs))) +
    panel('w4', 'Review rounds', insRoundPanel(qr), sub(qr)) +
    panel('w4', 'Findings', insFindPanel(qf), sub(qf)) +
    panel('w4', 'Revert checks', insRevertPanel(qv), sub(qv)) +
    '</div><div class="instip" hidden></div>';
  if (focusSel) el.querySelector(focusSel)?.focus({ preventScroll: true });
}
byId('insights').addEventListener('click', (e) => {
  const c = e.target.closest('[data-proj]'), t = e.target.closest('[data-instable]'), g = e.target.closest('[data-group]');
  const st = e.target.closest('[data-insstep]'), mt = e.target.closest('[data-insmetric]');
  if (mt) {
    insMetric = INS_METRICS.some(([k]) => k === mt.dataset.insmetric) ? mt.dataset.insmetric : 'usd';
    try { localStorage.setItem('dash-insights-metric', insMetric); } catch {}
    renderInsights();
  } else if (st) {
    const nx = insShift(insF, +st.dataset.insstep, Date.now());
    if (nx) { insF = { ...insF, ...nx }; if (insF.days !== 'custom') { delete insF.from; delete insF.to; } saveInsF(); renderInsights(); }
  } else if (g && insData) {
    const names = insChipNames(), members = insGroups(names).find(([n]) => n === g.dataset.group)?.[1] || [];
    insF.off = [...insOffOutside(names), ...(insGroupOn(insOff(insF.off, names), names, members) ? [] : insGroupOff(names, members))];
    saveInsF(); renderInsights();
  } else if (c && insData) {
    const names = insChipNames();
    insF.off = [...insOffOutside(names), ...insToggle(insF.off, names, c.dataset.proj)];   // the last chip that is on stays on
    saveInsF(); renderInsights();
  } else if (t) { insTable = !insTable; renderInsights(); }
});
// the period popover (#insperpop, outside #insights, so the 60-second redraw does not close it): the presets on the left,
// a one-month calendar on the right. A preset applies at once; in the calendar the first click is the first day, the second
// click the last day, and then the range applies. A future day takes no click.
let insCal = { month: 0, pending: null };
/** Sets the period filter, saves it, closes the popover and draws Insights again. */
function setInsPeriod(f) {
  insF = { ...insF, ...f };
  if (insF.days !== 'custom') { delete insF.from; delete insF.to; }
  saveInsF(); byId('insperpop').hidePopover(); renderInsights();
}
/** Draws the presets and the calendar of the month insCal.month, with the period of insF (or the first day picked) marked. */
function renderInsPeriod() {
  const now = Date.now(), today = insDayStart(insDayText(now)), span = insSpan(insF, now);
  const pre = INS_PRESETS.map(([v, n]) => '<button data-preset="' + v + '"' + (v === insF.days ? ' class="cur" aria-current="true"' : '') + '>' + esc(n) + '</button>').join('');
  const m = new Date(insCal.month), first = new Date(m.getFullYear(), m.getMonth(), 1).getTime(), lead = (new Date(first).getDay() + 6) % 7;
  const a = insCal.pending ?? (span ? insDayStart(insDayText(span.from)) : null);
  const b = insCal.pending ?? (span ? insDayStart(insDayText(Math.min(span.to, now) - 1)) : null);
  let days = '';
  for (let i = 0; i < 42; i++) {
    const t = insDayStart(insDayText(first), i - lead), d = new Date(t), inM = d.getMonth() === m.getMonth(), off = !inM || t > today;
    const cls = ['insd', off ? 'out' : '', a != null && t > a && t < b ? 'in' : '', t === a ? 'a' : '', t === b ? 'b' : '', t === today ? 'today' : ''].filter(Boolean).join(' ');
    days += off ? '<span class="' + cls + '">' + d.getDate() + '</span>'
      : '<button class="' + cls + '" data-day="' + insDayText(t) + '" aria-label="' + escA(insDayShort(t, now + 400 * INS_DAY)) + '">' + d.getDate() + '</button>';
  }
  byId('insperpop').innerHTML = '<div class="insprel">' + pre + '</div><div class="inscal"><div class="inscalhd">' +
    '<button data-mon="-1" aria-label="Previous month">‹</button><span>' + INS_MON[m.getMonth()] + ' ' + m.getFullYear() + '</span>' +
    '<button data-mon="1" aria-label="Next month"' + (first + 31 * INS_DAY > now ? ' disabled' : '') + '>›</button></div><div class="inscalg">' +
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => '<span class="wd">' + w + '</span>').join('') + days + '</div>' +
    '<div class="dim inscalft">' + (insCal.pending != null ? 'Now click the last day' : 'Click the first day, then the last day') + '</div></div>';
}
byId('insperpop').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const now = Date.now(), span = insSpan(insF, now), end = new Date(span ? Math.min(span.to, now) - 1 : now);
  insCal = { month: new Date(end.getFullYear(), end.getMonth(), 1).getTime(), pending: null };
  renderInsPeriod();
  const r = byId('insPerBtn').getBoundingClientRect(), M = byId('insperpop');
  M.style.top = Math.round(r.bottom + 4) + 'px';
  M.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - M.offsetWidth - 8))) + 'px';
});
byId('insperpop').addEventListener('click', (e) => {
  const p = e.target.closest('[data-preset]'), mon = e.target.closest('[data-mon]'), day = e.target.closest('[data-day]');
  if (p) setInsPeriod({ days: /^\d+$/.test(p.dataset.preset) ? +p.dataset.preset : p.dataset.preset });
  else if (mon) { const m = new Date(insCal.month); insCal.month = new Date(m.getFullYear(), m.getMonth() + +mon.dataset.mon, 1).getTime(); renderInsPeriod(); }
  else if (day) {
    if (insCal.pending == null) { insCal.pending = insDayStart(day.dataset.day); renderInsPeriod(); return; }
    const first = insDayText(insCal.pending);
    setInsPeriod({ days: 'custom', from: first <= day.dataset.day ? first : day.dataset.day, to: first <= day.dataset.day ? day.dataset.day : first });
  }
});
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
