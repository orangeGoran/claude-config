// Tests of the settings card of the slot shares (shares-card.js). Its wiring in the form: ../settings/shares-panel.test.mjs.
//
//   node --test apps/dashboard/features/launch/shares-card.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupName, moveGroup, sharesCardHtml, sharesChanged, sharesInnerHtml, slotTexts } from './shares-card.js';

const FORM = [{ group: 'acme', weight: 6 }, { group: 'beta', weight: 2 }, { group: 'gamma', weight: 2 }, { group: '', weight: 0 }];
const slotsOf = (h) => [...h.matchAll(/data-gsslots="([^"]*)">([^<]*)</g)].map((m) => [m[1], m[2]]);
const buttonsOf = (h) => [...h.matchAll(/data-gsmove="(up|down)" data-gsname="([^"]*)"[^>]*?( disabled)?>/g)].map((m) => m[2] + ' ' + m[1] + (m[3] ? ' off' : ''));

test('sharesInnerHtml: one numbered row per group with its weight and its slots for the limit in the form', () => {
  const h = sharesInnerHtml(FORM, 10);
  assert.deepEqual(slotsOf(h), [['acme', '6 of 10 slots'], ['beta', '2 of 10 slots'], ['gamma', '2 of 10 slots'], ['', '0 of 10 slots']]);
  assert.deepEqual(slotsOf(sharesInnerHtml(FORM, 5)).map((x) => x[1]), ['3 of 5 slots', '1 of 5 slots', '1 of 5 slots', '0 of 5 slots']);
  assert.match(h, /<input type="number" data-gsw="acme" min="0" max="100" step="1" value="6" aria-label="weight of acme">/);
  assert.match(h, /data-gsw="" min="0" max="100" step="1" value="0" aria-label="weight of No group"/);
  assert.deepEqual([...h.matchAll(/tw-num" aria-hidden="true">(\d)\./g)].map((m) => m[1]), ['1', '2', '3', '4']);
});

test('sharesInnerHtml: the buttons at the ends are disabled, and "No group" has none', () => {
  assert.deepEqual(buttonsOf(sharesInnerHtml(FORM, 10)),
    ['acme up off', 'acme down', 'beta up', 'beta down', 'gamma up', 'gamma down off']);
  assert.deepEqual(buttonsOf(sharesInnerHtml(FORM.slice(0, 1), 10)), ['acme up off', 'acme down off']);
  assert.match(sharesInnerHtml(FORM, 10), /aria-label="Move beta up \(place 2 of 4\)"/);
});

test('slotTexts: – for a bad limit or a bad weight', () => {
  for (const bad of [null, 0, 51, 2.5, NaN, '10']) assert.deepEqual([...slotTexts(FORM, bad).values()], ['–', '–', '–', '–'], String(bad));
  for (const weight of [null, -1, 101, 1.5]) assert.equal(slotTexts([{ group: 'acme', weight }], 10).get('acme'), '–', String(weight));
  assert.equal(slotTexts([{ group: '__proto__', weight: 1 }], 50).get('__proto__'), '50 of 50 slots');
});

test('sharesCardHtml: the card with its status line, escaped names, an empty field for no weight, and no card with no group', () => {
  const h = sharesCardHtml([{ group: 'a"<b>', weight: null }], 10);
  assert.match(h, /^<div class="pcard" id="gsCard"><div class="tw-inner" id="gsInner">/);
  assert.match(h, /<span class="tw-live" id="gsLive" role="status"><\/span><\/div>$/);
  assert.ok(!h.includes('<b>'));
  assert.match(h, /data-gsw="a&quot;&lt;b&gt;"[^>]* value=""/);
  assert.match(h, /data-gsname="a&quot;&lt;b&gt;"/);
  assert.match(h, /A group with 0 slots starts only when no group below its share waits and no group above it waits\./);
  assert.equal(sharesCardHtml([], 10), '');
  assert.equal(sharesCardHtml(null, 10), '');
  assert.equal(groupName(''), 'No group');
});

test('moveGroup: a group moves with its weight, an end keeps the order, and the projects with no group stay last', () => {
  const names = (l) => l.map((g) => g.group + g.weight);
  assert.deepEqual(names(moveGroup(FORM, 'beta', -1)), ['beta2', 'acme6', 'gamma2', '0']);
  assert.deepEqual(names(moveGroup(FORM, 'gamma', 1)), names(FORM));
  assert.deepEqual(names(moveGroup(FORM, 'acme', -1)), names(FORM));
  assert.deepEqual(names(moveGroup(FORM.slice(0, 2), 'acme', 1)), ['beta2', 'acme6']);
});

test('sharesChanged: a new order or a new weight', () => {
  assert.equal(sharesChanged(FORM, FORM.map((g) => ({ ...g }))), false);
  assert.equal(sharesChanged(FORM, moveGroup(FORM, 'beta', -1)), true);
  assert.equal(sharesChanged(FORM, FORM.map((g) => ({ ...g, weight: g.group === 'beta' ? 3 : g.weight }))), true);
  assert.equal(sharesChanged(FORM, FORM.map((g) => ({ ...g, weight: g.group ? g.weight : null }))), true, 'an empty field is an edit');
});
