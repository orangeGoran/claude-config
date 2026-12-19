// report2.mjs — the HTML page of A/B experiment 2: per ticket side A against the variants B and C1 to C4 (tokens per stage
// and provider, the judge v2 scores, the judge v3 acceptance scores and cost, the findings and the fixes), the success rule,
// the winner and the dual-review answer.
// Guide: docs/ab-test.md, "The report v2".

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defaultJudgeRun } from './judge.mjs';
import { RULE, esc, median, notesHtml, page, planningOf, roundTickets } from './report.mjs';
import { targetDir } from './sandbox.mjs';
import { targetOf } from './targets.mjs';
import { FIX_VARIANTS, VARIANTS } from './variants.mjs';
import { checkText } from './checks.mjs';

/** The columns of the experiment 2 tables: side A and the 5 variants. */
export const EXP2_COLUMNS = Object.freeze(['A', 'B', ...FIX_VARIANTS]);

/** The numbers of the success rule (docs/ab-test.md, "The report v2"). The ticket minimum is RULE.minTickets of report.mjs. */
export const RULE2 = Object.freeze({ minRatio: 3, newTolerance: 0.05, minNewRate: 0.9, minDualTickets: 3 });

/** The variant pairs of the dual-review answer: one reviewer, then two reviewers on the same snapshot. */
const PAIRS = Object.freeze([['C1', 'C3'], ['C2', 'C4']]);

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
const add = (x, y) => (finite(x) && finite(y) ? x + y : null);
const sumAll = (vals) => vals.reduce((s, v) => add(s, v), 0);

/** The run numbers of `side` below `<dir>/runs`, newest first. */
const runNumbers = (dir, side) => list(path.join(dir, 'runs')).map((n) => n.match(new RegExp(`^${side}-(\\d+)$`))).filter(Boolean)
  .map((m) => Number(m[1])).sort((a, b) => b - a);

/** The newest run of `side` with the status `done` and a result commit: `{ name, m }`, or null. */
function newestDone(dir, side) {
  for (const n of runNumbers(dir, side)) {
    const m = readJson(path.join(dir, 'runs', `${side}-${n}`, 'metrics.json'));
    if (m?.status === 'done' && m.resultCommit) return { name: `${side}-${n}`, m };
  }
  return null;
}

/**
 * The stage folders of `<dir>/<sub>` with a `metrics.json`: `{ done: { <folder>: m }, tries: [{ name, m }] }`. A `.try-<k>`
 * folder and a folder that did not end `done` (not renamed yet) are tries.
 */
function stageFolders(dir, sub) {
  const done = {}, tries = [];
  for (const f of list(path.join(dir, sub))) {
    const m = readJson(path.join(dir, sub, f, 'metrics.json'));
    if (!m) continue;
    if (/\.try-\d+$/.test(f) || m.status !== 'done') tries.push({ name: `${sub}/${f}`, m });
    else done[`${sub}/${f}`] = m;
  }
  return { done, tries };
}

/** The variants that a lost try belongs to: a fix run or a recheck to its variant, a Codex run to C2 and C4, a review to the variants of its snapshot and reviewer. */
function triesOwners(name) {
  const fix = name.match(/^(?:rechecks\/)?(c[1-4])-\d+/);
  if (fix) return [fix[1].toUpperCase()];
  if (/^x-\d+$/.test(name)) return FIX_VARIANTS.filter((v) => VARIANTS[v].impl === 'codex');
  const rev = name.match(/^reviews\/([bx])-\d+-(claude|codex)(?:\.try-\d+)?$/);
  if (rev) return FIX_VARIANTS.filter((v) => VARIANTS[v].impl === (rev[1] === 'b' ? 'claude' : 'codex') && VARIANTS[v].reviewers.includes(rev[2]));
  return [];
}

/**
 * Reads one ticket sandbox `dir` into the experiment 2 row: `a` (runs/a-1), `snaps` (`claude`: the B run of
 * defaultJudgeRun(), `codex`: the newest done `x-<n>`; each `{ name, m }` or null), `reviews` (`{ <folder>: m }` of the done
 * review folders), per fix variant `fixes[V]` (the newest done fix run `{ name, m }` or null), `fixSnaps[V]` (the run that
 * the fix names in `snapshot`, `{ name, m }` or null; snapOf() checks its commit) and `rechecks[V]` (the
 * rechecks of that fix run, `[{ name, m }]`), `lost` (the tries that did not end `done`: `[{ name, m, owners }]`) and `v3`
 * (`{ kept, cost }`: `judge/v3/kept.json` and `judge/v3/cost.json` of judge v3, each null when missing).
 */
export function exp2Row({ dir, ticket, pr, slug }) {
  const a = readJson(path.join(dir, 'runs', 'a-1', 'metrics.json'));
  const bk = defaultJudgeRun(dir);
  const bm = bk ? readJson(path.join(dir, 'runs', `b-${bk}`, 'metrics.json')) : null;
  const snaps = { claude: bm ? { name: `b-${bk}`, m: bm } : null, codex: newestDone(dir, 'x') };
  const rv = stageFolders(dir, 'reviews'), rc = stageFolders(dir, 'rechecks');
  const fixes = {}, rechecks = {}, fixSnaps = {};
  const lost = [...rv.tries, ...rc.tries];
  for (const v of FIX_VARIANTS) {
    const side = v.toLowerCase();
    fixes[v] = newestDone(dir, side);
    const sn = fixes[v]?.m?.snapshot;
    const sm = typeof sn === 'string' && /^[bx]-\d+$/.test(sn) ? readJson(path.join(dir, 'runs', sn, 'metrics.json')) : null;
    fixSnaps[v] = sm ? { name: sn, m: sm } : null;
    rechecks[v] = fixes[v] ? Object.entries(rc.done).filter(([name]) => name.startsWith(`rechecks/${fixes[v].name}-`)).map(([name, m]) => ({ name, m })) : [];
    for (const n of runNumbers(dir, side)) {
      const m = readJson(path.join(dir, 'runs', `${side}-${n}`, 'metrics.json'));
      if (m && m.status !== 'done') lost.push({ name: `${side}-${n}`, m });
    }
  }
  for (const n of runNumbers(dir, 'x')) {
    const m = readJson(path.join(dir, 'runs', `x-${n}`, 'metrics.json'));
    if (m && m.status !== 'done') lost.push({ name: `x-${n}`, m });
  }
  for (const l of lost) l.owners = triesOwners(l.name);
  const v3 = { kept: readJson(path.join(dir, 'judge', 'v3', 'kept.json')), cost: readJson(path.join(dir, 'judge', 'v3', 'cost.json')) };
  return { ticket, pr, slug, a, snaps, fixSnaps, reviews: rv.done, fixes, rechecks, lost, v3, notRun: !a && !bm };
}

/** Gives the experiment 2 rows of the tickets `tickets` (default: round 1 of `tickets.json`) below the harness root `root`. */
export function exp2Rows({ root, tickets = roundTickets(1) }) {
  return tickets.map(({ ticket, pr, slug }) => exp2Row({ dir: path.join(root, String(ticket)), ticket, pr, slug }));
}

/**
 * The usage of one stage `metrics.json`: `{ claude, codex, cost, min }`. A Codex stage has 0 Claude tokens and cost; a Claude
 * stage has 0 Codex tokens unless it measured some. A field that the stage did not measure is null.
 */
function stageUsage(m) {
  if (!m) return { claude: null, codex: null, cost: null, min: null };
  const codexStage = m.engine === 'codex';
  return {
    claude: codexStage ? 0 : finite(m.claude?.total) ? m.claude.total : null,
    codex: finite(m.codex?.total) ? m.codex.total : codexStage ? null : 0,
    cost: codexStage ? 0 : finite(m.claude?.cost) ? m.claude.cost : null,
    min: finite(m.activeMin) ? m.activeMin : null,
  };
}

const ZERO = Object.freeze({ claude: 0, codex: 0, cost: 0, min: 0 });
const addUsage = (x, y) => ({ claude: add(x.claude, y.claude), codex: add(x.codex, y.codex), cost: add(x.cost, y.cost), min: add(x.min, y.min) });

/**
 * The snapshot `{ name, m }` of fix variant `v` of `row`: the run that its fix run names in `snapshot`, only when its
 * `resultCommit` is the fix's `snapshotCommit`; with no fix run, the newest snapshot of its engine. A fix made from another
 * snapshot or commit gives null (its tokens are then not measured and the ticket does not count).
 */
export function snapOf(row, v) {
  const fix = row.fixes?.[v]?.m;
  const newest = row.snaps?.[VARIANTS[v].impl] ?? null;
  if (!fix?.snapshot) return newest;
  const own = fix.snapshot === newest?.name ? newest : row.fixSnaps?.[v] ?? null;
  return own && own.name === fix.snapshot && (!fix.snapshotCommit || own.m?.resultCommit === fix.snapshotCommit) ? own : null;
}

/** The review folders of variant `v` of `row`: the `reviews` of its fix run, else the folders of its snapshot and reviewers. */
function reviewNamesOf(row, v) {
  const fix = row.fixes?.[v]?.m;
  if (Array.isArray(fix?.reviews)) return fix.reviews;
  const snap = row.snaps?.[VARIANTS[v].impl];
  return snap ? VARIANTS[v].reviewers.map((eng) => `reviews/${snap.name}-${eng}`) : [];
}

/** Gives the result metrics of `variant` of `row`: A `a-1`, B the Claude snapshot, C1 to C4 the newest done fix run; or null. */
export function resultOf(row, variant) {
  if (variant === 'A') return row.a ?? null;
  if (variant === 'B') return row.snaps?.claude?.m ?? null;
  return row.fixes?.[variant]?.m ?? null;
}

/** Gives every stage `metrics.json` of `variant` of `row` (snapshot, reviews, fix, rechecks; missing ones left out). */
function stageMetricsOf(row, variant) {
  if (variant === 'A') return row.a ? [row.a] : [];
  if (variant === 'B') return row.snaps?.claude ? [row.snaps.claude.m] : [];
  return [snapOf(row, variant)?.m, ...reviewNamesOf(row, variant).map((n) => row.reviews?.[n]), row.fixes?.[variant]?.m,
    ...(row.rechecks?.[variant] ?? []).map((r) => r.m)].filter(Boolean);
}

/**
 * Gives the tokens of `variant` of `row`: `{ claude, codex, tokens, cost, min, stages, shared, lost }`. A: its own totals
 * (they hold its planning, as plan 1's report reads them), `stages` null. B to C4: the sum of the stages `planning`
 * (planningOf(row), added once), `impl` (the snapshot), `review`, `fix` and `recheck`, each `{ claude, codex, cost, min }`; a
 * missing stage or a null field makes that total null (the recheck stage needs one done recheck per reviewer of the variant;
 * A needs a measured Codex total with no unmeasured session; an unmeasured Codex session of the planning makes the planning
 * Codex total null for B to C4). `shared` names the review folders that another variant also uses
 * (counted in full for each). `lost` is the usage sum of the tries of the variant that did not end `done` (not in the total).
 */
export function variantTokens(row, variant) {
  const lostOf = (row.lost ?? []).filter((l) => l.owners?.includes(variant)).map((l) => stageUsage(l.m)).reduce(addUsage, ZERO);
  if (variant === 'A') {
    const a = row.a;
    const claude = finite(a?.claude?.total) ? a.claude.total : null;
    // an unmeasured Codex session of A leaves its total unknown (plan 1's rule: the ticket does not count)
    const codex = finite(a?.codex?.total) && !(a.codex.unmeasured > 0) ? a.codex.total : null;
    return { claude, codex, tokens: add(claude, codex), cost: finite(a?.claude?.cost) ? a.claude.cost : null,
      min: finite(a?.activeMin) ? a.activeMin : null, stages: null, shared: [], lost: lostOf };
  }
  const p = planningOf(row);
  // an unmeasured Codex session of the planning leaves the planning Codex total unknown (the rule of A above)
  const planCodex = row.a?.split?.plan?.codex?.unmeasured > 0 ? null : p.codex;
  const planning = { claude: p.claude, codex: planCodex, cost: p.cost, min: p.activeMin };
  const impl = stageUsage(variant === 'B' ? row.snaps?.claude?.m : snapOf(row, variant)?.m);
  const stages = { planning, impl, review: ZERO, fix: ZERO, recheck: ZERO };
  const shared = [];
  if (variant !== 'B') {
    const names = reviewNamesOf(row, variant);
    stages.review = names.length ? names.map((n) => stageUsage(row.reviews?.[n])).reduce(addUsage, ZERO) : stageUsage(null);
    stages.fix = stageUsage(row.fixes?.[variant]?.m);
    // one done recheck per reviewer of the variant; a missing one makes the recheck stage unknown
    const fixName = row.fixes?.[variant]?.name;
    const rc = row.rechecks?.[variant] ?? [];
    stages.recheck = fixName
      ? VARIANTS[variant].reviewers.map((eng) => stageUsage(rc.find((r) => r.name === `rechecks/${fixName}-${eng}`)?.m)).reduce(addUsage, ZERO)
      : stageUsage(null);
    for (const n of names) if (FIX_VARIANTS.some((o) => o !== variant && reviewNamesOf(row, o).includes(n))) shared.push(n);
  }
  const t = Object.values(stages).reduce(addUsage, ZERO);
  return { ...t, tokens: add(t.claude, t.codex), stages, shared, lost: lostOf };
}

const rate = (h) => (h && finite(h.pass) && finite(h.fail) && h.pass + h.fail > 0 ? h.pass / (h.pass + h.fail) : null);
const confirmedSum = (q) => ['high', 'medium', 'low', 'test'].reduce((s, k) => s + (finite(q?.confirmed?.[k]) ? q.confirmed[k] : 0), 0);

/** The judge v3 suites. */
const V3_SUITES = Object.freeze(['claude', 'codex']);

/** Gives the judge v3 result (`quality3`) of `variant` of `row`, or null. */
const q3Of = (row, variant) => resultOf(row, variant)?.quality3 ?? null;

/** True when the `quality3` of `variant` was made with another kept set than the current `judge/v3/kept.json`. */
const v3Stale = (row, variant) => {
  const q = q3Of(row, variant);
  return Boolean(q) && q.keptId !== (row.v3?.kept?.keptId ?? null);
};

/** True when suite `suite` (or any suite, with no `suite`) of the ticket has a suspected leak (kept.json or the `quality3` of `variant`). */
const v3Leak = (row, variant, suite = null) => (suite ? [suite] : V3_SUITES)
  .some((s) => Boolean(row.v3?.kept?.suites?.[s]?.leak) || Boolean(q3Of(row, variant)?.suites?.[s]?.leak));

/** True when at least one result of one row has a judge v3 result (`quality3`): the success rule uses the v3 term. */
export const v3Mode = (rows) => rows.some((r) => EXP2_COLUMNS.some((v) => q3Of(r, v)));

/**
 * Gives the judge v3 reasons why the ticket of `row` does not count for `variant`: `no v3 result` (A or the variant has no
 * `quality3`), `v3 stale` (a `keptId` that is not the one of `kept.json`), `v3 unjudged` (an `unjudged` count above 0) and
 * `v3 leak suspected` (a suite with a suspected leak). An empty list means it counts.
 */
function v3NotCounted(row, variant) {
  const out = [];
  const both = ['A', variant];
  if (both.some((v) => !q3Of(row, v))) out.push('no v3 result');
  if (both.some((v) => v3Stale(row, v))) out.push('v3 stale');
  if (both.some((v) => q3Of(row, v)?.unjudged > 0)) out.push('v3 unjudged');
  if (both.some((v) => v3Leak(row, v))) out.push('v3 leak suspected');
  return out;
}

/**
 * Gives the reasons why the ticket of `row` does not count for `variant`; an empty list means it counts. With `v3` true (v3
 * mode of successRule()), the judge v3 reasons of v3NotCounted() are added.
 */
export function notCounted(row, variant, { v3 = false } = {}) {
  const out = [];
  const a = row.a?.quality2, q = resultOf(row, variant)?.quality2;
  if (!a) out.push('no judge v2 result of A');
  if (!q) out.push(`no judge v2 result of ${variant}`);
  if (!finite(variantTokens(row, 'A').tokens)) out.push('A tokens not measured');
  if (!finite(variantTokens(row, variant).tokens)) out.push(`${variant} tokens not measured`);
  if ((a && !(a.requirements?.total > 0)) || (q && !(q.requirements?.total > 0))) out.push('empty requirement list');
  // a score made against another requirement list (the list was made again) is not comparable
  else if (a && q && a.requirements.listId !== q.requirements.listId) out.push('different requirement lists');
  if ((a && a.hidden?.unjudged !== 0) || (q && q.hidden?.unjudged !== 0)) out.push('unjudged hidden test file');
  if (stageMetricsOf(row, variant).some((m) => m.leak?.suspect)) out.push('suspected leak');
  if (v3) out.push(...v3NotCounted(row, variant));
  return out;
}

/** The numbers of one counted ticket of `variant`. */
function scoresOf(row, variant) {
  const a = row.a.quality2, q = resultOf(row, variant).quality2;
  const at = variantTokens(row, 'A').tokens, vt = variantTokens(row, variant).tokens;
  return {
    ticket: row.ticket, ratio: vt > 0 ? at / vt : null, tokens: vt,
    coverage: q.requirements.coverage, coverageA: a.requirements.coverage,
    high: q.confirmed?.high ?? 0, highA: a.confirmed?.high ?? 0,
    newRate: rate(q.hidden?.new), newRateA: rate(a.hidden?.new),
    existingRate: rate(q.hidden?.existing), existingRateA: rate(a.hidden?.existing),
    v3Rate: finiteOrNull(q3Of(row, variant)?.rate), v3RateA: finiteOrNull(q3Of(row, 'A')?.rate),
  };
}

const finiteOrNull = (v) => (finite(v) ? v : null);

const med = (scores, key) => median(scores.map((s) => s[key]).filter(finite));
const pct = (v) => (v === null ? 'n/a' : `${Math.round(v * 1000) / 10} %`);

/**
 * Applies the success rule to the rows of exp2Rows(). Per variant (B, C1 to C4) over its counted tickets (notCounted()):
 * pass when the median A ÷ variant tokens is RULE2.minRatio or more, the median coverage is at least A's, the sum of
 * confirmed high defects is not above A's, the median hidden new rate is at least A's minus RULE2.newTolerance and at least
 * RULE2.minNewRate, and the median hidden existing rate is at least A's (a median over no ticket is n/a and does not fail);
 * fewer than RULE.minTickets counted tickets → `not decided`. In v3 mode (v3Mode(): at least one result has `quality3`),
 * a ticket also needs a current, judged and leak-free v3 result of A and the variant (notCounted() with `v3`), and the
 * hidden new term is replaced by the v3 term: the median v3 pass rate of the variant is at least A's (no tolerance) and at
 * least RULE2.minNewRate; a ticket with a null v3 rate on A or the variant is left out of that median only, and a median over
 * no ticket is n/a and fails the term. The winner is the passing variant with the lowest median tokens. Gives
 * `{ result, winner, perVariant, why, v3 }`: `result` the winner, `no winner`, or `not decided` when no variant has a result.
 */
export function successRule(rows) {
  const perVariant = {};
  const v3 = v3Mode(rows);
  for (const v of EXP2_COLUMNS.slice(1)) {
    const skipped = [], notes = [];
    const counted = [];
    for (const r of rows) {
      const why = notCounted(r, v, { v3 });
      if (why.length) skipped.push(`#${r.ticket}: ${why.join(', ')}`);
      else counted.push(r);
    }
    const scores = counted.map((r) => scoresOf(r, v));
    for (const s of scores) {
      if (s.newRate === null || s.newRateA === null) notes.push(`#${s.ticket}: no hidden new test, left out of that median`);
      if (s.existingRate === null || s.existingRateA === null) notes.push(`#${s.ticket}: no hidden existing test, left out of that median`);
      if (v3 && (s.v3Rate === null || s.v3RateA === null)) notes.push(`#${s.ticket}: no kept v3 test, left out of the v3 median`);
    }
    // the v3 medians use only the tickets with a v3 rate on both A and the variant
    const v3Scores = scores.filter((s) => s.v3Rate !== null && s.v3RateA !== null);
    const out = {
      counted: counted.length, ratio: med(scores, 'ratio'), medianTokens: med(scores, 'tokens'),
      coverage: med(scores, 'coverage'), coverageA: med(scores, 'coverageA'),
      high: scores.reduce((n, s) => n + s.high, 0), highA: scores.reduce((n, s) => n + s.highA, 0),
      newRate: med(scores, 'newRate'), newRateA: med(scores, 'newRateA'),
      existingRate: med(scores, 'existingRate'), existingRateA: med(scores, 'existingRateA'),
      v3Rate: v3 ? med(v3Scores, 'v3Rate') : null, v3RateA: v3 ? med(v3Scores, 'v3RateA') : null,
      skipped, notes, why: [],
    };
    if (counted.length < RULE.minTickets) {
      out.result = 'not decided';
      out.why.push(`${counted.length} of ${RULE.minTickets} tickets count`);
    } else {
      const why = out.why;
      if (!(out.ratio >= RULE2.minRatio)) why.push(`token ratio ${out.ratio === null ? 'n/a' : out.ratio.toFixed(1)} is below ${RULE2.minRatio}`);
      if (out.coverage !== null && out.coverageA !== null && out.coverage < out.coverageA) why.push(`coverage ${pct(out.coverage)} is below A's ${pct(out.coverageA)}`);
      if (out.high > out.highA) why.push(`${out.high} confirmed high defects, A has ${out.highA}`);
      if (v3) {
        if (out.v3Rate === null || out.v3RateA === null) why.push('v3 rate n/a: no counted ticket has kept v3 tests');
        else {
          if (out.v3Rate < out.v3RateA - 1e-9) why.push(`v3 rate ${pct(out.v3Rate)} is below A's ${pct(out.v3RateA)}`);
          if (out.v3Rate < RULE2.minNewRate - 1e-9) why.push(`v3 rate ${pct(out.v3Rate)} is below ${RULE2.minNewRate * 100} %`);
        }
      } else if (out.newRate !== null) {
        if (out.newRateA !== null && out.newRate < out.newRateA - RULE2.newTolerance - 1e-9) why.push(`hidden new rate ${pct(out.newRate)} is more than ${RULE2.newTolerance * 100} points below A's ${pct(out.newRateA)}`);
        if (out.newRate < RULE2.minNewRate) why.push(`hidden new rate ${pct(out.newRate)} is below ${RULE2.minNewRate * 100} %`);
      }
      if (out.existingRate !== null && out.existingRateA !== null && out.existingRate < out.existingRateA) why.push(`hidden existing rate ${pct(out.existingRate)} is below A's ${pct(out.existingRateA)}`);
      out.result = why.length ? 'fail' : 'pass';
    }
    perVariant[v] = out;
  }
  const passing = Object.entries(perVariant).filter(([, p]) => p.result === 'pass').sort(([, x], [, y]) => x.medianTokens - y.medianTokens);
  if (passing.length) return { result: passing[0][0], winner: passing[0][0], perVariant, why: [], v3 };
  const all = Object.values(perVariant);
  const why = Object.entries(perVariant).flatMap(([v, p]) => p.why.map((w) => `${v}: ${w}`));
  return { result: all.every((p) => p.result === 'not decided') ? 'not decided' : 'no winner', winner: null, perVariant, why, v3 };
}

/**
 * Gives the dual-review answer of the rows of exp2Rows(): the second reviewer adds value on a ticket when C3 has fewer
 * confirmed defects or a higher coverage than C1, or C4 than C2 (only pairs where both variants count). Order: `not
 * decided` with fewer than RULE2.minDualTickets comparable tickets; `not needed` with value on none; `always` with value on
 * half of them or more; `only for complex changes` when every value ticket has an A diff (added plus deleted lines) above
 * the median of the comparable tickets; else `not needed`. Gives `{ answer, perTicket, extraTokens, extraCost }`
 * (`extraTokens` and `extraCost`: per pair `C3 − C1` and `C4 − C2` the sum over its comparable tickets; null with none, or when one ticket has a value that is not measured).
 */
export function dualAnswer(rows) {
  const perTicket = [];
  const extraTokens = {}, extraCost = {}, counted = {};
  // the sums start at 0; a null (not measured) stays null for the next tickets
  for (const [one, two] of PAIRS) { extraTokens[`${two} − ${one}`] = 0; extraCost[`${two} − ${one}`] = 0; counted[`${two} − ${one}`] = 0; }
  for (const r of rows) {
    const pairs = [];
    for (const [one, two] of PAIRS) {
      if (notCounted(r, one).length || notCounted(r, two).length) continue;
      const q1 = resultOf(r, one).quality2, q2 = resultOf(r, two).quality2;
      const value = confirmedSum(q2) < confirmedSum(q1) || q2.requirements.coverage > q1.requirements.coverage;
      pairs.push({ pair: `${two} − ${one}`, value });
      const t1 = variantTokens(r, one), t2 = variantTokens(r, two), key = `${two} − ${one}`;
      counted[key] += 1;
      extraTokens[key] = add(extraTokens[key], t2.tokens - t1.tokens);
      extraCost[key] = add(extraCost[key], add(t2.cost, t1.cost === null ? null : -t1.cost));
    }
    if (!pairs.length) continue;
    const d = r.a?.diff;
    perTicket.push({ ticket: r.ticket, pairs, value: pairs.some((p) => p.value), size: finite(d?.added) && finite(d?.deleted) ? d.added + d.deleted : null });
  }
  const valueTickets = perTicket.filter((t) => t.value);
  let answer;
  if (perTicket.length < RULE2.minDualTickets) answer = 'not decided';
  else if (!valueTickets.length) answer = 'not needed';
  else if (valueTickets.length * 2 >= perTicket.length) answer = 'always';
  else {
    const mid = median(perTicket.map((t) => t.size).filter(finite));
    answer = mid !== null && valueTickets.every((t) => finite(t.size) && t.size > mid) ? 'only for complex changes' : 'not needed';
  }
  for (const key of Object.keys(counted)) if (!counted[key]) { extraTokens[key] = null; extraCost[key] = null; }
  return { answer, perTicket, extraTokens, extraCost };
}

const num = (v, d = 1) => (finite(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : 'n/a');
const tok = (n) => (finite(n) ? (Math.abs(n) >= 1e6 ? `${num(n / 1e6)}M` : Math.abs(n) >= 1e3 ? `${num(n / 1e3)}k` : String(n)) : 'n/a');
const usd = (v) => (finite(v) ? `$${num(v, 2)}` : 'n/a');
const usageText = (u) => `claude ${tok(u.claude)}, codex ${tok(u.codex)}`;

function successBox(rule, dual) {
  const items = Object.entries(rule.perVariant).map(([v, p]) => `<li><strong>${esc(v)}: ${esc(p.result)}</strong> — ${p.counted} counted; `
    + `median A ÷ ${esc(v)} ${p.ratio === null ? 'n/a' : `${num(p.ratio)}x`}; coverage ${pct(p.coverage)} (A ${pct(p.coverageA)}); `
    + `confirmed high ${p.high} (A ${p.highA}); hidden new ${pct(p.newRate)} (A ${pct(p.newRateA)}); hidden existing ${pct(p.existingRate)} (A ${pct(p.existingRateA)})`
    + `${rule.v3 ? `; v3 rate ${pct(p.v3Rate)} (A ${pct(p.v3RateA)})` : ''}`
    + `${p.why.length ? `<ul>${p.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}`
    + `${p.skipped.length ? `<ul class="miss">${p.skipped.map((w) => `<li>not counted: ${esc(w)}</li>`).join('')}</ul>` : ''}`
    + `${p.notes.length ? `<ul class="miss">${p.notes.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</li>`).join('');
  const cls = rule.winner ? 'go' : rule.result === 'not decided' ? 'not-decided' : 'stop';
  const extra = Object.keys(dual.extraTokens).map((k) => `${esc(k)}: ${tok(dual.extraTokens[k])} tokens, ${usd(dual.extraCost[k])}`).join('; ');
  return `<div class="rule ${cls}"><strong>Winner: ${esc(rule.result)}</strong>`
    + `${rule.why.length && !rule.winner ? `<ul>${rule.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}<ul>${items}</ul></div>`
    + `<div class="rule"><strong>Second reviewer: ${esc(dual.answer)}</strong><p>${dual.perTicket.length} comparable tickets, `
    + `value on ${dual.perTicket.filter((t) => t.value).length}; extra of the second reviewer: ${extra}</p></div>`;
}

function stagesCell(t) {
  if (!t.stages) return `own totals (planning included): ${usageText(t)}`;
  const parts = Object.entries(t.stages).map(([k, u]) => `${k}: ${usageText(u)}`);
  if (t.shared.length) parts.push(`shared reviews (counted in full): ${t.shared.map(esc).join(', ')}`);
  return parts.join('<br>');
}

function findingsCell(row, v) {
  const merged = row.fixes?.[v]?.m?.merged;
  if (v === 'A' || v === 'B') return '—';
  if (!Array.isArray(merged)) return 'n/a';
  const parts = VARIANTS[v].reviewers.map((eng) => `${eng} ${merged.filter((f) => f.by?.length === 1 && f.by[0] === eng).length} unique`);
  if (VARIANTS[v].reviewers.length > 1) parts.push(`both ${merged.filter((f) => f.by?.length > 1).length}`);
  return parts.join(', ');
}

const fixedCount = (m) => Object.values(m?.recheck ?? {}).filter((x) => x?.fixed).length;

function perFixedCell(row, v) {
  if (v === 'A' || v === 'B') return '—';
  const t = variantTokens(row, v);
  const n = fixedCount(row.fixes?.[v]?.m);
  const sum = sumAll([t.stages.review, t.stages.fix, t.stages.recheck].map((u) => add(u.claude, u.codex)));
  return n > 0 && finite(sum) ? tok(sum / n) : 'n/a';
}

function exp2Table(row) {
  const head = `<h3>#${esc(row.ticket)} (PR #${esc(row.pr)}) <small>${esc(row.slug)}</small></h3>`;
  if (row.notRun) return `${head}<p class="miss">not run</p>`;
  const tokens = Object.fromEntries(EXP2_COLUMNS.map((v) => [v, variantTokens(row, v)]));
  const q = (v) => resultOf(row, v)?.quality2;
  const cell = (fn) => EXP2_COLUMNS.map((v) => `<td>${fn(v)}</td>`).join('');
  const h = (x) => (x ? `${x.pass} of ${x.pass + x.fail}` : 'n/a');
  const rows = [
    ['Total tokens', cell((v) => `${tok(tokens[v].tokens)} (${usageText(tokens[v])})`)],
    ['A ÷ variant', cell((v) => (v === 'A' ? '—' : finite(tokens.A.tokens) && tokens[v].tokens > 0 ? `${num(tokens.A.tokens / tokens[v].tokens)}x` : 'n/a'))],
    ['Claude cost', cell((v) => usd(tokens[v].cost))],
    ['Active minutes', cell((v) => num(tokens[v].min))],
    ['Stage tokens', cell((v) => stagesCell(tokens[v]))],
    ['Requirements met', cell((v) => { const r = q(v)?.requirements; return r ? `${r.met} met, ${r.partial} partial, ${r.missing} missing of ${r.total} (${pct(r.coverage)})` : 'not judged'; })],
    ['Confirmed defects', cell((v) => { const c = q(v)?.confirmed; return c ? `high ${c.high}, medium ${c.medium}, low ${c.low}, test ${c.test}` : 'not judged'; })],
    ['Hidden new', cell((v) => h(q(v)?.hidden?.new))],
    ['Hidden existing', cell((v) => h(q(v)?.hidden?.existing))],
    ['Findings', cell((v) => findingsCell(row, v))],
    ['Fixed findings', cell((v) => (v === 'A' || v === 'B' ? '—' : row.fixes?.[v] ? `${fixedCount(row.fixes[v].m)} of ${row.fixes[v].m.merged?.length ?? 0}` : 'n/a'))],
    ['Tokens per fixed finding', cell((v) => perFixedCell(row, v))],
    ['Leak', cell((v) => (v === 'A' ? 'n/a' : stageMetricsOf(row, v).some((m) => m.leak?.suspect) ? 'leak suspected' : 'no leak'))],
    ['Lost tries', cell((v) => {
      const mine = (row.lost ?? []).filter((l) => l.owners?.includes(v));
      return mine.length ? `${mine.map((l) => esc(l.name)).join(', ')}: ${usageText(tokens[v].lost)} (not in the total)` : 'none';
    })],
  ];
  if (EXP2_COLUMNS.some((v) => Array.isArray(resultOf(row, v)?.checks))) rows.push(['Script checks', cell((v) => checksCell(resultOf(row, v)))]);
  if (hasV3(row)) rows.push(...v3Rows(row, cell));
  return `${head}<table><tr><th></th>${EXP2_COLUMNS.map((v) => `<th>${esc(v)}</th>`).join('')}</tr>`
    + `${rows.map(([k, v]) => `<tr><th>${k}</th>${v}</tr>`).join('')}</table>${v3CostLine(row)}`;
}

/**
 * The script checks cell of the result metrics `m`: one line per check (checkText(), escaped), or `not run` when `m` has no
 * `checks`. A check with a first line shows it after `: ` when it failed.
 */
function checksCell(m) {
  if (!Array.isArray(m?.checks)) return 'not run';
  if (!m.checks.length) return 'none';
  return m.checks.map((c) => esc(`${checkText(c)}${Number.isInteger(c.exit) && c.exit !== 0 && c.firstLine ? `: ${c.firstLine}` : ''}`)).join('<br>');
}

/** True when the ticket of `row` has a judge v3 file (`kept.json`, `cost.json`) or a `quality3`. */
const hasV3 = (row) => Boolean(row.v3?.kept || row.v3?.cost || EXP2_COLUMNS.some((v) => q3Of(row, v)));

/** The dropped reasons of the v3 dropped row, in their order. */
const V3_DROP_REASONS = Object.freeze(['bad-test', 'unsure', 'wording only', 'name not in plan', 'unjudged on merge']);

/**
 * The judge v3 rows of the table of `row` (`cell` gives the cells of one row). A result with no `quality3` shows `not
 * judged`; a `quality3` of another kept set shows `v3 stale (run judge3 again)`; a suite with a suspected leak adds `leak
 * suspected`. The dropped tests are the same for every result and are read from `kept.json`. The last row lists the
 * kept tests that fail on each result (v3FailuresCell()), so a reader can look for a bias that stays.
 */
function v3Rows(row, cell) {
  const of = (v, fn) => {
    const q = q3Of(row, v);
    if (!q) return 'not judged';
    if (v3Stale(row, v)) return 'v3 stale (run judge3 again)';
    return fn(q);
  };
  const h = (x) => (x ? `${x.pass} of ${x.pass + x.fail}` : 'n/a');
  const suiteRow = (s) => [`Acceptance v3 (${s} suite)`, cell((v) => of(v, (q) => {
    const x = q.suites?.[s];
    const parts = [x ? h(x) : 'n/a'];
    if (x?.unjudged > 0) parts.push(`unjudged ${x.unjudged}`);
    if (v3Leak(row, v, s)) parts.push('leak suspected');
    return parts.join(', ');
  }))];
  const suites = row.v3?.kept?.suites ?? {};
  const dropped = V3_SUITES.flatMap((s) => suites[s]?.dropped ?? []);
  const reason = (d) => (V3_DROP_REASONS.includes(d.reason) ? d.reason : 'other');
  const dropText = row.v3?.kept
    ? [...V3_DROP_REASONS, 'other'].map((k) => [k, dropped.filter((d) => reason(d) === k).length]).filter(([k, n]) => k !== 'other' || n > 0)
      .map(([k, n]) => `${k === 'bad-test' ? 'bad test' : k} ${n}`).join(', ')
    : 'n/a';
  return [
    suiteRow('claude'),
    suiteRow('codex'),
    ['Acceptance v3 new / regression', cell((v) => of(v, (q) => `new ${h(q.new)}, regression ${h(q.regression)}${q.unknown?.pass + q.unknown?.fail > 0 ? `, unknown ${h(q.unknown)}` : ''}`))],
    ['A defects found by v3', cell((v) => of(v, (q) => String(q.aDefects ?? 0)))],
    ['v3 tests dropped (bad test, unsure, wording only, name not in plan, unjudged on merge)', `<td colspan="${EXP2_COLUMNS.length}">${esc(dropText)}</td>`],
    ['v3 passes on dropped tests', cell((v) => of(v, (q) => `${q.dropped?.pass ?? 0} pass, ${q.dropped?.fail ?? 0} fail (not in the rate)`))],
    ['v3 kept tests that fail', cell((v) => of(v, v3FailuresCell))],
  ];
}

/** The most kept-test fails that one cell of the `v3 kept tests that fail` row lists. */
const V3_FAILURES_SHOWN = 10;

/**
 * The cell of the kept-test fails of one `quality3` `q`: one line per fail, `<suite> <file> › <name>: <line>` (escaped),
 * at most V3_FAILURES_SHOWN, then `and <n> more (metrics.json)`; `none` with no fail.
 */
function v3FailuresCell(q) {
  const list = q.failures ?? [];
  if (!list.length) return 'none';
  const lines = list.slice(0, V3_FAILURES_SHOWN).map((f) => esc(`${f.suite} ${f.file} › ${f.name}: ${f.line}`));
  if (list.length > V3_FAILURES_SHOWN) lines.push(`and ${list.length - V3_FAILURES_SHOWN} more (metrics.json)`);
  return lines.join('<br>');
}

/**
 * The usage text of a judge v3 `cost.json`: `claude 3.1M $2.40, codex 4.2M`; an engine with unmeasured stages adds
 * `(1 stage unmeasured, the total is low)`.
 */
const v3CostText = (c) => {
  const un = (u) => (u > 0 ? ` (${u} ${u === 1 ? 'stage' : 'stages'} unmeasured, the total is low)` : '');
  return `claude ${tok(c?.claude?.total)} ${usd(c?.claude?.cost)}${un(c?.claude?.unmeasured)}, codex ${tok(c?.codex?.total)}${un(c?.codex?.unmeasured)}`;
};

/** The judge v3 cost line below the table of `row`, or '' with no `cost.json`. */
const v3CostLine = (row) => (row.v3?.cost ? `<p>Judge v3 cost: ${v3CostText(row.v3.cost)} (the same for every variant, not in the totals)</p>` : '');

/**
 * The judge v3 cost over the rows that have a `cost.json`: `{ tickets, claude: { total, cost, unmeasured }, codex: { total,
 * unmeasured } }`, or null with none.
 */
function v3CostTotal(rows) {
  const costs = rows.map((r) => r.v3?.cost).filter(Boolean);
  if (!costs.length) return null;
  const unmeasured = (e) => costs.reduce((n, c) => n + (Number(c[e]?.unmeasured) || 0), 0);
  return {
    tickets: costs.length,
    claude: { total: sumAll(costs.map((c) => c.claude?.total)), cost: sumAll(costs.map((c) => c.claude?.cost)), unmeasured: unmeasured('claude') },
    codex: { total: sumAll(costs.map((c) => c.codex?.total)), unmeasured: unmeasured('codex') },
  };
}

/**
 * Gives the HTML page of experiment 2: the title `A/B experiment 2: <tickets> (#382)`, the success box per variant with the
 * winner (`rule`, successRule()) and the dual-review answer (`dual`, dualAnswer()), one table per row of `rows`
 * (exp2Rows()) and the notes Markdown `notes`. It shows ticket numbers, variant and folder names, never a home path.
 */
export function exp2Html({ rows, rule, dual, notes = '' }) {
  const title = `A/B experiment 2: ${rows.map((r) => `#${esc(r.ticket)}`).join(', ')} (#382)`;
  const v3Total = v3CostTotal(rows);
  const v3Line = v3Total ? `\n<p>Judge v3 cost over ${v3Total.tickets} tickets: ${v3CostText(v3Total)} (the same for every variant, not in the totals)</p>` : '';
  return page(title, `${successBox(rule, dual)}${v3Line}
<p>The total tokens are Claude plus Codex. Each variant gets the planning of side A added once; side A keeps its own totals. A review that two variants use counts in full for each. Lost tries are listed but not added to the total.</p>
<h2>A against the variants per ticket</h2>
${rows.map(exp2Table).join('\n')}
<h2>Notes</h2>
${notesHtml(notes)}`);
}

/** Writes `<root>/report/exp-2.html` for the tickets `tickets` (default: round 1) and the notes text `notes`; gives its path. */
export function writeExp2Report({ root, notes = '', tickets = roundTickets(1) }) {
  const rows = exp2Rows({ root, tickets });
  const file = path.join(root, 'report', 'exp-2.html');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, exp2Html({ rows, rule: successRule(rows), dual: dualAnswer(rows), notes }));
  return file;
}

/** The columns of the experiment 2 page of the targets: side A, B and the two-reviewer variants. */
export const TARGET_EXP2_COLUMNS = Object.freeze(['A', 'B', 'C3', 'C4']);

/**
 * Gives the experiment 2 rows of the target keys `keys` of the targets file of `root`: `{ <key>: rows }`, one exp2Row() per
 * `tickets` item of targetOf(), read from `targetDir(root, key, pr)` (ticket = the PR number). An unknown key throws
 * (targetOf()). Example: `{ pr: 1220, slug }` of `web` → `<root>/web/1220/`.
 */
export function targetExp2Rows({ root, keys }) {
  const byKey = {};
  for (const key of keys) {
    byKey[key] = targetOf(root, key).tickets.map(({ pr, slug }) => exp2Row({ dir: targetDir(root, key, pr), ticket: pr, pr, slug }));
  }
  return byKey;
}

/**
 * Gives the reasons why the ticket of `row` does not count for column `v` of the target page; an empty list means it
 * counts. A target ticket has no judge v2 and no winner, so only the column itself is checked: `not run`, the Claude or
 * Codex tokens not measured, a suspected leak of a stage, and the judge v3 reasons of the result (`no v3 result`, `v3 stale`,
 * `v3 unjudged`, `v3 leak suspected`).
 */
function targetNotCounted(row, v) {
  if (row.notRun) return ['not run'];
  const out = [];
  const t = variantTokens(row, v);
  if (!finite(t.claude)) out.push('Claude tokens not measured');
  if (!finite(t.codex)) out.push('Codex tokens not measured');
  if (stageMetricsOf(row, v).some((m) => m.leak?.suspect)) out.push('suspected leak');
  const q = q3Of(row, v);
  if (!q) out.push('no v3 result');
  else {
    if (v3Stale(row, v)) out.push('v3 stale');
    if (q.unjudged > 0) out.push('v3 unjudged');
    if (v3Leak(row, v)) out.push('v3 leak suspected');
  }
  return out;
}

/** The v3 rate text of a `quality3` `q`: per suite and both, for example `claude 90 %, codex 80 %, both 85 %`. */
const v3RateText = (q) => `${V3_SUITES.map((s) => `${s} ${pct(rate(q.suites?.[s]))}`).join(', ')}, both ${pct(finiteOrNull(q.rate))}`;

/** The cell of column `v` of the ticket `row`: the tokens, the active minutes and the v3 rates, then the not-counted reasons. */
function targetCell(row, v) {
  if (row.notRun) return '<span class="miss">not run</span>';
  const t = variantTokens(row, v);
  const q = q3Of(row, v);
  const parts = [`Claude ${tok(t.claude)}`, `Codex ${tok(t.codex)}`, `${num(t.min)} min`, q ? `v3 ${v3RateText(q)}` : 'v3 not judged'];
  const m = resultOf(row, v);
  if (Array.isArray(m?.checks)) parts.push(`checks: ${checksCell(m)}`);
  const why = targetNotCounted(row, v);
  if (why.length) parts.push(`<span class="miss">not counted: ${why.map(esc).join(', ')}</span>`);
  return parts.join('<br>');
}

/**
 * The summary of the counted tickets of `rows` per column: `{ <column>: { counted, claude, codex, min, v3Rate, claudeSum,
 * codexSum } }`, the medians and sums over the tickets that targetNotCounted() counts (a median over no ticket is null).
 */
function targetSummary(rows) {
  const out = {};
  for (const v of TARGET_EXP2_COLUMNS) {
    const counted = rows.filter((r) => !targetNotCounted(r, v).length);
    const ts = counted.map((r) => variantTokens(r, v));
    const vals = (key) => ts.map((t) => t[key]).filter(finite);
    out[v] = {
      counted: counted.length, claude: median(vals('claude')), codex: median(vals('codex')), min: median(vals('min')),
      v3Rate: median(counted.map((r) => q3Of(r, v)?.rate).filter(finite)),
      claudeSum: vals('claude').reduce((s, x) => s + x, 0), codexSum: vals('codex').reduce((s, x) => s + x, 0),
    };
  }
  return out;
}

/** The summary table of `rows` (targetSummary()) with the heading `title`. */
function targetSummaryTable(title, rows) {
  const s = targetSummary(rows);
  const line = (label, fn) => `<tr><th>${label}</th>${TARGET_EXP2_COLUMNS.map((v) => `<td>${fn(s[v])}</td>`).join('')}</tr>`;
  return `<h3>${esc(title)}</h3><table><tr><th></th>${TARGET_EXP2_COLUMNS.map((v) => `<th>${esc(v)}</th>`).join('')}</tr>`
    + line('Counted tickets', (x) => String(x.counted))
    + line('Median Claude tokens', (x) => tok(x.claude))
    + line('Median Codex tokens', (x) => tok(x.codex))
    + line('Median active minutes', (x) => num(x.min))
    + line('Median v3 rate', (x) => pct(x.v3Rate))
    + line('Sum of Claude tokens', (x) => tok(x.claudeSum))
    + line('Sum of Codex tokens', (x) => tok(x.codexSum))
    + '</table>';
}

/** The judge v3 cost of one `cost.json` `c` in tokens only (the target page shows no money value). */
const v3CostTokens = (c) => {
  const un = (u) => (u > 0 ? ` (${u} ${u === 1 ? 'stage' : 'stages'} unmeasured, the total is low)` : '');
  return `claude ${tok(c?.claude?.total)}${un(c?.claude?.unmeasured)}, codex ${tok(c?.codex?.total)}${un(c?.codex?.unmeasured)}`;
};

/** The judge v3 cost list of `rows`: one line per ticket with a `cost.json`, then the sum; '' with none. */
function targetCostList(rows) {
  const total = v3CostTotal(rows);
  if (!total) return '<p>Judge v3 cost: no cost.json yet.</p>';
  const items = rows.filter((r) => r.v3?.cost).map((r) => `<li>PR #${esc(r.pr)}: ${v3CostTokens(r.v3.cost)}</li>`).join('');
  return `<p>Judge v3 cost (the same for every column, not in the totals):</p><ul>${items}<li><strong>Sum over ${total.tickets} tickets: ${v3CostTokens(total)}</strong></li></ul>`;
}

/**
 * Gives the HTML page of experiment 2 on the targets: the title `A/B experiment 2 on the targets: <keys> (#403)`, one
 * `<section>` per key of `keys` (rows from `byKey`, targetExp2Rows()) with one table (a row per ticket, the columns
 * TARGET_EXP2_COLUMNS, per cell the Claude tokens, the Codex tokens, the active minutes, the v3 rate per suite and both,
 * the script checks of the result when it has them, and the not-counted reasons), the summary of that key and the judge v3 cost per ticket and its sum in tokens; then the
 * summary over all keys and the notes Markdown `notes`. It shows no money value, no winner and no root path.
 */
export function targetsExp2Html({ keys, byKey, notes = '' }) {
  const title = `A/B experiment 2 on the targets: ${keys.map(esc).join(', ')} (#403)`;
  const head = `<tr><th>Ticket</th>${TARGET_EXP2_COLUMNS.map((v) => `<th>${esc(v)}</th>`).join('')}</tr>`;
  const sections = keys.map((k) => {
    const rows = byKey[k] ?? [];
    const body = rows.map((r) => `<tr><th>PR #${esc(r.pr)} <small>${esc(r.slug)}</small></th>`
      + `${TARGET_EXP2_COLUMNS.map((v) => `<td>${targetCell(r, v)}</td>`).join('')}</tr>`).join('');
    return `<section id="target-${esc(k)}"><h2>${esc(k)}</h2>
<table>${head}${body}</table>
${targetSummaryTable(`Summary of ${k}`, rows)}
${targetCostList(rows)}
</section>`;
  }).join('\n');
  const all = keys.flatMap((k) => byKey[k] ?? []);
  return page(title, `<p>The tokens of B, C3 and C4 hold the planning of side A once. A ticket counts in a column only with measured tokens, no suspected leak and a current, judged, leak-free judge v3 result.</p>
${sections}
<h2>All targets</h2>
${targetSummaryTable('Summary of all targets', all)}
${targetCostList(all)}
<h2>Notes</h2>
${notesHtml(notes)}`);
}

/** Writes `<root>/report/exp2-targets.html` for the target keys `keys` of the targets file of `root` and the notes `notes`; gives its path. */
export function writeTargetsExp2Report({ root, keys, notes = '' }) {
  const byKey = targetExp2Rows({ root, keys });
  const file = path.join(root, 'report', 'exp2-targets.html');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, targetsExp2Html({ keys, byKey, notes }));
  return file;
}
