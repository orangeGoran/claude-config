// Unit tests of the usage route with a temporary home and server context.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usageRoutes, USAGE_NEEDS } from '../routes/usage.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const SRC = readFileSync(new URL('../routes/usage.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-usage-'));
  dirs.push(dir);
  const calls = [];
  return { HOME: dir, CENTRAL: path.join(dir, 'central'), calls, json: (...args) => calls.push(args) };
};

test('USAGE_NEEDS matches the context destructured by the module', () => {
  const keys = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual([...USAGE_NEEDS].sort(), keys.sort());
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, USAGE_NEEDS, 'usage'), []);
  const { json, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, USAGE_NEEDS, 'usage'), ['usage needs json']);
});

test('routes contains the usage method and path without duplicates', () => {
  const { routes } = usageRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => [r.method, r.path]), [['*', '/api/usage']]);
  assert.deepEqual(routeProblems(routes), []);
});

test('usage saves and merges Claude windows and resets expired windows', () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  usage.usageClaudeSave({ rateLimitType: 'five_hour', utilization: 0.456, resetsAt: 1 });
  usage.usageClaudeSave({ unifiedWindows: { seven_day: { utilization: 0.21, resetsAt: 0 } } });
  const saved = JSON.parse(readFileSync(path.join(ctx.CENTRAL, 'usage-claude.json'), 'utf8'));
  assert.equal(saved.windows.five_hour.pct, 46);
  assert.equal(saved.windows.seven_day.pct, 21);
  const windows = usage.usageState().claude.windows;
  assert.deepEqual(windows.map(({ name, pct, reset }) => ({ name, pct, reset })), [
    { name: 'five_hour', pct: 0, reset: true }, { name: 'seven_day', pct: 21, reset: undefined },
  ]);
});

test('usage reads Codex limits from a session file', () => {
  const ctx = fakeCtx(), dir = path.join(ctx.HOME, '.codex', 'sessions', '2026', '01', '02');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'session.jsonl'), JSON.stringify({ payload: { rate_limits: {
    limit_id: 'codex', plan_type: 'example', primary: { window_minutes: 300, used_percent: 12.6, resets_at: 0 },
    secondary: { window_minutes: 10080, used_percent: 34, resets_at: 0 },
  } } }) + '\n');
  const codex = usageRoutes(ctx).usageState().codex;
  assert.equal(codex.plan, 'example');
  assert.deepEqual(codex.windows.map(({ name, pct }) => ({ name, pct })), [
    { name: 'five_hour', pct: 13 }, { name: 'seven_day', pct: 34 },
  ]);
});

test('missing usage files give empty data and the route returns it', async () => {
  const ctx = fakeCtx(), usage = usageRoutes(ctx);
  const expected = { claude: { windows: [] }, codex: { windows: [] } };
  assert.deepEqual(usage.usageState(), expected);
  await usage.usageClaudeRefresh();
  await usage.routes[0].handler({ res: 'response' });
  assert.deepEqual(ctx.calls, [['response', 200, expected]]);
});
