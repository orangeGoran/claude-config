// Tests of the chat width cap: a wide chat stays inside the window when the plan list is shown (#227, finding B1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./panel.css', import.meta.url), 'utf8');

test('the chat max-width follows its row, so the plan list cannot push the chat past the window edge', () => {
  const m = css.match(/^\s*:is\(#chat, \.pchat\) \{([^}]*)\}/m);
  assert.ok(m, 'panel.css has a #chat rule');
  const rule = m[1];
  assert.ok(rule.includes('flex:0 0 auto'), 'the chat does not shrink, so only its max-width keeps it in the row');
  assert.ok(rule.includes('max-width:min(70vw, calc(100% - 326px))'), 'the cap is the smaller of 70vw and the row less the divider and 320px of page');
  assert.ok(!/max-width:70vw;/.test(rule), 'no cap by the window alone');
});
