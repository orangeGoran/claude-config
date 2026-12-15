// Tests of the side pane place (#logpane): it opens left of the chat divider, so the chat and its divider stay usable (#227).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// paneRight itself is tested in features/chat/pane-right.test.mjs: a test outside features/ does not import a feature (test/features.test.mjs)
const panelSrc = readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../page/js/drawers/lanes.css', import.meta.url), 'utf8');
const paneRule = () => {
  const m = css.match(/^\s*#logpane \{([^}]*)\}/m);
  assert.ok(m, 'lanes.css has a #logpane rule');
  return m[1];
};

test('the chat observer sets --paner on the body', () => {
  const src = panelSrc;
  // the conductor dock (#dsplit) sits right of the panes: with no pane chat, the side pane ends at the dock
  assert.ok(src.includes("setProperty('--paner', (paneRight(S, viewW) || dockW) + 'px')"));
  // the chat at the right edge is the chat of the last pane (shell/panes.js), and S is the divider before it
  assert.ok(src.includes("const C = (document.querySelectorAll ? [...document.querySelectorAll('.pchat')].pop() : null) || byId('chat'), S = C.previousElementSibling || byId('csplit');"));
  assert.ok(src.includes("hdObs.observe(byId('chat'));"), 'the observer follows the chat width');
  assert.match(src, /const mainCol = document\.querySelector\('\.maincol'\);\s*if \(mainCol\) hdObs\.observe\(mainCol\);/, 'the observer follows the middle column, so a window resize moves the pane with the divider');
});

test('the pane sits left of the chat', () => {
  const rule = paneRule();
  assert.ok(rule.includes('right:var(--paner, 0px)'), 'right:var(--paner, 0px)');
  assert.ok(!rule.includes('right:0;'), 'no plain right:0');
});

test('the pane never goes past the left edge of the window', () => {
  const rule = paneRule();
  assert.ok(rule.includes('max-width:calc(100vw - var(--paner, 0px) - 8px)'), 'the max-width cap');
  assert.ok(rule.includes('min-width:min(400px, calc(100vw - var(--paner, 0px) - 8px))'), 'the min-width cap');
  assert.ok(!rule.includes('min-width:400px'), 'no plain min-width:400px');
});

test('at a phone width the pane stays at the right edge of the window', () => {
  const m = css.match(/@media \(max-width: 440px\) \{\s*#logpane \{([^}]*)\}/);
  assert.ok(m, 'lanes.css has a 440 px media block with a #logpane rule');
  assert.ok(m.index > css.search(/^\s*#logpane \{/m), 'the media block comes after the base #logpane rule (same specificity: the later rule wins)');
  assert.ok(m[1].includes('right:0'), 'right:0');
  assert.ok(m[1].includes('max-width:none'), 'max-width:none');
  assert.ok(m[1].includes('min-width:min(400px, 100vw)'), 'the phone min-width does not use --paner, also without the checklist CSS');
});

test('a chip of the lanes drawer wraps inside the pane, so a long plan slug is not cut off at 390 px', () => {
  const m = css.match(/^\s*\.lanes \.lmeta \.chip \{([^}]*)\}/m);
  assert.ok(m, 'lanes.css has a .lanes .lmeta .chip rule');
  assert.ok(m[1].includes('white-space:normal'), 'the chip text can wrap (.chip is nowrap in plan-tree.css)');
  assert.ok(m[1].includes('overflow-wrap:anywhere'), 'a slug with no spaces can break');
  assert.ok(m[1].includes('max-width:100%'), 'the chip is never wider than the pane');
});

test('the drag of the pane follows the pointer when the pane does not end at the window edge', () => {
  const src = readFileSync(new URL('../features/pr/selected-lines.js', import.meta.url), 'utf8');
  const from = src.indexOf("byId('lsplit').addEventListener('pointerdown'");
  assert.ok(from >= 0, 'the lsplit pointerdown listener is found');
  const end = src.indexOf('\n  });\n', from);
  assert.ok(end > from, 'the end of the listener is found');
  const cut = src.slice(from, end + '\n  });'.length);
  const handlers = {}, docHandlers = {}, widths = [], saves = [];
  const els = {
    lsplit: { addEventListener: (type, fn) => { handlers[type] = fn; } },
    logpane: { getBoundingClientRect: () => ({ right: 968 }), offsetWidth: 500 },
  };
  const classList = { add() {}, remove() {} };
  const doc = { body: { classList }, addEventListener: (type, fn) => { docHandlers[type] = fn; }, removeEventListener() {} };
  new Function('byId', 'setLogWidth', 'window', 'document', cut)((id) => els[id], (px, save) => (save ? saves : widths).push(px), { innerWidth: 1440 }, doc);
  assert.equal(typeof handlers.pointerdown, 'function', 'the pointerdown handler is set');
  handlers.pointerdown({ preventDefault() {}, currentTarget: { classList } });
  assert.equal(typeof docHandlers.pointermove, 'function', 'the move handler is set');
  docHandlers.pointermove({ clientX: 468 });
  assert.deepEqual(widths, [500], 'the pane right edge 968 minus the pointer 468');
  docHandlers.pointerup();
  assert.deepEqual(saves, [500], 'the end of a drag saves the shown width');
  // a click with no move: the pane can be shown narrower than its saved width (the max-width cap beside a wide chat), so nothing is saved
  els.logpane.offsetWidth = 200;
  handlers.pointerdown({ preventDefault() {}, currentTarget: { classList } });
  docHandlers.pointerup();
  assert.deepEqual(saves, [500], 'a click on the divider keeps the saved width');
});
