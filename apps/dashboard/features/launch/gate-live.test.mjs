// Unit tests of the live checks of the finished plans in the launch gate (globalRunning() of gate.mjs), over a fake context.
//
//   node --test apps/dashboard/features/launch/gate-live.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { launchRoutes, LAUNCH_NEEDS } from './routes.mjs';
import { projectRunsRoutes } from '../../routes/project-runs.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';

/** A row of a plan in done/. */
const doneRow = (slug, worktree) => ({ key: 'shop/' + slug, slug, archived: true, live: false, worktree, run: null });

/**
 * Runs `fn({ dir, ctx, proj, gate })` with the one project `shop` and its plan rows `rows`. `gate()` checks the gate;
 * a test replaces the live checks in `ctx` before it calls `gate()`.
 */
const withGate = async (rows, fn) => {
  const dir = testTmpDir('gate-live-');
  const proj = { name: 'shop', group: 'acme', hasPipeline: true, root: dir, plansDir: path.join(dir, 'plans'),
    worktrees: path.join(dir, 'trees'), legacyWorktrees: path.join(dir, 'old') };
  const ctx = {
    ...Object.fromEntries(LAUNCH_NEEDS.map((k) => [k, () => undefined])),
    allProjects: () => [proj], CENTRAL: dir, ENV: process.env,
    loadJson: (f, d = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o)); },
    loadMeta: () => ({}), queueOn: () => true, loadOrder: () => [], startReadyNow: () => new Set(), chats: new Map(),
    listPlans: async () => rows, STALE_RUN_MS: 1e6, PENDING_MS: 1e6, GAP_MS: 0, GATE_FRESH_MS: 60000, TEST_TICK: false,
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [] }), usageCodex: () => ({ windows: [] }) }),
  };
  try { await fn({ dir, ctx, proj, gate: () => launchRoutes(ctx).gateNow([proj]) }); }
  finally { rmSync(dir, RM_RETRY); }
};

test('gateNow: the live checks of the finished plans of a project start together', async () => {
  const rows = [doneRow('a1', true), doneRow('a2', true), doneRow('a3', true), doneRow('a4', false)];
  await withGate(rows, async ({ ctx, gate }) => {
    const asked = [];
    let release;
    const released = new Promise((r) => { release = r; });
    ctx.pipelineLive = async (p, slug) => { asked.push(slug); await released; return slug !== 'a2'; };
    const check = gate();
    try {
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      assert.deepEqual(asked, ['a1', 'a2', 'a3']);
    } finally { release(); await check; }
    assert.equal((await check).running, 2);
  });
});

test('gateNow: one process read for all finished plans of a project', async () => {
  const rows = Array.from({ length: 20 }, (_, i) => doneRow('done-' + (i + 1), true));
  await withGate(rows, async ({ dir, ctx, gate }) => {
    const bin = path.join(dir, 'bin'), calls = path.join(dir, 'ps-calls');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'ps'), `#!/bin/sh\necho x >> '${calls}'\necho 'skill-auto-pipeline done-7.md'\n`, { mode: 0o755 });
    writeFileSync(path.join(bin, 'lsof'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    ctx.pipelineLive = projectRunsRoutes({ HOME: dir, chatNow: () => ({ chats: new Map(), parked: new Map() }) }).pipelineLive;
    const oldPath = process.env.PATH;
    process.env.PATH = bin + path.delimiter + oldPath;
    try { assert.equal((await gate()).running, 1); }
    finally { process.env.PATH = oldPath; }
    assert.equal(readFileSync(calls, 'utf8'), 'x\n');
  });
});

test('gateNow: a "running" report with no process counts for one minute after its last write', async () => {
  for (const [age, running] of [[30_000, 1], [61_000, 0]]) {
    const row = { key: 'shop/r1', slug: 'r1', archived: false, live: false, run: { outcome: 'running', status: 'RUNNING' } };
    await withGate([row], async ({ ctx, gate }) => {
      ctx.pipelineLive = async () => false;
      // set directly before the check: a slow computer only makes the report older
      row.reportAt = Date.now() - age;
      assert.equal((await gate()).running, running, `a report ${age} ms old`);
    });
  }
});

test('gateNow: a project with no pipeline counts its finished plans from genericRunInfo()', async () => {
  await withGate([doneRow('a1', false), doneRow('a2', false)], async ({ ctx, proj, gate }) => {
    proj.hasPipeline = false;
    const asked = [];
    ctx.pipelineLive = async (p, slug) => { asked.push(slug); return true; };
    ctx.genericRunInfo = (p, slug) => ({ run: null, live: slug === 'a2' });
    assert.equal((await gate()).running, 1);
    assert.deepEqual(asked, []);
  });
});
