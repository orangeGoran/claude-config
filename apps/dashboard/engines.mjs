// Pure helpers of the engine per pipeline step (docs/plans-dashboard.md, "Engine per pipeline step").
// No imports: routes/engines.mjs reads engines.json and the Codex usage, and gives the values here.

/** The pipeline steps that have an engine switch, in the order of the settings card. */
export const ENGINE_STEPS = ['implement', 'test', 'code-review', 'test-review'];

/** The stored values of a switch (the contract of engines.json and of the AUTO_PIPELINE_ENGINE_* env values). */
export const ENGINE_VALUES = ['claude', 'codex'];

/** The pick of a sprint step that removes the step from the sprint, so the step uses the ⚙ setting (engines.json). */
export const ENGINE_GLOBAL = 'global';

/** The launcher env name of each step. */
export const ENGINE_ENV = {
  implement: 'AUTO_PIPELINE_ENGINE_IMPLEMENT',
  test: 'AUTO_PIPELINE_ENGINE_TEST',
  'code-review': 'AUTO_PIPELINE_ENGINE_CODE_REVIEW',
  'test-review': 'AUTO_PIPELINE_ENGINE_TEST_REVIEW',
};

/** The label of each step on the settings card. */
export const ENGINE_LABELS = { implement: 'implement', test: 'test', 'code-review': 'verify › code-review', 'test-review': 'verify › test-review' };

/** The option text of each value per step: the text says what runs, the stored value stays `claude` or `codex`. */
export const ENGINE_VALUE_LABELS = {
  implement: { claude: 'Claude (today)', codex: 'Codex' },
  test: { claude: 'Claude (today)', codex: 'Codex' },
  'code-review': { claude: 'Both (today)', codex: 'Codex only' },
  'test-review': { claude: 'Claude (today)', codex: 'Codex' },
};

/** A Codex window at this percent or more sets each `codex` step back to `claude` at launch. */
export const CODEX_NEAR_PCT = 90;

/** A Codex window with no reset time counts only when its reading is younger than this (ms). */
export const CODEX_NO_RESET_MS = 6 * 60 * 60 * 1000;

/**
 * Gives an object with each step of ENGINE_STEPS: the value of `obj[step]` when it is in ENGINE_VALUES, else `'claude'`.
 * A value that is not an object gives `'claude'` for each step. Keys that are not steps are dropped.
 * Example: `{ 'test-review': 'codex', 'code-review': 'gpt', x: 'codex' }` → `{ implement: 'claude', test: 'claude', 'code-review': 'claude', 'test-review': 'codex' }`.
 */
export function cleanEngines(obj) {
  const src = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  const out = {};
  for (const step of ENGINE_STEPS) out[step] = ENGINE_VALUES.includes(src[step]) ? src[step] : 'claude';
  return out;
}

/**
 * Gives the Codex window that is near its limit, or null: the one Codex rule of the launcher fallback, the header chip
 * and the quota events. `usage` has the shape of the Codex usage reading: `{ windows: [{ name, pct, resetsAt, at, reset? }], limitPct? }`.
 * It looks at `seven_day` first, then `five_hour`, then the other windows in their order. A window counts when `pct` >= `limitPct`
 * (default `usage.limitPct`, else CODEX_NEAR_PCT), it is not past its reset (`reset`), its reading is not more than 1 minute
 * after `now`, and it has a reset time (`resetsAt` > 0) or a reading younger than CODEX_NO_RESET_MS (`now - at`).
 * Example: windows `five_hour` 95 % and `seven_day` 93 % → the `seven_day` window.
 */
export function codexNearWindow(usage, now = Date.now(), limitPct = usage?.limitPct ?? CODEX_NEAR_PCT) {
  const wins = (usage && Array.isArray(usage.windows) ? usage.windows : []).filter(Boolean);
  const rank = (w) => (w.name === 'seven_day' ? 0 : w.name === 'five_hour' ? 1 : 2);
  const ordered = wins.map((w, i) => ({ w, i })).sort((a, b) => rank(a.w) - rank(b.w) || a.i - b.i).map((x) => x.w);
  for (const w of ordered) {
    if (typeof w.pct !== 'number' || w.pct < limitPct || w.reset) continue;
    if (typeof w.at === 'number' && w.at > now + 60000) continue;
    if (!(w.resetsAt > 0) && !(typeof w.at === 'number' && now - w.at < CODEX_NO_RESET_MS)) continue;
    return w;
  }
  return null;
}

/**
 * Tells if Codex is near its limit. Gives the text `<name> <pct>%` of the window of `codexNearWindow(usage, now, limitPct)`,
 * else null. `limitPct` defaults to `usage.limitPct`, else CODEX_NEAR_PCT.
 * Example: windows `five_hour` 12 % and `seven_day` 93 % → `'seven_day 93%'`.
 */
export function codexNear(usage, now = Date.now(), limitPct = usage?.limitPct ?? CODEX_NEAR_PCT) {
  const w = codexNearWindow(usage, now, limitPct);
  return w ? `${w.name} ${w.pct}%` : null;
}

/**
 * Gives the steps that a sprint names: only the keys of ENGINE_STEPS with a value of ENGINE_VALUES.
 * Example: `{ test: 'codex', deploy: 'codex', implement: 'gpt' }` → `{ test: 'codex' }`.
 */
function sprintSteps(sprint) {
  const src = sprint && typeof sprint === 'object' && sprint.engines && typeof sprint.engines === 'object' && !Array.isArray(sprint.engines) ? sprint.engines : {};
  const out = {};
  for (const step of ENGINE_STEPS) if (ENGINE_VALUES.includes(src[step])) out[step] = src[step];
  return out;
}

/**
 * Gives the launcher env values of the engines: `{ AUTO_PIPELINE_ENGINE_IMPLEMENT, AUTO_PIPELINE_ENGINE_TEST,
 * AUTO_PIPELINE_ENGINE_CODE_REVIEW, AUTO_PIPELINE_ENGINE_TEST_REVIEW, AUTO_PIPELINE_ENGINE_NOTE }`.
 * Each step comes from `cleanEngines(engines)`. When `sprint` (`{ name, engines }` or null) has a name and names at least one
 * known step, its steps replace the global ones (the other steps keep the global value). Then, when `codexNear(usage, now)` is not
 * null (the limit is `usage.limitPct`, else CODEX_NEAR_PCT), each `codex` step becomes `claude`. The note joins `sprint <name>`
 * (when the sprint named a step) and `codex near its limit: <window>` (when a step changed) with `; `; else the note is `''`.
 * Example: `{ 'test-review': 'codex' }` with `seven_day` at 93 % → all four `claude`, note `'codex near its limit: seven_day 93%'`.
 * Example: global all `claude`, sprint `{ name: 'lang-demo', engines: { test: 'codex' } }` → test `codex`, note `'sprint lang-demo'`.
 */
export function engineEnv(engines, usage, now = Date.now(), sprint = null) {
  const e = cleanEngines(engines);
  const own = sprintSteps(sprint);
  const named = !!(sprint && typeof sprint.name === 'string' && sprint.name && Object.keys(own).length);
  if (named) Object.assign(e, own);
  const near = codexNear(usage, now);
  let changed = false;
  if (near) for (const step of ENGINE_STEPS) if (e[step] === 'codex') { e[step] = 'claude'; changed = true; }
  const env = {};
  for (const step of ENGINE_STEPS) env[ENGINE_ENV[step]] = e[step];
  const note = [];
  if (named) note.push(`sprint ${sprint.name}`);
  if (changed) note.push(`codex near its limit: ${near}`);
  env.AUTO_PIPELINE_ENGINE_NOTE = note.join('; ');
  return env;
}

/**
 * Gives the dropdown data of the sprint engine row: one item per step of ENGINE_STEPS, in that order, each
 * `{ step, label, options: [{ value: 'global', label: 'Settings: <engine>' }, { value: 'claude', label }, { value: 'codex', label }] }`.
 * The `global` option names the engine that the step gets from ⚙ Settings: `saved` is the saved engines (engines.json),
 * cleaned with cleanEngines(), so a missing or bad value names Claude.
 * Example: `engineChoices({ test: 'codex' })` → the test item's first option is `{ value: 'global', label: 'Settings: Codex' }`.
 */
export function engineChoices(saved = null) {
  const g = cleanEngines(saved);
  return ENGINE_STEPS.map((step) => ({
    step,
    label: ENGINE_LABELS[step],
    options: [{ value: ENGINE_GLOBAL, label: 'Settings: ' + ENGINE_VALUE_LABELS[step][g[step]] },
      ...ENGINE_VALUES.map((value) => ({ value, label: ENGINE_VALUE_LABELS[step][value] }))],
  }));
}
