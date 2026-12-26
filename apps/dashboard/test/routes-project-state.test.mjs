import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectStateRoutes } from '../routes/project-state.mjs';

test('state builds share a cache until invalidated', async () => {
  let reads = 0;
  const api = projectStateRoutes({ NO_SUMMARY: true, STATE_CACHE_MS: 60000,
    loadRegistry: () => { reads++; return []; }, onboardingNow: () => ({}), projectChatNow: () => ({}),
    conductorNow: () => ({}) });
  assert.deepEqual(api.routes, []);
  const first = await api.buildStateBody();
  assert.deepEqual(JSON.parse(first.body), []);
  assert.equal((await api.buildStateBody()).n, first.n);
  assert.equal(reads, 1);
  api.invalidateState();
  assert.equal((await api.buildStateBody()).n, first.n + 1);
  assert.equal(reads, 2);
});
// a fake server context for fullState(): two made-up projects of demo-group and one with no group
const stateCtx = (over = {}) => ({
  NO_SUMMARY: true, STATE_CACHE_MS: 0, STALE_RUN_MS: 60000, prLists: {},
  loadRegistry: () => [{ name: 'acme', group: 'demo-group' }, { name: 'northwind', group: 'demo-group' }, { name: 'solo' }],
  resolveProject: (e) => ({ name: e.name, group: e.group, root: '/tmp/example-' + e.name, plansDir: '/tmp/example-' + e.name + '/.plans' }),
  onboardingNow: () => ({ projectHealth: () => ({ level: 'ok', checks: [] }), bootstrapRunLive: () => null, bootstrapStatus: () => null,
    upgradeChatOf: () => null, isCollectRepo: () => false }),
  pipelineModes: () => [], projectChatNow: () => ({ projectChatsOf: () => [], hasPlanSkill: () => false }),
  conductorNow: () => ({ leadPlanning: () => [] }),
  listPlans: async () => [], worktreesFor: () => [], groupProjects: () => [],
  ledgerNow: () => ({ groupChats: () => ({ conductor: { on: true }, leads: [] }) }),
  sprintsState: () => [], sprintBrief: (s) => s, afterMergeNow: () => ({ openOf: () => [] }),
  ...over,
});
test('fullState: a chats or sprints read error gives empty chatsInfo parts, logs once and hides the secret', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (s) => lines.push(String(s)));
  const api = projectStateRoutes(stateCtx({
    ledgerNow: () => ({ groupChats: () => { throw new Error('read failed token=sk-test-0000'); } }),
    sprintsState: () => { throw new Error('bad sprint sk-test-0000'); },
  }));
  const st = await api.fullState();
  const by = Object.fromEntries(st.map((p) => [p.name, p]));
  assert.deepEqual(by.acme.chatsInfo, { group: 'demo-group', conductor: null, leads: [], sprints: [] });
  assert.equal(by.northwind.chatsInfo, by.acme.chatsInfo, 'one chatsInfo object per group');
  assert.equal('chatsInfo' in by.solo, false, 'a project with no group has no chatsInfo');
  await api.fullState();
  const errs = lines.filter((s) => /^(chats|sprints) demo-group: /.test(s));
  assert.equal(errs.length, 2, 'each error logs once over two builds');
  assert.ok(errs.every((s) => !s.includes('sk-test-0000')), 'the log hides the fake key');
});
test('fullState: chatsInfo holds the group chats and the short live sprints', async () => {
  let opts = null;
  const api = projectStateRoutes(stateCtx({
    sprintsState: (g, out, o) => { opts = o; return [{ name: 's1', status: 'active', extra: 1 }]; },
    sprintBrief: (s) => ({ name: s.name, status: s.status }),
  }));
  const st = await api.fullState();
  assert.deepEqual(opts, { liveOnly: true });
  assert.deepEqual(st[0].chatsInfo, { group: 'demo-group', conductor: { on: true }, leads: [], sprints: [{ name: 's1', status: 'active' }] });
});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Counts the builds of a stateCtx() server. After hold(), each new build waits until resolve() of the gate it gave.
const counted = (over = {}) => {
  const h = { builds: 0, gate: null, api: null };
  h.hold = () => { const g = {}; g.promise = new Promise((ok) => { g.resolve = ok; }); h.gate = g; return g; };
  h.api = projectStateRoutes(stateCtx({
    STATE_CACHE_MS: 20, STATE_STALE_MS: 60000,
    onboardingNow: () => { h.builds++; return stateCtx().onboardingNow(); },
    listPlans: async () => { const g = h.gate; if (g) await g.promise; return []; },
    ...over,
  }));
  return h;
};
// Waits (at most 5 s) until fn() is true.
const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await sleep(10); assert.ok(fn(), 'the wait ended with no result'); };

test('staleStateBody: the background build starts 50 ms after the old answer', async (t) => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  const first = await h.api.buildStateBody();
  h.api.invalidateState();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.deepEqual(await h.api.staleStateBody(), first);
  t.mock.timers.tick(49);
  assert.equal(h.builds, 1, 'no build starts before the old answer has time to leave');
  t.mock.timers.tick(1);
  assert.equal(h.builds, 2, 'the background build starts at 50 ms');
  await new Promise((ok) => setImmediate(ok));
});

test('staleStateBody: gives the last build at once while the next one runs, then the new one', async () => {
  const h = counted();
  const first = await h.api.staleStateBody();
  assert.equal(first.n, 1, 'with no last build it waits for the first one');
  await sleep(30);
  const gate = h.hold();
  assert.deepEqual(await h.api.staleStateBody(), first);
  await until(() => h.builds === 2);
  for (let i = 0; i < 10; i++) assert.equal((await h.api.staleStateBody()).n, 1);
  await sleep(80);
  assert.equal(h.builds, 2, 'ten calls during one held build start no second build');
  h.gate = null;
  gate.resolve();
  await sleep(0);
  assert.equal((await h.api.staleStateBody()).n, 2);
});
test('staleStateBody: a fresh build that starts before the timer makes the timer do nothing', async () => {
  const h = counted();
  await h.api.buildStateBody();
  await sleep(30);
  const gate = h.hold();
  assert.equal((await h.api.staleStateBody()).n, 1);
  const fresh = h.api.buildStateBody();
  // longer than the timer and STATE_CACHE_MS, so only the running build stops the timer
  await sleep(120);
  assert.equal(h.builds, 2);
  gate.resolve();
  assert.equal((await fresh).n, 2);
});
test('staleStateBody: no second background build while an older one runs, also after a newer fresh build ended', async () => {
  const h = counted();
  await h.api.buildStateBody();
  await sleep(30);
  const gate = h.hold();
  assert.equal((await h.api.staleStateBody()).n, 1);
  await until(() => h.builds === 2);
  h.gate = null;
  // the held background build is older than STATE_CACHE_MS now, so a fresh request starts its own build
  await sleep(30);
  assert.equal((await h.api.buildStateBody()).n, 3);
  await sleep(30);
  assert.equal((await h.api.staleStateBody()).n, 3);
  await sleep(100);
  assert.equal(h.builds, 3, 'the held build is still the one background build');
  gate.resolve();
  await sleep(0);
  assert.equal((await h.api.staleStateBody()).n, 3, 'the older build does not replace the newer one');
  await until(() => h.builds === 4);
});
test('invalidateState keeps the old answer; needFreshState does not', async () => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  await h.api.buildStateBody();
  h.api.invalidateState();
  assert.equal((await h.api.staleStateBody()).n, 1);
  await until(() => h.builds === 2);
  h.api.needFreshState();
  const gate = h.hold();
  let got = null;
  const wait = h.api.staleStateBody().then((r) => { got = r; });
  await sleep(20);
  assert.equal(got, null, 'the call waits for the new build');
  gate.resolve();
  await wait;
  assert.equal(got.n, 3);
});
test('needFreshState: a build that started before it and ends after it is not an old answer', async () => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  const gate = h.hold();
  const old = h.api.buildStateBody();
  h.api.needFreshState();
  h.gate = null;
  gate.resolve();
  assert.equal((await old).n, 1);
  assert.equal((await h.api.staleStateBody()).n, 2);
});
test('staleStateBody: a build that ends late does not replace a newer last build', async () => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  const gate = h.hold();
  const old = h.api.buildStateBody();
  h.api.invalidateState();
  h.gate = null;
  assert.equal((await h.api.buildStateBody()).n, 2);
  gate.resolve();
  assert.equal((await old).n, 1);
  assert.equal((await h.api.staleStateBody()).n, 2);
});
test('staleStateBody: a last build that is too old, STATE_STALE_MS 0 and STATE_CACHE_MS 0 give a fresh build', async () => {
  for (const over of [{ STATE_STALE_MS: 25 }, { STATE_STALE_MS: 0 }, { STATE_CACHE_MS: 0 }]) {
    const h = counted(over);
    assert.equal((await h.api.buildStateBody()).n, 1);
    await sleep(40);
    assert.equal((await h.api.staleStateBody()).n, 2, JSON.stringify(over));
  }
});
test('staleStateBody: a failed background build keeps the old answer and logs one line with no secret', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (s) => lines.push(String(s)));
  let fail = false, tries = 0;
  const h = counted({ listPlans: async () => { if (fail) { tries++; throw new Error('plans broke token=sk-test-0000'); } return []; } });
  await h.api.buildStateBody();
  await sleep(30);
  fail = true;
  for (const n of [1, 2]) {
    assert.equal((await h.api.staleStateBody()).n, 1);
    await until(() => tries === n);
    await sleep(0);
  }
  assert.equal((await h.api.staleStateBody()).n, 1);
  const errs = lines.filter((s) => s.includes('plans broke'));
  assert.equal(errs.length, 1);
  assert.ok(!errs[0].includes('sk-test-0000'));
});
test('groupState: with stale it reads the group from the last build, without it it builds', async () => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  await h.api.buildStateBody();
  const old = await h.api.groupState('demo-group', { stale: true });
  assert.deepEqual(old.map((p) => p.name), ['acme', 'northwind']);
  assert.equal(h.builds, 1, 'no group build');
  assert.deepEqual((await h.api.groupState('demo-group')).map((p) => p.name), ['acme', 'northwind']);
  assert.equal(h.builds, 2);
});
test('groupState: with stale, an old last build goes out at once and starts one background build', async () => {
  const h = counted({ STATE_CACHE_MS: 60000 });
  await h.api.buildStateBody();
  h.api.invalidateState();
  assert.equal((await h.api.groupState('demo-group', { stale: true })).length, 2);
  assert.equal(h.builds, 1, 'the answer does not wait for a build');
  await until(() => h.builds === 2);
  assert.equal((await h.api.staleStateBody()).n, 2, 'it is a build of all projects, so it is the next last build');
});
test('groupState: with stale and no usable last build it builds the group', async () => {
  const cases = {
    'no build yet': [{}, async () => {}, 1],
    'after needFreshState': [{}, async (api) => { await api.buildStateBody(); api.needFreshState(); }, 2],
    'too old': [{ STATE_STALE_MS: 25 }, async (api) => { await api.buildStateBody(); await sleep(40); }, 2],
  };
  for (const [name, [over, prepare, builds]] of Object.entries(cases)) {
    const h = counted({ STATE_CACHE_MS: 60000, ...over });
    await prepare(h.api);
    assert.deepEqual((await h.api.groupState('demo-group', { stale: true })).map((p) => p.name), ['acme', 'northwind'], name);
    assert.equal(h.builds, builds, name);
  }
});
test('two builds that overlap: each answer hides the worktrees of the branches of its own rows', async () => {
  const gates = [];
  const api = projectStateRoutes(stateCtx({
    loadRegistry: () => [{ name: 'acme' }],
    resolveProject: (e) => ({ name: e.name, root: '/tmp/example-acme', plansDir: '/tmp/example-acme/.plans', issuesUrl: 'https://example.test/issues' }),
    // build 1 reads the plan with feature/a, build 2 reads it with feature/b
    listPlans: async (_proj, branches) => {
      const branch = ['feature/a', 'feature/b'][gates.length];
      await new Promise((ok) => gates.push(ok));
      branches.one = branch;
      return [{ slug: 'one', branch }];
    },
    worktreesFor: () => [{ branch: 'feature/a' }, { branch: 'feature/b' }],
  }));
  const first = api.fullState(), second = api.fullState();
  await until(() => gates.length === 2);
  gates[1]();
  const two = (await second)[0];
  gates[0]();
  const one = (await first)[0];
  assert.deepEqual([one.plans[0].branch, one.worktrees.map((w) => w.branch)], ['feature/a', ['feature/b']]);
  assert.deepEqual([two.plans[0].branch, two.worktrees.map((w) => w.branch)], ['feature/b', ['feature/a']]);
});
test('summary queue skips a plan with a current summary', () => {
  const proj = { name: 'example' };
  const api = projectStateRoutes({ NO_SUMMARY: false, allProjects: () => [proj],
    loadSummaries: () => ({ one: 'Ana Example' }), loadSummaryStyles: () => ({ one: 2 }),
    planFiles: () => ['one.md'], projByName: () => { throw new Error('unexpected summary'); } });
  api.enqueueMissingSummaries();
  assert.deepEqual(api.summaryQueue, []);
  assert.equal(api.summarizing, null);
});
