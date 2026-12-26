// The merge setting of a sprint (docs/plans-dashboard.md, "The merge setting of a sprint") on a real server: the route,
// the ledger field and the watcher step, through the fake gh. Each test has its own repo and group, asks for ticks, and
// unregisters its project in a finally. The origin is a local bare repo on a GitHub-like path, so no fetch leaves the
// computer.
//
//   node --test apps/dashboard/features/sprints/watcher-auto-merge.test.mjs
import { test } from 'node:test';
import { assert, writeFileSync, readFileSync, existsSync, mkdirSync, path, tmp, bin, git, FAKE_GH, makeRepo, register, unregister, ghData, ghCalls,
  prRow, setPrs, report, ticks, settle, quiet, getLedger, writeSprint, sprintPlanText, restartMain, port } from '../watcher/watcher-helpers.mjs';

const HEAD = 'c'.repeat(40);
const FINISHED = '\n- **Mode**: pr\n\n## Timeline\n\n- 2026-12-12 10:00:00 — finish part 4: done (pushed abc1234, 0 needs you)\n';
const NEEDS_NONE = '## Summary\n\nA change.\n\n## Needs you\n\nNone\n';

/**
 * The extra-gh.cjs of a test repo: `view-7.json` is the `gh pr view` answer, `gh pr ready` ends its draft state, and the
 * merge call goes to merges.log with its input and sets the PR to MERGED in the view and in the PR list.
 */
const EXTRA_GH = `const fs = require('fs');
module.exports = ({ a, f, read, fail }) => {
  const view = () => JSON.parse(read('view-7.json', '{}'));
  const save = (v) => fs.writeFileSync(f('view-7.json'), JSON.stringify(v));
  if (a[0] === 'pr' && a[1] === 'view') process.stdout.write(JSON.stringify(view()));
  else if (a[0] === 'pr' && a[1] === 'ready') save({ ...view(), isDraft: false });
  else if (a[0] === 'api' && a[2] === 'POST' && /\\/merges$/.test(a[3])) {
    fs.appendFileSync(f('merges.log'), JSON.stringify({ path: a[3], ...JSON.parse(fs.readFileSync(0, 'utf8')) }) + '\\n');
    save({ ...view(), state: 'MERGED' });
    const rows = JSON.parse(read('list.json', '[]')).map((r) => ({ ...r, state: 'MERGED', mergedAt: new Date().toISOString() }));
    fs.writeFileSync(f('list.json'), JSON.stringify(rows));
    process.stdout.write('{}');
  } else process.stdout.write('{}');
};
`;

let started = null;
/**
 * Starts the main server again with no wait between two PR reads, one time. The first test calls it: a before() of this
 * file runs at the same time as the before() of the helpers, when the ports are not known yet.
 */
const setUp = () => (started ??= (async () => {
  // the fake runs no jq and answers each single-PR read with pr-<n>.json: the author read needs its own answer
  const at = "const stdin = () =>";
  assert.ok(FAKE_GH.includes(at));
  writeFileSync(path.join(bin, 'gh'), FAKE_GH.replace(at, "if (a.includes('.author_association')) { process.stdout.write('MEMBER\\n'); process.exit(0); }\n" + at), { mode: 0o755 });
  await restartMain({ DASH_AUTO_MERGE_RECHECK_MS: '0' });
})());

/** The `gh pr ready` lines and the merge inputs of repo `name`. */
const readies = (name) => ghCalls(name).split('\n').filter((l) => l.startsWith('pr ready'));
const merges = (name) => { const f = path.join(ghData(name), 'merges.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []; };
/** The PR reads of the merge step in repo `name`. */
const reads = (name) => ghCalls(name).split('\n').filter((l) => l.startsWith('pr view 7 ') && l.includes('statusCheckRollup'));
/** The `autoMerge` field of the sprint s1 of `group` in GET /api/ledger. */
const autoMerge = async (group) => (await getLedger(group)).body.sprints.find((s) => s.name === 's1').autoMerge;
/** The sprint-auto-merge events of `group` as `<result>` or `<result> <pull>`. */
const mergeEvents = async (group) => (await (await fetch(`http://127.0.0.1:${port}/api/events?group=${group}&limit=1000`)).json()).events
  .filter((e) => e.type === 'sprint-auto-merge').map((e) => e.result + (e.pull ? ' ' + e.pull : '')).sort();
/** POST /api/sprint/auto-merge with the `Origin` header `origin` (null: no header). Gives { status, body }. */
const setting = async (data, origin = `http://127.0.0.1:${port}`) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/sprint/auto-merge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(data) });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch {}
  return { status: r.status, body };
};

/**
 * Makes and registers the pipeline repo `name` in group `<name>-g`: the active sprint s1 (`kind` long: with a branch, base: with none), its
 * plan w1, the finished run report of w1 and its open draft PR #7. `view` changes the `gh pr view` answer.
 */
const world = async (name, { kind = 'long', view = {} } = {}) => {
  await setUp();
  const group = name + '-g', base = kind === 'long' ? 'sprint/s1' : 'main';
  const root = makeRepo(name, { plans: { w1: sprintPlanText([], ['- **Sprint**: s1', '- **Tickets**: #41']).replace('- **Base**: main', '- **Base**: ' + base) } });
  const origin = path.join(tmp, 'github.com', 'example', name + '.git');
  mkdirSync(path.dirname(origin), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.name', 'Ana Example');
  git(root, 'config', 'user.email', 'ana@example.test');
  git(root, 'add', '.plans/w1.md');
  git(root, 'commit', '-qm', 'start');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', '-u', 'origin', 'main');
  git(root, 'push', '-q', 'origin', 'main:sprint/s1');
  const url = 'https://github.com/example/' + name + '/pull/7', d = ghData(name);
  setPrs(name, [prRow(7, 'OPEN', { headRefName: 'auto/w1', headRefOid: HEAD, baseRefName: base, isDraft: true, url })]);
  writeFileSync(path.join(d, 'pr-7.json'), JSON.stringify({ merged_at: null, headRefName: 'auto/w1', baseRefName: base,
    headRepo: 'example/' + name, baseRepo: 'example/' + name, body: NEEDS_NONE }));
  writeFileSync(path.join(d, 'view-7.json'), JSON.stringify({ number: 7, url, title: 'Add the list', body: NEEDS_NONE, state: 'OPEN', isDraft: true,
    isCrossRepository: false, baseRefName: base, headRefName: 'auto/w1', headRefOid: HEAD, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '',
    statusCheckRollup: [{ __typename: 'CheckRun', workflowName: 'CI', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-12T10:00:00Z' }], ...view }));
  writeFileSync(path.join(d, 'extra-gh.cjs'), EXTRA_GH);
  report(root, 'w1', 'PR OPEN — ' + url, FINISHED);
  writeSprint(group, 's1', { kind });
  register([{ name, root, group }]);
  await settle(async () => (await getLedger(group)).body?.sprints?.some((s) => s.name === 's1'), 'the sprint of ' + name);
  return { root, group, url };
};

test('auto merge: off sends nothing; on marks the draft ready, then merges its commit into the sprint branch, with the events', async () => {
  const name = 'am-on';
  const { group } = await world(name);
  try {
    assert.deepEqual(await autoMerge(group), { on: false, able: true, waiting: [], projects: [{ name, on: false }], error: null });
    await ticks(3);
    await quiet();
    assert.deepEqual([readies(name), merges(name), reads(name)], [[], [], []], 'off');

    assert.deepEqual(await setting({ group, name: 's1', on: true }), { status: 200, body: { ok: true, on: true } });
    assert.equal((await autoMerge(group)).on, true);
    await settle(() => readies(name).length > 0, 'the ready call of ' + name);
    assert.deepEqual(merges(name), [], 'the merge waits for a new read');
    await settle(() => merges(name).length > 0, 'the merge of ' + name);
    assert.deepEqual(merges(name), [{ path: 'repos/example/' + name + '/merges', base: 'sprint/s1', head: HEAD,
      commit_message: 'Merge pull request #7 from auto/w1\n\nAdd the list' }]);
    await settle(async () => (await mergeEvents(group)).length === 2, 'the events of ' + name);
    assert.deepEqual(await mergeEvents(group), ['merged example/' + name + '#7', 'on']);
    await ticks(2);
    await quiet();
    assert.deepEqual([readies(name).length, merges(name).length], [1, 1], 'nothing is sent again');
    assert.ok(!ghCalls(name).includes('pr merge'));
  } finally { unregister([name]); }
});

test('auto merge: the route refuses a call with no Origin or a foreign one, a bad body, an unknown sprint and a base-branch sprint', async () => {
  const name = 'am-route';
  const { group } = await world(name, { kind: 'base' });
  writeSprint(group, 's2', { kind: 'long' });
  const isOn = async (n) => (await getLedger(group)).body.sprints.find((s) => s.name === n).autoMerge.on;
  try {
    assert.equal((await setting({ group, name: 's2', on: true }, null)).status, 403);
    assert.equal((await setting({ group, name: 's2', on: true }, 'https://evil.example')).status, 403);
    assert.equal((await setting({ group, name: 's2', on: 'yes' })).status, 400);
    assert.equal((await setting({ group, name: 'Bad Name!', on: true })).status, 400);
    assert.equal((await setting({ group: 'nosuch', name: 's2', on: true })).status, 400);
    assert.equal((await setting({ group, name: 'nope', on: true })).status, 404);
    assert.deepEqual(await setting({ group, name: 's1', on: true }),
      { status: 409, body: { error: 'sprint s1 runs on the base branch: the dashboard never merges into the base branch' } });
    assert.deepEqual([await isOn('s1'), await isOn('s2')], [false, false], 'the setting stays off');
    // the same call from the page works, so the refusals above are about their one bad value
    assert.equal((await setting({ group, name: 's2', on: true })).status, 200);
    assert.equal(await isOn('s2'), true);
  } finally { unregister([name]); }
});

for (const [name, view, reason] of [
  ['am-main', { baseRefName: 'main' }, 'its base is main, not sprint/s1'],
  ['am-box', { body: '## Needs you\n\n- [ ] Is the new title good?\n' }, '1 box in the PR has no tick'],
]) test('auto merge: a PR stays open with the setting on, and the ledger says: ' + reason, async () => {
  const { group, url } = await world(name, { view });
  try {
    assert.equal((await setting({ group, name: 's1', on: true })).status, 200);
    await settle(async () => (await autoMerge(group)).waiting.some((w) => w.reason === reason), 'the reason of ' + name);
    const before = reads(name).length;
    await settle(() => reads(name).length > before, 'one more read of ' + name);
    await quiet();
    assert.deepEqual((await autoMerge(group)).waiting, [{ pull: 'example/' + name + '#7', url, reason }]);
    assert.deepEqual([readies(name), merges(name)], [[], []]);
  } finally { unregister([name]); }
});
