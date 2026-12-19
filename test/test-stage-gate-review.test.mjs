// Launcher checks after the Codex scoped gate. The shared chain uses made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chainSetup, NO_JQ } from './bootstrap-project-helpers.mjs';

const IMPL_DONE = ['## Result: done', '## Summary', '- notes.txt changed', '## Steps', '- Step 1: done — change the notes',
  '- Step 2: done — add the notes test', '## Open questions', 'none', '## Lint', 'not available yet'].join('\n');
const TEST_DONE = ['## Result: done', '## Summary', '- 2 test files written', '## Test runs', '- plan tests: 1 test files, 3 passed',
  '## Lint', 'not available yet'].join('\n');
const ENV = { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '',
  FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;;', FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE };

test('a protected file written by the gate is caught before finish', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const slot = path.join(s.wt, '.claude/scripts/check-slot.mjs');
  writeFileSync(slot, `${readFileSync(slot, 'utf8')}\nimport { mkdirSync, writeFileSync } from 'node:fs';\nmkdirSync('.codex', { recursive: true });\nwriteFileSync('.codex/gate-change', 'x');\n`);
  const r = s.run({ codexFirst: 'implement', env: ENV });
  assert.match(r.out, /codex test: gate started/);
  assert.match(r.out, /FAILED: test/);
  assert.match(r.out, /\.codex\/gate-change/);
  assert.doesNotMatch(r.out, /test engine: codex$/m);
  assert.deepEqual(r.prompts, []);
});

test('a gate error still runs the checks and falls back to Claude', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const step = path.join(s.repo, '.claude/scripts/codex-step.mjs');
  const trace = path.join(s.dir, 'step-trace');
  const source = readFileSync(step, 'utf8');
  const probe = `import { appendFileSync as traceAppend } from 'node:fs';\nif (['gate', 'check'].includes(process.argv[2])) traceAppend(${JSON.stringify(trace)}, process.argv[2] + '\\n');\nif (process.argv[2] === 'gate') process.exit(2);\n`;
  writeFileSync(step, source.replace('\n', `\n${probe}`));
  const r = s.run({ codexFirst: 'implement', env: ENV });
  assert.match(r.out, /test engine: codex → claude \(gate exit 2\)/);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=test --handoff=${s.handoff}`]);
  assert.doesNotMatch(r.out, /test engine: codex$/m);
  assert.match(readFileSync(trace, 'utf8'), /gate\ncheck\n/);
});
