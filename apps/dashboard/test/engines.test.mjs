// Unit tests of apps/dashboard/engines.mjs, the pure helpers of the engine per pipeline step.
//
//   node --test apps/dashboard/test/engines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanEngines, codexNear, codexNearWindow, engineEnv, engineChoices, engineValues, isEngineValue, ENGINE_STEP_EXTRA, ENGINE_STEPS, ENGINE_VALUES, ENGINE_ENV, ENGINE_LABELS, ENGINE_VALUE_LABELS, CODEX_NEAR_PCT } from '../engines.mjs';

const NOW = Date.parse('2026-12-10T09:00:00Z');
const HOUR = 60 * 60 * 1000;
// a window with a reset time one day after NOW (the shape of usageCodex())
const win = (name, pct, extra = {}) => ({ name, pct, resetsAt: NOW + 24 * HOUR, at: NOW, ...extra });

test('engines.mjs has no imports: pure helpers', () => {
  const src = readFileSync(new URL('../engines.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

const ALL_CLAUDE = { implement: 'claude', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' };
const ENV_CLAUDE = {
  AUTO_PIPELINE_ENGINE_IMPLEMENT: 'claude', AUTO_PIPELINE_ENGINE_TEST: 'claude',
  AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'claude',
};

test('the constants: four steps in pipeline order, two values, the env names and the labels', () => {
  assert.deepEqual(ENGINE_STEPS, ['implement', 'test', 'code-review', 'test-review']);
  assert.deepEqual(ENGINE_VALUES, ['claude', 'codex']);
  assert.deepEqual(ENGINE_ENV, {
    implement: 'AUTO_PIPELINE_ENGINE_IMPLEMENT', test: 'AUTO_PIPELINE_ENGINE_TEST',
    'code-review': 'AUTO_PIPELINE_ENGINE_CODE_REVIEW', 'test-review': 'AUTO_PIPELINE_ENGINE_TEST_REVIEW',
  });
  assert.deepEqual(ENGINE_VALUE_LABELS.implement, { claude: 'Claude (today)', codex: 'Codex' });
  assert.deepEqual(ENGINE_VALUE_LABELS.test, { claude: 'Claude (today)', codex: 'Codex' });
  assert.deepEqual(ENGINE_VALUE_LABELS['code-review'], { claude: 'Both (today)', codex: 'Codex only', 'claude-lean': 'Both, lean Claude' });
  assert.deepEqual(ENGINE_VALUE_LABELS['test-review'], { claude: 'Claude (today)', codex: 'Codex' });
  assert.equal(CODEX_NEAR_PCT, 90);
});

test('cleanEngines: a value that is not an object gives claude for each step', () => {
  for (const v of [undefined, null, 'codex', [], {}]) {
    assert.deepEqual(cleanEngines(v), ALL_CLAUDE, String(v));
    assert.deepEqual(Object.keys(cleanEngines(v)), ['implement', 'test', 'code-review', 'test-review']);
  }
});

test('cleanEngines: keeps a known value, drops an unknown value and an unknown key', () => {
  assert.deepEqual(cleanEngines({ 'test-review': 'codex', 'code-review': 'gpt', x: 'codex' }), { ...ALL_CLAUDE, 'test-review': 'codex' });
  assert.deepEqual(cleanEngines({ implement: 'codex', test: 'gpt' }), { ...ALL_CLAUDE, implement: 'codex' });
});

test('cleanEngines: an old two-key file gives claude for implement and test', () => {
  assert.deepEqual(cleanEngines({ 'code-review': 'codex', 'test-review': 'claude' }), { ...ALL_CLAUDE, 'code-review': 'codex' });
});

test('codexNear: the first window at 90 % or more gives its name and percent', () => {
  assert.equal(codexNear({ windows: [win('five_hour', 12), win('seven_day', 93)] }, NOW), 'seven_day 93%');
  assert.equal(codexNear({ windows: [win('five_hour', 90)] }, NOW), 'five_hour 90%');
  assert.equal(codexNear({ windows: [win('five_hour', 89)] }, NOW), null);
});

test('codexNear: a window past its reset, no window and no reading give null', () => {
  assert.equal(codexNear({ windows: [win('seven_day', 0, { reset: true })] }, NOW), null);
  assert.equal(codexNear({ windows: [win('seven_day', 95, { reset: true })] }, NOW), null);
  assert.equal(codexNear({ windows: [] }, NOW), null);
  assert.equal(codexNear(null, NOW), null);
  assert.equal(codexNear(undefined, NOW), null);
});

test('codexNear: a window with no reset time counts only when its reading is less than 6 hours old', () => {
  assert.equal(codexNear({ windows: [win('seven_day', 95, { resetsAt: 0, at: NOW - 7 * HOUR })] }, NOW), null);
  assert.equal(codexNear({ windows: [win('seven_day', 95, { resetsAt: 0, at: NOW - 1 * HOUR })] }, NOW), 'seven_day 95%');
  assert.equal(codexNear({ windows: [{ name: 'seven_day', pct: 95 }] }, NOW), null);
});

test('engineEnv: a codex step stays codex when Codex is not near its limit', () => {
  assert.deepEqual(engineEnv({ 'test-review': 'codex' }, { windows: [win('five_hour', 12), win('seven_day', 12)] }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: '',
  });
});

test('engineEnv: implement and test on codex give their env values when Codex is not near its limit', () => {
  assert.deepEqual(engineEnv({ implement: 'codex', test: 'codex' }, { windows: [win('five_hour', 12)] }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_ENGINE_NOTE: '',
  });
});

test('engineEnv: a Codex window at 93 % turns codex into claude, with a note', () => {
  assert.deepEqual(engineEnv({ 'test-review': 'codex' }, { windows: [win('five_hour', 12), win('seven_day', 93)] }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: 'codex near its limit: seven_day 93%',
  });
  assert.deepEqual(engineEnv({ implement: 'codex', test: 'codex' }, { windows: [win('seven_day', 93)] }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: 'codex near its limit: seven_day 93%',
  });
});

test('engineEnv: all claude at 93 % gives no note (no step changed)', () => {
  assert.deepEqual(engineEnv({}, { windows: [win('seven_day', 93)] }, NOW), { ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: '' });
});

test('engineEnv: no saved engines and no usage give claude for each step', () => {
  assert.deepEqual(engineEnv(null, undefined, NOW), { ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: '' });
});

const LANG = (engines) => ({ name: 'lang-demo', engines });

test('engineEnv sprint: the sprint steps replace the global ones, with the note sprint <name>', () => {
  assert.deepEqual(engineEnv(ALL_CLAUDE, undefined, NOW, LANG({ test: 'codex', 'test-review': 'codex' })), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo',
  });
});

test('engineEnv sprint: the sprint wins over the global value, and a step it does not name keeps the global value', () => {
  assert.deepEqual(engineEnv({ implement: 'codex', 'code-review': 'codex' }, undefined, NOW, LANG({ implement: 'claude' })), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo',
  });
});

test('engineEnv sprint: an empty sprint, null, or a sprint with no name gives the global env and no note', () => {
  const global = engineEnv({ test: 'codex' }, undefined, NOW);
  for (const s of [LANG({}), null, undefined, { engines: { test: 'claude' } }, { name: '', engines: { test: 'claude' } }, LANG(null), LANG(['codex'])]) {
    assert.deepEqual(engineEnv({ test: 'codex' }, undefined, NOW, s), global, JSON.stringify(s));
  }
  assert.equal(global.AUTO_PIPELINE_ENGINE_NOTE, '');
});

test('engineEnv sprint: Codex at 93 % sets the sprint codex steps back to claude, and the note names both', () => {
  assert.deepEqual(engineEnv(ALL_CLAUDE, { windows: [win('seven_day', 93)] }, NOW, LANG({ test: 'codex', 'test-review': 'codex' })), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo; codex near its limit: seven_day 93%',
  });
});

test('engineEnv sprint: an unknown value and an unknown step are dropped; only those give no note', () => {
  assert.deepEqual(engineEnv(ALL_CLAUDE, undefined, NOW, LANG({ test: 'gpt', deploy: 'codex' })), { ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: '' });
  assert.deepEqual(engineEnv(ALL_CLAUDE, undefined, NOW, LANG({ test: 'gpt', implement: 'codex' })), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo',
  });
});

test('engineEnv: the keys come in ENGINE_STEPS order, then the note, with or without a sprint', () => {
  const keys = [...ENGINE_STEPS.map((s) => ENGINE_ENV[s]), 'AUTO_PIPELINE_ENGINE_NOTE'];
  assert.deepEqual(Object.keys(engineEnv(null, undefined, NOW)), keys);
  assert.deepEqual(Object.keys(engineEnv(null, undefined, NOW, LANG({ 'test-review': 'codex', implement: 'codex' }))), keys);
});

test('engineChoices: four items in ENGINE_STEPS order with global, claude and codex options and their labels', () => {
  const c = engineChoices();
  assert.deepEqual(c.map((i) => i.step), ENGINE_STEPS);
  for (const item of c) {
    assert.equal(item.label, ENGINE_LABELS[item.step]);
    assert.deepEqual(item.options, [
      { value: 'global', label: 'Settings: ' + ENGINE_VALUE_LABELS[item.step].claude },
      { value: 'claude', label: ENGINE_VALUE_LABELS[item.step].claude },
      { value: 'codex', label: ENGINE_VALUE_LABELS[item.step].codex },
      ...(item.step === 'code-review' ? [{ value: 'claude-lean', label: 'Both, lean Claude' }] : []),
    ]);
  }
  assert.equal(c[2].options[2].label, 'Codex only');
});

test('engineChoices: the global option names the saved ⚙ engine of each step; a bad value names Claude', () => {
  const c = engineChoices({ test: 'codex', 'code-review': 'codex', implement: 'gpt' });
  assert.deepEqual(c.map((i) => i.options[0]), [
    { value: 'global', label: 'Settings: Claude (today)' },
    { value: 'global', label: 'Settings: Codex' },
    { value: 'global', label: 'Settings: Codex only' },
    { value: 'global', label: 'Settings: Claude (today)' },
  ]);
});

// --- quota guard: one Codex selection rule ---

// --- claude-lean: a value of the code-review step only ---

test('engineValues and isEngineValue: claude-lean only for code-review; an unknown step has no value', () => {
  assert.deepEqual(ENGINE_STEP_EXTRA, { 'code-review': ['claude-lean'] });
  assert.deepEqual(engineValues('code-review'), ['claude', 'codex', 'claude-lean']);
  for (const step of ['implement', 'test', 'test-review']) {
    assert.deepEqual(engineValues(step), ['claude', 'codex'], step);
    assert.equal(isEngineValue(step, 'claude-lean'), false, step);
  }
  assert.equal(isEngineValue('code-review', 'claude-lean'), true);
  assert.deepEqual(engineValues('deploy'), []);
  assert.equal(isEngineValue('deploy', 'claude'), false);
  assert.equal(isEngineValue('code-review', 'CLAUDE-LEAN'), false);
});

test('cleanEngines: claude-lean is kept for code-review and dropped for the other steps', () => {
  assert.deepEqual(cleanEngines({ 'code-review': 'claude-lean' }), { ...ALL_CLAUDE, 'code-review': 'claude-lean' });
  assert.deepEqual(cleanEngines({ implement: 'claude-lean', test: 'claude-lean', 'test-review': 'claude-lean' }), ALL_CLAUDE);
});

test('engineEnv: claude-lean passes through, from the ⚙ setting and from a sprint, and Codex near its limit does not change it', () => {
  assert.deepEqual(engineEnv({ 'code-review': 'claude-lean' }, undefined, NOW), { ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-lean', AUTO_PIPELINE_ENGINE_NOTE: '' });
  assert.deepEqual(engineEnv(ALL_CLAUDE, { windows: [win('seven_day', 93)] }, NOW, LANG({ 'code-review': 'claude-lean', test: 'codex' })), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude-lean', AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo; codex near its limit: seven_day 93%',
  });
  // a sprint that names claude-lean for another step names nothing: no note
  assert.deepEqual(engineEnv(ALL_CLAUDE, undefined, NOW, LANG({ 'test-review': 'claude-lean' })), { ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: '' });
});

test('engineChoices: the global option names a saved claude-lean as Both, lean Claude', () => {
  assert.deepEqual(engineChoices({ 'code-review': 'claude-lean' })[2].options[0], { value: 'global', label: 'Settings: Both, lean Claude' });
});

const name = (w) => (w ? w.name : null);

test('codexNearWindow: weekly first, then 5-hour, then other windows; the limit counts', () => {
  assert.equal(name(codexNearWindow({ windows: [win('seven_day', 93)] }, NOW, 90)), 'seven_day');
  assert.equal(codexNearWindow({ windows: [win('seven_day', 89)] }, NOW, 90), null);
  assert.equal(name(codexNearWindow({ windows: [win('five_hour', 95), win('seven_day', 40)] }, NOW, 90)), 'five_hour');
  assert.equal(name(codexNearWindow({ windows: [win('five_hour', 95), win('seven_day', 93)] }, NOW, 90)), 'seven_day');
  assert.equal(name(codexNearWindow({ windows: [win('five_hour', 12), win('300_minutes', 97)] }, NOW, 90)), '300_minutes');
  assert.equal(codexNear({ windows: [win('five_hour', 95), win('seven_day', 93)] }, NOW), 'seven_day 93%');
});

test('codexNearWindow: a reset, an old reading with no reset time and a future reading do not count', () => {
  assert.equal(codexNearWindow({ windows: [win('seven_day', 99, { reset: true })] }, NOW), null);
  assert.equal(codexNearWindow({ windows: [win('seven_day', 95, { resetsAt: 0, at: NOW - 7 * HOUR })] }, NOW), null);
  assert.equal(name(codexNearWindow({ windows: [win('seven_day', 95, { resetsAt: 0, at: NOW - 1 * HOUR })] }, NOW)), 'seven_day');
  assert.equal(name(codexNearWindow({ windows: [win('seven_day', 95, { at: NOW - 7 * HOUR })] }, NOW)), 'seven_day');
  assert.equal(codexNearWindow({ windows: [win('seven_day', 99, { at: NOW + 5 * 60000 })] }, NOW), null);
  assert.equal(codexNear({ windows: [win('seven_day', 99, { at: NOW + 5 * 60000 })] }, NOW), null);
});

test('codexNear and engineEnv: limitPct (argument or usage.limitPct) sets the limit; the default is 90', () => {
  assert.equal(codexNear({ windows: [win('seven_day', 93)] }, NOW, 95), null);
  assert.equal(codexNear({ windows: [win('seven_day', 93)] }, NOW, 90), 'seven_day 93%');
  assert.equal(codexNear({ windows: [win('seven_day', 93)], limitPct: 95 }, NOW), null);
  assert.deepEqual(engineEnv({ implement: 'codex' }, { windows: [win('seven_day', 93)], limitPct: 95 }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_NOTE: '',
  });
  assert.deepEqual(engineEnv({ implement: 'codex' }, { windows: [win('seven_day', 93)] }, NOW), {
    ...ENV_CLAUDE, AUTO_PIPELINE_ENGINE_NOTE: 'codex near its limit: seven_day 93%',
  });
});
