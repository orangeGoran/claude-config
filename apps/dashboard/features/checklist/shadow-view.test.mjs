// The Shadow dialog of the conductor bar (shadow-view.js): the score and the batch cards, escaped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shRecordHtml, shScoreHtml, shSecs } from './shadow-view.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const T = { esc, escA: esc };

test('shadow-view: the record and score HTML, escaped', () => {
  assert.equal(shSecs(41000), '41 s');
  assert.equal(shSecs(192000), '3.2 min');
  assert.match(shScoreHtml({ batches: 0 }, T), /No batch yet/);
  const score = shScoreHtml({ batches: 3, compared: 2, matchPct: 60, picks: { claude: 1, same: 1 }, medianMs: { claude: 40000, codex: 65000 }, diffs: [{ verb: 'resume', n: 2 }] }, T);
  assert.match(score, /60 %/);
  assert.match(score, /1 · 0 · 1 · 0/);
  assert.match(score, /resume 2×/);
  const html = shRecordHtml({ id: '1700000000000-abcd', at: 1700000000000, text: '<b>pr-merged</b>',
    claude: { status: 'done', ms: 4000, reply: 'ok' }, codex: { status: 'done', ms: 9000, reply: 'r', commands: ['node dash.mjs ledger acme'] },
    compare: { same: 1, total: 2, rows: [{ key: 'send a', claude: 'dash send a "x"', codex: 'dash send a "y"', match: 'same' }, { key: 'ask', claude: null, codex: 'dash ask acme "<go>"', match: 'codex' }] },
    pick: { pick: 'codex', why: 'asks "first"' } }, T);
  assert.match(html, /1 of 2 actions match/);
  assert.match(html, /&lt;b&gt;pr-merged/);
  assert.match(html, /&lt;go&gt;/);
  assert.match(html, /only Codex/);
  assert.match(html, /class="mini shon" data-sh-pick="codex"/);
  assert.match(html, /value="asks &quot;first&quot;"/);
  assert.match(html, /Tried in its sandbox/);
  const noBlock = shRecordHtml({ id: '1700000000000-abcd', claude: null, codex: { status: 'done', noBlock: true }, compare: null }, T);
  assert.match(noBlock, /no dash block/);
  assert.match(noBlock, /waiting for the turn/);
  // the kind: an owner message shows in full, an event batch in a fold
  const own = shRecordHtml({ id: '1700000000000-abcd', kind: 'owner', text: 'go <1>', claude: { status: 'skipped', why: 'sent while the conductor was working' }, codex: null, compare: null }, T);
  assert.match(own, /Your message/);
  assert.match(own, /<pre class="shsaid">go &lt;1&gt;<\/pre>/);
  assert.match(own, /sent while the conductor was working/);
  assert.match(noBlock, /Event batch/);
  assert.match(shScoreHtml({ batches: 2, compared: 2, matchPct: 50, byKind: { batch: 100, owner: null }, picks: {}, medianMs: {}, diffs: [] }, T), /events 100 % · your messages –/);
});
