// Tests of report2.mjs: the tokens per variant, the success rule, the dual-review answer, the lost tries and the page.
// Made-up data only (tickets 9001 to 9006, "Ana Example").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dualAnswer, exp2Html, exp2Rows, notCounted, snapOf, successRule, variantTokens, writeExp2Report } from '../report2.mjs';
import { folder } from './ab-helpers.mjs';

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
