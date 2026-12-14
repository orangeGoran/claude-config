import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectStateRoutes } from '../routes/project-state.mjs';

test('state builds share a cache until invalidated', async () => {
  let reads = 0;
  const api = projectStateRoutes({ NO_SUMMARY: true, STATE_CACHE_MS: 60000,
    loadRegistry: () => { reads++; return []; }, onboardingNow: () => ({}), projectChatNow: () => ({}),
    conductorNow: () => ({}), projectPlansNow: () => ({}) });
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
  conductorNow: () => ({ leadPlanning: () => [] }), projectPlansNow: () => ({ planBranches: {} }),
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
test('summary queue skips a plan with a current summary', () => {
  const proj = { name: 'example' };
  const api = projectStateRoutes({ NO_SUMMARY: false, allProjects: () => [proj],
    loadSummaries: () => ({ one: 'Ana Example' }), loadSummaryStyles: () => ({ one: 2 }),
    planFiles: () => ['one.md'], projByName: () => { throw new Error('unexpected summary'); } });
  api.enqueueMissingSummaries();
  assert.deepEqual(api.summaryQueue, []);
  assert.equal(api.summarizing, null);
});
