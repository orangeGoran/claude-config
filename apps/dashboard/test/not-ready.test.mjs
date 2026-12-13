import { pageCss } from '../page/styles.mjs';
// Unit tests of apps/dashboard/page/js/not-ready.js (a not-ready button stays clickable and says what to do first),
// with made-up elements, and checks that the merge button and Send answers use it.
//
//   node --test apps/dashboard/test/not-ready.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setReady, stopIfNotReady, clearHint } from '../page/js/not-ready.js';

const APP = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8') + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8');
const PR_VIEW = readFileSync(new URL('../features/pr/view.js', import.meta.url), 'utf8');
const CSS = pageCss();

// a made-up element with the parts that the module touches
const el = (tag = 'button', kids = []) => {
  const attrs = {}, cls = new Set(), log = [];
  return {
    tag, kids, log, dataset: {}, hidden: true, textContent: '', offsetWidth: 0,
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k) => { delete attrs[k]; },
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), has: (c) => cls.has(c) },
    matches: () => ['input', 'button', 'select', 'textarea'].includes(tag),
    querySelector: () => kids[0] || null,
    focus() { log.push('focus'); }, scrollIntoView() { log.push('scroll'); },
  };
};

test('setReady: a not-ready button gets aria-disabled and the reason, never the disabled attribute', () => {
  const b = el();
  setReady(b, 'Tick "Merge as admin" first.');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  assert.equal(b.getAttribute('disabled'), null, 'it stays clickable');
  assert.equal(b.dataset.why, 'Tick "Merge as admin" first.');
  setReady(b, '');
  assert.equal(b.getAttribute('aria-disabled'), null);
  assert.equal(b.dataset.why, undefined);
});

test('stopIfNotReady: a click on a not-ready button shows the reason, flashes the target and focuses its control', () => {
  const b = el(), hint = el('div'), box = el('input'), label = el('label', [box]);
  setReady(b, 'Tick "Merge as admin" first.');
  assert.equal(stopIfNotReady(b, hint, label), true, 'the click handler stops');
  assert.equal(hint.hidden, false);
  assert.equal(hint.textContent, 'Tick "Merge as admin" first.');
  assert.ok(label.classList.has('nudge'), 'the label flashes');
  assert.deepEqual(box.log, ['focus'], 'the checkbox in the label gets the focus');
  assert.deepEqual(label.log, ['scroll']);
});

test('stopIfNotReady: a ready button goes on, and clearHint hides the old reason', () => {
  const b = el(), hint = el('div');
  setReady(b, 'Answer first.');
  stopIfNotReady(b, hint, null);
  setReady(b, '');
  assert.equal(stopIfNotReady(b, hint, null), false);
  clearHint(b, hint);
  assert.equal(hint.hidden, true);
  assert.equal(hint.textContent, '');
});

test('the page: the merge button and Send answers are not-ready buttons, not disabled ones', () => {
  assert.doesNotMatch(PR_VIEW, /data-v="mgo"[^\n]*\(rules \? ' disabled'/, 'the merge button is never rendered disabled');
  assert.match(PR_VIEW, /if \(stopIfNotReady\(go, mwhy, vw\.\$\('madminl'\)\)\) return;/, 'a merge click points at the admin box');
  assert.match(PR_VIEW, /<label data-v="madminl"/);
  assert.doesNotMatch(APP, /data-a="4" disabled/, 'Send answers is never rendered disabled');
  assert.match(APP, /if \(stopIfNotReady\(b, card\.querySelector\('\.whyoff'\), askOpen\(card\)\)\) return;/, 'a Send click points at the open question');
});

test('the page: buttons have the standard states (pressed, keyboard focus, disabled and not-ready)', () => {
  assert.match(CSS, /button:active:not\(:disabled\):not\(\[aria-disabled=true\]\) \{[^}]*transform/);
  assert.match(CSS, /button:focus-visible \{ outline:2px solid/);
  assert.match(CSS, /button:disabled, button\[aria-disabled=true\] \{[^}]*opacity:\.45;[^}]*cursor:not-allowed/);
});
