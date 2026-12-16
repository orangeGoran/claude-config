// Unit tests of apps/dashboard/features/fleet/fleet.mjs, the pure helpers of the fleet waves.
//
//   node --test apps/dashboard/features/fleet/fleet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAVE_PARALLEL, START_TIMEOUT_MS, WAVES_KEPT, memberState, pickCanary, newWave, stepWave, fleetRows } from './fleet.mjs';

test('fleet.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('./fleet.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
  assert.equal(WAVE_PARALLEL, 2);
  assert.equal(START_TIMEOUT_MS, 600000);
  assert.equal(WAVES_KEPT, 20);
});

const T0 = Date.parse('2026-11-30T10:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();
const HASH = '3f9c0a11d2e4b876';
const cands = () => [
  { name: 'web', root: '/r/web', differ: 9, renderHash: 'aaaa000000000002' },
  { name: 'api', root: '/r/api', differ: 4, renderHash: 'aaaa000000000001' },
  { name: 'docs-site', root: '/r/docs-site', differ: 31, renderHash: 'aaaa000000000003' },
];
const wave0 = () => newWave(HASH, cands(), T0);
const member = (over = {}) => ({ root: '/r/api', differ: 4, renderHash: 'aaaa000000000001', tried: false, state: 'waiting',
  launchedAt: null, endedAt: null, pr: null, error: null, skipRun: null, ...over });
const run = (over = {}) => ({ state: 'pr', templatesHash: HASH, hash: 'aaaa000000000001', runId: 'run-1',
  startedAt: iso(T0 + 60000), pr: { number: 12, url: 'https://github.com/example/api/pull/12' }, ...over });

test('pickCanary: fewest changed files, ties by name, skips tried and busy members', () => {
  assert.equal(pickCanary(wave0().members), 'api');
  const w = wave0();
  w.members.web.differ = 4;
  assert.equal(pickCanary(w.members), 'api');
  w.members.api.differ = 4; w.members['docs-site'].differ = 4;
  assert.equal(pickCanary(w.members), 'api');
  w.members.api.tried = true;
  assert.equal(pickCanary(w.members), 'docs-site');
  w.members['docs-site'].state = 'running';
  assert.equal(pickCanary(w.members), 'web');
  w.members.web.state = 'same';
  assert.equal(pickCanary(w.members), null);
});

test('newWave: one waiting member per candidate; none gives a done wave', () => {
  const w = wave0();
  assert.equal(w.stage, 'canary');
  assert.equal(w.startedAt, iso(T0));
  assert.deepEqual(Object.keys(w.members).sort(), ['api', 'docs-site', 'web']);
  for (const m of Object.values(w.members)) assert.equal(m.state, 'waiting');
  assert.deepEqual(w.members.api, member());
  const e = newWave(HASH, [], T0);
  assert.equal(e.stage, 'done');
  assert.equal(e.endedAt, iso(T0));
});

test('memberState: a run of the wave templates counts from launchedAt, with 5 s slack', () => {
  const w = wave0();
  const m = member({ state: 'starting', launchedAt: iso(T0 + 1000), tried: true });
  w.canary = 'api';
  const merged = memberState(m, run({ prState: 'MERGED' }), w, T0 + 120000, 'api');
  assert.equal(merged.state, 'merged');
  assert.deepEqual(merged.pr, { number: 12, url: 'https://github.com/example/api/pull/12' });
  assert.ok(merged.endedAt);
  // one hour before launchedAt: an older run, not counted
  assert.deepEqual(memberState(m, run({ prState: 'MERGED', startedAt: iso(T0 - 3600000) }), w, T0 + 120000, 'api'), m);
  // 3 s before launchedAt: inside the slack
  assert.equal(memberState(m, run({ startedAt: iso(T0 - 2000) }), w, T0 + 120000, 'api').state, 'pr');
  // another templatesHash and another hash: older templates
  assert.deepEqual(memberState(m, run({ templatesHash: 'ffffffffffffffff', hash: 'ffffffffffffffff' }), w, T0 + 120000, 'api'), m);
  // another templatesHash but the same rendered files
  assert.equal(memberState(m, run({ templatesHash: 'ffffffffffffffff', state: 'running' }), w, T0 + 120000, 'api').state, 'running');
});

test('memberState: run states map to member states', () => {
  const w = wave0();
  const m = member({ state: 'starting', launchedAt: iso(T0) });
  const at = T0 + 120000;
  assert.equal(memberState(m, run({ prState: 'CLOSED' }), w, at, 'api').state, 'closed');
  assert.equal(memberState(m, run({ prState: 'OPEN' }), w, at, 'api').state, 'pr');
  assert.equal(memberState(m, run({ state: 'same', pr: null }), w, at, 'api').state, 'same');
  const f = memberState(m, run({ state: 'failed', error: 'claude exited 1', pr: null }), w, at, 'api');
  assert.equal(f.state, 'failed');
  assert.equal(f.error, 'claude exited 1');
  const c = memberState(m, run({ state: 'committed', pr: null }), w, at, 'api');
  assert.equal(c.state, 'failed');
  assert.equal(c.error, 'committed, not pushed');
  const r = memberState(m, run({ state: 'running', pr: null }), w, at, 'api');
  assert.equal(r.state, 'running');
  assert.equal(r.endedAt, null);
});

test('memberState: a start with no run times out after 10 minutes', () => {
  const w = wave0();
  const m = member({ state: 'starting', launchedAt: iso(T0) });
  const late = memberState(m, null, w, T0 + START_TIMEOUT_MS + 1000, 'api');
  assert.equal(late.state, 'failed');
  assert.equal(late.error, 'no run started');
  assert.equal(memberState(m, null, w, T0 + 9 * 60000, 'api').state, 'starting');
});

test('memberState: a waiting member adopts a run that started after the wave', () => {
  const w = wave0();
  assert.equal(memberState(member(), run(), w, T0 + 120000, 'api').state, 'pr');
});

test('memberState: skipRun beats the 5 s slack; a new run counts', () => {
  const w = wave0();
  const click = T0 + 600000;
  const m = member({ launchedAt: iso(click), skipRun: 'old-run' });
  const old = run({ state: 'failed', error: 'boom', runId: 'old-run', startedAt: iso(click - 2000), pr: null });
  assert.equal(memberState(m, old, w, click + 1000, 'api').state, 'waiting');
  assert.equal(memberState(m, { ...old, runId: 'new-run', startedAt: iso(click + 500) }, w, click + 1000, 'api').state, 'failed');
});

test('memberState: an open PR of the same files counts with no time bound; a merged old one does not', () => {
  const w = wave0();
  const m = member();
  const old = run({ templatesHash: 'ffffffffffffffff', startedAt: iso(T0 - 86400000), prState: 'OPEN' });
  assert.equal(memberState(m, old, w, T0 + 1000, 'api').state, 'pr');
  assert.deepEqual(memberState(m, { ...old, prState: 'MERGED' }, w, T0 + 1000, 'api'), m);
  // once adopted, the merge of that same PR counts; another PR number does not
  const adopted = memberState(m, old, w, T0 + 1000, 'api');
  assert.equal(memberState(adopted, { ...old, prState: 'MERGED' }, w, T0 + 2000, 'api').state, 'merged');
  assert.equal(memberState(adopted, { ...old, prState: 'CLOSED' }, w, T0 + 2000, 'api').state, 'closed');
  assert.equal(memberState(adopted, { ...old, prState: 'MERGED', pr: { number: 99, url: 'u' } }, w, T0 + 2000, 'api').state, 'pr');
});

test('memberState: a rejected canary stays as it is', () => {
  const w = wave0();
  w.canary = 'web';
  const m = member({ tried: true, state: 'closed', launchedAt: iso(T0) });
  assert.deepEqual(memberState(m, run({ prState: 'OPEN' }), w, T0 + 1000, 'api'), m);
});

test('stepWave: the first step starts the canary, and the input wave does not change', () => {
  const w = wave0();
  const before = JSON.stringify(w);
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(JSON.stringify(w), before);
  assert.deepEqual(r.start, [{ name: 'api', role: 'canary' }]);
  assert.equal(r.wave.canary, 'api');
  assert.equal(r.wave.members.api.tried, true);
  assert.equal(r.wave.members.api.state, 'starting');
  assert.equal(r.wave.members.api.launchedAt, iso(T0 + 1000));
});

const withCanary = (state, over = {}) => {
  const w = stepWave(wave0(), { live: 0, now: T0 }).wave;
  Object.assign(w.members.api, { state, ...over });
  return w;
};

test('stepWave: a canary PR notifies once, and starts no follower', () => {
  const r = stepWave(withCanary('pr', { pr: { number: 12, url: 'u' } }), { live: 0, now: T0 + 1000 });
  assert.deepEqual(r.start, []);
  assert.equal(r.notices.length, 1);
  assert.equal(r.notices[0].key, 'canary-pr:api');
  assert.equal(r.notices[0].project, 'api');
  assert.match(r.notices[0].text, /PR #12 .*other 2 projects/);
  assert.equal(stepWave(r.wave, { live: 0, now: T0 + 2000 }).notices.length, 0);
});

test('stepWave: with no canary, an untried member that already has a run or a PR is the canary, with no start', () => {
  const w = wave0();
  Object.assign(w.members.web, { state: 'pr', pr: { number: 30, url: 'u' } });
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.canary, 'web');
  assert.equal(r.wave.members.web.tried, true);
  assert.deepEqual(r.start, []);
  assert.deepEqual(r.notices.map((n) => n.key), ['canary-pr:web']);
  const m = wave0();
  m.members.web.state = 'merged';
  const r2 = stepWave(m, { live: 0, now: T0 + 1000 });
  assert.equal(r2.wave.stage, 'followers');
  assert.deepEqual(r2.start, [{ name: 'api', role: 'follower' }, { name: 'docs-site', role: 'follower' }]);
  // paused: the adoption starts nothing either
  const p = wave0();
  p.members.web.state = 'running';
  const r3 = stepWave(p, { paused: true, live: 1, now: T0 + 1000 });
  assert.equal(r3.wave.canary, 'web');
  assert.deepEqual(r3.start, []);
});

test('stepWave: a merged canary starts the followers by name, at most WAVE_PARALLEL', () => {
  const r = stepWave(withCanary('merged'), { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'followers');
  assert.deepEqual(r.start, [{ name: 'docs-site', role: 'follower' }, { name: 'web', role: 'follower' }]);
  const w = withCanary('merged');
  w.stage = 'followers';
  assert.deepEqual(stepWave(w, { live: 2, now: T0 + 1000 }).start, []);
});

test('stepWave: a canary with nothing to change hands over to the next canary', () => {
  for (const s of ['same', 'skipped']) {
    const r = stepWave(withCanary(s), { live: 0, now: T0 + 1000 });
    assert.equal(r.wave.canary, 'web');
    assert.deepEqual(r.start, [{ name: 'web', role: 'canary' }]);
  }
});

test('stepWave: a failed canary blocks; a second block after Next canary notifies again', () => {
  const r = stepWave(withCanary('failed', { error: 'claude exited 1' }), { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'blocked');
  assert.match(r.wave.why, /canary api failed: claude exited 1/);
  assert.deepEqual(r.notices.map((n) => n.key), ['blocked:1']);
  assert.equal(r.notices[0].project, 'api');
  assert.deepEqual(r.start, []);
  // Next canary (fleetAction): back to the canary stage with no canary
  const w = r.wave;
  Object.assign(w, { stage: 'canary', canary: null, why: null });
  const r2 = stepWave(w, { live: 0, now: T0 + 2000 });
  assert.equal(r2.wave.canary, 'web');
  assert.equal(r2.wave.members.api.state, 'failed');
  Object.assign(r2.wave.members.web, { state: 'closed', pr: { number: 13, url: 'u' } });
  const r3 = stepWave(r2.wave, { live: 0, now: T0 + 3000 });
  assert.equal(r3.wave.stage, 'blocked');
  assert.equal(r3.wave.why, 'canary PR #13 was closed');
  assert.deepEqual(r3.notices.map((n) => n.key), ['blocked:2']);
});

test('stepWave: Retry canary starts the same member again, also when another untried member has fewer changed files', () => {
  // docs-site (31 files) was the adopted canary and failed; api (4 files) was never tried
  const w = wave0();
  Object.assign(w.members['docs-site'], { state: 'waiting', tried: false, launchedAt: iso(T0 + 500) });
  Object.assign(w, { stage: 'canary', canary: null, retry: 'docs-site' });
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.canary, 'docs-site');
  assert.deepEqual(r.start, [{ name: 'docs-site', role: 'canary' }]);
  assert.equal(r.wave.retry, null);
  // paused: the retry waits, and nothing starts
  const p = stepWave(w, { paused: true, live: 0, now: T0 + 1000 });
  assert.deepEqual(p.start, []);
  assert.equal(p.wave.retry, 'docs-site');
});

test('stepWave: a closed canary PR blocks', () => {
  const r = stepWave(withCanary('closed', { pr: { number: 12, url: 'u' } }), { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'blocked');
  assert.equal(r.wave.why, 'canary PR #12 was closed');
});

test('stepWave: every member same or skipped goes to followers, then collect', () => {
  const w = wave0();
  w.members.api.state = 'same'; w.members.web.state = 'skipped'; w.members['docs-site'].state = 'same';
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'collect');
  assert.equal(r.collect, true);
});

test('stepWave: a rejected canary and the rest same → blocked, no project left', () => {
  const w = wave0();
  Object.assign(w.members.api, { tried: true, state: 'failed' });
  w.members.web.state = 'same'; w.members['docs-site'].state = 'same';
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'blocked');
  assert.equal(r.wave.why, 'no project left to try as canary');
  assert.deepEqual(r.notices.map((n) => n.key), ['blocked:1']);
});

test('stepWave: the collector starts once after every follower ended, then the wave is done', () => {
  const w = withCanary('merged');
  w.stage = 'followers';
  w.members.web.state = 'pr'; w.members['docs-site'].state = 'failed';
  const r = stepWave(w, { live: 0, now: T0 + 1000 });
  assert.equal(r.wave.stage, 'collect');
  assert.equal(r.collect, true);
  assert.deepEqual(r.wave.collect, { at: iso(T0 + 1000), ok: null, output: null });
  assert.deepEqual(r.notices.map((n) => [n.key, n.project]), [['collect', null]]);
  // the server writes the answer before the next step
  const answered = JSON.parse(JSON.stringify(r.wave));
  answered.collect.ok = true; answered.collect.output = 'started';
  const d = stepWave(answered, { live: 0, now: T0 + 2000 });
  assert.equal(d.collect, false);
  assert.equal(d.wave.stage, 'done');
  assert.equal(d.wave.endedAt, iso(T0 + 2000));
  assert.deepEqual(d.notices.map((n) => [n.key, n.project]), [['done', null]]);
  assert.match(d.notices[0].text, /2 PRs, 1 failed/);
  // no answer recorded: a crash between the save and the answer
  const lost = stepWave(r.wave, { live: 0, now: T0 + 2000 });
  assert.equal(lost.collect, false);
  assert.equal(lost.wave.stage, 'done');
  assert.equal(lost.wave.collect.ok, false);
  assert.equal(lost.wave.collect.output, 'the collector start was not recorded: use Collect template updates');
});

test('stepWave: paused starts nothing in each stage', () => {
  assert.deepEqual(stepWave(wave0(), { paused: true, live: 0, now: T0 }).start, []);
  const f = withCanary('merged');
  assert.deepEqual(stepWave(f, { paused: true, live: 0, now: T0 }).start, []);
  const c = withCanary('merged');
  c.stage = 'collect';
  const r = stepWave(c, { paused: true, live: 0, now: T0 });
  assert.equal(r.collect, false);
  assert.equal(r.wave.collect, null);
});

test('stepWave: superseded, done and blocked waves do nothing', () => {
  for (const stage of ['superseded', 'done', 'blocked']) {
    const w = { ...wave0(), stage };
    const r = stepWave(w, { live: 0, now: T0 });
    assert.deepEqual([r.start, r.collect, r.notices], [[], false, []]);
    assert.equal(r.wave.stage, stage);
  }
});

test('fleetRows: member rows and the non-member states in order', () => {
  const w = stepWave(wave0(), { live: 0, now: T0 }).wave;
  const projects = [
    { name: 'api', issuesUrl: 'https://github.com/example/api/issues' },
    { name: 'web', issuesUrl: 'https://github.com/example/web/issues' },
    { name: 'claude-config', issuesUrl: 'https://github.com/example/claude-config/issues' },
    { name: 'local', issuesUrl: null },
    { name: 'bare', issuesUrl: 'x' },
    { name: 'broken', issuesUrl: 'x' },
    { name: 'fresh', issuesUrl: 'x' },
    { name: 'late', issuesUrl: 'x' },
  ];
  const st = { bare: { state: 'missing' }, broken: { state: 'error', error: 'bad json' }, fresh: { state: 'ok', differ: 0 },
    late: { state: 'outdated', differ: 3 }, local: { state: 'ok' }, 'claude-config': { state: 'ok', differ: 0 } };
  const rows = fleetRows(projects, w, (n) => st[n] || null);
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.deepEqual([by.api.role, by.api.state], ['canary', 'starting']);
  assert.deepEqual([by.web.role, by.web.state], ['follower', 'waiting']);
  // the dashboard's own repo is an ordinary project: no 'self' state
  assert.deepEqual([by['claude-config'].role, by['claude-config'].state], [null, 'up-to-date']);
  assert.equal(by.local.state, 'no-github');
  assert.equal(by.bare.state, 'no-bootstrap');
  assert.equal(by.broken.state, 'status-error');
  assert.equal(by.broken.error, 'bad json');
  assert.equal(by.fresh.state, 'up-to-date');
  assert.equal(by.late.state, 'not-in-wave');
  assert.equal(fleetRows(projects, null, () => null)[0].state, 'not-in-wave');
});

test('newWave: a candidate in the excluded list is an excluded member', () => {
  const w = newWave(HASH, cands(), T0, ['web']);
  assert.equal(w.members.web.state, 'excluded');
  assert.equal(w.members.api.state, 'waiting');
  assert.equal(w.stage, 'canary');
});

test('memberState: an excluded member never changes, also with a run of the wave templates', () => {
  const m = member({ state: 'excluded' });
  assert.deepEqual(memberState(m, run({ state: 'running' }), wave0(), T0 + 120000, 'api'), m);
});

test('stepWave: an excluded member is never the canary and never starts as a follower', () => {
  const w = newWave(HASH, cands(), T0, ['api']);
  const r = stepWave(w, { live: 0, now: T0 });
  assert.deepEqual(r.start, [{ name: 'web', role: 'canary' }], 'api has fewer files, but it is excluded');
  const f = r.wave;
  f.members.web.state = 'merged';
  const g = stepWave(f, { live: 0, now: T0 + 1000 });
  assert.equal(g.wave.stage, 'followers');
  assert.deepEqual(g.start, [{ name: 'docs-site', role: 'follower' }]);
  assert.equal(g.wave.members.api.state, 'excluded');
});

test('stepWave: every member excluded or same goes to followers, then collect, with no start', () => {
  const w = newWave(HASH, cands(), T0, ['api', 'web']);
  w.members['docs-site'].state = 'same';
  const r = stepWave(w, { live: 0, now: T0 });
  assert.deepEqual(r.start, []);
  assert.equal(r.wave.stage, 'collect');
});

test('fleetRows: excluded is true only for the names in the excluded list', () => {
  const w = newWave(HASH, cands(), T0, ['web']);
  const projects = [{ name: 'api', issuesUrl: 'x' }, { name: 'web', issuesUrl: 'x' }, { name: 'fresh', issuesUrl: 'x' }];
  const rows = fleetRows(projects, w, () => ({ state: 'ok' }), ['web', 'fresh']);
  assert.deepEqual(rows.map((r) => [r.name, r.state, r.excluded]), [['api', 'waiting', false], ['web', 'excluded', true], ['fresh', 'up-to-date', true]]);
  assert.equal(fleetRows(projects, w, () => null)[0].excluded, false, 'no list: nothing excluded');
});
