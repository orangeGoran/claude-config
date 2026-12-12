import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { machineCores } from '../../core/test-line.mjs';
import { TEST_LINE_NEEDS, testLineRoutes } from './routes.mjs';
import { whoOf } from './line-rows.mjs';

const cores = machineCores();

/** Makes a fake context with a temp pool folder and two made-up projects; gives the routes, the calls and the paths. */
function fake() {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-line-')));
  const pool = path.join(tmp, 'check-slots');
  const proj = (name) => ({ name, root: path.join(tmp, name), worktrees: path.join(tmp, 'worktrees', name),
    legacyWorktrees: path.join(tmp, 'worktrees') });
  const projects = [proj('acme-web'), proj('demo-api')];
  const calls = [];
  const ctx = {
    json: (res, code, obj) => { calls.push({ code, obj }); return obj; },
    ENV: { CHECK_SLOT_DIR: pool },
    allProjects: () => projects,
    tilde: (p) => p.replace(tmp, '~tmp'),
  };
  const { routes } = testLineRoutes(ctx);
  const route = (method, p) => routes.find((r) => r.method === method && r.path === p).handler;
  const get = async () => { await route('GET', '/api/test-line')({ res: {} }); return calls.at(-1); };
  const post = async (b) => { await route('POST', '/api/test-budget')({ res: {}, b }); return calls.at(-1); };
  return { tmp, pool, projects, ctx, get, post, done: () => rmSync(tmp, { recursive: true, force: true }) };
}

const ticket = (pool, n, data) => {
  mkdirSync(pool, { recursive: true });
  writeFileSync(path.join(pool, `ticket-${String(n).padStart(12, '0')}.lock`), JSON.stringify(data));
};

test('the needs: a full context has no problem, a context without allProjects names it', () => {
  const f = fake();
  try {
    assert.deepEqual(contextProblems(f.ctx, TEST_LINE_NEEDS, 'test-line'), []);
    const { allProjects: _, ...less } = f.ctx;
    assert.deepEqual(contextProblems(less, TEST_LINE_NEEDS, 'test-line'), ['test-line needs allProjects']);
  } finally { f.done(); }
});

test('whoOf: two projects that share one legacy folder give no project for a run in it', () => {
  const f = fake();
  try {
    assert.equal(whoOf(path.join(f.tmp, 'worktrees', '20261212-000000-old'), f.projects, (p) => p), null);
  } finally { f.done(); }
});

test('GET /api/test-line: no pool, a pool with only budget.json, a saved value above the cores', async () => {
  const f = fake();
  try {
    let { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.deepEqual([obj.used, obj.oldSlots, obj.tickets, obj.runs, obj.waitingRuns, obj.saved], [0, 0, [], [], 0, null]);
    assert.equal(obj.cores, cores);
    assert.equal(obj.budget, obj.defaultBudget);
    mkdirSync(f.pool, { recursive: true });
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: 1 }));
    ({ code, obj } = await f.get());
    assert.deepEqual([code, obj.runs, obj.saved, obj.budget], [200, [], 1, 1]);
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: cores + 5 }));
    ({ obj } = await f.get());
    assert.deepEqual([obj.saved, obj.budget], [cores + 5, cores]);
  } finally { f.done(); }
});

test('POST /api/test-budget: a valid value writes the file through a rename, null deletes it', async () => {
  const f = fake();
  try {
    let { code, obj } = await f.post({ cores: 1 });
    assert.equal(code, 200);
    assert.deepEqual(obj, { ok: true, budget: 1, saved: 1 });
    assert.deepEqual(JSON.parse(readFileSync(path.join(f.pool, 'budget.json'), 'utf8')), { cores: 1 });
    assert.deepEqual(readdirSync(f.pool).filter((n) => n.startsWith('.tmp-')), []);
    ({ obj } = await f.get());
    assert.deepEqual([obj.budget, obj.saved], [1, 1]);
    ({ code, obj } = await f.post({ cores: null }));
    assert.equal(code, 200);
    assert.equal(existsSync(path.join(f.pool, 'budget.json')), false);
    assert.equal(obj.saved, null);
    assert.equal(obj.budget, (await f.get()).obj.defaultBudget);
  } finally { f.done(); }
});

test('POST /api/test-budget: a bad value gives 400 and the file does not change', async () => {
  const f = fake();
  try {
    await f.post({ cores: 1 });
    const file = path.join(f.pool, 'budget.json');
    const before = readFileSync(file, 'utf8');
    for (const b of [{ cores: 0 }, { cores: 2.5 }, { cores: '4' }, { cores: cores + 1 }, {}, [], 'x']) {
      const { code, obj } = await f.post(b);
      assert.equal(code, 400, JSON.stringify(b));
      assert.equal(obj.error, `cores must be a whole number from 1 to ${cores}, or null`);
      assert.equal(readFileSync(file, 'utf8'), before);
    }
  } finally { f.done(); }
});

test('GET /api/test-line: tickets get their project, slug and folder, and group into runs', async () => {
  const f = fake();
  try {
    const now = Date.now();
    const wt = path.join(f.tmp, 'worktrees', 'acme-web', '20261212-000000-demo');
    mkdirSync(f.projects[0].root, { recursive: true });
    mkdirSync(wt, { recursive: true });
    ticket(f.pool, 1, { pid: process.pid, need: 1, part: 1, parts: 1, state: 'run', cores: 3, suite: 'full', root: f.projects[0].root, at: now });
    ticket(f.pool, 2, { pid: process.ppid, need: 1, part: 1, parts: 1, state: 'wait', suite: 'one', root: wt, at: now - 5000 });
    let { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.equal(obj.used, 3, 'the cores of the running ticket, not 1 per ticket');
    assert.equal(obj.oldSlots, 0);
    // a live old slot file (a wrapper that is not upgraded) holds half the budget: budget 4 → 2 cores
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: Math.min(4, cores) }));
    writeFileSync(path.join(f.pool, 'slot-1.lock'), JSON.stringify({ pid: process.pid }));
    ({ code, obj } = await f.get());
    assert.equal(obj.oldSlots, 1);
    assert.equal(obj.used, 3 + Math.ceil(obj.budget / 2));
    rmSync(path.join(f.pool, 'slot-1.lock'));
    rmSync(path.join(f.pool, 'budget.json'));
    assert.deepEqual(obj.tickets.map((t) => [t.number, t.project, t.slug, t.folder]), [
      [1, 'acme-web', null, '~tmp/acme-web'],
      [2, 'acme-web', '20261212-000000-demo', '~tmp/worktrees/acme-web/20261212-000000-demo'],
    ]);
    assert.equal(obj.runs.length, 2);
    assert.equal(obj.waitingRuns, 1);
    assert.equal(obj.runs[1].inLineMs >= 5000, true);
  } finally { f.done(); }
});

test('GET /api/test-line: a ticket that is gone on the read is skipped, not a 500', async () => {
  const f = fake();
  try {
    mkdirSync(f.pool, { recursive: true });
    symlinkSync(path.join(f.pool, 'missing'), path.join(f.pool, 'ticket-000000000009.lock'));
    const { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.deepEqual(obj.tickets, []);
  } finally { f.done(); }
});

test('POST /api/test-budget: a pool path that is a file gives 500 test line error', async () => {
  const f = fake();
  try {
    writeFileSync(f.pool, 'not a folder');
    const { code, obj } = await f.post({ cores: 1 });
    assert.deepEqual([code, obj], [500, { error: 'test line error' }]);
  } finally { f.done(); }
});
