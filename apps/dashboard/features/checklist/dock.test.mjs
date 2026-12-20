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

test('initDock with no page makes nothing, and paintDock and dockOn then say no dock', () => {
  initDock({ ckGroups: () => ['shop'], ckPick: (g) => g[0], esc, escA, state: [] });
  assert.equal(dock.el, null);
  assert.equal(paintDock(), null);
  assert.equal(dockOn(), false);
  assert.equal(dockPush(), null, 'no dock: a pane drag has nothing to push');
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
