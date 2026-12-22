import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('PR update: Settings keep autoUpdatePrs false and drop true', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const a = makeRepo('pu-set-a'), b = makeRepo('pu-set-b');
  try {
    const r = await post('/api/registry', { projects: [...registry(), { name: 'pu-set-a', root: a, autoUpdatePrs: false },
      { name: 'pu-set-b', root: b, autoUpdatePrs: true }] });
    assert.equal(r.ok, true);
    const saved = registry();
    assert.equal(saved.find((e) => e.name === 'pu-set-a').autoUpdatePrs, false);
    assert.equal('autoUpdatePrs' in saved.find((e) => e.name === 'pu-set-b'), false);
  } finally { writeFileSync(regFile(), oldText); }
});

/**
 * A prWorld() repo with the submodule `contracts` at its commit c1 (a later commit c2 changes the same file), the PRs
 * #40 (auto/pr-a, merged by the test) and #41 (auto/pr-b), and the run worktree `wt` of pr-b with the submodule checked out.
 */
const subPrWorld = (name) => {
  const w = prWorld(name), bare = path.join(tmp, name + '-sub.git'), src = path.join(tmp, name + '-sub');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  git(tmp, 'clone', '-q', bare, src);
  const commit = (text) => {
    writeFileSync(path.join(src, 'openapi.json'), text);
    git(src, 'add', 'openapi.json'); git(src, 'commit', '-qm', text); git(src, 'push', '-q', 'origin', 'HEAD:main');
    return git(src, 'rev-parse', 'HEAD');
  };
  const c1 = commit('v1'), c2 = commit('v2');
  /** Sets the pointer of `contracts` on origin/main and pushes. */
  const pin = (sha) => {
    git(w.scratch, 'fetch', '-q', 'origin');
    git(w.scratch, 'checkout', '-q', '-B', 'main', 'origin/main');
    if (!existsSync(path.join(w.scratch, '.gitmodules'))) git(w.scratch, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', bare, 'contracts');
    git(path.join(w.scratch, 'contracts'), 'checkout', '-q', sha);
    git(w.scratch, 'add', '-A'); git(w.scratch, 'commit', '-qm', 'contracts at ' + sha); git(w.scratch, 'push', '-q', 'origin', 'main');
  };
  pin(c1);
  const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' }), b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
  git(w.root, 'fetch', '-q', 'origin');
  const wt = path.join(tmp, 'worktrees', name, 'pr-b'), sub = path.join(wt, 'contracts');
  git(w.root, 'worktree', 'add', '-q', '-b', 'auto/pr-b', wt, 'origin/auto/pr-b');
  git(wt, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init');
  /** Writes the PR list; `merged` holds the numbers of the merged PRs among `rows` (`[number, branch, head]`). */
  const prs = (rows, merged = []) => setPrs(name, rows.map(([n, br, sha]) => prow(w, n, br, sha, merged.includes(n) ? 'MERGED' : 'OPEN')));
  /** Registers the repo, merges #40 and gives the update event of #41. */
  const mergeA = async () => {
    prs([[40, 'auto/pr-a', a], [41, 'auto/pr-b', b]]);
    register([w.entry]);
    await seen(name);
    mergeOnOrigin(w, 'auto/pr-a');
    prs([[40, 'auto/pr-a', a], [41, 'auto/pr-b', b]], [40]);
    return (await waitPrUpdates(name, 1))[0];
  };
  return { w, a, b, c1, c2, pin, wt, sub, prs, mergeA };
};

test('PR update: edited files inside a submodule do not skip it, also after merges that move the pointer', async () => {
  const s = subPrWorld('pu-sub'), { w } = s;
  try {
    writeFileSync(path.join(s.sub, 'openapi.json'), 'generated');
    assert.match(git(s.wt, 'status', '--porcelain', '--untracked-files=no'), /contracts$/, 'plain git status counts the submodule');
    // the merge brings a pointer to a commit that changes the edited file
    s.pin(s.c2);
    const e1 = await s.mergeA();
    assert.deepEqual([e1.result, e1.worktree], ['updated', 'moved'], JSON.stringify(e1));
    assert.equal(git(w.origin, 'rev-parse', 'auto/pr-b:contracts'), s.c2, 'the PR has the pointer of main');
    assert.equal(git(s.wt, 'rev-parse', 'HEAD'), headOf(w, 'auto/pr-b'));
    assert.equal(git(s.sub, 'rev-parse', 'HEAD'), s.c1, 'the checkout is behind the pointer');
    // the next merge: the checkout that is behind is not a change of the owner
    const b2 = headOf(w, 'auto/pr-b');
    const d = prBranch(w, 'auto/pr-d', { file: 'd.txt', text: 'd' });
    const rows = [[40, 'auto/pr-a', s.a], [41, 'auto/pr-b', b2], [42, 'auto/pr-d', d]];
    s.prs(rows, [40]);
    await ticks(2);
    mergeOnOrigin(w, 'auto/pr-d');
    s.prs(rows, [40, 42]);
    const e2 = (await waitPrUpdates(w.name, 2))[1];
    assert.deepEqual([e2.number, e2.result, e2.worktree], [41, 'updated', 'moved'], JSON.stringify(e2));
    assert.equal(git(w.origin, 'rev-parse', 'auto/pr-b:contracts'), s.c2, 'the old checkout does not revert the pointer');
    assert.equal(readFileSync(path.join(s.sub, 'openapi.json'), 'utf8'), 'generated', 'the edited file stays');
  } finally { unregister([w.name]); }
});

for (const [what, name, change] of [
  ['a moved submodule pointer', 'pu-sub-moved', (s) => git(s.sub, 'checkout', '-q', s.c2)],
  ['a staged submodule pointer', 'pu-sub-staged', (s) => { git(s.sub, 'checkout', '-q', s.c2); git(s.wt, 'add', 'contracts'); }],
  ['a changed tracked file next to edited submodule files', 'pu-sub-file', (s) => {
    writeFileSync(path.join(s.sub, 'openapi.json'), 'generated');
    writeFileSync(path.join(s.wt, 'README.md'), 'an edit of the owner\n');
  }],
]) {
  test('PR update: ' + what + ' skips it', async () => {
    const s = subPrWorld(name);
    try {
      change(s);
      const e = await s.mergeA();
      assert.deepEqual([e.result, e.reason], ['skipped', 'the run worktree has 1 changed files']);
      assert.equal(headOf(s.w, 'auto/pr-b'), s.b, 'the branch stays');
    } finally { unregister([name]); }
  });
}
