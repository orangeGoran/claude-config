// Tests of the engines of a sprint in apps/dashboard/features/sprints/routes.mjs: POST /api/sprint/engines, the engines
// of POST /api/sprint, enginesFor(group, planText) and the engines of the sprint items of GET /api/ledger.
// A fake server context over a temporary folder, built as in routes-sprints.test.mjs (the route count stays there).
//
//   node --test apps/dashboard/features/sprints/routes-sprint-engines.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, unlinkSync, renameSync, linkSync, appendFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sprintsRoutes, SPRINTS_NEEDS } from './routes.mjs';
import { sprintText } from './sprints.mjs';
import { ENGINE_STEPS } from '../../engines.mjs';

/** The file API of CONDUCTOR_IO in server.mjs, on node:fs. */
const IO = {
  read: (f) => { try { return readFileSync(f, 'utf8'); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return ''; throw e; } },
  write: (f, t) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f + '.tmp', t); renameSync(f + '.tmp', f); },
  remove: (f) => { try { unlinkSync(f); } catch (e) { if (!e || (e.code !== 'ENOENT' && e.code !== 'ENOTDIR')) throw e; } },
  rename: (from, to) => renameSync(from, to),
  link: (from, to) => linkSync(from, to),
  append: (f, t) => appendFileSync(f, t),
  stat: (f) => { try { const s = statSync(f); return { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino }; } catch { return null; } },
};

const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

/** A fake context in a new temporary folder; `over` replaces keys. Every key that a case must not call throws. */
const fakeCtx = (over = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-sprint-engines-'));
  DIRS.push(dir);
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    dir,
    LEDGER_DIR: dir,
    ledgerNow: () => ({ LEDGER_DIR: dir, CONDUCTOR_IO: IO }),
    allProjects: () => [{ name: 'acme-api', group: 'acme' }, { name: 'acme-web', group: 'acme' }],
    groupChatProj: (g) => (g === 'acme' ? { name: 'group:acme', group: 'acme' } : null),
    groupProjects: (g, list) => list.filter((p) => p.group === g),
    loadJson: (f, fallback = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    tilde: (p) => p,
    STALE_RUN_MS: 30 * 60 * 1000,
    holdsLock: () => false,
    eventsFile: () => path.join(dir, 'none.jsonl'),
    json: () => {},
    // the saved ⚙ engines (routes/engines.mjs load()): test on Codex, the rest on Claude
    enginesNow: () => ({ load: () => ({ implement: 'claude', test: 'codex', 'code-review': 'claude', 'test-review': 'claude' }) }),
    ...over,
  };
  for (const k of SPRINTS_NEEDS) if (ctx[k] === undefined) ctx[k] = never(k);
  return ctx;
};
const fileOf = (ctx, name) => path.join(ctx.LEDGER_DIR, 'acme', 'sprints', name + '.md');

/** Gives the local time `days` days from now as `YYYY-MM-DD HH:MM`. */
const at = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};
/** Writes the sprint file `name` of group acme with status `status`; `edit` changes the text first. */
const writeSprint = (ctx, name, status, edit = (t) => t, tickets = ['#41 Language']) => {
  const text = sprintText({ name, goal: 'Demo', deadline: at(1), tickets, priority: 1 });
  assert.equal(typeof text, 'string');
  mkdirSync(path.dirname(fileOf(ctx, name)), { recursive: true });
  writeFileSync(fileOf(ctx, name), edit(text.replace('- **Status**: proposed', '- **Status**: ' + status)));
};
const addLines = (...lines) => (t) => t.replace('- **Everything else**: waits\n', '- **Everything else**: waits\n' + lines.map((l) => l + '\n').join(''));
const plan = (sprint) => ['# Plan: x', '', '- **Base**: main', ...(sprint ? ['- **Sprint**: ' + sprint] : []), '', '## Goal', '', 'Body.'].join('\n');

test('POST /api/sprint/engines: adds the line to an active sprint, then global removes the step and the line', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'lang-demo', 'active');
  const s = sprintsRoutes(ctx);
  const before = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  const r = s.setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'codex', 'test-review': 'codex' } });
  assert.deepEqual(r, { code: 200, body: { ok: true, engines: { test: 'codex', 'test-review': 'codex' } } });
  const t = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  assert.equal(t, addLines('- **Engines**: test codex, test-review codex')(before));
  // the route row sends the same answer
  const row = s.routes.find((x) => x.method === 'POST' && x.path === '/api/sprint/engines');
  assert.ok(row);
  const r2 = s.setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'global' } });
  assert.deepEqual(r2.body, { ok: true, engines: { 'test-review': 'codex' } });
  assert.ok(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8').includes('- **Engines**: test-review codex\n'));
  const r3 = s.setEngines({ group: 'acme', name: 'lang-demo', engines: { 'test-review': 'global' } });
  assert.deepEqual(r3.body, { ok: true, engines: {} });
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), before);
});

test('POST /api/sprint/engines: claude-lean is saved for code-review and refused with 400 for another step', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'lang-demo', 'active');
  const s = sprintsRoutes(ctx);
  const before = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  assert.deepEqual(s.setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'claude-lean' } }), { code: 400, body: { error: 'bad engines' } });
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), before);
  const r = s.setEngines({ group: 'acme', name: 'lang-demo', engines: { 'code-review': 'claude-lean' } });
  assert.deepEqual(r, { code: 200, body: { ok: true, engines: { 'code-review': 'claude-lean' } } });
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), addLines('- **Engines**: code-review claude-lean')(before));
});

test('POST /api/sprint/engines: 400 for bad input, 404 for a missing sprint, 409 for an ended sprint', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'old', 'ended');
  const s = sprintsRoutes(ctx);
  const bad = [
    [{ group: 'nope', name: 'old', engines: { test: 'codex' } }, 'bad group'],
    [{ group: 'acme', name: 'Bad_Name', engines: { test: 'codex' } }, 'bad name'],
    [{ group: 'acme', name: 'old', engines: 'test codex' }, 'bad engines'],
    [{ group: 'acme', name: 'old', engines: ['codex'] }, 'bad engines'],
    [{ group: 'acme', name: 'old', engines: null }, 'bad engines'],
    [{ group: 'acme', name: 'old', engines: { deploy: 'codex' } }, 'bad engines'],
    [{ group: 'acme', name: 'old', engines: { test: 'gpt' } }, 'bad engines'],
  ];
  for (const [b, error] of bad) assert.deepEqual(s.setEngines(b), { code: 400, body: { error } }, JSON.stringify(b));
  assert.deepEqual(s.setEngines({ group: 'acme', name: 'gone', engines: { test: 'codex' } }), { code: 404, body: { error: 'sprint not found' } });
  const ended = s.setEngines({ group: 'acme', name: 'old', engines: { test: 'codex' } });
  assert.equal(ended.code, 409);
  assert.match(ended.body.error, /^sprint old is ended/);
});

test('POST /api/sprint/engines: two Engines lines give 409 and the file stays unchanged', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'lang-demo', 'active', addLines('- **Engines**: test codex', '- **Engines**: implement codex'));
  const before = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  const r = sprintsRoutes(ctx).setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'claude' } });
  assert.deepEqual(r, { code: 409, body: { error: 'the sprint has errors: the header has more than one Engines line' } });
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), before);
});

test('POST /api/sprint/engines: an error that the file already had does not block the change, and stays', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'lang-demo', 'active', (t) => t, ['#41 Language @acme-nope']);
  const s = sprintsRoutes(ctx);
  assert.deepEqual(s.load('acme')[0].sprint.errors, ['@acme-nope is not a project of the group']);
  const r = s.setEngines({ group: 'acme', name: 'lang-demo', engines: { implement: 'codex' } });
  assert.deepEqual(r, { code: 200, body: { ok: true, engines: { implement: 'codex' } } });
  const after = s.load('acme')[0].sprint;
  assert.deepEqual(after.engines, { implement: 'codex' });
  assert.deepEqual(after.errors, ['@acme-nope is not a project of the group']);
});

test('POST /api/sprint/engines: an error that only the new parse has gives 409 and the file stays unchanged', () => {
  // acme-web leaves the group between the sprint read and the check of the new text: its ticket gets a new error
  let calls = 0;
  const ctx = fakeCtx({ allProjects: () => (calls++ === 0
    ? [{ name: 'acme-api', group: 'acme' }, { name: 'acme-web', group: 'acme' }]
    : [{ name: 'acme-api', group: 'acme' }]) });
  writeSprint(ctx, 'lang-demo', 'active', (t) => t, ['#41 Language @acme-web']);
  const before = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  const r = sprintsRoutes(ctx).setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'codex' } });
  assert.deepEqual(r, { code: 409, body: { error: 'the sprint has errors: @acme-web is not a project of the group' } });
  assert.equal(calls, 2);
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), before);
});

test('POST /api/sprint/engines: a file that changes between the read and the write gives 409', () => {
  let first = true;
  const io = { ...IO, stat: (f) => {
    const s = IO.stat(f);
    // the stamp of the read is older than the file at the write: another save came in between
    if (s && first && f.endsWith('lang-demo.md')) { first = false; return { ...s, mtimeMs: s.mtimeMs - 1000 }; }
    return s;
  } };
  const ctx = fakeCtx();
  ctx.ledgerNow = () => ({ LEDGER_DIR: ctx.dir, CONDUCTOR_IO: io });
  writeSprint(ctx, 'lang-demo', 'active');
  const before = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  const r = sprintsRoutes(ctx).setEngines({ group: 'acme', name: 'lang-demo', engines: { test: 'codex' } });
  assert.deepEqual(r, { code: 409, body: { error: 'sprint changed, try again' } });
  assert.equal(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8'), before);
});

test('POST /api/sprint: engines writes the line; a replace with no engines keeps the old line', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  const body = { group: 'acme', name: 'lang-demo', goal: 'Demo', deadline: at(1), tickets: ['#41 Language'] };
  assert.equal(s.propose({ ...body, engines: { 'test-review': 'codex', test: 'codex' } }).code, 200);
  assert.ok(readFileSync(fileOf(ctx, 'lang-demo'), 'utf8').includes('- **Engines**: test codex, test-review codex\n'));
  const r = s.propose({ ...body, goal: 'Demo two' });
  assert.equal(r.code, 200);
  assert.equal(r.body.replaced, true);
  const t = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  assert.ok(t.includes('Demo two'));
  assert.ok(t.includes('- **Engines**: test codex, test-review codex\n'));
  assert.deepEqual(s.propose({ ...body, engines: { test: 'gpt' } }), { code: 400, body: { error: 'bad engines' } });
});

test('enginesFor: the engines of a proposed, active and paused sprint; null otherwise', () => {
  const ctx = fakeCtx();
  const E = addLines('- **Engines**: test codex');
  writeSprint(ctx, 'act', 'active', E);
  writeSprint(ctx, 'pau', 'paused', E);
  writeSprint(ctx, 'pro', 'proposed', E);
  writeSprint(ctx, 'end', 'ended', E);
  writeSprint(ctx, 'none', 'active');
  writeSprint(ctx, 'bad', 'active', addLines('- **Engines**: test gpt'));
  writeSprint(ctx, 'two', 'active', addLines('- **Engines**: test codex', '- **Engines**: implement codex'));
  const s = sprintsRoutes(ctx);
  for (const n of ['act', 'pau', 'pro']) assert.deepEqual(s.enginesFor('acme', plan(n)), { name: n, engines: { test: 'codex' } }, n);
  for (const n of ['end', 'none', 'bad', 'two', 'missing']) assert.equal(s.enginesFor('acme', plan(n)), null, n);
  assert.equal(s.enginesFor('acme', plan(null)), null);
  assert.equal(s.enginesFor('acme', ''), null);
  assert.equal(s.enginesFor(undefined, plan('act')), null);
  assert.equal(s.enginesFor('../x', plan('act')), null);
});

test('enginesFor: a sprint read that throws gives null and one log line', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'act', 'active', addLines('- **Engines**: test codex'));
  ctx.ledgerNow = () => ({ LEDGER_DIR: ctx.dir, CONDUCTOR_IO: { ...IO, stat: () => { throw new Error('EIO: stat failed'); } } });
  const s = sprintsRoutes(ctx);
  const logs = [];
  const log = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  let r;
  try { r = s.enginesFor('acme', plan('act')); } finally { console.log = log; }
  assert.equal(r, null);
  assert.deepEqual(logs, ['sprint engines: EIO: stat failed']);
});

test('state: each sprint item carries its engines and four engineChoices', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'act', 'active', addLines('- **Engines**: test codex'));
  writeSprint(ctx, 'pro', 'proposed');
  const list = sprintsRoutes(ctx).state('acme', []);
  const act = list.find((x) => x.name === 'act'), pro = list.find((x) => x.name === 'pro');
  assert.deepEqual(act.engines, { test: 'codex' });
  assert.deepEqual(pro.engines, {});
  for (const x of [act, pro]) {
    assert.deepEqual(x.engineChoices.map((c) => c.step), ENGINE_STEPS);
    assert.deepEqual(x.engineChoices[0].options.map((o) => o.value), ['global', 'claude', 'codex']);
    assert.deepEqual(x.engineChoices[2].options.map((o) => o.value), ['global', 'claude', 'codex', 'claude-lean'], 'the sprint picker of code-review has claude-lean');
    // the global option names the saved ⚙ engine of its step
    assert.deepEqual(x.engineChoices.map((c) => c.options[0].label), ['Settings: Claude (today)', 'Settings: Codex', 'Settings: Both (today)', 'Settings: Claude (today)']);
  }
});
