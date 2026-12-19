// The route module of the engine per pipeline step: GET /api/engines and POST /api/engines, and the launcher env values.
// The server gives its functions and paths in through the context (`server.mjs`, `CTX`).
// Pure helpers: ../engines.mjs. Guide: docs/plans-dashboard.md, "Engine per pipeline step".
import path from 'node:path';
import { ENGINE_STEPS, ENGINE_VALUES, ENGINE_LABELS, ENGINE_VALUE_LABELS, CODEX_NEAR_PCT, cleanEngines, engineEnv, engineValues, isEngineValue } from '../engines.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const ENGINES_NEEDS = ['json', 'loadJson', 'writeJsonFile', 'redact', 'CENTRAL', 'usageCodex', 'launchNow'];

/**
 * Makes the engines area of one server from the server context `ctx` (the keys of ENGINES_NEEDS).
 * Gives `{ routes, load, env }`:
 * - `routes`: the rows `GET /api/engines` and `POST /api/engines` for `ROUTES`.
 * - `load()`: the saved engines of `<CENTRAL>/engines.json`; a missing or bad file gives `claude` for each step.
 * - `env(sprint)`: the launcher env values `AUTO_PIPELINE_ENGINE_*` of the saved engines and the Codex usage now, with the
 *   saved `quotaPct` of the launch gate as the Codex limit; the steps of `sprint` (`{ name, engines }` or null) replace the
 *   saved ones (engineEnv()). It never throws on the usage read: a failed read counts as no reading.
 *   Example: `env({ name: 'lang-demo', engines: { test: 'codex' } })` → test `codex`, note `sprint lang-demo`.
 */
export function enginesRoutes(ctx) {
  const ENGINES_FILE = path.join(ctx.CENTRAL, 'engines.json');
  const load = () => cleanEngines(ctx.loadJson(ENGINES_FILE, null));
  const save = (e) => ctx.writeJsonFile(ENGINES_FILE, cleanEngines(e));
  // the Codex usage now; a read that throws (a session file gone between the list and its stat) gives no reading,
  // so a launch or a resume never fails on it
  const codexNow = () => {
    try { return ctx.usageCodex(); } catch (e) {
      console.log('engines: codex usage not read: ' + ctx.redact(e.message || e));
      return { windows: [] };
    }
  };
  // the Codex limit is the saved quotaPct of the launch gate (CODEX_NEAR_PCT when the launch feature is missing)
  const nearPct = () => ctx.launchNow()?.loadQuotaPct?.() ?? CODEX_NEAR_PCT;
  const env = (sprint = null) => engineEnv(load(), { ...codexNow(), limitPct: nearPct() }, Date.now(), sprint);
  // a plain object whose keys are steps and whose values are engine values of their step
  const goodEngines = (e) => !!e && typeof e === 'object' && !Array.isArray(e)
    && Object.entries(e).every(([k, v]) => isEngineValue(k, v));

  const routes = [
    { method: 'GET', path: '/api/engines', handler: async ({ res }) => ctx.json(res, 200, {
      engines: load(), steps: ENGINE_STEPS, values: ENGINE_VALUES, stepValues: Object.fromEntries(ENGINE_STEPS.map((s) => [s, engineValues(s)])),
      labels: ENGINE_LABELS, valueLabels: ENGINE_VALUE_LABELS,
      nearPct: nearPct(), codex: codexNow(),
    }) },
    // a merge: the steps that the POST does not name keep their saved value; the last save wins
    { method: 'POST', path: '/api/engines', handler: async ({ res, b }) => {
      if (!goodEngines(b && b.engines)) return ctx.json(res, 400, { error: 'bad engines' });
      try { save({ ...load(), ...b.engines }); } catch (e) {
        console.log('engines: ' + ctx.redact(e.message || e));
        return ctx.json(res, 500, { error: 'engines not saved' });
      }
      return ctx.json(res, 200, { ok: true, engines: load() });
    } },
  ];
  return { routes, load, env };
}
