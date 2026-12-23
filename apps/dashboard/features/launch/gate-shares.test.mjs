// Unit tests of the slot shares in the launch gate (gate.mjs) and in the launch line (routes.mjs), over a fake context.
//
//   node --test apps/dashboard/features/launch/gate-shares.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchRoutes, LAUNCH_NEEDS } from './routes.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';

const row = (project, slug, over = {}) => ({ key: project + '/' + slug, slug, archived: false, live: false, worktree: false, run: null, ...over });
const queued = { launch: { state: 'queued' } };
const BETA_FIRST = 'waits for beta: 0 of its 2 slots are in use (slot shares)';

/**
 * Runs `fn(w)` with the projects `shop` (group acme), `site` (group beta) and `notes` (no group), the run limit 4 and
 * the weights 1, 1 (2 slots each). `w.rows[<project>]` are its plan rows; `over` replaces keys of the context.
 */
const withShares = async (over, fn) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gate-shares-'));
  const w = { rows: { shop: [], site: [], notes: [] }, meta: {}, order: [], alive: new Set(), checked: [] };
  const log = path.join(dir, 'launcher.log'), launcherScript = path.join(dir, 'launcher.sh');
  writeFileSync(launcherScript, 'echo "$*" >> ' + JSON.stringify(log) + '\n');
  const proj = (name, group) => ({ name, group, hasPipeline: true, root: dir, launcherScript,
    plansDir: path.join(dir, name), autoRunsDir: path.join(dir, name, 'auto-runs') });
  w.projects = [proj('shop', 'acme'), proj('site', 'beta'), proj('notes')];
  for (const p of w.projects) mkdirSync(p.autoRunsDir, { recursive: true });
  w.write = (f, o) => { const to = path.join(dir, f); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, JSON.stringify(o)); };
  w.write('launch-gate.json', { maxRuns: 4 });
  w.write('group-shares.json', { groups: [{ group: 'acme', weight: 1 }, { group: 'beta', weight: 1 }] });
  w.ctx = {
    ...Object.fromEntries(LAUNCH_NEEDS.map((k) => [k, () => undefined])),
    json: (res, code, obj) => ({ code, obj }), planPost: (f) => f, allProjects: () => w.projects, CENTRAL: dir, ENV: process.env,
    loadJson: (f, d = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o)); },
    loadMeta: (p) => w.meta[p.name] || {}, holdsLock: () => true, takeLock: () => true, queueOn: () => true, loadOrder: () => w.order,
    startReadyNow: () => new Set(), chats: new Map(), worktreeOf: (p, slug) => path.join(dir, 'wt', slug),
    listPlans: async (p) => w.rows[p.name], pipelineLive: async (p, slug) => w.alive.has(slug),
    pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }], relatedEnv: () => '', enginesEnv: () => ({}),
    STALE_RUN_MS: 1e6, PENDING_MS: 1e6, GAP_MS: 0, GATE_FRESH_MS: 60000, TEST_TICK: false, LOST_LOCK: new Error('lost'),
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [] }), usageCodex: () => ({ windows: [] }) }),
    enginesNow: () => ({ load: () => ({}) }), poQuestions: () => [], pipelineBase: () => 'main',
    gitRaw: async () => ({ ok: true, code: 0, out: '' }), conductorNow: () => ({ sprintHold: () => null, sprintPaused: () => false }),
    sprintsNow: () => ({ mergeCheck: async (p, slug) => { w.checked.push(slug); return null; } }), ...over,
  };
  w.l = launchRoutes(w.ctx);
  w.gate = () => w.l.gateNow(w.projects);
  /** Puts a plan in the launch line, with its file and its row; `n` is its place. */
  w.line = (project, slug, n, item = {}) => {
    writeFileSync(path.join(dir, project, slug + '.md'), '# ' + slug + '\n');
    w.write(`launch-queue/${project}/${slug}.json`, { id: String(n).padStart(16, '0'), project, slug, mode: 'pr', at: new Date(1e12 + n).toISOString(), ...item });
    w.rows[project].push(row(project, slug, queued));
  };
  w.started = () => { try { return readFileSync(log, 'utf8').trim().split('\n'); } catch { return []; } };
  w.quiet = async () => { while ([...w.l.launches.values()].some((x) => x.state === 'starting')) await new Promise((r) => setTimeout(r, 10)); };
  try { await fn(w); } finally { await w.quiet(); rmSync(dir, RM_RETRY); }
};
const plain = (o) => ({ ...o });

test('gateNow: the used slots per group, also of a plan in done/ and of a marked start in the line', async () => {
  await withShares({}, async (w) => {
    w.rows.shop = [row('shop', 'a1', { live: true }), row('shop', 'a2', { archived: true, worktree: true }), row('shop', 'a3', { archived: true, worktree: true })];
    w.alive.add('a2');
    w.rows.notes = [row('notes', 'n1', { live: true })];
    w.line('site', 'b1', 1, { startedAt: Date.now() });
    const { share, running } = await w.gate();
    assert.equal(running, 4);
    assert.deepEqual(plain(share.running), { acme: 2, beta: 1, '': 1 });
    assert.deepEqual(plain(share.slots), { acme: 2, beta: 2, '': 0 });
    assert.deepEqual(share.groups.map((g) => g.group), ['acme', 'beta', '']);
    assert.deepEqual([...w.l.groupRanks(w.projects)], [['acme', 0], ['beta', 1], ['', 2]]);
  });
});

test('lastGate gives the gate result, and queuedLaunch the reason of a closed gate', async () => {
  await withShares({}, async (w) => {
    assert.equal(w.l.lastGate(), null);
    w.line('shop', 'a1', 1);
    w.rows.site = [1, 2, 3, 4].map((n) => row('site', 'b' + n, { live: true }));
    await w.gate();
    assert.equal(w.l.lastGate().open, false);
    assert.equal(w.l.queuedLaunch(w.l.readQueue(), 'shop/a1').reason, w.l.lastGate().reason);
    assert.ok(w.l.lastGate().reason);
  });
});

test('GET /api/launch-gate?check=1 has no share key', async () => {
  await withShares({}, async (w) => {
    const get = w.l.routes.find((r) => r.method === 'GET' && r.path === '/api/launch-gate').handler;
    const { obj } = await get({ res: {}, url: new URL('http://127.0.0.1/api/launch-gate?check=1') });
    assert.deepEqual(Object.keys(obj).sort(), ['gapMs', 'gate', 'items', 'maxRuns', 'on', 'quotaPct']);
    assert.deepEqual(Object.keys(obj.gate).sort(), ['open', 'quota', 'reason', 'running']);
  });
});

test('noteDue: a due resume makes its group ready until it is not due or its plan is in done/', async () => {
  await withShares({}, async (w) => {
    const ready = async () => (await w.gate()).share.ready.beta;
    w.rows.site = [row('site', 'b1', { worktree: true, run: { outcome: 'stopped' } })];
    assert.deepEqual(await ready(), []);
    w.l.noteDue('site/b1', true);
    assert.deepEqual(await ready(), ['site/b1']);
    w.rows.site[0].archived = true;
    assert.deepEqual(await ready(), []);
    w.rows.site[0].archived = false;
    w.l.noteDue('site/b1', false);
    assert.deepEqual(await ready(), []);
  });
});

test('noteOriginHeld: a met plan that its origin copy holds takes no turn until the hold ends', async () => {
  await withShares({}, async (w) => {
    w.rows.site = [row('site', 'b1', { waits: [{ met: true }] })];
    const wait = async () => w.l.shareWait(await w.gate(), 'acme', 'shop/a1');
    w.rows.shop = [row('shop', 'a0', { live: true }), row('shop', 'a9', { live: true })];
    assert.equal(await wait(), BETA_FIRST);
    w.l.noteOriginHeld('site/b1', true);
    assert.equal(await wait(), null);
    w.l.noteOriginHeld('site/b1', false);
    assert.equal(await wait(), BETA_FIRST);
  });
});

test('shareWait: the text of the group that goes first; null in the start order, with the line off and with no picture', async () => {
  let on = true;
  await withShares({ queueOn: () => on }, async (w) => {
    w.rows.site = [row('site', 'b1', queued)];
    w.rows.shop = [row('shop', 'a0', { live: true }), row('shop', 'a9', { live: true })];
    const gate = await w.gate();
    assert.equal(w.l.shareWait(gate, 'acme', 'shop/a1'), BETA_FIRST);
    assert.equal(w.l.shareWait(gate, undefined, 'notes/n1'), BETA_FIRST);
    assert.equal(w.l.shareWait(gate, 'beta', 'site/b1'), null);
    assert.equal(w.l.shareWait(gate, 'acme', 'shop/a1', ['shop/a1']), null);
    w.order = ['shop/a1'];
    assert.equal(w.l.shareWait(gate, 'acme', 'shop/a1'), null);
    assert.equal(w.l.shareWait(gate, 'acme', 'shop/a1', []), BETA_FIRST, 'the given order counts');
    assert.equal(w.l.shareWait(null, 'acme', 'shop/a2'), null);
    on = false;
    assert.equal(w.l.shareWait(gate, 'acme', 'shop/a2'), null);
  });
});

test('gateNow: after the hold time the group is skipped, and an older check that ends later does not change the holds', async (t) => {
  const old = process.env.DASH_SHARE_HOLD_MS;
  process.env.DASH_SHARE_HOLD_MS = '1000';
  try {
    await withShares({}, async (w) => {
      const start = Date.now();
      let now = start;
      t.mock.method(Date, 'now', () => now);
      w.rows.shop = [row('shop', 'a0', { live: true }), row('shop', 'a9', { live: true }), row('shop', 'a1', queued)];
      const one = [row('site', 'b1', queued)], two = [...one, row('site', 'b2', queued)];
      let release;
      w.ctx.listPlans = async (p) => {
        if (p.name === 'shop') await new Promise((r) => { release = r; });
        return p.name === 'site' ? two : w.rows[p.name];
      };
      const older = w.gate();
      await new Promise((r) => setImmediate(r));
      w.ctx.listPlans = async (p) => (p.name === 'site' ? one : w.rows[p.name]);
      const first = await w.gate();
      assert.deepEqual(first.share.skip, []);
      now = start + 900;
      const freed = older;
      release();
      await freed;
      now = start + 1000;
      const gate = await w.gate();
      assert.deepEqual(gate.share.skip, ['beta']);
      assert.equal(w.l.shareWait(gate, 'acme', 'shop/a1'), null);
    });
  } finally { if (old === undefined) delete process.env.DASH_SHARE_HOLD_MS; else process.env.DASH_SHARE_HOLD_MS = old; }
});

test('the line: a plan of a group at its share waits with no git check, and the later plan of the other group starts', async () => {
  await withShares({}, async (w) => {
    w.rows.shop = [row('shop', 'a0', { live: true }), row('shop', 'a9', { live: true })];
    w.line('shop', 'a1', 1);
    w.line('site', 'b1', 2);
    await w.l.queueTick();
    await w.quiet();
    assert.deepEqual(w.started(), ['--to-pr b1.md']);
    assert.ok(!w.checked.includes('a1'));
    assert.deepEqual(w.l.readQueue().map((q) => q.slug), ['a1']);
    // no other group is ready now: the free slot is lent
    w.rows.site = [row('site', 'b1', { live: true })];
    await w.l.queueTick();
    await w.quiet();
    assert.deepEqual(w.started(), ['--to-pr b1.md', '--to-pr a1.md']);
  });
});
