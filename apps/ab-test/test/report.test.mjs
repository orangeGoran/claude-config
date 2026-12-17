// Tests of report.mjs: the stop rule, the pass rate, the B run that a round row picks, and the HTML page.
// Made-up data only (tickets 9001 to 9006, "Ana Example").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stopRule, passRateOf, roundRows, reportHtml, notesHtml, writeReport, median } from '../report.mjs';
import { folder } from './ab-helpers.mjs';

const finding = (severity) => ({ severity, title: 'Ana breaks the button', file: 'src/a.mjs' });

/** A row of roundRows() that counts: A has 1000 × `ratio` tokens, B 1000; B passes `pass` with `behaviour` failures. */
const row = (ticket, { ratio = 14, pass = 19, behaviour = 1, shape = 0, unjudged = 0, highA = 1, highB = 0, aTotal, aCodex, bn = 2 } = {}) => {
  const findA = Array.from({ length: highA }, () => finding('high'));
  const findB = Array.from({ length: highB }, () => finding('high'));
  return {
    ticket, pr: ticket + 1, slug: `20260105-100000-ana-${ticket}`, bn, notRun: false,
    a: { side: 'a', status: 'merged', claude: { total: aTotal === undefined ? ratio * 1000 - 100 : aTotal, cost: 2 },
      codex: aCodex ?? { total: 100, sessions: 1, unmeasured: 0 }, split: { plan: { claude: { total: 300 } } },
      quality: { hidden: null, review: { [`b-${bn}`]: { findings: findA, better: 'b' } }, diff: { files: 2, added: 10, deleted: 1 } } },
    b: { side: 'b', status: 'done', plan: { path: '.plans/x.md', sha: 'abc' }, claude: { total: 1000, cost: 0.2 }, codex: null,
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
  assert.match(html, /think time in the planning chat/);
  assert.match(html, /plan ≈\$0\.4/);
  assert.match(html, /behaviour: <code>src\/a\.test\.mjs<\/code> a is 2 — Expected values to be strictly equal:/);
  assert.match(html, /Stop rule: not decided/);
});

test('notesHtml makes headings, bullets and paragraphs', () => {
  assert.equal(notesHtml('# A\n## B\n- one\n- two\n\nline 1\nline 2'), '<h2>A</h2>\n<h3>B</h3>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>\n<p>line 1 line 2</p>');
});

test('writeReport writes report/round-<n>.html below the root', (t) => {
  const root = folder(t);
  const file = writeReport({ root, round: 1, notes: 'n', tickets: [{ ticket: 9001, pr: 9002, slug: 's' }] });
  assert.equal(file, path.join(root, 'report', 'round-1.html'));
  assert.ok(existsSync(file));
  assert.match(readFileSync(file, 'utf8'), /#9001/);
});
