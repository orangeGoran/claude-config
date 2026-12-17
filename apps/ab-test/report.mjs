// report.mjs — the HTML page of one A/B test round: per ticket side A against side B, the side A time split, the hidden
// test failures, the stop rule and the runner's notes. Guide: docs/ab-test.md, "The report".

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  return tickets.map(({ ticket, pr, slug }) => {
    const dir = path.join(root, String(ticket));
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
  });
}

const tokensOf = (m) => (finite(m?.claude?.total) ? m.claude.total + (finite(m?.codex?.total) ? m.codex.total : 0) : null);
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
  const h = b?.quality?.hidden;
  if (b && !h) out.push('no hidden test result');
  if (b && h && h.unjudged !== 0) out.push('unjudged hidden test file');
  if (b && h && !(h.pass + h.behaviour > 0)) out.push('no behaviour test result');
  return out;
}

/**
 * Applies the stop rule to the rows of roundRows(): `go` only with RULE.minTickets or more counted tickets, a median token
 * ratio (A ÷ B, Claude plus Codex) of RULE.minRatio or more, a median B behaviour pass rate of RULE.minPassRate or more and
 * no more `high` review findings for B than for A on RULE.minReviewWins or more tickets; fewer counted tickets → `not
 * decided`; else `stop`. Gives `{ result, counted, ratio, passRate, reviewWins, why }`.
 */
export function stopRule(rows) {
  const counted = rows.filter((r) => missingParts(r).length === 0);
  const ratios = counted.map((r) => tokensOf(r.a) / tokensOf(r.b));
  const rates = counted.map((r) => passRateOf(r.b.quality.hidden));
  const reviewWins = counted.filter((r) => highs(r.b.quality.review.findings) <= highs(r.a.quality.review[`b-${r.bn}`].findings)).length;
  const ratio = median(ratios), passRate = median(rates);
  const why = [];
  if (counted.length < RULE.minTickets) {
    why.push(`${counted.length} of ${RULE.minTickets} tickets count`);
    for (const r of rows) { const m = missingParts(r); if (m.length) why.push(`#${r.ticket}: ${m.join(', ')}`); }
    return { result: 'not decided', counted: counted.length, ratio, passRate, reviewWins, why };
  }
  if (!(ratio >= RULE.minRatio)) why.push(`token ratio ${ratio.toFixed(1)} is below ${RULE.minRatio}`);
  if (!(passRate >= RULE.minPassRate)) why.push(`B behaviour pass rate ${(passRate * 100).toFixed(0)} % is below ${RULE.minPassRate * 100} %`);
  if (reviewWins < RULE.minReviewWins) why.push(`the review gives B no more high findings than A on ${reviewWins} tickets, below ${RULE.minReviewWins}`);
  return { result: why.length ? 'stop' : 'go', counted: counted.length, ratio, passRate, reviewWins, why };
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

function ticketTable(row) {
  const { a, b, bn, bText, bTextN } = row;
  const head = `<h3>#${esc(row.ticket)} (PR #${esc(row.pr)}) <small>${esc(row.slug)}</small></h3>`;
  if (row.notRun) return `${head}<p class="miss">not run</p>`;
  const cols = [['A (pipeline)', a, null], [b ? `B b-${bn} (plan)` : 'B (plan)', b, 'plan'], ...(bText ? [[`B b-${bTextN} (ticket text)`, bText, 'text']] : [])];
  const cell = (fn) => cols.map(([, m, kind]) => `<td>${m ? fn(m, kind) : 'not run'}</td>`).join('');
  const ratio = (m, kind) => (kind && finite(tokensOf(a)) && finite(tokensOf(m)) && tokensOf(m) > 0 ? `${num(tokensOf(a) / tokensOf(m))}x` : '—');
  const rows = [
    ['Cost', cell((m, kind) => (kind ? (finite(m.claude?.cost) ? `$${num(m.claude.cost, 2)}` : 'n/a') : costA(m)))],
    ['Minutes', cell((m) => num(m.wallMin))],
    ['Claude tokens', cell((m) => tok(m.claude?.total))],
    ['Codex tokens', cell((m) => (m.codex ? `${tok(m.codex.total)}${m.codex.unmeasured ? ` (${m.codex.unmeasured} unmeasured)` : ''}` : '0'))],
    ['A ÷ B tokens', cell(ratio)],
    ['Hidden tests', cell((m, kind) => (kind ? hiddenCell(m.quality?.hidden) : 'all passed at the merge'))],
    // A keeps one review per B run: the A column shows the review against the plan run
    ['Review findings', cell((m, kind) => findingsCell(kind ? m.quality?.review : m.quality?.review?.[`b-${bn}`]))],
    ['Blind diff size', cell((m) => diffCell(m.quality?.diff))],
  ];
  return `${head}<table><tr><th></th>${cols.map(([t]) => `<th>${esc(t)}</th>`).join('')}</tr>${rows.map(([k, v]) => `<tr><th>${k}</th>${v}</tr>`).join('')}</table>`;
}

function timeTable(rows) {
  const body = rows.map((r) => {
    const a = r.a, t = a?.tests, s = a?.split;
    if (!a) return `<tr><td>#${esc(r.ticket)}</td><td colspan="12" class="miss">not run</td></tr>`;
    const total = t ? (t.queueSec ?? 0) + (t.runSec ?? 0) + (t.unsplitSec ?? 0) : 0;
    // a call with no known end has no time: name it, so the share does not read as the whole unknown part
    const noEnd = t?.noEnd > 0 ? ` + ${t.noEnd} calls of unknown time` : '';
    const share = (t && total > 0 ? `${num((t.unsplitSec / total) * 100, 0)} %` : 'n/a') + noEnd;
    const scope = t?.scope?.length ? t.scope.map((x) => `${x.k} of ${t.unitFiles ?? 'n/a'} for ${x.n} changed`).join('; ') : 'n/a';
    return `<tr><td>#${esc(r.ticket)}</td><td>${num(s?.run?.min)}</td><td>${num(s?.plan?.min)}</td><td>${t?.calls ?? 'n/a'}</td><td>${min(t?.queueSec)}</td>`
      + `<td>${min(t?.runSec)}</td><td>${min(t?.unsplitSec)}</td><td>${share}</td><td>${t?.remote ?? 'n/a'}</td><td>${t?.multiPart ?? 'n/a'}</td>`
      + `<td>${t?.fullRuns ?? 'n/a'}</td><td>${esc(scope)}</td></tr>`;
  }).join('');
  return '<h2>Side A: where the time goes</h2><p>The plan minutes include the owner\'s think time in the planning chat.</p>'
    + '<table><tr><th>Ticket</th><th>Run min</th><th>Plan min</th><th>Test calls</th><th>Queue min</th><th>Test run min</th><th>Unsplit min</th>'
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

/**
 * Gives the HTML page of round `round`: the title with every ticket number and #367, the stop-rule box `rule` (stopRule()),
 * one table per row of `rows` (roundRows()), the side A time table, the failure list and the notes Markdown `notes`.
 */
export function reportHtml({ round, rows, rule, notes = '' }) {
  const title = `A/B test round ${esc(round)}: ${rows.map((r) => `#${esc(r.ticket)}`).join(', ')} (#367)`;
  const box = `<div class="rule ${rule.result.replace(' ', '-')}"><strong>Stop rule: ${esc(rule.result)}</strong>`
    + `<p>${rule.counted} counted tickets; median token ratio ${rule.ratio === null ? 'n/a' : `${num(rule.ratio)}x`}; `
    + `median B behaviour pass rate ${rule.passRate === null ? 'n/a' : `${num(rule.passRate * 100, 0)} %`}; review wins ${rule.reviewWins}</p>`
    + `${rule.why.length ? `<ul>${rule.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`;
  return `<!doctype html>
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
${box}
<p>Side A counts as all hidden tests passed: its result is the merged PR, which passed its own tests at the merge. ≈ marks the estimated cost of the plan session.</p>
<h2>A against B per ticket</h2>
${rows.map(ticketTable).join('\n')}
${timeTable(rows)}
${failureList(rows)}
<h2>Notes</h2>
${notesHtml(notes)}
</body></html>
`;
}

/** Writes `<root>/report/round-<round>.html` from the metrics below `root` and the notes text `notes`; gives its path. */
export function writeReport({ root, round, notes = '', tickets = roundTickets(round) }) {
  const rows = roundRows({ root, round, tickets });
  const file = path.join(root, 'report', `round-${round}.html`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, reportHtml({ round, rows, rule: stopRule(rows), notes }));
  return file;
}
