import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alarmHtml, alarmTimes, problemLines, workerProblems } from './worker-alarm.js';

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const lost = { name: 'mini', kind: 'lost', since: 5, title: 'Test worker mini is not running', text: 'No <contact>' };

test('the alarm card shows the problem until it is hidden; the same worker lost again later shows again', () => {
  const h = alarmHtml([lost], [], esc);
  assert.match(h, /class="toast bad" data-walarm="mini\|lost\|5"/);
  assert.match(h, /No &lt;contact>/);
  assert.equal(alarmHtml([lost], ['mini|lost|5'], esc), '');
  assert.notEqual(alarmHtml([{ ...lost, since: 9 }], ['mini|lost|5'], esc), '');
});

test('a refusal shows its last and first time, and the drawer line has Clear', () => {
  const at = new Date(2026, 11, 26, 1, 15).getTime(), since = new Date(2026, 11, 25, 23, 5).getTime();
  const p = { ...lost, kind: 'refused', since, at };
  assert.match(alarmTimes(p), /^Last failed Sat,? 26 Dec,? 01:15 · first Fri,? 25 Dec,? 23:05$/);
  assert.match(alarmTimes({ ...p, since: at }), /^Last failed [^·]*01:15$/, 'one failure has one time');
  assert.equal(alarmTimes(lost), '');
  assert.match(alarmHtml([p], [], esc), /Last failed /);
  assert.match(problemLines([p], esc), /Last failed .*data-tldismiss="mini"/);
  assert.doesNotMatch(problemLines([lost], esc), /data-tldismiss|Last failed/);
});

test('the drawer line has Remove for a lost or off worker, not for a refusal; no answer gives no problem', () => {
  assert.match(problemLines([lost], esc), /data-tlforget="mini"/);
  assert.doesNotMatch(problemLines([{ ...lost, kind: 'refused' }], esc), /data-tlforget/);
  assert.deepEqual([workerProblems(null), workerProblems({ workers: [] })], [[], []]);
});
