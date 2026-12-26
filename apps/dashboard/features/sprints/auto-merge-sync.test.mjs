// Unit tests of apps/dashboard/features/sprints/auto-merge-sync.mjs, the server part of the merge setting of a sprint,
// with a stub ctx (gh records each call and answers from the fake PRs; fence() throws LOST_LOCK when a flag is set), a
// fake clock and no server.
//
//   node --test apps/dashboard/features/sprints/auto-merge-sync.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { autoMergeSync, BROKEN, SAVE_FAILED, READ_MAX } from './auto-merge-sync.mjs';
import { RETRY_MS } from './po-review.mjs';

const G = 'acme', S = 'try-out', REPO = 'example/acme-api', KEY = REPO + '#7', RECHECK = 60000;
const HEAD = 'a'.repeat(40), OTHER = 'b'.repeat(40);
const dirs = [];
const realNow = Date.now;
let clock = null;
Date.now = () => (clock == null ? realNow() : clock);
afterEach(() => { clock = null; while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

const prUrl = (n) => 'https://github.com/' + REPO + '/pull/' + n;
const CHECK = { __typename: 'CheckRun', name: 'test', workflowName: 'CI', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-24T08:00:00Z' };
/** Gives the GitHub answer of the PR `n` of the plan `w<n>`: a good draft into `sprint/try-out`. */
const prOf = (n, over = {}) => ({ number: n, url: prUrl(n), title: 'Add part ' + n, body: '## Summary\n\nText.\n\n## Needs you\n\nNone\n', state: 'OPEN',
  isDraft: true, isCrossRepository: false, baseRefName: 'sprint/' + S, headRefName: 'auto/w' + n, headRefOid: HEAD, mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN', reviewDecision: '', statusCheckRollup: [CHECK], ...over });
const REPORT = '# Run\n\n## Timeline\n\n- 2026-12-24 08:00:00 — finish part 4: done (checks passed)\n';
const PLAN = '# Plan\n\nText.\n';
const sprint = (over = {}) => ({ name: S, sprint: { status: 'active', errors: [], kind: 'long', ...over } });

/**
 * Makes a stub ctx and the merge part of a throwaway group folder with the open PRs `ns`, one plan `w<n>` for each, and
 * the setting on (`on: false` leaves it off). `hook(kind, count, a)` runs after an answer of gh was built and before
 * the caller gets it: a change there is a change on GitHub or in the dashboard during that call. `answers` replaces an
 * answer by kind (view, author, ready, merge).
 */
const setup = ({ ns = [7], on = true, answers = {}, hook = () => {} } = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'auto-merge-'));
  dirs.push(dir);
  clock = realNow() + 3600000;
  const api = { name: 'acme-api', root: path.join(dir, 'repo'), group: G, hasPipeline: true, issuesUrl: 'https://github.com/' + REPO + '/issues/' };
  for (const [k, sub] of [['autoRunsDir', 'runs'], ['plansDir', 'plans'], ['doneDir', 'done']]) { api[k] = path.join(dir, sub); mkdirSync(api[k]); }
  for (const n of ns) { writeFileSync(path.join(api.autoRunsDir, 'w' + n + '.md'), REPORT); writeFileSync(path.join(api.doneDir, 'w' + n + '.md'), PLAN); }
  const calls = [], events = [], notes = [], seen = {}, a = {};
  const kindOf = (x) => (x[1] === 'view' ? 'view' : x[1] === 'ready' ? 'ready' : x.includes('POST') ? 'merge' : 'author');
  const prs = Object.fromEntries(ns.map((n) => [n, prOf(n)]));
  const defaults = {
    view: (x) => ({ ok: true, out: JSON.stringify(prs[x[2]]) }),
    author: () => ({ ok: true, out: 'OWNER\n' }),
    ready: (x) => { prs[x[2]].isDraft = false; return { ok: true, out: '' }; },
    merge: () => ({ ok: true, out: '{"sha":"' + OTHER + '"}' }),
  };
  const ctx = {
    lost: false, held: true, pause: null, busy: false, locked: false, locks: 0, stack: null, sprints: [sprint()], gone: [], base: 'main', refreshed: 0, muted: false,
    questions: [], tickets: [], questionLists: {}, fresh: {}, QUESTION_KEEP_MS: 1000, QUESTION_TICKETS_MAX: 30,
    prLists: { [api.root]: { at: 1, error: '', byBranch: {} } },
    LOST_LOCK: new Error('the watcher lock is lost'),
    holdsLock: () => ctx.held,
    fence() { if (ctx.lost) throw ctx.LOST_LOCK; },
    allProjects: () => [api],
    groupProjects: (g, st) => st,
    groupChatProj: (g) => (g === G ? 'chat-' + g : null),
    pipelineBase: () => ctx.base,
    addEvents: (proj, evs) => events.push(...evs.map((e) => ({ proj, ...e }))),
    canNotify: () => true, mutedNow: () => ctx.muted,
    notifyMac: (proj, parts, query) => notes.push({ proj: proj && proj.name, parts, query }),
    launchNow: () => ({ pause: { reason: () => ctx.pause } }),
    prNow: () => ({ stackHold: async () => ctx.stack }),
    prUpdateNow: () => ({ holdPrLock: () => (ctx.locked ? null : (ctx.locks++, () => ctx.locks--)), prUpdateBusy: async () => ctx.busy }),
    ownerQuestions: (t) => (t.includes('ASK OWNER') ? ['q'] : []), poQuestions: (t) => (t.includes('ASK PO') ? ['q'] : []),
    questionsState: () => ({ items: ctx.questions }),
    ticketsToRead: () => ctx.tickets,
    refreshQuestions: async (proj, t) => { ctx.questionLists[t.key] = { at: Date.now(), error: '', ...ctx.fresh }; ctx.onQuestions?.(); },
    refreshPrList: async () => { ctx.refreshed++; },
    ghProblem: (s) => String(s).split('\n')[0],
    gh: async (proj, args, input) => {
      const kind = kindOf(args);
      calls.push({ kind, args, input: input === undefined ? null : JSON.parse(input) });
      seen[kind] = (seen[kind] || 0) + 1;
      const r = (answers[kind] || defaults[kind])(args, seen[kind], a);
      hook(kind, seen[kind], a);
      return r;
    },
  };
  const make = () => autoMergeSync(ctx, { dir: () => dir, load: () => ctx.sprints, gone: (g, n) => ctx.gone.includes(n), recheckMs: RECHECK });
  const settingFile = (n = S) => path.join(dir, 'auto-merge', n + '.json');
  const setOn = (n = S, text = '{"at":"2026-12-24T08:00:00.000Z"}') => { mkdirSync(path.dirname(settingFile(n)), { recursive: true }); writeFileSync(settingFile(n), text); };
  if (on) setOn();
  const state = () => [{ ...api, plans: ns.map((n) => ({ slug: 'w' + n, sprint: S, live: false, run: { status: 'PR OPEN — ' + prUrl(n), finishDone: true },
    pr: { number: n, state: 'OPEN', url: prUrl(n) } })) }];
  const recFile = path.join(dir, 'auto-merge-prs.json');
  Object.assign(a, { dir, api, ctx, prs, calls, events, notes, make, sync: make(), setOn, settingFile, recFile, state,
    recs: () => JSON.parse(readFileSync(recFile, 'utf8')), rec: (k = KEY) => a.recs().prs[k],
    step: (st = state()) => a.sync.step(G, st, ctx.sprints), later: (ms = RECHECK) => { clock += ms; },
    of: (k) => calls.filter((c) => c.kind === k), merges: () => events.filter((e) => e.result === 'merged' || e.result === 'failed'),
    post: (b, headers = { origin: 'http://127.0.0.1:4899' }) => a.sync.set({ headers }, { group: G, name: S, on: true, ...b }) });
  return a;
};
/** Checks that no write went to GitHub. */
const noWrite = (a, label) => { assert.equal(a.of('ready').length, 0, label); assert.equal(a.of('merge').length, 0, label); };
/** Makes the PRs ready, so a step goes to the merge. */
const readyPrs = (a) => { for (const p of Object.values(a.prs)) p.isDraft = false; return a; };

// ---------- the setting and the route ----------

test('no setting file, or a broken one: no gh call', async () => {
  const a = setup({ on: false });
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(existsSync(a.recFile), false);
  for (const text of ['nope', '', '[]', 'null']) {
    a.setOn(S, text);
    assert.equal(a.sync.isOn(G, S), false, text);
    await a.step();
  }
  assert.equal(a.calls.length, 0);
});

test('the route: on and off, and each refusal', () => {
  const a = setup({ on: false });
  assert.deepEqual(a.post({}), { code: 200, body: { ok: true, on: true } });
  assert.equal(a.sync.isOn(G, S), true);
  assert.deepEqual(a.post({ on: false }), { code: 200, body: { ok: true, on: false } });
  assert.equal(existsSync(a.settingFile()), false);
  assert.equal(a.post({ on: false }).code, 200);
  assert.equal(a.post({}, {}).code, 403);
  assert.equal(a.sync.isOn(G, S), false);
  assert.equal(a.post({ group: 'other' }).code, 400);
  assert.equal(a.post({ name: '../x' }).code, 400);
  assert.equal(a.post({ on: 'true' }).code, 400);
  assert.equal(a.post({ on: undefined }).code, 400);
  assert.equal(a.post({ name: 'no-such' }).code, 404);
  for (const status of ['proposed', 'merging', 'ended', null]) {
    a.ctx.sprints = [sprint({ status })];
    assert.equal(a.post({}).code, 409, String(status));
  }
  a.ctx.sprints = [sprint({ errors: ['bad line'] })];
  assert.match(a.post({}).body.error, /has errors: bad line/);
  a.ctx.sprints = [sprint({ status: 'paused' })];
  assert.equal(a.post({}).code, 200);
  a.ctx.sprints = [sprint({ status: 'ended' })];
  assert.equal(a.post({ on: false }).code, 200);
  assert.equal(a.sync.isOn(G, S), false);
});

test('one project: only its PRs merge, the other project stays off, and the events name it', async () => {
  const a = setup({ on: false });
  readyPrs(a);
  const web = { ...a.api, name: 'acme-web', root: a.api.root + '-web' };
  a.ctx.allProjects = () => [a.api, web];
  a.ctx.prLists[web.root] = { at: 1, error: '', byBranch: {} };
  assert.equal(a.post({ project: 'no-such' }).code, 400);
  assert.equal(a.post({ project: 'acme-web' }).code, 200);
  assert.deepEqual([a.sync.isOn(G, S), a.sync.isOn(G, S, 'acme-web'), a.sync.isOn(G, S, 'acme-api')], [true, true, false]);
  assert.deepEqual(a.sync.viewOf(G, sprint()).projects, [{ name: 'acme-api', on: false }, { name: 'acme-web', on: true }]);
  await a.step();
  assert.equal(a.calls.length, 0, 'the PR of acme-api is not read');
  assert.deepEqual(a.events, [{ proj: 'chat-acme', type: 'sprint-auto-merge', sprint: S, result: 'on', projects: 'acme-web' }]);
  a.post({ project: 'acme-api' });
  await a.step();
  assert.equal(a.of('merge').length, 1);
  a.post({ project: 'acme-api', on: false });
  assert.deepEqual(a.sync.viewOf(G, sprint()).waiting, [], 'a project that is off shows no waiting PR');
  a.post({ project: 'acme-web', on: false });
  assert.equal(existsSync(a.settingFile()), false, 'the last project removes the file');
  // a file with no project list means all projects: switching one off keeps the others
  a.setOn();
  a.post({ project: 'acme-api', on: false });
  assert.deepEqual(JSON.parse(readFileSync(a.settingFile(), 'utf8')).projects, ['acme-web']);
});

test('the route refuses a sprint that runs on the base branch', () => {
  const a = setup({ on: false });
  const text = 'sprint try-out runs on the base branch: the dashboard never merges into the base branch';
  a.ctx.sprints = [sprint({ kind: 'base' })];
  assert.deepEqual(a.post({}), { code: 409, body: { error: text } });
  a.ctx.sprints = [sprint()];
  a.ctx.base = 'sprint/' + S;
  assert.deepEqual(a.post({}), { code: 409, body: { error: text } });
  assert.equal(a.sync.isOn(G, S), false);
});

test('the route works with no watcher lock, and a failed write gives the fixed text', () => {
  const a = setup({ on: false });
  a.ctx.lost = true;
  assert.equal(a.post({}).code, 200);
  assert.equal(a.events.length + a.notes.length, 0);
  const b = setup({ on: false });
  writeFileSync(path.join(b.dir, 'auto-merge'), 'a file, not a folder');
  assert.deepEqual(b.post({}), { code: 500, body: { error: SAVE_FAILED } });
});

test('a changed setting gives one event and one notification, also after a restart', async () => {
  const a = setup();
  await a.step(null);
  await a.step(null);
  a.sync = a.make();
  await a.step(null);
  assert.deepEqual(a.events, [{ proj: 'chat-acme', type: 'sprint-auto-merge', sprint: S, result: 'on' }]);
  assert.equal(a.notes.length, 1);
  assert.equal(a.notes[0].proj, 'acme-api');
  assert.equal(a.notes[0].query, '?checklist=acme&sprint=try-out');
  a.post({ on: false });
  a.ctx.muted = true;
  await a.step(null);
  await a.step(null);
  assert.deepEqual(a.events.map((e) => e.result), ['on', 'off']);
  assert.equal(a.notes[1].proj, undefined, 'every project is muted: notifyMac() gets no project');
  assert.equal(a.calls.length, 0);
});

test('the setting of a sprint that is over is removed, also with a null state', async () => {
  const a = setup();
  a.ctx.gone = [S];
  await a.step(null);
  assert.equal(existsSync(a.settingFile()), false);
  assert.equal(a.calls.length, 0);
});

test('drop() of a missing setting is fine, any other failure throws', () => {
  const a = setup({ on: false });
  a.sync.drop(G, S);
  mkdirSync(a.settingFile(), { recursive: true });
  assert.throws(() => a.sync.drop(G, S));
  assert.throws(() => a.sync.drop(G, '../x'), /bad sprint name/);
});

// ---------- ready, then merge ----------

test('a good draft: the first call only marks it ready, a later call merges the checked commit into the sprint branch', async () => {
  const a = setup();
  await a.step();
  assert.deepEqual(a.calls.map((c) => c.kind), ['view', 'author', 'ready']);
  assert.deepEqual(a.of('ready')[0].args, ['pr', 'ready', '7']);
  assert.equal(a.ctx.refreshed, 1);
  assert.deepEqual(a.sync.viewOf(G, sprint()).waiting, [{ pull: KEY, url: prUrl(7), reason: 'marked ready, checked again before the merge', done: true }]);
  await a.step();
  assert.equal(a.calls.length, 3, 'no read before recheckMs');
  a.later();
  await a.step();
  assert.equal(a.of('ready').length, 1);
  assert.equal(a.of('merge').length, 1);
  assert.deepEqual(a.of('merge')[0].args, ['api', '-X', 'POST', 'repos/' + REPO + '/merges', '--input', '-']);
  assert.deepEqual(a.of('merge')[0].input, { base: 'sprint/try-out', head: HEAD, commit_message: 'Merge pull request #7 from auto/w7\n\nAdd part 7' });
  assert.deepEqual(a.merges(), [{ proj: 'chat-acme', type: 'sprint-auto-merge', sprint: S, pull: KEY, result: 'merged' }]);
  assert.equal(a.ctx.locks, 0, 'the PR lock is free again');
  // GitHub has not closed the PR yet: no second merge
  a.later(RETRY_MS);
  await a.step();
  assert.equal(a.of('merge').length, 1);
  assert.equal(a.rec().reason, 'merged, GitHub has not closed the PR yet');
  assert.ok(!JSON.stringify(a.calls).includes('--admin'));
  assert.ok(!a.calls.some((c) => c.args[0] === 'pr' && c.args[1] === 'merge'));
});

test('no merge when the PR changes between the two reads', async () => {
  const cases = {
    'a new commit came: the checks start again': (p) => { p.headRefOid = OTHER; },
    'its base is main, not sprint/try-out': (p) => { p.baseRefName = 'main'; },
    'failed checks: test': (p) => { p.statusCheckRollup = [{ ...CHECK, conclusion: 'FAILURE' }]; },
    '1 box in the PR has no tick': (p) => { p.body = '- [ ] a choice\n\n' + p.body; },
    'it is a draft again: mark it ready or merge it yourself': (p) => { p.isDraft = true; },
  };
  for (const [reason, change] of Object.entries(cases)) {
    const a = readyPrs(setup({ hook: (k, n, x) => { if (k === 'view' && n === 1) change(x.prs[7]); } }));
    await a.step();
    assert.equal(a.of('view').length, 2, reason);
    noWrite(a, reason);
    assert.equal(a.rec().reason, reason);
  }
});

/** Each change of the dashboard state that must stop a write that was about to go out. */
const STOPS = {
  'setting off': (a) => a.post({ on: false }),
  'sprint paused': (a) => { a.ctx.sprints = [sprint({ status: 'paused' })]; },
  'sprint ended': (a) => { a.ctx.sprints = [sprint({ status: 'ended' })]; },
  'sprint file error': (a) => { a.ctx.sprints = [sprint({ errors: ['bad line'] })]; },
  'pause all': (a) => { a.ctx.pause = 'paused by the owner'; },
  'lost lock': (a) => { a.ctx.lost = true; },
};
test('no merge when the owner stops it during the second read', async () => {
  for (const [label, stop] of Object.entries(STOPS)) {
    const a = readyPrs(setup({ hook: (k, n, x) => { if (k === 'view' && n === 2) stop(x); } }));
    if (label === 'lost lock') await assert.rejects(a.step(), (e) => e === a.ctx.LOST_LOCK);
    else await a.step();
    assert.equal(a.of('view').length, 2, label);
    noWrite(a, label);
    assert.equal(a.ctx.locks, 0, label);
  }
});

test('no "pr ready" when the owner stops it during the read of a draft', async () => {
  for (const [label, stop] of Object.entries(STOPS)) {
    const a = setup({ hook: (k, n, x) => { if (k === 'view') stop(x); } });
    if (label === 'lost lock') await assert.rejects(a.step(), (e) => e === a.ctx.LOST_LOCK);
    else await a.step();
    assert.equal(a.of('view').length, 1, label);
    noWrite(a, label);
  }
});

test('a PR that moves to main after the second read: the call still names the sprint branch', async () => {
  const a = readyPrs(setup({ hook: (k, n, x) => { if (k === 'view' && n === 2) x.prs[7].baseRefName = 'main'; } }));
  await a.step();
  assert.equal(a.of('merge')[0].input.base, 'sprint/try-out');
});

// ---------- the holds ----------

test('a new question holds the merge, and so does a failed fresh ticket read', async () => {
  const ticket = { key: REPO + '#41', slugs: ['w7'] };
  const ask = { project: 'acme-api', plan: 'w7', state: 'open', url: 'https://github.com/example/acme-api/issues/50' };
  const cases = { 'a PO question is open': (c) => { c.onQuestions = () => { c.questions = [ask]; }; },
    ['cannot read the questions of ticket ' + ticket.key]: (c) => { c.fresh = { error: 'HTTP 502' }; } };
  for (const [reason, change] of Object.entries(cases)) {
    const a = readyPrs(setup());
    a.ctx.tickets = [ticket];
    a.ctx.questionLists[ticket.key] = { at: Date.now(), error: '' };
    change(a.ctx);
    await a.step();
    assert.equal(a.of('view').length, 1, reason);
    noWrite(a, reason);
    assert.equal(a.rec().reason, reason);
  }
  const good = readyPrs(setup());
  good.ctx.tickets = [ticket];
  good.ctx.questionLists[ticket.key] = { at: Date.now(), error: '' };
  await good.step();
  assert.equal(good.of('merge').length, 1);
});

test('the author needs write access, and a failed author read holds', async () => {
  const cases = [[{ ok: true, out: 'CONTRIBUTOR\n' }, 'the PR author has no write access: merge it yourself'], [{ ok: true, out: 'NONE' }, 'the PR author has no write access: merge it yourself'],
    [{ ok: false, output: 'HTTP 502' }, 'cannot read the author of the PR']];
  for (const [answer, reason] of cases) for (const draft of [true, false]) {
    const a = setup({ answers: { author: () => answer } });
    a.prs[7].isDraft = draft;
    await a.step();
    noWrite(a, reason);
    assert.equal(a.rec().reason, reason);
  }
});

test('a stacked PR waits for its parent', async () => {
  const a = readyPrs(setup());
  a.ctx.stack = 'PR #7 is stacked on PR #6, which is not merged.';
  await a.step();
  noWrite(a);
  assert.equal(a.rec().reason, a.ctx.stack);
});

test('local files hold with no gh call', async () => {
  const cases = {
    'the run report cannot be read': (a) => rmSync(path.join(a.api.autoRunsDir, 'w7.md')),
    'the plan cannot be read': (a) => rmSync(path.join(a.api.doneDir, 'w7.md')),
    'the finish step of the run is not done': (a) => writeFileSync(path.join(a.api.autoRunsDir, 'w7.md'), '# Run\n\n## Timeline\n'),
    'the plan has an open question for the owner': (a) => writeFileSync(path.join(a.api.plansDir, 'w7.md'), 'ASK OWNER'),
  };
  for (const [reason, change] of Object.entries(cases)) {
    const a = setup();
    change(a);
    await a.step();
    assert.equal(a.calls.length, 0, reason);
    assert.equal(a.rec().reason, reason);
  }
});

test('a draft that the owner put back is not marked ready again', async () => {
  const a = setup();
  await a.step();
  a.prs[7].isDraft = true;
  a.later();
  await a.step();
  a.later();
  await a.step();
  assert.equal(a.of('ready').length, 1);
  assert.equal(a.of('merge').length, 0);
  assert.equal(a.rec().reason, 'it is a draft again: mark it ready or merge it yourself');
  a.prs[7].isDraft = false;
  a.later();
  await a.step();
  assert.equal(a.of('merge').length, 1, 'the owner marked it ready');
});

test('a failed or lost "pr ready" answer is never repeated', async () => {
  const a = setup({ answers: { ready: () => ({ ok: false, output: 'timeout' }) } });
  await a.step();
  a.later();
  await a.step();
  assert.equal(a.of('ready').length, 1);
  assert.equal(a.rec().reason, 'could not mark it ready: mark it ready yourself');
  // another hold in between does not hide the failed call
  a.prs[7].statusCheckRollup = [{ ...CHECK, status: 'IN_PROGRESS', conclusion: '' }];
  a.later();
  await a.step();
  assert.equal(a.rec().reason, 'a check runs');
  a.prs[7].statusCheckRollup = [CHECK];
  a.later();
  await a.step();
  assert.equal(a.rec().reason, 'could not mark it ready: mark it ready yourself');
  assert.equal(a.of('ready').length, 1);
  // the call never came back (the server stopped)
  const b = setup({ answers: { ready: () => { throw new Error('stopped'); } } });
  await assert.rejects(b.step(), /stopped/);
  b.sync = b.make();
  b.later();
  await b.step();
  assert.equal(b.of('ready').length, 1);
});

test('a failed or old PR list removes no record; a merged PR loses its record', async () => {
  const a = setup();
  await a.step();
  const list = a.ctx.prLists[a.api.root];
  list.error = 'HTTP 502';
  list.byBranch = { 'auto/w7': { number: 7, state: 'MERGED' } };
  a.later();
  await a.step();
  assert.ok(a.rec().readied);
  list.error = '';
  list.byBranch = {};
  await a.step([{ ...a.state()[0], plans: [] }]);
  assert.ok(a.rec().readied, 'a PR that is not in the list keeps its record');
  list.byBranch = { 'auto/w7': { number: 7, state: 'MERGED' } };
  await a.step();
  assert.equal(a.rec(), undefined);
  assert.equal(a.of('merge').length, 0);
});

test('a PR that the owner closed and opened again as a draft is not marked ready a second time', async () => {
  const a = setup();
  await a.step();
  const list = a.ctx.prLists[a.api.root];
  a.prs[7].isDraft = true;
  a.later();
  await a.step();
  assert.ok(a.rec().reason);
  list.byBranch = { 'auto/w7': { number: 7, state: 'CLOSED' } };
  await a.step();
  assert.equal(a.rec().reason, null, 'a closed PR shows no reason');
  list.byBranch = { 'auto/w7': { number: 7, state: 'OPEN' } };
  a.later();
  await a.step();
  assert.equal(a.of('ready').length, 1);
  assert.equal(a.rec().reason, 'it is a draft again: mark it ready or merge it yourself');
});

test('no write when a read fails, the PR is a fork, or the dashboard may not act', async () => {
  const cases = {
    'failed read': [{ answers: { view: () => ({ ok: false, output: 'HTTP 502' }) } }, () => {}, 'cannot read the PR'],
    'bad answer': [{ answers: { view: () => ({ ok: true, out: '{}' }) } }, () => {}, 'cannot read the PR'],
    fork: [{}, (a) => { a.prs[7].isCrossRepository = true; }, 'the PR comes from a fork'],
    'main as base': [{}, (a) => { a.prs[7].baseRefName = 'main'; }, 'its base is main, not sprint/try-out'],
    busy: [{}, (a) => { a.ctx.busy = true; }, 'work on this plan runs'],
    'held PR lock': [{}, (a) => { a.ctx.locked = true; }, undefined],
    'pause all': [{}, (a) => { a.ctx.pause = 'paused'; }, undefined],
    'no watcher lock': [{}, (a) => { a.ctx.held = false; }, null],
    'broken record file': [{}, (a) => writeFileSync(a.recFile, '{"prs":[]}'), null],
  };
  for (const [label, [options, change, reason]] of Object.entries(cases)) for (const draft of [true, false]) {
    const a = setup(options);
    a.prs[7].isDraft = draft;
    change(a);
    await a.step();
    noWrite(a, label);
    if (reason !== null) assert.equal(a.rec()?.reason, reason, label);
    assert.equal(a.ctx.locks, 0, label);
  }
});

test('a failed read waits RETRY_MS', async () => {
  const a = setup({ answers: { view: () => ({ ok: false, output: 'HTTP 502' }) } });
  await a.step();
  a.later();
  await a.step();
  assert.equal(a.of('view').length, 1);
  a.later(RETRY_MS);
  await a.step();
  assert.equal(a.of('view').length, 2);
});

// ---------- more than one PR ----------

test('two ready PRs of one repo: one merge per call, in the saved merge order', async () => {
  const a = readyPrs(setup({ ns: [7, 8] }));
  writeFileSync(path.join(a.dir, 'merge-order.json'), JSON.stringify({ prs: [{ project: 'acme-api', pr: 8 }, { project: 'acme-api', pr: 7 }] }));
  await a.step();
  assert.deepEqual(a.of('merge').map((c) => c.input.commit_message.split('\n')[0]), ['Merge pull request #8 from auto/w8']);
  assert.equal(a.rec().reason, 'acme-api#8 comes first in the merge order');
  a.ctx.prLists[a.api.root].byBranch = { 'auto/w8': { number: 8, state: 'MERGED' } };
  a.later();
  await a.step();
  assert.match(a.of('merge')[1].input.commit_message, /^Merge pull request #7 /);
  // with no saved order: the PR number, and still one merge per call
  const b = readyPrs(setup({ ns: [8, 7] }));
  await b.step();
  assert.equal(b.of('merge').length, 1);
  assert.match(b.of('merge')[0].input.commit_message, /^Merge pull request #7 /);
});

test('an open earlier PR of the order holds the later one, also when it is not of this sprint', async () => {
  const a = readyPrs(setup());
  writeFileSync(path.join(a.dir, 'merge-order.json'), JSON.stringify({ prs: [{ project: 'acme-api', pr: 3 }, { project: 'acme-api', pr: 7 }] }));
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(a.rec().reason, 'acme-api#3 comes first in the merge order');
});

test('a merge order that cannot be read holds every PR', async () => {
  const bad = { 'no JSON': 'nope', empty: '', 'old shape': '["acme-api#7"]', 'null': 'null', 'bad entry': JSON.stringify({ prs: [{ project: 'acme-api', pr: 'x' }, { project: 'acme-api', pr: 7 }] }) };
  for (const [label, text] of [...Object.entries(bad), ['a folder', null]]) {
    const a = readyPrs(setup()), file = path.join(a.dir, 'merge-order.json');
    if (text === null) mkdirSync(file); else writeFileSync(file, text);
    await a.step();
    assert.equal(a.calls.length, 0, label);
    assert.equal(a.rec().reason, 'the merge order cannot be read', label);
    rmSync(file, { recursive: true });
    await a.step();
    assert.equal(a.of('merge').length, 1, label + ': no file is no order');
  }
});

test('the PR of the sprint branch to main is never read or merged, also when a plan row holds it', async () => {
  const a = readyPrs(setup());
  Object.assign(a.prs, { 20: prOf(20, { isDraft: false, headRefName: 'sprint/' + S, baseRefName: 'main' }) });
  a.ctx.prLists[a.api.root].byBranch = { ['sprint/' + S]: { number: 20, state: 'OPEN' } };
  await a.step();
  assert.deepEqual(a.of('view').map((c) => c.args[2]), ['7', '7'], 'only the PR of the plan is read');
  assert.deepEqual(a.of('merge').map((c) => c.input.base), ['sprint/try-out']);
  // a plan row that names the PR by mistake: its read shows the base main, so nothing is written
  const b = setup();
  b.prs[7] = prOf(7, { isDraft: false, headRefName: 'sprint/' + S, baseRefName: 'main' });
  await b.step();
  noWrite(b);
});

test('one call reads at most READ_MAX PRs, and the next call goes on with the others', async () => {
  const a = setup({ ns: [1, 2, 3, 4, 5] });
  await a.step();
  assert.equal(a.of('view').length, READ_MAX);
  await a.step();
  assert.deepEqual(a.of('view').map((c) => c.args[2]), ['1', '2', '3', '4', '5']);
});

test('READ_MAX held PRs that are due again do not keep a later ready PR from its read', async () => {
  const a = readyPrs(setup({ ns: [1, 2, 3, 4] }));
  for (const n of [1, 2, 3]) a.prs[n].body = '- [ ] a choice\n\n' + a.prs[n].body;
  await a.step();
  assert.deepEqual(a.of('view').map((c) => c.args[2]), ['1', '2', '3']);
  a.later();
  await a.step();
  assert.equal(a.of('view')[READ_MAX].args[2], '4', 'the PR with no read yet comes first');
  assert.equal(a.of('merge').length, 1);
  assert.match(a.of('merge')[0].input.commit_message, /^Merge pull request #4 /);
});

test('a fast run needs no finish step, a run that left the fast lane needs it', async () => {
  const run = (line) => '# Run\n\n- **Lane**: fast\n\n## Timeline\n\n- 08:00:00 — ' + line + '\n';
  const a = readyPrs(setup());
  writeFileSync(path.join(a.api.autoRunsDir, 'w7.md'), run('preflight passed'));
  await a.step();
  assert.equal(a.of('merge').length, 1);
  const b = readyPrs(setup());
  writeFileSync(path.join(b.api.autoRunsDir, 'w7.md'), run('lane: fast → full (too many files)'));
  await b.step();
  assert.equal(b.calls.length, 0);
  assert.equal(b.rec().reason, 'the finish step of the run is not done');
});

// ---------- a failed merge ----------

test('a failed merge gives one event per text and waits RETRY_MS', async () => {
  const a = readyPrs(setup({ answers: { merge: () => ({ ok: false, output: 'HTTP 409: Merge conflict' }) } }));
  await a.step();
  a.later();
  await a.step();
  assert.equal(a.of('merge').length, 1);
  a.later(RETRY_MS);
  await a.step();
  assert.equal(a.of('merge').length, 2);
  assert.deepEqual(a.merges(), [{ proj: 'chat-acme', type: 'sprint-auto-merge', sprint: S, pull: KEY, result: 'failed', reason: 'the merge failed: HTTP 409: Merge conflict' }]);
  // the answer was lost, but GitHub merged the PR
  a.prs[7].state = 'MERGED';
  a.later(RETRY_MS);
  await a.step();
  assert.equal(a.of('merge').length, 2);
  assert.equal(a.rec().reason, 'the PR is not open');
});

// ---------- tick and view ----------

test('tick() throws a lost lock again and logs another error one time per text', async () => {
  const a = setup();
  a.ctx.lost = true;
  await assert.rejects(a.sync.tick(G, a.state(), a.ctx.sprints), (e) => e === a.ctx.LOST_LOCK);
  a.ctx.lost = false;
  a.ctx.groupProjects = () => { throw new Error('no state'); };
  const lines = [], log = console.log;
  console.log = (l) => lines.push(l);
  try { await a.sync.tick(G, a.state(), a.ctx.sprints); await a.sync.tick(G, a.state(), a.ctx.sprints); } finally { console.log = log; }
  assert.deepEqual(lines, ['auto merge acme: no state']);
});

test('viewOf(): the setting, the waiting PRs and a broken record file', async () => {
  const a = setup();
  a.prs[7].baseRefName = 'main';
  await a.step();
  const reason = 'its base is main, not sprint/try-out';
  assert.deepEqual(a.sync.viewOf(G, sprint()), { on: true, able: true, waiting: [{ pull: KEY, url: prUrl(7), reason }], projects: [{ name: 'acme-api', on: true }], error: null });
  for (const over of [{ status: 'proposed' }, { status: 'ended' }, { kind: 'base' }, { errors: ['x'] }]) assert.equal(a.sync.viewOf(G, sprint(over)).able, false);
  assert.equal(a.sync.viewOf(G, sprint({ status: 'paused' })).able, true);
  a.post({ on: false });
  assert.deepEqual(a.sync.viewOf(G, sprint()).waiting, []);
  await a.step();
  assert.equal(a.rec().reason, null, 'no old reason after the setting went off');
  a.setOn();
  writeFileSync(a.recFile, 'nope');
  assert.deepEqual(a.sync.viewOf(G, sprint()), { on: true, able: true, waiting: [], projects: [{ name: 'acme-api', on: true }], error: BROKEN });
});
