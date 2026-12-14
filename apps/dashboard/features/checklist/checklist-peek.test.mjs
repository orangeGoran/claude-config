// Tests of the plan peek and the checklist search: the pure helpers of features/checklist/peek.js, and text checks of the page wiring (the node tests cannot click or press keys).
//
//   node --test apps/dashboard/features/checklist/checklist-peek.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { peekStep, peekTextOk, peekNeighbor, peekSyncSteps, peekState, initChecklistPeek, openPeek, bindCkSearch, ckSearch } from './peek.js';
import { pageCss } from '../../page/styles.mjs';
import { icon } from '../../page/js/icons.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
// the open plan keys of a made-up sprint (the sprints feature gives sprintPeekKeys() to peek.js in ctx; its own test is
// features/sprints/sprints-search.test.mjs): every plan of sprintOf() is open and once, so the keys are in the row order
const peekKeys = (s) => (s ? s.tickets.flatMap((t) => t.plans.map((p) => p.project + '/' + p.slug)) : []);

test('peekStep: the place of a plan and its neighbours', () => {
  assert.deepEqual(peekStep(['a', 'b', 'c'], 'b'), { i: 1, n: 3, prev: 'a', next: 'c' });
  assert.deepEqual(peekStep(['a', 'b', 'c'], 'a'), { i: 0, n: 3, prev: null, next: 'b' });
  assert.deepEqual(peekStep(['a', 'b', 'c'], 'c'), { i: 2, n: 3, prev: 'b', next: null });
  assert.deepEqual(peekStep(['a', 'b', 'c'], 'x'), { i: -1, n: 3, prev: null, next: null });
});

test('peekTextOk: only a 2xx answer with a plan text', () => {
  assert.equal(peekTextOk(200, '# Plan'), true);
  assert.equal(peekTextOk(400, '{"error":"bad request"}'), false);
  assert.equal(peekTextOk(200, '(plan not found)'), false);
});

/** A made-up sprint `name` with one ticket per open plan slug of `slugs` (project p), in that order. */
const sprintOf = (name, slugs) => ({ name, tickets: slugs.map((slug, i) => ({ ref: '#' + (i + 1), plans: [{ project: 'p', slug, step: 'planned' }] })) });

/**
 * A made-up #peekdlg in the middle of a 1440 px window (left 525, right 915) and the page parts that peek.js reads.
 * Gives the dialog, its close count, its click and close handlers, and the checklist row that a close makes blink.
 */
const fakePeek = () => {
  const on = {};
  const D = { open: true, closes: 0, innerHTML: '', addEventListener: (type, fn) => { on[type] = fn; },
    getBoundingClientRect: () => ({ left: 525, right: 915, top: 0, bottom: 900 }),
    close() { this.closes++; this.open = false; on.close(); } };
  const cls = new Set();
  const tr = { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) }, offsetWidth: 1, addEventListener() {},
    top: 400, scrolls: [], getBoundingClientRect() { return { top: this.top, bottom: this.top + 30 }; }, scrollIntoView(o) { this.scrolls.push(o); } };
  const link = { offsetParent: {}, closest: () => tr };
  globalThis.document = { addEventListener() {} };
  globalThis.window = { innerHeight: 844 };
  globalThis.CSS = { escape: (s) => s };
  initChecklistPeek({ byId: () => D, find: () => null, esc: String, escA: String, sprintPeekKeys: peekKeys });
  // every field of the shared peekState is reset (dashboard AGENTS.md): a blink of an earlier test must not carry over
  clearTimeout(peekState.blinkTimer);
  Object.assign(peekState, { sprints: [], key: 'p/a', sprint: 's', body: { querySelectorAll: (sel) => (sel === '[data-sopen="p/a"][data-peek-sprint="s"]' ? [link] : []) }, openFull: null, full: false,
    gen: 0, texts: new Map(), blinkOff: null, blinkTimer: 0 });
  // an element inside the sheet: closest() finds `self` for its own selector
  const el = (sel, self) => ({ closest: (s) => (s === sel ? self : null) });
  return { D, on, cls, el, tr };
};

test('peek close: a row well inside the window stays; a row at the bottom edge scrolls to the middle', () => {
  const { D, tr } = fakePeek();
  D.close();
  assert.deepEqual(tr.scrolls, [], 'a row in the middle of the window does not move');
  tr.top = 814; D.open = true; D.close();
  assert.deepEqual(tr.scrolls, [{ block: 'center' }], 'a row under the Jump to bottom button goes to the middle');
});

test('peek clicks: a key click (place 0, 0) on ‹ › steps and keeps the peek open; only a click on the dark area closes it', () => {
  const { D, on, el } = fakePeek();
  peekState.sprints = [sprintOf('s', ['a', 'b', 'c'])];
  const next = { disabled: false, dataset: { peekStep: 'next' } };
  on.click({ target: el('[data-peek-step]', next), clientX: 0, clientY: 0 });
  assert.equal(D.closes, 0, 'Enter, Space or ] on › does not close the peek');
  assert.equal(peekState.key, 'p/b', 'it steps to the next plan');
  on.click({ target: D, clientX: 700, clientY: 880 });
  assert.equal(D.closes, 0, 'a click on the empty lower part of the sheet keeps it open');
  on.click({ target: D, clientX: 100, clientY: 400 });
  assert.equal(D.closes, 1, 'a click on the dark area closes it');
});

test('peek step: ‹ › read the neighbour from the newest sprints, not from the painted button', () => {
  const { on, el } = fakePeek();
  // the peek painted plan a of [a, b, c]; a refresh then says b is done: › goes to c, not to b
  peekState.sprints = [sprintOf('s', ['a', 'c'])];
  on.click({ target: el('[data-peek-step]', { disabled: false, dataset: { peekStep: 'next' } }), clientX: 0, clientY: 0 });
  assert.equal(peekState.key, 'p/c');
  on.click({ target: el('[data-peek-step]', { disabled: false, dataset: { peekStep: 'prev' } }), clientX: 0, clientY: 0 });
  assert.equal(peekState.key, 'p/a');
  // a plan that left the sprint stays shown (as "not in the sprint now"); a step does not jump
  peekState.sprints = [sprintOf('s', ['c'])];
  on.click({ target: el('[data-peek-step]', { disabled: false, dataset: { peekStep: 'next' } }), clientX: 0, clientY: 0 });
  assert.equal(peekState.key, 'p/a');
  assert.equal(peekNeighbor([sprintOf('s', ['a', 'c'])], 's', 'p/c', 'prev'), 'p/a');
  assert.equal(peekNeighbor([sprintOf('s', ['a', 'c'])], 'other', 'p/a', 'next'), null);
});

test('peekSyncSteps: a refresh that adds a plan after the shown one turns › on and updates the place, not the plan text', () => {
  const { D } = fakePeek();
  const els = { '#peekt': { textContent: 's · plan 1 of 1' }, '[data-peek-step="prev"]': { disabled: true }, '[data-peek-step="next"]': { disabled: true } };
  D.querySelector = (sel) => els[sel] || null;
  D.innerHTML = 'plan a text';
  peekSyncSteps([sprintOf('s', ['a', 'b'])]);
  assert.equal(els['[data-peek-step="next"]'].disabled, false, '› is on: plan b is a step away');
  assert.equal(els['[data-peek-step="prev"]'].disabled, true);
  assert.equal(els['#peekt'].textContent, 's · plan 1 of 2');
  assert.equal(D.innerHTML, 'plan a text', 'the plan text stays (D5)');
  peekSyncSteps([sprintOf('s', ['b'])]);
  assert.equal(els['#peekt'].textContent, 's · not in the sprint now');
  assert.equal(els['[data-peek-step="next"]'].disabled, true);
  // a closed peek only keeps the sprints
  D.open = false; els['#peekt'].textContent = 'x';
  peekSyncSteps([sprintOf('s', ['a', 'b'])]);
  assert.equal(els['#peekt'].textContent, 'x');
  assert.equal(peekState.sprints.length, 1);
});

test('peek close: a second close in a row keeps its row blink for its whole time', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { D, cls } = fakePeek();
    D.close();
    assert.ok(cls.has('ck-blink'), 'the row blinks after a close');
    mock.timers.tick(600);
    D.open = true; D.close();
    mock.timers.tick(700);
    assert.ok(cls.has('ck-blink'), 'the timer of the first close does not end the second blink');
    mock.timers.tick(500);
    assert.ok(!cls.has('ck-blink'), 'the second blink ends 1.2 s after its close');
  } finally { mock.timers.reset(); }
});

/**
 * A made-up page for the paint, the keys and the search box: #peekdlg (with showModal, querySelector and a close event),
 * #peekmd, #ckq, a fake fetch whose answers the test gives, and a ctx with the plan `plans` (key → plan).
 * Gives the dialog, the elements by id, the captured document keydown listener, the fetch answer queue and the ctx.
 */
const pageFake = (plans) => {
  const on = {}, ids = {};
  const D = { open: false, innerHTML: '', addEventListener: (type, fn) => { on[type] = fn; },
    getBoundingClientRect: () => ({ left: 525, right: 915, top: 0, bottom: 900 }),
    showModal() { this.open = true; }, close() { this.open = false; on.close(); },
    querySelector: (sel) => ids[sel] || null };
  ids.peekdlg = D;
  ids.peekmd = { innerHTML: '', textContent: '' };
  let docKey = null;
  globalThis.document = { addEventListener: (type, fn) => { if (type === 'keydown') docKey = fn; },
    querySelector: () => null, getElementById: (id) => ids[id] || null };
  globalThis.window = { innerHeight: 844 };
  globalThis.CSS = { escape: (s) => s };
  const answers = [];
  globalThis.fetch = (url) => new Promise((resolve) => answers.push({ url, resolve }));
  const ctx = { byId: (id) => ids[id] || null, find: (k) => plans[k] || null, esc: (s) => String(s).replace(/</g, '&lt;'), escA: String,
    inline: (s) => '<i>' + s + '</i>', md: (s) => '<md>' + s + '</md>', mdState: { issues: 'keep' }, planIssues: () => 'plan issues',
    projPill: (p) => '[' + p + ']', keysOwned: () => false, paletteOpen: () => false, sprintPeekKeys: peekKeys };
  initChecklistPeek(ctx);
  clearTimeout(peekState.blinkTimer);
  Object.assign(peekState, { sprints: [sprintOf('s', ['a', 'b'])], key: '', sprint: '', body: null, openFull: null, full: false,
    gen: 0, texts: new Map(), blinkOff: null, blinkTimer: 0 });
  const reply = (status, text) => answers.shift().resolve({ status, text: async () => text });
  return { D, ids, on, key: (e) => docKey(e), answers, reply, ctx };
};
const settle = () => new Promise((r) => setImmediate(r));
const planA = { project: 'p', slug: 'a', file: '20261201-090000-a.md', title: 'Plan <A>', status: 'ready', summary: 'Adds a filter',
  pr: { number: 7, url: 'https://example.test/pr/7' } };

test('peek paint: the place, the file, the title, the step, the PR, the summary and the plan text; the issues come back', async () => {
  const { D, ids, reply, ctx } = pageFake({ 'p/a': planA });
  const full = [];
  openPeek(null, 'p/a', 's', (k) => full.push(k));
  assert.equal(D.open, true);
  for (const s of ['s · plan 1 of 2', '20261201-090000-a.md', '[p]<i>Plan <A></i>', '<span class="chip">planned</span>', 'PR #7' + icon('external', 'after') + '</a>', icon('idea') + 'Adds a filter', 'loading plan…'])
    assert.ok(D.innerHTML.includes(s), s);
  assert.match(D.innerHTML, /data-peek-step="prev"[^>]* disabled>/, '‹ is off on the first plan');
  assert.doesNotMatch(D.innerHTML, /data-peek-step="next"[^>]* disabled>/);
  assert.equal(ctx.mdState.issues, 'keep');
  reply(200, '# Plan A');
  await settle();
  assert.equal(ids.peekmd.innerHTML, '<md># Plan A</md>');
  assert.equal(ctx.mdState.issues, 'keep', 'the paint puts the issues back');
});

test('peek paint: a plan not in the plan list, a failed read, and a read that ends after the close', async () => {
  const f = pageFake({ 'p/a': planA });
  openPeek(null, 'p/x', 's', () => {});
  assert.ok(f.D.innerHTML.includes('s · not in the sprint now'));
  assert.ok(f.D.innerHTML.includes('This plan is not in the plan list.'));
  assert.match(f.D.innerHTML, /data-peek-full disabled>/, 'Open full page is off');
  assert.equal(f.answers.length, 0, 'no read for a plan that is not in the list');

  peekState.key = 'p/a'; openPeek(null, 'p/a', 's', () => {});
  f.reply(400, '{"error":"bad request"}');
  await settle();
  assert.equal(f.ids.peekmd.textContent, 'Cannot read the plan.');

  f.D.close(); f.ids.peekmd.innerHTML = 'old';
  openPeek(null, 'p/a', 's', () => {});   // a closed peek reads again
  f.D.close();
  f.reply(200, '# late');
  await settle();
  assert.equal(f.ids.peekmd.innerHTML, 'old', 'a read that ends after the close paints nothing');
});

test('peek Open full page: closes with no blink and opens the full page of the shown plan', () => {
  const f = pageFake({ 'p/a': planA });
  const full = [];
  let asked = 0;
  openPeek({ querySelectorAll: () => { asked++; return []; } }, 'p/a', 's', (k) => full.push(k));
  f.on.click({ target: { closest: (s) => (s === '[data-peek-full]' ? { disabled: false } : null) }, clientX: 0, clientY: 0 });
  assert.equal(f.D.open, false);
  assert.deepEqual(full, ['p/a']);
  assert.equal(asked, 0, 'no row blink after Open full page');
  assert.equal(peekState.full, true);
});

test('peek keys: [ and ] click the enabled ‹ ›; / goes to the search box only outside text fields and dialogs', () => {
  const f = pageFake({ 'p/a': planA });
  const clicks = [];
  const btn = (name, disabled) => ({ disabled, click: () => clicks.push(name) });
  f.ids['[data-peek-step][title^="Next"]'] = btn('next', false);
  f.ids['[data-peek-step][title^="Previous"]'] = btn('prev', true);
  const ev = (key, more) => { const e = { key, target: { closest: () => null }, prevented: 0, preventDefault() { this.prevented++; }, ...more }; f.key(e); return e; };
  f.D.open = true;
  ev(']'); ev('[', { altKey: true }); ev(']', { metaKey: true }); ev(']', { ctrlKey: true });
  assert.deepEqual(clicks, ['next'], '] clicks ›; a disabled ‹ and ⌘ ] or Ctrl ] do nothing');
  f.D.open = false;

  let focus = 0, select = 0;
  f.ids.ckq = { offsetParent: {}, focus: () => focus++, select: () => select++ };
  assert.equal(ev('/', { target: { closest: (s) => (s === 'input, textarea, select' ? {} : null) } }).prevented, 0, 'not from a text field');
  assert.equal(ev('/', { target: { closest: () => null, isContentEditable: true } }).prevented, 0, 'not from an editable element');
  assert.equal(ev('/', { altKey: true }).prevented, 0, 'not with a modifier');
  f.ctx.keysOwned = () => true;
  assert.equal(ev('/').prevented, 0, 'not while a dialog owns the keys');
  f.ctx.keysOwned = () => false;
  f.ids.ckq.offsetParent = null;
  assert.equal(ev('/').prevented, 0, 'not when the box is not on screen');
  assert.equal(focus, 0);
  f.ids.ckq.offsetParent = {};
  assert.equal(ev('/').prevented, 1);
  assert.deepEqual([focus, select], [1, 1], 'the box gets the focus and its text is selected');
});

test('bindCkSearch: a pause of 150 ms repaints, a finished word repaints at once, Esc clears and then leaves the box', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    Object.assign(ckSearch, { q: '', composing: false, box: null, timer: 0, group: null });
    const on = {};
    let blur = 0;
    const box = { value: '', addEventListener: (t, fn) => { on[t] = fn; }, blur: () => blur++ };
    let paints = 0;
    bindCkSearch({ querySelector: () => box }, () => paints++);
    box.value = 'inv'; on.input(); mock.timers.tick(100);
    box.value = 'invo'; on.input(); mock.timers.tick(100);
    assert.equal(paints, 0, 'no repaint while typing');
    mock.timers.tick(50);
    assert.deepEqual([paints, ckSearch.q], [1, 'invo']);
    on.compositionstart();
    box.value = 'invoか'; on.input(); mock.timers.tick(200);
    assert.equal(paints, 1, 'no repaint while a word is built');
    on.compositionend();
    assert.deepEqual([paints, ckSearch.q, ckSearch.composing], [2, 'invoか', false]);
    const esc = (more) => { const e = { key: 'Escape', stops: 0, prevented: 0, stopPropagation() { this.stops++; }, preventDefault() { this.prevented++; }, ...more }; on.keydown(e); return e; };
    assert.deepEqual([esc({ isComposing: true }).prevented, paints, box.value], [0, 2, 'invoか'], 'Esc in a word only ends the word');
    esc();
    assert.deepEqual([box.value, ckSearch.q, paints, blur], ['', '', 3, 0], 'the first Esc clears the query');
    esc();
    assert.deepEqual([paints, blur], [3, 1], 'Esc on an empty box leaves it');
  } finally { mock.timers.reset(); }
});

test('the sprint confirm row: its 2 parts get 2 grid columns (text, buttons), and 1 column at 600 px or less', () => {
  const css = read('./cards.css');
  // the 4 columns of .ck-yrow put the text in an auto column, and the Confirm button left the card at 390 and 1440 px
  assert.match(css, /\.ck-yrow\.ck-sprint-ask \{ grid-template-columns:minmax\(0, 1fr\) auto; \}/);
  assert.match(css, /\.ck-sprint-ask \.ck-ybtns \{[^}]*flex-wrap:wrap/);
  assert.match(css, /@media \(max-width: 600px\) \{ \.ck-yrow\.ck-sprint-ask \{ grid-template-columns:minmax\(0, 1fr\); \}/);
});

test('the page wiring of the peek and the search', () => {
  const html = read('../../page/page.html');
  assert.ok(html.indexOf('<dialog id="peekdlg"') > html.indexOf('id="boarddlg"'), 'the peek dialog follows the board form');
  const keys = read('../../page/js/shell/keys.js');
  assert.match(keys, /const keysOwned = [^;]*byId\('peekdlg'\)\.open/, 'the peek owns the keys');
  const main = read('../../page/js/main.js');
  assert.ok(main.includes('initChecklistPeek(checklistOperations);'));
  const css = pageCss();
  // peek.css is a CSS file of the checklist feature and comes after its cards.css
  assert.ok(css.indexOf(read('./peek.css').trim()) > css.indexOf(read('./cards.css').trim()), 'peek.css follows cards.css');
  assert.ok(css.includes('#peekdlg::backdrop'));
  assert.match(css, /\.pk-in \{[^}]*min-height:100%/);
  assert.ok(css.includes('tr.ck-blink td'));

  const panel = read('./panel.js');
  assert.ok(panel.includes('if (a.dataset.peekSprint) openPeek(body, a.dataset.sopen, a.dataset.peekSprint, openFull);'));
  assert.equal(panel.split('openPeek(').length - 1, 1, 'openPeek is called once, behind data-peek-sprint');
  assert.ok(panel.includes("'|' + ckSearch.q + '|' + text"), 'the query is part of the paint key');
  assert.ok(panel.includes('nb.focus({ preventScroll: true })'), 'a paint keeps the focus in the box without a scroll to it');
  assert.ok(panel.includes('if (!byUser && ckSearch.composing) return;'), 'a tick paints nothing while a word is built');
  const late = panel.indexOf('paint(body, ctx.checklistHtml(');
  const guard = panel.lastIndexOf('if (ckSearch.composing) return;', late);
  assert.ok(guard > 0 && !panel.slice(guard, late).includes('await'), 'the composing check comes right before the paint');

  const peek = read('./peek.js');
  const slash = peek.slice(peek.indexOf("if (e.key !== '/'"));
  for (const s of ['ctx.keysOwned()', 'ctx.paletteOpen()', 'isContentEditable']) assert.ok(slash.includes(s), s);
  assert.ok(peek.includes("document.addEventListener('keydown'"));
  const br = peek.slice(peek.indexOf("e.key === '['"));
  const brOnly = br.slice(0, br.indexOf('return;'));
  assert.ok(brOnly.includes('metaKey') && brOnly.includes('ctrlKey') && !brOnly.includes('altKey'), 'the [ ] keys allow ⌥');
  assert.ok(peek.includes('getBoundingClientRect()'), 'only a click on the dark area closes');
  const close = peek.slice(peek.indexOf("D.addEventListener('close'"));
  assert.match(close.slice(0, close.indexOf('});')), /\+\+peekState\.gen;[\s\S]*if \(!peekState\.full\) peekBlink\(\);/);
  const open = peek.slice(peek.indexOf('export function openPeek('));
  assert.ok(open.slice(0, open.indexOf('\n}')).includes('peekState.texts = new Map();'));
  const text = peek.slice(peek.indexOf('async function peekPlanText('));
  assert.ok(text.slice(0, text.indexOf('\n}')).includes('const texts = peekState.texts;'));
  const blink = peek.slice(peek.indexOf('function peekBlink('));
  const blinkBody = blink.slice(0, blink.indexOf('\n}'));
  assert.ok(blinkBody.includes('offsetParent') && blinkBody.includes('setTimeout('));
  const bind = peek.slice(peek.indexOf('export function bindCkSearch('));
  assert.ok(!bind.slice(0, bind.indexOf('\n}')).includes('ckView'), 'the search never changes the picked view');
});

test('showChecklist: each open starts with no query; it opens the sprints as a tab, or with tab false only picks the dock group', async () => {
  const { initChecklistPanel, showChecklist, showSprint } = await import('./panel.js');
  const el = () => ({ innerHTML: '', _ck: null, addEventListener() {} });
  // the drawer is closed: renderChecklist() paints the dock, which a page with no .wrap does not have
  const els = { grpdlg: el(), detail: el(), logpane: { classList: { contains: () => false } }, logtitle: { textContent: '' } };
  const calls = [];
  // the owner typed "invoice" in the checklist of group acme, then picked the project acme-api, and now picks acme again
  const ops = { byId: (id) => els[id], state: [{ name: 'acme-api', group: 'acme' }, { name: 'acme-web', group: 'acme' }, { name: 'blog', group: 'news' }],
    projScope: 'acme-api', ckGroups: (s) => [...new Set(s.map((p) => p.group))], ckPick: (g) => g[0], selected: 'acme-api/a',
    closeLog: () => calls.push('closeLog'), applyView() {}, scopeSet: (v) => calls.push('scope ' + v), renderList() {},
    setPage: (p) => calls.push('page ' + p), paintMergedCard: (p) => calls.push('merged ' + p), renderEmptyDetail: () => calls.push('empty'),
    renderDetail: (load) => calls.push('detail ' + load), openSession: (k) => calls.push('open ' + k) };
  initChecklistPanel(ops);
  globalThis.window ??= {};   // no matchMedia: a wide screen
  ckSearch.q = 'invoice'; ckSearch.group = 'acme'; ckSearch.timer = setTimeout(() => assert.fail('the old redraw ran'), 50);
  showChecklist('acme', false);
  assert.equal(ckSearch.q, '', 'the checklist opens with no query');
  // tab false (a conductor row, a group pick): only the dock shows the group; the open plan and the pick stay
  assert.deepEqual(calls, [], 'no plan closes, the pick stays, no tab opens');
  assert.equal(ops.checkGroup, 'acme', 'the dock shows the group');
  await new Promise((r) => setTimeout(r, 80));   // the redraw of the old query was stopped
  // the group bar: the sprints of acme open as the tab ck:acme; the project pick acme-api holds the group, so it stays
  showChecklist('acme');
  assert.deepEqual(calls, ['closeLog', 'page dashboard', 'open ck:acme']);
  // a sprint row of another group: that sprint is picked, the pick becomes its group, and its tab opens
  calls.length = 0;
  showSprint('news', 'tw');
  assert.equal(ops.ckSprintPick, 'tw');
  assert.equal(ops.checkGroup, 'news');
  assert.deepEqual(calls, ['closeLog', 'page dashboard', 'scope group:news', 'open ck:news']);
});
