// report.mjs — the HTML page of one A/B test round: per ticket side A against side B, the side A time split, the hidden
// test failures, the stop rule and the runner's notes. Guide: docs/ab-test.md, "The report".

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir } from './sandbox.mjs';
import { targetOf } from './targets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The ticket list of the rounds: `{ rounds: { "1": [{ ticket, pr, slug }], "2": [...] } }`. */
export const TICKETS_FILE = path.join(HERE, 'tickets.json');

/** The numbers of the stop rule (docs/ab-test.md, "The report"). */
export const RULE = { minTickets: 5, minRatio: 10, minPassRate: 0.9, minReviewWins: 4 };

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Gives the median of a list of numbers, or null for an empty list. */
export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Gives the tickets of round `round` from `apps/ab-test/tickets.json`. */
export const roundTickets = (round) => readJson(TICKETS_FILE)?.rounds?.[String(round)] ?? [];

/**
 * Reads the metrics of each ticket of round `round` below the harness root `root`: `a` (runs/a-1), `b` with `bn` (the B run
 * that the judge picks: status `done`, a non-null `plan`, the highest number) and `bText` with `bTextN` (the highest B run
 * with status `done` and no plan, when there is one). A ticket with no metrics gets `notRun` true.
 */
export function roundRows({ root, round, tickets = roundTickets(round) }) {
  return tickets.map(({ ticket, pr, slug }) => ticketRow({ dir: path.join(root, String(ticket)), ticket, pr, slug }));
}

/**
 * Reads the metrics of one ticket sandbox `dir` into the row shape of roundRows(): `a` (runs/a-1), `b` with `bn` (the
 * highest done B run with a plan) and `bText` with `bTextN` (the highest done B run with no plan); `notRun` with no metrics.
 */
export function ticketRow({ dir, ticket, pr, slug }) {
  const a = readJson(path.join(dir, 'runs', 'a-1', 'metrics.json'));
  let names = [];
  try { names = readdirSync(path.join(dir, 'runs')); } catch { /* no runs */ }
  const ns = names.map((r) => r.match(/^b-(\d+)$/)).filter(Boolean).map((m) => Number(m[1])).sort((x, y) => y - x);
  let b = null, bn = null, bText = null, bTextN = null;
  for (const n of ns) {
    const m = readJson(path.join(dir, 'runs', `b-${n}`, 'metrics.json'));
    if (m?.status !== 'done') continue;
    if (m.plan && !b) { b = m; bn = n; }
    if (!m.plan && !bText) { bText = m; bTextN = n; }
  }
  return { ticket, pr, slug, a, b, bn, bText, bTextN, notRun: !a && !b && !bText };
}

/**
 * Gives the rows of target `key` of the targets file of `root`: one ticketRow() per `tickets` item, read from
 * `targetDir(root, key, pr)` (ticket = the PR number). Example: `{ pr: 1220, slug }` of `web` → `<root>/web/1220/`.
 */
export function targetRows({ root, key }) {
  const target = targetOf(root, key);
  return target.tickets.map(({ pr, slug }) => ticketRow({ dir: targetDir(root, key, pr), ticket: pr, pr, slug }));
}

const tokensOf = (m) => (finite(m?.claude?.total) ? m.claude.total + (finite(m?.codex?.total) ? m.codex.total : 0) : null);
const addNull = (x, y) => (finite(x) && finite(y) ? x + y : null);

/**
 * Gives the planning of the ticket of `row` from `split.plan` of side A: `{ claude, cost, codex, activeMin }` (the Claude
 * tokens, the estimated Claude cost, the Codex tokens and the active minutes of the planning windows). A field is null
 * when A or that field is missing.
 */
export function planningOf(row) {
  const p = row?.a?.split?.plan;
  const val = (v) => (finite(v) ? v : null);
  return { claude: val(p?.claude?.total), cost: val(p?.claude?.cost), codex: val(p?.codex?.total), activeMin: val(p?.activeMin) };
}

/**
 * Gives the totals of the variant run `m` (a B run now) of `row`: `{ claude, codex, tokens, cost, min, wall, flow, planning }`.
 * For a run with a plan (`m.plan` not null) each field is the run's own number plus the planning of planningOf(row), and a
 * null planning field makes that total null; for a run with no plan the totals are the run's own numbers and `planning` is
 * null. `min` is the active minutes, or `wallMin` with `wall` true for an old metrics file with no `activeMin`. `flow`
 * holds the run's own numbers. Example: B 0.9M Claude tokens, planning 7.5M → `claude` 8.4M.
 */
export function variantTotal(m, row) {
  const wall = !('activeMin' in (m ?? {}));
  const flow = {
    claude: finite(m?.claude?.total) ? m.claude.total : null,
    codex: finite(m?.codex?.total) ? m.codex.total : 0,
    cost: finite(m?.claude?.cost) ? m.claude.cost : null,
    min: finite(wall ? m?.wallMin : m?.activeMin) ? (wall ? m.wallMin : m.activeMin) : null,
  };
  const planning = m?.plan ? planningOf(row) : null;
  const t = planning
    ? { claude: addNull(flow.claude, planning.claude), codex: addNull(flow.codex, planning.codex), cost: addNull(flow.cost, planning.cost), min: addNull(flow.min, planning.activeMin) }
    : { ...flow };
  return { ...t, tokens: addNull(t.claude, t.codex), wall, flow, planning };
}

const highs = (findings) => (Array.isArray(findings) ? findings.filter((f) => f?.severity === 'high').length : 0);

/** Gives the behaviour pass rate of a hidden result: pass ÷ (pass + behaviour failures), or null with a denominator of 0. */
export const passRateOf = (h) => (h && h.pass + h.behaviour > 0 ? h.pass / (h.pass + h.behaviour) : null);

/** Gives the reasons why the row of roundRows() does not count for the stop rule; an empty list means it counts. */
export function missingParts(row) {
  const { a, b, bn } = row;
  const out = [];
  if (a?.status !== 'merged') out.push('no side A metrics');
  if (!b) out.push('no done B run with a plan');
  if (a && b && !(a.quality?.review?.[`b-${bn}`] && b.quality?.review)) out.push('not judged');
  if (a && !(finite(a.claude?.total) && finite(a.split?.plan?.claude?.total))) out.push('A Claude total not measured');
  if (a && !(finite(a.codex?.total) && a.codex?.unmeasured === 0)) out.push('A Codex session not measured');
  if (b && !(finite(b.claude?.total) && b.claude.total > 0)) out.push('B Claude total not measured');
  // a missing planning part (for example a null Codex planning total) makes the B total null: no ratio with it
  if (a && b && finite(b.claude?.total) && b.claude.total > 0 && !(variantTotal(b, row).tokens > 0)) out.push('B total with planning not measured');
  const h = b?.quality?.hidden;
  if (b && !h) out.push('no hidden test result');
  if (b && h && h.unjudged !== 0) out.push('unjudged hidden test file');
  if (b && h && !(h.pass + h.behaviour > 0)) out.push('no behaviour test result');
  return out;
}

/**
 * Applies the stop rule to the rows of roundRows(): `go` only with RULE.minTickets or more counted tickets, a median token
 * ratio (A ÷ B, Claude plus Codex, both with the planning of the ticket: variantTotal() for B) of RULE.minRatio or more, a median B behaviour pass rate of RULE.minPassRate or more and
 * no more `high` review findings for B than for A on `Math.ceil(winShare × counted)` or more tickets; fewer than
 * `minCounted` counted tickets → `not decided`; else `stop`. The defaults (`minCounted` RULE.minTickets, `winShare` 4/6)
 * keep the phase 1 rule. Gives `{ result, counted, ratio, passRate, reviewWins, why }`.
 */
export function stopRule(rows, { minCounted = RULE.minTickets, winShare = 4 / 6 } = {}) {
  const counted = rows.filter((r) => missingParts(r).length === 0);
  // A's totals already hold its planning; B gets the same planning added (variantTotal())
  const ratios = counted.map((r) => tokensOf(r.a) / variantTotal(r.b, r).tokens);
  const rates = counted.map((r) => passRateOf(r.b.quality.hidden));
  const reviewWins = counted.filter((r) => highs(r.b.quality.review.findings) <= highs(r.a.quality.review[`b-${r.bn}`].findings)).length;
  const ratio = median(ratios), passRate = median(rates);
  const why = [];
  if (counted.length < minCounted) {
    why.push(`${counted.length} of ${minCounted} tickets count`);
    for (const r of rows) { const m = missingParts(r); if (m.length) why.push(`#${r.ticket}: ${m.join(', ')}`); }
    return { result: 'not decided', counted: counted.length, ratio, passRate, reviewWins, why };
  }
  // the small margin keeps a share such as 2/3 × 3 at 2 (no float rounding up to 3)
  const needWins = Math.ceil(winShare * counted.length - 1e-9);
  if (!(ratio >= RULE.minRatio)) why.push(`token ratio ${ratio.toFixed(1)} is below ${RULE.minRatio}`);
  if (!(passRate >= RULE.minPassRate)) why.push(`B behaviour pass rate ${(passRate * 100).toFixed(0)} % is below ${RULE.minPassRate * 100} %`);
  if (reviewWins < needWins) why.push(`the review gives B no more high findings than A on ${reviewWins} tickets, below ${needWins}`);
  return { result: why.length ? 'stop' : 'go', counted: counted.length, ratio, passRate, reviewWins, why };
}

const sumOf = (list) => list.reduce((s, v) => s + (finite(v) ? v : 0), 0);

/**
 * Gives the null-aware sum of `list` (one value per row that has the side): `{ sum, measured, of }`. `sum` is null when one
 * value is not a finite number; `measured` counts the finite values and `of` all values.
 */
export function nullSum(list) {
  const measured = list.filter(finite).length;
  return { sum: measured === list.length ? sumOf(list) : null, measured, of: list.length };
}

/**
 * Gives the summary of one row set: stopRule() with `opts`, plus the cost sums (`costA` and `costB` with planning, each
 * null when one value is missing, with `costAOf` and `costBOf` from nullSum()), and the setup minute, unjudged and excluded sums.
 */
function summaryOf(rows, opts) {
  const rule = stopRule(rows, opts);
  const costA = nullSum(rows.filter((r) => r.a).map((r) => r.a.claude?.cost));
  const costB = nullSum(rows.filter((r) => r.b).map((r) => variantTotal(r.b, r).cost));
  return {
    ...rule,
    tickets: rows.length,
    costA: costA.sum,
    costAOf: costA,
    costB: costB.sum,
    costBOf: costB,
    setupMin: sumOf(rows.map((r) => r.b?.setup?.sec)) / 60,
    unjudged: sumOf(rows.map((r) => r.b?.quality?.hidden?.unjudged)),
    excluded: sumOf(rows.map((r) => r.b?.quality?.hidden?.excluded?.length)),
  };
}

/**
 * Gives the cross-repo summary of `byKey` (`{ <key>: rows of targetRows() }`): `perKey` with the stop rule of each target
 * (`minCounted` 4, `winShare` 2/3) and `all` over every row (`minCounted` 8). Each item has the counted tickets, the
 * median token ratio and B behaviour pass rate, the review wins, the A and B cost sums, the B setup minutes, the
 * unjudged sum, the excluded count and the stop-rule result.
 */
export function crossSummary(byKey) {
  const perKey = {};
  for (const [key, rows] of Object.entries(byKey)) perKey[key] = summaryOf(rows, { minCounted: 4, winShare: 2 / 3 });
  return { perKey, all: summaryOf(Object.values(byKey).flat(), { minCounted: 8 }) };
}

/** Escapes `&`, `<`, `>`, `"` and `'` for HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Turns the notes Markdown into HTML: `#` and `##` headings, `- ` bullets and paragraphs; every text is escaped. */
export function notesHtml(md) {
  const out = [];
  let list = false, para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${esc(para.join(' '))}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push('</ul>'); list = false; } };
  for (const raw of String(md ?? '').split('\n')) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,2}) (.*)$/);
    if (h) { flushPara(); closeList(); out.push(`<h${h[1].length + 1}>${esc(h[2])}</h${h[1].length + 1}>`); continue; }
    const li = line.match(/^- (.*)$/);
    if (li) { flushPara(); if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${esc(li[1])}</li>`); continue; }
    if (!line.trim()) { flushPara(); closeList(); continue; }
    closeList();
    para.push(line.trim());
  }
  flushPara(); closeList();
  return out.join('\n');
}

const num = (v, d = 1) => (finite(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : 'n/a');
const tok = (n) => (finite(n) ? (n >= 1e6 ? `${num(n / 1e6)}M` : n >= 1e3 ? `${num(n / 1e3)}k` : String(n)) : 'n/a');
const min = (sec) => (finite(sec) ? num(sec / 60) : 'n/a');

const costA = (a) => {
  const run = a?.split?.run?.claude?.cost, plan = a?.split?.plan?.claude?.cost;
  if (!finite(a?.claude?.cost)) return 'n/a';
  return finite(plan) ? `$${num(a.claude.cost, 2)} (run $${num(run, 2)} + plan ≈$${num(plan, 2)})` : `$${num(a.claude.cost, 2)}`;
};
const findingsCell = (review) => {
  if (!review) return 'not judged';
  const f = Array.isArray(review.findings) ? review.findings : [];
  const by = (s) => f.filter((x) => x?.severity === s).length;
  return `high ${by('high')}, medium ${by('medium')}, low ${by('low')}; better: ${esc(review.better)}`;
};
const hiddenCell = (h) => (h ? `${h.pass} passed, ${h.behaviour} behaviour and ${h.shape} shape failures, ${h.unjudged} unjudged (${h.files} files)` : 'not judged');
const diffCell = (d) => (d ? `${d.files} files, +${d.added} −${d.deleted}` : 'n/a');
/** `active (wall)` minutes of a metrics file, or `wallMin` alone for an old file with no `activeMin`. */
const minutesCell = (m) => ('activeMin' in m ? `${num(m.activeMin)} (wall ${num(m.wallMin)})` : num(m.wallMin));
const leakText = (l) => (l == null ? 'n/a' : l.suspect ? 'leak suspected' : 'no leak');
/** The leak of a B run, plus `(before: …)` when the result before a rescan differs. */
const leakCell = (m) => leakText(m.leak) + (m.leak != null && m.leakBefore != null && Boolean(m.leak.suspect) !== Boolean(m.leakBefore.suspect)
  ? ` (before: ${leakText(m.leakBefore)})` : '');

function ticketTable(row) {
  const { a, b, bn, bText, bTextN } = row;
  const head = `<h3>#${esc(row.ticket)} (PR #${esc(row.pr)}) <small>${esc(row.slug)}</small></h3>`;
  if (row.notRun) return `${head}<p class="miss">not run</p>`;
  const cols = [['A (pipeline)', a, null], [b ? `B b-${bn} (plan)` : 'B (plan)', b, 'plan'], ...(bText ? [[`B b-${bTextN} (ticket text)`, bText, 'text']] : [])];
  const cell = (fn) => cols.map(([, m, kind]) => `<td>${m ? fn(m, kind) : 'not run'}</td>`).join('');
  // the variant columns show flow + planning for a run with a plan; the A column keeps its own totals (they hold its planning)
  const vt = (m) => variantTotal(m, row);
  const ratio = (m, kind) => {
    const t = kind ? vt(m).tokens : null;
    return kind && finite(tokensOf(a)) && finite(t) && t > 0 ? `${num(tokensOf(a) / t)}x` : '—';
  };
  const codexText = (m) => (m.codex ? `${tok(m.codex.total)}${m.codex.unmeasured ? ` (${m.codex.unmeasured} unmeasured)` : ''}` : '0');
  const rows = [
    ['Cost', cell((m, kind) => {
      if (!kind) return costA(m);
      const t = vt(m);
      if (!t.planning) return finite(t.cost) ? `$${num(t.cost, 2)}` : 'n/a';
      return finite(t.cost) ? `$${num(t.cost, 2)} (flow $${num(t.flow.cost, 2)} + planning ≈$${num(t.planning.cost, 2)})` : 'n/a';
    })],
    ['Minutes', cell((m, kind) => {
      if (!kind || !vt(m).planning) return minutesCell(m);
      const t = vt(m);
      if (t.wall) return `${num(t.min)} (wall) (flow ${num(t.flow.min)} (wall) + planning ${num(t.planning.activeMin)})`;
      return `${num(t.min)} (flow ${num(t.flow.min)} (wall ${num(m.wallMin)}) + planning ${num(t.planning.activeMin)})`;
    })],
    ['Claude tokens', cell((m, kind) => {
      const t = kind ? vt(m) : null;
      return t?.planning ? `${tok(t.claude)} (flow ${tok(t.flow.claude)} + planning ${tok(t.planning.claude)})` : tok(m.claude?.total);
    })],
    ['Codex tokens', cell((m, kind) => {
      const t = kind ? vt(m) : null;
      return t?.planning ? `${tok(t.codex)} (flow ${codexText(m)} + planning ${tok(t.planning.codex)})` : codexText(m);
    })],
    ['A ÷ B tokens', cell(ratio)],
    ['Leak', cell((m, kind) => (kind ? leakCell(m) : 'n/a'))],
    ['Hidden tests', cell((m, kind) => (kind ? hiddenCell(m.quality?.hidden) : 'all passed at the merge'))],
    // A keeps one review per B run: the A column shows the review against the plan run
    ['Review findings', cell((m, kind) => findingsCell(kind ? m.quality?.review : m.quality?.review?.[`b-${bn}`]))],
    ['Blind diff size', cell((m) => diffCell(m.quality?.diff))],
  ];
  return `${head}<table><tr><th></th>${cols.map(([t]) => `<th>${esc(t)}</th>`).join('')}</tr>${rows.map(([k, v]) => `<tr><th>${k}</th>${v}</tr>`).join('')}</table>`
    + planningWindows(a);
}

/** The planning windows of side A under a ticket table: session id, from, to and notes of each `split.plan.sessions` item. */
function planningWindows(a) {
  if (!a) return '';
  const list = Array.isArray(a.split?.plan?.sessions) ? a.split.plan.sessions : [];
  if (!list.length) return '<p class="miss">Planning windows: none</p>';
  const items = list.map((s) => `<li><code>${esc(s.sessionId)}</code> ${esc(s.from)} to ${esc(s.to)}${s.notes?.length ? ` (${esc(s.notes.join('; '))})` : ''}</li>`);
  return `<p>Planning windows:</p><ul class="windows">${items.join('')}</ul>`;
}

function timeTable(rows) {
  const body = rows.map((r) => {
    const a = r.a, t = a?.tests, s = a?.split;
    if (!a) return `<tr><td>#${esc(r.ticket)}</td><td colspan="13" class="miss">not run</td></tr>`;
    const total = t ? (t.queueSec ?? 0) + (t.runSec ?? 0) + (t.unsplitSec ?? 0) : 0;
    // a call with no known end has no time: name it, so the share does not read as the whole unknown part
    const noEnd = t?.noEnd > 0 ? ` + ${t.noEnd} calls of unknown time` : '';
    const share = (t && total > 0 ? `${num((t.unsplitSec / total) * 100, 0)} %` : 'n/a') + noEnd;
    const scope = t?.scope?.length ? t.scope.map((x) => `${x.k} of ${t.unitFiles ?? 'n/a'} for ${x.n} changed`).join('; ') : 'n/a';
    // an old A metrics file has no activeMin: its min is the wall time
    const runMin = s?.run && 'activeMin' in s.run ? s.run.activeMin : s?.run?.min;
    const planMin = s?.plan && 'activeMin' in s.plan ? s.plan.activeMin : s?.plan?.min;
    return `<tr><td>#${esc(r.ticket)}</td><td>${num(runMin)}</td><td>${num(s?.run?.pausedMin)}</td><td>${num(planMin)}</td><td>${t?.calls ?? 'n/a'}</td><td>${min(t?.queueSec)}</td>`
      + `<td>${min(t?.runSec)}</td><td>${min(t?.unsplitSec)}</td><td>${share}</td><td>${t?.remote ?? 'n/a'}</td><td>${t?.multiPart ?? 'n/a'}</td>`
      + `<td>${t?.fullRuns ?? 'n/a'}</td><td>${esc(scope)}</td></tr>`;
  }).join('');
  return '<h2>Side A: where the time goes</h2><p>The run minutes are active minutes; the paused minutes are the rest of the run wall time.'
    + ' The plan minutes are the active minutes of the planning windows (a gap over 10 min with no open call counts 10).</p>'
    + '<table><tr><th>Ticket</th><th>Run min</th><th>Paused min</th><th>Plan min</th><th>Test calls</th><th>Queue min</th><th>Test run min</th><th>Unsplit min</th>'
    + `<th>Unsplit share</th><th>Remote</th><th>Multi-part</th><th>Full runs</th><th>Scope</th></tr>${body}</table>`;
}

function failureList(rows) {
  const items = [];
  for (const r of rows) {
    const h = r.b?.quality?.hidden;
    if (!h) continue;
    for (const f of h.failures ?? []) items.push(`<li>#${esc(r.ticket)} ${esc(f.cls)}: <code>${esc(f.file)}</code> ${esc(f.name)} — ${esc(f.line)}</li>`);
    if (h.unjudged) items.push(`<li class="miss">#${esc(r.ticket)}: ${h.unjudged} unjudged files (no TAP plan line, a test line error or a run over 30 minutes)</li>`);
  }
  return `<h2>Hidden test failures of B</h2>${items.length ? `<ul>${items.join('')}</ul>` : '<p>none</p>'}`;
}

const ruleBox = (rule, label = 'Stop rule') => `<div class="rule ${rule.result.replace(' ', '-')}"><strong>${esc(label)}: ${esc(rule.result)}</strong>`
  + `<p>${rule.counted} counted tickets; median token ratio ${rule.ratio === null ? 'n/a' : `${num(rule.ratio)}x`}; `
  + `median B behaviour pass rate ${rule.passRate === null ? 'n/a' : `${num(rule.passRate * 100, 0)} %`}; review wins ${rule.reviewWins}</p>`
  + `${rule.why.length ? `<ul>${rule.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`;

/** Gives the HTML page with the title `title` (already escaped) and the body HTML `body`, with the report styles. */
export const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>
body { font: 15px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 70rem; padding: 0 1rem; color: #1d1d1f; }
table { border-collapse: collapse; margin: .5rem 0 1.5rem; }
th, td { border: 1px solid #d0d0d5; padding: .3rem .6rem; text-align: left; vertical-align: top; }
th { background: #f3f3f6; }
.rule { border: 2px solid #888; border-radius: 6px; padding: .5rem 1rem; margin: 1rem 0; }
.rule.go { border-color: #2a7d3c; } .rule.stop { border-color: #b3261e; } .rule.not-decided { border-color: #b26b00; }
.miss { color: #8a8a8e; }
@media (prefers-color-scheme: dark) { body { background: #1d1d1f; color: #eee; } th { background: #2c2c30; } th, td { border-color: #444; } }
</style></head><body>
<h1>${title}</h1>
${body}
</body></html>
`;

const SIDE_A_NOTE = '<p>Side A counts as all hidden tests passed: its result is the merged PR, which passed its own tests at the merge. ≈ marks the estimated cost of the plan session.</p>';

/**
 * Gives the HTML page of round `round`: the title with every ticket number and #367, the stop-rule box `rule` (stopRule()),
 * one table per row of `rows` (roundRows()), the side A time table, the failure list and the notes Markdown `notes`.
 */
export function reportHtml({ round, rows, rule, notes = '' }) {
  const title = `A/B test round ${esc(round)}: ${rows.map((r) => `#${esc(r.ticket)}`).join(', ')} (#367)`;
  return page(title, `${ruleBox(rule)}
${SIDE_A_NOTE}
<h2>A against B per ticket</h2>
${rows.map(ticketTable).join('\n')}
${timeTable(rows)}
${failureList(rows)}
<h2>Notes</h2>
${notesHtml(notes)}`);
}

/** The unjudged hidden files (with the reason line) and the failures that also fail at the merge commit (excluded). */
function targetLists(rows) {
  const unj = [], exc = [];
  for (const r of rows) {
    const h = r.b?.quality?.hidden;
    for (const u of h?.unjudgedFiles ?? []) unj.push(`<li>#${esc(r.ticket)}: <code>${esc(u.file)}</code> — ${esc(u.line)}</li>`);
    for (const x of h?.excluded ?? []) exc.push(`<li>#${esc(r.ticket)}: <code>${esc(x.file)}</code> ${esc(x.name)}</li>`);
  }
  return `<h3>Unjudged hidden test files</h3>${unj.length ? `<ul>${unj.join('')}</ul>` : '<p>none</p>'}`
    + `<h3>Failures that also fail at the merge commit (not counted)</h3>${exc.length ? `<ul>${exc.join('')}</ul>` : '<p>none</p>'}`;
}

const costSum = (sum, of) => (sum === null ? `n/a (${of?.measured ?? 0} of ${of?.of ?? 0} measured)` : `$${num(sum, 2)}`);

function summaryTable(keys, summary) {
  const cols = [...keys.map((k) => [k, summary.perKey[k]]), ['all', summary.all]];
  const cell = (fn) => cols.map(([, s]) => `<td>${s ? fn(s) : 'n/a'}</td>`).join('');
  const rows = [
    ['Stop rule', cell((s) => esc(s.result))],
    ['Counted tickets', cell((s) => `${s.counted} of ${s.tickets}`)],
    ['Median A ÷ B tokens', cell((s) => (s.ratio === null ? 'n/a' : `${num(s.ratio)}x`))],
    ['Median B behaviour pass rate', cell((s) => (s.passRate === null ? 'n/a' : `${num(s.passRate * 100, 0)} %`))],
    ['Review wins', cell((s) => String(s.reviewWins))],
    ['A cost', cell((s) => costSum(s.costA, s.costAOf))],
    ['B cost (flow + planning)', cell((s) => costSum(s.costB, s.costBOf))],
    ['B setup minutes', cell((s) => num(s.setupMin))],
    ['Unjudged files', cell((s) => String(s.unjudged))],
    ['Excluded failures', cell((s) => String(s.excluded))],
  ];
  return `<h2>Summary</h2><table><tr><th></th>${cols.map(([k]) => `<th>${esc(k)}</th>`).join('')}</tr>`
    + `${rows.map(([k, v]) => `<tr><th>${k}</th>${v}</tr>`).join('')}</table>`;
}

/**
 * Gives the HTML page of phase 2: the title `A/B test phase 2: <keys> (#368)`, the summary table of `summary`
 * (crossSummary()), one `<section>` per key of `keys` with the stop rule of that target, the phase 1 tables, the unjudged
 * files and the excluded failures, then the notes Markdown `notes`. It shows the keys and PR numbers, never a root path.
 */
export function targetsReportHtml({ keys, byKey, summary, notes = '' }) {
  const title = `A/B test phase 2: ${keys.map(esc).join(', ')} (#368)`;
  const sections = keys.map((k) => {
    const rows = byKey[k] ?? [];
    return `<section id="target-${esc(k)}"><h2>${esc(k)}</h2>
${ruleBox(summary.perKey[k], `Stop rule of ${k}`)}
${rows.map(ticketTable).join('\n')}
${timeTable(rows)}
${failureList(rows)}
${targetLists(rows)}
</section>`;
  }).join('\n');
  return page(title, `${ruleBox(summary.all, 'Stop rule of all targets')}
${summaryTable(keys, summary)}
${SIDE_A_NOTE}
${sections}
<h2>Notes</h2>
${notesHtml(notes)}`);
}

/** Writes `<root>/report/phase-2.html` for the target keys `keys` of the targets file of `root` and the notes `notes`; gives its path. */
export function writeTargetsReport({ root, keys, notes = '' }) {
  const byKey = {};
  for (const k of keys) byKey[k] = targetRows({ root, key: k });
  const file = path.join(root, 'report', 'phase-2.html');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, targetsReportHtml({ keys, byKey, summary: crossSummary(byKey), notes }));
  return file;
}

/** Writes `<root>/report/round-<round>.html` from the metrics below `root` and the notes text `notes`; gives its path. */
export function writeReport({ root, round, notes = '', tickets = roundTickets(round) }) {
  const rows = roundRows({ root, round, tickets });
  const file = path.join(root, 'report', `round-${round}.html`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, reportHtml({ round, rows, rule: stopRule(rows), notes }));
  return file;
}
