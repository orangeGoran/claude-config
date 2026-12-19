// Tests of report2.mjs: the tokens per variant, the success rule, the dual-review answer, the lost tries and the page.
// Made-up data only (tickets 9001 to 9006, "Ana Example").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  dualAnswer, exp2Html, exp2Rows, notCounted, snapOf, successRule, targetExp2Rows, targetsExp2Html, variantTokens, writeExp2Report,
  writeTargetsExp2Report,
} from '../report2.mjs';
import { folder, writeTargets } from './ab-helpers.mjs';

const K = 1000;

/** A judge v2 result: coverage `cov` of 4 requirements, `high` confirmed high defects, the hidden new and existing counts. */
const q2 = ({ cov = 1, high = 0, medium = 0, newH = { pass: 10, fail: 0 }, ex = { pass: 10, fail: 0 }, unjudged = 0, total = 4 } = {}) => ({
  requirements: { met: cov * total, partial: 0, missing: total - cov * total, total, coverage: cov }, findings: [],
  confirmed: { high, medium, low: 0, test: 0 }, hidden: { new: newH, existing: ex, excluded: 0, unjudged },
});

/** A done stage `metrics.json` of `engine` with `tokens` tokens (a Claude stage costs 1 dollar per 1M tokens). */
const stage = (engine, tokens, extra = {}) => ({
  v: 1, status: 'done', engine, activeMin: 2, leak: { suspect: false, lines: [] },
  claude: engine === 'codex' ? { total: 0, cost: 0 } : { total: tokens, cost: tokens / 1e6 },
  codex: engine === 'codex' ? { total: tokens, unmeasured: 0 } : null, ...extra,
});

const merged = [{ id: 'F1', by: ['codex'], severity: 'high' }, { id: 'F2', by: ['claude', 'codex'], severity: 'low' }];
const recheck = { F1: { valid: true, fixed: true }, F2: { valid: true, fixed: false } };

/**
 * A row of exp2Rows() where every variant counts. Planning 2000k; Claude snapshot b-1 1000k, Codex snapshot x-1 1000k;
 * reviews b-1-codex 500k, b-1-claude 400k, x-1-claude 400k, x-1-codex 500k; each fix 300k; each recheck 100k. Totals:
 * B 3000k, C1 3900k, C2 3800k, C3 4400k, C4 4400k. A has `aTokens`. `q` sets the judge v2 result per column.
 */
function makeRow(ticket, { aTokens = 20000 * K, q = {}, size = 100 } = {}) {
  const fix = (v, engine, reviews) => ({ name: `${v.toLowerCase()}-1`, m: stage(engine, 300 * K, { variant: v, reviews, merged, recheck, quality2: q[v] ?? q2() }) });
  const rc = (v, engines) => engines.map((e) => ({ name: `rechecks/${v.toLowerCase()}-1-${e}`, m: stage(e, 100 * K) }));
  return {
    ticket, pr: ticket + 100, slug: `20261218-100000-ana-${ticket}`, notRun: false,
    a: { status: 'merged', claude: { total: aTokens, cost: 30 }, codex: { total: 0, unmeasured: 0 }, activeMin: 120, diff: { files: 3, added: size, deleted: 0 },
      split: { plan: { claude: { total: 2000 * K, cost: 2 }, codex: { total: 0 }, activeMin: 10 } }, quality2: q.A ?? q2() },
    snaps: { claude: { name: 'b-1', m: { ...stage('claude', 1000 * K, { quality2: q.B ?? q2(), plan: { path: '.plans/p.md', sha: 'abc' } }), engine: undefined } },
      codex: { name: 'x-1', m: stage('codex', 1000 * K) } },
    reviews: {
      'reviews/b-1-codex': stage('codex', 500 * K), 'reviews/b-1-claude': stage('claude', 400 * K),
      'reviews/x-1-claude': stage('claude', 400 * K), 'reviews/x-1-codex': stage('codex', 500 * K),
    },
    fixes: {
      C1: fix('C1', 'claude', ['reviews/b-1-codex']), C2: fix('C2', 'codex', ['reviews/x-1-claude']),
      C3: fix('C3', 'claude', ['reviews/b-1-claude', 'reviews/b-1-codex']), C4: fix('C4', 'codex', ['reviews/x-1-claude', 'reviews/x-1-codex']),
    },
    rechecks: { C1: rc('C1', ['codex']), C2: rc('C2', ['claude']), C3: rc('C3', ['claude', 'codex']), C4: rc('C4', ['claude', 'codex']) },
    lost: [],
  };
}

const TICKETS = [9001, 9002, 9003, 9004, 9005];
const rowsOf = (opts = {}) => TICKETS.map((t) => makeRow(t, typeof opts === 'function' ? opts(t) : opts));

test('variantTokens adds the planning once to every variant and counts a shared review in both C1 and C3', () => {
  const row = makeRow(9001);
  const t = Object.fromEntries(['B', 'C1', 'C2', 'C3', 'C4'].map((v) => [v, variantTokens(row, v)]));
  for (const v of Object.keys(t)) assert.equal(t[v].stages.planning.claude, 2000 * K, v);
  assert.equal(t.B.tokens, 3000 * K);
  assert.equal(t.C1.tokens, 3900 * K);
  assert.equal(t.C2.tokens, 3800 * K);
  assert.equal(t.C3.tokens, 4400 * K);
  assert.equal(t.C4.tokens, 4400 * K);
  assert.equal(t.C1.stages.review.codex, 500 * K);
  assert.equal(t.C3.stages.review.codex, 500 * K);
  assert.equal(t.C3.stages.review.claude, 400 * K);
  assert.deepEqual(t.C1.shared, ['reviews/b-1-codex']);
  assert.deepEqual(t.C3.shared, ['reviews/b-1-codex']);
  // A keeps its own totals (they hold its planning)
  assert.equal(variantTokens(row, 'A').tokens, 20000 * K);
  assert.equal(variantTokens(row, 'A').stages, null);
});

/** A tokens for a C1 ratio of `ratio` (C1 has 3900k). */
const forRatio = (ratio) => Math.round(ratio * 3900 * K);

test('successRule passes a variant with ratio 3.2, equal coverage and no extra confirmed high', () => {
  const rule = successRule(rowsOf({ aTokens: forRatio(3.2) }));
  assert.equal(rule.perVariant.C1.result, 'pass');
  assert.equal(rule.perVariant.C1.counted, 5);
  assert.ok(Math.abs(rule.perVariant.C1.ratio - 3.2) < 1e-6);
  assert.deepEqual(rule.perVariant.C1.why, []);
});

test('successRule fails a variant with ratio 2.9, an extra high, a low hidden new rate or a lower hidden existing rate', () => {
  const ratio = successRule(rowsOf({ aTokens: forRatio(2.9) })).perVariant.C1;
  assert.equal(ratio.result, 'fail');
  assert.match(ratio.why.join(';'), /token ratio 2\.9 is below 3/);

  const high = successRule(rowsOf((t) => ({ aTokens: forRatio(4), q: t === 9001 ? { C1: q2({ high: 1 }) } : {} }))).perVariant.C1;
  assert.equal(high.result, 'fail');
  assert.match(high.why.join(';'), /1 confirmed high defects, A has 0/);

  // A passes all new tests, C1 94 %: 0.06 below A's rate (still above 0.9)
  const newRate = successRule(rowsOf({ aTokens: forRatio(4), q: { C1: q2({ newH: { pass: 47, fail: 3 } }) } })).perVariant.C1;
  assert.equal(newRate.result, 'fail');
  assert.match(newRate.why.join(';'), /hidden new rate 94 % is more than 5 points below A's 100 %/);
  // 96 % is inside the tolerance
  assert.equal(successRule(rowsOf({ aTokens: forRatio(4), q: { C1: q2({ newH: { pass: 48, fail: 2 } }) } })).perVariant.C1.result, 'pass');

  const existing = successRule(rowsOf({ aTokens: forRatio(4), q: { C1: q2({ ex: { pass: 9, fail: 1 } }) } })).perVariant.C1;
  assert.equal(existing.coverage, existing.coverageA);
  assert.equal(existing.result, 'fail');
  assert.match(existing.why.join(';'), /hidden existing rate 90 % is below A's 100 %/);
});

test('successRule fails a variant with a lower coverage than A', () => {
  const cov = successRule(rowsOf({ aTokens: forRatio(4), q: { C1: q2({ cov: 0.5 }) } })).perVariant.C1;
  assert.equal(cov.result, 'fail');
  assert.deepEqual(cov.why, ["coverage 50 % is below A's 100 %"]);
});

test('successRule fails a variant whose hidden new rate is below 90 %, also when A has the same rate', () => {
  const low = { newH: { pass: 17, fail: 3 } };
  const floor = successRule(rowsOf({ aTokens: forRatio(4), q: { A: q2(low), C1: q2(low) } })).perVariant.C1;
  assert.equal(floor.result, 'fail');
  assert.deepEqual(floor.why, ['hidden new rate 85 % is below 90 %']);
});

test('successRule gives no winner when no variant passes, else the passing variant with the lowest median tokens', () => {
  const bad = q2({ high: 1 });
  const none = successRule(rowsOf({ aTokens: forRatio(4), q: { B: bad, C1: bad, C2: bad, C3: bad, C4: bad } }));
  assert.equal(none.result, 'no winner');
  assert.equal(none.winner, null);
  assert.ok(none.why.some((w) => w.startsWith('C2: ')));

  // B (3000k) fails; C2 (3800k) has the lowest median tokens of the passing variants
  const won = successRule(rowsOf({ aTokens: 20000 * K, q: { B: bad } }));
  assert.equal(won.perVariant.B.result, 'fail');
  for (const v of ['C1', 'C2', 'C3', 'C4']) assert.equal(won.perVariant[v].result, 'pass', v);
  assert.equal(won.winner, 'C2');
  assert.equal(won.result, 'C2');
});

test('a ticket does not count without a judge v2 result, tokens, requirements, judged hidden files or with a leak', () => {
  const cases = [
    ['no judge v2 result of C1', (r) => { delete r.fixes.C1.m.quality2; }],
    ['no judge v2 result of A', (r) => { delete r.a.quality2; }],
    ['C1 tokens not measured', (r) => { r.fixes.C1.m.claude.total = null; }],
    ['A tokens not measured', (r) => { r.a.claude.total = null; }],
    ['empty requirement list', (r) => { r.fixes.C1.m.quality2 = q2({ total: 0, cov: 0 }); }],
    ['unjudged hidden test file', (r) => { r.fixes.C1.m.quality2 = q2({ unjudged: 1 }); }],
    ['suspected leak', (r) => { r.reviews['reviews/b-1-codex'].leak = { suspect: true, lines: [] }; }],
  ];
  for (const [reason, change] of cases) {
    const rows = rowsOf({ aTokens: forRatio(4) });
    change(rows[0]);
    const c1 = successRule(rows).perVariant.C1;
    assert.equal(c1.counted, 4, reason);
    assert.equal(c1.result, 'not decided', reason);
    assert.ok(c1.skipped.some((s) => s.startsWith('#9001: ') && s.includes(reason)), `${reason}: ${c1.skipped.join('; ')}`);
  }
});

test('a hidden new denominator of 0 leaves the ticket out of that median only', () => {
  const rows = rowsOf((t) => ({ aTokens: forRatio(4), q: t === 9001 ? { C1: q2({ newH: { pass: 0, fail: 0 } }) } : {} }));
  const c1 = successRule(rows).perVariant.C1;
  assert.equal(c1.counted, 5);
  assert.equal(c1.result, 'pass');
  assert.equal(c1.newRate, 1);
  assert.equal(c1.existingRate, 1);
  assert.ok(c1.notes.some((n) => n.startsWith('#9001: no hidden new test')));
});

/** Rows for dualAnswer(): C3 has fewer confirmed defects than C1 on the tickets of `value`; A diff sizes from `sizes`. */
const dualRows = (sizes, value) => sizes.map((size, i) => makeRow(9001 + i, { size, q: { C1: q2({ medium: 1 }), C3: value.includes(i) ? q2() : q2({ medium: 1 }) } }));

test('dualAnswer gives always, only for complex changes, not needed and not decided', () => {
  // exactly half add value and both are above the median: always is checked first
  const half = dualAnswer(dualRows([10, 20, 300, 400], [2, 3]));
  assert.equal(half.answer, 'always');
  assert.equal(half.perTicket.length, 4);
  assert.equal(half.extraTokens['C3 − C1'], 4 * 500 * K);
  assert.equal(half.extraTokens['C4 − C2'], 4 * 600 * K);
  // C3 adds the Claude review (0.4 dollars) and the Claude recheck (0.1 dollars) per ticket
  assert.ok(Math.abs(half.extraCost['C3 − C1'] - 4 * 0.5) < 1e-9);

  assert.equal(dualAnswer(dualRows([10, 20, 30, 40, 500], [4])).answer, 'only for complex changes');
  assert.equal(dualAnswer(dualRows([10, 20, 30, 40, 500], [0])).answer, 'not needed');
  assert.equal(dualAnswer(dualRows([10, 20, 30, 40, 500], [])).answer, 'not needed');
  assert.equal(dualAnswer(dualRows([10, 20], [0, 1])).answer, 'not decided');

  // a cost that is not measured on the first ticket makes the sum null, also after the next tickets
  const unmeasured = dualRows([10, 20, 300, 400], [2, 3]);
  unmeasured[0].reviews['reviews/b-1-claude'].claude.cost = null;
  const gap = dualAnswer(unmeasured);
  assert.equal(gap.extraCost['C3 − C1'], null);
  assert.equal(gap.extraTokens['C3 − C1'], 4 * 500 * K);
  // the other pair keeps its sum: C4 adds only Codex stages (0 dollars)
  assert.ok(Math.abs(gap.extraCost['C4 − C2']) < 1e-9);
  // no comparable ticket: null
  assert.equal(dualAnswer([]).extraTokens['C3 − C1'], null);

  // a higher coverage also adds value
  const cov = dualAnswer([10, 20, 30].map((size, i) => makeRow(9001 + i, { size, q: { C1: q2({ cov: 0.5 }), C3: q2() } })));
  assert.equal(cov.answer, 'always');
});

/** Writes `obj` as JSON to `file` (folders made). */
const put = (file, obj) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(obj)); };

/** Writes the row of makeRow() as a ticket sandbox below `root`, plus a lost C1 try `c1-2` and a review try. */
function writeSandbox(root, ticket) {
  const r = makeRow(ticket);
  const dir = path.join(root, String(ticket));
  put(path.join(dir, 'runs', 'a-1', 'metrics.json'), r.a);
  put(path.join(dir, 'runs', 'b-1', 'metrics.json'), { ...r.snaps.claude.m, resultCommit: 'b'.repeat(40) });
  put(path.join(dir, 'runs', 'x-1', 'metrics.json'), { ...r.snaps.codex.m, resultCommit: 'c'.repeat(40) });
  for (const [name, m] of Object.entries(r.reviews)) put(path.join(dir, name, 'metrics.json'), m);
  for (const v of ['C1', 'C2', 'C3', 'C4']) {
    put(path.join(dir, 'runs', r.fixes[v].name, 'metrics.json'), { ...r.fixes[v].m, resultCommit: 'd'.repeat(40) });
    for (const c of r.rechecks[v]) put(path.join(dir, c.name, 'metrics.json'), c.m);
  }
  put(path.join(dir, 'runs', 'c1-2', 'metrics.json'), { ...stage('claude', 777 * K), status: 'stopped: quota' });
  put(path.join(dir, 'reviews', 'b-1-codex.try-1', 'metrics.json'), { ...stage('codex', 55 * K), status: 'failed: bad answer' });
  return dir;
}

test('exp2Rows reads the sandbox; the lost tries show in their row and not in the total', (t) => {
  const root = folder(t, 'ab-report2-');
  writeSandbox(root, 9001);
  const [row] = exp2Rows({ root, tickets: [{ ticket: 9001, pr: 9101, slug: 'ana-example' }] });
  assert.equal(row.snaps.claude.name, 'b-1');
  assert.equal(row.snaps.codex.name, 'x-1');
  assert.equal(row.fixes.C1.name, 'c1-1');
  assert.deepEqual(row.rechecks.C3.map((c) => c.name).sort(), ['rechecks/c3-1-claude', 'rechecks/c3-1-codex']);
  assert.deepEqual(row.lost.map((l) => l.name).sort(), ['c1-2', 'reviews/b-1-codex.try-1']);
  const c1 = variantTokens(row, 'C1');
  assert.equal(c1.tokens, 3900 * K);
  assert.equal(c1.lost.claude, 777 * K);
  assert.equal(c1.lost.codex, 55 * K);
  // the review try belongs to C1 and C3 (Claude snapshot, Codex reviewer), not to C2
  assert.equal(variantTokens(row, 'C3').lost.codex, 55 * K);
  assert.equal(variantTokens(row, 'C2').lost.codex, 0);
  const html = exp2Html({ rows: [row], rule: successRule([row]), dual: dualAnswer([row]) });
  const lostRow = html.match(/<tr><th>Lost tries<\/th>(.*?)<\/tr>/)[1];
  assert.match(lostRow, /reviews\/b-1-codex\.try-1, c1-2: claude 777k, codex 55k \(not in the total\)/);
  const totalRow = html.match(/<tr><th>Total tokens<\/th>(.*?)<\/tr>/)[1];
  assert.doesNotMatch(totalRow, /777/);
  assert.match(totalRow, /3\.9M/);
});

test('exp2Rows: a failed stage folder that is not renamed yet is a lost try, not a done stage', (t) => {
  const root = folder(t, 'ab-report2-');
  const dir = writeSandbox(root, 9001);
  put(path.join(dir, 'rechecks', 'c3-1-codex', 'metrics.json'), { ...stage('codex', 66 * K), status: 'failed: bad answer' });
  const [row] = exp2Rows({ root, tickets: [{ ticket: 9001, pr: 9101, slug: 'ana-example' }] });
  assert.deepEqual(row.rechecks.C3.map((c) => c.name), ['rechecks/c3-1-claude']);
  assert.ok(row.lost.some((l) => l.name === 'rechecks/c3-1-codex' && l.owners.includes('C3')));
  const c3 = variantTokens(row, 'C3');
  assert.equal(c3.lost.codex, 55 * K + 66 * K);
  // C3 has 2 reviewers: one done recheck is not the whole stage, so the ticket does not count for C3
  assert.equal(c3.stages.recheck.codex, null);
  assert.equal(c3.tokens, null);
  assert.ok(notCounted(row, 'C3').includes('C3 tokens not measured'));
});

test('snapOf: a fix variant uses the snapshot that its fix names, and a commit mismatch makes its tokens unknown', () => {
  const row = makeRow(9001);
  // the fix names the newest snapshot with its commit: the newest snapshot counts
  row.snaps.claude.m.resultCommit = 'b'.repeat(40);
  Object.assign(row.fixes.C1.m, { snapshot: 'b-1', snapshotCommit: 'b'.repeat(40) });
  assert.equal(snapOf(row, 'C1').name, 'b-1');
  assert.equal(variantTokens(row, 'C1').tokens, 3900 * K);
  // the fix names an older snapshot b-0 (600k): its tokens count, not the newest snapshot b-1 (1000k)
  const older = makeRow(9001);
  Object.assign(older.fixes.C1.m, { snapshot: 'b-0', snapshotCommit: 'e'.repeat(40) });
  older.fixSnaps = { C1: { name: 'b-0', m: { ...stage('claude', 600 * K), resultCommit: 'e'.repeat(40) } } };
  assert.equal(snapOf(older, 'C1').name, 'b-0');
  assert.equal(variantTokens(older, 'C1').tokens, 3500 * K);
  // the snapshot commit is not the commit that the fix started from: tokens unknown, the ticket does not count
  const moved = makeRow(9001);
  moved.snaps.claude.m.resultCommit = 'b'.repeat(40);
  Object.assign(moved.fixes.C1.m, { snapshot: 'b-1', snapshotCommit: 'f'.repeat(40) });
  assert.equal(snapOf(moved, 'C1'), null);
  assert.equal(variantTokens(moved, 'C1').tokens, null);
  assert.ok(notCounted(moved, 'C1').includes('C1 tokens not measured'));
});

test('a ticket does not count when A and the variant were judged with different requirement lists', () => {
  const row = makeRow(9001, { aTokens: forRatio(4) });
  row.a.quality2.requirements.listId = 'aaaa000011112222';
  row.fixes.C1.m.quality2.requirements.listId = 'bbbb000011112222';
  assert.ok(notCounted(row, 'C1').includes('different requirement lists'));
  row.fixes.C1.m.quality2.requirements.listId = 'aaaa000011112222';
  assert.ok(!notCounted(row, 'C1').includes('different requirement lists'));
});

test('variantTokens: an unmeasured Codex total of A is unknown, and the ticket does not count', (t) => {
  const root = folder(t, 'ab-report2-');
  writeSandbox(root, 9001);
  const [row] = exp2Rows({ root, tickets: [{ ticket: 9001, pr: 9101, slug: 'ana-example' }] });
  assert.ok(Number.isFinite(variantTokens(row, 'A').tokens));
  const nullCodex = { ...row, a: { ...row.a, codex: { total: null, sessions: 1, unmeasured: 1 } } };
  assert.equal(variantTokens(nullCodex, 'A').codex, null);
  assert.equal(variantTokens(nullCodex, 'A').tokens, null);
  assert.ok(notCounted(nullCodex, 'C1').includes('A tokens not measured'));
  const partly = { ...row, a: { ...row.a, codex: { total: 10 * K, sessions: 2, unmeasured: 1 } } };
  assert.equal(variantTokens(partly, 'A').tokens, null);
  // a planning Codex session that is not measured leaves a finite but partial planning total: B to C4 get null Codex tokens
  assert.ok(Number.isFinite(variantTokens(row, 'B').codex));
  const planPartly = { ...row, a: { ...row.a, split: { plan: { ...row.a.split.plan, codex: { total: 5 * K, sessions: 2, unmeasured: 1 } } } } };
  for (const v of ['B', 'C3', 'C4']) {
    assert.equal(variantTokens(planPartly, v).codex, null, `${v} codex`);
    assert.equal(variantTokens(planPartly, v).tokens, null, `${v} tokens`);
  }
});

test('writeExp2Report writes the page with no home path and the notes escaped', (t) => {
  const root = folder(t, 'ab-report2-');
  writeSandbox(root, 9001);
  const file = writeExp2Report({ root, notes: '# Ana Example\n<script>alert(1)</script>', tickets: [{ ticket: 9001, pr: 9101, slug: 'ana-example' }] });
  assert.equal(file, path.join(root, 'report', 'exp-2.html'));
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<title>A\/B experiment 2: #9001 \(#382\)<\/title>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.ok(!html.includes(os.homedir()), 'no home path');
  assert.ok(!html.includes(root), 'no sandbox path');
  assert.match(html, /Winner: not decided/);
  assert.match(html, /Second reviewer: not decided/);
});

// ---- judge v3 ----

/** A judge v3 result: `pass` and `fail` kept tests in the claude suite, made with the kept set `keptId`. */
const q3 = ({ pass = 95, fail = 5, keptId = 'kept-0001', unjudged = 0, leak = false, dropped = { pass: 0, fail: 0 }, aDefects = 0 } = {}) => ({
  keptId, unjudged, aDefects, dropped, failures: [], rate: pass + fail ? pass / (pass + fail) : null,
  suites: { claude: { pass, fail, unjudged, kept: pass + fail, dropped: 1, leak }, codex: { pass: 0, fail: 0, unjudged: 0, kept: 0, dropped: 0, leak: false } },
  new: { pass, fail }, regression: { pass: 0, fail: 0 }, unknown: { pass: 0, fail: 0 },
});

const V3_COST = { claude: { total: 3100 * K, cost: 2.4 }, codex: { total: 4200 * K }, activeMin: 30, stages: [] };

/** Puts the v3 results `q` (per column, `null` leaves one out) and the kept set `kept` into `row`; every other column gets q3(). */
function withV3(row, q = {}, { keptId = 'kept-0001', cost = V3_COST, leak = false } = {}) {
  const pick = (v) => (v in q ? q[v] : q3());
  row.a.quality3 = pick('A');
  row.snaps.claude.m.quality3 = pick('B');
  for (const v of ['C1', 'C2', 'C3', 'C4']) row.fixes[v].m.quality3 = pick(v);
  row.v3 = {
    kept: { keptId, merge: 'a'.repeat(40), suites: {
      claude: { kept: [], leak, dropped: [{ file: 'test/x.test.mjs', name: 'a', reason: 'bad-test' }, { file: 'test/x.test.mjs', name: 'b', reason: 'unsure' },
        { file: 'test/x.test.mjs', name: 'c', reason: 'name not in plan' }] },
      codex: { kept: [], leak: false, dropped: [{ file: 'test/y.test.mjs', name: '<file>', reason: 'unjudged on merge' }] },
    } },
    cost,
  };
  return row;
}

const v3Rows = (q = {}, opts = {}) => TICKETS.map((t) => withV3(makeRow(t, { aTokens: forRatio(4) }), typeof q === 'function' ? q(t) : q, opts));
const rowOf = (html, name) => html.match(new RegExp(`<tr><th>${name.replace(/[()/]/g, '\\$&')}</th>(.*?)</tr>`))?.[1];

test('v3: the cost line is shown, and the variant totals and the ratio are the same with and without cost.json', (t) => {
  const root = folder(t, 'ab-report2-');
  const dir = writeSandbox(root, 9001);
  const tickets = [{ ticket: 9001, pr: 9101, slug: 'ana-example' }];
  const [before] = exp2Rows({ root, tickets });
  assert.deepEqual(before.v3, { kept: null, cost: null });
  put(path.join(dir, 'judge', 'v3', 'cost.json'), V3_COST);
  const [after] = exp2Rows({ root, tickets });
  assert.deepEqual(after.v3.cost, V3_COST);
  const htmlOf = (row) => exp2Html({ rows: [row], rule: successRule([row]), dual: dualAnswer([row]) });
  const h0 = htmlOf(before), h1 = htmlOf(after);
  assert.match(h1, /<p>Judge v3 cost: claude 3\.1M \$2\.4, codex 4\.2M \(the same for every variant, not in the totals\)<\/p>/);
  assert.match(h1, /Judge v3 cost over 1 tickets: claude 3\.1M \$2\.4, codex 4\.2M/);
  assert.doesNotMatch(h0, /Judge v3 cost/);
  for (const name of ['Total tokens', 'A ÷ variant', 'Claude cost']) assert.equal(rowOf(h1, name), rowOf(h0, name), name);
  for (const v of ['A', 'B', 'C1', 'C2', 'C3', 'C4']) assert.equal(variantTokens(after, v).tokens, variantTokens(before, v).tokens, v);
});

test('v3: a variant rate of 0.95 against A 0.93 passes the v3 term, 0.92 fails it (no tolerance)', () => {
  const A = q3({ pass: 93, fail: 7 });
  const ok = successRule(v3Rows({ A, C1: q3({ pass: 95, fail: 5 }) }));
  assert.equal(ok.v3, true);
  assert.equal(ok.perVariant.C1.result, 'pass');
  assert.equal(ok.perVariant.C1.counted, 5);
  assert.ok(Math.abs(ok.perVariant.C1.v3Rate - 0.95) < 1e-9);
  assert.ok(Math.abs(ok.perVariant.C1.v3RateA - 0.93) < 1e-9);
  const low = successRule(v3Rows({ A, C1: q3({ pass: 92, fail: 8 }) })).perVariant.C1;
  assert.equal(low.result, 'fail');
  assert.deepEqual(low.why, ["v3 rate 92 % is below A's 93 %"]);
  // the judge v2 hidden new term is not used in v3 mode: 94 % hidden new with a good v3 rate passes
  const v2low = v3Rows({ A, C1: q3({ pass: 95, fail: 5 }) });
  for (const r of v2low) r.fixes.C1.m.quality2 = q2({ newH: { pass: 47, fail: 3 } });
  assert.equal(successRule(v2low).perVariant.C1.result, 'pass');
  // the judge v2 hidden existing term stays in v3 mode: a good v3 rate with a lower hidden existing rate fails
  const exLow = v3Rows({ A, C1: q3({ pass: 95, fail: 5 }) });
  for (const r of exLow) r.fixes.C1.m.quality2 = q2({ ex: { pass: 9, fail: 1 } });
  const exP = successRule(exLow).perVariant.C1;
  assert.equal(exP.result, 'fail');
  assert.deepEqual(exP.why, ["hidden existing rate 90 % is below A's 100 %"]);
  // the floor of 90 % stays, also when A has the same rate
  const floor = successRule(v3Rows({ A: q3({ pass: 85, fail: 15 }), C1: q3({ pass: 85, fail: 15 }) })).perVariant.C1;
  assert.deepEqual(floor.why, ['v3 rate 85 % is below 90 %']);
});

test('v3: a ticket with quality3 on A only does not count for that variant (no v3 result)', () => {
  const rows = v3Rows((t) => (t === 9001 ? { C1: null } : {}));
  assert.deepEqual(notCounted(rows[0], 'C1', { v3: true }), ['no v3 result']);
  assert.deepEqual(notCounted(rows[0], 'C1'), [], 'judge v2 mode keeps the old reasons');
  const p = successRule(rows).perVariant.C1;
  assert.equal(p.counted, 4);
  assert.ok(p.skipped.includes('#9001: no v3 result'));
  const html = exp2Html({ rows, rule: successRule(rows), dual: dualAnswer(rows) });
  assert.match(rowOf(html, 'Acceptance v3 (claude suite)'), /<td>not judged<\/td>/);
});

test('v3: an old keptId, an unjudged count or a suspected leak keeps the ticket out, and the row shows the reason', () => {
  const stale = withV3(makeRow(9001, { aTokens: forRatio(4) }), { C1: q3({ keptId: 'kept-0000' }) });
  assert.deepEqual(notCounted(stale, 'C1', { v3: true }), ['v3 stale']);
  const staleHtml = exp2Html({ rows: [stale], rule: successRule([stale]), dual: dualAnswer([stale]) });
  const cells = rowOf(staleHtml, 'Acceptance v3 (claude suite)').match(/<td>(.*?)<\/td>/g);
  assert.equal(cells[2], '<td>v3 stale (run judge3 again)</td>');
  assert.equal(cells[0], '<td>95 of 100</td>');

  const unjudged = withV3(makeRow(9001, { aTokens: forRatio(4) }), { C1: q3({ unjudged: 2 }) });
  assert.deepEqual(notCounted(unjudged, 'C1', { v3: true }), ['v3 unjudged']);
  const uHtml = exp2Html({ rows: [unjudged], rule: successRule([unjudged]), dual: dualAnswer([unjudged]) });
  assert.match(rowOf(uHtml, 'Acceptance v3 (claude suite)'), /95 of 100, unjudged 2/);

  // a leak of the kept set is a leak for every variant, and the row shows it
  const leak = withV3(makeRow(9001, { aTokens: forRatio(4) }), {}, { leak: true });
  for (const v of ['B', 'C1', 'C4']) assert.deepEqual(notCounted(leak, v, { v3: true }), ['v3 leak suspected'], v);
  const lHtml = exp2Html({ rows: [leak], rule: successRule([leak]), dual: dualAnswer([leak]) });
  assert.match(rowOf(lHtml, 'Acceptance v3 (claude suite)'), /95 of 100, leak suspected/);
  assert.doesNotMatch(rowOf(lHtml, 'Acceptance v3 (codex suite)'), /leak suspected/);
  // a leak in the quality3 of one result only
  const own = withV3(makeRow(9001, { aTokens: forRatio(4) }), { C2: q3({ leak: true }) });
  assert.deepEqual(notCounted(own, 'C2', { v3: true }), ['v3 leak suspected']);
  assert.deepEqual(notCounted(own, 'C1', { v3: true }), []);
});

test('v3: a null rate leaves the ticket out of the v3 median only; a median over no ticket is n/a and fails', () => {
  const A = q3({ pass: 93, fail: 7 });
  const rows = v3Rows((t) => (t === 9001 ? { A, C1: q3({ pass: 0, fail: 0 }) } : { A, C1: q3({ pass: 95, fail: 5 }) }));
  const p = successRule(rows).perVariant.C1;
  assert.equal(p.counted, 5);
  assert.equal(p.result, 'pass');
  assert.ok(p.notes.includes('#9001: no kept v3 test, left out of the v3 median'));
  const none = successRule(v3Rows({ C1: q3({ pass: 0, fail: 0 }) })).perVariant.C1;
  assert.equal(none.v3Rate, null);
  assert.equal(none.result, 'fail');
  assert.deepEqual(none.why, ['v3 rate n/a: no counted ticket has kept v3 tests']);
  const rule = successRule(v3Rows({ C1: q3({ pass: 0, fail: 0 }) }));
  const html = exp2Html({ rows: [], rule, dual: dualAnswer([]) });
  assert.match(html, /C1: fail<\/strong>.*v3 rate n\/a \(A n\/a\)/);
});

test('v3: the dropped tests, the passes on them, the new and regression sums and the A defects show in their rows', () => {
  const row = withV3(makeRow(9001, { aTokens: forRatio(4) }), {
    A: q3({ pass: 9, fail: 1, aDefects: 1 }), C1: q3({ pass: 10, fail: 0, dropped: { pass: 3, fail: 1 } }),
  });
  const rule = successRule([row]);
  // the passes on the dropped tests are not in the rate
  assert.equal(rule.perVariant.C1.v3Rate, 1);
  const html = exp2Html({ rows: [row], rule, dual: dualAnswer([row]) });
  assert.equal(rowOf(html, 'v3 tests dropped (bad test, unsure, wording only, name not in plan, unjudged on merge)'),
    '<td colspan="6">bad test 1, unsure 1, wording only 0, name not in plan 1, unjudged on merge 1</td>');
  const passes = rowOf(html, 'v3 passes on dropped tests').match(/<td>(.*?)<\/td>/g);
  assert.equal(passes[2], '<td>3 pass, 1 fail (not in the rate)</td>');
  assert.match(rowOf(html, 'Acceptance v3 (claude suite)'), /<td>10 of 10<\/td>/);
  assert.equal(rowOf(html, 'A defects found by v3').match(/<td>(.*?)<\/td>/g)[0], '<td>1</td>');
  assert.equal(rowOf(html, 'Acceptance v3 new / regression').match(/<td>(.*?)<\/td>/g)[0], '<td>new 9 of 10, regression 0 of 0</td>');
});

test('v3: a wording only drop counts in the dropped row as wording only, not as other', () => {
  const row = withV3(makeRow(9001, { aTokens: forRatio(4) }));
  row.v3.kept.suites.claude.dropped.push({ file: 'test/x.test.mjs', name: 'd', reason: 'wording only', source: 'wording', why: 'same rule; result r1: An open check stays open' });
  const html = exp2Html({ rows: [row], rule: successRule([row]), dual: dualAnswer([row]) });
  assert.equal(rowOf(html, 'v3 tests dropped (bad test, unsure, wording only, name not in plan, unjudged on merge)'),
    '<td colspan="6">bad test 1, unsure 1, wording only 1, name not in plan 1, unjudged on merge 1</td>');
});

test('v3: the kept tests that fail are listed per result, escaped, at most 10 with the rest counted', () => {
  const fails = (n) => Array.from({ length: n }, (_, i) => ({ suite: 'claude', file: 'test/x.test.mjs', name: `t${i + 1}`, line: 'expected 2 <got 3>' }));
  const row = withV3(makeRow(9001, { aTokens: forRatio(4) }), {
    A: { ...q3({ pass: 9, fail: 1 }), failures: fails(1) }, C1: { ...q3({ pass: 3, fail: 12 }), failures: fails(12) },
  });
  const html = exp2Html({ rows: [row], rule: successRule([row]), dual: dualAnswer([row]) });
  const cells = rowOf(html, 'v3 kept tests that fail').match(/<td>(.*?)<\/td>/g);
  assert.equal(cells[0], '<td>claude test/x.test.mjs › t1: expected 2 &lt;got 3&gt;</td>');
  assert.equal(cells[1], '<td>none</td>', 'B has no fail');
  const c1 = cells[2].split('<br>');
  assert.equal(c1.length, 11);
  assert.equal(c1[9], 'claude test/x.test.mjs › t10: expected 2 &lt;got 3&gt;');
  assert.equal(c1[10], 'and 2 more (metrics.json)</td>');
  const stale = withV3(makeRow(9001, { aTokens: forRatio(4) }), { C1: { ...q3({ keptId: 'kept-0000' }), failures: fails(1) } });
  const sHtml = exp2Html({ rows: [stale], rule: successRule([stale]), dual: dualAnswer([stale]) });
  assert.equal(rowOf(sHtml, 'v3 kept tests that fail').match(/<td>(.*?)<\/td>/g)[2], '<td>v3 stale (run judge3 again)</td>');
});

test('v3: an unmeasured judge stage is named in the cost line and in the total over the tickets', () => {
  const cost = { claude: { total: 3100 * K, cost: 2.4, unmeasured: 0 }, codex: { total: 4200 * K, unmeasured: 1 }, activeMin: 30, stages: [] };
  const rows = [withV3(makeRow(9001, { aTokens: forRatio(4) }), {}, { cost }), withV3(makeRow(9002, { aTokens: forRatio(4) }), {}, { cost })];
  const html = exp2Html({ rows, rule: successRule(rows), dual: dualAnswer(rows) });
  assert.match(html, /<p>Judge v3 cost: claude 3\.1M \$2\.4, codex 4\.2M \(1 stage unmeasured, the total is low\) \(the same for every variant/);
  assert.match(html, /Judge v3 cost over 2 tickets: claude 6\.2M \$4\.8, codex 8\.4M \(2 stages unmeasured, the total is low\)/);
});

test('v3: with no quality3 anywhere the success rule and the page are the same as before', () => {
  const plain = rowsOf((t) => ({ aTokens: forRatio(t === 9001 ? 2 : 4), q: t === 9002 ? { C1: q2({ newH: { pass: 47, fail: 3 } }) } : {} }));
  const empty = rowsOf((t) => ({ aTokens: forRatio(t === 9001 ? 2 : 4), q: t === 9002 ? { C1: q2({ newH: { pass: 47, fail: 3 } }) } : {} }));
  for (const r of empty) r.v3 = { kept: null, cost: null };
  const a = successRule(plain), b = successRule(empty);
  assert.equal(b.v3, false);
  assert.equal(b.result, a.result);
  for (const v of ['B', 'C1', 'C2', 'C3', 'C4']) {
    assert.equal(b.perVariant[v].result, a.perVariant[v].result, v);
    assert.deepEqual(b.perVariant[v].why, a.perVariant[v].why, v);
    assert.deepEqual(b.perVariant[v].skipped, a.perVariant[v].skipped, v);
  }
  const html = exp2Html({ rows: empty, rule: b, dual: dualAnswer(empty) });
  assert.doesNotMatch(html, /v3/);
  assert.equal(html, exp2Html({ rows: plain, rule: a, dual: dualAnswer(plain) }));
});

// ---- experiment 2 on the targets ----

/** A ticket of a target with no metrics, as exp2Row() reads it. */
const notRunRow = (ticket) => ({ ticket, pr: ticket, slug: `20261219-100000-ana-${ticket}`, a: null, snaps: { claude: null, codex: null },
  fixSnaps: {}, reviews: {}, fixes: {}, rechecks: {}, lost: [], v3: { kept: null, cost: null }, notRun: true });

/** The first cell (column A) of the row `name` in `html`. */
const firstCell = (html, name) => rowOf(html, name)?.match(/<td>(.*?)<\/td>/)?.[1];

test('targetsExp2Html: one section per key in order, the columns, not run, the v3 rates, v3 stale, the medians, sums and cost in tokens', () => {
  const rowA = (t, aTokens, q = {}) => withV3(makeRow(t, { aTokens: aTokens * K }), q);
  const both = { ...q3({ pass: 9, fail: 1 }), rate: 12 / 14 };
  both.suites.codex = { pass: 3, fail: 1, unjudged: 0, kept: 4, dropped: 0, leak: false };
  const byKey = {
    api: [rowA(9001, 10000, { B: q3({ keptId: 'kept-0000' }), C3: both }), rowA(9002, 20000), notRunRow(9003)],
    web: [rowA(9004, 30000), rowA(9005, 40000), rowA(9006, 50000)],
  };
  const html = targetsExp2Html({ keys: ['api', 'web'], byKey, notes: '# Notes\nAna Example' });
  assert.match(html, /<title>A\/B experiment 2 on the targets: api, web \(#403\)<\/title>/);
  assert.deepEqual([...html.matchAll(/<section id="target-([a-z]+)">/g)].map((m) => m[1]), ['api', 'web']);
  assert.match(html, /<tr><th>Ticket<\/th><th>A<\/th><th>B<\/th><th>C3<\/th><th>C4<\/th><\/tr>/);
  assert.doesNotMatch(html, /<th>C1<\/th>|<th>C2<\/th>/);
  const api = html.match(/<section id="target-api">([\s\S]*?)<\/section>/)[1];
  const web = html.match(/<section id="target-web">([\s\S]*?)<\/section>/)[1];
  const all = html.split('<h2>All targets</h2>')[1];
  // a ticket with no metrics, the per-suite rates and a stale v3 result in its cell
  assert.match(rowOf(api, 'PR #9003 <small>20261219-100000-ana-9003</small>'), /not run/);
  assert.match(api, /v3 claude 90 %, codex 75 %, both 85\.7 %/);
  assert.match(api, /not counted: v3 stale/);
  // A: the overall median (30M) differs from both per-key medians (15M, 40M)
  assert.equal(firstCell(api, 'Median Claude tokens'), '15M');
  assert.equal(firstCell(web, 'Median Claude tokens'), '40M');
  assert.equal(firstCell(all, 'Median Claude tokens'), '30M');
  assert.equal(firstCell(api, 'Sum of Claude tokens'), '30M');
  assert.equal(firstCell(all, 'Sum of Claude tokens'), '150M');
  assert.equal(firstCell(all, 'Median Codex tokens'), '0');
  assert.equal(firstCell(all, 'Median active minutes'), '120');
  assert.equal(firstCell(all, 'Median v3 rate'), '95 %');
  assert.equal(firstCell(api, 'Counted tickets'), '2');
  // B of 9001 is stale: only 9002 counts in api
  assert.match(rowOf(api, 'Counted tickets'), /^<td>2<\/td><td>1<\/td>/);
  // the judge v3 cost in tokens per ticket and its sum, never a money value
  assert.match(api, /PR #9101: claude 3\.1M, codex 4\.2M/);
  assert.match(api, /Sum over 2 tickets: claude 6\.2M, codex 8\.4M/);
  assert.match(all, /Sum over 5 tickets: claude 15\.5M, codex 21M/);
  assert.ok(!html.includes('$'), 'no money value');
  assert.doesNotMatch(html, /Winner/);
  assert.match(html, /Ana Example/);
});

test('targetsExp2Html: a planning Codex session that is not measured keeps the ticket out of B, C3 and C4', () => {
  const row = withV3(makeRow(9001, { aTokens: 10000 * K }), {});
  row.a.split = { plan: { ...row.a.split.plan, codex: { total: 5 * K, sessions: 2, unmeasured: 1 } } };
  const html = targetsExp2Html({ keys: ['api'], byKey: { api: [row] }, notes: '' });
  const cells = rowOf(html, 'PR #9101 <small>20261218-100000-ana-9001</small>') ?? '';
  const b = cells.match(/<td>(.*?)<\/td>/g)?.[1] ?? '';
  assert.match(cells, /Claude/, 'the ticket row is found');
  assert.match(b, /Codex tokens not measured/);
  assert.match(rowOf(html, 'Counted tickets'), /^<td>\d+<\/td><td>0<\/td>/);
});

test('targetsExp2Html: each not-counted reason shows its exact text in its column, and the ticket counts in no column', () => {
  // A: no Claude usage; B: an unjudged v3 result; C3: its own fix stage read a leak path; C4: a v3 suite leak
  const row = withV3(makeRow(9001, { aTokens: 10000 * K }), { B: q3({ unjudged: 2 }), C4: q3({ leak: true }) });
  row.a.claude = { total: null, cost: null };
  row.fixes.C3.m.leak = { suspect: true, lines: ['cat /made-up/deny/notes.txt'] };
  const html = targetsExp2Html({ keys: ['api'], byKey: { api: [row] }, notes: '' });
  const cells = [...(rowOf(html, 'PR #9101 <small>20261218-100000-ana-9001</small>') ?? '').matchAll(/<td>(.*?)<\/td>/g)].map((m) => m[1]);
  const why = cells.map((c) => c.match(/not counted: ([^<]*)/)?.[1] ?? null);
  assert.deepEqual(why, ['Claude tokens not measured', 'v3 unjudged', 'suspected leak', 'v3 leak suspected']);
  assert.match(rowOf(html, 'Counted tickets'), /^<td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td>$/);
});

test('writeTargetsExp2Report reads <root>/<key>/<pr>/ of each target ticket and writes exp2-targets.html with no root path', (t) => {
  const root = folder(t, 'ab-report2-');
  const marker = '/tmp/made-up/ROOT-MARKER-shop';
  writeTargets(root, {
    api: { root: `${marker}-api`, tickets: [{ pr: 9101, slug: '20261219-100000-ana-api' }, { pr: 9102, slug: '20261219-110000-ana-api' }] },
    web: { root: `${marker}-web`, tickets: [{ pr: 9201, slug: '20261219-120000-ana-web' }] },
  });
  writeSandbox(path.join(root, 'api'), 9101);
  const byKey = targetExp2Rows({ root, keys: ['api', 'web'] });
  assert.deepEqual(byKey.api.map((r) => [r.ticket, r.pr, r.notRun]), [[9101, 9101, false], [9102, 9102, true]]);
  assert.equal(byKey.api[0].snaps.claude.name, 'b-1');
  assert.equal(byKey.web[0].notRun, true);
  assert.throws(() => targetExp2Rows({ root, keys: ['nope'] }), /no target nope/);
  const file = writeTargetsExp2Report({ root, keys: ['api', 'web'], notes: 'Ana Example' });
  assert.equal(file, path.join(root, 'report', 'exp2-targets.html'));
  const html = readFileSync(file, 'utf8');
  assert.deepEqual([...html.matchAll(/<section id="target-([a-z]+)">/g)].map((m) => m[1]), ['api', 'web']);
  // a ticket with tokens but no judge v3 result is shown and not counted
  assert.match(html, /not counted: no v3 result/);
  assert.match(html, /Judge v3 cost: no cost\.json yet\./);
  assert.ok(!html.includes('ROOT-MARKER'), 'no target root');
  assert.ok(!html.includes(root), 'no harness root');
  assert.ok(!html.includes('$'), 'no money value');
});

// ---- the script checks ----

test('the report v2 and the target page show the script checks of each result, and a page with no checks has no checks row', () => {
  const plain = makeRow(9001);
  assert.ok(!exp2Html({ rows: [plain], rule: successRule([plain]), dual: dualAnswer([plain]) }).includes('Script checks'));
  assert.ok(!targetsExp2Html({ keys: ['api'], byKey: { api: [plain] } }).includes('checks:'));
  const row = makeRow(9001);
  row.a.checks = [{ label: 'lint', exit: 0, errors: 0, firstLine: 'clean' }];
  row.fixes.C4.m.checks = [{ label: 'lint', exit: 1, errors: 3, firstLine: 'src/a.ts:3:1 error <no-x>' },
    { label: 'db', exit: null, errors: null, firstLine: null, notRun: 'needs node db-up.mjs: exit 1' }];
  const html = exp2Html({ rows: [row], rule: successRule([row]), dual: dualAnswer([row]) });
  const cells = rowOf(html, 'Script checks');
  assert.ok(cells, 'the row is there');
  assert.equal(cells, ['lint pass', 'not run', 'not run', 'not run', 'not run',
    'lint fail (exit 1, 3 errors): src/a.ts:3:1 error &lt;no-x&gt;<br>db not run (needs node db-up.mjs: exit 1)'].map((c) => `<td>${c}</td>`).join(''));
  const page = targetsExp2Html({ keys: ['api'], byKey: { api: [row] } });
  assert.ok(page.includes('checks: lint pass'), 'A');
  assert.ok(page.includes('checks: lint fail (exit 1, 3 errors): src/a.ts:3:1 error &lt;no-x&gt;<br>db not run (needs node db-up.mjs: exit 1)'), 'C4');
});
