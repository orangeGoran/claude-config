// run-usage-view.js — the 📊 Usage pane of one run: summary tiles, a per-step table with a cost-share bar, a total
// row and folds for the verify sub-steps, the biggest files and the notes. Draws the JSON of
// GET /api/run-usage?format=json ({ stats, notes }, stats from runStats() in run-stats.mjs). Pure: no DOM access.
import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');

const SUB = ' › ';
const tokSum = (t) => (t ? t.input + t.cacheWrite + t.cacheRead + t.output : 0);
const has = (v) => typeof v === 'number' && Number.isFinite(v);
const fmtM = (n) => (!has(n) ? 'n/a' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)));
const fmtMin = (m) => (!has(m) ? 'n/a' : String(Math.round(m * 10) / 10));
const fmtCost = (c) => (!has(c) ? 'n/a' : '$' + c.toFixed(2));
const fmtPct = (f) => (!has(f) ? '' : Math.round(f * 100) + '%');
// the sum of the numbers in `vals`; null when none is a number
const sumKnown = (vals) => { const k = vals.filter(has); return k.length ? k.reduce((a, b) => a + b, 0) : null; };

/** Gives the minutes a step waited (wall minus active, never below 0), or null when one of them is unknown. */
export const waitMin = (r) => (has(r?.wall) && has(r?.active) ? Math.max(0, r.wall - r.active) : null);

/** Gives the share of the Claude input that came from the cache (cache read / input + cache write + cache read), or null. */
export function cacheHit(tokens) {
  if (!tokens) return null;
  const all = tokens.input + tokens.cacheWrite + tokens.cacheRead;
  return all > 0 ? tokens.cacheRead / all : null;
}

/**
 * Splits the step rows of runStats() into top rows and sub-steps, and adds the cost share and the waiting minutes.
 * A top row is a row whose name has no " › "; the verify subtotal row is a top row and holds its sub-steps in `subs`.
 * The share of a row is its cost / the sum of the top-row costs. The total row sums the top rows only, so the
 * sub-steps do not count twice. Returns `{ rows, total, biggest }`; `biggest` is the top row with the largest cost, or null.
 */
export function runUsageRows(steps) {
  const rows = [];
  for (const s of steps || []) {
    const r = { ...s, wait: waitMin(s), subs: [] };
    const i = r.name.indexOf(SUB);
    const parent = i > 0 ? rows.find((p) => p.name === r.name.slice(0, i)) : null;
    if (parent) parent.subs.push(r); else rows.push(r);
  }
  const costAll = sumKnown(rows.map((r) => r.cost));
  const share = (r) => (has(r.cost) && costAll > 0 ? r.cost / costAll : null);
  for (const r of rows) { r.share = share(r); for (const s of r.subs) s.share = share(s); }
  const codexRows = rows.filter((r) => r.codex && has(r.codex.total));
  const total = {
    cost: costAll, output: sumKnown(rows.map((r) => r.tokens?.output)), cacheRead: sumKnown(rows.map((r) => r.tokens?.cacheRead)),
    codex: codexRows.length ? codexRows.reduce((a, r) => a + r.codex.total, 0) : null,
    wall: sumKnown(rows.map((r) => r.wall)), active: sumKnown(rows.map((r) => r.active)), wait: sumKnown(rows.map((r) => r.wait)),
    maxContext: Math.max(0, ...rows.map((r) => r.maxContext || 0)),
  };
  const biggest = rows.filter((r) => has(r.cost)).sort((a, b) => b.cost - a.cost)[0] || null;
  return { rows, total, biggest };
}

/**
 * Gives the "Change size" tile of `change` (the run's PR: { pr, additions, deletions, files } or { pr, error }) and the
 * Claude cost `cost`: "+a −d", then the files and the cost per 100 changed lines. Gives null when the run has no PR.
 */
export function changeTile(change, cost) {
  if (!change) return null;
  if (change.error || !has(change.additions) || !has(change.deletions)) return { k: 'Change size', v: 'n/a', s: change.error || 'PR #' + change.pr };
  const lines = change.additions + change.deletions;
  const per = has(cost) && lines > 0 ? ' · ' + fmtCost(cost / lines * 100) + ' / 100 lines' : '';
  return { k: 'Change size', v: '+' + change.additions + ' −' + change.deletions,
    s: 'PR #' + change.pr + (has(change.files) ? ' · ' + change.files + ' file' + (change.files === 1 ? '' : 's') : '') + per };
}

/** Gives the summary tiles `[{ k, v, s }]`: cost, run time, Claude tokens with the cache hit, Codex, the biggest step and the change size. */
export function runUsageTiles(stats, { biggest } = runUsageRows(stats?.steps), change = null) {
  const c = stats?.claude, x = stats?.codex, tiles = [];
  tiles.push({ k: 'Cost', v: fmtCost(c?.cost), s: c?.costSource ? 'from ' + c.costSource : c ? 'Claude' : 'no Claude session' });
  tiles.push({ k: 'Run time', v: fmtMin(stats?.runMin) + ' min', s: 'sessions ' + fmtMin(stats?.sessionMin) + ' min' });
  const hit = cacheHit(c?.tokens);
  tiles.push({ k: 'Claude tokens', v: c?.tokens ? fmtM(c.total) : 'n/a', s: hit === null ? 'no cache data' : fmtPct(hit) + ' cache hit' });
  if (x?.unavailable) tiles.push({ k: 'Codex', v: '—', s: 'not measured (' + x.unavailable + ')' });
  else if (!x && stats?.codexWhy) tiles.push({ k: 'Codex', v: '—', s: 'not measured (' + stats.codexWhy + ')' });
  else if (!x?.sessions?.length) tiles.push({ k: 'Codex', v: '—', s: 'no session' });
  else {
    const n = x.sessions.length, measured = n - (x.unmeasured || 0);
    tiles.push({ k: 'Codex tokens', v: measured ? fmtM(x.total) : 'n/a', s: n + ' session' + (n === 1 ? '' : 's') + (x.unmeasured ? ', ' + x.unmeasured + ' not measured' : '') });
  }
  tiles.push({ k: 'Biggest step', v: biggest ? biggest.name : 'n/a', s: biggest && has(biggest.share) ? fmtPct(biggest.share) + ' of the cost' : '' });
  const ct = changeTile(change, c?.cost);
  if (ct) tiles.push(ct);
  return tiles;
}

const COLS = ['step', 'cost share', 'cost', 'output', 'cache read', 'Codex', 'wall min', 'active min', 'waiting min', 'max context'];
const codexCell = (c) => (!c ? '—' : !has(c.total) ? 'n/a' : fmtM(c.total) + (c.unmeasured ? ' (+' + c.unmeasured + ' not measured)' : ''));
const bar = (f) => (has(f) ? '<span class="rubar" title="' + fmtPct(f) + ' of the step cost"><i style="width:' + (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%"></i></span><span class="rupct">' + fmtPct(f) + '</span>' : '');

function rowHtml(r, { sub = false, open = false } = {}) {
  const name = r.subs.length
    ? '<button class="rufold" data-rugrp="' + escA(r.name) + '" aria-expanded="' + open + '">' + icon(open ? 'chevDown' : 'chevRight') + esc(r.name) + '</button>'
    : esc(sub ? r.name.slice(r.name.indexOf(SUB) + SUB.length) : r.name);
  const cls = sub ? ' class="rusub"' + (open ? '' : ' hidden') + ' data-rusub="' + escA(r.name.slice(0, r.name.indexOf(SUB))) + '"' : r.subs.length ? ' class="rugrp"' : '';
  return '<tr' + cls + '><td class="run">' + name + '</td><td class="rushare">' + bar(r.share) + '</td><td>' + fmtCost(r.cost) +
    '</td><td>' + fmtM(r.tokens?.output) + '</td><td>' + fmtM(r.tokens?.cacheRead) + '</td><td>' + esc(codexCell(r.codex)) + '</td><td>' +
    fmtMin(r.wall) + '</td><td>' + fmtMin(r.active) + '</td><td' + (r.wait >= 5 ? ' class="ruwarn" title="5 or more minutes waiting"' : '') + '>' +
    fmtMin(r.wait) + '</td><td>' + (r.maxContext ? fmtM(r.maxContext) : 'n/a') + '</td></tr>';
}

/**
 * Gives the HTML of the usage view for `{ stats, notes, change }` (`change`: the size of the run's PR, see changeTile()). `open` holds the names of the top rows whose sub-steps
 * show (the verify fold) and `box:files` / `box:notes` for an open fold; the fold buttons carry `data-rugrp`, the sub
 * rows `data-rusub` and the folds `data-rubox`.
 */
export function runUsageHtml({ stats, notes = [], change = null } = {}, open = new Set()) {
  if (!stats) return '<div class="rumsg dim">No usage data.</div>';
  const calc = runUsageRows(stats.steps), t = calc.total, c = stats.claude;
  const tiles = runUsageTiles(stats, calc, change).map((x) => '<div class="inskpi"><div class="k">' + esc(x.k) + '</div><div class="v">' +
    esc(x.v) + '</div><div class="s dim">' + esc(x.s) + '</div></div>').join('');
  const split = c?.tokens ? '<div class="rusplit dim">Claude: input ' + fmtM(c.tokens.input) + ' · cache write ' + fmtM(c.tokens.cacheWrite) +
    ' · cache read ' + fmtM(c.tokens.cacheRead) + ' · output ' + fmtM(c.tokens.output) + '</div>' : '';
  let body = '';
  for (const r of calc.rows) {
    const o = open.has(r.name);
    body += rowHtml(r, { open: o });
    for (const s of r.subs) body += rowHtml(s, { sub: true, open: o });
  }
  const foot = '<tr class="rutotal"><td class="run">Total</td><td></td><td>' + fmtCost(t.cost) + '</td><td>' + fmtM(t.output) + '</td><td>' +
    fmtM(t.cacheRead) + '</td><td>' + (has(t.codex) ? fmtM(t.codex) : '—') + '</td><td>' + fmtMin(t.wall) + '</td><td>' + fmtMin(t.active) +
    '</td><td>' + fmtMin(t.wait) + '</td><td>' + (t.maxContext ? fmtM(t.maxContext) : 'n/a') + '</td></tr>';
  const table = '<h2>Per step</h2><div class="rutable"><table><thead><tr>' + COLS.map((h) => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table></div>';
  const files = stats.topFiles || [];
  const box = (key) => '<details class="rufold-box" data-rubox="' + key + '"' + (open.has('box:' + key) ? ' open' : '') + '>';
  const filesHtml = box('files') + '<summary>Biggest files read (top ' + files.length + ')</summary>' + (files.length
    ? '<div class="rutable"><table><thead><tr><th>#</th><th>file</th><th>reads</th><th>largest read</th><th>all reads</th><th>carried</th></tr></thead><tbody>' +
      files.map((f, i) => '<tr><td>' + (i + 1) + '</td><td class="run">' + esc(f.path) + '</td><td>' + f.reads + '</td><td>' + fmtM(f.largest) +
        '</td><td>' + fmtM(f.tokens) + '</td><td>' + fmtM(f.carried) + '</td></tr>').join('') + '</tbody></table></div>'
    : '<p class="dim">No file reads in the main sessions.</p>') + '</details>';
  const notesHtml = box('notes') + '<summary>Notes</summary><ul>' + notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul></details>';
  return '<div class="ruview"><div class="rukpis">' + tiles + '</div>' + split + table + filesHtml + notesHtml + '</div>';
}
