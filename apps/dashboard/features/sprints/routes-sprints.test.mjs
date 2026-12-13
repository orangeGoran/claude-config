// Unit tests of apps/dashboard/features/sprints/routes.mjs, the route module of the sprints of a group.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/test/routes-sprints.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, unlinkSync, renameSync, linkSync,
  appendFileSync, statSync, chmodSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sprintsRoutes, SPRINTS_NEEDS } from './routes.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { sprintText, parseSprint } from './sprints.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
// sprint-branch.mjs reads the same context (sprintBranch(ctx, …)): the NEEDS scan reads both files
const BRANCH_SRC = readFileSync(new URL('./sprint-branch.mjs', import.meta.url), 'utf8');
// sprint-merge.mjs reads it too (sprintMerge(ctx, …))
const MERGE_SRC = readFileSync(new URL('./sprint-merge.mjs', import.meta.url), 'utf8');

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
/** fileState() of server.mjs. */
const realFileState = (f) => {
  try { return statSync(f).isFile() ? 'file' : 'none'; } catch (e) {
    return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'none' : 'error';
  }
};

/** The temporary folders of fakeCtx(): removed after the last test, also when a case fails before its done(). */
const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

/** A fake context in a new temporary folder; `over` replaces keys. Every key that a case must not call throws. */
const fakeCtx = (over = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-sprints-'));
  DIRS.push(dir);
  const calls = { json: [], fence: 0, events: [], soon: [] };
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    dir, calls,
    LEDGER_DIR: dir,
    CONDUCTOR_IO: IO,
    ledgerNow: () => ({ LEDGER_DIR: dir, CONDUCTOR_IO: IO }),
    allProjects: () => [{ name: 'acme-api', group: 'acme' }, { name: 'acme-web', group: 'acme' }],
    groupChatProj: (g) => (g === 'acme' ? { name: 'group:acme', group: 'acme' } : null),
    groupProjects: (g, list) => list.filter((p) => p.group === g),
    loadJson: (f, fallback = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    tilde: (p) => p,
    STALE_RUN_MS: 30 * 60 * 1000,
    holdsLock: () => false,
    fence: () => { calls.fence++; },
    addEvents: (proj, list) => calls.events.push({ proj, list }),
    conductorSoon: (g) => calls.soon.push(g),
    fileState: realFileState,
    json: (res, code, obj) => calls.json.push({ res, code, obj }),
    ...over,
  };
  for (const k of SPRINTS_NEEDS) if (ctx[k] === undefined) ctx[k] = never(k);
  return ctx;
};
const done = (ctx) => rmSync(ctx.dir, { recursive: true, force: true });
const sprintsOf = (ctx) => path.join(ctx.LEDGER_DIR, 'acme', 'sprints');

/** Gives the local time `days` days from now as `YYYY-MM-DD HH:MM`. */
const at = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};
/** Writes the sprint file `name` of group acme with status `status`. */
const writeSprint = (ctx, name, status, tickets = ['#41 Language']) => {
  const text = sprintText({ name, goal: 'Demo', deadline: at(1), tickets, priority: 1 });
  assert.equal(typeof text, 'string');
  mkdirSync(sprintsOf(ctx), { recursive: true });
  writeFileSync(path.join(sprintsOf(ctx), name + '.md'), text.replace('- **Status**: proposed', '- **Status**: ' + status));
};
const proposeBody = (name, extra = {}) => ({ group: 'acme', name, goal: 'Demo', deadline: at(1), tickets: ['#41 Language'], ...extra });

test('SPRINTS_NEEDS: the fake context has every key, and a missing key is named', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, SPRINTS_NEEDS, 'sprints'), []);
  const { conductorSoon, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, SPRINTS_NEEDS, 'sprints'), ['sprints needs conductorSoon']);
  done(ctx);
});

test('SPRINTS_NEEDS is complete: the module reads no ctx key that the list does not name', () => {
  const read = new Set([...(SRC + '\n' + BRANCH_SRC + '\n' + MERGE_SRC).matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  assert.ok(read.size > 0);
  for (const k of ['gitIn', 'gitRaw', 'pipelineBase', 'dashPushNow', 'conductorNow', 'DASH_REPO', 'ENV', 'worktreeOf', 'pidAlive']) assert.ok(read.has(k), k);
  assert.deepEqual([...read].filter((k) => !SPRINTS_NEEDS.includes(k)), []);
});

test('features/sprints/routes.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import [\s\S]*? from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((f) => !f.startsWith('node:') && !f.startsWith('.')), []);
});

test('routes: the eleven /api/sprint rows, with no duplicate', () => {
  const ctx = fakeCtx();
  const { routes } = sprintsRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), [
    'GET /api/sprint', 'POST /api/sprint', 'POST /api/sprint/status', 'POST /api/sprint/deadline', 'POST /api/sprint/ticket',
    'POST /api/sprint/discard', 'POST /api/sprint/note', 'POST /api/sprint/done', 'POST /api/sprint/open', 'POST /api/sprint/branch',
    'POST /api/sprint/merge',
  ]);
  assert.deepEqual(routeProblems(routes), []);
  done(ctx);
});

test('GET /api/sprint: a failed state build gives 500 with the fixed text and no error text', async () => {
  const ctx = fakeCtx({ groupState: async () => { throw new Error('secret-path'); } });
  const get = sprintsRoutes(ctx).routes.find((r) => r.method === 'GET');
  await get.handler({ res: 'R', url: new URL('http://x/api/sprint?group=acme&name=lang-demo') });
  assert.equal(ctx.calls.json.length, 1);
  assert.equal(ctx.calls.json[0].code, 500);
  assert.deepEqual(ctx.calls.json[0].obj, { error: 'Cannot build the state. See server.log.' });
  done(ctx);
});

test('GET /api/sprint: a bad group gives 400 with no state build', async () => {
  const ctx = fakeCtx(); // groupState throws when it is called
  const get = sprintsRoutes(ctx).routes.find((r) => r.method === 'GET');
  await get.handler({ res: 'R', url: new URL('http://x/api/sprint?group=nope&name=lang-demo') });
  assert.deepEqual(ctx.calls.json.map((c) => [c.code, c.obj]), [[400, { error: 'bad group' }]]);
  done(ctx);
});

test('POST rows send the { code, body } of their function', async () => {
  const ctx = fakeCtx();
  const row = sprintsRoutes(ctx).routes.find((r) => r.method === 'POST' && r.path === '/api/sprint');
  await row.handler({ res: 'R', b: proposeBody('lang-demo') });
  // the row sends the whole body of propose(), not only `ok`
  const file = ctx.tilde(path.join(ctx.LEDGER_DIR, 'acme', 'sprints', 'lang-demo.md'));
  assert.deepEqual(ctx.calls.json.map((c) => [c.code, c.obj]),
    [[200, { ok: true, path: file, priority: 1, replaced: false, overlaps: [] }]]);
  done(ctx);
});

test('load: recovers a .note-old file, sorts by name, and names an @project of no project of the group', () => {
  const ctx = fakeCtx();
  writeSprint(ctx, 'lang-demo', 'active', ['#41 Language @nobody']);
  const old = sprintText({ name: 'old', goal: 'Old', deadline: at(1), tickets: ['#40 Old'], priority: 2 });
  writeFileSync(path.join(sprintsOf(ctx), 'old.md.note-old'), old);
  const list = sprintsRoutes(ctx).load('acme');
  assert.deepEqual(list.map((s) => s.name), ['lang-demo', 'old']);
  assert.ok(existsSync(path.join(sprintsOf(ctx), 'old.md')));
  assert.ok(list[0].sprint.errors.includes('@nobody is not a project of the group'));
  done(ctx);
});

test('load: a file over 64 KB gives no text and one error; a bad group gives []', () => {
  const ctx = fakeCtx();
  mkdirSync(sprintsOf(ctx), { recursive: true });
  writeFileSync(path.join(sprintsOf(ctx), 'big.md'), 'x'.repeat(64 * 1024 + 1));
  const s = sprintsRoutes(ctx);
  const [big] = s.load('acme');
  assert.equal(big.text, '');
  assert.deepEqual(big.sprint.errors, ['the sprint file is larger than 64 KB']);
  assert.deepEqual(s.load('Bad Group'), []);
  done(ctx);
});

test('propose: a new file, a replace, a past deadline and a bad group', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  const r = s.propose(proposeBody('lang-demo'));
  assert.equal(r.code, 200);
  assert.equal(r.body.priority, 1);
  assert.equal(r.body.replaced, false);
  assert.match(readFileSync(path.join(sprintsOf(ctx), 'lang-demo.md'), 'utf8'), /- \*\*Status\*\*: proposed/);
  assert.equal(s.propose(proposeBody('lang-demo')).body.replaced, true);
  assert.deepEqual(s.propose(proposeBody('lang-demo', { deadline: at(-1) })), { code: 400, body: { error: 'bad deadline' } });
  assert.deepEqual(s.propose(proposeBody('lang-demo', { group: 'nope' })), { code: 400, body: { error: 'bad group' } });
  done(ctx);
});

test('propose: kind long writes a long sprint; a bad kind gives 400 bad kind and no file', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('long-demo', { kind: 'long' })).code, 200);
  assert.equal(parseSprint(readFileSync(path.join(sprintsOf(ctx), 'long-demo.md'), 'utf8')).kind, 'long');
  assert.deepEqual(s.propose(proposeBody('bad-demo', { kind: 'x' })), { code: 400, body: { error: 'bad kind' } });
  assert.equal(existsSync(path.join(sprintsOf(ctx), 'bad-demo.md')), false);
  // a replace with no kind keeps long; an explicit short changes it
  const kindOf = () => parseSprint(readFileSync(path.join(sprintsOf(ctx), 'long-demo.md'), 'utf8')).kind;
  assert.equal(s.propose(proposeBody('long-demo', { goal: 'Demo 2' })).body.replaced, true);
  assert.equal(kindOf(), 'long');
  assert.equal(s.propose(proposeBody('long-demo', { kind: 'short' })).code, 200);
  assert.equal(kindOf(), 'short');
  done(ctx);
});

/**
 * A fake context for POST /api/sprint/branch: group acme with the pipeline repos acme-api (base develop) and acme-web
 * (base main) in a temporary folder, a root lock map as in dash push, and git fakes that record their calls.
 * `git(root, args)` answers each call; with no `git`, any git call throws. `owner` false: not the conductor owner.
 */
const branchCtx = ({ git = null, owner = true, pipeline = true, busy = {} } = {}) => {
  const calls = [];
  const locks = new Map(Object.entries(busy));
  const free = { push: false, pulls: 0 };
  const run = (kind) => async (root, args) => {
    calls.push({ kind, project: path.basename(root), args });
    if (!git) throw new Error('the test must not call git');
    return git(kind, path.basename(root), args);
  };
  const ctx = fakeCtx({
    gitIn: run('gitIn'),
    gitRaw: run('gitRaw'),
    pipelineBase: (p) => (p.name === 'acme-api' ? 'develop' : 'main'),
    conductorNow: () => ({ ownsConductors: () => owner, NOT_OWNER: 'not the owner (test)' }),
    dashPushNow: () => ({
      busyOf: (root) => locks.get(path.basename(root)) || free,
      busySet: (root, v) => locks.set(path.basename(root), v),
      pushCause: (err, branch) => 'the push of ' + branch + ' was refused',
    }),
  });
  ctx.allProjects = () => ['acme-api', 'acme-web'].map((name) => ({ name, group: 'acme', hasPipeline: pipeline, root: path.join(ctx.dir, 'repos', name) }));
  for (const n of ['acme-api', 'acme-web']) mkdirSync(path.join(ctx.dir, 'repos', n), { recursive: true });
  return { ctx, calls, locks };
};
/** A long sprint file `name` of group acme with status `status` (sprintText() with kind long). */
const writeLong = (ctx, name, status, kind = 'long') => {
  const text = sprintText({ name, goal: 'Demo', deadline: at(1), tickets: ['#41 Language'], priority: 1, kind });
  assert.equal(typeof text, 'string');
  mkdirSync(sprintsOf(ctx), { recursive: true });
  writeFileSync(path.join(sprintsOf(ctx), name + '.md'), text.replace('- **Status**: proposed', '- **Status**: ' + status));
};
/** git fakes of a repo with no sprint branch on origin: every step works, ls-remote says missing (code 2). */
const goodGit = (over = {}) => (kind, project, args) => {
  const key = args[0];
  if (over[key]) { const r = over[key](project, args); if (r) return r; }
  if (kind === 'gitRaw') return { ok: false, code: 2, out: '', err: '' };
  if (key === 'rev-parse') return { ok: true, out: 'abc123' + project, err: '' };
  return { ok: true, out: '', err: '' };
};

test('branch: the refusals, in order, with no git call', async () => {
  const { ctx, calls } = branchCtx();
  const s = sprintsRoutes(ctx);
  assert.deepEqual(await s.branch({ group: 'nope', name: 'demo' }), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(await s.branch({ group: 'acme', name: '../x' }), { code: 400, body: { error: 'bad name' } });
  // ACME is read as acme: the next check (the missing sprint) answers
  assert.deepEqual(await s.branch({ group: 'ACME', name: 'demo' }), { code: 404, body: { error: 'sprint not found' } });
  writeLong(ctx, 'prop', 'proposed');
  assert.deepEqual(await s.branch({ group: 'acme', name: 'prop' }), { code: 409, body: { error: 'sprint prop is proposed: only an active or paused sprint gets its branches' } });
  writeLong(ctx, 'old', 'ended');
  assert.equal((await s.branch({ group: 'acme', name: 'old' })).code, 409);
  writeLong(ctx, 'quick', 'active', 'short');
  assert.deepEqual(await s.branch({ group: 'acme', name: 'quick' }), { code: 409, body: { error: 'sprint quick is short: only a long sprint gets a branch' } });
  writeLong(ctx, 'broken', 'active');
  const f = path.join(sprintsOf(ctx), 'broken.md');
  writeFileSync(f, readFileSync(f, 'utf8').replace('- **Priority**: 1', '- **Priority**: x'));
  const br = await s.branch({ group: 'acme', name: 'broken' });
  assert.equal(br.code, 409);
  assert.match(br.body.error, /^the sprint has errors: /);
  // a bad Kind line reads as short: its error answers, not "is short"
  writeLong(ctx, 'typo', 'active');
  const tf = path.join(sprintsOf(ctx), 'typo.md');
  writeFileSync(tf, readFileSync(tf, 'utf8').replace('- **Kind**: long', '- **Kind**: lng'));
  assert.deepEqual(await s.branch({ group: 'acme', name: 'typo' }), { code: 409, body: { error: 'the sprint has errors: the Kind line is not short or long' } });
  writeLong(ctx, 'demo', 'active');
  assert.deepEqual(calls, []);
  done(ctx);
});

test('branch: a group with no pipeline repo gives 409; a dashboard that does not own the conductors gives ok false', async () => {
  const a = branchCtx({ pipeline: false });
  writeLong(a.ctx, 'demo', 'active');
  assert.deepEqual(await sprintsRoutes(a.ctx).branch({ group: 'acme', name: 'demo' }), { code: 409, body: { error: 'the group has no pipeline repo' } });
  done(a.ctx);
  const b = branchCtx({ owner: false });
  writeLong(b.ctx, 'demo', 'active');
  assert.deepEqual(await sprintsRoutes(b.ctx).branch({ group: 'acme', name: 'demo' }), { code: 200, body: { ok: false, output: 'not the owner (test)' } });
  assert.deepEqual(a.calls.concat(b.calls), []);
  done(b.ctx);
});

test('branch: made in each repo with a create-only push from origin/<base>; the lock is free after', async () => {
  const { ctx, calls, locks } = branchCtx({ git: goodGit() });
  writeLong(ctx, 'demo', 'paused');   // a paused long sprint is accepted
  const r = await sprintsRoutes(ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r, { code: 200, body: { ok: true, branch: 'sprint/demo', repos: [
    { project: 'acme-api', base: 'develop', result: 'made' }, { project: 'acme-web', base: 'main', result: 'made' }] } });
  const api = calls.filter((c) => c.project === 'acme-api').map((c) => c.args);
  assert.deepEqual(api, [
    ['fetch', '-q', 'origin', '+refs/heads/develop:refs/remotes/origin/develop'],
    ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/sprint/demo'],
    ['rev-parse', 'refs/remotes/origin/develop'],
    ['push', '--force-with-lease=refs/heads/sprint/demo:', 'origin', 'abc123acme-api:refs/heads/sprint/demo'],
    ['fetch', '-q', 'origin', '+refs/heads/sprint/demo:refs/remotes/origin/sprint/demo'],
  ]);
  for (const n of ['acme-api', 'acme-web']) assert.equal(locks.get(n).push, false, n);
  done(ctx);
});

test('branch: an existing branch, a lost race, an unreadable origin, a failed push and a busy root', async () => {
  // the branch is on origin already: exists, no push
  let t = branchCtx({ git: goodGit({ 'ls-remote': () => ({ ok: true, code: 0, out: 'x', err: '' }) }) });
  writeLong(t.ctx, 'demo', 'active');
  let r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.result), ['exists', 'exists']);
  assert.ok(!t.calls.some((c) => c.args[0] === 'push'));
  done(t.ctx);
  // the race: missing at the first read, the push fails, the second read finds it → exists
  const seen = {};
  t = branchCtx({ git: goodGit({
    'ls-remote': (p) => { seen[p] = (seen[p] || 0) + 1; return seen[p] === 1 ? { ok: false, code: 2, out: '', err: '' } : { ok: true, code: 0, out: 'x', err: '' }; },
    push: () => ({ ok: false, out: '', err: 'stale info' }),
  }) });
  writeLong(t.ctx, 'demo', 'active');
  r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body, { ok: true, branch: 'sprint/demo', repos: [
    { project: 'acme-api', base: 'develop', result: 'exists' }, { project: 'acme-web', base: 'main', result: 'exists' }] });
  done(t.ctx);
  // ls-remote 128 (no access): cannot read origin, no push
  t = branchCtx({ git: goodGit({ 'ls-remote': () => ({ ok: false, code: 128, out: '', err: 'secret-path' }) }) });
  writeLong(t.ctx, 'demo', 'active');
  r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.equal(r.body.ok, false);
  assert.deepEqual(r.body.repos.map((x) => x.cause), ['cannot read origin', 'cannot read origin']);
  assert.ok(!t.calls.some((c) => c.args[0] === 'push'));
  assert.ok(!JSON.stringify(r).includes('secret-path'));
  done(t.ctx);
  // a refused push that is no race: the fixed cause of pushCause(), no git output
  t = branchCtx({ git: goodGit({ push: () => ({ ok: false, out: '', err: 'secret-path refused' }) }) });
  writeLong(t.ctx, 'demo', 'active');
  r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.cause), ['the push of sprint/demo was refused', 'the push of sprint/demo was refused']);
  for (const n of ['acme-api', 'acme-web']) assert.equal(t.locks.get(n).push, false, n);
  done(t.ctx);
  // a failed fetch of the base: cannot fetch origin/<base>
  t = branchCtx({ git: goodGit({ fetch: (p) => (p === 'acme-api' ? { ok: false, out: '', err: 'secret-path' } : null) }) });
  writeLong(t.ctx, 'demo', 'active');
  r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.cause || x.result), ['cannot fetch origin/develop', 'made']);
  done(t.ctx);
  // a busy root (a pull runs): failed with no git call in that repo; the lock keeps its pull
  t = branchCtx({ git: goodGit(), busy: { 'acme-api': { push: false, pulls: 1 } } });
  writeLong(t.ctx, 'demo', 'active');
  r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.cause || x.result), ['a git step of acme-api runs: try again', 'made']);
  assert.ok(!t.calls.some((c) => c.project === 'acme-api'));
  assert.deepEqual(t.locks.get('acme-api'), { push: false, pulls: 1 });
  assert.equal(t.locks.get('acme-web').push, false);
  done(t.ctx);
});

// root ignores file modes, so the no-access folder cannot be made there
test('branch: a .claude folder with no access is not a missing bootstrap.json: failed, no git call there', { skip: process.getuid && process.getuid() === 0 }, async () => {
  const t = branchCtx({ git: goodGit() });
  writeLong(t.ctx, 'demo', 'active');
  const dot = path.join(t.ctx.dir, 'repos', 'acme-api', '.claude');
  mkdirSync(dot, { recursive: true });
  writeFileSync(path.join(dot, 'bootstrap.json'), JSON.stringify({ git: { staging: 'sprint/demo' } }));
  chmodSync(dot, 0o000);
  try {
    const r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
    assert.deepEqual(r.body.repos.map((x) => x.cause || x.result), ['cannot read .claude/bootstrap.json of acme-api', 'made']);
    assert.equal(r.body.ok, false);
    assert.ok(!t.calls.some((c) => c.project === 'acme-api'));
  } finally {
    chmodSync(dot, 0o755);
    done(t.ctx);
  }
});

test('branch: a bootstrap.json that is a JSON array, or whose git value is not an object, is unread: failed, no git call there', async () => {
  for (const text of ['[1]', '{"git":"x"}', '{"git":["sprint/demo"]}']) {
    const t = branchCtx({ git: goodGit() });
    writeLong(t.ctx, 'demo', 'active');
    const dot = path.join(t.ctx.dir, 'repos', 'acme-api', '.claude');
    mkdirSync(dot, { recursive: true });
    writeFileSync(path.join(dot, 'bootstrap.json'), text);
    const r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
    assert.deepEqual(r.body.repos.map((x) => x.cause || x.result), ['cannot read .claude/bootstrap.json of acme-api', 'made'], text);
    assert.equal(r.body.ok, false, text);
    assert.ok(!t.calls.some((c) => c.project === 'acme-api'), text);
    done(t.ctx);
  }
});

test('POST /api/sprint/branch: the row sends the { code, body } of branch()', async () => {
  const { ctx } = branchCtx();
  const row = sprintsRoutes(ctx).routes.find((r) => r.path === '/api/sprint/branch');
  await row.handler({ res: 'R', b: { group: 'nope', name: 'demo' } });
  assert.deepEqual(ctx.calls.json.map((c) => [c.code, c.obj]), [[400, { error: 'bad group' }]]);
  done(ctx);
});

test('setStatus with no watcher lock sends no event; discard refuses an active sprint', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.deepEqual(s.setStatus({ group: 'acme', name: 'lang-demo', status: 'active' }), { code: 200, body: { ok: true, status: 'active' } });
  const f = path.join(sprintsOf(ctx), 'lang-demo.md');
  assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: active/);
  assert.deepEqual(ctx.calls.events, []);
  assert.deepEqual(ctx.calls.soon, []);
  assert.equal(s.discard({ group: 'acme', name: 'lang-demo' }).code, 409);
  assert.ok(existsSync(f));
  done(ctx);
});

test('setStatus with the watcher lock sends sprint-confirmed and wakes the conductor', () => {
  const ctx = fakeCtx({ holdsLock: () => true });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('next-demo')).code, 200);
  assert.equal(s.setStatus({ group: 'acme', name: 'next-demo', status: 'active' }).code, 200);
  assert.equal(ctx.calls.events.length, 1);
  assert.deepEqual(ctx.calls.events[0].list, [{ type: 'sprint-confirmed', sprint: 'next-demo' }]);
  assert.deepEqual(ctx.calls.soon, ['acme']);
  done(ctx);
});

test('setStatus: the confirm event of a long sprint names the kind', () => {
  const ctx = fakeCtx({ holdsLock: () => true });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('long-next', { kind: 'long' })).code, 200);
  assert.equal(s.setStatus({ group: 'acme', name: 'long-next', status: 'active' }).code, 200);
  assert.deepEqual(ctx.calls.events[0].list, [{ type: 'sprint-confirmed', sprint: 'long-next', kind: 'long' }]);
  // only Confirm names the kind: Pause, Resume and End of a long sprint do not make the conductor run sprint-branch
  for (const status of ['paused', 'active', 'ended']) assert.equal(s.setStatus({ group: 'acme', name: 'long-next', status }).code, 200);
  assert.deepEqual(ctx.calls.events.slice(1).map((e) => e.list), [
    [{ type: 'sprint-paused', sprint: 'long-next' }],
    [{ type: 'sprint-resumed', sprint: 'long-next' }],
    [{ type: 'sprint-ended', sprint: 'long-next' }],
  ]);
  done(ctx);
});

test('setStatus: Pause an active sprint, Resume it, End a paused one, each with its event; wrong moves give 409', () => {
  const ctx = fakeCtx({ holdsLock: () => true });
  const s = sprintsRoutes(ctx);
  const f = path.join(sprintsOf(ctx), 'lang-demo.md');
  const set = (status) => s.setStatus({ group: 'acme', name: 'lang-demo', status });
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.equal(set('paused').code, 409, 'a proposed sprint cannot pause');
  assert.equal(set('active').code, 200);
  assert.deepEqual(set('paused'), { code: 200, body: { ok: true, status: 'paused' } });
  assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: paused/);
  assert.deepEqual(s.active('acme', new Map()), [], 'a paused sprint is not active: it holds no run slot');
  assert.equal(set('paused').code, 409, 'a paused sprint cannot pause again');
  // a paused sprint keeps its tickets: notes, deadline and new tickets still work
  assert.equal(s.note({ group: 'acme', name: 'lang-demo', ref: '#41', text: 'waits for the pause' }).code, 200);
  assert.equal(s.deadline({ group: 'acme', name: 'lang-demo', deadline: at(2) }).code, 200);
  assert.equal(s.addTicket({ group: 'acme', name: 'lang-demo', ticket: '#42 Login' }).code, 200);
  assert.deepEqual(set('active'), { code: 200, body: { ok: true, status: 'active' } });
  assert.equal(s.active('acme', new Map()).length, 1);
  assert.equal(set('paused').code, 200);
  assert.equal(set('ended').code, 200, 'a paused sprint can end');
  assert.equal(set('active').code, 409, 'an ended sprint cannot resume');
  assert.deepEqual(ctx.calls.events.map((e) => e.list[0].type),
    ['sprint-confirmed', 'sprint-paused', 'sprint-resumed', 'sprint-paused', 'sprint-ended'], 'no sprint-deadline event while paused');
  done(ctx);
});

test('state: a paused sprint sorts after the active ones, and still counts for the overlaps', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'a-new', 'proposed');
  writeSprint(ctx, 'b-held', 'paused');
  writeSprint(ctx, 'c-live', 'active', ['#50 Other']);
  const list = s.state('acme', []);
  assert.deepEqual(list.map((x) => [x.name, x.status]), [['c-live', 'active'], ['b-held', 'paused'], ['a-new', 'proposed']]);
  const mine = list.find((x) => x.name === 'a-new');
  assert.deepEqual(mine.tickets[0].alsoIn.map((o) => o.name), ['b-held'], 'the paused sprint still owns #41');
  assert.deepEqual(list.find((x) => x.name === 'b-held').others, [], 'a paused sprint lists no "not active" warnings');
  done(ctx);
});

test('state: a parent plan never warns under an ended sprint; a plan that can still run does', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'old', 'ended');
  // a parent plan (kids) never reaches done, so it is no warning; a plan that waits is one
  const st = [{ name: 'acme-web', group: 'acme', plans: [
    { slug: 'par', title: 'Parent plan', sprint: 'old', kids: ['k1'], step: 'planned' },
    { slug: 'left', title: 'Left over', sprint: 'old' },
  ] }];
  const old = s.state('acme', st).find((x) => x.name === 'old');
  assert.deepEqual(old.others.map((o) => o.slug), ['left']);
  done(ctx);
});

test('state: an ended sprint gets its report, with the start and end times of its events', () => {
  const evFile = (proj) => path.join(ctx.dir, proj.name.replace(':', '-') + '-events.jsonl');
  const ctx = fakeCtx({ eventsFile: (proj) => evFile(proj) });
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'old', 'ended');
  writeSprint(ctx, 'live', 'active', ['#50 Other']);
  writeFileSync(evFile({ name: 'group:acme' }), [
    { at: '2026-12-01T09:00:00.000Z', type: 'sprint-confirmed', sprint: 'old' },
    { at: '2026-12-01T10:00:00.000Z', type: 'sprint-confirmed', sprint: 'live' },
    'not json',
    { at: '2026-12-02T18:30:00.000Z', type: 'sprint-ended', sprint: 'old' },
  ].map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n') + '\n');
  const list = s.state('acme', []);
  const old = list.find((x) => x.name === 'old');
  // the made-up plans have no run and no chat: no numbers, but the times and the counts
  assert.deepEqual(old.report, { startedAt: '2026-12-01T09:00:00.000Z', endedAt: '2026-12-02T18:30:00.000Z', plans: 0, merged: 0,
    minutes: null, tokens: null, cost: null, top: [] });
  assert.equal(old.endedAt, '2026-12-02T18:30:00.000Z', 'the end is the time of the sprint-ended event, not the file time');
  assert.equal(list.find((x) => x.name === 'live').report, undefined, 'only an ended sprint has a report');
  done(ctx);
});

test('state with liveOnly: only the proposed, active and paused sprints, no report, no event log read, no missing entry', () => {
  let reads = 0;
  const ctx = fakeCtx({ eventsFile: () => { reads++; return path.join(ctx.dir, 'none.jsonl'); } });
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'a-new', 'proposed');
  writeSprint(ctx, 'b-held', 'paused', ['#50 Other']);
  writeSprint(ctx, 'old', 'ended', ['#60 Done work']);
  // an active plan whose Sprint line names a sprint with no file gives a `missing` entry, but not with liveOnly
  const st = [{ name: 'acme-web', group: 'acme', plans: [{ slug: 'p', title: 'P', sprint: 'gone' }] }];
  const live = s.state('acme', st, { liveOnly: true });
  assert.deepEqual(live.map((x) => [x.name, x.status]), [['b-held', 'paused'], ['a-new', 'proposed']]);
  assert.ok(live.every((x) => !('report' in x)));
  assert.equal(reads, 0, 'liveOnly does not read the sprint event log');
  const all = s.state('acme', st);
  assert.ok(all.some((x) => x.name === 'old' && x.status === 'ended' && x.report), 'with no option the ended sprint stays, with its report');
  assert.ok(all.some((x) => x.name === 'gone' && x.status === 'missing'));
  assert.equal(reads, 1);
  done(ctx);
});

test('state: with no event log, an ended sprint ends at its file time and has no start', () => {
  const ctx = fakeCtx({ eventsFile: () => path.join(ctx.dir, 'none.jsonl') });
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'old', 'ended');
  const old = s.state('acme', []).find((x) => x.name === 'old');
  assert.equal(old.report.startedAt, null);
  assert.ok(Number.isFinite(Date.parse(old.endedAt)));
  done(ctx);
});

test('note: sets and clears the "Waits for" note of a ticket', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  const notesFile = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-notes.json');
  assert.equal(s.note({ group: 'acme', name: 'lang-demo', ref: '#41', text: 'merge after #40' }).code, 200);
  const notes = JSON.parse(readFileSync(notesFile, 'utf8'));
  assert.equal(Object.values(notes['lang-demo'])[0].text, 'merge after #40');
  assert.deepEqual(s.note({ group: 'acme', name: 'lang-demo', ref: '#41', text: '' }), { code: 200, body: { ok: true, cleared: true } });
  assert.equal(JSON.parse(readFileSync(notesFile, 'utf8'))['lang-demo'], undefined);
  done(ctx);
});

test('done: marks a ticket with no plan done by hand, and removes the mark', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  const doneFile = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-done.json');
  const tk = () => s.state('acme', []).find((x) => x.name === 'lang-demo').tickets.find((t) => t.ref === '#41');
  assert.equal(tk().done, false, 'no plan: not done');
  assert.deepEqual(s.done({ group: 'acme', name: 'lang-demo', ref: '#41', done: true }), { code: 200, body: { ok: true, done: true } });
  assert.ok(JSON.parse(readFileSync(doneFile, 'utf8'))['lang-demo']['#41'].at);
  assert.equal(tk().done, true, 'the mark makes the ticket done');
  assert.ok(tk().doneByHand);
  assert.equal(s.done({ group: 'acme', name: 'lang-demo', ref: '#999', done: true }).code, 404, 'not a ticket of the sprint');
  assert.equal(s.done({ group: 'acme', name: 'lang-demo', ref: '#41', done: 'yes' }).code, 400, 'done is a boolean');
  assert.equal(s.done({ group: 'acme', name: 'lang-demo', ref: 'x', done: true }).code, 400, 'bad ref');
  assert.deepEqual(s.done({ group: 'acme', name: 'lang-demo', ref: '#41', done: false }), { code: 200, body: { ok: true, done: false } });
  assert.equal(JSON.parse(readFileSync(doneFile, 'utf8'))['lang-demo'], undefined);
  assert.equal(tk().done, false, 'Undo opens the ticket again');
  s.done({ group: 'acme', name: 'lang-demo', ref: '#41', done: true });
  assert.equal(s.discard({ group: 'acme', name: 'lang-demo' }).code, 200);
  assert.equal(JSON.parse(readFileSync(doneFile, 'utf8'))['lang-demo'], undefined, 'Discard removes the marks of the sprint');
  done(ctx);
});

test('tick: drops the state of a gone sprint once, and writes nothing when nothing changed', async () => {
  const ctx = fakeCtx();
  const stateFile = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-state.json');
  mkdirSync(path.dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ gone: { reached: {}, missed: {} } }));
  const s = sprintsRoutes(ctx);
  await s.tick('acme', null, new Map());
  assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).gone, undefined);
  assert.equal(ctx.calls.fence, 1);
  await s.tick('acme', null, new Map());
  assert.equal(ctx.calls.fence, 1);
  done(ctx);
});

test('tick: a sprint file that is only out of sight (stat error) keeps its state', async () => {
  let ctx;
  ctx = fakeCtx({ fileState: (f) => (f === path.join(ctx.LEDGER_DIR, 'acme', 'sprints', 'moving.md') ? 'error' : realFileState(f)) });
  const stateFile = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-state.json');
  mkdirSync(path.dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ moving: { reached: { a: 1 }, missed: {} } }));
  await sprintsRoutes(ctx).tick('acme', null, new Map());
  assert.deepEqual(JSON.parse(readFileSync(stateFile, 'utf8')).moving, { reached: { a: 1 }, missed: {} });
  assert.equal(ctx.calls.fence, 0);
  assert.deepEqual(readdirSync(path.dirname(stateFile)).sort(), ['sprint-state.json']);
  done(ctx);
});

test('merge: the refusals, in order, with no git call and no child process', () => {
  const { ctx, calls } = branchCtx();
  const s = sprintsRoutes(ctx);
  assert.deepEqual(s.merge({ group: 'nope', name: 'demo' }), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(s.merge({ group: 'acme', name: '../x' }), { code: 400, body: { error: 'bad name' } });
  assert.deepEqual(s.merge({ group: 'ACME', name: 'demo' }), { code: 404, body: { error: 'sprint not found' } });
  writeLong(ctx, 'quick', 'active', 'short');
  assert.deepEqual(s.merge({ group: 'acme', name: 'quick' }), { code: 409, body: { error: 'sprint quick is short: only a long sprint has a branch to merge' } });
  writeLong(ctx, 'prop', 'proposed');
  assert.deepEqual(s.merge({ group: 'acme', name: 'prop' }), { code: 409, body: { error: 'sprint prop is proposed: only an active or paused sprint gets its merges' } });
  writeLong(ctx, 'old', 'ended');
  assert.deepEqual(s.merge({ group: 'acme', name: 'old' }), { code: 409, body: { error: 'sprint old is ended: only an active or paused sprint gets its merges' } });
  writeLong(ctx, 'broken', 'active');
  const f = path.join(sprintsOf(ctx), 'broken.md');
  writeFileSync(f, readFileSync(f, 'utf8').replace('- **Priority**: 1', '- **Priority**: x'));
  const br = s.merge({ group: 'acme', name: 'broken' });
  assert.equal(br.code, 409);
  assert.match(br.body.error, /^the sprint has errors: /);
  assert.deepEqual(calls, []);
  done(ctx);
});

test('merge: no pipeline repo gives 409; a dashboard with no watcher lock gives ok false and writes nothing', () => {
  const a = branchCtx({ pipeline: false });
  writeLong(a.ctx, 'demo', 'active');
  assert.deepEqual(sprintsRoutes(a.ctx).merge({ group: 'acme', name: 'demo' }), { code: 409, body: { error: 'the group has no pipeline repo' } });
  const b = branchCtx();
  writeLong(b.ctx, 'demo', 'paused');
  assert.deepEqual(sprintsRoutes(b.ctx).merge({ group: 'acme', name: 'demo' }), { code: 200, body: { ok: false, output: 'this dashboard does not run the watcher' } });
  assert.equal(existsSync(path.join(b.ctx.LEDGER_DIR, 'acme', 'sprint-merge.json')), false);
  assert.deepEqual(a.calls.concat(b.calls), []);
  done(a.ctx);
  done(b.ctx);
});

test('merge: with the watcher lock, the answer comes at once with started, running and last', async () => {
  const { ctx } = branchCtx();
  ctx.holdsLock = () => true;
  ctx.worktreeOf = (p, slug) => path.join(ctx.dir, 'wt', p.name, slug);
  ctx.pidAlive = () => false;
  ctx.DASH_REPO = ctx.dir;
  ctx.canNotify = () => false;
  ctx.notifyMac = () => {};
  // every git read says origin has no sprint branch: each repo stops at once, with no script run
  ctx.gitRaw = async () => ({ ok: false, code: 2, out: '', err: '' });
  mkdirSync(path.join(ctx.LEDGER_DIR, 'acme'), { recursive: true });
  writeFileSync(path.join(ctx.LEDGER_DIR, 'acme', 'sprint-merge.json'), JSON.stringify({ demo: { 'acme-web': {
    day: '2026-12-13', result: 'conflicts', at: '2026-12-13T09:00:00.000Z', files: ['src/i18n.ts'], noted: 'conflicts:x:src/i18n.ts' } } }));
  writeLong(ctx, 'demo', 'active');
  const s = sprintsRoutes(ctx);
  const r = s.merge({ group: 'acme', name: 'demo' });
  assert.deepEqual(r, { code: 200, body: { ok: true, sprint: 'demo', started: ['acme-api', 'acme-web'], running: [],
    last: { 'acme-web': { result: 'conflicts', at: '2026-12-13T09:00:00.000Z', files: ['src/i18n.ts'] } } } });
  // a second call while the merges run reuses them
  assert.deepEqual(s.merge({ group: 'acme', name: 'demo' }).body.running, ['acme-api', 'acme-web']);
  // the merges end with the missing-branch stop: saved, but quiet (no event, the saved problem key stays)
  const f = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-merge.json');
  const both = () => { const d = JSON.parse(readFileSync(f, 'utf8')).demo; return d['acme-api']?.result === 'stopped' && d['acme-web'].result === 'stopped'; };
  for (let i = 0; i < 300 && !both(); i++) await new Promise((res) => setTimeout(res, 10));
  const saved = JSON.parse(readFileSync(f, 'utf8')).demo;
  assert.equal(saved['acme-api'].result, 'stopped');
  assert.equal(saved['acme-api'].reason, 'origin/sprint/demo is missing: run dash sprint-branch');
  assert.equal(saved['acme-web'].result, 'stopped');
  assert.equal(saved['acme-web'].noted, 'conflicts:x:src/i18n.ts');
  assert.equal(ctx.calls.events.length, 0);
  done(ctx);
});
