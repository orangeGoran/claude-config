import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, fakeRun, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('a merge starts the waiting plan once, in PR mode; an example in the body never starts a plan', async () => {
  setPrs('api1', [prRow(7, 'OPEN')]);
  const api = makeRepo('api1', { pipeline: false });
  const web = makeRepo('web1', { plans: {
    waiting: planText(['api1 PR #7 merged']),
    'body-example': planText([], '```\n- **Waits for**: api1 PR #7 merged\n```'),
  } });
  register([{ name: 'api1', root: api }, { name: 'web1', root: web }]);
  assert.deepEqual((await plan('web1', 'waiting')).waits, [{ text: 'api1 PR #7 merged', met: false, error: null }]);
  assert.equal((await plan('web1', 'body-example')).waits, null, 'a line under ## Goal is not a condition');
  await seen('api1');
  await seen('web1');
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'nothing starts before the merge');
  assert.deepEqual((await plan('web1', 'waiting')).waits, [{ text: 'api1 PR #7 merged', met: false, error: null }]);

  setPrs('api1', [prRow(7, 'MERGED')]);
  const lines = await settle(() => argsOf(web).length && argsOf(web), 'the launch');
  assert.deepEqual(lines, ['--to-pr waiting.md']);
  const apiEv = await settle(async () => ofType(await events('api1'), 'pr-merged').length && await events('api1'), 'the pr-merged event');
  assert.equal(ofType(apiEv, 'pr-merged')[0].number, 7);
  assert.equal(ofType(apiEv, 'pr-merged')[0].base, 'main');
  const webEv = await events('web1');
  assert.deepEqual(ofType(webEv, 'wait-met').map((e) => [e.slug, e.conditions]), [['waiting', ['api1 PR #7 merged']]]);
  assert.deepEqual(ofType(webEv, 'auto-launch').map((e) => [e.slug, e.mode]), [['waiting', 'pr']]);
  assert.deepEqual(webEv.filter((e) => ['wait-met', 'auto-launch'].includes(e.type)).map((e) => e.type), ['wait-met', 'auto-launch'], 'oldest first');
  await until(() => notes().some((l) => l.includes('-title web1 · started -subtitle ') && l.includes('-message Started by the plans watcher -open')
    && l.includes('?sel=web1%2Fwaiting')), 'the Started notification');
  await ticks(3);
  await quiet();
  assert.equal(notes().filter((l) => l.includes('-message Started by the plans watcher')).length, 1, 'one Started notification');
  assert.deepEqual(argsOf(web), ['--to-pr waiting.md'], 'started once');
  assert.equal((await plan('web1', 'waiting')).waits, null, 'a started plan waits no more');
  assert.equal((await plan('web1', 'body-example')).waits, null);
});

test('an old PR and a reused branch: each merge and close is one event, and a wait on the old PR starts', async () => {
  setPrs('api3', [prRow(8, 'OPEN', { headRefName: 'feature/reuse' }), prRow(11, 'OPEN', { headRefName: 'feature/reuse' })]);
  const api = makeRepo('api3', { pipeline: false });
  const web = makeRepo('web3', { plans: { 'old-pr': planText(['api3 PR #2 merged']) } });
  register([{ name: 'api3', root: api }, { name: 'web3', root: web }]);
  await seen('api3');
  setPrs('api3', [prRow(2, 'MERGED', { createdAt: ago(90 * 86400000) }), prRow(11, 'MERGED', { headRefName: 'feature/reuse' }),
    prRow(8, 'CLOSED', { headRefName: 'feature/reuse' })], 'updated.json');
  const ev = await settle(async () => { const e = await events('api3'); return e.length >= 3 && e; }, 'three PR events');
  assert.deepEqual(ofType(ev, 'pr-merged').map((e) => e.number).sort((a, b) => a - b), [2, 11]);
  assert.deepEqual(ofType(ev, 'pr-closed').map((e) => e.number), [8]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr old-pr.md']);
  await ticks(2);
  assert.equal((await events('api3')).length, 3, 'no event twice');
  unregister(['api3', 'web3']);
});

test('more than one page of updates: a merge on page 2 is seen, and one on both pages makes one event', async () => {
  setPrs('api4', []);
  const api = makeRepo('api4', { pipeline: false });
  register([{ name: 'api4', root: api }]);
  await seen('api4');
  const rows = Array.from({ length: 150 }, (_, i) => prRow(1000 + i, 'OPEN'));
  rows[130] = prRow(1130, 'MERGED');
  rows[5] = { ...rows[130] };   // updated during the read: on page 1 and on page 2
  rows[140] = prRow(1140, 'MERGED');   // only on page 2
  writeFileSync(path.join(ghData('api4'), 'updated.json'), JSON.stringify(rows));
  const ev = await settle(async () => { const e = ofType(await events('api4'), 'pr-merged'); return e.length >= 2 && e; }, 'the pr-merged events');
  await ticks(2);
  assert.deepEqual(ofType(await events('api4'), 'pr-merged').map((e) => e.number).sort(), [1130, 1140], 'page 2 is read; one event per PR');
  for (const e of ev) assert.match(e.pull, /^Not pulled: .* is not a git repository\.$/, 'one pull per merged PR');
  assert.match(readFileSync(path.join(ghData('api4'), 'calls.log'), 'utf8'), /sort=updated.*page=2/);
  unregister(['api4']);
});

test('gh errors: redacted everywhere and no notification; a config error notifies once', async () => {
  const api = makeRepo('api5', { pipeline: false });
  setPrs('api5', [prRow(3, 'OPEN')]);
  writeFileSync(path.join(ghData('api5'), 'fail-pr-3'), 'HTTP 401 https://api.example.test/x?token=abc');
  const web = makeRepo('web5', { plans: { 'gh-down': planText(['api5 PR #3 merged']), 'no-such': planText(['nope PR #1 merged']) } });
  register([{ name: 'api5', root: api }, { name: 'web5', root: web }]);
  const p = await settle(async () => { const x = await plan('web5', 'gh-down'); return x.waits[0].error && x; }, 'the gh error');
  assert.match(p.waits[0].error, /HTTP 401/);
  assert.doesNotMatch(JSON.stringify(p.waits), /abc/);
  const ev = await settle(async () => { const e = await events('web5'); return ofType(e, 'wait-error').length >= 2 && e; }, 'two wait-error events');
  assert.doesNotMatch(JSON.stringify(ev), /abc/);
  assert.deepEqual(ofType(ev, 'wait-error').find((e) => e.slug === 'no-such').reason, 'unknown project');
  await settle(() => notes().some((l) => l.includes('-title web5 · cannot start by itself -subtitle ') && l.includes('-message unknown project')
    && l.includes('?sel=web5%2Fno-such')), 'the config error notification');
  await ticks(3);
  await quiet();
  assert.equal(notes().filter((l) => l.includes('no-such')).length, 1, 'notified once');
  assert.equal(notes().filter((l) => l.includes('gh-down')).length, 0, 'a passing gh error does not notify');
  unlinkSync(path.join(ghData('api5'), 'fail-pr-3'));
  await settle(async () => (await plan('web5', 'gh-down')).waits[0].error === null, 'the error to go');
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api5', 'web5']);
});

test('a failed auto-start is reported with redacted text and a notification, and is not retried', async () => {
  const api = makeRepo('api7', { pipeline: false });
  setPrs('api7', [prRow(1, 'MERGED')]);
  const script = PIPE_SCRIPT.replace(/\n$/, '') + `\necho "SKIP: skipped.md is not on origin/main https://x.test/?token=abc ${'x'.repeat(2000)}"\nexit 0\n`;
  const web = makeRepo('web7', { plans: { skipped: planText(['api7 PR #1 merged']) }, script });
  register([{ name: 'api7', root: api }, { name: 'web7', root: web }]);
  const ev = await settle(async () => { const e = await events('web7'); return ofType(e, 'auto-launch-failed').length && e; }, 'auto-launch-failed');
  const failed = ofType(ev, 'auto-launch-failed')[0];
  assert.match(failed.output, /^SKIP: skipped\.md is not on origin\/main/);
  assert.doesNotMatch(failed.output, /abc/);
  assert.ok(failed.output.length <= 500);
  await settle(() => notes().some((l) => l.includes('-title web7 · did not start -subtitle ') && l.includes('-message SKIP: skipped.md is not on origin/main') && l.includes('%2Fskipped')), 'the notification');
  await ticks(3);
  await quiet();
  assert.equal(argsOf(web).length, 1, 'no second launch');
  assert.equal(ofType(await events('web7'), 'auto-launch').length, 1);
});

test('a failed start whose Waits for lines change is checked again and starts once; a plan with a worktree or a run report keeps its failed start (#395 D1)', async () => {
  const api = makeRepo('fs1-api', { pipeline: false });
  setPrs('fs1-api', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  // the first call for each plan file prints a preflight SKIP line (a failed start); later calls log their arguments
  const script = PIPE_SCRIPT.replace('echo "$*"', 'd="$(dirname "$0")"\necho "$*" >> "$d/calls.log"\ns=""\n'
    + 'for a in "$@"; do case "$a" in *.md) if [ ! -f "$d/skipped-$a" ]; then touch "$d/skipped-$a"; echo "SKIP: preflight failed for $a — test"; s=1; fi ;; esac; done\n'
    + 'if [ -n "$s" ]; then exit 0; fi\necho "$*"');
  const web = makeRepo('fs1-web', { plans: { w: planText(['fs1-api PR #1 merged']), g: planText(['fs1-api PR #1 merged']), r: planText(['fs1-api PR #1 merged']) }, script });
  const calls = (file) => { const f = path.join(web, '.claude', 'scripts', 'calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter((l) => l.split(' ').includes(file)) : []; };
  try {
    register([{ name: 'fs1-api', root: api }, { name: 'fs1-web', root: web }]);
    await settle(async () => ofType(await events('fs1-web'), 'auto-launch-failed').length === 3, 'three failed starts');
    const rec = watchJson('fs1-web').launched;
    assert.deepEqual([rec.w.state, rec.w.waits, rec.g.state, rec.r.state], ['failed', ['fs1-api PR #1 merged'], 'failed', 'failed'], 'the start record keeps the lines');
    const sha = createHash('sha256').update(readFileSync(path.join(web, '.plans', 'w.md'), 'utf8')).digest('hex').slice(0, 16);
    assert.equal(rec.w.hash, sha, 'the start record keeps the hash of the plan text');
    // a failed start whose lines do not change: no second call
    await ticks(3);
    await quiet();
    assert.deepEqual([calls('w.md').length, calls('g.md').length, calls('r.md').length], [1, 1, 1], 'no second launcher call');
    assert.deepEqual(argsOf(web), []);
    // g gets a run worktree and r a run report: their records stay when their lines change (D1 guards)
    mkdirSync(path.join(tmp, 'worktrees', 'fs1-web', 'g'), { recursive: true });
    report(web, 'r', 'FAILED: implement');
    writeFileSync(path.join(web, '.plans', 'g.md'), planText(['fs1-api PR #2 merged']));
    writeFileSync(path.join(web, '.plans', 'r.md'), planText(['fs1-api PR #2 merged']));
    writeFileSync(path.join(web, '.plans', 'w.md'), planText(['fs1-api PR #2 merged']));
    assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the new start of w'), ['--to-pr w.md']);
    await ticks(3);
    await quiet();
    const ev = await events('fs1-web');
    assert.deepEqual(ofType(ev, 'auto-launch-reset').map((e) => [e.slug, e.was, e.conditions]),
      [['w', ['fs1-api PR #1 merged'], ['fs1-api PR #2 merged']]], 'one reset, of w only');
    assert.deepEqual(ofType(ev, 'wait-met').filter((e) => e.slug === 'w').map((e) => e.conditions).slice(-1), [['fs1-api PR #2 merged']]);
    assert.equal(ofType(ev, 'wait-met').filter((e) => e.slug === 'w' && e.conditions[0] === 'fs1-api PR #2 merged').length, 1, 'one wait-met of the new lines');
    assert.deepEqual([calls('w.md').length, calls('g.md').length, calls('r.md').length], [2, 1, 1], 'exactly one new call of w, none of g or r');
    assert.deepEqual(argsOf(web), ['--to-pr w.md']);
    assert.equal(watchJson('fs1-web').launched.g.state, 'failed', 'the worktree guard keeps the record of g');
    assert.equal(watchJson('fs1-web').launched.r.state, 'failed', 'the run report guard keeps the record of r');
  } finally { unregister(['fs1-api', 'fs1-web']); }
});

test('a failed start of an old record (no waits key) or of a go plan (waits null) resets when the plan has other lines (#395 D1)', async () => {
  const api = makeRepo('fs2-api', { pipeline: false });
  setPrs('fs2-api', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  const web = makeRepo('fs2-web', { plans: { o: planText(['fs2-api PR #2 merged']), n: planText(['fs2-api PR #2 merged']) } });
  const at = new Date(Date.now() - 3600 * 1000).toISOString();
  // o: an old record with no waits key, its lines only in watch.json waits; n: the failed start of a go plan
  mkdirSync(stateDir('fs2-web'), { recursive: true });
  writeFileSync(path.join(stateDir('fs2-web'), 'watch.json'), JSON.stringify({
    launched: { o: { at, mode: 'pr', state: 'failed' }, n: { at, mode: 'pr', state: 'failed', hash: '0000000000000000', waits: null } },
    waits: { o: [{ text: 'fs2-api PR #1 merged', met: true, error: null }] },
  }));
  try {
    register([{ name: 'fs2-api', root: api }, { name: 'fs2-web', root: web }]);
    await settle(() => argsOf(web).length === 2, 'the new starts of o and n');
    await ticks(3);
    await quiet();
    const resets = ofType(await events('fs2-web'), 'auto-launch-reset').map((e) => [e.slug, e.was, e.conditions]).sort();
    assert.deepEqual(resets, [['n', [], ['fs2-api PR #2 merged']], ['o', ['fs2-api PR #1 merged'], ['fs2-api PR #2 merged']]]);
    assert.deepEqual(argsOf(web).sort(), ['--to-pr n.md', '--to-pr o.md'], 'one new call of each plan');
  } finally { unregister(['fs2-api', 'fs2-web']); }
});

// a pipeline repo `name` with a local bare origin and one pushed commit; its plans stay local unless `pushed` names them
const originRepo = (name, plans, script) => {
  const root = makeRepo(name, { plans, ...(script ? { script } : {}) });
  const origin = path.join(tmp, name + '-origin.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  git(root, 'push', '-q', '-u', 'origin', 'main');
  return { root, origin };
};

test('a met plan that is not on origin waits for the push, then starts once (#313)', async () => {
  const api = makeRepo('ps1-api', { pipeline: false });
  setPrs('ps1-api', [prRow(1, 'MERGED')]);
  const text = planText(['ps1-api PR #1 merged']);
  const web = originRepo('ps1-web', { met: text });
  setPrs('ps1-web', []);
  try {
    register([{ name: 'ps1-api', root: api }, { name: 'ps1-web', root: web.root }]);
    assert.equal(await settle(() => watchJson('ps1-web')?.pushWaits?.met, 'the push wait'), 'waits for the push to origin/main');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'a plan that is not on origin does not start');
    assert.equal((await plan('ps1-web', 'met')).pushWait, 'waits for the push to origin/main');
    assert.deepEqual(ofType(await events('ps1-web'), 'auto-launch-failed'), [], 'no launcher skip');
    // the push comes from another clone: only the watcher's fetch sees it
    const other = path.join(tmp, 'ps1-web-other');
    git(tmp, 'clone', '-q', web.origin, other);
    mkdirSync(path.join(other, '.plans'), { recursive: true });
    writeFileSync(path.join(other, '.plans', 'met.md'), text);
    git(other, 'add', '.plans/met.md'); git(other, 'commit', '-qm', 'plan met'); git(other, 'push', '-q', 'origin', 'main');
    assert.deepEqual(await settle(() => argsOf(web.root).length && argsOf(web.root), 'the start after the push'), ['--to-pr met.md']);
    assert.equal(await settle(() => !watchJson('ps1-web')?.pushWaits?.met, 'the push wait to go'), true);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr met.md'], 'started once');
  } finally { unregister(['ps1-api', 'ps1-web']); }
});

test('a start skipped as not on origin starts again at the next check (#313)', async () => {
  const api = makeRepo('ps2-api', { pipeline: false });
  setPrs('ps2-api', [prRow(1, 'MERGED')]);
  // the launcher counts its calls; its first call prints the real launcher SKIP line and exits 0, later calls log their arguments
  const skipOnce = 'd="$(dirname "$0")"\nn=$(cat "$d/count" 2>/dev/null || echo 0)\necho $((n + 1)) > "$d/count"\n'
    + 'if [ ! -f "$d/skipped" ]; then touch "$d/skipped"; echo "SKIP: plan not on origin/main: .plans/again.md — push it first"; exit 0; fi\n';
  const script = PIPE_SCRIPT.replace('echo "$*"', skipOnce + 'echo "$*"');
  const web = originRepo('ps2-web', { again: planText(['ps2-api PR #1 merged']) }, script);
  git(web.root, 'add', '.plans/again.md'); git(web.root, 'commit', '-qm', 'plan again'); git(web.root, 'push', '-q', 'origin', 'main');
  setPrs('ps2-web', []);
  const count = () => { try { return Number(readFileSync(path.join(web.root, '.claude', 'scripts', 'count'), 'utf8').trim()); } catch { return 0; } };
  try {
    register([{ name: 'ps2-api', root: api }, { name: 'ps2-web', root: web.root }]);
    const ev = await settle(async () => { const e = ofType(await events('ps2-web'), 'auto-launch-failed'); return e.length && e; }, 'auto-launch-failed');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].retry, true);
    assert.match(ev[0].output, /^SKIP: plan not on origin\/main: \.plans\/again\.md/);
    await settle(() => notes().some((l) => l.includes('-title ps2-web · did not start -subtitle ') && l.includes('starts again after the push')
      && l.includes('%2Fagain')), 'the retry notification');
    await settle(() => count() >= 2 && argsOf(web.root).length === 1, 'the second start');
    assert.ok(['pending', 'started'].includes(watchJson('ps2-web').launched.again.state), 'the second start is not failed');
    await ticks(3);
    await quiet();
    assert.equal(count(), 2, 'two launcher calls only');
    assert.deepEqual(argsOf(web.root), ['--to-pr again.md']);
    assert.equal(ofType(await events('ps2-web'), 'auto-launch-failed').length, 1);
  } finally { unregister(['ps2-api', 'ps2-web']); }
});

test('a launcher that always skips as not on origin is tried again 3 times only, then the start stays failed (#313)', async () => {
  const api = makeRepo('ps4-api', { pipeline: false });
  setPrs('ps4-api', [prRow(1, 'MERGED')]);
  // the plan is on origin, so the push check lets it start, but the launcher always prints the skip line
  const skipAlways = 'd="$(dirname "$0")"\nn=$(cat "$d/count" 2>/dev/null || echo 0)\necho $((n + 1)) > "$d/count"\n'
    + 'echo "SKIP: plan not on origin/main: .plans/stuck.md — push it first"; exit 0\n';
  const script = PIPE_SCRIPT.replace('echo "$*"', skipAlways + 'echo "$*"');
  const web = originRepo('ps4-web', { stuck: planText(['ps4-api PR #1 merged']) }, script);
  git(web.root, 'add', '.plans/stuck.md'); git(web.root, 'commit', '-qm', 'plan stuck'); git(web.root, 'push', '-q', 'origin', 'main');
  setPrs('ps4-web', []);
  const count = () => { try { return Number(readFileSync(path.join(web.root, '.claude', 'scripts', 'count'), 'utf8').trim()); } catch { return 0; } };
  try {
    register([{ name: 'ps4-api', root: api }, { name: 'ps4-web', root: web.root }]);
    await settle(() => watchJson('ps4-web')?.launched?.stuck?.state === 'failed', 'the failed start after the retries');
    await ticks(3);
    await quiet();
    assert.equal(count(), 4, 'one start and 3 retries');
    const ev = ofType(await events('ps4-web'), 'auto-launch-failed');
    assert.deepEqual([ev.filter((e) => e.retry).length, ev.filter((e) => !e.retry).length], [3, 1], 'three retries, then one failed start');
  } finally { unregister(['ps4-api', 'ps4-web']); }
});

test('a project with no auto-pipeline.sh keeps no push wait in watch.json (#313)', async () => {
  const root = makeRepo('ps3-web', { pipeline: false, plans: { met: planText(['ps3-api PR #1 merged']) } });
  setPrs('ps3-web', []);
  // a push wait of the time when the project still had its launcher
  mkdirSync(stateDir('ps3-web'), { recursive: true });
  writeFileSync(path.join(stateDir('ps3-web'), 'watch.json'), JSON.stringify({ pushWaits: { met: 'waits for the push to origin/main' } }));
  try {
    register([{ name: 'ps3-web', root }]);
    assert.equal(await settle(() => { const w = watchJson('ps3-web'); return !!w?.checkedAt && Object.keys(w.pushWaits || {}).length === 0; },
      'the push wait to go'), true);
    assert.equal((await plan('ps3-web', 'met')).pushWait, null);
  } finally { unregister(['ps3-web']); }
});

test('a plan parked, or its Waits for line removed, while the watcher checks it does not start', async () => {
  const api = makeRepo('api23', { pipeline: false });
  setPrs('api23', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  writeFileSync(path.join(ghData('api23'), 'delay-pr-1'), '1500');
  writeFileSync(path.join(ghData('api23'), 'delay-pr-2'), '1500');
  const web = makeRepo('web23', { plans: { 'park-me': planText(['api23 PR #1 merged']) } });
  const web2 = makeRepo('web23b', { plans: { 'unwait-me': planText(['api23 PR #2 merged']) } });
  register([{ name: 'api23', root: api }, { name: 'web23', root: web }, { name: 'web23b', root: web2 }]);
  const calls = () => { try { return readFileSync(path.join(ghData('api23'), 'calls.log'), 'utf8'); } catch { return ''; } };
  // while gh answers slowly, the owner parks the first plan and removes the line of the second (during the tick)
  const t = tick();
  await until(() => /pulls\/1 /.test(calls()), 'the check of PR #1 to start');
  mkdirSync(stateDir('web23'), { recursive: true });
  writeFileSync(path.join(stateDir('web23'), 'plan-meta.json'), JSON.stringify({ 'park-me': { status: 'parked', tags: [] } }));
  await until(() => /pulls\/2 /.test(calls()), 'the check of PR #2 to start');
  writeFileSync(path.join(web2, '.plans', 'unwait-me.md'), planText([]));
  await t;
  await ticks(1);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'the parked plan did not start');
  assert.deepEqual(argsOf(web2), [], 'the plan without its line did not start');
  unregister(['api23', 'web23', 'web23b']);
});

test('a met plan that chats and is not on origin keeps its push wait on the row (#313 F11)', async () => {
  const api = makeRepo('ps5-api', { pipeline: false });
  setPrs('ps5-api', [prRow(1, 'OPEN')]);
  const web = originRepo('ps5-web', { talk: planText(['ps5-api PR #1 merged']) });
  setPrs('ps5-web', []);
  mkdirSync(path.join(stateDir('ps5-web'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('ps5-web'), 'ask', 'talk.json'), JSON.stringify({ root: true }));
  try {
    register([{ name: 'ps5-api', root: api }, { name: 'ps5-web', root: web.root }]);
    await seen('ps5-web');
    assert.deepEqual(await post('/api/chat/send', { project: 'ps5-web', slug: 'talk', text: 'hold on' }), { ok: true });
    await settle(async () => (await plan('ps5-web', 'talk')).chatting, 'the chat to be busy');
    setPrs('ps5-api', [prRow(1, 'MERGED')]);
    await settle(async () => ofType(await events('ps5-web'), 'wait-met').length, 'wait-met');
    assert.equal(await settle(() => watchJson('ps5-web')?.pushWaits?.talk, 'the push wait while the chat works'), 'waits for the push to origin/main');
    const row = await plan('ps5-web', 'talk');
    assert.equal(row.chatting, true, 'the chat still works');
    assert.equal(row.pushWait, 'waits for the push to origin/main', 'the row keeps the push reason while the plan chats');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'no start while the chat works');
  } finally {
    await post('/api/chat/stop', { project: 'ps5-web', slug: 'talk' });
    unregister(['ps5-api', 'ps5-web']);
  }
});

test('a met plan of a project whose plans folder is not <root>/.plans gets no push hold (#313 B18)', async () => {
  const api = makeRepo('ps6-api', { pipeline: false });
  setPrs('ps6-api', [prRow(1, 'MERGED')]);
  const web = originRepo('ps6-web', {});
  // the plans live in a folder of their own, so the launcher's .plans path check does not apply to them
  const own = path.join(web.root, 'work-plans');
  mkdirSync(path.join(own, 'auto-runs'), { recursive: true });
  writeFileSync(path.join(own, 'own.md'), planText(['ps6-api PR #1 merged']));
  setPrs('ps6-web', []);
  try {
    register([{ name: 'ps6-api', root: api }, { name: 'ps6-web', root: web.root, plansDir: own }]);
    assert.deepEqual(await settle(() => argsOf(web.root).length && argsOf(web.root), 'the start'), ['--to-pr own.md']);
    assert.deepEqual(watchJson('ps6-web').pushWaits || {}, {}, 'no push wait');
  } finally { unregister(['ps6-api', 'ps6-web']); }
});

test('a plan removed and added again gets 3 new retries after a not-on-origin skip (#313 B19)', async () => {
  const api = makeRepo('ps7-api', { pipeline: false });
  setPrs('ps7-api', [prRow(1, 'MERGED')]);
  // launcher calls 1-3 and 5-7 print the skip line, calls 4 and 8 log their arguments
  const skipSome = 'd="$(dirname "$0")"\nn=$(( $(cat "$d/count" 2>/dev/null || echo 0) + 1 ))\necho $n > "$d/count"\n'
    + 'case $n in 4|8) ;; *) echo "SKIP: plan not on origin/main: .plans/back.md — push it first"; exit 0 ;; esac\n';
  const script = PIPE_SCRIPT.replace('echo "$*"', skipSome + 'echo "$*"');
  const text = planText(['ps7-api PR #1 merged']);
  const web = originRepo('ps7-web', { back: text }, script);
  git(web.root, 'add', '.plans/back.md'); git(web.root, 'commit', '-qm', 'plan back'); git(web.root, 'push', '-q', 'origin', 'main');
  setPrs('ps7-web', []);
  const file = path.join(web.root, '.plans', 'back.md');
  try {
    register([{ name: 'ps7-api', root: api }, { name: 'ps7-web', root: web.root }]);
    await settle(() => argsOf(web.root).length === 1, 'the start after 3 retries');
    // the plan goes (its launched record goes too), then comes back: the watcher starts it again
    unlinkSync(file);
    await settle(() => !watchJson('ps7-web')?.launched?.back, 'the launched record to go');
    writeFileSync(file, text);
    await settle(() => argsOf(web.root).length === 2, 'the second start after 3 new retries');
    const ev = ofType(await events('ps7-web'), 'auto-launch-failed');
    assert.deepEqual([ev.filter((e) => e.retry).length, ev.filter((e) => !e.retry).length], [6, 0], 'six retries, no failed start');
  } finally { unregister(['ps7-api', 'ps7-web']); }
});

const DIFFERS = 'the plan on origin/main differs from the local file: push or pull it';
// commits the plan `slug` of the checkout `root` with `text` and pushes it to its origin
const pushPlan = (root, slug, text) => {
  writeFileSync(path.join(root, '.plans', slug + '.md'), text);
  git(root, 'add', '.plans/' + slug + '.md'); git(root, 'commit', '-qm', 'plan ' + slug); git(root, 'push', '-q', 'origin', 'main');
};
const pushWaitOf = async (name, slug) => (await plan(name, slug)).pushWait;

test('a met plan whose local edit is not pushed waits for the push, then starts once (#315)', async () => {
  const api = makeRepo('pd1-api', { pipeline: false });
  setPrs('pd1-api', [prRow(1, 'OPEN')]);
  const web = originRepo('pd1-web', {});
  pushPlan(web.root, 'edit', planText(['pd1-api PR #1 merged']));
  setPrs('pd1-web', []);
  try {
    register([{ name: 'pd1-api', root: api }, { name: 'pd1-web', root: web.root }]);
    await seen('pd1-api');
    await seen('pd1-web');
    const text = planText(['pd1-api PR #1 merged'], 'Do the new thing.');
    writeFileSync(path.join(web.root, '.plans', 'edit.md'), text);
    setPrs('pd1-api', [prRow(1, 'MERGED')]);
    assert.equal(await settle(() => pushWaitOf('pd1-web', 'edit'), 'the push wait'), DIFFERS);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'the old copy on origin does not start');
    assert.equal(await pushWaitOf('pd1-web', 'edit'), DIFFERS);
    pushPlan(web.root, 'edit', text);
    assert.deepEqual(await settle(() => argsOf(web.root).length && argsOf(web.root), 'the start after the push'), ['--to-pr edit.md']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr edit.md'], 'started once');
    assert.equal(await pushWaitOf('pd1-web', 'edit'), null);
  } finally { unregister(['pd1-api', 'pd1-web']); }
});

test('a failed start whose new Waits for lines are not pushed resets, and starts only after the push (#426)', async () => {
  const api = makeRepo('pd2-api', { pipeline: false });
  setPrs('pd2-api', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  // the first call prints a preflight SKIP line (a failed start); each call is in calls.log
  const script = PIPE_SCRIPT.replace('echo "$*"', 'd="$(dirname "$0")"\necho "$*" >> "$d/calls.log"\n'
    + 'if [ ! -f "$d/skipped" ]; then touch "$d/skipped"; echo "SKIP: preflight failed for w.md — test"; exit 0; fi\necho "$*"');
  const web = originRepo('pd2-web', {}, script);
  pushPlan(web.root, 'w', planText(['pd2-api PR #1 merged']));
  setPrs('pd2-web', []);
  const calls = () => { const f = path.join(web.root, '.claude', 'scripts', 'calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').length : 0; };
  try {
    register([{ name: 'pd2-api', root: api }, { name: 'pd2-web', root: web.root }]);
    await settle(async () => ofType(await events('pd2-web'), 'auto-launch-failed').length === 1, 'the failed start');
    const text = planText(['pd2-api PR #2 merged']);
    writeFileSync(path.join(web.root, '.plans', 'w.md'), text);
    await settle(async () => ofType(await events('pd2-web'), 'auto-launch-reset').length === 1, 'the reset');
    assert.equal(await settle(() => pushWaitOf('pd2-web', 'w'), 'the push wait'), DIFFERS);
    await ticks(3);
    await quiet();
    assert.equal(calls(), 1, 'no second launcher call before the push');
    pushPlan(web.root, 'w', text);
    await settle(() => calls() === 2, 'the second start');
    await ticks(3);
    await quiet();
    assert.equal(calls(), 2, 'one second call');
    assert.deepEqual(argsOf(web.root), ['--to-pr w.md']);
  } finally { unregister(['pd2-api', 'pd2-web']); }
});

test('a met plan behind a closed gate whose new Waits for lines are not pushed starts only after the push (#426)', async () => {
  const api = makeRepo('pd3-api', { pipeline: false });
  setPrs('pd3-api', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  const web = originRepo('pd3-web', {});
  pushPlan(web.root, 'met', planText(['pd3-api PR #1 merged']));
  setPrs('pd3-web', []);
  try {
    setLoad(HIGH);
    register([{ name: 'pd3-api', root: api }, { name: 'pd3-web', root: web.root }]);
    await settle(async () => ofType(await events('pd3-web'), 'wait-met').length === 1, 'the met wait');
    const text = planText(['pd3-api PR #2 merged']);
    writeFileSync(path.join(web.root, '.plans', 'met.md'), text);
    await settle(async () => ofType(await events('pd3-web'), 'wait-reset').length === 1, 'the wait reset');
    await resetGate();
    assert.equal(await settle(() => pushWaitOf('pd3-web', 'met'), 'the push wait'), DIFFERS);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'no start of the old copy after the gate opens');
    pushPlan(web.root, 'met', text);
    await settle(() => argsOf(web.root).length, 'the start after the push');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr met.md'], 'started once');
  } finally { await resetGate(); unregister(['pd3-api', 'pd3-web']); }
});

test('a met plan whose newer text is only on origin waits for the pull, also when nothing fetched it (#315)', async () => {
  const api = makeRepo('pd4-api', { pipeline: false });
  setPrs('pd4-api', [prRow(1, 'OPEN')]);
  const web = originRepo('pd4-web', {});
  pushPlan(web.root, 'old', planText(['pd4-api PR #1 merged']));
  setPrs('pd4-web', []);
  try {
    register([{ name: 'pd4-api', root: api }, { name: 'pd4-web', root: web.root }]);
    await seen('pd4-api');
    await seen('pd4-web');
    const other = path.join(tmp, 'pd4-web-other');
    git(tmp, 'clone', '-q', web.origin, other);
    pushPlan(other, 'old', planText(['pd4-api PR #1 merged'], 'Do the newer thing.'));
    assert.notEqual(git(web.root, 'rev-parse', 'origin/main'), git(other, 'rev-parse', 'HEAD'), 'the checkout did not fetch');
    setPrs('pd4-api', [prRow(1, 'MERGED')]);
    assert.equal(await settle(() => pushWaitOf('pd4-web', 'old'), 'the push wait'), DIFFERS);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'no start of a text that the checkout does not have');
    git(web.root, 'pull', '-q', '--ff-only', 'origin', 'main');
    await settle(() => argsOf(web.root).length, 'the start after the pull');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr old.md'], 'started once');
  } finally { unregister(['pd4-api', 'pd4-web']); }
});

test('a met plan does not start after a failed fetch, and starts when origin answers again (#315)', async () => {
  const api = makeRepo('pd5-api', { pipeline: false });
  setPrs('pd5-api', [prRow(1, 'OPEN')]);
  const web = originRepo('pd5-web', {});
  pushPlan(web.root, 'net', planText(['pd5-api PR #1 merged']));
  setPrs('pd5-web', []);
  try {
    register([{ name: 'pd5-api', root: api }, { name: 'pd5-web', root: web.root }]);
    await seen('pd5-api');
    await seen('pd5-web');
    renameSync(web.origin, web.origin + '.away');
    setPrs('pd5-api', [prRow(1, 'MERGED')]);
    const why = 'cannot fetch origin/main: tried again at the next check';
    assert.equal(await settle(() => pushWaitOf('pd5-web', 'net'), 'the fetch hold'), why);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'no start after a failed fetch');
    assert.equal(await pushWaitOf('pd5-web', 'net'), why);
    renameSync(web.origin + '.away', web.origin);
    await settle(() => argsOf(web.root).length, 'the start after the fetch works');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr net.md'], 'started once');
    assert.equal(await pushWaitOf('pd5-web', 'net'), null);
  } finally { unregister(['pd5-api', 'pd5-web']); }
});

test('a met plan whose checkout lost its origin ref stays held while origin is away, then the check fetches it and the plan starts (#315)', async () => {
  const api = makeRepo('pd6-api', { pipeline: false });
  setPrs('pd6-api', [prRow(1, 'OPEN')]);
  const web = originRepo('pd6-web', {});
  pushPlan(web.root, 'ref', planText(['pd6-api PR #1 merged']));
  setPrs('pd6-web', []);
  try {
    register([{ name: 'pd6-api', root: api }, { name: 'pd6-web', root: web.root }]);
    await seen('pd6-api');
    await seen('pd6-web');
    renameSync(web.origin, web.origin + '.away');
    git(web.root, 'update-ref', '-d', 'refs/remotes/origin/main');
    setPrs('pd6-api', [prRow(1, 'MERGED')]);
    await settle(async () => ofType(await events('pd6-web'), 'wait-met').length === 1, 'the met wait');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), [], 'no start while git cannot read the origin copy');
    renameSync(web.origin + '.away', web.origin);
    await settle(() => argsOf(web.root).length, 'the start after the ref is back');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web.root), ['--to-pr ref.md'], 'started once');
    assert.equal(git(web.root, 'rev-parse', 'origin/main'), git(web.root, 'rev-parse', 'HEAD'), 'the check made the ref again');
  } finally { unregister(['pd6-api', 'pd6-web']); }
});

test('a parked plan never starts by itself', async () => {
  const api = makeRepo('api8', { pipeline: false });
  setPrs('api8', [prRow(1, 'MERGED')]);
  const web = makeRepo('web8', { plans: { parked: planText(['api8 PR #1 merged']) } });
  mkdirSync(stateDir('web8'), { recursive: true });
  writeFileSync(path.join(stateDir('web8'), 'plan-meta.json'), JSON.stringify({ parked: { status: 'parked', tags: [] } }));
  register([{ name: 'api8', root: api }, { name: 'web8', root: web }]);
  await settle(async () => ofType(await events('web8'), 'wait-met').length, 'wait-met');
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api8', 'web8']);
});

test('a parent plan with a met Waits for line never starts', async () => {
  try {
    const api = makeRepo('api30', { pipeline: false });
    setPrs('api30', [prRow(1, 'MERGED')]);
    const big = planText(['api30 PR #1 merged']).replace('# Plan: test\n', '# Plan: test\n\n> **Master plan.** No steps.\n');
    const web = makeRepo('web30', { plans: { big } });
    register([{ name: 'api30', root: api }, { name: 'web30', root: web }]);
    await settle(async () => ofType(await events('web30'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the parent plan did not start (#75)');
  } finally { unregister(['api30', 'web30']); }
});

test('a removed Waits for line: the plan waits no more', async () => {
  const api = makeRepo('api9', { pipeline: false });
  setPrs('api9', [prRow(1, 'OPEN')]);
  const web = makeRepo('web9', { plans: { gone: planText(['api9 PR #1 merged']) } });
  register([{ name: 'api9', root: api }, { name: 'web9', root: web }]);
  await seen('web9');
  assert.deepEqual((await plan('web9', 'gone')).waits, [{ text: 'api9 PR #1 merged', met: false, error: null }]);
  writeFileSync(path.join(web, '.plans', 'gone.md'), planText([]));
  assert.equal((await plan('web9', 'gone')).waits, null);
  unregister(['api9', 'web9']);
});

test('short names and plan … merged: waits for the PR on auto/<slug>; a short name two projects have is an error', async () => {
  const api = makeRepo('api10', { pipeline: false, plans: { 'other-slug': '# Plan: other\n' } });
  setPrs('api10', [prRow(4, 'OPEN', { headRefName: 'auto/other-slug' })]);
  const d1 = makeRepo('dup10a', { pipeline: false }), d2 = makeRepo('dup10b', { pipeline: false });
  const web = makeRepo('web10', { plans: { 'by-short': planText(['a10 plan other-slug merged']), 'by-dup': planText(['d10 plan x merged']) } });
  register([{ name: 'api10', root: api, short: 'a10' }, { name: 'dup10a', root: d1, short: 'd10' }, { name: 'dup10b', root: d2, short: 'd10' },
    { name: 'web10', root: web }]);
  const ev = await settle(async () => { const e = await events('web10'); return ofType(e, 'wait-error').length && e; }, 'wait-error');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]), [['by-dup', 'two projects have this short name']]);
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'waits while the PR is open');
  setPrs('api10', [prRow(4, 'MERGED', { headRefName: 'auto/other-slug' })]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr by-short.md']);
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(web), ['--to-pr by-short.md'], 'the short name two projects have never starts');
  unregister(['api10', 'dup10a', 'dup10b', 'web10']);
});

test('plan … merged with a slug that has no plan file and no PR is an error the owner must fix', async () => {
  const api = makeRepo('api10t', { pipeline: false });
  setPrs('api10t', [prRow(4, 'OPEN', { headRefName: 'auto/some-other' })]);
  const web = makeRepo('web10t', { plans: { typo: planText(['api10t plan no-such-slug merged']) } });
  register([{ name: 'api10t', root: api }, { name: 'web10t', root: web }]);
  const ev = await settle(async () => { const e = await events('web10t'); return ofType(e, 'wait-error').length && e; }, 'wait-error');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]), [['typo', 'unknown plan']]);
  await settle(() => notes().some((l) => l.includes(' · cannot start by itself -subtitle ') && l.includes('-message unknown plan') && l.includes('%2Ftypo')), 'the notification');
  await quiet();
  assert.deepEqual(argsOf(web), []);
  unregister(['api10t', 'web10t']);
});

test('the launch gate: a met plan waits while the cap of runs on the computer is full, across projects; a CLEANED report does not count', async () => {
  const api = makeRepo('api11', { pipeline: false });
  setPrs('api11', [prRow(1, 'MERGED')]);
  const other = makeRepo('a11', { plans: { r1: '# Plan: r1\n', r2: '# Plan: r2\n' } });
  const plans = { fifth: planText(['api11 PR #1 merged']), cleaned: '# Plan: cleaned\n', r3: '# Plan: r3\n', r4: '# Plan: r4\n' };
  const web = makeRepo('web11', { plans });
  for (const s of ['r1', 'r2']) fakeRun(other, s);
  for (const s of ['r3', 'r4']) fakeRun(web, s);
  report(web, 'cleaned', 'CLEANED — worktree removed');
  const base = await runningNow();
  try {
    // 2 runs in a11 and 2 in web11 fill the cap: only the sum of both projects closes the gate
    await setCap(base + 4);
    register([{ name: 'api11', root: api }, { name: 'a11', root: other }, { name: 'web11', root: web }]);
    await settle(async () => ofType(await events('web11'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'four runs run in two projects');
    assert.equal(await runningNow(), base + 4, 'the CLEANED report does not count');
    report(other, 'r2', 'PR OPEN — https://example.test/pr/1');
    const beforeStart = Date.now();
    assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr fifth.md']);
    // the watcher's start writes the last start too, so the line waits the gap after it
    const last = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'launch-last.json'), 'utf8')).at;
    assert.ok(last >= beforeStart, 'the auto-start wrote launch-last.json');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), ['--to-pr fifth.md'], 'started once');
  } finally {
    unregister(['api11', 'a11', 'web11']);
    await resetGate();
  }
});

test('a busy chat delays the start until the chat ends', async () => {
  const api = makeRepo('api12', { pipeline: false });
  setPrs('api12', [prRow(1, 'OPEN')]);
  const web = makeRepo('web12', { plans: { chatty: planText(['api12 PR #1 merged']) } });
  mkdirSync(path.join(stateDir('web12'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('web12'), 'ask', 'chatty.json'), JSON.stringify({ root: true }));
  register([{ name: 'api12', root: api }, { name: 'web12', root: web }]);
  await seen('web12');
  assert.deepEqual(await post('/api/chat/send', { project: 'web12', slug: 'chatty', text: 'hold on' }), { ok: true });
  await settle(async () => (await plan('web12', 'chatty')).chatting, 'the chat to be busy');
  setPrs('api12', [prRow(1, 'MERGED')]);
  await settle(async () => ofType(await events('web12'), 'wait-met').length, 'wait-met');
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'no start while the chat works');
  assert.deepEqual(await post('/api/chat/stop', { project: 'web12', slug: 'chatty' }), { ok: true });
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr chatty.md']);
  unregister(['api12', 'web12']);
});

test('/api/events: oldest first, limits, bad lines, bad projects and cross-site requests', async () => {
  const quiet = makeRepo('quiet21', { pipeline: false });
  register([{ name: 'quiet21', root: quiet }]);
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${port}/api/events?project=quiet21`)).json(), { events: [] });
  unregister(['quiet21']);
  const get = (q) => fetch(`http://127.0.0.1:${port}/api/events?project=web1${q}`);
  const all = (await (await get('&limit=1000')).json()).events;
  assert.ok(all.length >= 2);
  assert.deepEqual([...all].sort((x, y) => Date.parse(x.at) - Date.parse(y.at)).map((e) => e.at), all.map((e) => e.at), 'oldest first');
  assert.deepEqual((await (await get('&limit=1')).json()).events, all.slice(-1));
  assert.equal((await (await get('&limit=0')).json()).events.length, all.length);
  assert.equal((await (await get('&limit=abc')).json()).events.length, all.length);
  assert.equal((await (await get('&limit=5000')).json()).events.length, all.length);
  appendFileSync(path.join(stateDir('web1'), 'events.jsonl'), 'not json\n');
  assert.equal((await (await get('')).json()).events.length, all.length, 'a bad line is skipped');
  for (const q of ['nope', '../../x']) {
    const r = await fetch(`http://127.0.0.1:${port}/api/events?project=${q}`);
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { error: 'bad project' });
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/events?project=web1`, { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('a restart keeps the state: no repeated events or launches, and started plans show no waits', async () => {
  const count = async () => {
    const out = {};
    for (const n of ['api1', 'web1r', 'web7'])
      for (const e of await events(n)) if (['pr-merged', 'wait-met', 'wait-error', 'auto-launch', 'auto-launch-failed'].includes(e.type))
        out[n + ' ' + e.type] = (out[n + ' ' + e.type] || 0) + 1;
    return out;
  };
  try {
    // the plan starts in this test: a start with no run report counts as failed after 10 minutes (PENDING_MS), and the file
    // can run that long, so a start of an earlier test could fail between the two counts. PR #7 is merged since the first test
    const again = makeRepo('web1r', { plans: { again: planText(['api1 PR #7 merged']) } });
    register([{ name: 'web1r', root: again }]);
    await settle(() => argsOf(again).length === 1, 'the launch');
    const before = await count();
    assert.deepEqual([before['web1r auto-launch'], before['web1r wait-met']], [1, 1]);
    await restartMain();
    assert.equal((await plan('web1r', 'again')).waits, null, 'an auto-launched plan shows no waits chip');
    assert.equal((await plan('web7', 'skipped')).waits, null, 'a failed auto-start shows no chip');
    await ticks(4);
    await quiet();
    assert.deepEqual(await count(), before);
    assert.deepEqual(argsOf(again), ['--to-pr again.md']);
    assert.equal(argsOf(path.join(tmp, 'web7')).length, 1);
  } finally {
    // the last test that reads them: the main watcher reads every registered project on each tick
    unregister(['api1', 'web1', 'web1r', 'api7', 'web7']);
  }
});

