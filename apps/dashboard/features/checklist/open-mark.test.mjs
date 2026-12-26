// The mark of the open plan in "Needs you now" (open-mark.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markOpenPlan } from './open-mark.js';

/** A "Needs you now" row of the plan `key` (null: a row with no plan link) at `top` px of the page, 20 px high. */
function row(key, top) {
  const cls = new Set(), attrs = {};
  return { cls, attrs, querySelector: () => (key ? { dataset: { sopen: key } } : null),
    classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) },
    setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; },
    getBoundingClientRect: () => ({ top, bottom: top + 20, height: 20 }) };
}
/** A painted checklist place with the rows `rows`, in the dock card `card` of 100 px: the card scrolls, not the place. */
const place = (rows, painted = 'x') => {
  const card = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 100, height: 100 }) };
  return { card, _ck: painted, querySelectorAll: () => rows, closest: (sel) => (sel === '.dck' ? card : null),
    getBoundingClientRect: () => ({ top: 0, bottom: 1500, height: 1500 }) };
};
const marked = (rows) => rows.map((r) => r.cls.has('sel') && r.attrs['aria-current'] === 'true');

test('markOpenPlan marks only the row of the open plan, and moves the mark with the open plan', () => {
  const rows = [row('acme-web/a', 0), row('acme-web/b', 20), row(null, 40)], body = place(rows);
  markOpenPlan(body, 'acme-web/a');
  assert.deepEqual(marked(rows), [true, false, false]);
  markOpenPlan(body, 'acme-web/b');
  assert.deepEqual(marked(rows), [false, true, false]);
  assert.equal(body.card.scrollTop, 0, 'a row in view: no scroll');
  markOpenPlan(body, null);
  assert.deepEqual(marked(rows), [false, false, false], 'no open plan: no mark');
  assert.deepEqual(rows[1].attrs, {});
  markOpenPlan(null, 'acme-web/a');   // no dock: nothing to do
});

test('markOpenPlan scrolls to a row out of view once per open plan, not on a repaint', () => {
  const rows = [row('acme-web/a', 0), row('acme-web/z', 300)], body = place(rows, null);
  markOpenPlan(body, 'acme-web/z');
  assert.equal(body.card.scrollTop, 0, 'not painted yet');
  body._ck = 'x';
  markOpenPlan(body, 'acme-web/z');
  assert.equal(body.card.scrollTop, 260, 'the row is in the middle');
  body.card.scrollTop = 0;   // the owner scrolls back, then a tick paints again
  markOpenPlan(body, 'acme-web/z');
  assert.equal(body.card.scrollTop, 0);
});

test('the mark follows each paint of the checklist and each new open plan, and looks as the open row of the plan list', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('./panel.js'), /ctx\.checklistHtml\([^\n]*\n {2}markOpenPlan\(body, ctx\.selected\);/);
  assert.match(read('../../page/js/ship/plans.js'), /ctx\.markDockPlan\?\.\(\);/);
  assert.match(read('../../page/js/main.js'), /initPlans\(\{\n {2}markDockPlan,/);
  const look = /\{ background:var\(--sel\); box-shadow:inset 0 0 0 2px var\(--accent\); \}/.source;
  assert.match(read('./cards.css'), new RegExp('\\.ck-yrow\\.sel, \\.ck-yrow\\.sel:hover ' + look));
  assert.match(read('../plans/plan-tree.css'), new RegExp('\\.item\\.sel, \\.item\\.sel:hover ' + look));
});
