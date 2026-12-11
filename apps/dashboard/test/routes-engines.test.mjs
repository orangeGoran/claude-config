// Unit tests of apps/dashboard/routes/engines.mjs, the route module of the engine per pipeline step.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/test/routes-engines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { enginesRoutes, ENGINES_NEEDS } from '../routes/engines.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const SRC = readFileSync(new URL('../routes/engines.mjs', import.meta.url), 'utf8');

/** A fake context in a new temporary HOME; `json` records the answer, `usageCodex` gives `usage`. */
const fakeCtx = (usage = { windows: [] }) => {
  const HOME = mkdtempSync(path.join(os.tmpdir(), 'routes-engines-'));
  const CENTRAL = path.join(HOME, '.claude', 'pipeline-dashboard');
  const ctx = {
    HOME, CENTRAL,
    json: (res, code, body) => { res.code = code; res.body = body; return res; },
    loadJson: (f, fallback = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    writeJsonFile: (f, o) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o)); },
    redact: (s) => String(s),
    usageCodex: () => usage,
  };
  return ctx;
};
const call = async (routes, method, p, b) => {
  const res = {};
  await routes.find((r) => r.method === method && r.path === p).handler({ res, b });
  return res;
};

test('ENGINES_NEEDS: the fake context has every key, and a context without usageCodex is refused', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, ENGINES_NEEDS, 'engines'), []);
  const { usageCodex, ...less } = ctx;
  assert.deepEqual(contextProblems(less, ENGINES_NEEDS, 'engines'), ['engines needs usageCodex']);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('ENGINES_NEEDS is complete: the module reads no ctx key that the list does not name, and the list names no unused key', () => {
  const read = new Set([...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...read].filter((k) => !ENGINES_NEEDS.includes(k)), []);
  assert.deepEqual(ENGINES_NEEDS.filter((k) => !read.has(k)), []);
});

test('routes/engines.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('./') && !s.startsWith('../')), []);
});

test('enginesRoutes: exactly the two engine rows, and a good route table', () => {
  const ctx = fakeCtx();
  const { routes } = enginesRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path).sort(), ['GET /api/engines', 'POST /api/engines']);
  assert.deepEqual(routeProblems(routes), []);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('GET: no file gives claude for each step, the lists, the labels, the limit and the Codex reading', async () => {
  const usage = { windows: [{ name: 'five_hour', pct: 12, resetsAt: 1, at: 1 }] };
  const ctx = fakeCtx(usage);
  const r = await call(enginesRoutes(ctx).routes, 'GET', '/api/engines');
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.engines, { 'code-review': 'claude', 'test-review': 'claude' });
  assert.deepEqual(r.body.steps, ['code-review', 'test-review']);
  assert.deepEqual(r.body.values, ['claude', 'codex']);
  assert.equal(r.body.labels['test-review'], 'verify › test-review');
  assert.deepEqual(r.body.valueLabels['test-review'], { claude: 'Claude (today)', codex: 'Codex' });
  assert.equal(r.body.nearPct, 90);
  assert.deepEqual(r.body.codex, usage);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('POST merges, refuses a bad body with 400, and env() gives the saved engine', async () => {
  const ctx = fakeCtx();
  const eng = enginesRoutes(ctx);
  assert.equal(eng.env().AUTO_PIPELINE_ENGINE_TEST_REVIEW, 'claude');
  const ok = await call(eng.routes, 'POST', '/api/engines', { engines: { 'test-review': 'codex' } });
  assert.equal(ok.code, 200);
  assert.deepEqual(ok.body, { ok: true, engines: { 'code-review': 'claude', 'test-review': 'codex' } });
  assert.deepEqual(JSON.parse(readFileSync(path.join(ctx.CENTRAL, 'engines.json'), 'utf8')), { 'code-review': 'claude', 'test-review': 'codex' });
  assert.equal(eng.env().AUTO_PIPELINE_ENGINE_TEST_REVIEW, 'codex');
  assert.equal(eng.env().AUTO_PIPELINE_ENGINE_CODE_REVIEW, 'claude');
  for (const b of [{}, undefined, { engines: [] }, { engines: null }, { engines: { 'test-review': 'gpt' } }, { engines: { implement: 'codex' } }]) {
    const bad = await call(eng.routes, 'POST', '/api/engines', b);
    assert.equal(bad.code, 400, JSON.stringify(b));
    assert.deepEqual(bad.body, { error: 'bad engines' });
  }
  assert.deepEqual(eng.load(), { 'code-review': 'claude', 'test-review': 'codex' });
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('a Codex usage read that throws: env() gives the saved engines with no note, and GET gives no reading', async () => {
  const ctx = fakeCtx();
  ctx.usageCodex = () => { throw new Error("ENOENT: no such file, stat '/tmp/x.jsonl'"); };
  const eng = enginesRoutes(ctx);
  assert.equal((await call(eng.routes, 'POST', '/api/engines', { engines: { 'test-review': 'codex' } })).code, 200);
  assert.deepEqual(eng.env(), { AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude', AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: '' });
  const r = await call(eng.routes, 'GET', '/api/engines');
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.codex, { windows: [] });
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('POST: a write error answers 500 and logs no path', async () => {
  const ctx = fakeCtx();
  ctx.writeJsonFile = () => { throw new Error('EACCES: /private/x'); };
  ctx.redact = () => 'redacted';
  const r = await call(enginesRoutes(ctx).routes, 'POST', '/api/engines', { engines: { 'code-review': 'codex' } });
  assert.equal(r.code, 500);
  assert.deepEqual(r.body, { error: 'engines not saved' });
  rmSync(ctx.HOME, { recursive: true, force: true });
});
