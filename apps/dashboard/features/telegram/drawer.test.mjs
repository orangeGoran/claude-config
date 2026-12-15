import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRule } from './drawer.js';

// the form fields of the Telegram drawer as the page reads them: the values by id, a checkbox with `checked`
const form = (fields) => (id, checked) => (checked ? !!fields[id] : String(fields[id] ?? ''));

test('readRule gives the rule of the form fields of each kind', () => {
  assert.deepEqual(readRule('plan-done', form({ tgPlans: '0412-login, 0413-export  x', tgMerged: true })), { kind: 'plan-done', plans: ['0412-login', '0413-export', 'x'], merged: true });
  assert.deepEqual(readRule('quota', form({ tgAt: '60% 80, 90', tgEngine: '' })), { kind: 'quota', at: [60, 80, 90] });
  assert.deepEqual(readRule('quota', form({ tgAt: '70', tgEngine: 'codex' })), { kind: 'quota', at: [70], engine: 'codex' });
  assert.deepEqual(readRule('idle', form({ tgMinutes: '30' })), { kind: 'idle', minutes: 30 });
  assert.deepEqual(readRule('run-failed', form({})), { kind: 'run-failed' });
});
