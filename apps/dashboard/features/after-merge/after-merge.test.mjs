import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterMergeSteps, loadAfterMerge, saveAfterMerge, addEntry, tickEntry, dropEntry, afterMergeFile, AFTER_MERGE_MAX } from './after-merge.mjs';
import { afterMergeRoutes } from './routes.mjs';
import { pageCss } from '../../page/styles.mjs';
import { afterMergeCards, afterMergeCardHtml, afterMergeCopyText } from './card.js';

const BOX = ['## After merge', '> [!IMPORTANT]', '> Do these steps by hand after you merge:'];
const body = (...section) => ['## Summary', 'Text.', '', '## Needs you', 'Needs you: none.', '', ...section, '',
  '## Findings', '- F1 open: a thing. Why: later', '', 'Checks: all passed'].join('\n');

test('afterMergeSteps: the steps of the box, and nothing of the next section', () => {
  const b = body(...BOX, '> - Add the `sprint/**` rulesets in api and web.', '> - Run the live proof (plan step 7).', '', 'Refs #7', 'Done: a. Open: b');
  assert.deepEqual(afterMergeSteps(b), ['Add the `sprint/**` rulesets in api and web.', 'Run the live proof (plan step 7).']);
});

test('afterMergeSteps: the old plain shape, None, ticket lines, CRLF and no section', () => {
  assert.deepEqual(afterMergeSteps(body('## After merge', '- Restart the service.', '- To be closed after staging QA: #4')), ['Restart the service.']);
  assert.deepEqual(afterMergeSteps(body('## After merge', 'None')), []);
  assert.deepEqual(afterMergeSteps(body('## After merge', 'None', '', 'To be closed after staging QA: #4')), []);
  assert.deepEqual(afterMergeSteps(body(...BOX, '> - Restart.').replace(/\n/g, '\r\n')), ['Restart.']);
  assert.deepEqual(afterMergeSteps('## Summary\n- not a step'), []);
  assert.deepEqual(afterMergeSteps(null), []);
  // the section ends at the Checks line and at the details block (the Findings lines are not steps)
  assert.deepEqual(afterMergeSteps('## After merge\n- Restart.\nChecks: all passed\n- no'), ['Restart.']);
  assert.deepEqual(afterMergeSteps('## After merge\n- Restart.\n<details>\n- no'), ['Restart.']);
});

test('store: add once, tick, and the entry goes away when every step is done', () => {
  const pr = { number: 12, title: 'Sprint rules', url: 'https://github.com/example/acme/pull/12', mergedAt: '2026-12-14T10:00:00Z' };
  assert.equal(addEntry([], 'acme-api', pr, []), null, 'no step: no entry');
  const one = addEntry([], 'acme-api', pr, ['A.', 'B.']);
  assert.equal(one.length, 1);
  assert.deepEqual(one[0].steps, [{ text: 'A.', done: false }, { text: 'B.', done: false }]);
  assert.equal(addEntry(one, 'acme-api', pr, ['A.']), null, 'the same PR again: no change');
  const half = tickEntry(one, 12, 0, true);
  assert.deepEqual(half[0].steps.map((s) => s.done), [true, false]);
  assert.deepEqual(tickEntry(half, 12, 0, false)[0].steps.map((s) => s.done), [false, false], 'untick');
  assert.deepEqual(tickEntry(half, 12, 1, true), [], 'all done: the entry goes away');
  assert.equal(tickEntry(one, 99, 0, true), null);
  assert.equal(tickEntry(one, 12, 5, true), null);
  let many = [];
  for (let n = 1; n <= AFTER_MERGE_MAX + 3; n++) many = addEntry(many, 'p', { ...pr, number: n }, ['x']);
  assert.equal(many.length, AFTER_MERGE_MAX);
  assert.equal(many[0].number, 4, 'the oldest go first');
});

test('store file: save and load; a broken file reads as empty', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'am-'));
  try {
    const proj = { name: 'acme-api', stateDir: path.join(dir, 'state') };
    assert.deepEqual(loadAfterMerge(proj), []);
    saveAfterMerge(proj, addEntry([], 'acme-api', { number: 3 }, ['A.']));
    assert.equal(loadAfterMerge(proj)[0].number, 3);
    writeFileSync(afterMergeFile(proj), '{ broken');
    assert.deepEqual(loadAfterMerge(proj), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** A route area with a fake gh that answers `answer` ({ ok, out }) and counts its calls. */
function area(answer) {
  const calls = [];
  let invalidated = 0;
  const ctx = { gh: async (proj, args) => { calls.push(args); return answer; }, invalidateState: () => { invalidated++; },
    json: (res, code, obj) => { res.code = code; res.body = obj; } };
  return { a: afterMergeRoutes(ctx), calls, invalidated: () => invalidated };
}
const prJson = (over = {}) => JSON.stringify({ body: body(...BOX, '> - Restart.', '> - QA on staging.'), title: 'Login', url: 'https://github.com/example/acme/pull/5',
  mergedAt: '2026-12-14T10:00:00Z', assoc: 'OWNER', ...over });

test('onMerged: stores the steps once; a failed read, an outside author or no steps store nothing', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'am-'));
  try {
    const proj = { name: 'acme-web', stateDir: path.join(dir, 'state') };
    const ok = area({ ok: true, out: prJson() });
    assert.equal(await ok.a.onMerged(proj, { number: 5 }), true);
    assert.equal(ok.calls[0][1], 'repos/{owner}/{repo}/pulls/5');
    assert.equal(ok.invalidated(), 1);
    const saved = loadAfterMerge(proj);
    assert.deepEqual(saved.map((e) => [e.project, e.number, e.title, e.steps.length]), [['acme-web', 5, 'Login', 2]]);
    assert.equal(await ok.a.onMerged(proj, { number: 5 }), false, 'the second event of the same PR: no read, no change');
    assert.equal(ok.calls.length, 1);
    for (const [why, answer] of [['gh failed', { ok: false, output: 'gh failed' }], ['bad JSON', { ok: true, out: 'nope' }],
      ['outside author', { ok: true, out: prJson({ assoc: 'NONE' }) }], ['not merged', { ok: true, out: prJson({ mergedAt: null }) }],
      ['no steps', { ok: true, out: prJson({ body: body('## After merge', 'None') }) }]]) {
      assert.equal(await area(answer).a.onMerged(proj, { number: 6 }), false, why);
    }
    assert.deepEqual(loadAfterMerge(proj).map((e) => e.number), [5]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('POST /api/after-merge: ticks a step, removes a done entry, and refuses a bad body', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'am-'));
  try {
    const proj = { name: 'acme-web', stateDir: path.join(dir, 'state') };
    saveAfterMerge(proj, addEntry([], 'acme-web', { number: 5 }, ['A.', 'B.']));
    const { a, invalidated } = area(null);
    const route = a.routes.find((r) => r.path === '/api/after-merge');
    assert.equal(route.method, 'POST');
    const call = async (b, p = proj) => { const res = {}; await route.handler({ res, b, proj: p }); return res; };
    assert.equal((await call({ number: 5, step: 0 })).code, 400, 'no done');
    assert.equal((await call({ number: 5, step: 0, done: true }, null)).code, 400, 'no project');
    assert.equal((await call({ number: 9, step: 0, done: true })).code, 404);
    const r1 = await call({ number: 5, step: 0, done: true });
    assert.equal(r1.code, 200);
    assert.deepEqual(r1.body.open.steps.map((s) => s.done), [true, false]);
    assert.deepEqual(a.openOf(proj)[0].steps.map((s) => s.done), [true, false]);
    assert.equal(invalidated(), 1, 'a tick tells the state cache');
    const r2 = await call({ number: 5, step: 1, done: true });
    assert.equal(r2.body.open, null);
    assert.deepEqual(a.openOf(proj), []);
    assert.ok(JSON.parse(readFileSync(afterMergeFile(proj), 'utf8')).entries.length === 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('card: one card per open entry; a muted project, a hidden card and a done entry show none; the text is escaped', () => {
  const entry = (number, steps) => ({ number, title: 'T <b>', url: 'https://github.com/example/acme/pull/' + number, steps });
  const projects = [
    { name: 'acme-api', afterMerge: [entry(1, [{ text: 'Add <script>', done: false }, { text: 'Done one', done: true }]), entry(2, [{ text: 'x', done: true }])] },
    { name: 'acme-web', mute: true, afterMerge: [entry(3, [{ text: 'y', done: false }])] },
    { name: 'acme-docs', afterMerge: [entry(4, [{ text: 'z', done: false }])] },
    { name: 'acme-old' },
  ];
  const cards = afterMergeCards(projects, (n) => n === 'acme-web', new Set(['acme-docs#4']));
  assert.deepEqual(cards.map((c) => c.key), ['acme-api#1']);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = afterMergeCardHtml(cards[0], esc, (s) => esc(s).replace(/"/g, '&quot;'), () => 'api');
  assert.ok(html.includes('PR #1 merged: 1 step left'), html);
  assert.ok(html.includes('Add &lt;script&gt;') && !html.includes('<script>'), 'step text escaped');
  assert.ok(html.includes('T &lt;b&gt;'), 'title escaped');
  assert.ok(html.includes('<li class="done"><input type="checkbox" data-amstep="1" checked aria-label="Step 2 done">'), 'a done step is ticked');
  assert.ok(!html.includes('<label'), 'only the box ticks a step: no label wraps the step text, so a click on the text does not tick it');
  assert.ok(html.includes('href="https://github.com/example/acme/pull/1"'));
  assert.ok(html.includes('data-amhide'), 'the – button');
});

test('copy: a step button per step and Copy steps; the text names the PR and its link', () => {
  const e = { number: 7, title: 'Fix it', url: 'https://github.com/example/acme/pull/7', steps: [{ text: 'Post the comment on #5.', done: false }, { text: 'Old', done: true }, { text: 'Restart.', done: false }] };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = afterMergeCardHtml({ key: 'acme-api#7', project: 'acme-api', entry: e }, esc, esc, () => 'api');
  assert.ok(html.includes('data-amcopy="0"') && html.includes('data-amcopy="2"') && html.includes('data-amcopy="all"'));
  assert.equal(afterMergeCopyText('acme-api', e, 0), 'After-merge step of acme-api PR #7 (Fix it): https://github.com/example/acme/pull/7\n\nPost the comment on #5.');
  assert.equal(afterMergeCopyText('acme-api', e, null), 'After-merge steps of acme-api PR #7 (Fix it): https://github.com/example/acme/pull/7\n\n1. Post the comment on #5.\n2. Restart.');
});

test('POST /api/after-merge close: removes the entry with open steps, 404 for an unknown PR, and refreshes the state', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'am-'));
  try {
    const proj = { name: 'acme-web', stateDir: path.join(dir, 'state') };
    saveAfterMerge(proj, addEntry(addEntry([], 'acme-web', { number: 5 }, ['A.', 'B.']), 'acme-web', { number: 6 }, ['C.']));
    const { a, invalidated } = area(null);
    const route = a.routes.find((r) => r.path === '/api/after-merge');
    const call = async (b) => { const res = {}; await route.handler({ res, b, proj }); return res; };
    assert.equal((await call({ number: 9, close: true })).code, 404);
    assert.equal((await call({ number: 5, close: 'yes' })).code, 400, 'close must be true');
    assert.equal(invalidated(), 0);
    assert.equal((await call({ number: 5, close: true })).code, 200);
    assert.deepEqual(a.openOf(proj).map((e) => e.number), [6]);
    assert.equal(invalidated(), 1, 'the state cache is told');
    assert.equal(dropEntry([], 5), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('card: the × button closes for good, the – button folds', () => {
  const e = { number: 7, title: '', url: '', steps: [{ text: 'A', done: false }] };
  const html = afterMergeCardHtml({ key: 'acme-api#7', project: 'acme-api', entry: e }, String, String, () => 'api');
  assert.ok(html.includes('data-amclose') && html.includes('data-amhide'));
  assert.ok(html.includes('aria-expanded="true"') && html.includes('data-amstep="0"'), 'an open card shows its steps');
});

test('card: a folded card stays on screen as its title line, with + to open it and × to close it', () => {
  const projects = [{ name: 'acme-api', afterMerge: [{ number: 7, title: 'Fix it', url: '', steps: [{ text: 'Restart.', done: false }, { text: 'B', done: false }] }] }];
  const cards = afterMergeCards(projects, () => false, new Set(), new Set(['acme-api#7']));
  assert.deepEqual(cards.map((c) => [c.key, c.folded]), [['acme-api#7', true]], 'a folded card is not dropped');
  const html = afterMergeCardHtml(cards[0], String, String, () => 'api');
  assert.ok(html.includes('amcard folded') && html.includes('PR #7 merged: 2 steps left') && html.includes('Fix it'), html);
  assert.ok(!html.includes('data-amstep') && !html.includes('Restart.'), 'no steps while folded');
  assert.ok(html.includes('aria-expanded="false"') && html.includes('>+</button>') && html.includes('data-amclose'));
  assert.equal(afterMergeCards(projects, () => false, new Set())[0].folded, false, 'without a fold the card is open');
});

test('the after-merge cards show only in the open tray of the 🔔 pill', () => {
  assert.match(pageCss(), /#toasts:not\(\.tray\) #amList \{ display:none; \}/);
});

test('card stack: the after-merge cards and the alert cards share one scroll area that fits the window', () => {
  const css = pageCss(), rule = (sel) => (css.match(new RegExp('^ *' + sel + ' \\{([^}]*)\\}', 'm')) || [])[1] || '';
  assert.match(rule('#toasts'), /max-height:calc\(100vh - \d+px\); overflow-y:auto;/);
  for (const list of ['#toastList', '#amList']) {
    assert.ok(rule(list), list + ' has a rule');
    assert.doesNotMatch(rule(list), /max-height|overflow/, list + ' does not scroll on its own');
  }
});
