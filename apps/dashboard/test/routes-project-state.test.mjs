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
test('summary queue skips a plan with a current summary', () => {
  const proj = { name: 'example' };
  const api = projectStateRoutes({ NO_SUMMARY: false, allProjects: () => [proj],
    loadSummaries: () => ({ one: 'Ana Example' }), loadSummaryStyles: () => ({ one: 2 }),
    planFiles: () => ['one.md'], projByName: () => { throw new Error('unexpected summary'); } });
  api.enqueueMissingSummaries();
  assert.deepEqual(api.summaryQueue, []);
  assert.equal(api.summarizing, null);
});
