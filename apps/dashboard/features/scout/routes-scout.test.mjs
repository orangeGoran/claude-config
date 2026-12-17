// Unit tests of apps/dashboard/features/scout/routes.mjs, the route module of the Scout drawer and the scout proposals.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/features/scout/routes-scout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoutRoutes, SCOUT_NEEDS } from './routes.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';

const DASH_REPO = fileURLToPath(new URL('../../../..', import.meta.url)).replace(/\/$/, '');
const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');

/** A fake context in a new temporary HOME; every function key that a case must not call throws. */
const fakeCtx = () => {
  const HOME = mkdtempSync(path.join(os.tmpdir(), 'routes-scout-'));
  const CENTRAL = path.join(HOME, '.claude', 'pipeline-dashboard');
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    HOME, CLAUDE_DIR: path.join(HOME, '.claude'), CENTRAL, DASH_REPO, ENV: process.env,
    safeName: (s) => /^[A-Za-z0-9._-]+$/.test(s || ''),
    loadJson: (f, fallback = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    tilde: (p) => (p && p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p),
    projByName: (n) => (n === 'demo' ? { name: 'demo' } : undefined),
    planPost: (fn) => fn,
  };
  for (const k of SCOUT_NEEDS) if (ctx[k] === undefined) ctx[k] = never(k);
  return ctx;
};

test('SCOUT_NEEDS: the fake context has every key, and a missing key gives one problem', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, SCOUT_NEEDS, 'scout'), []);
  const { chatMessage, ...less } = ctx;
  assert.deepEqual(contextProblems(less, SCOUT_NEEDS, 'scout'), ['scout needs chatMessage']);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('SCOUT_NEEDS is complete: the module reads no ctx key that the list does not name', () => {
  const read = new Set([...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  assert.ok(read.size > 0);
  assert.deepEqual([...read].filter((k) => !SCOUT_NEEDS.includes(k)), []);
});

test('features/scout/routes.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('./') && !s.startsWith('../')), []);
});

test('scoutRoutes: exactly the five Scout rows, and a good route table', () => {
  const ctx = fakeCtx();
  const { routes } = scoutRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path).sort(), [
    'GET /api/scout', 'POST /api/scout/confirm', 'POST /api/scout/dismiss', 'POST /api/scout/run', 'POST /api/scout/unmute',
  ]);
  assert.deepEqual(routeProblems(routes), []);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('status: no scout.json gives no config, no projects, no run, and the script path', () => {
  const ctx = fakeCtx();
  const s = scoutRoutes(ctx).status();
  assert.equal(s.config, false);
  assert.deepEqual(s.projects, []);
  assert.equal(s.running, false);
  assert.match(s.script, /\/apps\/scout\/scout\.mjs$/);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('status: a registered project with a known AWS profile, and a project that is not registered', () => {
  const ctx = fakeCtx();
  mkdirSync(path.join(ctx.HOME, '.claude'), { recursive: true });
  writeFileSync(path.join(ctx.HOME, '.claude', 'scout.json'), JSON.stringify({
    projects: { demo: { checks: ['stuck-prs'], aws: { profile: 'demo-scout' } }, ghost: {} },
  }));
  mkdirSync(path.join(ctx.HOME, '.aws'), { recursive: true });
  writeFileSync(path.join(ctx.HOME, '.aws', 'config'), '[profile demo-scout]\nregion = eu-central-1\n');
  const s = scoutRoutes(ctx).status();
  assert.equal(s.config, true);
  const demo = s.projects.find((p) => p.name === 'demo'), ghost = s.projects.find((p) => p.name === 'ghost');
  assert.equal(demo.registered, true);
  assert.deepEqual(demo.aws, { profile: 'demo-scout', ok: true });
  assert.equal(ghost.registered, false);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('unmute: an unknown or unsafe project name is refused; a muted check of demo is unmuted', () => {
  const ctx = fakeCtx();
  const scout = scoutRoutes(ctx);
  assert.deepEqual(scout.unmute({ project: 'nope', check: 'x' }), { ok: false, output: 'Unknown project.' });
  assert.deepEqual(scout.unmute({ project: '../demo', check: 'x' }), { ok: false, output: 'Unknown project.' });
  const f = path.join(ctx.CENTRAL, 'state', 'demo', 'scout.json');
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify({ learn: { mutedChecks: { 'stuck-prs': '2026-12-01T00:00:00.000Z' } } }));
  assert.deepEqual(scout.unmute({ project: 'demo', check: 'stuck-prs' }), { ok: true });
  const st = JSON.parse(readFileSync(f, 'utf8'));
  assert.equal(typeof st.unmuted['check:stuck-prs'], 'string');
  assert.equal(st.learn.mutedChecks['stuck-prs'], undefined);
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('unmute: safeName alone refuses a name with a path part, and nothing is written outside the state folder', () => {
  const ctx = fakeCtx();
  ctx.projByName = () => ({ name: 'any' }); // every name is "registered": only safeName can refuse
  const outside = path.join(ctx.CENTRAL, 'demo', 'scout.json');
  mkdirSync(path.dirname(outside), { recursive: true });
  writeFileSync(outside, JSON.stringify({ learn: { mutedChecks: { x: 'old' } } }));
  assert.deepEqual(scoutRoutes(ctx).unmute({ project: '../demo', check: 'x' }), { ok: false, output: 'Unknown project.' });
  assert.deepEqual(JSON.parse(readFileSync(outside, 'utf8')), { learn: { mutedChecks: { x: 'old' } } });
  rmSync(ctx.HOME, { recursive: true, force: true });
});

test('run: no scout.json gives the "Set up" text and starts nothing', () => {
  const ctx = fakeCtx();
  const r = scoutRoutes(ctx).run();
  assert.equal(r.ok, false);
  assert.match(r.output, /^Set up .*scout\.json first\.$/);
  assert.equal(existsSync(path.join(ctx.CENTRAL, 'logs', 'scout.log')), false);
  rmSync(ctx.HOME, { recursive: true, force: true });
});
