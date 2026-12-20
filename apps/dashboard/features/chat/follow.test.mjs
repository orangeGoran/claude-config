import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLLOW_AT_END, followAfter, bindFollow, toEnd, stayPut } from './follow.js';

// a log of 2000 px content in a 500 px box: the end is at top 1500
const at = (top, height = 2000) => ({ top, height, view: 500 });

test('a small scroll up near the end stops the follow', () => {
  // 40 px up: inside the old 80 px zone that pulled the owner back
  assert.equal(followAfter(true, at(1500), at(1460)), false);
});

test('a scroll down that ends near the end starts the follow again', () => {
  assert.equal(followAfter(false, at(1200), at(1500 - FOLLOW_AT_END + 1)), true);
});

test('a scroll down that stays far from the end keeps the follow off', () => {
  assert.equal(followAfter(false, at(800), at(1000)), false);
});

test('a scroll up from a shorter content keeps the follow on', () => {
  // the streamed answer starts again (reset): the browser moves the top up by itself
  assert.equal(followAfter(true, at(1500), at(1300, 1800)), true);
});

test('a scroll down from older messages loaded above does not start the follow', () => {
  assert.equal(followAfter(false, at(100), at(900, 2800)), false);
});

// a fake log element: enough of the DOM for bindFollow
function fakeLog() {
  const on = {}, onDoc = {};
  const listen = (map) => (name, fn) => { map[name] = fn; };
  const doc = { addEventListener: listen(onDoc), removeEventListener: (name) => { delete onDoc[name]; } };
  const L = { scrollTop: 1500, scrollHeight: 2000, clientHeight: 500, clientWidth: 600, ownerDocument: doc,
    addEventListener: listen(on) };
  return { L, fire: (name, e = {}) => on[name](e), fireDoc: (name, e = {}) => onDoc[name] && onDoc[name](e) };
}

test('a wheel step up stops the follow before the scroll event comes', () => {
  const c = {}, { L, fire } = fakeLog();
  bindFollow(c, L);
  assert.equal(c.follow, true);
  fire('wheel', { deltaY: -10 });
  assert.equal(c.follow, false);
});

test('a scroll back to the end follows again, and toEnd follows at once', () => {
  const c = {}, { L, fire } = fakeLog();
  bindFollow(c, L);
  fire('wheel', { deltaY: -500 }); L.scrollTop = 1000; fire('scroll');
  assert.equal(c.follow, false);
  L.scrollTop = 1500; fire('scroll');
  assert.equal(c.follow, true);
  c.follow = false;
  toEnd(c, L);
  assert.equal(c.follow, true);
  assert.equal(L.scrollTop, 2000);
});

test('stayPut keeps the place: away from the end the follow stops, at the end it stays on', () => {
  const c = { follow: true }, { L } = fakeLog();
  L.scrollTop = 600;
  stayPut(c, L);
  assert.equal(c.follow, false);
  assert.equal(L.scrollTop, 600);
  c.follow = true; L.scrollTop = 1500;
  stayPut(c, L);
  assert.equal(c.follow, true);
});

test('a move up with no input of the owner (a WebKit bounce) keeps the follow and goes back to the end', () => {
  const c = {}, { L, fire } = fakeLog();
  bindFollow(c, L);
  fire('wheel', { deltaY: 40 });   // the swipe down that ends in the bounce
  L.scrollTop = 1460; fire('scroll');
  assert.equal(c.follow, true, 'the follow stays on');
  assert.equal(L.scrollTop, 2000, 'the log goes back to the end');
});

test('WebKit puts back an older place after a paint went to the end: the log goes to the end again', () => {
  const c = {}, { L, fire } = fakeLog();
  bindFollow(c, L);
  L.scrollHeight = 2300; L.scrollTop = 1500; fire('scroll');   // new text came, the swipe kept the old place
  assert.equal(c.follow, true);
  assert.equal(L.scrollTop, 2300);
});

test('a move up while the owner holds a press (a text selection, the pinned message) stops the follow', () => {
  const c = {}, { L, fire, fireDoc } = fakeLog();
  bindFollow(c, L);
  fire('pointerdown', { target: {}, offsetX: 10 });
  L.scrollTop = 1200; fire('scroll');
  assert.equal(c.follow, false);
  fireDoc('pointerup');
  L.scrollTop = 1100; fire('scroll');
  assert.equal(c.follow, false, 'a click counts as the owner for a moment after its end (a smooth scroll to the pinned message)');
  assert.equal(L.scrollTop, 1100, 'no pull back to the end');
});
