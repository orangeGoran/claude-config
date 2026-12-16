import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRule, ruleWords } from './drawer.js';

// the form fields of the Telegram drawer as the page reads them: the values by id, a checkbox with `checked`
const form = (fields) => (id, checked) => (checked ? !!fields[id] : String(fields[id] ?? ''));

test('readRule gives the rule of the form fields of each kind', () => {
  assert.deepEqual(readRule('plan-done', form({ tgPlans: '0412-login, 0413-export  x', tgMerged: true })), { kind: 'plan-done', plans: ['0412-login', '0413-export', 'x'], merged: true });
  assert.deepEqual(readRule('quota', form({ tgAt: '60% 80, 90', tgEngine: '' })), { kind: 'quota', at: [60, 80, 90] });
  assert.deepEqual(readRule('quota', form({ tgAt: '70', tgEngine: 'codex' })), { kind: 'quota', at: [70], engine: 'codex' });
  assert.deepEqual(readRule('idle', form({ tgMinutes: '30' })), { kind: 'idle', minutes: 30 });
  assert.deepEqual(readRule('run-failed', form({})), { kind: 'run-failed' });
});

test('ruleWords gives the title and the detail line of each rule kind in plain words', () => {
  assert.deepEqual(ruleWords({ kind: 'run-failed' }), { title: 'A run fails', detail: 'With its reason, and URGENT or Can wait' });
  assert.deepEqual(ruleWords({ kind: 'quota', at: [80, 90], engine: 'codex' }), { title: 'Usage reaches 80%, 90%', detail: 'Codex · once per threshold per usage period' });
  assert.equal(ruleWords({ kind: 'quota', at: [60] }).detail, 'Claude and Codex · once per threshold per usage period');
  assert.equal(ruleWords({ kind: 'idle', minutes: 30 }).title, 'Nothing runs for 30 min');
  assert.deepEqual(ruleWords({ kind: 'plan-done', plans: ['20261211-225726-old-fix', 'b'], done: ['b'], merged: true }),
    { title: 'PR merges: old-fix, b', detail: '1 of 2 done · the rule goes away when all are done' });
});
