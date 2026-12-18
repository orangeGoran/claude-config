// Tests of report.mjs: the stop rule, the pass rate, the B run that a round row picks, and the HTML page.
// Made-up data only (tickets 9001 to 9006, "Ana Example").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stopRule, passRateOf, roundRows, reportHtml, notesHtml, writeReport, median, ticketRow, targetRows, crossSummary, targetsReportHtml, writeTargetsReport, planningOf, variantTotal, nullSum } from '../report.mjs';
import { folder, writeTargets } from './ab-helpers.mjs';

const finding = (severity) => ({ severity, title: 'Ana breaks the button', file: 'src/a.mjs' });

/**
 * A row of roundRows() that counts: A has 1000 × `ratio` tokens (with its planning of 300), B 700 of its own plus the same
 * planning, so 1000 with planning; B passes `pass` with `behaviour` failures.
 */
const row = (ticket, { ratio = 14, pass = 19, behaviour = 1, shape = 0, unjudged = 0, highA = 1, highB = 0, aTotal, aCodex, bn = 2 } = {}) => {
  const findA = Array.from({ length: highA }, () => finding('high'));
  const findB = Array.from({ length: highB }, () => finding('high'));
  return {
    ticket, pr: ticket + 1, slug: `20260105-100000-ana-${ticket}`, bn, notRun: false,
    a: { side: 'a', status: 'merged', claude: { total: aTotal === undefined ? ratio * 1000 - 100 : aTotal, cost: 2 },
      codex: aCodex ?? { total: 100, sessions: 1, unmeasured: 0 },
      split: { plan: { claude: { total: 300, cost: 0.1 }, codex: { total: 0, sessions: 0, unmeasured: 0 }, activeMin: 5, sessions: [] } },
      quality: { hidden: null, review: { [`b-${bn}`]: { findings: findA, better: 'b' } }, diff: { files: 2, added: 10, deleted: 1 } } },
    b: { side: 'b', status: 'done', plan: { path: '.plans/x.md', sha: 'abc' }, claude: { total: 700, cost: 0.2 }, codex: null,
      quality: { hidden: { files: 2, pass, fail: behaviour + shape, shape, behaviour, unjudged, failures: [] }, review: { findings: findB, better: 'b' }, diff: { files: 2, added: 9, deleted: 1 } } },
  };
};
const six = (opts = {}) => [9001, 9002, 9003, 9004, 9005, 9006].map((t) => row(t, opts));

test('stopRule gives go with 6 counted tickets, ratio 14, pass 95 % and 5 review wins', () => {
  const rows = six();
  rows[5] = row(9006, { highA: 0, highB: 1 });
  const r = stopRule(rows);
  assert.equal(r.result, 'go', r.why.join('; '));
  assert.equal(r.counted, 6);
  assert.equal(r.ratio, 14);
  assert.equal(r.passRate, 0.95);
  assert.equal(r.reviewWins, 5);
});

test('stopRule counts a tie in high findings as a review win: B has no more high findings than A', () => {
  const r = stopRule(six({ highA: 1, highB: 1 }));
  assert.equal(r.reviewWins, 6);
  assert.equal(r.result, 'go', r.why.join('; '));
});

test('stopRule gives stop for a low ratio, a low pass rate or few review wins, and names the reason', () => {
  const low = stopRule(six({ ratio: 8 }));
  assert.equal(low.result, 'stop');
  assert.match(low.why.join('\n'), /token ratio 8\.0 is below 10/);
  const pass = stopRule(six({ pass: 17, behaviour: 3 }));
  assert.equal(pass.result, 'stop');
  assert.match(pass.why.join('\n'), /pass rate 85 %/);
  const rows = six();
  for (const i of [0, 1, 2]) rows[i] = row(9001 + i, { highA: 0, highB: 1 });
  const wins = stopRule(rows);
  assert.equal(wins.reviewWins, 3);
  assert.equal(wins.result, 'stop');
  assert.match(wins.why.join('\n'), /on 3 tickets/);
});

test('stopRule gives not decided with 4 counted tickets or none, with no NaN', () => {
  const four = stopRule(six().slice(0, 4));
  assert.equal(four.result, 'not decided');
  assert.match(four.why[0], /4 of 5 tickets count/);
  const none = stopRule([{ ticket: 9001, a: null, b: null, bn: null, notRun: true }]);
  assert.equal(none.result, 'not decided');
  assert.equal(none.ratio, null);
  assert.equal(none.passRate, null);
  assert.ok(!JSON.stringify(none).includes('NaN'));
  assert.match(none.why.join('\n'), /#9001: no side A metrics, no done B run with a plan/);
});

test('a ticket with missing numbers does not count', () => {
  const cases = [
    ['A Claude total not measured', row(9006, { aTotal: null })],
    ['A Codex session not measured', row(9006, { aCodex: { total: 100, sessions: 2, unmeasured: 1 } })],
    ['unjudged hidden test file', row(9006, { unjudged: 1 })],
    ['no behaviour test result', row(9006, { pass: 0, behaviour: 0, shape: 2 })],
  ];
  for (const [why, bad] of cases) {
    const r = stopRule([...six().slice(0, 4), bad]);
    assert.equal(r.counted, 4, why);
    assert.equal(r.result, 'not decided', why);
    assert.match(r.why.join('\n'), new RegExp(`#9006: .*${why}`), why);
  }
  const noPlanSession = row(9006);
  noPlanSession.a.split.plan.claude = null;
  assert.equal(stopRule([...six().slice(0, 4), noPlanSession]).counted, 4);
  // the planning Codex total is null: B with its planning has no total, so no ratio (no Infinity, no go)
  const noPlanCodex = row(9006);
  noPlanCodex.a.split.plan.codex = null;
  const pc = stopRule([...six().slice(0, 4), noPlanCodex]);
  assert.equal(pc.counted, 4);
  assert.ok(Number.isFinite(pc.ratio));
  assert.match(pc.why.join('\n'), /#9006: .*B total with planning not measured/);
  const notJudged = row(9006);
  notJudged.a.quality.review = {};
  assert.equal(stopRule([...six().slice(0, 4), notJudged]).counted, 4);
  // both reviews are there, but B has no hidden result: the ticket must not count with a null pass rate
  const noHidden = row(9006);
  delete noHidden.b.quality.hidden;
  const r = stopRule([...six().slice(0, 4), noHidden]);
  assert.equal(r.counted, 4);
  assert.match(r.why.join('\n'), /#9006: .*no hidden test result/);
});

test('the pass rate leaves shape failures out of the denominator', () => {
  assert.equal(passRateOf({ pass: 40, shape: 2, behaviour: 1 }), 40 / 41);
  assert.equal(passRateOf({ pass: 0, shape: 2, behaviour: 0 }), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});

const put = (root, ticket, run, m) => {
  mkdirSync(path.join(root, String(ticket), 'runs', run), { recursive: true });
  writeFileSync(path.join(root, String(ticket), 'runs', run, 'metrics.json'), JSON.stringify(m));
};

test('roundRows picks the done B run with a plan over a newer stopped one, and keeps the no-plan run apart', (t) => {
  const root = folder(t);
  const r = row(9001);
  put(root, 9001, 'a-1', r.a);
  put(root, 9001, 'b-1', { ...r.b, plan: null });
  put(root, 9001, 'b-2', r.b);
  put(root, 9001, 'b-3', { ...r.b, status: 'stopped: quota' });
  const [x, y] = roundRows({ root, round: 1, tickets: [{ ticket: 9001, pr: 9002, slug: 's' }, { ticket: 9002, pr: 9003, slug: 's2' }] });
  assert.equal(x.bn, 2);
  assert.equal(x.bTextN, 1);
  assert.equal(x.b.status, 'done');
  assert.equal(y.notRun, true);
});

test('reportHtml names every ticket and #367, shows not run, escapes the notes and shows the A time table', (t) => {
  const r = row(9001);
  r.a.split = { plan: { claude: { total: 300, cost: 0.4, costSource: 'estimate' }, min: 30 }, run: { claude: { cost: 1.6 }, min: 50 } };
  r.a.tests = { calls: 4, queueSec: 600, runSec: 1200, unsplitSec: 300, unsplit: 1, remote: 1, multiPart: 0, fullRuns: 1, scope: [{ k: 116, n: 12 }], unitFiles: 300 };
  r.b.quality.hidden.failures = [{ file: 'src/a.test.mjs', name: 'a is 2', cls: 'behaviour', line: 'Expected values to be strictly equal:' }];
  const rows = [r, { ticket: 9002, pr: 9003, slug: 's2', a: null, b: null, notRun: true }];
  const html = reportHtml({ round: 1, rows, rule: stopRule(rows), notes: '# What works\n\n- Ana <script>alert(1)</script>\n\nA plain line.' });
  assert.match(html, /<title>A\/B test round 1: #9001, #9002 \(#367\)<\/title>/);
  assert.match(html, /<h1>A\/B test round 1: #9001, #9002 \(#367\)<\/h1>/);
  assert.match(html, /not run/);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<td>10<\/td><td>20<\/td><td>5<\/td><td>14 %<\/td>/); // queue, run and unsplit minutes, unsplit share
  assert.match(html, /116 of 300 for 12 changed/);
  r.a.tests.noEnd = 2;
  assert.match(reportHtml({ round: 1, rows, rule: stopRule(rows), notes: '' }), /<td>14 % \+ 2 calls of unknown time<\/td>/);
  assert.match(html, /The plan minutes are the active minutes of the planning windows \(a gap over 10 min with no open call counts 10\)\./);
  assert.match(html, /<td>#9002<\/td><td colspan="13" class="miss">not run<\/td>/);
  assert.match(html, /<th>Run min<\/th><th>Paused min<\/th><th>Plan min<\/th>/);
  // an old A file with no activeMin: the run and plan minutes are its min values
  assert.match(html, /<td>#9001<\/td><td>50<\/td><td>n\/a<\/td><td>30<\/td>/);
  assert.match(html, /plan ≈\$0\.4/);
  assert.match(html, /behaviour: <code>src\/a\.test\.mjs<\/code> a is 2 — Expected values to be strictly equal:/);
  assert.match(html, /Stop rule: not decided/);
});

test('notesHtml makes headings, bullets and paragraphs', () => {
  assert.equal(notesHtml('# A\n## B\n- one\n- two\n\nline 1\nline 2'), '<h2>A</h2>\n<h3>B</h3>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>\n<p>line 1 line 2</p>');
});

test('stopRule with minCounted 4 and winShare 2/3 needs ceil(2/3 of the counted tickets) review wins', () => {
  const opts = { minCounted: 4, winShare: 2 / 3 };
  const withLosses = (n, losses) => Array.from({ length: n }, (_, i) => row(9001 + i, i < losses ? { highA: 0, highB: 1 } : {}));
  // 5 counted: 4 wins pass, 3 fail
  assert.equal(stopRule(withLosses(5, 1), opts).result, 'go');
  const five3 = stopRule(withLosses(5, 2), opts);
  assert.equal(five3.result, 'stop');
  assert.match(five3.why.join('\n'), /on 3 tickets, below 4/);
  // 4 counted: 3 wins pass, 2 fail
  assert.equal(stopRule(withLosses(4, 1), opts).result, 'go');
  assert.equal(stopRule(withLosses(4, 2), opts).result, 'stop');
  // 3 counted: below minCounted
  const three = stopRule(withLosses(3, 0), opts);
  assert.equal(three.result, 'not decided');
  assert.match(three.why[0], /3 of 4 tickets count/);
  // 5 rows, 1 not counted: the wins count only the 4 counted rows (3 of 4 pass)
  const rows = withLosses(4, 1);
  rows.push(row(9005, { unjudged: 1 }));
  const r = stopRule(rows, opts);
  assert.equal(r.counted, 4);
  assert.equal(r.reviewWins, 3);
  assert.equal(r.result, 'go', r.why.join('; '));
});

test('stopRule with no options keeps the phase 1 results', () => {
  const rows = six();
  rows[0] = row(9001, { highA: 0, highB: 1 });
  rows[1] = row(9002, { highA: 0, highB: 1 });
  assert.equal(stopRule(rows).reviewWins, 4);
  assert.equal(stopRule(rows).result, 'go');
  assert.equal(stopRule(six().slice(0, 4)).result, 'not decided');
});

test('crossSummary gives the medians per key and over all rows, plus the sums', () => {
  const web = [12, 14, 16, 18].map((ratio, i) => row(9001 + i, { ratio }));
  const api = [20, 22, 24, 26].map((ratio, i) => row(9101 + i, { ratio }));
  web[0].b.setup = { sec: 120, ok: true, cmd: 'pnpm install', endedAt: 1 };
  api[0].b.setup = { sec: 60, ok: true, cmd: 'pnpm install', endedAt: 1 };
  api[1].b.quality.hidden.excluded = [{ file: 'test/a.spec.ts', name: 'Ana fails at the merge too' }];
  const s = crossSummary({ web, api });
  assert.equal(s.perKey.web.ratio, 15);
  assert.equal(s.perKey.api.ratio, 23);
  assert.equal(s.all.ratio, 19);
  assert.equal(s.perKey.web.counted, 4);
  assert.equal(s.perKey.web.result, 'go', s.perKey.web.why.join('; '));
  assert.equal(s.all.counted, 8);
  assert.equal(s.all.result, 'go', s.all.why.join('; '));
  assert.equal(s.all.costA, 16);
  // B: 0.2 of its own plus the planning 0.1 of A, on 8 rows
  assert.ok(Math.abs(s.all.costB - 2.4) < 1e-9);
  assert.deepEqual(s.all.costBOf, { sum: s.all.costB, measured: 8, of: 8 });
  assert.equal(s.all.setupMin, 3);
  assert.equal(s.perKey.api.excluded, 1);
  assert.equal(s.all.unjudged, 0);
  // 7 counted tickets over all: below 8
  assert.equal(crossSummary({ web, api: api.slice(0, 3) }).all.result, 'not decided');
});

test('targetRows reads <root>/<key>/<pr>/ for each ticket of the target', (t) => {
  const root = folder(t);
  writeTargets(root, { web: { root: '/tmp/made-up/shop-web', tickets: [{ pr: 1220, slug: '20261201-100000-ana-web' }, { pr: 1230, slug: '20261202-100000-ana-web' }] } });
  const r = row(1220);
  put(path.join(root, 'web'), 1220, 'a-1', r.a);
  put(path.join(root, 'web'), 1220, 'b-1', r.b);
  const [x, y] = targetRows({ root, key: 'web' });
  assert.equal(x.ticket, 1220);
  assert.equal(x.pr, 1220);
  assert.equal(x.bn, 1);
  assert.equal(y.notRun, true);
  assert.deepEqual(ticketRow({ dir: path.join(root, 'web', '1220'), ticket: 1220, pr: 1220, slug: 's' }).bn, 1);
});

test('targetsReportHtml has one section per key in order, the title with both keys and #368, and no root path', (t) => {
  const root = folder(t);
  const marker = '/tmp/made-up/ROOT-MARKER-shop';
  writeTargets(root, {
    api: { root: `${marker}-api`, tickets: [{ pr: 77, slug: '20261201-100000-ana-api' }] },
    web: { root: `${marker}-web`, tickets: [{ pr: 1220, slug: '20261201-100000-ana-web' }, { pr: 1230, slug: '20261202-100000-ana-web' }] },
  });
  const r = row(1220);
  r.b.quality.hidden.unjudgedFiles = [{ file: 'src/__tests__/b.test.ts', code: 1, line: 'Cannot find module' }];
  r.b.quality.hidden.excluded = [{ file: 'src/__tests__/a.test.ts', name: 'Ana sees the cart' }];
  put(path.join(root, 'web'), 1220, 'a-1', r.a);
  put(path.join(root, 'web'), 1220, 'b-1', r.b);
  const file = writeTargetsReport({ root, keys: ['api', 'web'], notes: '# Notes\nAna Example' });
  assert.equal(file, path.join(root, 'report', 'phase-2.html'));
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<title>A\/B test phase 2: api, web \(#368\)<\/title>/);
  const sections = [...html.matchAll(/<section id="target-([a-z]+)">/g)].map((m) => m[1]);
  assert.deepEqual(sections, ['api', 'web']);
  assert.match(html, /not run/);
  assert.match(html, /src\/__tests__\/b\.test\.ts<\/code> — Cannot find module/);
  assert.match(html, /src\/__tests__\/a\.test\.ts<\/code> Ana sees the cart/);
  assert.match(html, /Stop rule of all targets/);
  assert.ok(!html.includes('ROOT-MARKER'));
  assert.ok(!html.includes(root));
  // the page function alone gives the same sections
  const byKey = { web: [r] };
  assert.match(targetsReportHtml({ keys: ['web'], byKey, summary: crossSummary(byKey) }), /<section id="target-web">/);
});

/** The text of the row `name` of the first ticket table of `html`, cells joined with `|`. */
const rowText = (html, name) => {
  const m = html.match(new RegExp(`<tr><th>${name}</th>(.*?)</tr>`));
  return m ? [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map((x) => x[1]).join(' | ') : null;
};

/** A row in the shape of round 1 #290: A 31.7M tokens with its planning of 7.5M, B 0.9M flow tokens, a no-plan B b-1. */
const row290 = () => {
  const r = row(9001);
  r.a.claude = { total: 31.6e6, cost: 40 };
  r.a.codex = { total: 0.1e6, sessions: 2, unmeasured: 0 };
  r.a.wallMin = 300; r.a.activeMin = 120;
  r.a.split.plan = { claude: { total: 7.5e6, cost: 6 }, codex: { total: 0, sessions: 0, unmeasured: 0 }, activeMin: 30,
    sessions: [{ sessionId: 'chat-ana', from: '2026-01-05T09:00:00.000Z', to: '2026-01-05T09:30:00.000Z', notes: ['no skill-1-plan line before the plan Write, the window starts at the last typed user line'] },
      { sessionId: 'lead-ana', from: '2026-01-05T09:40:00.000Z', to: '2026-01-05T09:50:00.000Z', notes: [] }] };
  r.b.claude = { total: 0.9e6, cost: 1 };
  r.b.wallMin = 40; r.b.activeMin = 12;
  r.b.leak = { suspect: false, lines: [] }; r.b.leakBefore = { suspect: true, lines: ['Bash: ls ../..'] };
  r.bTextN = 1;
  r.bText = { ...r.b, plan: null, claude: { total: 2.5e6, cost: 2 }, wallMin: 60, leak: { suspect: true, lines: ['Bash: cat ../../../ticket.json'] }, leakBefore: { suspect: false, lines: [] } };
  delete r.bText.activeMin;
  return r;
};

test('variantTotal adds the planning of A to a run with a plan, field by field, and nothing to a run with no plan', () => {
  const r = row290();
  const t = variantTotal(r.b, r);
  assert.equal(t.claude, 8.4e6);
  assert.equal(t.tokens, 8.4e6);
  assert.equal(t.cost, 7);
  assert.equal(t.min, 42);
  assert.equal(t.wall, false);
  assert.deepEqual(planningOf(r), { claude: 7.5e6, cost: 6, codex: 0, activeMin: 30 });
  const text = variantTotal(r.bText, r);
  assert.equal(text.planning, null);
  assert.equal(text.claude, 2.5e6);
  assert.equal(text.cost, 2);
  assert.equal(text.min, 60);
  assert.equal(text.wall, true);
  // a planning with tokens and a null cost: the tokens get the planning, the cost is null, never the flow cost alone
  r.a.split.plan.claude.cost = null;
  const noCost = variantTotal(r.b, r);
  assert.equal(noCost.claude, 8.4e6);
  assert.equal(noCost.cost, null);
  // no A: every planning field is null, so every total of the plan run is null
  assert.deepEqual(planningOf({ a: null }), { claude: null, cost: null, codex: null, activeMin: null });
  assert.equal(variantTotal(r.b, { a: null }).tokens, null);
});

test('the ticket table adds the planning to the plan run only: ratio 3.8, flow + planning, minutes, leak and the planning windows', () => {
  const r = row290();
  const html = reportHtml({ round: 1, rows: [r], rule: stopRule([r]), notes: '' });
  // A 31.7M ÷ (0.9M + 7.5M) = 3.8, not 31.7M ÷ 0.9M = 35.2; the no-plan run keeps its own tokens: 31.7M ÷ 2.5M = 12.7
  assert.equal(rowText(html, 'A ÷ B tokens'), '— | 3.8x | 12.7x');
  assert.ok(Math.abs(stopRule([r], { minCounted: 1 }).ratio - 31.7 / 8.4) < 1e-9);
  // the A column is not changed: its totals already hold its planning
  assert.equal(rowText(html, 'Claude tokens'), '31.6M | 8.4M (flow 900k + planning 7.5M) | 2.5M');
  assert.equal(rowText(html, 'Codex tokens'), '100k | 0 (flow 0 + planning 0) | 0');
  assert.equal(rowText(html, 'Cost'), '$40 (run $n/a + plan ≈$6) | $7 (flow $1 + planning ≈$6) | $2');
  assert.equal(rowText(html, 'Minutes'), '120 (wall 300) | 42 (flow 12 (wall 40) + planning 30) | 60');
  assert.equal(rowText(html, 'Leak'), 'n/a | no leak (before: leak suspected) | leak suspected (before: no leak)');
  assert.match(html, /<p>Planning windows:<\/p><ul class="windows"><li><code>chat-ana<\/code> 2026-01-05T09:00:00\.000Z to 2026-01-05T09:30:00\.000Z \(no skill-1-plan line before the plan Write, the window starts at the last typed user line\)<\/li><li><code>lead-ana<\/code> 2026-01-05T09:40:00\.000Z to 2026-01-05T09:50:00\.000Z<\/li><\/ul>/);
  // an old B file with no activeMin: its wall minutes plus the planning minutes, marked (wall)
  delete r.b.activeMin;
  delete r.a.activeMin;
  r.a.split.plan.claude.cost = null;
  const old = reportHtml({ round: 1, rows: [r], rule: stopRule([r]), notes: '' });
  assert.equal(rowText(old, 'Minutes'), '300 | 70 (wall) (flow 40 (wall) + planning 30) | 60');
  assert.equal(rowText(old, 'Cost'), '$40 | n/a | $2');
  assert.equal(rowText(old, 'Claude tokens'), '31.6M | 8.4M (flow 900k + planning 7.5M) | 2.5M');
  r.a.split.plan.sessions = [];
  assert.match(reportHtml({ round: 1, rows: [r], rule: stopRule([r]), notes: '' }), /<p class="miss">Planning windows: none<\/p>/);
});

test('the targets summary shows n/a (k of n measured) for a cost sum with one null value, per target and over all', () => {
  const web = [row(9001), row(9002)];
  web[1].a.split.plan.claude.cost = null;
  const byKey = { web };
  const summary = crossSummary(byKey);
  assert.equal(summary.perKey.web.costB, null);
  assert.deepEqual(summary.perKey.web.costBOf, { sum: null, measured: 1, of: 2 });
  assert.equal(summary.all.costB, null);
  assert.equal(summary.perKey.web.costA, 4);
  const html = targetsReportHtml({ keys: ['web'], byKey, summary });
  assert.match(html, /<tr><th>B cost \(flow \+ planning\)<\/th><td>n\/a \(1 of 2 measured\)<\/td><td>n\/a \(1 of 2 measured\)<\/td><\/tr>/);
  assert.match(html, /<tr><th>A cost<\/th><td>\$4<\/td><td>\$4<\/td><\/tr>/);
  assert.deepEqual(nullSum([1, 2]), { sum: 3, measured: 2, of: 2 });
  assert.deepEqual(nullSum([]), { sum: 0, measured: 0, of: 0 });
});

test('writeReport writes report/round-<n>.html below the root', (t) => {
  const root = folder(t);
  const file = writeReport({ root, round: 1, notes: 'n', tickets: [{ ticket: 9001, pr: 9002, slug: 's' }] });
  assert.equal(file, path.join(root, 'report', 'round-1.html'));
  assert.ok(existsSync(file));
  assert.match(readFileSync(file, 'utf8'), /#9001/);
});
