import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('a met plan starts while a running run changes the same files', async () => {
  const api = makeRepo('api31', { pipeline: false });
  setPrs('api31', [prRow(1, 'OPEN')]);
  setPrs('web31', []);
  const web = makeRepo('web31', { plans: { alpha: planText(['api31 PR #1 merged']), 'run-z': '# Plan: run-z\n' } });
  report(web, 'run-z', 'RUNNING');
  lanesFake(web, { plans: [laneE('alpha', ['apps/x.mjs'], [{ slug: 'run-z', state: 'in-flight', files: ['apps/x.mjs'] }]), laneE('run-z', ['apps/x.mjs'])] });
  register([{ name: 'api31', root: api }, { name: 'web31', root: web }]);
  await seen('api31');
  await seen('web31');
  setPrs('api31', [prRow(1, 'MERGED')]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the start of alpha'), ['--to-pr alpha.md']);
  assert.equal((await plan('web31', 'run-z')).run.status, 'RUNNING', 'run-z still runs');
  unregister(['api31', 'web31']);
});

test('an edited Waits for line on a met plan resets met, and the new line is checked', async () => {
  const api = makeRepo('api33', { pipeline: false });
  setPrs('api33', [prRow(1, 'MERGED'), prRow(2, 'OPEN')]);
  const web = makeRepo('web33', { plans: { edit: planText(['api33 PR #1 merged']) } });
  mkdirSync(stateDir('web33'), { recursive: true });
  writeFileSync(path.join(stateDir('web33'), 'plan-meta.json'), JSON.stringify({ edit: { status: 'parked', tags: [] } }));
  register([{ name: 'api33', root: api }, { name: 'web33', root: web }]);
  await settle(async () => ofType(await events('web33'), 'wait-met').length, 'wait-met');
  await settle(() => watchJson('web33')?.met?.edit === true, 'met.edit');
  assert.deepEqual(watchJson('web33').waits.edit, [{ text: 'api33 PR #1 merged', met: true, error: null }]);

  writeFileSync(path.join(web, '.plans', 'edit.md'), planText(['api33 PR #2 merged']));
  const [reset] = await settle(async () => { const r = ofType(await events('web33'), 'wait-reset'); return r.length && r; }, 'wait-reset');
  assert.equal(reset.slug, 'edit');
  assert.deepEqual(reset.was, ['api33 PR #1 merged']);
  assert.deepEqual(reset.conditions, ['api33 PR #2 merged']);
  const wj = watchJson('web33');
  assert.equal(wj.met.edit, undefined);
  assert.deepEqual(wj.waits.edit, [{ text: 'api33 PR #2 merged', met: false, error: null }]);

  writeFileSync(path.join(stateDir('web33'), 'plan-meta.json'), JSON.stringify({}));
  await ticks(3);
  await quiet();
  assert.deepEqual(argsOf(web), [], 'the new condition is not met');
  assert.equal(ofType(await events('web33'), 'wait-reset').length, 1, 'one reset');

  setPrs('api33', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the start'), ['--to-pr edit.md']);
  assert.equal(ofType(await events('web33'), 'wait-met').length, 2, 'a second wait-met for the new line');
  unregister(['api33', 'web33']);
});

test('the saved waits show on a server without the watcher lock', async () => {
  const api = makeRepo('api38', { pipeline: false });
  setPrs('api38', [prRow(1, 'MERGED')]);
  const web = makeRepo('web38', { plans: { 'parked-met': planText(['api38 PR #1 merged']) } });
  mkdirSync(stateDir('web38'), { recursive: true });
  writeFileSync(path.join(stateDir('web38'), 'plan-meta.json'), JSON.stringify({ 'parked-met': { status: 'parked', tags: [] } }));
  register([{ name: 'api38', root: api }, { name: 'web38', root: web }]);
  await settle(() => watchJson('web38')?.met?.['parked-met'] === true, 'met');
  const main = (await plan('web38', 'parked-met')).waits;
  assert.deepEqual(main, [{ text: 'api38 PR #1 merged', met: true, error: null }]);
  const p = await freePort(), q = await freePort();
  const s = await startServer(envFor(home, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  try {
    assert.deepEqual((await plan('web38', 'parked-met', p)).waits, main, 'the saved result, not "not met"');
  } finally { await stop(s); }
  unregister(['api38', 'web38']);
});

test('an old watch.json keeps met with no reset; a plan with no Waits for line loses met and waits, with no event', async () => {
  const api = makeRepo('api40', { pipeline: false });
  setPrs('api40', [prRow(1, 'OPEN')]);
  const web = makeRepo('web40', { plans: { kept: planText(['api40 PR #1 merged']), unwaited: '# Plan: unwaited\n' } });
  mkdirSync(stateDir('web40'), { recursive: true });
  writeFileSync(path.join(stateDir('web40'), 'plan-meta.json'), JSON.stringify({ kept: { status: 'parked', tags: [] } }));
  const at = new Date().toISOString();
  // kept: met in a watch.json from before (no waits entry); unwaited: met and waits, but its plan has no Waits for line
  writeFileSync(path.join(stateDir('web40'), 'watch.json'), JSON.stringify({ prs: null, outcomes: null, launched: {}, errors: {}, since: at, checkedAt: null,
    met: { kept: true, unwaited: true },
    waits: { unwaited: [{ text: 'api40 PR #1 merged', met: true, error: null }] } }));
  register([{ name: 'api40', root: api }, { name: 'web40', root: web }]);
  await settle(() => watchJson('web40')?.waits?.kept, 'the first check of kept');
  await ticks(2);
  await quiet();
  const w = watchJson('web40');
  assert.equal(w.met.kept, true, 'met counts at any age: no waits entry means no reset');
  assert.deepEqual(w.waits.kept, [{ text: 'api40 PR #1 merged', met: false, error: null }]);
  assert.equal(w.met.unwaited, undefined);
  assert.equal(w.waits.unwaited, undefined);
  assert.deepEqual((await events('web40')).filter((e) => ['wait-reset', 'wait-met'].includes(e.type)), []);
  assert.deepEqual(argsOf(web), []);
  unregister(['api40', 'web40']);
});

test('submodule condition: starts when the pointer on origin/<base> contains the commit; bad ones are errors', async () => {
  const contracts = path.join(tmp, 'contracts.git'), work = path.join(tmp, 'contracts-work');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', contracts);
  git(tmp, 'init', '-q', '-b', 'main', work);
  writeFileSync(path.join(work, 'a.txt'), '1'); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'c1');
  const c1 = git(work, 'rev-parse', 'HEAD');
  writeFileSync(path.join(work, 'a.txt'), '2'); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'c2');
  const c2 = git(work, 'rev-parse', 'HEAD');
  git(work, 'remote', 'add', 'origin', contracts); git(work, 'push', '-q', 'origin', 'main');

  const web = makeRepo('web13', { plans: {
    'sub-wait': planText(['submodule contracts contains ' + c2.slice(0, 9)]),
    'sub-none': planText(['submodule nothere contains ' + c2.slice(0, 9)]),
    'sub-bad': planText(['submodule contracts contains 0000000']),
  } });
  const origin = path.join(tmp, 'web13-origin.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(web, 'init', '-q', '-b', 'main');
  git(web, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', contracts, 'contracts');
  git(path.join(web, 'contracts'), 'checkout', '-q', c1);
  // the plans go to origin too: a met plan that is not on origin/main waits for the push (#313)
  git(web, 'add', 'contracts', '.gitmodules', '.plans'); git(web, 'commit', '-qm', 'pointer at c1');
  git(web, 'remote', 'add', 'origin', origin); git(web, 'push', '-q', '-u', 'origin', 'main');
  setPrs('web13', []);
  register([{ name: 'web13', root: web }]);

  const ev = await settle(async () => { const e = await events('web13'); return ofType(e, 'wait-error').length >= 2 && e; }, 'two wait-errors');
  assert.deepEqual(ofType(ev, 'wait-error').map((e) => [e.slug, e.reason]).sort(),
    [['sub-bad', 'commit not found (unknown or ambiguous)'], ['sub-none', 'submodule not initialized in the main checkout']]);
  await settle(() => notes().some((l) => l.includes(' · cannot start by itself -subtitle ') && l.includes('-message commit not found') && l.includes('%2Fsub-bad')), 'the notification');
  assert.deepEqual((await plan('web13', 'sub-wait')).waits[0].met, false);
  await quiet();
  assert.deepEqual(argsOf(web), []);

  // the pointer moves to c2 on origin/main, from another clone
  const other = path.join(tmp, 'web13-other');
  git(tmp, 'clone', '-q', origin, other);
  git(other, 'update-index', '--cacheinfo', '160000,' + c2 + ',contracts');
  git(other, 'commit', '-qm', 'pointer at c2'); git(other, 'push', '-q');
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr sub-wait.md']);
  await ticks(2);
  await quiet();
  assert.equal(argsOf(web).length, 1, 'the bad conditions never start');
  unregister(['web13']);
});

test('a gh error skips only the PR part: run outcome events still come', async () => {
  const web = makeRepo('web14', { plans: { run: '# Plan: run\n' } });
  writeFileSync(path.join(ghData('web14'), 'fail-list'), 'HTTP 502');
  report(web, 'run', 'RUNNING');
  register([{ name: 'web14', root: web }]);
  await settle(() => watchJson('web14')?.outcomes, 'the first tick');
  report(web, 'run', 'PR OPEN — https://example.test/pr/2');
  const ev = await settle(async () => { const e = await events('web14'); return ofType(e, 'run-outcome').length && e; }, 'run-outcome');
  assert.deepEqual(ofType(ev, 'run-outcome').map((e) => [e.slug, e.outcome, e.previous]), [['run', 'needs-you', 'running']]);
  assert.equal(watchJson('web14').prs, null, 'no PR state without a PR list');
  unregister(['web14']);
});

test('a generic project: a Waits for line says it needs auto-pipeline.sh and nothing starts', async () => {
  const api = makeRepo('api15', { pipeline: false });
  setPrs('api15', [prRow(1, 'MERGED')]);
  const gen = makeRepo('gen15', { pipeline: false, plans: { generic: planText(['api15 PR #1 merged']) } });
  register([{ name: 'api15', root: api }, { name: 'gen15', root: gen }]);
  const p = await settle(async () => { const x = await plan('gen15', 'generic'); return x.waits[0].error && x; }, 'the error');
  assert.match(p.waits[0].error, /auto-pipeline\.sh/);
  assert.equal(p.waits[0].met, false);
  assert.equal(ofType(await events('gen15'), 'auto-launch').length, 0);
  unregister(['api15', 'gen15']);
});

test('a button merge is not pulled twice; a failed button merge leaves the pull to the watcher', async () => {
  const api = makeRepo('api16', { pipeline: false });
  setPrs('api16', [prRow(7, 'OPEN'), prRow(8, 'OPEN')]);
  const web = makeRepo('web16', { plans: { 'after-button': planText(['api16 PR #7 merged']) } });
  register([{ name: 'api16', root: api }, { name: 'web16', root: web }]);
  await seen('api16');
  const r = await post('/api/pr-action', { project: 'api16', slug: 'x', number: 7, action: 'merge', method: 'squash', head: 'b'.repeat(40) });
  assert.equal(r.ok, true, JSON.stringify(r));
  setPrs('api16', [prRow(7, 'MERGED'), prRow(8, 'OPEN')]);   // GitHub now says merged
  const ev = await settle(async () => ofType(await events('api16'), 'pr-merged')[0], 'pr-merged #7');
  assert.equal(ev.pull, 'Pull left to the merge button.');
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--to-pr after-button.md']);

  writeFileSync(path.join(ghData('api16'), 'fail-merge'), 'merge refused');
  const r2 = await post('/api/pr-action', { project: 'api16', slug: 'x', number: 8, action: 'merge', method: 'squash', head: 'b'.repeat(40) });
  assert.equal(r2.ok, false);
  unlinkSync(path.join(ghData('api16'), 'fail-merge'));
  setPrs('api16', [prRow(7, 'MERGED'), prRow(8, 'MERGED')]);
  const ev8 = await settle(async () => ofType(await events('api16'), 'pr-merged').find((e) => e.number === 8), 'pr-merged #8');
  assert.match(ev8.pull, /^Not pulled: .* is not a git repository\.$/, 'the watcher tried the pull itself');
  unregister(['api16', 'web16']);
});

test('a plan moved back from done/ does not start again', async () => {
  const api = makeRepo('api17', { pipeline: false });
  setPrs('api17', [prRow(1, 'MERGED')]);
  const web = makeRepo('web17', { plans: { again: planText(['api17 PR #1 merged']) } });
  register([{ name: 'api17', root: api }, { name: 'web17', root: web }]);
  await settle(() => argsOf(web).length, 'the launch');
  await settle(async () => (await plan('web17', 'again')).launch === null, 'the launcher to finish');
  assert.equal((await post('/api/archive', { project: 'web17', slug: 'again' })).ok, true);
  await settle(() => watchJson('web17')?.launched?.again?.state === 'started', 'the record to say started');
  assert.equal((await post('/api/unarchive', { project: 'web17', slug: 'again' })).ok, true);
  await ticks(3);
  await quiet();
  assert.equal(argsOf(web).length, 1);
  assert.equal((await plan('web17', 'again')).waits, null);
  unregister(['api17', 'web17']);
});

test('a merge on GitHub pulls the main checkout, and the run worktrees stay', async () => {
  const api = makeRepo('api18', { pipeline: false });
  const origin = path.join(tmp, 'api18-origin.git'), other = path.join(tmp, 'api18-other');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(api, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(api, 'README.md'), 'api\n');
  git(api, 'add', 'README.md'); git(api, 'commit', '-qm', 'base');
  git(api, 'remote', 'add', 'origin', origin); git(api, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'merged.txt'), 'x');
  git(other, 'add', '-A'); git(other, 'commit', '-qm', 'merged'); git(other, 'push', '-q');
  const wt = path.join(tmp, 'worktrees', 'api18', 'some-plan');
  mkdirSync(wt, { recursive: true });
  setPrs('api18', [prRow(7, 'OPEN', { headRefName: 'auto/some-plan' })]);
  register([{ name: 'api18', root: api }]);
  await seen('api18');
  setPrs('api18', [prRow(7, 'MERGED', { headRefName: 'auto/some-plan' })]);
  const ev = await settle(async () => ofType(await events('api18'), 'pr-merged')[0], 'pr-merged');
  assert.match(ev.pull, /^Pulled main/);
  assert.ok(existsSync(path.join(api, 'merged.txt')), 'the main checkout was pulled');
  assert.ok(existsSync(wt), 'the worktree is not removed');
  unregister(['api18']);
});

test('run outcome events, and one notification per outcome change with a link to the plan', async () => {
  const web = makeRepo('web19', { plans: { a: '# Plan: a\n', b: '# Plan: b\n' } });
  setPrs('web19', [prRow(4, 'OPEN', { headRefName: 'auto/b' })]);
  report(web, 'a', 'RUNNING');
  report(web, 'b', 'RUNNING');
  register([{ name: 'web19', root: web }]);
  await settle(() => watchJson('web19')?.outcomes, 'the first tick');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=web19%2F' + slug));
  report(web, 'a', 'PR OPEN — https://example.test/pr/3');
  await settle(async () => ofType(await events('web19'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'needs-you'), 'needs-you');
  await settle(() => lines('a').length === 1, 'the first notification');
  // read like a tab: project and what happened in the title, the plan under it, no link in the text
  assert.match(lines('a')[0], new RegExp('-title web19 · your turn -subtitle a -message PR OPEN -open http://127.0.0.1:' + port + '/\\?sel=web19%2Fa'));
  report(web, 'a', 'FAILED: test');
  await settle(async () => ofType(await events('web19'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'failed'), 'failed');
  await settle(() => lines('a').length === 2, 'the second notification');
  assert.match(lines('a')[1], /-title web19 · run failed -subtitle a -message FAILED: test -open/);

  report(web, 'b', 'COMMITTED — READY TO PUSH');
  await settle(() => lines('b').length === 1, 'the COMMITTED notification');
  report(web, 'b', 'PR OPEN — https://example.test/pr/4');
  await settle(() => lines('b').length === 2, 'the PR OPEN notification');
  assert.match(lines('b')[1], /-title web19 · your turn · PR #4 -subtitle b -message PR OPEN -open/);
  assert.doesNotMatch(notes().join('\n'), /example\.test/, 'no link in a notification text');
  await ticks(3);
  await quiet();
  assert.equal(lines('a').length, 2);
  assert.equal(lines('b').length, 2, 'never two for one change');
  unregister(['web19']);
});

test('a run event names the issues the run opened, once per issue; the plan state lists them', async () => {
  const web = makeRepo('web77', { plans: { a: '# Plan: a\n\n- **Tickets**: #202\n- **Sprint**: lang-demo\n' } });
  const opened = (...n) => n.map((k) => '- 13:06:30 — ticket opened: D' + k + ' https://github.com/Example/acme-api/issues/' + (380 + k) + '\n').join('');
  const write = (status, lines = '') => writeFileSync(path.join(web, '.plans', 'auto-runs', 'a.md'),
    '# Auto-run: a\n\n## Status: ' + status + '\n\n## Timeline\n\n- 13:00:00 — pipeline session started\n' + lines);
  write('RUNNING', opened(1));
  register([{ name: 'web77', root: web }]);
  try {
    await settle(() => watchJson('web77')?.outcomes, 'the first tick');
    assert.deepEqual(watchJson('web77').runTickets, { a: ['example/acme-api#381'] }, 'the first tick is a baseline');
    write('RUNNING', opened(1, 2));
    write('PR OPEN — https://example.test/pr/3', opened(1, 2));
    const out = async () => ofType(await events('web77'), 'run-outcome').filter((e) => e.slug === 'a');
    await settle(async () => (await out()).length === 1, 'needs-you');
    assert.deepEqual((await out())[0].tickets, [{ ref: 'example/acme-api#382', project: null }], 'only the issue after the baseline');
    assert.deepEqual((await out())[0].origin, ['#202'], 'the tickets of the plan are the origin');
    assert.equal((await out())[0].sprint, 'lang-demo');
    // the same outcome again (a status change): no ticket again
    write('PR OPEN — finished', opened(1, 2));
    await settle(async () => (await out()).length === 2, 'the second event');
    assert.equal((await out())[1].tickets, undefined);
    assert.equal((await out())[1].origin, undefined, 'no origin with no ticket');
    assert.equal((await out())[1].sprint, undefined);
    assert.deepEqual((await plan('web77', 'a')).run.opened, ['example/acme-api#381', 'example/acme-api#382']);
  } finally { unregister(['web77']); }
});

test('no flood on the first tick: a PR merged before the watcher saw the project makes no event', async () => {
  const api = makeRepo('api20', { pipeline: false });
  setPrs('api20', [prRow(1, 'MERGED', { mergedAt: ago(60000) }), prRow(2, 'OPEN')]);
  register([{ name: 'api20', root: api }]);
  await seen('api20');
  await ticks(3);
  assert.deepEqual(await events('api20'), []);
  unregister(['api20']);
});

test('events.jsonl keeps its last 5000 lines; /api/events gives 200 by default and 1000 at most', async () => {
  const web = makeRepo('cap22', { plans: { r: '# Plan: r\n' } });
  report(web, 'r', 'RUNNING');
  mkdirSync(stateDir('cap22'), { recursive: true });
  const f = path.join(stateDir('cap22'), 'events.jsonl');
  writeFileSync(f, Array.from({ length: 5000 }, (_, n) => JSON.stringify({ at: ago(60000), project: 'cap22', type: 'fake', n }) + '\n').join(''));
  register([{ name: 'cap22', root: web }]);
  await settle(() => watchJson('cap22')?.outcomes, 'the first tick');
  report(web, 'r', 'PR OPEN — https://example.test/pr/9');
  await settle(() => readFileSync(f, 'utf8').includes('run-outcome'), 'the run-outcome event');
  const lines = readFileSync(f, 'utf8').trim().split('\n');
  assert.equal(lines.length, 5000, 'the file is cut to 5000 lines');
  assert.equal(JSON.parse(lines[0]).n, 1, 'the oldest line went');
  const get = async (q) => (await (await fetch(`http://127.0.0.1:${port}/api/events?project=cap22${q}`)).json()).events;
  for (const q of ['', '&limit=0', '&limit=abc']) assert.equal((await get(q)).length, 200, 'default for "' + q + '"');
  const most = await get('&limit=5000');
  assert.equal(most.length, 1000, 'at most 1000');
  assert.equal(most[0].n, 4001, 'oldest first');
  assert.equal(most.at(-1).type, 'run-outcome', 'the newest last');
  assert.deepEqual((await get('&limit=1')).map((e) => e.type), ['run-outcome']);
  unregister(['cap22']);
});

test('an auto-start that shows no run after 10 minutes is reported as failed, once', async () => {
  const web = makeRepo('web27', { plans: { stuck: planText(['api1 PR #7 merged']) } });
  setPrs('web27', []);
  // a start recorded 11 minutes ago whose run never came (a restart lost the launch)
  mkdirSync(stateDir('web27'), { recursive: true });
  writeFileSync(path.join(stateDir('web27'), 'watch.json'), JSON.stringify({ prs: {}, outcomes: {}, met: {}, errors: {},
    launched: { stuck: { at: ago(11 * 60000), mode: 'pr', state: 'pending' } }, since: ago(3600000), checkedAt: null }));
  register([{ name: 'web27', root: web }]);
  const ev = await settle(async () => ofType(await events('web27'), 'auto-launch-failed')[0], 'auto-launch-failed');
  assert.deepEqual([ev.slug, ev.output], ['stuck', 'no run started']);
  await settle(() => notes().some((l) => l.includes(' · did not start -subtitle ') && l.includes('-message no run started') && l.includes('%2Fstuck')), 'the notification');
  await ticks(3);
  await quiet();
  assert.equal(ofType(await events('web27'), 'auto-launch-failed').length, 1, 'reported once');
  assert.equal(watchJson('web27').launched.stuck.state, 'failed');
  assert.deepEqual(argsOf(web), [], 'not started again');
  unregister(['web27']);
});

test('an auto-start uses the default mode when the project has no "to PR" mode', async () => {
  const api = makeRepo('api24', { pipeline: false });
  setPrs('api24', [prRow(1, 'MERGED')]);
  const web = makeRepo('web24', { plans: { plain: planText(['api24 PR #1 merged']) }, script: 'echo "$*" >> "$(dirname "$0")/args.log"\n' });
  register([{ name: 'api24', root: api }, { name: 'web24', root: web }]);
  assert.deepEqual(await settle(() => argsOf(web).length && argsOf(web), 'the launch'), ['--stop-at-verify plain.md']);
  assert.deepEqual(ofType(await events('web24'), 'auto-launch').map((e) => e.mode), ['verify']);
  unregister(['api24', 'web24']);
});

test('DASH_WATCH_MS=0 turns the watcher off: no lock, no state, no start', async () => {
  const h = path.join(tmp, 'home-off');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const api = makeRepo('api26', { pipeline: false });
  setPrs('api26', [prRow(1, 'MERGED')]);
  const web = makeRepo('web26', { plans: { off: planText(['api26 PR #1 merged']) } });
  register([{ name: 'api26', root: api }, { name: 'web26', root: web }], h);
  const p = await freePort(), q = await freePort();
  const s = await startServer(envFor(h, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  // real time: a watcher that is off has no tick to ask for; this is longer than the first tick (2 s) and a few ticks
  await sleep(3500);
  assert.deepEqual(argsOf(web), []);
  assert.equal(watchJson('web26', h), null);
  assert.equal(existsSync(path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock')), false);
  await stop(s);
});

test("the dashboard's own repo is not pulled", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';   // docs-media exits on import without a Chrome unless it is not the main module
  const { copyDashboard } = await import('../../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own');
  const ownHome = path.join(box, 'home');
  mkdirSync(path.join(ownHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  const script = copyDashboard(dash);
  const origin = path.join(box, 'origin.git'), other = path.join(box, 'other');
  git(box, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dash, 'init', '-q', '-b', 'main');
  git(dash, 'add', '-A'); git(dash, 'commit', '-qm', 'copy');
  git(dash, 'remote', 'add', 'origin', origin); git(dash, 'push', '-q', '-u', 'origin', 'main');
  git(box, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'new.txt'), 'n'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'new'); git(other, 'push', '-q');
  const headBefore = git(dash, 'rev-parse', 'HEAD');
  setPrs('claude-config', [prRow(5, 'OPEN')]);
  register([{ name: 'dash', root: dash }], ownHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(ownHome, p, q), script);
  extraServers.push(own);
  await seen('dash', ownHome, p);
  setPrs('claude-config', [prRow(5, 'MERGED')]);
  const ev = await settle(async () => ofType(await events('dash', p), 'pr-merged')[0], 'pr-merged', WAIT_MS, p);
  assert.match(ev.pull, /^Not pulled: this is the dashboard's own repo/);
  assert.equal(git(dash, 'rev-parse', 'HEAD'), headBefore, 'HEAD did not move');
  assert.equal(existsSync(path.join(dash, 'new.txt')), false);
  await stop(own);
});

test("a dashboard that runs from a worktree does not pull its repo's main checkout", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';
  const { copyDashboard } = await import('../../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own-wt');
  const wtHome = path.join(box, 'home');
  mkdirSync(path.join(wtHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  copyDashboard(dash);
  const origin = path.join(box, 'origin.git'), other = path.join(box, 'other'), wt = path.join(box, 'wt');
  git(box, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dash, 'init', '-q', '-b', 'main');
  git(dash, 'add', '-A'); git(dash, 'commit', '-qm', 'copy');
  git(dash, 'remote', 'add', 'origin', origin); git(dash, 'push', '-q', '-u', 'origin', 'main');
  git(dash, 'worktree', 'add', '-q', '-b', 'side', wt);
  git(box, 'clone', '-q', origin, other);
  writeFileSync(path.join(other, 'new.txt'), 'n'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'new'); git(other, 'push', '-q');
  const headBefore = git(dash, 'rev-parse', 'HEAD');
  setPrs('claude-config', [prRow(6, 'OPEN')]);
  register([{ name: 'dash', root: dash }], wtHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(wtHome, p, q), path.join(wt, 'apps', 'dashboard', 'server.mjs'));
  extraServers.push(own);
  await seen('dash', wtHome, p);
  setPrs('claude-config', [prRow(6, 'MERGED')]);
  const ev = await settle(async () => ofType(await events('dash', p), 'pr-merged')[0], 'pr-merged', WAIT_MS, p);
  assert.match(ev.pull, /^Not pulled: this is the dashboard's own repo/);
  assert.equal(git(dash, 'rev-parse', 'HEAD'), headBefore, 'HEAD did not move');
  await stop(own);
});

test('one watcher per HOME: one launch from two servers, a takeover after the holder stops, and fencing', async () => {
  const h = path.join(tmp, 'home-two');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const api = makeRepo('api25', { pipeline: false });
  setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'OPEN'), prRow(3, 'OPEN')]);
  const web = makeRepo('web25', { plans: { once: planText(['api25 PR #1 merged']) } });
  register([{ name: 'api25', root: api }, { name: 'web25', root: web }], h);
  const [p1, q1, p2, q2] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const [s1, s2] = await Promise.all([startServer(envFor(h, p1, q1)), startServer(envFor(h, p2, q2))]);
  extraServers.push(s1, s2);
  // both servers race for the watcher lock: each check asks both for a tick at the same time
  const both = () => Promise.all([tick(p1), tick(p2)]);
  await until(async () => { await both(); return argsOf(web).length; }, 'the launch');
  await both();
  await quiet();
  assert.equal(argsOf(web).length, 1);
  assert.equal(ofType(await events('web25', p1), 'auto-launch').length, 1);
  const lock = path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock');
  const holderPid = JSON.parse(readFileSync(lock, 'utf8')).pid;
  const [holder, waiter] = holderPid === s1.pid ? [s1, s2] : [s2, s1];
  const waiterPort = waiter === s1 ? p1 : p2;
  assert.ok([s1.pid, s2.pid].includes(holderPid));
  assert.match(waiter.out(), /another dashboard runs the watcher/);
  assert.doesNotMatch(holder.out(), /another dashboard runs the watcher/);

  // the holder stops: the other server takes the lock and sees the next merge
  await stop(holder);
  setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'MERGED'), prRow(3, 'OPEN')]);
  await settle(async () => ofType(await events('api25', waiterPort), 'pr-merged').some((e) => e.number === 2), 'pr-merged #2', WAIT_MS, waiterPort);
  assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, waiter.pid);

  // fencing: the lock names another live program now, so the server writes nothing
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
  try {
    await sleep(300);
    const cmd = execFileSync('ps', ['-p', String(helper.pid), '-o', 'command='], { encoding: 'utf8' }).trim();
    // the lock changes hands in the middle of a tick: while gh answers slowly for a waiting plan.
    // The rest of that tick must not write watch.json (the fence before each side effect).
    writeFileSync(path.join(ghData('api25'), 'delay-pr-4'), '1500');
    writeFileSync(path.join(web, '.plans', 'slow-check.md'), planText(['api25 PR #4 merged']));
    const calls = () => { try { return readFileSync(path.join(ghData('api25'), 'calls.log'), 'utf8'); } catch { return ''; } };
    const t = tick(waiterPort);
    await until(() => /pulls\/4 /.test(calls()), 'the slow check of PR #4');
    writeFileSync(lock, JSON.stringify({ pid: helper.pid, cmd }));
    const webWatch = path.join(stateDir('web25', h), 'watch.json');
    const midTick = statSync(webWatch).mtimeMs;
    await t;
    assert.equal(statSync(webWatch).mtimeMs, midTick, 'the tick that lost the lock wrote no watch.json');
    assert.match(waiter.out(), /watcher: lost the lock, tick stopped/);
    await ticks(2, waiterPort);
    const files = ['api25', 'web25'].map((n) => path.join(stateDir(n, h), 'watch.json'));
    const mtimes = files.map((f) => statSync(f).mtimeMs);
    const evCount = (await events('api25', waiterPort)).length;
    setPrs('api25', [prRow(1, 'MERGED'), prRow(2, 'MERGED'), prRow(3, 'MERGED')]);
    await ticks(4, waiterPort);
    await quiet();
    assert.deepEqual(files.map((f) => statSync(f).mtimeMs), mtimes, 'no watch.json written');
    assert.equal((await events('api25', waiterPort)).length, evCount, 'no event written');
    assert.equal(argsOf(web).length, 1, 'no launch');
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, helper.pid, 'a live, unchanged holder is not judged stale');
  } finally {
    // also on a failed assertion: a server or helper left running keeps the test run open
    helper.kill();
    await stop(waiter);
  }
});

test('a stale lock is taken: a PID of another program, and an unreadable file older than 10 s', async () => {
  const h = path.join(tmp, 'home-stale');
  mkdirSync(path.join(h, '.claude', 'pipeline-dashboard'), { recursive: true });
  register([], h);
  const lock = path.join(h, '.claude', 'pipeline-dashboard', 'watcher.lock');
  writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  let p = await freePort(), q = await freePort();
  let s = await startServer(envFor(h, p, q));
  extraServers.push(s);
  await settle(() => JSON.parse(readFileSync(lock, 'utf8')).pid === s.pid, 'the takeover of a live non-dashboard PID', WAIT_MS, p);
  await stop(s);

  writeFileSync(lock, 'not json');
  p = await freePort(); q = await freePort();
  s = await startServer(envFor(h, p, q));
  extraServers.push(s);
  await ticks(3, p);
  assert.equal(readFileSync(lock, 'utf8'), 'not json', 'a fresh unreadable lock is held');
  const old = (Date.now() - 20000) / 1000;
  utimesSync(lock, old, old);
  await settle(() => { try { return JSON.parse(readFileSync(lock, 'utf8')).pid === s.pid; } catch { return false; } }, 'the takeover of an old unreadable lock', WAIT_MS, p);
  await stop(s);
});

test('an archived plan says whether its worktree is still on disk, for the merged card', async () => {
  const web = makeRepo('web21');
  mkdirSync(path.join(web, '.plans', 'done'), { recursive: true });
  for (const slug of ['shipped', 'cleaned']) writeFileSync(path.join(web, '.plans', 'done', slug + '.md'), '# Plan: ' + slug + '\n');
  mkdirSync(path.join(tmp, 'worktrees', 'web21', 'shipped'), { recursive: true });
  setPrs('web21', []);
  register([{ name: 'web21', root: web }]);
  const shipped = await until(() => plan('web21', 'shipped'), 'the archived plan');
  assert.equal(shipped.archived, true);
  assert.equal(shipped.worktree, true, 'the worktree is still there: the card offers Clean up');
  assert.equal((await plan('web21', 'cleaned')).worktree, false);
  unregister(['web21']);
});
