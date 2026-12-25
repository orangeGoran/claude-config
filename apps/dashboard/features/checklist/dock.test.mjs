// The conductor dock (dock.js): one tab per group with the state of its conductor; it makes nothing outside a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dockTabsHtml, dockState, initDock, paintDock, dockOn, dock, dockPush } from './dock.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s) => esc(s).replace(/"/g, '&quot;');

test('dockState gives the state of a conductor: asks, working, idle or off', () => {
  assert.equal(dockState(undefined), 'off');
  assert.equal(dockState({ asks: true, busy: true }), 'asks');
  assert.equal(dockState({ busy: true }), 'working');
  assert.equal(dockState({ on: true }), 'idle');
  assert.equal(dockState({ live: true }), 'idle');
  assert.equal(dockState({}), 'off');
});

test('dockTabsHtml gives one plan-style tab per group in order, the picked tab open, and the state dot of its conductor', () => {
  const infos = [{ group: 'shop', conductor: { busy: true } }, { group: 'blog', conductor: { on: true, ask: { text: 'Start sprint b?' } } }];
  const h = dockTabsHtml(['blog', 'shop', 'docs'], infos, 'shop', esc, escA);
  const tabs = h.split('</div>').filter(Boolean);
  assert.equal(tabs.length, 3);
  assert.match(tabs[0], /^<div class="stab" role="presentation"><button class="stabgo" data-dock-group="blog" title="The conductor of blog: asks you">/);
  assert.match(tabs[0], /<span class="stabn">blog<\/span><span class="dot stabdot bad"><\/span><span class="srt">asks you<\/span>/, 'a message for the owner: red dot');
  assert.match(tabs[1], /^<div class="stab on" role="presentation"><button class="stabgo" data-dock-group="shop" aria-current="true"/);
  assert.match(tabs[1], /<span class="dot stabdot live"><\/span><span class="srt">working<\/span>/, 'a working conductor: blue dot');
  assert.match(tabs[2], /<span class="dot stabdot "><\/span><span class="srt">off<\/span>/, 'a group with no conductor info: no dot color');
  assert.ok(!dockTabsHtml(['<b>'], [], '', esc, escA).includes('<b>'), 'the group name is escaped');
});

test('dockTabsHtml puts the lead tabs right after the picked group tab, and a lead tab that is open closes the group tab', () => {
  const lead = '<div class="stab sub on" role="presentation"><button class="stabgo" data-lead="acme-web" data-slot="lead">L</button></div>';
  const h = dockTabsHtml(['blog', 'shop', 'docs'], [], 'shop', esc, escA, lead, true);
  const at = (s) => h.indexOf(s);
  assert.ok(at('data-dock-group="shop"') < at('data-lead="acme-web"') && at('data-lead="acme-web"') < at('data-dock-group="docs"'), 'the lead tab follows its group tab');
  assert.equal((h.match(/data-lead=/g) || []).length, 1, 'the lead tabs show once, only after the picked group');
  assert.match(h, /<div class="stab" role="presentation"><button class="stabgo" data-dock-group="shop" title=/, 'the open lead tab closes the group tab');
  assert.match(dockTabsHtml(['shop'], [], 'shop', esc, escA, lead, false), /<div class="stab on" role="presentation"><button class="stabgo" data-dock-group="shop" aria-current="true"/, 'the conductor shows: the group tab is open');
});

test('dockTabsHtml puts the tab All groups first; while it is open no other tab is, and with no `all` the row is as before', () => {
  const infos = [{ group: 'shop', conductor: { busy: true } }];
  const lead = '<div class="stab sub" role="presentation"><button class="stabgo" data-lead="acme-web" data-slot="lead">L</button></div>';
  const plain = dockTabsHtml(['blog', 'shop'], infos, 'shop', esc, escA, lead, false);
  assert.equal(dockTabsHtml(['blog', 'shop'], infos, 'shop', esc, escA, lead, false, null), plain);
  assert.ok(!plain.includes('data-dock-all'), 'no chat for all groups: no tab');
  const closed = dockTabsHtml(['blog', 'shop'], infos, 'shop', esc, escA, lead, false, { open: false, info: { live: false, busy: false, asks: false } });
  assert.match(closed, /^<div class="stab" role="presentation"><button class="stabgo" data-dock-all title="The chat for all project groups: off">/);
  assert.ok(closed.endsWith(plain), 'the other tabs do not change while it is not open');
  const open = dockTabsHtml(['blog', 'shop'], infos, 'shop', esc, escA, lead, false, { open: true, info: { live: true, busy: true, asks: false } });
  assert.match(open, /^<div class="stab on" role="presentation"><button class="stabgo" data-dock-all aria-current="true"/);
  assert.equal((open.match(/aria-current/g) || []).length, 1, 'the only open tab');
  const wasOpen = lead.replace('stab sub"', 'stab sub on"').replace('data-slot="lead"', 'data-slot="lead" aria-current="true"');
  assert.equal(dockTabsHtml(['blog', 'shop'], infos, 'shop', esc, escA, wasOpen, true, { open: true, info: { live: true, busy: true, asks: false } }), open,
    'a lead tab that was open at the last checklist answer is not open beside All groups');
  assert.match(open.split('</div>')[0], /<span class="stabn">All groups<\/span><span class="dot stabdot live"><\/span><span class="srt">working<\/span>/, 'a busy chat: blue dot');
  const asks = dockTabsHtml(['blog'], [], 'blog', esc, escA, '', false, { open: false, info: { live: true, busy: true, asks: true } });
  assert.match(asks.split('</div>')[0], /<span class="dot stabdot bad"><\/span><span class="srt">asks you<\/span>/);
  assert.match(readFileSync(new URL('./dock.css', import.meta.url), 'utf8'), /#ckdock\.allon \.dck, #ckdock\.allon \.dsep \{ display:none; \}/, 'the chat fills the dock');
});

test('initDock with no page makes nothing, and paintDock and dockOn then say no dock', () => {
  initDock({ ckGroups: () => ['shop'], ckPick: (g) => g[0], esc, escA, state: [] });
  assert.equal(dock.el, null);
  assert.equal(paintDock(), null);
  assert.equal(dockOn(), false);
  assert.equal(dockPush(), null, 'no dock: a pane drag has nothing to push');
});

test('the first paint that shows the dock sets the value of its divider: a hidden dock has no width to measure', () => {
  const cls = new Set(), attrs = {}, was = { document: globalThis.document, innerWidth: globalThis.innerWidth };
  let groups = [];
  initDock({ ckGroups: () => groups, ckPick: (g) => g[0], esc, escA, state: [] });
  globalThis.document = { body: { classList: { contains: (c) => cls.has(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } } };
  globalThis.innerWidth = 1000;
  Object.assign(dock, { split: { setAttribute: (k, v) => { attrs[k] = v; } }, tabs: {},
    el: { get offsetWidth() { return cls.has('ckdock') ? 400 : 0; }, classList: { toggle() {} } } });
  try {
    paintDock();
    assert.equal(attrs['aria-valuenow'], undefined, 'no group: the dock stays hidden');
    groups = ['shop'];
    paintDock();
    assert.equal(attrs['aria-valuenow'], '40');
  } finally {
    Object.assign(dock, { el: null, split: null, tabs: null });
    Object.assign(globalThis, was);
  }
});

test('the dock CSS hides it with no group and on a narrow screen; Needs you now takes its height, the chat the rest', () => {
  const css = readFileSync(new URL('./dock.css', import.meta.url), 'utf8');
  assert.match(css, /#ckdock, #dsplit \{ display:none; \}/);
  assert.match(css, /body\.ckdock #ckdock \{ display:flex;/);
  assert.match(css, /@media \(max-width:600px\) \{ body\.ckdock #ckdock, body\.ckdock #dsplit \{ display:none; \} \}/);
  assert.match(css, /#ckdock \.dck \{ flex:0 1 auto; max-height:50%;/, 'the Needs you card takes the height it needs, at most half');
  assert.match(css, /#ckdock \.dchat \{ flex:1 1 0;/, 'the chat fills the rest');
  assert.match(css, /#ckdock \.dchat \{ [^}]*width:auto !important;/, 'the width of a pane chat does not apply');
  assert.doesNotMatch(css, /nosprint/, 'no Hide sprints: the sprints are a tab of the panes');
});

test('the bar between Needs you now and the chat: shown with the chat, a dragged share sizes the card, the chat takes the rest', () => {
  const css = readFileSync(new URL('./dock.css', import.meta.url), 'utf8');
  assert.match(css, /#ckdock \.dchat\[hidden\], #ckdock \.dsep\[hidden\] \{ display:none; \}/, 'the bar hides with the chat only');
  assert.match(css, /#ckdock \.dsep \{ flex:0 0 6px; cursor:row-resize;/);
  assert.match(css, /body\.docktop #ckdock \.dck \{ flex:0 0 var\(--dock-top\); max-height:none; \}/);
  const js = readFileSync(new URL('./dock.js', import.meta.url), 'utf8');
  assert.match(js, /stackDrag\(sep, 'dock'\)/, 'a drag of the bar sets the dock share');
  assert.match(js, /loadStackTop\('dock'\)/, 'the saved share comes back at the start');
});
