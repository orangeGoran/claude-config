// "Finish and merge" (docs/plans-dashboard.md, "Finish and merge") on a real server with the fake gh: the route, the ledger
// field and the watcher step, from the click to the merge.
//
//   node --test apps/dashboard/features/merge-handover/watcher-handover.test.mjs
import { test } from 'node:test';
import { assert, writeFileSync, mkdirSync, path, tmp, git, ghCalls, makeRepo, register, unregister, ghData, prRow, setPrs, report, ticks, settle, getLedger, port } from '../watcher/watcher-helpers.mjs';

const HEAD = 'c'.repeat(40);
// `gh pr view`, the repo settings, and the GraphQL facts of the PR #7
const EXTRA_GH = `const fs = require('fs');
module.exports = ({ a, f, read }) => {
  const view = () => JSON.parse(read('view-7.json', '{}'));
  if (a[0] === 'pr' && a[1] === 'view') process.stdout.write(JSON.stringify(view()));
  else if (a[0] === 'repo' && a[1] === 'view') process.stdout.write(JSON.stringify({ mergeCommitAllowed: true, squashMergeAllowed: true, viewerDefaultMergeMethod: 'SQUASH' }));
  else if (a[0] === 'api' && a[1] === 'graphql') { const v = view(); process.stdout.write(JSON.stringify({ data: { repository: { p7: { number: 7, state: v.state, isDraft: false, isCrossRepository: false,
    headRefOid: v.headRefOid, baseRefName: v.baseRefName, mergeable: v.mergeable, reviewDecision: null, files: { nodes: [] }, commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: v.statusCheckRollup } } } }] } } } } })); }
  else process.stdout.write('{}');
};
`;
const post = async (route, data) => {
  const r = await fetch(`http://127.0.0.1:${port}` + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json() };
};

test('finish and merge: a ready PR merges only after the hand-over, with the commit that the owner saw', async () => {
  const name = 'mh-go', group = 'mh-go-g', url = 'https://github.com/example/' + name + '/pull/7', d = ghData(name);
  const root = makeRepo(name, { plans: { w1: '# Plan w1\n\n- **Base**: main\n\nText.\n' } });
  // the repo name comes from the origin: a local bare repo on a GitHub-like path, so no fetch leaves the computer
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
  setPrs(name, [prRow(7, 'OPEN', { headRefName: 'auto/w1', headRefOid: HEAD, baseRefName: 'main', url })]);
  writeFileSync(path.join(d, 'pr-7.json'), JSON.stringify({ merged_at: null, headRefName: 'auto/w1', baseRefName: 'main', headRepo: 'example/' + name, baseRepo: 'example/' + name, body: 'Text.' }));
  writeFileSync(path.join(d, 'view-7.json'), JSON.stringify({ number: 7, url, title: 'Add the list', body: 'Text.', state: 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: 'main',
    headRefName: 'auto/w1', headRefOid: HEAD, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '',
    statusCheckRollup: [{ __typename: 'CheckRun', workflowName: 'CI', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-12T10:00:00Z' }] }));
  writeFileSync(path.join(d, 'extra-gh.cjs'), EXTRA_GH);
  report(root, 'w1', 'PR OPEN — ' + url);
  register([{ name, root, group }]);
  const row = async () => ((await getLedger(group)).body?.merge || []).flatMap((q) => q.prs)[0];
  const merges = () => ghCalls(name).split('\n').filter((l) => l.startsWith('pr merge'));
  try {
    await settle(async () => (await row())?.status === 'ready', 'the ready PR');
    await ticks(2);
    assert.deepEqual(merges(), [], 'no hand-over, no merge');
    assert.equal((await row()).handover, null);
    const x = await row();
    assert.deepEqual(await post('/api/merge/hand-over', { group, method: null, prs: [{ project: name, slug: x.slug, number: 7, head: x.head }] }), { status: 200, body: { ok: true, count: 1 } });
    assert.equal((await row()).handover.state, 'on');
    await ticks(3);
    assert.deepEqual(merges(), ['pr merge 7 --squash --match-head-commit ' + HEAD]);
    const ev = (await (await fetch(`http://127.0.0.1:${port}/api/events?group=${group}`)).json()).events.filter((e) => e.type === 'merge-handover');
    assert.deepEqual(ev.map((e) => [e.merged, e.waiting]), [[1, 0]]);
  } finally { unregister([name]); }
});
