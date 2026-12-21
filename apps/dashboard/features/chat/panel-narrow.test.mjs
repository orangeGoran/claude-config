// Static checks of the phone rule of the chat panel (apps/dashboard/features/chat/panel.css): at 600 px or less the
// plan view puts the chat under the plan, both full width (#225). A node:test file cannot draw a layout, so these
// checks prove that the rule is in the page CSS, in the right order; the browser test checks the drawn widths.
//
//   node --test apps/dashboard/features/chat/panel-narrow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageCss } from '../../page/styles.mjs';

const CSS = pageCss();
const ANCHOR = 'body:not(.boardview) .mainrow { flex-direction:column; }';
const OPEN = '@media (max-width:600px) {';
const BASE = ':is(#chat, .pchat) { flex:0 0 auto; width:calc(460px * var(--fs)); min-width:320px; max-width:min(70vw, calc(100% - 326px));';

/** Gives the text of the chat's phone block: from its `@media` opener to its closing brace line. */
const phoneBlock = () => {
  const at = CSS.indexOf(ANCHOR);
  assert.ok(at >= 0, 'the page CSS has the stacked .mainrow rule');
  const a = CSS.lastIndexOf(OPEN, at);
  assert.ok(a >= 0, 'a 600 px block holds the stacked .mainrow rule');
  const b = CSS.indexOf('\n  }', at);
  assert.ok(b > at, 'the 600 px block ends');
  return { text: CSS.slice(a, b), start: a };
};

/** Gives the body of the rule `<sel> {` inside the block text. */
const rule = (text, sel) => {
  const a = text.indexOf(sel + ' {');
  assert.ok(a >= 0, `the block has ${sel} {`);
  return text.slice(a, text.indexOf('}', a));
};

test('the phone block comes after the base #chat rule', () => {
  const base = CSS.indexOf(BASE);
  assert.ok(base >= 0, 'the page CSS has the base #chat rule');
  assert.ok(phoneBlock().start > base, 'the phone block wins over the base rule by order');
});

test('#chat: full width under the plan, 55 % of the height, at least 320 px in a short window', () => {
  const r = rule(phoneBlock().text, 'body:not(.boardview) :is(#chat, .pchat)');
  assert.match(r, /width:auto !important/, 'beats the inline width of the drag');
  assert.match(r, /min-width:0;/, 'no 320 px floor');
  assert.match(r, /max-width:none;/);
  // 390 x 500: 55 % is about 212 px, less than the head and the box need; the floor keeps the box in the window
  // it can shrink (flex-shrink 1): the plan's padding (plan-tree.css) is a floor that min-height:0 cannot go below
  assert.ok(r.includes('flex:0 1 max(55%, min(320px, 100% - 64px));'), 'the height split with its floor: ' + r);
  // the base #chat rule hides its overflow: a chat that is still too short must scroll to its box
  assert.match(r, /overflow-y:auto;/);
  // in a column, the chat must be able to shrink below its content, or it pushes its box out of a short window
  assert.match(r, /min-height:0;/);
  // the gap that the hidden divider gave in the row
  assert.match(r, /margin-top:6px;/);
});

test('#detail: the plan can shrink above the chat', () => {
  const r = rule(phoneBlock().text, 'body:not(.boardview) .mainrow > section:is(#detail, .pdetail)');
  assert.match(r, /flex:1 1 0;/);
  assert.match(r, /min-height:0;/);
});

test('the divider is a horizontal bar, a dragged share sizes the plan, and --chatw is 0px', () => {
  const { text } = phoneBlock();
  assert.ok(text.includes('body:not(.boardview) :is(#csplit, .pcsplit) { width:auto; height:6px; cursor:row-resize; }'));
  assert.ok(text.includes('body:not(.boardview) .pane.stacktop .mainrow:has(> :is(#chat, .pchat):not([hidden])) > section:is(#detail, .pdetail) { flex:0 0 var(--stack-top); }'));
  assert.ok(text.includes('body:not(.boardview) .pane.stacktop :is(#chat, .pchat) { flex:1 1 0; }'));
  assert.ok(text.includes('body:not(.boardview) { --chatw:0px !important; }'));
});

test('the toasts go up over the plan only while a chat is open, never over the chat box', () => {
  const { text } = phoneBlock();
  assert.ok(text.includes('body:not(.boardview):has(:is(#chat, .pchat):not([hidden])) #toasts { bottom:55vh; }'));
  assert.ok(text.includes('body:not(.boardview):has(:is(#chat, .pchat):not([hidden])) #toastList { max-height:calc(45vh - 72px); }'));
  // with the chat hidden the toasts keep their bottom place, so they do not cover the plan
  assert.ok(!/body:not\(\.boardview\) #toasts\b/.test(text), 'no toast lift without an open chat');
});

test('every rule of the block leaves the Board alone', () => {
  const lines = phoneBlock().text.split('\n').slice(1).filter((l) => l.includes('{'));
  assert.ok(lines.length >= 7, 'the block has its rules');
  for (const l of lines) assert.ok(l.trimStart().startsWith('body:not(.boardview)'), `scoped: ${l.trim()}`);
});
