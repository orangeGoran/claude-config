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
import { sprintText, parseSprint, sprintBaseProblem } from './sprints.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
// sprint-branch.mjs reads the same context (sprintBranch(ctx, …)): the NEEDS scan reads both files
const BRANCH_SRC = readFileSync(new URL('./sprint-branch.mjs', import.meta.url), 'utf8');
// issue-sync.mjs reads the same context (sprintIssueSync(ctx, …)) too
const ISSUE_SRC = readFileSync(new URL('./issue-sync.mjs', import.meta.url), 'utf8');
// sprint-merge.mjs reads it too (sprintMerge(ctx, …))
const MERGE_SRC = readFileSync(new URL('./sprint-merge.mjs', import.meta.url), 'utf8');
// sprint-session.mjs too (sprintSession(ctx, …))
const SESSION_SRC = readFileSync(new URL('./sprint-session.mjs', import.meta.url), 'utf8');
// merge-back.mjs too (mergeBack(ctx, …))
const BACK_SRC = readFileSync(new URL('./merge-back.mjs', import.meta.url), 'utf8');
// po-review-sync.mjs too (poReviewSync(ctx, …))
const BACK_STATE_SRC = readFileSync(new URL('./merge-back-state.mjs', import.meta.url), 'utf8');
const REVIEW_SRC = readFileSync(new URL('./po-review-sync.mjs', import.meta.url), 'utf8');
// sprint-status.mjs too (sprintStatusRoute(ctx, …))
const STATUS_SRC = readFileSync(new URL('./sprint-status.mjs', import.meta.url), 'utf8');
// auto-merge-sync.mjs too (autoMergeSync(ctx, …))
const AUTO_MERGE_SRC = readFileSync(new URL('./auto-merge-sync.mjs', import.meta.url), 'utf8');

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
    PORT: 4899,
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
    // the sprint issue part (./issue-sync.mjs): no read is known, so a tick with a state writes no issue
    gh: never('gh'), ghProblem: (out) => String(out), LOST_LOCK: new Error('lost the watcher lock (test)'),
    prLists: {}, questionLists: {}, ticketsToRead: () => [], questionsState: () => ({ items: [], full: false }),
    QUESTION_KEEP_MS: 0, QUESTION_TICKETS_MAX: 20,
    // the merge step (./auto-merge-sync.mjs): Pause all is off, and no PR list is known, so it reads no PR
    launchNow: () => ({ pause: { reason: () => null } }),
    // the event log of a project in the temporary folder (sprintTimes() and the follow-up reader read it; missing by default)
    eventsFile: (proj) => path.join(dir, proj.name.replace(':', '-') + '-events.jsonl'),
    // the saved ⚙ engines (routes/engines.mjs load()): test on Codex, the rest on Claude
    enginesNow: () => ({ load: () => ({ implement: 'claude', test: 'codex', 'code-review': 'claude', 'test-review': 'claude' }) }),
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
  const read = new Set([...(SRC + '\n' + BRANCH_SRC + '\n' + ISSUE_SRC + '\n' + MERGE_SRC + '\n' + SESSION_SRC + '\n' + BACK_SRC + '\n' + BACK_STATE_SRC + '\n' + REVIEW_SRC + '\n' + STATUS_SRC + '\n' + AUTO_MERGE_SRC).matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  assert.ok(read.size > 0);
  for (const k of ['gitIn', 'gitRaw', 'pipelineBase', 'dashPushNow', 'conductorNow', 'DASH_REPO', 'ENV', 'worktreeOf', 'pidAlive', 'gh', 'PR_JQ', 'listOpenPrs', 'repoOf', 'refreshPrList', 'PORT'])
    assert.ok(read.has(k), k);
  for (const k of ['prNow', 'prUpdateNow', 'launchNow', 'ownerQuestions', 'poQuestions', 'refreshQuestions']) assert.ok(read.has(k), k);
  for (const k of ['gh', 'ghProblem', 'questionsState', 'LOST_LOCK', 'prLists', 'questionLists', 'ticketsToRead', 'QUESTION_KEEP_MS', 'QUESTION_TICKETS_MAX']) assert.ok(read.has(k), k);
  assert.deepEqual([...read].filter((k) => !SPRINTS_NEEDS.includes(k)), []);
});

test('features/sprints/routes.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...(SRC + '\n' + ISSUE_SRC + '\n' + REVIEW_SRC + '\n' + STATUS_SRC + '\n' + AUTO_MERGE_SRC).matchAll(/^import [\s\S]*? from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((f) => !f.startsWith('node:') && !f.startsWith('.')), []);
});

test('routes: the fifteen /api/sprint rows, with no duplicate', () => {
  const ctx = fakeCtx();
  const { routes } = sprintsRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), [
    'GET /api/sprint', 'POST /api/sprint', 'POST /api/sprint/status', 'POST /api/sprint/deadline', 'POST /api/sprint/engines', 'POST /api/sprint/ticket',
    'POST /api/sprint/discard', 'POST /api/sprint/note', 'POST /api/sprint/done', 'POST /api/sprint/text', 'POST /api/sprint/branch',
    'POST /api/sprint/merge', 'POST /api/sprint/merge-session', 'POST /api/sprint/merge-back', 'POST /api/sprint/auto-merge',
  ]);
  assert.deepEqual(routeProblems(routes), []);
  done(ctx);
});

test('POST /api/sprint/auto-merge: the row gives the request to the handler, and the ledger field shows the setting', async () => {
  const ctx = fakeCtx({ pipelineBase: () => 'main' });
  writeSprint(ctx, 'lang-demo', 'active');
  const m = sprintsRoutes(ctx);
  const row = m.routes.find((r) => r.path === '/api/sprint/auto-merge');
  const b = { group: 'acme', name: 'lang-demo', on: true };
  await row.handler({ req: { headers: {} }, res: 'R', b });
  assert.equal(ctx.calls.json[0].code, 403);
  await row.handler({ req: { headers: { origin: 'http://127.0.0.1:4899' } }, res: 'R', b });
  assert.deepEqual(ctx.calls.json[1], { res: 'R', code: 200, obj: { ok: true, on: true } });
  const plans = [{ name: 'acme-api', group: 'acme', plans: [{ slug: 'w1', title: 'W', sprint: 'no-file' }] }];
  const list = m.state('acme', plans);
  assert.deepEqual(list.find((s) => s.name === 'lang-demo').autoMerge, { on: true, able: true, waiting: [], projects: [], error: null });
  assert.equal(list.find((s) => s.status === 'missing').autoMerge, null);
  done(ctx);
});

test('a new proposal starts with the merge setting off, and a setting that cannot be removed writes no proposal', () => {
  const ctx = fakeCtx();
  const m = sprintsRoutes(ctx), file = path.join(ctx.LEDGER_DIR, 'acme', 'auto-merge', 'lang-demo.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, '{"at":"2026-12-24T08:00:00.000Z"}');
  // a refused proposal changes nothing
  assert.equal(m.propose(proposeBody('lang-demo', { deadline: 'soon' })).code, 400);
  assert.equal(existsSync(file), true);
  assert.equal(m.propose(proposeBody('lang-demo')).code, 200);
  assert.equal(existsSync(file), false);
  // a folder with the name of the setting file cannot be unlinked
  mkdirSync(path.join(path.dirname(file), 'other-demo.json'));
  assert.deepEqual(m.propose(proposeBody('other-demo')), { code: 500, body: { error: 'cannot save the merge setting' } });
  assert.equal(existsSync(path.join(sprintsOf(ctx), 'other-demo.md')), false);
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

test('propose: every proposal writes the Kind branch line; kind short gives 400 with the branch text; a bad kind gives 400 bad kind and no file', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  const file = path.join(sprintsOf(ctx), 'long-demo.md');
  assert.equal(s.propose(proposeBody('long-demo', { kind: 'long' })).code, 200);
  assert.equal(parseSprint(readFileSync(file, 'utf8')).kind, 'long');
  assert.deepEqual(s.propose(proposeBody('bad-demo', { kind: 'x' })), { code: 400, body: { error: 'bad kind' } });
  assert.equal(existsSync(path.join(sprintsOf(ctx), 'bad-demo.md')), false);
  assert.deepEqual(s.propose(proposeBody('base-demo', { kind: 'short' })), { code: 400, body: { error: 'bad kind: every sprint runs on its branch sprint/base-demo' } });
  assert.equal(existsSync(path.join(sprintsOf(ctx), 'base-demo.md')), false);
  // a replace of a proposal with a Kind base line writes the Kind branch line
  writeFileSync(file, readFileSync(file, 'utf8').replace('- **Kind**: branch', '- **Kind**: base'));
  assert.equal(s.propose(proposeBody('long-demo', { goal: 'Demo 2' })).body.replaced, true);
  assert.match(readFileSync(file, 'utf8'), /^- \*\*Kind\*\*: branch$/m);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /Kind\*\*: base/);
  done(ctx);
});

/**
 * A fake context for POST /api/sprint/branch: group acme with the pipeline repos acme-api (base develop) and acme-web
 * (base main) in a temporary folder, a root lock map as in dash push, and git fakes that record their calls.
 * `git(root, args)` answers each call; with no `git`, any git call throws. `owner` false (or a function that gives
 * false): not the conductor owner. `over` replaces more keys of the context (for example `holdsLock`).
 */
const branchCtx = ({ git = null, owner = true, pipeline = true, busy = {}, over = {} } = {}) => {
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
    conductorNow: () => ({ ownsConductors: () => (typeof owner === 'function' ? owner() : owner), NOT_OWNER: 'not the owner (test)' }),
    dashPushNow: () => ({
      busyOf: (root) => locks.get(path.basename(root)) || free,
      busySet: (root, v) => locks.set(path.basename(root), v),
      pushCause: (err, branch) => 'the push of ' + branch + ' was refused',
    }),
    ...over,
  });
  ctx.allProjects = () => ['acme-api', 'acme-web'].map((name) => ({ name, group: 'acme', hasPipeline: pipeline, root: path.join(ctx.dir, 'repos', name) }));
  for (const n of ['acme-api', 'acme-web']) mkdirSync(path.join(ctx.dir, 'repos', n), { recursive: true });
  return { ctx, calls, locks };
};
/**
 * The text of a base sprint `name` (it runs on the base branch) with status `status`: the sprintText() text with the
 * line `- **Kind**: branch` taken out (the shape of a sprint file of the old code), or with `- **Kind**: base` when
 * `line` is true. With no Kind line, only a status other than proposed reads as base.
 */
const baseText = (name, status, { line = false } = {}) => {
  const text = sprintText({ name, goal: 'Demo', deadline: at(1), tickets: ['#41 Language'], priority: 1 });
  assert.equal(typeof text, 'string');
  return text.replace('- **Kind**: branch\n', line ? '- **Kind**: base\n' : '').replace('- **Status**: proposed', '- **Status**: ' + status);
};
/**
 * A sprint file `name` of group acme with status `status`: a branch sprint (sprintText(), `- **Kind**: branch`), or
 * with `kind` 'short' a base sprint (baseText(); a proposed one gets the `- **Kind**: base` line).
 */
const writeLong = (ctx, name, status, kind = 'long') => {
  const text = kind === 'short' ? baseText(name, status, { line: status === 'proposed' })
    : sprintText({ name, goal: 'Demo', deadline: at(1), tickets: ['#41 Language'], priority: 1 }).replace('- **Status**: proposed', '- **Status**: ' + status);
  assert.equal(typeof text, 'string');
  mkdirSync(sprintsOf(ctx), { recursive: true });
  writeFileSync(path.join(sprintsOf(ctx), name + '.md'), text);
};
/** git fakes of a repo with no sprint branch on origin: every step works, ls-remote says missing (code 2). */
const goodGit = (over = {}) => (kind, project, args) => {
  const key = args[0];
  if (over[key]) { const r = over[key](project, args); if (r) return r; }
  if (kind === 'gitRaw') return { ok: false, code: 2, out: '', err: '' };
  if (key === 'rev-parse') return { ok: true, out: 'abc123' + project, err: '' };
  return { ok: true, out: '', err: '' };
};

test('state: a live sprint with no branch of its own names the base branches of the pipeline repos', () => {
  const { ctx } = branchCtx();
  const s = sprintsRoutes(ctx);
  writeLong(ctx, 'quick', 'active', 'short');
  writeLong(ctx, 'held', 'paused', 'short');
  writeLong(ctx, 'own', 'active');
  writeLong(ctx, 'prop', 'proposed', 'short');
  const bases = Object.fromEntries(s.state('acme', []).map((x) => [x.name, x.bases]));
  assert.deepEqual(bases, { quick: ['develop', 'main'], held: ['develop', 'main'], own: undefined, prop: undefined });
});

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
  assert.deepEqual(await s.branch({ group: 'acme', name: 'quick' }), { code: 409, body: { error: 'sprint quick runs on the base branch: only a sprint with a branch gets one' } });
  writeLong(ctx, 'broken', 'active');
  const f = path.join(sprintsOf(ctx), 'broken.md');
  writeFileSync(f, readFileSync(f, 'utf8').replace('- **Priority**: 1', '- **Priority**: x'));
  const br = await s.branch({ group: 'acme', name: 'broken' });
  assert.equal(br.code, 409);
  assert.match(br.body.error, /^the sprint has errors: /);
  // a bad Kind line reads as base: its error answers, not "runs on the base branch"
  writeLong(ctx, 'typo', 'active');
  const tf = path.join(sprintsOf(ctx), 'typo.md');
  writeFileSync(tf, readFileSync(tf, 'utf8').replace('- **Kind**: branch', '- **Kind**: lng'));
  assert.deepEqual(await s.branch({ group: 'acme', name: 'typo' }), { code: 409, body: { error: 'the sprint has errors: the Kind line is not branch or base' } });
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
  // the branch is on origin already: exists, no push; the repair (no fresh) runs no merge-base check
  let t = branchCtx({ git: goodGit({ 'ls-remote': () => ({ ok: true, code: 0, out: 'x', err: '' }) }) });
  writeLong(t.ctx, 'demo', 'active');
  let r = await sprintsRoutes(t.ctx).branch({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.result), ['exists', 'exists']);
  assert.ok(!t.calls.some((c) => c.args[0] === 'push'));
  assert.ok(!t.calls.some((c) => c.args[0] === 'merge-base'));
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

// ---------- POST /api/sprint/merge-back (ordered merge-back plan 3d-4) ----------

const SHA = (c) => c.repeat(40);
/**
 * A fake context for POST /api/sprint/merge-back: branchCtx() plus GitHub fakes. `gh(project, args)` answers each gh
 * call (default: no PRs and a POST that gives #31); `open` is the answer of listOpenPrs(). Both record their calls.
 * `suite` is the answer of the fake `mergeBackRun()` of `ctx.suiteNow()` (default `{ off: true }`); its calls are in
 * `suiteCalls`, and its `holdText()` gives a fake text.
 */
const backCtx = ({ gh = null, open = { ok: true, prs: [] }, suite = { off: true }, ...rest } = {}) => {
  const t = branchCtx(rest);
  const suiteCalls = [];
  t.ctx.suiteNow = () => ({
    mergeBackRun: (...a) => { suiteCalls.push(a); return suite; },
    holdText: (b, v) => 'suite hold on ' + b + ': ' + (v.wait || 'red'),
  });
  const ghCalls = [];
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, issuesUrl: 'https://github.com/example/' + p.name + '/issues' }));
  t.ctx.repoOf = (u) => ((u || '').match(/github\.com\/([^/]+\/[^/]+)\/issues$/) || [])[1] || null;
  t.ctx.PR_JQ = '.[]';
  t.ctx.gh = async (p, args) => {
    ghCalls.push({ project: p.name, args });
    if (gh) return gh(p.name, args);
    return args.includes('POST') ? { ok: true, out: '{"number":31,"url":"https://example.test/pr/31"}' } : { ok: true, out: '[]' };
  };
  t.ctx.listOpenPrs = async () => open;
  t.ctx.refreshPrList = () => {};
  return { ...t, ghCalls, suiteCalls };
};
/** git fakes of a repo whose sprint branch has one new commit that merges cleanly and moves no plan. */
const backGit = (over = {}) => (kind, project, args) => {
  const key = args[0];
  if (over[key]) { const r = over[key](project, args, kind); if (r) return r; }
  if (key === 'ls-remote') return { ok: true, code: 0, out: 'x', err: '' };
  if (key === 'merge-tree') return { ok: true, code: 0, out: SHA('e') + '\n', err: '' };
  if (key === 'rev-parse') return { ok: true, out: String(args[1]).endsWith('^{tree}') ? SHA('b') : SHA('a'), err: '' };
  if (key === 'merge-base') return { ok: true, code: 0, out: SHA('c'), err: '' };
  return { ok: true, code: 0, out: '', err: '' };
};

test('merge-back: the refusals, in order, with no git or gh call', async () => {
  const { ctx, calls, ghCalls } = backCtx();
  const s = sprintsRoutes(ctx);
  assert.deepEqual(await s.mergeBack({ group: 'nope', name: 'demo' }), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: '../x' }), { code: 400, body: { error: 'bad name' } });
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'demo' }), { code: 404, body: { error: 'sprint not found' } });
  writeLong(ctx, 'demo', 'active');
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'demo' }), { code: 409, body: { error: 'sprint demo is active: only an ended sprint merges back' } });
  writeLong(ctx, 'quick', 'ended', 'short');
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'quick' }), { code: 409, body: { error: 'sprint quick runs on the base branch: only a sprint with a branch merges back' } });
  // a bad Kind line reads as base: its error answers, not "runs on the base branch"
  writeLong(ctx, 'typo', 'ended');
  const tf = path.join(sprintsOf(ctx), 'typo.md');
  writeFileSync(tf, readFileSync(tf, 'utf8').replace('- **Kind**: branch', '- **Kind**: lng'));
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'typo' }), { code: 409, body: { error: 'the sprint has errors: the Kind line is not branch or base' } });
  assert.deepEqual(calls, []);
  assert.deepEqual(ghCalls, []);
  done(ctx);
  const a = backCtx({ pipeline: false });
  writeLong(a.ctx, 'demo', 'ended');
  assert.deepEqual(await sprintsRoutes(a.ctx).mergeBack({ group: 'acme', name: 'demo' }), { code: 409, body: { error: 'the group has no pipeline repo' } });
  done(a.ctx);
  const b = backCtx({ owner: false });
  writeLong(b.ctx, 'demo', 'ended');
  assert.deepEqual(await sprintsRoutes(b.ctx).mergeBack({ group: 'acme', name: 'demo' }), { code: 200, body: { ok: false, output: 'not the owner (test)' } });
  assert.deepEqual([...a.calls, ...b.calls, ...a.ghCalls, ...b.ghCalls], []);
  done(b.ctx);
});

test('merge-back: opens the PR of the first repo, the next repo waits; the root lock is free after', async () => {
  const { ctx, ghCalls, locks } = backCtx({ git: backGit() });
  writeLong(ctx, 'demo', 'ended');
  const r = await sprintsRoutes(ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r, { code: 200, body: { ok: true, branch: 'sprint/demo', done: false, repos: [
    { project: 'acme-api', base: 'develop', result: 'opened', number: 31, url: 'https://example.test/pr/31', plans: { moves: [], notDone: [] } },
    { project: 'acme-web', base: 'main', result: 'waits for', cause: 'acme-api' }] } });
  const post = ghCalls.find((c) => c.args.includes('POST'));
  assert.ok(post.args.includes('head=sprint/demo') && post.args.includes('base=develop'));
  assert.ok(post.args.includes('title=chore(sprint): merge sprint/demo into develop'));
  assert.deepEqual(ghCalls.map((c) => c.project), ['acme-api', 'acme-api']);
  assert.equal(locks.get('acme-api').push, false);
  done(ctx);
});

test('merge-back: the gh reads and the PR POST run with the root lock free; the git checks run under it (D8)', async () => {
  const held = [];
  const lockNow = () => !!(t.locks.get('acme-api') || {}).push;
  const t = backCtx({
    git: (kind, project, args) => { if (project === 'acme-api') held.push(args[0] + ' ' + lockNow()); return backGit()(kind, project, args); },
    gh: async (project, args) => {
      held.push((args.includes('POST') ? 'POST ' : 'read ') + lockNow());
      return args.includes('POST') ? { ok: true, out: '{"number":31,"url":"u"}' } : { ok: true, out: '[]' };
    },
  });
  t.ctx.listOpenPrs = async () => { held.push('open PRs ' + lockNow()); return { ok: true, prs: [] }; };
  writeLong(t.ctx, 'demo', 'ended');
  assert.equal((await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' })).body.repos[0].result, 'opened');
  for (const k of ['read', 'open PRs', 'POST']) assert.ok(held.includes(k + ' false') && !held.includes(k + ' true'), k);
  for (const k of ['ls-remote', 'fetch', 'merge-tree']) assert.ok(held.includes(k + ' true') && !held.includes(k + ' false'), k);
  done(t.ctx);
});

test('merge-back: an unreadable .claude/bootstrap.json counts as no role (rank 1), the walk goes on (D2)', async () => {
  const { ctx } = backCtx({ git: backGit() });
  // acme-api has a bad bootstrap.json, acme-web is the backend: acme-web (rank 0) comes first, acme-api (rank 1) waits
  for (const [n, text] of [['acme-api', '{ "registry": { "role": "backend" '], ['acme-web', '{ "registry": { "role": "backend" } }']]) {
    mkdirSync(path.join(ctx.dir, 'repos', n, '.claude'), { recursive: true });
    writeFileSync(path.join(ctx.dir, 'repos', n, '.claude', 'bootstrap.json'), text);
  }
  writeLong(ctx, 'demo', 'ended');
  const r = await sprintsRoutes(ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.project + ': ' + x.result), ['acme-web: opened', 'acme-api: waits for']);
  done(ctx);
});

test('merge-back: a second call for the same group while one runs gives try again; a third call after it runs', async () => {
  let release;
  const gate = new Promise((res) => { release = res; });
  let waiting = true;
  const { ctx } = backCtx({ git: backGit(), gh: async (project, args) => {
    if (waiting && !args.includes('POST')) { waiting = false; await gate; }
    return args.includes('POST') ? { ok: true, out: '{"number":31,"url":"u"}' } : { ok: true, out: '[]' };
  } });
  writeLong(ctx, 'demo', 'ended');
  const s = sprintsRoutes(ctx);
  const first = s.mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'demo' }), { code: 200, body: { ok: false, output: 'a merge-back of acme runs: try again' } });
  release();
  assert.equal((await first).body.repos[0].result, 'opened');
  const third = await s.mergeBack({ group: 'acme', name: 'demo' });
  assert.equal(third.body.repos[0].result, 'opened');
  done(ctx);
});

test('merge-back: a busy root gives failed try again with no git step there; the lock stays as it was', async () => {
  const { ctx, calls, locks } = backCtx({ git: backGit(), busy: { 'acme-api': { push: false, pulls: 1 } } });
  writeLong(ctx, 'demo', 'ended');
  const r = await sprintsRoutes(ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.equal(r.body.ok, false);
  assert.deepEqual(r.body.repos, [
    { project: 'acme-api', base: 'develop', result: 'failed', cause: 'a git step of acme-api runs: try again' },
    { project: 'acme-web', base: 'main', result: 'waits for', cause: 'acme-api' }]);
  const steps = calls.filter((c) => c.project === 'acme-api').map((c) => c.args[0]);
  for (const k of ['fetch', 'ls-remote', 'merge-tree']) assert.ok(!steps.includes(k), k);
  assert.deepEqual(locks.get('acme-api'), { push: false, pulls: 1 });
  done(ctx);
});

test('merge-back: a failed POST reads the PRs again: an open row gives opened; none gives failed with no gh output', async () => {
  const secret = 'gh: HTTP 422 token sk-test-0000';
  let reads = 0;
  const openRow = { number: 77, url: 'https://example.test/pr/77', state: 'OPEN', headRefName: 'sprint/demo', baseRefName: 'develop' };
  const t = backCtx({ git: backGit(), gh: async (project, args) => {
    if (args.includes('POST')) return { ok: false, output: secret };
    reads++;
    return { ok: true, out: JSON.stringify(reads === 1 ? [] : [openRow]) };
  } });
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos[0], { project: 'acme-api', base: 'develop', result: 'opened', number: 77, url: 'https://example.test/pr/77', plans: { moves: [], notDone: [] } });
  assert.equal(r.body.ok, true);
  done(t.ctx);
  const u = backCtx({ git: backGit(), gh: async (project, args) => (args.includes('POST') ? { ok: false, output: secret } : { ok: true, out: '[]' }) });
  writeLong(u.ctx, 'demo', 'ended');
  const f = await sprintsRoutes(u.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.equal(f.body.ok, false);
  assert.deepEqual(f.body.repos[0], { project: 'acme-api', base: 'develop', result: 'failed', cause: 'cannot open the PR' });
  assert.ok(!JSON.stringify(f.body).includes('sk-test') && !JSON.stringify(f.body).includes('422'));
  done(u.ctx);
});

test('merge-back: a failed read of the plans that are not done fails the repo (no empty notDone list), and opens no PR', async () => {
  const cause = 'cannot read the merge result';
  const isTop = (args) => args[0] === 'ls-tree' && args[args.length - 1] === '.plans/';
  // ls-tree of .plans/ in the merge result fails
  const a = backCtx({ git: backGit({ 'ls-tree': (project, args) => (isTop(args) ? { ok: false, out: '', err: 'x' } : null) }) });
  writeLong(a.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(a.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos[0], { project: 'acme-api', base: 'develop', result: 'failed', cause });
  assert.equal(r.body.ok, false);
  assert.ok(!a.ghCalls.some((c) => c.args.includes('POST')));
  done(a.ctx);
  // cat-file of a plan in .plans/ fails
  const b = backCtx({ git: backGit({
    'ls-tree': (project, args) => (isTop(args) ? { ok: true, code: 0, out: '100644 blob ' + SHA('d') + '\t.plans/p2.md', err: '' } : null),
    'cat-file': (project, args) => (args[1] === 'blob' ? { ok: false, code: 128, out: '', err: 'x' } : null),
  }) });
  writeLong(b.ctx, 'demo', 'ended');
  const f = await sprintsRoutes(b.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(f.body.repos[0], { project: 'acme-api', base: 'develop', result: 'failed', cause });
  assert.ok(!b.ghCalls.some((c) => c.args.includes('POST')));
  done(b.ctx);
});

test('merge-back: a contracts repo that watches a submodule itself is still skipped (D2)', async () => {
  const gitmodules = {
    'acme-api': 'submodule.other.path other\nsubmodule.other.url https://github.com/example/tools.git',
    'acme-web': 'submodule.contracts.path contracts\nsubmodule.contracts.url https://github.com/example/acme-api.git',
  };
  const openRow = { number: 58, url: 'https://example.test/pr/58', state: 'OPEN', headRefName: 'sprint/demo', baseRefName: 'main' };
  const t = backCtx({
    git: backGit({
      config: (project) => ({ ok: true, code: 0, out: gitmodules[project], err: '' }),
      remote: (project) => ({ ok: true, code: 0, out: 'https://github.com/example/' + project + '.git', err: '' }),
    }),
    gh: async (project) => ({ ok: true, out: JSON.stringify(project === 'acme-web' ? [openRow] : []) }),
  });
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, watchSubmodules: p.name === 'acme-api' ? ['other'] : ['contracts'] }));
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos, [
    { project: 'acme-api', base: 'develop', result: 'skipped', cause: 'the backend CI publishes the contracts' },
    { project: 'acme-web', base: 'main', result: 'open', number: 58, url: 'https://example.test/pr/58' }]);
  assert.ok(!t.ghCalls.some((c) => c.project === 'acme-api'));
  done(t.ctx);
});

test('merge-back: a failed read of the open PRs fails the repo (D6 fails closed), opens no PR, the next repo waits', async () => {
  const t = backCtx({ git: backGit(), open: { ok: false } });
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos, [
    { project: 'acme-api', base: 'develop', result: 'failed', cause: 'cannot read the open PRs' },
    { project: 'acme-web', base: 'main', result: 'waits for', cause: 'acme-api' }]);
  assert.equal(r.body.ok, false);
  assert.ok(!t.ghCalls.some((c) => c.args.includes('POST')));
  done(t.ctx);
});

test('merge-back: a .gitmodules that cannot be read fails that frontend, every other repo waits for it, no gh call (D2)', async () => {
  const t = backCtx({ git: backGit({ config: () => ({ ok: false, code: 128, out: '', err: 'x' }) }) });
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, watchSubmodules: p.name === 'acme-web' ? ['contracts'] : [] }));
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos, [
    { project: 'acme-api', base: 'develop', result: 'waits for', cause: 'acme-web' },
    { project: 'acme-web', base: 'main', result: 'failed', cause: 'cannot read .gitmodules of acme-web' }]);
  assert.equal(r.body.ok, false);
  assert.deepEqual(t.ghCalls, []);
  done(t.ctx);
});

test('merge-back: a relative submodule URL is resolved against the frontend origin, so the contracts repo is skipped (D2)', async () => {
  const t = backCtx({
    git: backGit({
      config: (project) => (project === 'acme-web'
        ? { ok: true, code: 0, out: 'submodule.contracts.path contracts\nsubmodule.contracts.url ../acme-api.git', err: '' } : null),
      remote: (project) => ({ ok: true, code: 0, out: 'https://github.com/example/' + project + '.git', err: '' }),
    }),
  });
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, watchSubmodules: p.name === 'acme-web' ? ['contracts'] : [] }));
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos[0], { project: 'acme-api', base: 'develop', result: 'skipped', cause: 'the backend CI publishes the contracts' });
  assert.ok(!t.ghCalls.some((c) => c.project === 'acme-api'));
  done(t.ctx);
});

test('merge-back: the PR body names the step, the repos before and after, and the plans that leave .plans/ (D7)', async () => {
  const { ctx, ghCalls } = backCtx({ git: backGit() });
  writeLong(ctx, 'demo', 'ended');
  await sprintsRoutes(ctx).mergeBack({ group: 'acme', name: 'demo' });
  const post = ghCalls.find((c) => c.args.includes('POST'));
  const body = post.args.find((a) => String(a).startsWith('body='));
  assert.equal(body, 'body=' + [
    'Merge-back of the sprint demo: step 1 of 2.', '',
    'Before this repo: none.', 'After this repo: acme-web.', '',
    'Plans that leave .plans/ in this merge:', '- none', '',
    'The owner merges this PR. The dashboard never merges it and never deletes sprint/demo.'].join('\n'));
  done(ctx);
});

test('merge-back: the failure causes of the PR read and the fetches; refreshPrList runs after a PR opens', async () => {
  const first = async (opts) => {
    const t = backCtx(opts);
    writeLong(t.ctx, 'demo', 'ended');
    const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
    done(t.ctx);
    assert.ok(!t.ghCalls.some((c) => c.args.includes('POST')));
    return r.body.repos[0].result + ': ' + r.body.repos[0].cause;
  };
  assert.equal(await first({ git: backGit(), gh: async () => ({ ok: false, out: '' }) }), 'failed: cannot read the PRs');
  assert.equal(await first({ git: backGit(), gh: async () => ({ ok: true, out: 'not json' }) }), 'failed: cannot read the PRs');
  const many = JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ number: i + 1, state: 'CLOSED', headRefName: 'x', baseRefName: 'y' })));
  assert.equal(await first({ git: backGit(), gh: async () => ({ ok: true, out: many }) }), 'failed: more than 99 merge-back PRs');
  for (const b of ['develop', 'sprint/demo']) {
    const fetch = (project, args) => (String(args[args.length - 1]).startsWith('+refs/heads/' + b + ':') ? { ok: false, code: 1, out: '', err: 'x' } : null);
    assert.equal(await first({ git: backGit({ fetch }) }), 'failed: cannot fetch origin/' + b);
  }
  const t = backCtx({ git: backGit() });
  const refreshed = [];
  t.ctx.refreshPrList = (p) => { refreshed.push(p.name); };
  writeLong(t.ctx, 'demo', 'ended');
  await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(refreshed, ['acme-api']);
  done(t.ctx);
});

test('merge-back: a contracts pin that the submodule does not have (cat-file -e fails) holds the frontend, not failed (D5)', async () => {
  const t = backCtx({
    git: backGit({
      'ls-remote': (project) => (project === 'acme-api' ? { ok: false, code: 2, out: '', err: '' } : null),
      'ls-tree': (project, args) => (args[args.length - 1] === 'contracts' ? { ok: true, code: 0, out: '160000 commit ' + SHA('f') + '\tcontracts', err: '' } : null),
      'rev-parse': (project, args) => (args[1] === '--abbrev-ref' ? { ok: true, code: 0, out: 'origin/main', err: '' } : null),
      'cat-file': (project, args) => (args[1] === '-e' ? { ok: false, code: 128, out: '', err: 'x' } : null),
    }),
  });
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, watchSubmodules: p.name === 'acme-web' ? ['contracts'] : [] }));
  mkdirSync(path.join(t.ctx.dir, 'repos', 'acme-web', 'contracts'), { recursive: true });
  writeFileSync(path.join(t.ctx.dir, 'repos', 'acme-web', 'contracts', '.git'), 'gitdir: ../.git/modules/contracts\n');
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
  assert.deepEqual(r.body.repos.map((x) => x.project + ': ' + x.result + ' — ' + x.cause), [
    'acme-api: skipped — no sprint/demo on origin',
    'acme-web: held — the contracts pin of contracts is not on origin/main yet: move the pin on sprint/demo by hand to origin/main']);
  assert.ok(!t.ghCalls.some((c) => c.args.includes('POST')));
  done(t.ctx);
});

test('POST /api/sprint/merge-back: the row sends the { code, body } of mergeBack()', async () => {
  const { ctx } = backCtx();
  const row = sprintsRoutes(ctx).routes.find((r) => r.path === '/api/sprint/merge-back');
  await row.handler({ res: 'R', b: { group: 'nope', name: 'demo' } });
  assert.deepEqual(ctx.calls.json.map((c) => [c.code, c.obj]), [[400, { error: 'bad group' }]]);
  done(ctx);
});

test('merge-back suite hold: red or a started run holds the repo with no PR POST; off and pass open it', async () => {
  const first = async (suite) => {
    const t = backCtx({ git: backGit(), suite });
    writeLong(t.ctx, 'demo', 'ended');
    const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo' });
    done(t.ctx);
    return { r, t };
  };
  const red = await first({ red: true, failed: [{ file: 'test/a.test.mjs', line: 3 }], reason: null });
  assert.deepEqual(red.r.body.repos[0], { project: 'acme-api', base: 'develop', result: 'held', cause: 'suite hold on sprint/demo: red', plans: { moves: [], notDone: [] } });
  assert.equal(red.r.body.repos[1].result, 'waits for');
  assert.ok(!red.t.ghCalls.some((c) => c.args.includes('POST')));
  // the suite check gets the project, the branch, the tip that checks() read, the sprint and no peek
  assert.deepEqual(red.t.suiteCalls, [['acme-api', 'sprint/demo', SHA('a'), { sprint: 'demo', peek: false }]]);
  assert.equal(red.r.body.forced, undefined);
  assert.deepEqual(red.t.ctx.calls.events, []);
  const runs = await first({ wait: 'runs' });
  assert.equal(runs.r.body.repos[0].result + ': ' + runs.r.body.repos[0].cause, 'held: suite hold on sprint/demo: runs');
  assert.ok(!runs.t.ghCalls.some((c) => c.args.includes('POST')));
  for (const suite of [{ off: true }, { pass: true }]) {
    const x = await first(suite);
    assert.equal(x.r.body.repos[0].result, 'opened', JSON.stringify(suite));
    assert.equal(x.r.body.repos[0].forced, undefined);
    assert.ok(x.t.ghCalls.some((c) => c.args.includes('POST')));
  }
});

test('merge-back suite hold: a hold before the suite check (an open PR to the sprint branch) does not ask the suite, also with force', async () => {
  for (const force of [false, true]) {
    const t = backCtx({ git: backGit(), suite: { red: true, failed: [], reason: 'x' }, open: { ok: true, prs: [{ number: 9, baseRefName: 'sprint/demo', state: 'OPEN' }] } });
    writeLong(t.ctx, 'demo', 'ended');
    const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo', force });
    assert.equal(r.body.repos[0].result + ': ' + r.body.repos[0].cause, 'held: open PRs to sprint/demo: #9');
    assert.deepEqual(t.suiteCalls, []);
    assert.ok(!t.ghCalls.some((c) => c.args.includes('POST')));
    done(t.ctx);
  }
});

test('merge-back force: a red suite opens the PR with the forced line, the forced fields and one merge-back-forced event', async () => {
  const t = backCtx({ git: backGit(), suite: { red: true, failed: [{ file: 'test/a.test.mjs', line: 3 }], reason: null } });
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo', force: true });
  assert.equal(r.body.forced, true);
  assert.deepEqual(r.body.repos[0], { project: 'acme-api', base: 'develop', result: 'opened', number: 31, url: 'https://example.test/pr/31',
    plans: { moves: [], notDone: [] }, forced: 'suite hold on sprint/demo: red' });
  assert.deepEqual(t.suiteCalls, [['acme-api', 'sprint/demo', SHA('a'), { sprint: 'demo', peek: true }]]);
  const body = t.ghCalls.find((c) => c.args.includes('POST')).args.find((a) => String(a).startsWith('body='));
  const lines = body.split('\n');
  assert.equal(lines[lines.length - 3], 'Forced by the owner: suite hold on sprint/demo: red.');
  assert.equal(lines[lines.length - 1], 'The owner merges this PR. The dashboard never merges it and never deletes sprint/demo.');
  assert.deepEqual(t.ctx.calls.events.map((e) => [e.proj.name, e.list]), [['acme-api', [{ type: 'merge-back-forced', project: 'acme-api', sprint: 'demo', number: 31, cause: 'suite hold on sprint/demo: red' }]]]);
  done(t.ctx);
  // force with a passing suite: no forced field, no event, the PR body has no forced line
  const u = backCtx({ git: backGit(), suite: { pass: true } });
  writeLong(u.ctx, 'demo', 'ended');
  const p = await sprintsRoutes(u.ctx).mergeBack({ group: 'acme', name: 'demo', force: true });
  assert.equal(p.body.forced, undefined);
  assert.equal(p.body.repos[0].forced, undefined);
  assert.ok(!u.ghCalls.find((c) => c.args.includes('POST')).args.some((a) => String(a).includes('Forced by the owner')));
  assert.deepEqual(u.ctx.calls.events, []);
  done(u.ctx);
});

test('merge-back force: a failed PR open gets no forced field and no event; a throwing addEvents keeps the answer', async (tc) => {
  const logs = tc.mock.method(console, 'log', () => {});
  const t = backCtx({ git: backGit(), suite: { wait: 'none' }, gh: async (project, args) => (args.includes('POST') ? { ok: false, out: '' } : { ok: true, out: '[]' }) });
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo', force: true });
  assert.equal(r.body.repos[0].result, 'failed');
  assert.equal(r.body.repos[0].forced, undefined);
  assert.equal(r.body.forced, undefined);
  assert.deepEqual(t.ctx.calls.events, []);
  done(t.ctx);
  const u = backCtx({ git: backGit(), suite: { wait: 'none' } });
  u.ctx.addEvents = () => { throw new Error('disk full'); };
  writeLong(u.ctx, 'demo', 'ended');
  const f = await sprintsRoutes(u.ctx).mergeBack({ group: 'acme', name: 'demo', force: true });
  assert.equal(f.body.repos[0].forced, 'suite hold on sprint/demo: none');
  assert.equal(f.body.forced, true);
  assert.ok(logs.mock.calls.some((c) => /merge-back-forced event is not sent \(disk full\)/.test(String(c.arguments[0]))));
  done(u.ctx);
});

test('merge-back force: a value that is not true or false gives 400 bad force with no git or gh call; false is no force', async () => {
  for (const force of ['yes', 1, null, 'true']) {
    const t = backCtx({ git: backGit() });
    writeLong(t.ctx, 'demo', 'ended');
    assert.deepEqual(await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo', force }), { code: 400, body: { error: 'bad force' } }, String(force));
    assert.deepEqual([...t.calls, ...t.ghCalls, ...t.suiteCalls], []);
    done(t.ctx);
  }
  const t = backCtx({ git: backGit(), suite: { wait: 'queued' } });
  writeLong(t.ctx, 'demo', 'ended');
  const r = await sprintsRoutes(t.ctx).mergeBack({ group: 'acme', name: 'demo', force: false });
  assert.equal(r.body.repos[0].result, 'held');
  assert.equal(t.suiteCalls[0][3].peek, false);
  done(t.ctx);
});

/** The two made repos of a good Confirm of the sprint `name` (goodGit(): no branch on origin). */
const MADE = [{ project: 'acme-api', base: 'develop', result: 'made' }, { project: 'acme-web', base: 'main', result: 'made' }];
const fileOf = (ctx, name) => path.join(sprintsOf(ctx), name + '.md');

test('setStatus with no watcher lock sends no event; discard refuses an active sprint', async () => {
  const { ctx } = branchCtx({ git: goodGit() });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'lang-demo', status: 'active' }), { code: 200, body: { ok: true, status: 'active', repos: MADE } });
  const f = fileOf(ctx, 'lang-demo');
  assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: active/);
  assert.deepEqual(ctx.calls.events, []);
  assert.deepEqual(ctx.calls.soon, []);
  assert.equal(s.discard({ group: 'acme', name: 'lang-demo' }).code, 409);
  assert.ok(existsSync(f));
  done(ctx);
});

test('setStatus: Confirm makes sprint/<name> in each repo from its base, writes Status active and Kind branch, and sends the event with the branch', async () => {
  const { ctx, calls } = branchCtx({ git: goodGit(), over: { holdsLock: () => true } });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('next-demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'next-demo', status: 'active' }), { code: 200, body: { ok: true, status: 'active', repos: MADE } });
  const pushes = calls.filter((c) => c.args[0] === 'push').map((c) => [c.project, c.args[3]]);
  assert.deepEqual(pushes, [['acme-api', 'abc123acme-api:refs/heads/sprint/next-demo'], ['acme-web', 'abc123acme-web:refs/heads/sprint/next-demo']]);
  assert.deepEqual(calls.filter((c) => c.args[0] === 'rev-parse' && c.project === 'acme-api').map((c) => c.args[1]), ['refs/remotes/origin/develop']);
  const text = readFileSync(fileOf(ctx, 'next-demo'), 'utf8');
  assert.match(text, /^- \*\*Status\*\*: active$/m);
  assert.match(text, /^- \*\*Kind\*\*: branch$/m);
  assert.equal(parseSprint(text).kind, 'long');
  assert.equal(ctx.calls.events.length, 1);
  assert.deepEqual(ctx.calls.events[0].list, [{ type: 'sprint-confirmed', sprint: 'next-demo', kind: 'long', branch: 'sprint/next-demo' }]);
  assert.deepEqual(ctx.calls.soon, ['acme']);
  done(ctx);
});

test('setStatus: Confirm with base: true makes no branch, writes Kind base and Status active, and sends the event with no kind and no branch', async () => {
  // with no git fake, any git call throws: the base Confirm must call none
  const { ctx, calls } = branchCtx({ over: { holdsLock: () => true } });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'lang-demo', status: 'active', base: true }), { code: 200, body: { ok: true, status: 'active' } });
  assert.deepEqual(calls, [], 'no git call to the repos');
  const text = readFileSync(fileOf(ctx, 'lang-demo'), 'utf8');
  assert.match(text, /^- \*\*Status\*\*: active$/m);
  assert.match(text, /^- \*\*Kind\*\*: base$/m);
  assert.doesNotMatch(text, /Kind\*\*: branch/);
  assert.equal(parseSprint(text).kind, 'short');
  assert.deepEqual(ctx.calls.events.map((e) => e.list), [[{ type: 'sprint-confirmed', sprint: 'lang-demo' }]]);
  assert.deepEqual(ctx.calls.soon, ['acme']);
  // its plans: Base main is not held, Base sprint/lang-demo is refused (sprintBaseProblem())
  const list = [{ name: 'lang-demo', sprint: parseSprint(text) }];
  const plan = (base) => '# Plan\n\n- **Sprint**: lang-demo\n- **Base**: ' + base + '\n\n## Steps\n';
  assert.equal(sprintBaseProblem(list, plan('main')), null);
  assert.equal(sprintBaseProblem(list, plan('develop')), null);
  assert.ok(sprintBaseProblem(list, plan('sprint/lang-demo')));
  // its end sends no kind: no merge-back
  assert.equal((await s.setStatus({ group: 'acme', name: 'lang-demo', status: 'ended' })).code, 200);
  assert.deepEqual(ctx.calls.events.at(-1).list, [{ type: 'sprint-ended', sprint: 'lang-demo' }]);
  done(ctx);
});

test('setStatus: Confirm with base: true keeps the checks (owner, times, errors) and reads base only when it is true', async () => {
  let t = branchCtx({ owner: false });
  let s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'lang-demo', status: 'active', base: true }), { code: 409, body: { error: 'not the owner (test)' } });
  assert.match(readFileSync(fileOf(t.ctx, 'lang-demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
  writeFileSync(fileOf(t.ctx, 'late'), readFileSync(fileOf(t.ctx, 'lang-demo'), 'utf8').replace('# Sprint: lang-demo', '# Sprint: late').replace(/^- \*\*Deadline\*\*: .*$/m, '- **Deadline**: 2001-01-01 18:00'));
  assert.equal((await s.setStatus({ group: 'acme', name: 'late', status: 'active', base: true })).code, 409);
  done(t.ctx);
  // base 'yes' is not true: the Confirm makes the branches
  t = branchCtx({ git: goodGit() });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'lang-demo', status: 'active', base: 'yes' }), { code: 200, body: { ok: true, status: 'active', repos: MADE } });
  assert.match(readFileSync(fileOf(t.ctx, 'lang-demo'), 'utf8'), /^- \*\*Kind\*\*: branch$/m);
  assert.ok(t.calls.some((c) => c.args[0] === 'push'));
  done(t.ctx);
});

test('setStatus: the events of a branch sprint: Confirm and End name the kind, Pause and Resume do not', async () => {
  const { ctx } = branchCtx({ git: goodGit(), over: { holdsLock: () => true } });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('long-next')).code, 200);
  assert.equal((await s.setStatus({ group: 'acme', name: 'long-next', status: 'active' })).code, 200);
  assert.deepEqual(ctx.calls.events[0].list, [{ type: 'sprint-confirmed', sprint: 'long-next', kind: 'long', branch: 'sprint/long-next' }]);
  for (const status of ['paused', 'active', 'ended']) assert.equal((await s.setStatus({ group: 'acme', name: 'long-next', status })).code, 200);
  assert.deepEqual(ctx.calls.events.slice(1).map((e) => e.list), [
    [{ type: 'sprint-paused', sprint: 'long-next' }],
    [{ type: 'sprint-resumed', sprint: 'long-next' }],
    [{ type: 'sprint-ended', sprint: 'long-next', kind: 'long' }],
  ]);
  done(ctx);
});

test('setStatus: the end event of a legacy sprint on the base branch has no kind (merge-back D10)', async () => {
  const ctx = fakeCtx({ holdsLock: () => true });
  const s = sprintsRoutes(ctx);
  writeLong(ctx, 'short-next', 'active', 'short');
  assert.equal((await s.setStatus({ group: 'acme', name: 'short-next', status: 'ended' })).code, 200);
  assert.deepEqual(ctx.calls.events.map((e) => e.list), [[{ type: 'sprint-ended', sprint: 'short-next' }]]);
  done(ctx);
});

test('setStatus: End of a proposed sprint writes Kind base, sends no kind, and merge-back refuses it', async () => {
  const ctx = fakeCtx({ holdsLock: () => true });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('never')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'never', status: 'ended' }), { code: 200, body: { ok: true, status: 'ended' } });
  const text = readFileSync(fileOf(ctx, 'never'), 'utf8');
  assert.match(text, /^- \*\*Status\*\*: ended$/m);
  assert.match(text, /^- \*\*Kind\*\*: base$/m);
  assert.doesNotMatch(text, /Kind\*\*: branch/);
  assert.deepEqual(ctx.calls.events.map((e) => e.list), [[{ type: 'sprint-ended', sprint: 'never' }]]);
  assert.deepEqual(await s.mergeBack({ group: 'acme', name: 'never' }), { code: 409, body: { error: 'sprint never runs on the base branch: only a sprint with a branch merges back' } });
  done(ctx);
});

test('setStatus Confirm: a failed repo keeps the sprint proposed with no event; a Confirm again uses the branch that has no own commit', async () => {
  // a git fake that remembers the pushed branches: the next ls-remote finds them, merge-base says no own commit
  const pushed = new Set();
  let refuse = true;
  const git = goodGit({
    push: (p) => { if (p === 'acme-web' && refuse) return { ok: false, out: '', err: 'secret-path' }; pushed.add(p); return null; },
    'ls-remote': (p) => (pushed.has(p) ? { ok: true, code: 0, out: 'x', err: '' } : null),
    'merge-base': () => ({ ok: true, code: 0, out: '', err: '' }),
  });
  const { ctx, calls } = branchCtx({ git, over: { holdsLock: () => true } });
  const s = sprintsRoutes(ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  const before = readFileSync(fileOf(ctx, 'demo'), 'utf8');
  const r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(r.code, 409);
  assert.equal(r.body.error, 'cannot make the sprint branches: acme-web: the push of sprint/demo was refused. The sprint stays proposed: fix it, then Confirm again.');
  assert.deepEqual(r.body.repos.map((x) => x.cause || x.result), ['made', 'the push of sprint/demo was refused']);
  assert.ok(!JSON.stringify(r).includes('secret-path'));
  assert.equal(readFileSync(fileOf(ctx, 'demo'), 'utf8'), before, 'still proposed, no new Kind line');
  assert.deepEqual(ctx.calls.events, []);
  refuse = false;
  calls.length = 0;
  const again = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.deepEqual(again, { code: 200, body: { ok: true, status: 'active', repos: [
    { project: 'acme-api', base: 'develop', result: 'exists' }, { project: 'acme-web', base: 'main', result: 'made' }] } });
  assert.deepEqual(calls.filter((c) => c.args[0] === 'merge-base').map((c) => [c.project, ...c.args.slice(1)]),
    [['acme-api', '--is-ancestor', 'abc123acme-api', 'abc123acme-api']]);
  assert.ok(!calls.some((c) => c.project === 'acme-api' && c.args[0] === 'push'), 'the branch at the base tip gets no push');
  done(ctx);
});

test('setStatus Confirm: a branch with its own commits, a lost race onto one, and a failed branch fetch are refused', async () => {
  // the branch is on origin and has its own commits (--is-ancestor exit 1): no push in that repo
  let t = branchCtx({ git: goodGit({
    'ls-remote': (p) => (p === 'acme-api' ? { ok: true, code: 0, out: 'x', err: '' } : null),
    'merge-base': () => ({ ok: false, code: 1, out: '', err: '' }),
  }) });
  let s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  let r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(r.code, 409);
  assert.match(r.body.error, /acme-api: sprint\/demo already has its own commits in acme-api: give the sprint another name/);
  assert.ok(!t.calls.some((c) => c.project === 'acme-api' && c.args[0] === 'push'));
  assert.match(readFileSync(fileOf(t.ctx, 'demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
  done(t.ctx);
  // the race: missing at the first read, the push refused, there at the second read, with own commits
  const seen = {};
  const race = {
    'ls-remote': (p) => { seen[p] = (seen[p] || 0) + 1; return seen[p] === 1 ? null : { ok: true, code: 0, out: 'x', err: '' }; },
    push: () => ({ ok: false, out: '', err: 'stale info' }),
  };
  t = branchCtx({ git: goodGit({ ...race, 'merge-base': () => ({ ok: false, code: 1, out: '', err: '' }) }) });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(r.code, 409);
  assert.deepEqual(r.body.repos.map((x) => x.cause), ['sprint/demo already has its own commits in acme-api: give the sprint another name',
    'sprint/demo already has its own commits in acme-web: give the sprint another name']);
  done(t.ctx);
  // the same race with a failed branch fetch: cannot fetch, no merge-base call (an old local ref is never read)
  for (const k of Object.keys(seen)) delete seen[k];
  t = branchCtx({ git: goodGit({ ...race, fetch: (p, args) => (args[3].includes('sprint/') ? { ok: false, out: '', err: 'secret-path' } : null) }) });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.deepEqual(r.body.repos.map((x) => x.cause), ['cannot fetch sprint/demo of acme-api', 'cannot fetch sprint/demo of acme-web']);
  assert.ok(!t.calls.some((c) => c.args[0] === 'merge-base'));
  done(t.ctx);
  // another merge-base exit: cannot read the branch
  t = branchCtx({ git: goodGit({ 'ls-remote': () => ({ ok: true, code: 0, out: 'x', err: '' }), 'merge-base': () => ({ ok: false, code: 128, out: '', err: '' }) }) });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.deepEqual(r.body.repos.map((x) => x.cause), ['cannot read sprint/demo of acme-api', 'cannot read sprint/demo of acme-web']);
  done(t.ctx);
});

test('setStatus Confirm: a branch behind the base moves forward with a lease push; a refused lease push fails', async () => {
  const behind = (over = {}) => goodGit({
    'ls-remote': () => ({ ok: true, code: 0, out: 'x', err: '' }),
    'merge-base': () => ({ ok: true, code: 0, out: '', err: '' }),
    'rev-parse': (p, args) => (args[1] === 'refs/remotes/origin/sprint/demo' ? { ok: true, out: 'old' + p, err: '' } : null),
    ...over,
  });
  let t = branchCtx({ git: behind() });
  let s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  let r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.deepEqual(r.body.repos.map((x) => x.result), ['exists', 'exists']);
  assert.deepEqual(t.calls.filter((c) => c.project === 'acme-api' && c.args[0] === 'push').map((c) => c.args),
    [['push', '--force-with-lease=refs/heads/sprint/demo:oldacme-api', 'origin', 'abc123acme-api:refs/heads/sprint/demo']]);
  done(t.ctx);
  t = branchCtx({ git: behind({ push: () => ({ ok: false, out: '', err: 'secret-path' }) }) });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(r.code, 409);
  assert.deepEqual(r.body.repos.map((x) => x.result + ': ' + x.cause), ['failed: the push of sprint/demo was refused', 'failed: the push of sprint/demo was refused']);
  done(t.ctx);
});

test('setStatus Confirm: a lost race onto a branch at a newer base tip never moves the branch backward', async () => {
  // the first ls-remote says missing; origin/<base> is at baseA; the create push is refused because another client
  // made sprint/demo at the newer base tip baseB, and a concurrent fetch moved origin/<base> to baseB too
  const seen = {};
  const head = {};
  const now = (p, ref) => (ref.endsWith('sprint/demo') ? 'baseB' : (head[p] || 'baseA'));
  const ancestor = (x, y) => x === y || (x === 'baseA' && y === 'baseB');
  const git = goodGit({
    'ls-remote': (p) => { seen[p] = (seen[p] || 0) + 1; return seen[p] === 1 ? null : { ok: true, code: 0, out: 'x', err: '' }; },
    'rev-parse': (p, args) => ({ ok: true, out: now(p, args[1]), err: '' }),
    push: (p, args) => {
      if (args[1] === '--force-with-lease=refs/heads/sprint/demo:') { head[p] = 'baseB'; return { ok: false, out: '', err: 'stale info' }; }
      return null;
    },
    // a ref name reads as its tip now, as git does
    'merge-base': (p, args) => {
      const id = (v) => (v.startsWith('refs/') ? now(p, v) : v);
      return { ok: true, code: ancestor(id(args[2]), id(args[3])) ? 0 : 1, out: '', err: '' };
    },
  });
  const t = branchCtx({ git });
  const s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  const r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.deepEqual(r.body.repos.map((x) => x.result), ['exists', 'exists']);
  assert.ok(!t.calls.some((c) => c.args[0] === 'push' && String(c.args[1]).startsWith('--force-with-lease=refs/heads/sprint/demo:baseB')),
    'no lease push moves sprint/demo from baseB back to baseA');
  done(t.ctx);
});

test('setStatus Confirm: a throw, no owner, no pipeline repo and a past deadline', async (tc) => {
  const logs = [];
  tc.mock.method(console, 'log', (...a) => { logs.push(a.join(' ')); });
  let t = branchCtx({ git: () => { throw new Error('secret-token-0000'); } });
  let s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  const r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(r.code, 500);
  assert.deepEqual(r.body, { error: 'cannot make the sprint branches: see the server log' });
  assert.ok(logs.some((l) => l.includes('the branch work failed')));
  assert.ok(!logs.some((l) => l.includes('secret-token-0000')));
  assert.ok(!JSON.stringify(r).includes('secret-token-0000'));
  assert.match(readFileSync(fileOf(t.ctx, 'demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
  done(t.ctx);
  t = branchCtx({ git: goodGit(), owner: false });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'demo', status: 'active' }), { code: 409, body: { error: 'not the owner (test)' } });
  done(t.ctx);
  t = branchCtx({ git: goodGit(), pipeline: false });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'demo', status: 'active' }), { code: 409, body: { error: 'the group has no pipeline repo' } });
  assert.deepEqual(t.calls, []);
  done(t.ctx);
  t = branchCtx({ git: goodGit() });
  s = sprintsRoutes(t.ctx);
  writeLong(t.ctx, 'late', 'proposed');
  const f = fileOf(t.ctx, 'late');
  writeFileSync(f, readFileSync(f, 'utf8').replace(at(1), at(-1)));
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'late', status: 'active' }), { code: 409, body: { error: 'the deadline has passed: edit it first' } });
  assert.deepEqual(t.calls, []);
  done(t.ctx);
});

test('setStatus Confirm: the owner, the times and the file are checked again after the git work', async () => {
  // the watcher lock moves to another dashboard during the push
  let owns = true;
  let t = branchCtx({ git: goodGit({ push: () => { owns = false; return null; } }), owner: () => owns, over: { holdsLock: () => true } });
  let s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'demo', status: 'active' }),
    { code: 409, body: { error: 'this dashboard no longer owns the conductors: Confirm again in the dashboard that owns them' } });
  assert.match(readFileSync(fileOf(t.ctx, 'demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
  assert.deepEqual(t.ctx.calls.events, []);
  done(t.ctx);
  // a pipeline repo joins the group during the push: it has no branch, so the sprint stays proposed; a Confirm again makes it
  let joined = false;
  t = branchCtx({ git: goodGit({ push: () => { joined = true; return null; } }), over: { holdsLock: () => true } });
  const two = t.ctx.allProjects;
  t.ctx.allProjects = () => [...two(), ...(joined ? [{ name: 'acme-docs', group: 'acme', hasPipeline: true, root: path.join(t.ctx.dir, 'repos', 'acme-docs') }] : [])];
  mkdirSync(path.join(t.ctx.dir, 'repos', 'acme-docs'), { recursive: true });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'demo', status: 'active' }),
    { code: 409, body: { error: 'the pipeline repos of the group changed: Confirm again' } });
  assert.match(readFileSync(fileOf(t.ctx, 'demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
  assert.deepEqual(t.ctx.calls.events, []);
  const joinedAgain = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(joinedAgain.code, 200);
  assert.deepEqual(joinedAgain.body.repos.map((x) => x.project), ['acme-api', 'acme-web', 'acme-docs']);
  done(t.ctx);
  // the clock passes the deadline, then a checkpoint time, during the push
  const realNow = Date.now;
  try {
    for (const [cps, jump, want] of [[[], 2, /^the deadline has passed: edit it first$/], [[at(0.5) + ' #41'], 0.75, /^checkpoint .* has passed: edit it first$/]]) {
      Date.now = realNow;
      t = branchCtx({ git: goodGit({ push: () => { Date.now = () => realNow() + jump * 24 * 3600 * 1000; return null; } }), over: { holdsLock: () => true } });
      s = sprintsRoutes(t.ctx);
      assert.equal(s.propose(proposeBody('demo', { checkpoints: cps })).code, 200);
      const r = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
      assert.equal(r.code, 409);
      assert.match(r.body.error, want);
      assert.match(readFileSync(fileOf(t.ctx, 'demo'), 'utf8'), /^- \*\*Status\*\*: proposed$/m);
      assert.deepEqual(t.ctx.calls.events, []);
      done(t.ctx);
    }
  } finally {
    Date.now = realNow;
  }
  // the file changes during the push (its size too): sprint changed; a second Confirm finds the branches and works
  const pushed = new Set();
  let edited = false;
  t = branchCtx({ git: goodGit({
    push: (p) => {
      pushed.add(p);
      if (!edited) { edited = true; const f = fileOf(t.ctx, 'demo'); writeFileSync(f, readFileSync(f, 'utf8') + '\nan edit\n'); }
      return null;
    },
    'ls-remote': (p) => (pushed.has(p) ? { ok: true, code: 0, out: 'x', err: '' } : null),
    'merge-base': () => ({ ok: true, code: 0, out: '', err: '' }),
  }), over: { holdsLock: () => true } });
  s = sprintsRoutes(t.ctx);
  assert.equal(s.propose(proposeBody('demo')).code, 200);
  assert.deepEqual(await s.setStatus({ group: 'acme', name: 'demo', status: 'active' }), { code: 409, body: { error: 'sprint changed, try again' } });
  assert.deepEqual(t.ctx.calls.events, []);
  const again = await s.setStatus({ group: 'acme', name: 'demo', status: 'active' });
  assert.equal(again.code, 200);
  assert.deepEqual(again.body.repos.map((x) => x.result), ['exists', 'exists']);
  done(t.ctx);
});

test('setStatus: Pause an active sprint, Resume it, End a paused one, each with its event; wrong moves give 409', async () => {
  const { ctx } = branchCtx({ git: goodGit(), over: { holdsLock: () => true } });
  const s = sprintsRoutes(ctx);
  const f = fileOf(ctx, 'lang-demo');
  const set = (status) => s.setStatus({ group: 'acme', name: 'lang-demo', status });
  assert.equal(s.propose(proposeBody('lang-demo')).code, 200);
  assert.equal((await set('paused')).code, 409, 'a proposed sprint cannot pause');
  assert.equal((await set('active')).code, 200);
  assert.deepEqual(await set('paused'), { code: 200, body: { ok: true, status: 'paused' } });
  assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: paused/);
  assert.deepEqual(s.active('acme', new Map()), [], 'a paused sprint is not active: it holds no run slot');
  assert.equal((await set('paused')).code, 409, 'a paused sprint cannot pause again');
  // a paused sprint keeps its tickets: notes, deadline and new tickets still work
  assert.equal(s.note({ group: 'acme', name: 'lang-demo', ref: '#41', text: 'waits for the pause' }).code, 200);
  assert.equal(s.deadline({ group: 'acme', name: 'lang-demo', deadline: at(2) }).code, 200);
  assert.equal(s.addTicket({ group: 'acme', name: 'lang-demo', ticket: '#42 Login' }).code, 200);
  assert.deepEqual(await set('active'), { code: 200, body: { ok: true, status: 'active' } });
  assert.equal(s.active('acme', new Map()).length, 1);
  assert.equal((await set('paused')).code, 200);
  assert.equal((await set('ended')).code, 200, 'a paused sprint can end');
  assert.equal((await set('active')).code, 409, 'an ended sprint cannot resume');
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
  assert.ok(live.every((x) => !('followUps' in x)), 'liveOnly reads no follow-ups');
  const all = s.state('acme', st);
  assert.ok(all.some((x) => x.name === 'old' && x.status === 'ended' && x.report), 'with no option the ended sprint stays, with its report');
  assert.ok(all.some((x) => x.name === 'gone' && x.status === 'missing' && Array.isArray(x.followUps) && !x.followUps.length));
  // the sprint event log of the group, and the event log of each of the two projects for the follow-ups
  assert.equal(reads, 3);
  done(ctx);
});

test('state: followUps of a sprint come from the event logs of the group projects; another sprint gets []', () => {
  const ctx = fakeCtx();
  const s = sprintsRoutes(ctx);
  writeSprint(ctx, 'lang-demo', 'active', ['#202 Language @acme-web']);
  writeSprint(ctx, 'other', 'proposed', ['#50 Other']);
  writeFileSync(ctx.eventsFile({ name: 'acme-web' }), [
    { at: '2026-12-14T09:00:00.000Z', project: 'acme-web', type: 'run-outcome', slug: 'lang', outcome: 'pr-open',
      tickets: [{ ref: 'example/acme-web#225', project: 'acme-web' }], origin: ['#202'], sprint: 'lang-demo' },
    { at: '2026-12-14T09:10:00.000Z', project: 'acme-web', type: 'run-outcome', slug: 'lang', outcome: 'pr-merged' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');
  // a project of another group: its follow-up with the bare origin #50 matches the ticket #50 of `other` by number,
  // so only the group filter keeps it out
  const all = ctx.allProjects;
  ctx.allProjects = () => [...all(), { name: 'beta-app', group: 'beta' }];
  writeFileSync(ctx.eventsFile({ name: 'beta-app' }), JSON.stringify({ at: '2026-12-14T09:20:00.000Z', project: 'beta-app',
    type: 'lead-reply', lead: 'lead', ok: true, tickets: [{ ref: 'example/beta-app#77', project: 'beta-app' }], origin: ['#50'] }) + '\n');
  const list = s.state('acme', []);
  assert.deepEqual(list.find((x) => x.name === 'lang-demo').followUps, [{ ref: 'example/acme-web#225',
    url: 'https://github.com/example/acme-web/issues/225', project: 'acme-web', origin: ['#202'], from: 'run lang',
    at: '2026-12-14T09:00:00.000Z', planned: false }]);
  assert.deepEqual(list.find((x) => x.name === 'other').followUps, [], 'a follow-up of another group never shows');
  done(ctx);
});

test('features/sprints/routes.mjs stays under 800 lines (apps/dashboard/AGENTS.md; the follow-up reader is its own module)', () => {
  assert.ok(SRC.split('\n').length < 800, String(SRC.split('\n').length));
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

test('tick: a lost watcher lock in the issue sync rejects the tick; another sync error gives one log line and the checkpoint step still runs', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const withGh = (gh) => {
    const ctx = fakeCtx({
      allProjects: () => [{ name: 'acme-api', group: 'acme', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/' }],
      prLists: { '/tmp/acme-api': { at: 1, error: '' } },
      gh,
    });
    writeSprint(ctx, 'live', 'active');
    const stateFile = path.join(ctx.LEDGER_DIR, 'acme', 'sprint-state.json');
    writeFileSync(stateFile, JSON.stringify({ gone: { reached: {}, missed: {} } }));
    return { ctx, stateFile };
  };
  const a = withGh(async () => { throw a.ctx.LOST_LOCK; });
  await assert.rejects(sprintsRoutes(a.ctx).tick('acme', [], new Map()), (e) => e === a.ctx.LOST_LOCK);
  assert.ok(JSON.parse(readFileSync(a.stateFile, 'utf8')).gone, 'no checkpoint step after a lost lock');
  assert.equal(log.mock.callCount(), 0);
  done(a.ctx);

  let err = 'boom';
  const b = withGh(async () => { if (err) throw new Error(err); return { ok: false, output: 'HTTP 502' }; });
  const bs = sprintsRoutes(b.ctx);
  await bs.tick('acme', [], new Map());
  assert.equal(JSON.parse(readFileSync(b.stateFile, 'utf8')).gone, undefined, 'the checkpoint step ran');
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), ['sprint issue acme: boom', 'sprint label acme: boom']);
  // F17: a lasting error logs once; a new text logs; a sync with no failure forgets the line, so the error logs again.
  // The line is kept per group: a sync of the group beta (no sprints, no failure) does not forget the line of acme.
  await bs.tick('beta', [], new Map());
  await bs.tick('acme', [], new Map());
  assert.equal(log.mock.calls.filter((c) => c.arguments[0] === 'sprint issue acme: boom').length, 1, 'the same error is not logged again');
  err = 'bang';
  await bs.tick('acme', [], new Map());
  err = '';
  await bs.tick('acme', [], new Map());
  // the failed search of that sync saved a wait time: drop the record, so the next sync reaches gh again
  rmSync(path.join(b.ctx.LEDGER_DIR, 'acme', 'sprint-issue.json'));
  err = 'bang';
  await bs.tick('acme', [], new Map());
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]).filter((l) => /^sprint issue acme: (boom|bang)$/.test(l)),
    ['sprint issue acme: boom', 'sprint issue acme: bang', 'sprint issue acme: bang']);
  done(b.ctx);
});

test('tick: a PO review step error gives one log line and the issue sync still runs; a lost lock in it rejects the tick', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  // the PO review step reads the group projects first, the issue sync second: `fail` makes only the first read throw
  let fail = null, ghCalls = 0;
  const ctx = fakeCtx({
    allProjects: () => [{ name: 'acme-api', group: 'acme', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/' }],
    prLists: { '/tmp/acme-api': { at: 1, error: '' } },
    gh: async () => { ghCalls++; return { ok: false, output: 'HTTP 502' }; },
    groupProjects: (g, list) => { const e = fail; fail = null; if (e) throw e; return list.filter((p) => p.group === g); },
  });
  writeSprint(ctx, 'live', 'active');
  const s = sprintsRoutes(ctx);
  fail = new Error('review boom');
  await s.tick('acme', [], new Map());
  assert.ok(ghCalls > 0, 'the issue sync ran after the failed PO review step');
  fail = new Error('review boom');
  await s.tick('acme', [], new Map());
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]).filter((l) => l.startsWith('po review ')), ['po review acme: review boom']);
  fail = ctx.LOST_LOCK;
  await assert.rejects(s.tick('acme', [], new Map()), (e) => e === ctx.LOST_LOCK);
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

/** Writes the five sprints of the longSprints() cases: demo, quick (short), old (ended), wait (paused), bad (an error). */
const writeFive = (ctx) => {
  writeLong(ctx, 'demo', 'active');
  writeLong(ctx, 'quick', 'active', 'short');
  writeLong(ctx, 'old', 'ended');
  writeLong(ctx, 'wait', 'paused');
  const bad = sprintText({ name: 'bad', goal: 'Demo', deadline: at(1), tickets: ['#41 Language @nobody'], priority: 1, kind: 'long' });
  writeFileSync(path.join(sprintsOf(ctx), 'bad.md'), bad.replace('- **Status**: proposed', '- **Status**: active'));
};

test('longSprints: the long sprints that are not ended, by name, with the branch and active', () => {
  let stats = 0;
  const ctx = fakeCtx();
  ctx.ledgerNow = () => ({ LEDGER_DIR: ctx.dir, CONDUCTOR_IO: { ...IO, stat: (f) => { stats++; return IO.stat(f); } } });
  writeFive(ctx);
  const s = sprintsRoutes(ctx);
  const want = [
    { name: 'bad', branch: 'sprint/bad', active: false },
    { name: 'demo', branch: 'sprint/demo', active: true },
    { name: 'wait', branch: 'sprint/wait', active: false },
  ];
  assert.deepEqual(s.longSprints('acme'), want);
  const cache = new Map();
  stats = 0;
  assert.deepEqual(s.longSprints('acme', cache), want);
  const first = stats;
  assert.ok(first > 0);
  assert.deepEqual(s.longSprints('acme', cache), want);
  assert.equal(stats, first, 'a second call in the same tick reads no file');
  done(ctx);
});

test('sprintGone: true only for an ended sprint or for no file and no .note-old', () => {
  const ctx = fakeCtx();
  writeFive(ctx);
  const s = sprintsRoutes(ctx);
  assert.equal(s.sprintGone('acme', 'old'), true);
  for (const n of ['demo', 'wait', 'bad']) assert.equal(s.sprintGone('acme', n), false, n);
  assert.equal(s.sprintGone('acme', 'nofile'), true);
  const noteOnly = sprintText({ name: 'moving', goal: 'Demo', deadline: at(1), tickets: ['#41 Language'], priority: 1, kind: 'long' });
  writeFileSync(path.join(sprintsOf(ctx), 'moving.md.note-old'), noteOnly);
  assert.equal(s.sprintGone('acme', 'moving'), false);
  writeFileSync(path.join(sprintsOf(ctx), 'big.md'), 'x'.repeat(64 * 1024 + 1));
  assert.equal(s.sprintGone('acme', 'big'), false);
  done(ctx);
});

test('merge: the refusals, in order, with no git call and no child process', () => {
  const { ctx, calls } = branchCtx();
  const s = sprintsRoutes(ctx);
  assert.deepEqual(s.merge({ group: 'nope', name: 'demo' }), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(s.merge({ group: 'acme', name: '../x' }), { code: 400, body: { error: 'bad name' } });
  assert.deepEqual(s.merge({ group: 'ACME', name: 'demo' }), { code: 404, body: { error: 'sprint not found' } });
  writeLong(ctx, 'quick', 'active', 'short');
  assert.deepEqual(s.merge({ group: 'acme', name: 'quick' }), { code: 409, body: { error: 'sprint quick runs on the base branch: only a sprint with a branch has one to merge' } });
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
