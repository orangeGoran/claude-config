import { test } from 'node:test';
import { chmodSync } from 'node:fs';
import { assert, spawn, writeFileSync, readFileSync, unlinkSync, rmSync, server, path, git, ticks, settle, quiet, register, unregister, ghData, ago, setPrs, stateDir, watchJson, seen, events, ofType, prWorld, prBranch, stackedBranch, parentPr, mergeOnOrigin, pkgAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, ghCalls } from './watcher-helpers.mjs';

// The stack step (docs/plans-dashboard.md, "Waits for and the event watcher"): a stacked PR follows its parent PR.
// A is #40 on auto/st-a (base main), B is #41 on B_BRANCH (base auto/st-a). The fake gh runs no jq, so parentPr()
// writes each single-PR answer again after each setPrs(). The slug of B has the pid: some tests start a process with its
// run mark, and the live check reads the processes of the whole computer.
const ST_B = 'st-b-' + process.pid;
const B_BRANCH = 'auto/' + ST_B;

const runReport = (w, slug, { base = 'auto/st-a', final = 'main', stacked = '#40' } = {}) =>
  writeFileSync(path.join(w.root, '.plans', 'auto-runs', slug + '.md'), '# Auto-pipeline run: ' + slug + '\n\n- **Plan**: .plans/' + slug + '.md\n'
    + '- **Base**: `' + base + '`\n' + (final ? '- **Final base**: `' + final + '`\n' : '') + (stacked ? '- **Stacked on**: ' + stacked + '\n' : '')
    + '- **Mode**: pr\n\n## Status: PR OPEN — https://example.test/pr/41\n');
const reportOf = (w, slug) => readFileSync(path.join(w.root, '.plans', 'auto-runs', slug + '.md'), 'utf8');
const calls = (name) => ghCalls(name).split('\n').filter(Boolean);
const patches = (name) => calls(name).filter((l) => l.startsWith('api -X PATCH repos/{owner}/{repo}/pulls/'));
const comments = (name, n) => calls(name).filter((l) => l.startsWith('api -X POST repos/{owner}/{repo}/issues/' + n + '/comments '));
const openOn = (name, branch) => calls(name).filter((l) => l.includes('pulls?state=open&base=' + encodeURIComponent(branch) + '&')).length;
const moved = async (name) => ofType(await events(name), 'stack-moved');
const closedEv = async (name) => ofType(await events(name), 'stack-parent-closed');
const waitMoved = (name, n) => settle(async () => { const l = await moved(name); return l.length >= n && l; }, n + ' stack-moved events');
const editWatch = (name, fn) => {
  const j = watchJson(name);
  fn(j);
  writeFileSync(path.join(stateDir(name), 'watch.json'), JSON.stringify(j));
};
const fields = (e, keys) => Object.fromEntries(keys.map((k) => [k, e[k]]));
const MOVE_KEYS = ['number', 'from', 'to', 'result', 'report', 'update'];

/** A world with A (1.5.0) and B (stacked on A, 1.6.0), both open, B's run report on Base auto/st-a; the first tick has run. */
const stackWorld = async (name, { entry, report = {} } = {}) => {
  const w = prWorld(name, { entry });
  const a = prBranch(w, 'auto/st-a', { version: '1.5.0' });
  const b = stackedBranch(w, B_BRANCH, 'auto/st-a', { version: '1.6.0' });
  setPrs(w.name, [prow(w, 40, 'auto/st-a', a), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' })]);
  if (report) runReport(w, ST_B, report);
  register([w.entry]);
  await seen(w.name);
  return { w, a, b };
};
/** A merges into main on origin (a squash); the rows and the single-PR answers say so. `bRow` changes B's row. */
const mergeA = (w, a, b, { bRow = {}, more = [], parent = {}, stackedPr = {} } = {}) => {
  mergeOnOrigin(w, 'auto/st-a', { squash: true });
  setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a', ...bRow }), ...more]);
  parentPr(w, 40, 'auto/st-a', { merged: true, base: 'main', ...parent });
  parentPr(w, 41, B_BRANCH, { base: bRow.baseRefName || 'auto/st-a', state: 'open', ...stackedPr });
};
const stacksOf = (name) => watchJson(name).stacks;
/** Waits for the open-PR list lag wait of B's report, then dates the entry 3 minutes back (again after a tick that saved over it) until it goes. */
const lagThenGone = async (name) => {
  await settle(() => stacksOf(name)?.['auto/st-a']?.lastReason === 'no open PR of ' + B_BRANCH + ' on main yet', 'the lag wait');
  await settle(() => {
    if (!stacksOf(name)?.['auto/st-a']) return true;
    editWatch(name, (j) => { if (j.stacks?.['auto/st-a']) j.stacks['auto/st-a'].at = new Date(Date.now() - 3 * 60 * 1000).toISOString(); });
    return false;
  }, 'the stacks entry goes');
};

test('stack: a new head of the parent PR is merged into the stacked PR, once', async () => {
  const { w, b } = await stackWorld('st-head');
  try {
    const a2 = stackedBranch(w, 'auto/st-a', 'auto/st-a');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a2), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' })]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.deepEqual(fields(ev, ['number', 'base', 'result', 'after']), { number: 41, base: 'auto/st-a', result: 'updated', after: 40 }, JSON.stringify(ev));
    assert.equal(git(w.origin, 'rev-parse', B_BRANCH + '^2'), a2, "the second parent of B's new head is A's new head");
    assert.equal(pkgAt(w, B_BRANCH).version, '1.6.0');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a2), prow(w, 41, B_BRANCH, headOf(w, B_BRANCH), 'OPEN', { baseRefName: 'auto/st-a' })]);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'no new head, no new update');
    assert.deepEqual(await moved(w.name), []);
  } finally { unregister([w.name]); }
});

test('stack: a new head with no stacked PR reads the list once and leaves no queue; a fork head reads nothing', async () => {
  const w = prWorld('st-nostack');
  try {
    const a = prBranch(w, 'auto/st-a', { version: '1.5.0' });
    const f = prBranch(w, 'auto/st-f', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a), prow(w, 43, 'auto/st-f', f, 'OPEN', { headRepo: 'other/fork' })]);
    register([w.entry]);
    await seen(w.name);
    const a2 = stackedBranch(w, 'auto/st-a', 'auto/st-a');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a2), prow(w, 43, 'auto/st-f', f, 'OPEN', { headRepo: 'other/fork' })]);
    await settle(() => openOn(w.name, 'auto/st-a'), 'the open-PR list on auto/st-a');
    await ticks(1);
    assert.deepEqual(watchJson(w.name).prBases, {});
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    // a fork row with a new head queues nothing
    const f2 = stackedBranch(w, 'auto/st-f', 'auto/st-f');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a2), prow(w, 43, 'auto/st-f', f2, 'OPEN', { headRepo: 'other/fork' })]);
    await settle(() => Object.values(watchJson(w.name).prs || {}).some((p) => p.head === f2), 'the fork head is saved');
    await ticks(1);
    assert.equal(openOn(w.name, 'auto/st-f'), 0, 'no list read for the fork head');
  } finally { unregister([w.name]); }
});

test('stack: a saved PR with no head (old data) gives no update, the next new head does', async () => {
  const { w, b } = await stackWorld('st-old');
  try {
    editWatch(w.name, (j) => { for (const k of Object.keys(j.prs)) delete j.prs[k].head; });
    const a2 = stackedBranch(w, 'auto/st-a', 'auto/st-a');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a2), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' })]);
    await settle(() => Object.values(watchJson(w.name).prs || {}).some((p) => p.head === a2), 'the head is saved');
    await ticks(1);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    const a3 = stackedBranch(w, 'auto/st-a', 'auto/st-a');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a3), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' })]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.number, 41);
  } finally { unregister([w.name]); }
});

test('stack: a merged parent moves the stacked PR, rewrites its report and queues the PR update', async () => {
  const { w, a, b } = await stackWorld('st-move');
  try {
    mergeA(w, a, b);
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'moved', report: 'rewritten', update: 'queued' });
    const log = calls(w.name);
    const read = log.findIndex((l) => l.startsWith('api repos/{owner}/{repo}/pulls/41 '));
    const patch = log.indexOf('api -X PATCH repos/{owner}/{repo}/pulls/41 -f base=main');
    assert.ok(read >= 0 && patch > read, 'the fresh read comes before the PATCH');
    const text = reportOf(w, ST_B);
    assert.match(text, /^- \*\*Base\*\*: `main`$/m);
    assert.match(text, /^- \*\*Final base\*\*: `main`$/m);
    assert.match(text, /^- \*\*Stacked on\*\*: #40$/m, 'the Stacked on line stays for the Merge guard');
    const [up] = await waitPrUpdates(w.name, 1);
    assert.deepEqual(fields(up, ['number', 'base', 'result', 'version']), { number: 41, base: 'main', result: 'updated', version: '1.6.0' }, JSON.stringify(up));
    assert.equal(git(w.origin, 'rev-parse', B_BRANCH + '^2'), headOf(w, 'main'));
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the stacks entry goes');
    await ticks(2);
    assert.equal((await moved(w.name)).length, 1, 'one move');
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one update');
  } finally { unregister([w.name]); }
});

test('stack: a report Base of another branch is left as it is; autoUpdatePrs off queues no update', async () => {
  const { w, a, b } = await stackWorld('st-off', { entry: { autoUpdatePrs: false }, report: { base: 'auto/st-z' } });
  try {
    const before = reportOf(w, ST_B);
    mergeA(w, a, b);
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'moved', report: 'none', update: 'off' });
    assert.equal(patches(w.name).length, 1);
    assert.equal(reportOf(w, ST_B), before);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
  } finally { unregister([w.name]); }
});

test('stack: a PR that GitHub moved already gets its report rewritten with no PATCH', async () => {
  const { w, a, b } = await stackWorld('st-already');
  try {
    mergeA(w, a, b, { bRow: { baseRefName: 'main' } });
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'already-moved', report: 'rewritten', update: 'queued' });
    assert.equal(patches(w.name).length, 0);
    assert.match(reportOf(w, ST_B), /^- \*\*Base\*\*: `main`$/m);
    const [up] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([up.number, up.base], [41, 'main']);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one update');
  } finally { unregister([w.name]); }
});

test('stack: a PR that GitHub moved but its open-PR list does not show yet gets its report rewritten once the list shows it', async () => {
  const { w, a, b } = await stackWorld('st-lag');
  try {
    const before = reportOf(w, ST_B);
    // B is on neither list: not on auto/st-a any more, and the list on main lags behind GitHub's move
    mergeA(w, a, b, { bRow: { baseRefName: 'auto/st-lag' } });
    await settle(() => stacksOf(w.name)?.['auto/st-a']?.lastReason === 'no open PR of ' + B_BRANCH + ' on main yet', 'the lag wait');
    assert.equal(stacksOf(w.name)['auto/st-a'].done['report:' + ST_B], undefined, 'the report key stays open');
    assert.equal(reportOf(w, ST_B), before);
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'main' })]);
    parentPr(w, 40, 'auto/st-a', { merged: true, base: 'main' });
    parentPr(w, 41, B_BRANCH, { base: 'main', state: 'open' });
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'already-moved', report: 'rewritten', update: 'queued' });
    assert.equal(patches(w.name).length, 0);
    assert.match(reportOf(w, ST_B), /^- \*\*Base\*\*: `main`$/m);
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the stacks entry goes');
  } finally { unregister([w.name]); }
});

test('stack: an error of the stack step is caught and logged, the entry stays, and a later tick moves the PR', async () => {
  const { w, a, b } = await stackWorld('st-throw');
  // a file where the PR update lock folder must go: holdPrLock() throws inside the stack step
  const lockDir = path.join(stateDir(w.name), 'pr-update');
  try {
    rmSync(lockDir, { recursive: true, force: true });
    writeFileSync(lockDir, 'not a folder');
    mergeA(w, a, b);
    await settle(() => server.out().includes('watcher: ' + w.name + ': stack step: '), 'the logged stack step error');
    await ticks(1);
    assert.deepEqual(await moved(w.name), []);
    assert.ok(stacksOf(w.name)['auto/st-a'], 'the entry stays');
    unlinkSync(lockDir);
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'moved', report: 'rewritten', update: 'queued' });
  } finally {
    // only the blocking file: after the move, the folder is the server's own lock
    try { unlinkSync(lockDir); } catch {}
    unregister([w.name]);
  }
});

test('stack: a project with no auto-pipeline.sh clears its stacks and reads no list for them', async () => {
  const { w } = await stackWorld('st-nopipe');
  const script = path.join(w.root, '.claude', 'scripts', 'auto-pipeline.sh'), text = readFileSync(script, 'utf8');
  try {
    unlinkSync(script);
    const entry = { kind: 'merged', number: 40, base: 'main', at: new Date().toISOString(), done: {} };
    await ticks(1);
    editWatch(w.name, (j) => { j.stacks = { 'auto/st-a': entry }; });
    await settle(() => stacksOf(w.name) && Object.keys(stacksOf(w.name)).length === 0, 'the stacks are cleared');
    assert.deepEqual(stacksOf(w.name), {});
    assert.equal(openOn(w.name, 'auto/st-a'), 0, 'no open-PR list read for the entry');
    assert.deepEqual(await moved(w.name), []);
  } finally { writeFileSync(script, text); unregister([w.name]); }
});

test('stack: a report that cannot be written keeps the entry, and a later tick writes it once', async () => {
  const { w, a, b } = await stackWorld('st-nowrite');
  const dir = path.join(w.root, '.plans', 'auto-runs');
  try {
    chmodSync(dir, 0o555);
    mergeA(w, a, b);
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'moved', report: 'none', update: 'queued' });
    assert.match(reportOf(w, ST_B), /^- \*\*Base\*\*: `auto\/st-a`$/m);
    await ticks(1);
    const entry = stacksOf(w.name)['auto/st-a'];
    assert.ok(entry && entry.done['#41'] === 'moved' && entry.done['report:' + ST_B] === 'retry', JSON.stringify(entry));
    assert.match(entry.lastReason, /cannot write the run report/);
    chmodSync(dir, 0o755);
    await settle(() => /^- \*\*Base\*\*: `main`$/m.test(reportOf(w, ST_B)), 'the report gets the new base');
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the stacks entry goes');
    assert.equal(patches(w.name).length, 1, 'one PATCH');
    await ticks(1);
    // the retry writes the report without a second event, and does not queue the update again
    assert.equal((await moved(w.name)).length, 1);
    await waitPrUpdates(w.name, 1);
    await ticks(1);
    assert.equal((await prUpdateEvents(w.name)).length, 1, '#41 was queued once');
  } finally { try { chmodSync(dir, 0o755); } catch {} unregister([w.name]); }
});

test('stack: after a crash after the queue save, a moved PR gets its report rewritten once its run ends, queued once', async () => {
  const { w, a, b } = await stackWorld('st-crash');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + ST_B + '.md'], { stdio: 'ignore' });
  try {
    const before = reportOf(w, ST_B);
    mergeA(w, a, b);
    await settle(() => stacksOf(w.name)['auto/st-a']?.lastReason === 'busy', 'the busy wait');
    // the state a crash leaves after the PATCH and the queue save: #41 done and queued, the report not rewritten
    editWatch(w.name, (j) => {
      j.stacks['auto/st-a'].done = { '#41': 'moved' };
      j.prUpdates = { [B_BRANCH]: { number: 41, base: 'main', after: 40, at: new Date().toISOString(), head: b } };
    });
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'main' })]);
    parentPr(w, 40, 'auto/st-a', { merged: true, base: 'main' });
    parentPr(w, 41, B_BRANCH, { base: 'main', state: 'open' });
    await ticks(2);
    // already moved while busy: no rewrite and no event while the run is live
    assert.equal(reportOf(w, ST_B), before);
    assert.deepEqual(await moved(w.name), []);
    assert.equal(stacksOf(w.name)['auto/st-a']?.lastReason, 'busy');
    helper.kill();
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'already-moved', report: 'rewritten', update: 'queued' });
    assert.equal(patches(w.name).length, 0, 'no PATCH: #41 is done');
    assert.match(reportOf(w, ST_B), /^- \*\*Base\*\*: `main`$/m);
    const [up] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([up.number, up.base], [41, 'main']);
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the stacks entry goes');
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 1, '#41 was queued once');
    assert.equal((await moved(w.name)).length, 1);
  } finally { helper.kill(); unregister([w.name]); }
});

test('stack: a stacked PR merged into its parent first is not moved when the parent merges', async () => {
  const { w, a, b } = await stackWorld('st-first');
  try {
    const before = reportOf(w, ST_B);
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a), prow(w, 41, B_BRANCH, b, 'MERGED', { baseRefName: 'auto/st-a' })]);
    await settle(() => watchJson(w.name).prs?.['41']?.state === 'MERGED' || Object.values(watchJson(w.name).prs || {}).some((p) => p.state === 'MERGED'), 'B merged is seen');
    await ticks(1);
    mergeOnOrigin(w, 'auto/st-a', { squash: true });
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b, 'MERGED', { baseRefName: 'auto/st-a' })]);
    parentPr(w, 40, 'auto/st-a', { merged: true, base: 'main' });
    await settle(() => calls(w.name).some((l) => l.includes('pulls?state=open&base=' + encodeURIComponent('auto/st-a') + '&')), 'the open-PR list on auto/st-a');
    // the report key stays open while the open-PR list can still lag; after that time the entry goes
    await lagThenGone(w.name);
    await ticks(1);
    assert.equal(patches(w.name).length, 0);
    assert.deepEqual(await moved(w.name), []);
    assert.equal(reportOf(w, ST_B), before);
  } finally { unregister([w.name]); }
});

test('stack: a Final base that is not the parent base and a nested branch fail with no PATCH', async () => {
  const { w, a, b } = await stackWorld('st-final', { report: { final: 'sprint/demo' } });
  try {
    const before = reportOf(w, ST_B);
    mergeA(w, a, b, { more: [prow(w, 42, 'auto/team/x', 'c'.repeat(40), 'OPEN', { baseRefName: 'auto/st-a' })] });
    const evs = await waitMoved(w.name, 2);
    const by = Object.fromEntries(evs.map((e) => [e.number, e]));
    assert.deepEqual([by[41].result, by[41].reason], ['failed', 'final base sprint/demo is not main']);
    assert.deepEqual([by[42].result, by[42].reason], ['failed', 'not a plan branch']);
    assert.equal(patches(w.name).length, 0);
    assert.equal(reportOf(w, ST_B), before);
    await settle(() => prNotes(w.name).filter((l) => l.includes('PR not moved')).length, 'the notification');
    await ticks(2);
    await quiet();
    assert.equal(prNotes(w.name).filter((l) => l.includes('PR not moved')).length, 1, 'one notification: the nested branch has no plan');
    assert.equal((await moved(w.name)).length, 2);
  } finally { unregister([w.name]); }
});

test('stack: a stacked PR that the owner closed before the move gets no PATCH and no event', async () => {
  const { w, a, b } = await stackWorld('st-owner');
  try {
    mergeA(w, a, b, { stackedPr: { state: 'closed' } });
    await settle(() => calls(w.name).some((l) => l.startsWith('api repos/{owner}/{repo}/pulls/41 ')), 'the fresh read of #41');
    // the report key waits out the open-PR list lag first
    await lagThenGone(w.name);
    assert.equal(patches(w.name).length, 0);
    assert.deepEqual(await moved(w.name), []);
  } finally { unregister([w.name]); }
});

test('stack: a live run waits, a failed PATCH keeps the entry, then the move happens once', async () => {
  const { w, a, b } = await stackWorld('st-live');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + ST_B + '.md'], { stdio: 'ignore' });
  try {
    mergeA(w, a, b);
    await settle(() => stacksOf(w.name)['auto/st-a']?.lastReason === 'busy', 'the busy wait');
    await ticks(2);
    assert.deepEqual(await moved(w.name), []);
    assert.equal(patches(w.name).length, 0);
    writeFileSync(path.join(ghData(w.name), 'fail-patch-pr-41'), 'HTTP 502: test');
    helper.kill();
    await settle(() => /^cannot move PR #41/.test(stacksOf(w.name)['auto/st-a']?.lastReason || ''), 'the failed PATCH');
    assert.deepEqual(await moved(w.name), []);
    unlinkSync(path.join(ghData(w.name), 'fail-patch-pr-41'));
    const [ev] = await waitMoved(w.name, 1);
    assert.equal(ev.result, 'moved');
    await ticks(2);
    assert.equal((await moved(w.name)).length, 1);
  } finally { helper.kill(); unregister([w.name]); }
});

test('stack: a fork parent or a PR that is open again does nothing', async () => {
  const { w, a, b } = await stackWorld('st-fork');
  try {
    mergeA(w, a, b, { parent: { headRepo: 'other/fork' } });
    await settle(() => calls(w.name).some((l) => l.startsWith('api repos/{owner}/{repo}/pulls/40 ')), 'the parent read');
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the stacks entry goes');
    assert.equal(patches(w.name).length, 0);
    assert.deepEqual(await moved(w.name), []);
  } finally { unregister([w.name]); }
  const r = await stackWorld('st-reopen');
  try {
    setPrs(r.w.name, [prow(r.w, 40, 'auto/st-a', r.a, 'CLOSED'), prow(r.w, 41, B_BRANCH, r.b, 'OPEN', { baseRefName: 'auto/st-a' })]);
    parentPr(r.w, 40, 'auto/st-a', { state: 'open' });
    await settle(() => calls(r.w.name).some((l) => l.startsWith('api repos/{owner}/{repo}/pulls/40 ')), 'the parent read');
    await settle(() => !Object.keys(stacksOf(r.w.name)).length, 'the stacks entry goes');
    assert.equal(comments(r.w.name, 41).length, 0);
    assert.deepEqual(await closedEv(r.w.name), []);
  } finally { unregister([r.w.name]); }
});

test('stack: a closed fork PR with the parent branch name does not replace a pending entry', async () => {
  const { w, a, b } = await stackWorld('st-forkname');
  const fork = (state) => prow(w, 50, 'auto/st-a', a, state, { headRepo: 'other/fork' });
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + ST_B + '.md'], { stdio: 'ignore' });
  try {
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' }), fork('OPEN')]);
    await settle(() => watchJson(w.name).prs?.[50], 'the fork PR is saved');
    mergeA(w, a, b, { more: [fork('OPEN')] });
    await settle(() => stacksOf(w.name)['auto/st-a']?.lastReason === 'busy', 'the busy wait');
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' }), fork('CLOSED')]);
    parentPr(w, 40, 'auto/st-a', { merged: true, base: 'main' });
    parentPr(w, 41, B_BRANCH, { base: 'auto/st-a', state: 'open' });
    await settle(() => watchJson(w.name).prs?.[50]?.state === 'CLOSED', 'the fork close is seen');
    const entry = stacksOf(w.name)['auto/st-a'];
    assert.ok(entry && entry.number === 40 && entry.kind === 'merged', JSON.stringify(entry));
    helper.kill();
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual(fields(ev, MOVE_KEYS), { number: 41, from: 'auto/st-a', to: 'main', result: 'moved', report: 'rewritten', update: 'queued' });
    assert.equal(patches(w.name).length, 1, 'one PATCH');
  } finally { helper.kill(); unregister([w.name]); }
});

test('stack: a closed parent gives each stacked PR one comment, one event and one notification', async () => {
  const { w, a, b } = await stackWorld('st-closed');
  try {
    const c = stackedBranch(w, 'auto/st-c', 'auto/st-a', { version: '1.6.0' });
    writeFileSync(path.join(ghData(w.name), 'fail-comment-41'), 'HTTP 502: test');
    const reports = reportOf(w, ST_B);
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'CLOSED'), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' }),
      prow(w, 42, 'auto/st-c', c, 'OPEN', { baseRefName: 'auto/st-a' })]);
    parentPr(w, 40, 'auto/st-a', { state: 'closed' });
    const evs = await settle(async () => { const l = await closedEv(w.name); return l.length >= 2 && l; }, 'two stack-parent-closed events');
    const by = Object.fromEntries(evs.map((e) => [e.number, e]));
    assert.match(by[41].comment, /^failed: /);
    assert.equal(by[42].comment, 'posted');
    assert.equal(by[42].parent, 40);
    assert.deepEqual([comments(w.name, 41).length, comments(w.name, 42).length], [1, 1]);
    assert.equal(comments(w.name, 42)[0], 'api -X POST repos/{owner}/{repo}/issues/42/comments -f body=The PR this one is stacked on was closed without a merge. Run the plan again from main, or move the PR by hand.');
    await settle(() => prNotes(w.name).filter((l) => l.includes('parent PR closed')).length >= 2, 'two notifications');
    await ticks(2);
    await quiet();
    assert.equal((await closedEv(w.name)).length, 2, 'nothing new');
    assert.deepEqual([comments(w.name, 41).length, comments(w.name, 42).length], [1, 1], 'no second try');
    assert.equal(prNotes(w.name).filter((l) => l.includes('parent PR closed')).length, 2);
    assert.equal(patches(w.name).length, 0);
    assert.equal(reportOf(w, ST_B), reports);
    assert.deepEqual(stacksOf(w.name), {});
  } finally { unregister([w.name]); }
});

test('stack: an entry older than 24 hours goes with one failed event, and with no event when the list read fails', async () => {
  const { w, b } = await stackWorld('st-expiry');
  try {
    const c = stackedBranch(w, 'auto/st-c', 'auto/st-a', { version: '1.6.0' });
    setPrs(w.name, [prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' }), prow(w, 42, 'auto/st-c', c, 'OPEN', { baseRefName: 'auto/st-x' })]);
    editWatch(w.name, (j) => {
      j.stacks = { 'auto/st-a': { kind: 'merged', number: 40, base: 'main', at: ago(25 * 3600000), done: {} },
        'auto/st-x': { kind: 'closed', number: 39, base: 'main', at: ago(25 * 3600000), done: {} } };
    });
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual([ev.number, ev.result, ev.reason], [41, 'failed', 'not moved for 24 hours']);
    const [cl] = await closedEv(w.name);
    assert.deepEqual([cl.number, cl.comment], [42, 'failed: not posted for 24 hours']);
    assert.equal(comments(w.name, 42).length, 0);
    assert.deepEqual(stacksOf(w.name), {});
    await settle(() => prNotes(w.name).filter((l) => l.includes('PR not moved')).length, 'the notification');
    writeFileSync(path.join(ghData(w.name), 'fail-open-list'), 'HTTP 502: test');
    editWatch(w.name, (j) => { j.stacks = { 'auto/st-a': { kind: 'merged', number: 40, base: 'main', at: ago(25 * 3600000), done: {} } }; });
    await settle(() => !Object.keys(stacksOf(w.name)).length, 'the entry goes');
    assert.equal((await moved(w.name)).length, 1, 'no event when the list read fails');
  } finally { unregister([w.name]); }
});

test('stack: a chain moves B to main, then the PR update of B is merged into C, which stays on the branch of B', async () => {
  const { w, a, b } = await stackWorld('st-chain');
  try {
    const c = stackedBranch(w, 'auto/st-c', B_BRANCH, { version: '1.7.0' });
    const cRow = prow(w, 42, 'auto/st-c', c, 'OPEN', { baseRefName: B_BRANCH });
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a), prow(w, 41, B_BRANCH, b, 'OPEN', { baseRefName: 'auto/st-a' }), cRow]);
    await ticks(1);
    mergeA(w, a, b, { more: [cRow] });
    parentPr(w, 42, 'auto/st-c', { base: B_BRANCH, state: 'open' });
    const [ev] = await waitMoved(w.name, 1);
    assert.deepEqual([ev.number, ev.to], [41, 'main']);
    const [up] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([up.number, up.base], [41, 'main']);
    const b2 = headOf(w, B_BRANCH);
    setPrs(w.name, [prow(w, 40, 'auto/st-a', a, 'MERGED'), prow(w, 41, B_BRANCH, b2, 'OPEN', { baseRefName: 'main' }), cRow]);
    const ups = await waitPrUpdates(w.name, 2);
    assert.deepEqual([ups[1].number, ups[1].base, ups[1].result], [42, B_BRANCH, 'updated'], JSON.stringify(ups[1]));
    assert.equal(git(w.origin, 'rev-parse', 'auto/st-c^2'), b2, "the second parent of C's new head is B's new head");
    assert.equal(patches(w.name).length, 1, 'only B moved');
  } finally { unregister([w.name]); }
});
