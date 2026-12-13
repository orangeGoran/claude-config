// Tests of the 📊 Usage pane view (features/insights/run-usage-view.js), with made-up run numbers.
//
//   node --test apps/dashboard/features/insights/run-usage-view.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runUsageRows, runUsageTiles, runUsageHtml, cacheHit, waitMin, changeTile } from './run-usage-view.js';

const tok = (cacheRead, output = 100) => ({ input: 10, cacheWrite: 50, cacheRead, output });
const row = (name, cost, wall, active, extra = {}) => ({ name, tokens: tok(1000), cost, wall, active, maxContext: 1000, codex: null, ...extra });
// the step rows as runStats() gives them: the verify subtotal row comes right before its sub-steps
const STATS = {
  claude: { tokens: { input: 50, cacheWrite: 1900, cacheRead: 52500, output: 330 }, total: 54780, cost: 30, costSource: 'model_usage' },
  runMin: 135.1, sessionMin: 134.8, codexWhy: null, notes: [], topFiles: [{ path: 'src/<a>.js', reads: 2, largest: 1200, tokens: 2400, carried: 9000 }],
  codex: { sessions: [{ step: 'verify › code-review' }, { step: 'verify › code-review' }], total: 512000, cached: 412000, output: 3500, unmeasured: 0 },
  steps: [
    row('preflight', 1, 1, 0.8),
    row('implement', 6, 22, 22),
    row('verify', 15, 63, 42, { subtotal: true, codex: { total: 512000, sessions: 2, unmeasured: 0 } }),
    row('verify › setup', 3, 25, 17),
    row('verify › code-review', 9, 24, 24, { codex: { total: 512000, sessions: 2, unmeasured: 0 } }),
    row('verify › test-review', 3, 14, 1),
    row('ship', 8, 3.5, 3.5),
  ],
};

test('runUsageRows: sub-steps go under their top row, the shares use the top rows only, and the total row counts verify once', () => {
  const { rows, total, biggest } = runUsageRows(STATS.steps);
  assert.deepEqual(rows.map((r) => r.name), ['preflight', 'implement', 'verify', 'ship']);
  assert.deepEqual(rows[2].subs.map((r) => r.name), ['verify › setup', 'verify › code-review', 'verify › test-review']);
  assert.equal(total.cost, 30, '1 + 6 + 15 + 8: the sub-steps are not added again');
  assert.equal(rows[2].share, 0.5);
  assert.equal(rows[2].subs[1].share, 0.3, 'a sub-step share is of the same total');
  assert.equal(total.wall, 89.5);
  assert.equal(total.wait.toFixed(1), '21.2', 'waits: preflight 0.2, verify 21, ship 0');
  assert.equal(total.codex, 512000, 'the Codex total counts the verify subtotal once');
  assert.equal(biggest.name, 'verify');
});

test('runUsageRows: a Codex-only row (no cost, no minutes) gives no share and does not make the sums n/a; no steps gives an empty view', () => {
  const { rows, total } = runUsageRows([row('implement', 2, 5, 4), row('codex (other)', null, null, null, { tokens: tok(0, 0), codex: { total: 700, sessions: 1, unmeasured: 0 } })]);
  assert.equal(rows[1].share, null);
  assert.equal(total.cost, 2);
  assert.equal(total.wall, 5);
  assert.equal(total.codex, 700);
  const empty = runUsageRows([]);
  assert.equal(empty.total.cost, null);
  assert.equal(empty.biggest, null);
});

test('waitMin and cacheHit: wall minus active (never below 0), cache read share of the input, null when unknown', () => {
  assert.equal(waitMin({ wall: 38.3, active: 25.9 }).toFixed(1), '12.4');
  assert.equal(waitMin({ wall: 3, active: 3.2 }), 0);
  assert.equal(waitMin({ wall: null, active: 3 }), null);
  assert.equal(cacheHit({ input: 10, cacheWrite: 30, cacheRead: 60, output: 5 }), 0.6);
  assert.equal(cacheHit({ input: 0, cacheWrite: 0, cacheRead: 0, output: 5 }), null);
  assert.equal(cacheHit(null), null);
});

test('runUsageTiles: cost, run time, tokens with cache hit, Codex sessions, biggest step; Codex not measured gives its reason', () => {
  const t = runUsageTiles(STATS);
  assert.deepEqual(t.map((x) => x.k), ['Cost', 'Run time', 'Claude tokens', 'Codex tokens', 'Biggest step']);
  assert.equal(t[0].v, '$30.00');
  assert.equal(t[1].s, 'sessions 134.8 min');
  assert.equal(t[2].s, '96% cache hit');
  assert.equal(t[3].s, '2 sessions');
  assert.deepEqual([t[4].v, t[4].s], ['verify', '50% of the cost']);
  const noCodex = runUsageTiles({ ...STATS, codex: null, codexWhy: 'no Worktree line in the report' });
  assert.deepEqual([noCodex[3].v, noCodex[3].s], ['—', 'not measured (no Worktree line in the report)']);
  const noClaude = runUsageTiles({ ...STATS, claude: null, steps: [] });
  assert.equal(noClaude[0].v, 'n/a');
  assert.equal(noClaude[2].s, 'no cache data');
});

test('runUsageHtml: tiles, a bar per row, hidden sub-steps until their fold is open, a total row, escaped file paths, open folds kept', () => {
  const h = runUsageHtml({ stats: STATS, notes: ['Note of Ana <b>'] });
  assert.equal((h.match(/class="inskpi"/g) || []).length, 5);
  assert.match(h, /<tr class="rugrp"><td class="run"><button class="rufold" data-rugrp="verify" aria-expanded="false"><svg class="ico"[^>]*><path d="M9\.5 6l6 6-6 6"\/><\/svg>verify<\/button>/);
  assert.equal((h.match(/<tr class="rusub" hidden data-rusub="verify">/g) || []).length, 3);
  assert.match(h, /<td class="run">setup<\/td>/, 'a sub-step shows its short name');
  assert.match(h, /<tr class="rutotal"><td class="run">Total<\/td><td><\/td><td>\$30\.00<\/td>/);
  assert.match(h, /style="width:50\.0%"/);
  assert.match(h, /class="ruwarn"[^>]*>13</, 'verify › test-review waited 13 min');
  assert.match(h, /src\/&lt;a&gt;\.js/);
  assert.match(h, /Note of Ana &lt;b&gt;/);
  assert.doesNotMatch(h, /<details[^>]* open>/);
  const open = runUsageHtml({ stats: STATS, notes: [] }, new Set(['verify', 'box:notes']));
  assert.match(open, /aria-expanded="true"><svg class="ico"[^>]*><path d="M6 9\.5l6 6 6-6"\/><\/svg>verify/);
  assert.equal((open.match(/<tr class="rusub" data-rusub="verify">/g) || []).length, 3);
  assert.match(open, /data-rubox="notes" open>/);
  assert.match(open, /data-rubox="files">/);
  assert.match(runUsageHtml({}), /No usage data/);
});

test('changeTile: lines, files and the cost per 100 changed lines; n/a on a failed read; no tile without a PR', () => {
  assert.deepEqual(changeTile({ pr: 254, additions: 120, deletions: 30, files: 4 }, 15),
    { k: 'Change size', v: '+120 −30', s: 'PR #254 · 4 files · $10.00 / 100 lines' });
  assert.deepEqual(changeTile({ pr: 7, error: 'cannot read PR #7' }, 15), { k: 'Change size', v: 'n/a', s: 'cannot read PR #7' });
  assert.equal(changeTile(null, 15), null);
  assert.equal(runUsageTiles(STATS).length, 5);
  assert.equal(runUsageTiles(STATS, runUsageRows(STATS.steps), { pr: 1, additions: 1, deletions: 0, files: 1 }).at(-1).v, '+1 −0');
  assert.match(runUsageHtml({ stats: STATS, change: { pr: 254, additions: 120, deletions: 30, files: 4 } }), /\+120 −30/);
});
