import { esc } from '../../page/js/text.js';
import { chatItemHtml } from './stream.js';
import { icon } from '../../page/js/icons.js';

let md, runUsageHtml, logKind = 'log';
// the top rows of the usage view whose sub-steps show (the verify fold); kept while the pane reloads
const usageOpen = new Set();
// the server parses the whole run log for the run usage: the state tick asks again at most every 30 s (a live log changes each tick)
const USAGE_RELOAD_MS = 30000;
let usageAt = 0;
export let drawerBack = null;
// main.js reads the back action through this function: a copy of `drawerBack` would keep its first value
export const drawerBackNow = () => drawerBack;
export const setBack = (fn) => {
  drawerBack = fn || null;
  byId('backBtn').style.display = drawerBack ? '' : 'none';
};

let ctx, byId, find, selectionIn, copyText;
export function resetLog() { lg = null; }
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
export async function loadLogItems(p, older) {
  const el = byId('logbody');
  if (!lg) lg = { key: ctx.logKey, p: {}, items: {}, first: 0, total: null, open: new Set() };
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
/** Opens the side pane for the plan `key` with the view `kind` (log, report, run-usage, …) and loads it at once. */
export function openLog(key, kind) {
  setBack(null);
  ctx.logKey = key; logKind = kind; usageAt = 0; resetLog(); byId('logbody')._raw = null; byId('logpane').classList.add('open'); loadLog();
}
/**
 * Closes the drawer and empties it: a closed drawer keeps no old view, so no hidden copy of an element id (for example the
 * checklist search box #ckq) stays in the page beside the one on screen. Each drawer paints its body again when it opens.
 */
export function closeLog() {
  setBack(null); ctx.logKey = null; resetLog();
  const el = byId('logbody'); el.innerHTML = ''; el._raw = null; el._ck = null;
  byId('logpane').classList.remove('open');
}
/** Empties the log pane after a saved form, so its fields do not count as unsent work in appStatus(). */
export function dropLogForm() { const el = byId('logbody'); el.innerHTML = ''; el._raw = null; }
/**
 * Loads the view of the open side pane again (the state tick calls it). A report and the run usage show as Markdown;
 * the run usage asks the server at most every 30 s; an answer for a pane that changed in the meantime paints nothing.
 */
export async function loadLog() {
  const p = find(ctx.logKey);
  if (!p) return;
  byId('logtitle').textContent = logKind + ': [' + p.project + '] ' + p.slug;
  if (logKind === 'log') return loadLogItems(p);
  if (logKind === 'run-usage') {
    if (Date.now() - usageAt < USAGE_RELOAD_MS) return;
    usageAt = Date.now();
  }
  const key = ctx.logKey, kind = logKind;
  // the run usage comes as JSON for the Insights view (tiles, cost-share bars, total row); without that view as Markdown
  const asJson = kind === 'run-usage' && typeof runUsageHtml === 'function';
  const t = await (await fetch('/api/' + logKind + '?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) + (asJson ? '&format=json' : ''))).text();
  // the owner opened another pane while the answer was on its way (the run usage can take a few seconds)
  if (ctx.logKey !== key || logKind !== kind) return;
  const el = byId('logbody');
  if (el._raw === t || selectionIn(el)) return;
  const stick = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
  el._raw = t;
  const data = asJson ? usageData(t) : null;
  if (data) {
    const top = el.scrollTop;
    el.innerHTML = runUsageHtml(data, usageOpen);
    el.scrollTop = top;
    return;
  }
  // a run report and the run usage are Markdown: show them formatted, like the plan; a one-line "(no …)" answer stays plain text
  if ((logKind === 'report' || logKind === 'run-usage') && !/^\(no /.test(t.trim())) {
    const top = el.scrollTop;
    el.innerHTML = '<div class="mdc logmd">' + md(t) + '</div>';
    el.scrollTop = top;   // reports are read from the top; a 5 s reload keeps the place
  } else {
    el.textContent = t;
    if (stick) el.scrollTop = el.scrollHeight;
  }
}
// the JSON answer of /api/run-usage?format=json, or null for a plain "(no …)" answer or a broken text
const usageData = (t) => { try { const d = JSON.parse(t); return d && typeof d === 'object' && d.stats ? d : null; } catch { return null; } };
export function initLog(operations) {
  ctx = operations;
  ({ byId, find, selectionIn, copyText, md, runUsageHtml } = operations);
  byId('backBtn').addEventListener('click', () => { const f = drawerBack; if (f) f(); });
  byId('logClose').addEventListener('click', () => closeLog());
byId('logbody').addEventListener('click', async (e) => {
  // the verify fold of the usage view: shows or hides the sub-step rows in place and remembers the pick
  const fold = logKind === 'run-usage' && e.target.closest ? e.target.closest('[data-rugrp]') : null;
  if (fold) {
    const name = fold.dataset.rugrp, open = !usageOpen.has(name);
    if (open) usageOpen.add(name); else usageOpen.delete(name);
    fold.setAttribute('aria-expanded', String(open));
    fold.innerHTML = icon(open ? 'chevDown' : 'chevRight') + esc(name);
    for (const tr of byId('logbody').querySelectorAll('tr[data-rusub]')) if (tr.dataset.rusub === name) tr.hidden = !open;
    return;
  }
  if (!lg || !e.target.closest) return;
  if (e.target.closest('[data-older]')) { const p = find(ctx.logKey); if (p) loadLogItems(p, true); return; }
  const b = e.target.closest('.ccopy');
  if (!b || b.dataset.copymsg == null) return;
  const ok = await copyText(lg.items[+b.dataset.copymsg].text);
  b.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { b.textContent = 'Copy'; }, 1400);
});
// rows and groups keep their open state when the list repaints
byId('logbody').addEventListener('toggle', (e) => {
  const d = e.target.dataset;
  if (d && d.rubox) { if (e.target.open) usageOpen.add('box:' + d.rubox); else usageOpen.delete('box:' + d.rubox); return; }
  const k = d && (d.g || (d.i != null ? +d.i : null));
  if (!lg || k == null) return;
  e.target.open ? lg.open.add(k) : lg.open.delete(k);
}, true);
}
