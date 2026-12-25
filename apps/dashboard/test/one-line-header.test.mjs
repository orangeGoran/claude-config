// One top line (placeHeader() in page/js/shell/top-menu.js): the header groups move into the side panel while it
// shows, and back into the header row while it is hidden, on a phone and in Shipyard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

/** A small element: children, a parent, classes and a style. */
class El {
  constructor(name) { this.name = name; this.kids = []; this.parentElement = null; this.cls = new Set(); this.style = {};
    this.classList = { contains: (c) => this.cls.has(c), toggle: (c, on) => { (on ?? !this.cls.has(c)) ? this.cls.add(c) : this.cls.delete(c); } }; }
  append(...els) { for (const e of els) { if (e.parentElement) e.parentElement.kids.splice(e.parentElement.kids.indexOf(e), 1); e.parentElement = this; this.kids.push(e); } }
}
/** Makes the page parts and the globals placeHeader reads; `phone` is the result of the 600 px media query. */
function fakePage({ phone = false } = {}) {
  const hd = new El('header'), hdl = new El('hdl'), hr = new El('hright'), top = new El('sidehd'), foot = new El('sidefoot');
  hd.append(hdl, hr);
  hdl.style.minWidth = '300px';
  const body = new El('body'), root = new El('html');
  globalThis.document = { body, documentElement: root, getElementById: (id) => ({ sidehd: top, sidefoot: foot })[id] || null,
    querySelector: (s) => ({ 'header.mainhd': hd, '.hdl': hdl, '.hright': hr })[s] || null };
  globalThis.window = { matchMedia: () => ({ matches: phone }) };
  return { hd, hdl, hr, top, foot, body, root };
}
const { placeHeader } = await import('../page/js/shell/top-menu.js');

test('the side panel shows: the left group is its top row, the right group its footer, and the header row hides', () => {
  const p = fakePage();
  placeHeader();
  assert.equal(p.hdl.parentElement, p.top);
  assert.equal(p.hr.parentElement, p.foot);
  assert.ok(p.body.cls.has('hdside'), 'body.hdside hides the header row');
  assert.equal(p.hdl.style.minWidth, '', 'the header alignment width does not follow the group into the side panel');
});

test('the side panel hides (⌘B, Board, Insights, Groups, Files changed): the groups go back into the header row, in order', () => {
  for (const view of ['sidehide', 'boardview', 'insightsview', 'groupsview', 'review']) {
    const p = fakePage();
    placeHeader();
    p.body.cls.add(view);
    placeHeader();
    assert.deepEqual(p.hd.kids.map((k) => k.name), ['hdl', 'hright'], view);
    assert.ok(!p.body.cls.has('hdside'), view + ': the header row shows');
    p.body.cls.delete(view);
    placeHeader();
    assert.equal(p.hdl.parentElement, p.top, view + ' closed: back in the side panel');
  }
});

test('a phone and Shipyard keep the header row', () => {
  const phone = fakePage({ phone: true });
  placeHeader();
  assert.equal(phone.hdl.parentElement, phone.hd);
  const mac = fakePage();
  mac.root.cls.add('shipyard');
  placeHeader();
  assert.equal(mac.hdl.parentElement, mac.hd, 'Shipyard: the header row is the title bar');
});

test('the page has the two side panel slots, and the CSS hides the header row only with body.hdside', () => {
  const html = read('../page/page.html'), css = read('../page/js/shell/base.css');
  const aside = html.slice(html.indexOf('<aside>'), html.indexOf('</aside>'));
  assert.ok(aside.indexOf('id="sidehd"') < aside.indexOf('class="filters"'), 'the top row is above the search');
  assert.ok(aside.indexOf('id="sidefoot"') > aside.indexOf('id="chatside"'), 'the footer is the last row, in both side views');
  assert.ok(html.includes('<header class="mainhd">'), 'the header stays for Shipyard and the hidden side panel');
  assert.match(css, /body\.hdside header\.mainhd \{ display:none; \}/);
});
