// Tests of the open messages of the owner in the chat for all groups. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addOwnerText, endOwnerTurn, pickOwnerText, textStart } from './owner-text.mjs';

const idle = (list, n, text, more = {}) => addOwnerText(list, { n, text, images: 0, busy: false, gap: false, ...more });
const during = (list, n, text) => idle(list, n, text, { busy: true });
const texts = (list) => list.map((m) => m.text);

test('a message to an idle chat starts a new list, and goes away at the end of its turn', () => {
  const one = idle(undefined, 1, '  Tell acme: demo first.\n');
  assert.deepEqual(one, [{ n: 1, text: 'Tell acme: demo first.', images: 0, keep: false, unread: false, sent: [] }]);
  assert.deepEqual(texts(idle(one, 2, 'Tell beta: wait.')), ['Tell beta: wait.']);
  assert.deepEqual(endOwnerTurn(one, { background: false }), []);
  assert.deepEqual(endOwnerTurn(undefined), []);
});

test('messages during a turn are added and stay open over two ends of a turn', () => {
  let list = during(during(idle([], 1, 'first'), 2, 'second'), 3, 'third');
  assert.deepEqual(list.map((m) => [m.n, m.keep, m.unread]), [[1, false, false], [2, true, true], [3, true, true]]);
  list[1].sent.push('acme');
  for (let i = 0; i < 2; i++) {
    list = endOwnerTurn(list, { background: false });
    assert.deepEqual(list.map((m) => [m.n, m.unread, m.sent]), [[2, false, ['acme']], [3, false, []]]);
  }
  assert.deepEqual(texts(idle(list, 4, 'fourth')), ['fourth'], 'a message to the idle chat replaces the kept ones');
});

test('with a background task, no message stays after the turn', () => {
  assert.deepEqual(endOwnerTurn(during(idle([], 1, 'first'), 2, 'second'), { background: true }), []);
});

test('in the gap after a turn a message is added beside a kept one only', () => {
  const kept = endOwnerTurn(during(idle([], 1, 'first'), 2, 'second'));
  const both = idle(kept, 3, 'third', { gap: true });
  assert.deepEqual(both.map((m) => [m.n, m.keep, m.unread]), [[2, true, false], [3, true, true]]);
  assert.deepEqual(idle([], 3, 'third', { gap: true }).map((m) => [m.n, m.keep, m.unread]), [[3, false, false]]);
  assert.deepEqual(texts(idle(kept, 3, 'third')), ['third'], 'after the gap it replaces the list');
});

test('a slash command, an empty text and only pictures are not kept', () => {
  const kept = endOwnerTurn(during(idle([], 1, 'first'), 2, 'second'));
  for (const [text, images] of [['/model opus', 0], [' ', 0], ['', 2], [undefined, 1]]) {
    assert.deepEqual(idle(kept, 3, text, { images }), [], 'the idle chat: the old list goes away');
    assert.deepEqual(idle(kept, 3, text, { images, busy: true }), kept);
    assert.deepEqual(idle(kept, 3, text, { images, gap: true }), kept);
    assert.deepEqual(idle(undefined, 3, text, { images, busy: true }), []);
  }
  assert.equal(idle([], 4, 'look', { images: 2 })[0].images, 2);
});

test('a message during a turn with an empty list is unread until the turn ends', () => {
  const list = during(undefined, 5, 'Tell acme: stop.');
  assert.equal(list[0].unread, true);
  assert.equal(endOwnerTurn(list)[0].unread, false);
});

test('pickOwnerText gives the clear message, else the numbers and starts', () => {
  assert.match(pickOwnerText(undefined).error, /No message of the owner is open/);
  assert.match(pickOwnerText([], 1).error, /No message of the owner is open/);
  const one = idle([], 1, 'first');
  assert.equal(pickOwnerText(one).message, one[0]);

  const unread = during([], 7, 'not read\nyet');
  assert.match(pickOwnerText(unread).error, /\n7: "not read yet"$/);
  assert.equal(pickOwnerText(unread, 7).message, unread[0]);

  const two = during(one, 2, 'second');
  assert.match(pickOwnerText(two).error, /--message <n>.*\n1: "first"\n2: "second"$/);
  assert.equal(pickOwnerText(two, 2).message, two[1]);
  const wrong = pickOwnerText(two, 9);
  assert.equal(wrong.message, undefined);
  assert.match(wrong.error, /number 9\b.*\n1: "first"\n2: "second"$/);
});

test('textStart gives one line of at most 80 characters, and marks a cut', () => {
  assert.equal(textStart(' a\r\n\n b\t c '), 'a b c');
  assert.equal(textStart('x'.repeat(80) + '\n'), 'x'.repeat(80));
  assert.equal(textStart('x'.repeat(81)), 'x'.repeat(79) + '…');
});
