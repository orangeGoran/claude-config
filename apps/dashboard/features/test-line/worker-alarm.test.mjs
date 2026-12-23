import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alarmHtml, problemLines, workerProblems } from './worker-alarm.js';

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const lost = { name: 'mini', kind: 'lost', since: 5, title: 'Test worker mini is not running', text: 'No <contact>' };

test('the alarm card shows the problem until it is hidden; the same worker lost again later shows again', () => {
  const h = alarmHtml([lost], [], esc);
  assert.match(h, /class="toast bad" data-walarm="mini\|lost\|5"/);
  assert.match(h, /No &lt;contact>/);
  assert.equal(alarmHtml([lost], ['mini|lost|5'], esc), '');
  assert.notEqual(alarmHtml([{ ...lost, since: 9 }], ['mini|lost|5'], esc), '');
});

test('the drawer line has Remove for a lost or off worker, not for a refusal; no answer gives no problem', () => {
  assert.match(problemLines([lost], esc), /data-tlforget="mini"/);
  assert.doesNotMatch(problemLines([{ ...lost, kind: 'refused' }], esc), /data-tlforget/);
  assert.deepEqual([workerProblems(null), workerProblems({ workers: [] })], [[], []]);
});
