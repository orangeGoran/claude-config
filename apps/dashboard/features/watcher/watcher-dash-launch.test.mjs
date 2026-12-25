import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

// one question for the PO (plan 4c-2 D2)
const PO_SECTION = '## Questions for the PO\n\n- **Q1:** Default sort of the list | A (recommended): by date | B: by amount\n\n';
// the refusal of a plan with Waits for lines whose watcher start failed (D2)
const FAILED_WAITS = 'the watcher start of this plan failed: change its Waits for lines (the watcher checks them again) or remove them and run dash launch again';
// an answer with no slotWhy: a test with a closed gate cannot know if the last gate check is still fresh (D3)
const noSlot = (a) => { const { slotWhy: _s, ...body } = a.body || {}; return { ...a, body }; };

test('dash launch: the watcher starts a pushed and validated go plan at its next check, for the conductor', async () => {
  const r = goRepo('go1', 'go1g', { alpha: goPlan() });
  try {
    await seen('go1');
    r.push('alpha'); r.validate('alpha');
    assert.deepEqual(await launchGo('go1', 'alpha'), { status: 200, body: { ok: true, queued: true, slug: 'alpha', decisions: ['D1 one', 'D2 two', 'D3 three'] } });
    const rec = JSON.parse(readFileSync(path.join(goDir('go1'), 'alpha.json'), 'utf8'));
    assert.equal(rec.blob, git(r.root, 'rev-parse', 'origin/main:.plans/alpha.md'));
    assert.deepEqual(rec.decisions, ['D1 one', 'D2 two', 'D3 three']);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the go launch'), ['--to-pr alpha.md']);
    const ev = await settle(async () => { const e = ofType(await events('go1'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.mode, e.by]), [['alpha', 'pr', 'conductor']]);
    assert.equal(ofType(await events('go1'), 'wait-met').length, 0, 'a go plan writes no wait-met');
    await settle(() => notes().some((l) => l.includes('-title go1 · started') && l.includes('-message Started for the conductor')), 'the notification');
    assert.deepEqual(await goList('go1g'), [], 'a started plan leaves the go list');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr alpha.md'], 'started once');
    assert.equal(watchJson('go1').met?.alpha, undefined, 'no met is saved for a go plan');
    // a started go plan is done with its go record: a later Discard of the run must not start it again
    await settle(() => !existsSync(path.join(goDir('go1'), 'alpha.json')), 'the go record goes after the start');
  } finally { unregister(['go1']); }
});

test('dash launch: the refusals write no go record, and a plan with no go and no Waits for line never starts', async () => {
  const r = goRepo('go2', 'go2g', {
    asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan(),
    waits: planText(['go2 PR #1 merged']), parkd: goPlan(), ran: goPlan(), failed: goPlan(), quiet: goPlan(),
    poasks: goPlan(['D1 x'], PO_SECTION),
  });
  const gen = makeRepo('go2gen', { plans: { a: goPlan() }, pipeline: false });
  const solo = makeRepo('go2solo', { plans: { a: goPlan() } });
  register([{ name: 'go2gen', root: gen, group: 'go2g' }, { name: 'go2solo', root: solo }]);
  try {
    await seen('go2');
    r.push('asks', 'novalid', 'parkd', 'ran', 'failed', 'quiet', 'poasks');
    r.validate('asks', 'waits', 'parkd', 'ran', 'failed', 'quiet', 'poasks');
    park('go2', 'parkd');
    report(r.root, 'ran', 'RUNNING');
    // a launch of the watcher that failed before; the watcher keeps it in watch.json
    await settle(() => {
      const w = watchJson('go2');
      if (w?.launched?.failed?.state === 'failed') return true;
      if (w) writeFileSync(path.join(stateDir('go2'), 'watch.json'), JSON.stringify({ ...w, launched: { ...w.launched, failed: { at: ago(0), mode: 'pr', state: 'failed' } } }));
      return false;
    }, 'the failed launch in watch.json');
    const want = [
      ['go2', 'asks', 409, 'the plan has questions for the owner'],
      ['go2', 'poasks', 409, 'the plan waits for the PO: 1 question'],
      ['go2', 'novalid', 409, 'validate the plan first'],
      ['go2', 'waits', 409, 'the plan waits for its Waits for lines: the watcher starts it when they are met'],
      ['go2', 'parkd', 409, 'the plan is parked'],
      ['go2', 'ran', 409, 'the plan has a run already'],
      ['go2', 'failed', 409, 'the watcher start of this plan failed and the plan did not change since: fix the cause, change the plan, push it and run dash launch again'],
      ['go2', 'nope', 404, 'plan not found'],
      ['go2', '../../x', 404, 'plan not found'],
      ['go2solo', 'a', 400, 'bad project'],
      ['nobody', 'a', 400, 'bad project'],
      ['go2gen', 'a', 400, 'not a pipeline project'],
    ];
    for (const [project, slug, status, error] of want) assert.deepEqual(await launchGo(project, slug), { status, body: { error } }, project + '/' + slug);
    assert.equal(existsSync(goDir('go2')), false, 'no go record');
    assert.equal(existsSync(goDir('go2gen')), false);
    const d = dashRun('launch', 'go2', 'novalid');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 validate the plan first/);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'no plan started: quiet has no go and no Waits for line');
    const cross = await fetch(`http://127.0.0.1:${port}/api/conductor/launch`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ project: 'go2', slug: 'quiet' }) });
    assert.equal(cross.status, 403);
  } finally { unregister(['go2', 'go2gen', 'go2solo']); }
});

test('dash push: commits only the plan and its logs on the base branch and pushes them; dash launch pushes first (the push test of main, on the plan 3e push)', async () => {
  const r = goRepo('gop', 'gopg', { fresh: goPlan(), asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan(), later: goPlan(), poonly: goPlan(['D1 x'], PO_SECTION) });
  const onOrigin = (rel) => { try { return git(r.root, 'rev-parse', 'origin/main:' + rel); } catch { return null; } };
  try {
    await seen('gop');
    r.validate('fresh', 'asks', 'later');
    writeFileSync(path.join(r.root, 'notes.txt'), 'work in progress\n');
    let d = dashRun('push', 'gop', 'fresh');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 2 files\)\n$/);
    assert.equal(git(r.root, 'log', '-1', '--format=%s', 'origin/main'), 'docs(plans): add fresh plan');
    assert.deepEqual(git(r.root, 'show', '--name-only', '--format=', 'origin/main').split('\n').sort(),
      ['.plans/.validations/fresh-validation-round-1.md', '.plans/fresh.md']);
    assert.equal(onOrigin('.plans/fresh.md'), git(r.root, 'hash-object', '.plans/fresh.md'));
    assert.match(git(r.root, 'status', '--porcelain'), /\?\? notes\.txt/, 'the other changes stay');
    assert.equal(dashRun('push', 'gop', 'fresh').stdout, 'nothing to push: all plans are on origin/main\n');
    // refusals: questions for the owner, no validation log, another branch, local commits that are not on origin
    d = dashRun('push', 'gop', 'asks');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 the plan has questions for the owner: asks/);
    assert.match(dashRun('push', 'gop', 'novalid').stderr, /dash: 409 validate the plan first: novalid/);
    r.edit('fresh', goPlan() + '\nchanged\n');
    git(r.root, 'checkout', '-q', '-b', 'side');
    assert.match(dashRun('push', 'gop', 'fresh').stderr, /is on side, not main: push the plans by hand/);
    git(r.root, 'checkout', '-q', 'main');
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    assert.match(dashRun('push', 'gop', 'fresh').stderr, /local main differs from origin\/main: push the plans by hand/);
    git(r.root, 'reset', '-q', '--hard', 'HEAD~1');
    assert.equal(onOrigin('.plans/asks.md'), null);
    // origin moved on: the push brings main up to date first
    const other = path.join(tmp, 'gop-other');
    git(tmp, 'clone', '-q', r.origin, other);
    git(other, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '--allow-empty', '-m', 'from elsewhere');
    git(other, 'push', '-q', 'origin', 'main');
    r.edit('fresh', goPlan() + '\nchanged\n');
    d = dashRun('push', 'gop', 'fresh');
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 1 file\)\n$/, d.stderr);
    assert.equal(git(r.root, 'log', '-2', '--format=%s', 'origin/main'), 'docs(plans): update fresh plan\nfrom elsewhere', 'an edit of a pushed plan');
    // dash launch pushes a validated plan that is not on origin
    assert.equal((await launchGo('gop', 'later')).status, 200);
    assert.equal(onOrigin('.plans/later.md'), git(r.root, 'hash-object', '.plans/later.md'));
    // a plan with only a question for the PO is pushed: the PO answers on the ticket of the pushed plan (plan 4c-2 D6)
    r.validate('poonly');
    d = dashRun('push', 'gop', 'poonly');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(onOrigin('.plans/poonly.md'), git(r.root, 'hash-object', '.plans/poonly.md'));
  } finally { unregister(['gop']); }
});

test('dash launch: a plan that it cannot push waits for the owner\'s push, and the watcher starts it after a push from another clone', async () => {
  const r = goRepo('go8', 'go8g', { later: goPlan(['W1 only']), edited: goPlan() });
  try {
    await seen('go8');
    r.validate('later', 'edited');
    // a local commit that is not on origin: dash push refuses, so the owner pushes by hand
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    const d = dashRun('launch', 'go8', 'later');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^queued: later waits for the push \(local main differs from origin\/main: push the plans by hand\): for a refusal that says try again, run push again; else ask the owner to push it/);
    const body = (await launchGo('go8', 'edited')).body;
    assert.equal(body.waitsForPush, true);
    const rec = JSON.parse(readFileSync(path.join(goDir('go8'), 'later.json'), 'utf8'));
    assert.deepEqual([rec.push, rec.blob, rec.decisions], [true, git(r.root, 'hash-object', '.plans/later.md'), ['W1 only']]);
    r.edit('edited', goPlan() + '\nchanged after the launch\n');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'no plan starts before the push');
    assert.deepEqual((await goList('go8g')).map((g) => [g.slug, g.held]).sort(),
      [['edited', 'changed after dash launch'], ['later', 'waits for the push to origin/main']]);
    // the owner pushes the plan from another clone: only the watcher's fetch can see it
    const other = path.join(tmp, 'go8-other');
    git(tmp, 'clone', '-q', r.origin, other);
    mkdirSync(path.join(other, '.plans'), { recursive: true });
    writeFileSync(path.join(other, '.plans', 'later.md'), readFileSync(path.join(r.root, '.plans', 'later.md')));
    git(other, 'add', '.plans/later.md');
    git(other, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'plan');
    git(other, 'push', '-q', 'origin', 'main');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the push'), ['--to-pr later.md']);
    const ev = await settle(async () => { const e = ofType(await events('go8'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.by]), [['later', 'conductor']]);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr later.md'], 'the edited plan does not start');
  } finally { unregister(['go8']); }
});

// a plan with decisions and one Waits for line (and optional header lines, for example a Sprint line)
const metPlan = (waits, lines = []) => '# Plan: go\n\n- **Base**: main\n' + lines.map((l) => l + '\n').join('') + '- **Waits for**: ' + waits
  + '\n\n## Decisions taken for the owner\n\n- D1 one\n\n## Goal\n\nDo it.\n';

test('dash launch: a plan whose Waits for lines the watcher saw met is accepted with no go record, and starts by its Waits for lines (#313)', async () => {
  // the closed gate stops the watcher from starting a met plan in the tick that saves met
  setLoad(HIGH);
  const api = makeRepo('ml-api', { pipeline: false });
  setPrs('ml-api', [prRow(1, 'MERGED'), prRow(2, 'OPEN')]);
  register([{ name: 'ml-api', root: api }]);
  const MET = 'ml-api PR #1 merged';
  const r = goRepo('ml', 'mlg', {
    pushed: metPlan(MET), unpushed: metPlan(MET), edited: metPlan(MET), failed: metPlan(MET),
    paused: metPlan(MET, ['- **Sprint**: mlsp']), notmet: metPlan('ml-api PR #2 merged'),
    // (h) two Base values: the Sprint and Base rule refuses it; (i) a proposed sprint: the met plan still starts
    based: metPlan(MET, ['- **Base**: sprint/mlx']), propd: metPlan(MET, ['- **Sprint**: mlprop']),
    // (j) a proposed sprint with a branch: Confirm makes sprint/mlpb, so the met plan waits for it
    propb: metPlan(MET, ['- **Sprint**: mlpb']).replace('- **Base**: main', '- **Base**: sprint/mlpb'),
  });
  const e = goRepo('mle', 'mleg', { older: metPlan(MET), nocopy: metPlan(MET) });
  const onOrigin = (root, slug) => { try { return git(root, 'rev-parse', 'origin/main:.plans/' + slug + '.md'); } catch { return null; } };
  try {
    writeSprint('mlg', 'mlsp', { status: 'paused' });
    // Kind base: a proposed sprint with no Kind line reads as a branch sprint, and the Base: main plan propd would wait
    writeSprint('mlg', 'mlprop', { status: 'proposed', kind: 'base' });
    writeSprint('mlg', 'mlpb', { status: 'proposed' });
    r.push('pushed', 'edited', 'failed', 'paused', 'notmet', 'based', 'propd', 'propb');
    r.validate('pushed', 'unpushed', 'edited', 'failed', 'paused', 'notmet', 'based', 'propd', 'propb');
    e.push('older'); e.validate('older', 'nocopy');
    await settle(() => { const m = watchJson('ml')?.met; return m?.pushed && m.unpushed && m.edited && m.failed && m.paused && m.based && m.propd && m.propb; }, 'the met plans of ml');
    await settle(() => { const m = watchJson('mle')?.met; return m?.older && m.nocopy; }, 'the met plans of mle');
    // (e) the push fails (a local commit that is not on origin): an older origin copy refuses, no origin copy waits for the push
    e.edit('older', metPlan(MET) + '\nchanged\n');
    git(e.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    const older = await launchGo('mle', 'older');
    assert.equal(older.status, 409);
    assert.match(older.body.error, /^the plan on origin\/main differs and the push failed: local main differs from origin\/main/);
    const nocopy = await launchGo('mle', 'nocopy');
    assert.equal(nocopy.status, 200);
    const { why, slotWhy: _s, ...rest } = nocopy.body;
    assert.deepEqual(rest, { ok: true, queued: true, slug: 'nocopy', decisions: ['D1 one'], waitsForPush: true });
    assert.match(why, /local main differs from origin\/main/, 'the answer names why the push failed');
    assert.equal(existsSync(goDir('mle')), false, 'no go record for mle');
    unregister(['mle']);
    // (d) a launch of the watcher that failed before, in watch.json
    await settle(() => {
      const w = watchJson('ml');
      if (w?.launched?.failed?.state === 'failed') return true;
      if (w) writeFileSync(path.join(stateDir('ml'), 'watch.json'), JSON.stringify({ ...w, launched: { ...w.launched, failed: { at: ago(0), mode: 'pr', state: 'failed' } } }));
      return false;
    }, 'the failed launch in watch.json');
    // (c) the Waits for line changes after the met check
    r.edit('edited', metPlan('ml-api PR #2 merged'));
    // (a) a pushed met plan
    assert.deepEqual(noSlot(await launchGo('ml', 'pushed')), { status: 200, body: { ok: true, queued: true, slug: 'pushed', decisions: ['D1 one'] } });
    // (b) a met plan that is not pushed: dash launch pushes it
    assert.deepEqual(noSlot(await launchGo('ml', 'unpushed')), { status: 200, body: { ok: true, queued: true, slug: 'unpushed', decisions: ['D1 one'] } });
    assert.equal(onOrigin(r.root, 'unpushed'), git(r.root, 'hash-object', '.plans/unpushed.md'));
    const WAITS = 'the plan waits for its Waits for lines: the watcher starts it when they are met';
    assert.deepEqual(await launchGo('ml', 'edited'), { status: 409, body: { error: WAITS } }, '(c)');
    assert.deepEqual(await launchGo('ml', 'failed'), { status: 409, body: { error: FAILED_WAITS } }, '(d)');
    assert.deepEqual(await launchGo('ml', 'paused'), { status: 409, body: { error: "the plan's sprint mlsp is paused" } }, '(f)');
    assert.deepEqual(await launchGo('ml', 'notmet'), { status: 409, body: { error: WAITS } }, '(g)');
    assert.deepEqual(await launchGo('ml', 'based'), { status: 409, body: { error: "the plan's Base header line is not one good value" } }, '(h)');
    // the sprint rules of a plan with no Waits for line (sprint mlprop is proposed) do not hold a met plan
    assert.deepEqual(noSlot(await launchGo('ml', 'propd')), { status: 200, body: { ok: true, queued: true, slug: 'propd', decisions: ['D1 one'] } }, '(i)');
    assert.deepEqual(await launchGo('ml', 'propb'), { status: 409, body: { error: "the plan's sprint mlpb is proposed" } }, '(j)');
    assert.equal(existsSync(goDir('ml')), false, 'a met plan gets no go record');
    // the watcher starts the three accepted plans by their Waits for lines, not as go plans
    setLoad(CALM);
    await settle(() => argsOf(r.root).length === 3, 'the three starts');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root).sort(), ['--to-pr propd.md', '--to-pr pushed.md', '--to-pr unpushed.md']);
    const ev = ofType(await events('ml'), 'auto-launch');
    assert.deepEqual(ev.map((x) => [x.slug, x.by]).sort(), [['propd', undefined], ['pushed', undefined], ['unpushed', undefined]]);
    // a plan that the watcher started already is not a plan to start again by hand
    const again = await launchGo('ml', 'pushed');
    assert.equal(again.status, 409);
    assert.match(again.body.error, /^the watcher started this plan already \((pending|started)\)$/);
  } finally { setLoad(CALM); unregister(['ml', 'mle', 'ml-api']); }
});

test('dash launch: a stopped plan whose worktree is gone starts again; a plan with a merged PR or a live report does not', async () => {
  const r = goRepo('go9', 'go9g', { stopped: goPlan(), merged: goPlan(), busy: goPlan() });
  try {
    await seen('go9');
    r.push('stopped', 'merged', 'busy'); r.validate('stopped', 'merged', 'busy');
    report(r.root, 'stopped', 'BLOCKED: the contracts update is not in this tree', '- **Mode**: pr (to PR)\n');
    report(r.root, 'merged', 'BLOCKED: x');
    report(r.root, 'busy', 'RUNNING');
    // the watcher keeps the record of the first start
    await settle(() => {
      const w = watchJson('go9');
      if (w?.launched?.stopped?.state === 'started') return true;
      if (w) writeFileSync(path.join(stateDir('go9'), 'watch.json'), JSON.stringify({ ...w, launched: { ...w.launched, stopped: { at: ago(60000), mode: 'pr', state: 'started' } } }));
      return false;
    }, 'the started record in watch.json');
    setPrs('go9', [{ number: 12, title: 'x', url: 'https://github.com/example/go9/pull/12', headRefName: 'auto/merged', baseRefName: 'main', state: 'MERGED', mergedAt: ago(1000), createdAt: ago(2000) }]);
    assert.deepEqual(await launchGo('go9', 'merged'), { status: 409, body: { error: 'the plan has PR #12 (MERGED)' } });
    assert.deepEqual(await launchGo('go9', 'busy'), { status: 409, body: { error: 'the plan has a run already' } });
    const d = dashRun('launch', 'go9', 'stopped');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^queued: stopped starts again from the beginning at the next free run slot/);
    await settle(() => argsOf(r.root).length === 1, 'the second start');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr stopped.md'], 'one start');
  } finally { unregister(['go9']); }
});

test('dash launch: a stopped plan whose Waits for lines changed is checked again and starts only by dash launch', async () => {
  const r = goRepo('go10', 'go10g', { again: planText(['go10 PR #1 merged']) });
  const pr = (number, state) => ({ number, title: 'x', url: 'https://github.com/example/go10/pull/' + number, headRefName: 'feat/' + number, baseRefName: 'main', state, mergedAt: state === 'MERGED' ? ago(1000) : null, createdAt: ago(2000) });
  try {
    setPrs('go10', [pr(1, 'MERGED'), pr(2, 'OPEN')]);
    await seen('go10');
    r.push('again'); r.validate('again');
    await settle(() => argsOf(r.root).length === 1, 'the first start');
    // the run stopped, its worktree is gone, and the plan now waits for another PR
    report(r.root, 'again', 'BLOCKED: the types are not on main', '- **Mode**: pr (to PR)\n');
    await settle(() => watchJson('go10')?.launched?.again?.state === 'started', 'the started record');
    r.edit('again', planText(['go10 PR #2 merged'])); r.push('again');
    await settle(() => watchJson('go10')?.waits?.again?.[0]?.text === 'go10 PR #2 merged', 'the check of the new line');
    assert.equal((await launchGo('go10', 'again')).status, 409, 'the new line is not met');
    setPrs('go10', [pr(1, 'MERGED'), pr(2, 'MERGED')]);
    await settle(() => watchJson('go10')?.met?.again === true, 'the new line is met');
    assert.deepEqual(ofType(await events('go10'), 'wait-met').map((e) => e.again), [undefined, true]);
    await ticks(3);
    await quiet();
    assert.equal(argsOf(r.root).length, 1, 'the watcher does not start it again by itself');
    const a = await launchGo('go10', 'again');
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(a.body.again, true);
    await settle(() => argsOf(r.root).length === 2, 'the second start');
  } finally { unregister(['go10']); }
});

test('dash launch: the gate holds a go plan; a plan parked after the go waits; dash launch prints the decisions', async () => {
  const r = goRepo('go3', 'go3g', { held: goPlan(), parked: goPlan(['P1 only']) });
  try {
    await seen('go3');
    r.push('held', 'parked'); r.validate('held', 'parked');
    setLoad(HIGH);
    const d = dashRun('launch', 'go3', 'held');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'queued: held starts at the next watcher check\nDecisions taken for the owner:\n- D1 one\n- D2 two\n- D3 three\n');
    assert.equal((await launchGo('go3', 'parked')).status, 200);
    park('go3', 'parked');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the closed gate holds the go plan');
    const go = await goList('go3g');
    assert.deepEqual(go.map((g) => [g.slug, g.held, g.decisions.length]), [['held', null, 3], ['parked', 'parked', 1]]);
    // the plan rows of /api/state carry the go too, so the sidebar shows the plan as queued (not as a plain plan)
    assert.deepEqual((await plan('go3', 'held')).go, { at: go[0].at, held: null });
    assert.deepEqual((await plan('go3', 'parked')).go, { at: go[1].at, held: 'parked' });
    assert.equal((await plan('go3', 'held')).launch, null, 'a go is no launch: the watcher still starts the plan');
    setLoad(CALM);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the gate opens'), ['--to-pr held.md']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr held.md'], 'the parked go plan does not start');
    assert.equal((await plan('go3', 'held')).go, null, 'a started plan has no go');
    park('go3', null);
    await settle(() => argsOf(r.root).length === 2, 'the start after the unpark');
    assert.equal(argsOf(r.root)[1], '--to-pr parked.md');
  } finally { unregister(['go3']); setLoad(CALM); }
});

test('dash launch: a plan changed after the go does not start until it is pushed and launched again', async () => {
  const r = goRepo('go4', 'go4g', { pushedagain: goPlan(), localedit: goPlan(['L1']) });
  try {
    await seen('go4');
    r.push('pushedagain', 'localedit'); r.validate('pushedagain', 'localedit');
    setLoad(HIGH);
    assert.equal((await launchGo('go4', 'pushedagain')).status, 200);
    assert.equal((await launchGo('go4', 'localedit')).status, 200);
    // (a) a new commit of the plan on origin; (b) a local edit only
    r.edit('pushedagain', goPlan() + '\nsecond version\n'); r.push('pushedagain');
    r.edit('localedit', goPlan(['L1']) + '\nnot pushed\n');
    setLoad(CALM);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'a changed plan does not start');
    assert.deepEqual((await goList('go4g')).map((g) => [g.slug, g.held]),
      [['pushedagain', 'changed after dash launch'], ['localedit', 'changed after dash launch']]);
    // (a) a new dash launch binds the go to the new pushed content; (b) the local file is the launched content again
    assert.equal((await launchGo('go4', 'pushedagain')).status, 200);
    git(r.root, 'checkout', '--', '.plans/localedit.md');
    await settle(() => argsOf(r.root).length === 2, 'both starts');
    assert.deepEqual(argsOf(r.root).sort(), ['--to-pr localedit.md', '--to-pr pushedagain.md']);
  } finally { unregister(['go4']); setLoad(CALM); }
});

test('dash launch: the cached go list still shows a local edit, its undo and a new push at once', async () => {
  const r = goRepo('go7', 'go7g', { cached: goPlan() });
  try {
    await seen('go7');
    r.push('cached'); r.validate('cached');
    setLoad(HIGH);
    assert.equal((await launchGo('go7', 'cached')).status, 200);
    // past the racy window of statMemo, so the answers are cached
    await new Promise((res) => setTimeout(res, 2200));
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null]);
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null], 'the cached answer');
    r.edit('cached', goPlan() + '\nlocal edit\n');
    assert.deepEqual((await goList('go7g')).map((g) => g.held), ['changed after dash launch'], 'a local edit shows at the next read');
    git(r.root, 'checkout', '--', '.plans/cached.md');
    assert.deepEqual((await goList('go7g')).map((g) => g.held), [null], 'the undo shows at the next read');
    await new Promise((res) => setTimeout(res, 2200));
    await goList('go7g');
    // a new version on origin (the push rewrites the ref origin/main), then the local file back to the launched text
    r.edit('cached', goPlan() + '\npushed\n'); r.push('cached');
    r.edit('cached', goPlan());
    assert.deepEqual((await goList('go7g')).map((g) => g.held), ['changed after dash launch'], 'a new origin version shows at the next read');
    assert.deepEqual(argsOf(r.root), [], 'the gate held the plan');
  } finally { unregister(['go7']); setLoad(CALM); }
});

test('dash launch: the held reasons of the go list, a worktree refusal, and the cleanup of old go files', async () => {
  const r = goRepo('go6', 'go6g', { waitslater: goPlan(), asklater: goPlan(), wtlater: goPlan(), gone: goPlan(), wtonly: goPlan(), next: goPlan(), polater: goPlan() });
  try {
    await seen('go6');
    r.push('waitslater', 'asklater', 'wtlater', 'gone', 'wtonly', 'next', 'polater');
    r.validate('waitslater', 'asklater', 'wtlater', 'gone', 'wtonly', 'next', 'polater');
    // a run worktree of a plan: the folder that worktreeOf() reads (<parent of the repo>/worktrees/<repo>/<slug>)
    const wt = (slug) => mkdirSync(path.join(tmp, 'worktrees', 'go6', slug), { recursive: true });
    wt('wtonly');
    assert.deepEqual(await launchGo('go6', 'wtonly'), { status: 409, body: { error: 'the plan has a run already' } }, 'a worktree alone refuses');
    setLoad(HIGH);
    for (const s of ['waitslater', 'asklater', 'wtlater', 'gone', 'polater']) assert.equal((await launchGo('go6', s)).status, 200, s);
    // after the go: a Waits for line, an owner question, a worktree, a question for the PO, and a deleted plan file
    r.edit('waitslater', '# Plan: go\n\n- **Base**: main\n- **Waits for**: go6 PR #1 merged\n\n## Goal\n\nDo it.\n');
    r.edit('asklater', goPlan(['D1 one'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'));
    r.edit('polater', goPlan(['D1 one'], PO_SECTION));
    wt('wtlater');
    unlinkSync(path.join(r.root, '.plans', 'gone.md'));
    assert.deepEqual((await goList('go6g')).map((g) => [g.slug, g.held]).sort(),
      [['asklater', 'has questions for the owner'], ['polater', 'waits for the PO'], ['waitslater', 'has Waits for lines'], ['wtlater', 'has a run or a worktree']],
      'a go file whose plan is gone is not listed');
    assert.equal(existsSync(path.join(goDir('go6'), 'gone.json')), true);
    // the next dash launch removes the go file of the plan that is gone, and keeps the others
    assert.equal((await launchGo('go6', 'next')).status, 200);
    assert.deepEqual(readdirSync(goDir('go6')).filter((n) => n.endsWith('.json')).sort(), ['asklater.json', 'next.json', 'polater.json', 'waitslater.json', 'wtlater.json']);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the closed gate holds them all');
  } finally { setLoad(CALM); unregister(['go6']); }
});

test('dash launch: go requests at the same time, also from a second dashboard, all start', async () => {
  const r = goRepo('go5', 'go5g', { one: goPlan(), two: goPlan(), three: goPlan() });
  const p2 = await freePort(), q2 = await freePort();
  const second = await startServer(envFor(home, p2, q2));
  extraServers.push(second);
  try {
    await seen('go5');
    r.push('one', 'two', 'three'); r.validate('one', 'two', 'three');
    setLoad(HIGH);
    const answers = await Promise.all([launchGo('go5', 'one'), launchGo('go5', 'two'), launchGo('go5', 'three', p2)]);
    assert.deepEqual(answers.map((a) => a.status), [200, 200, 200]);
    assert.deepEqual(readdirSync(goDir('go5')).filter((n) => n.endsWith('.json')).sort(), ['one.json', 'three.json', 'two.json']);
    setLoad(CALM);
    await settle(() => argsOf(r.root).length === 3, 'three starts');
    assert.deepEqual(argsOf(r.root).sort(), ['--to-pr one.md', '--to-pr three.md', '--to-pr two.md']);
  } finally { await stop(second); unregister(['go5']); setLoad(CALM); }
});

// POST /api/conductor/launch with a parent plan (dash launch --after)
const launchAfter = async (project, slug, after) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/conductor/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, slug, after }) });
  return { status: r.status, body: await r.json() };
};

test('dash launch --after: the watcher starts the plan stacked on the open parent PR, once the plan is on the parent branch', async () => {
  const r = goRepo('ga1', 'ga1g', { child: goPlan(['D1 one']), waits: planText(['ga1 PR #1 merged']) });
  // a launcher with the --stack-on option (stacked plans, child 1)
  writeFileSync(path.join(r.root, '.claude', 'scripts', 'auto-pipeline.sh'), PIPE_SCRIPT.replace('esac', '  --stack-on=*) ;;\nesac'));
  try {
    await seen('ga1');
    // the parent branch starts before the child plan is on main
    git(r.root, 'push', '-q', 'origin', 'HEAD:refs/heads/auto/parent');
    r.push('child', 'waits'); r.validate('child', 'waits');
    for (const [after, status, error] of [['child', 400, 'bad after'], ['../x', 400, 'bad after']])
      assert.deepEqual(await launchAfter('ga1', 'child', after), { status, body: { error } }, after);
    assert.deepEqual(await launchAfter('ga1', 'waits', 'parent'), { status: 409, body: { error: 'a plan with Waits for lines takes no --after: the watcher starts it by its lines' } });
    assert.equal(dashRun('launch', 'ga1', 'child', '--after').code, 2, 'a missing parent slug is a usage error');
    assert.equal(existsSync(goDir('ga1')), false, 'no go record after the refusals');
    assert.deepEqual(await launchAfter('ga1', 'child', 'parent'), { status: 200, body: { ok: true, queued: true, slug: 'child', decisions: ['D1 one'], after: 'parent' } });
    assert.equal(JSON.parse(readFileSync(path.join(goDir('ga1'), 'child.json'), 'utf8')).after, 'parent');
    const heldIs = (want) => settle(async () => (await goList('ga1g')).find((g) => g.slug === 'child')?.held === want, want);
    // 1. no PR of auto/parent yet
    await heldIs('waits for the PR of auto/parent');
    // 2. the parent PR is open, but the parent branch does not have the plan file
    setPrs('ga1', [prRow(400, 'OPEN', { headRefName: 'auto/parent' })]);
    writeFileSync(path.join(ghData('ga1'), 'pr-400.json'), JSON.stringify({ merged_at: null, state: 'open', base: 'main', head: 'auto/parent', headRepo: 'example/ga1', baseRepo: 'example/ga1' }));
    await heldIs('the plan is not on auto/parent: run dash merge-parent ga1 parent');
    assert.deepEqual(argsOf(r.root), [], 'no start while the plan is not on the parent branch');
    // 3. main is merged into the parent branch: the plan starts stacked
    git(r.root, 'push', '-q', 'origin', 'main:refs/heads/auto/parent');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the stacked launch'), ['--to-pr --stack-on=auto/parent child.md']);
    const ev = await settle(async () => { const e = ofType(await events('ga1'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.by, e.stackedOn, e.branch]), [['child', 'conductor', 400, 'auto/parent']]);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr --stack-on=auto/parent child.md'], 'started once');
  } finally { unregister(['ga1']); }
});

test('Waits for a plan of the same repo: the watcher starts the plan stacked on the open PR of that plan, as --after', async () => {
  const r = goRepo('gs1', 'gs1g', { parent: planText([]), child: planText(['gs1 plan parent merged']) });
  writeFileSync(path.join(r.root, '.claude', 'scripts', 'auto-pipeline.sh'), PIPE_SCRIPT.replace('esac', '  --stack-on=*) ;;\nesac'));
  try {
    await seen('gs1');
    git(r.root, 'push', '-q', 'origin', 'HEAD:refs/heads/auto/parent');
    r.push('parent', 'child'); r.validate('child');
    const waitIs = (stack) => settle(async () => {
      const w = (await plan('gs1', 'child')).waits;
      return w?.length === 1 && w[0].met === false && w[0].stack === stack;
    }, stack);
    // 1. no PR of auto/parent yet
    await waitIs('waits for the PR of auto/parent');
    // 2. the parent PR is open, but the parent branch does not have the plan file
    setPrs('gs1', [prRow(400, 'OPEN', { headRefName: 'auto/parent' })]);
    writeFileSync(path.join(ghData('gs1'), 'pr-400.json'), JSON.stringify({ merged_at: null, state: 'open', base: 'main', head: 'auto/parent', headRepo: 'example/gs1', baseRepo: 'example/gs1' }));
    await waitIs('the plan is not on auto/parent: run dash merge-parent gs1 parent');
    assert.deepEqual(argsOf(r.root), [], 'no start while the plan is not on the parent branch');
    // 3. main is merged into the parent branch: the plan starts stacked, with no go record
    git(r.root, 'push', '-q', 'origin', 'main:refs/heads/auto/parent');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the stacked launch'), ['--to-pr --stack-on=auto/parent child.md']);
    const ev = await settle(async () => { const e = ofType(await events('gs1'), 'auto-launch'); return e.length && e; }, 'the auto-launch event');
    assert.deepEqual(ev.map((e) => [e.slug, e.by, e.stackedOn, e.branch]), [['child', undefined, 400, 'auto/parent']]);
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr --stack-on=auto/parent child.md'], 'started once');
  } finally { unregister(['gs1']); }
});

// a launcher that logs each call in calls.log and skips each plan on its first call (`SKIP: preflight failed for <plan> — test`)
const SKIP_FIRST = PIPE_SCRIPT.replace('echo "$*"', 'd="$(dirname "$0")"\necho "$*" >> "$d/calls.log"\ns=""\n'
  + 'for a in "$@"; do case "$a" in *.md) if [ ! -f "$d/skipped-$a" ]; then touch "$d/skipped-$a"; echo "SKIP: preflight failed for $a — test"; s=1; fi ;; esac; done\n'
  + 'if [ -n "$s" ]; then exit 0; fi\necho "$*"');
// the launcher calls that name the plan file `file`, the failed ones too
const callsOf = (root, file) => {
  const f = path.join(root, '.claude', 'scripts', 'calls.log');
  return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter((l) => l.split(' ').includes(file)) : [];
};
// writes failed watcher starts into watch.json of `name` until the watcher keeps them
const failedIn = (name, recs) => settle(() => {
  const w = watchJson(name);
  if (w && Object.keys(recs).every((s) => w.launched?.[s]?.state === 'failed')) return true;
  if (w) writeFileSync(path.join(stateDir(name), 'watch.json'), JSON.stringify({ ...w, launched: { ...w.launched, ...recs } }));
  return false;
}, 'the failed launches in watch.json');

test('dash launch: a go plan whose watcher start failed starts again only after a change of the plan (#395 D2)', async () => {
  const r = goRepo('gf1', 'gf1g', { retry: goPlan(), wt: goPlan(['W1 only']) });
  writeFileSync(path.join(r.root, '.claude', 'scripts', 'auto-pipeline.sh'), SKIP_FIRST);
  try {
    await seen('gf1');
    r.push('retry', 'wt'); r.validate('retry', 'wt');
    assert.equal((await launchGo('gf1', 'retry')).status, 200);
    assert.equal((await launchGo('gf1', 'wt')).status, 200);
    await settle(async () => ofType(await events('gf1'), 'auto-launch-failed').length === 2, 'the two failed starts');
    await settle(() => { const l = watchJson('gf1')?.launched; return l?.retry?.state === 'failed' && l?.wt?.state === 'failed'; }, 'the failed records');
    // (a) the plan did not change since its failed start
    assert.deepEqual(await launchGo('gf1', 'retry'), { status: 409, body: { error: 'the watcher start of this plan failed and the plan did not change since: fix the cause, change the plan, push it and run dash launch again' } }, '(a)');
    // (b2) a changed plan that gets a worktree folder before the next check: the go plan guards hold it
    r.edit('wt', goPlan(['W1 only']) + '\nfixed\n'); r.push('wt');
    assert.equal((await launchGo('gf1', 'wt')).body.retry, true);
    mkdirSync(path.join(tmp, 'worktrees', 'gf1', 'wt'), { recursive: true });
    // the go list shows the retry go plan of a failed start, with the reason that holds it; the failed retry plan with no retry go record is not in it
    assert.deepEqual((await goList('gf1g')).map((g) => [g.slug, g.held]), [['wt', 'has a run or a worktree']], 'the go list keeps a retry go plan');
    // (b) the plan changed and is pushed: a new try, with retry in the go record and in the dash launch print
    r.edit('retry', goPlan() + '\nfixed\n'); r.push('retry');
    const d = dashRun('launch', 'gf1', 'retry');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^queued: retry starts at the next watcher check \(a new try of the failed watcher start\)/);
    assert.equal(JSON.parse(readFileSync(path.join(goDir('gf1'), 'retry.json'), 'utf8')).retry, watchJson('gf1').launched.retry.at);
    // the go file of the other retry plan stays
    assert.equal(existsSync(path.join(goDir('gf1'), 'wt.json')), true, 'the cleanup keeps a retry go record');
    await settle(() => callsOf(r.root, 'retry.md').length === 2, 'the second start of retry');
    const reset = await settle(async () => { const e = ofType(await events('gf1'), 'auto-launch-reset').filter((x) => x.slug === 'retry'); return e.length && e; }, 'the reset event');
    assert.deepEqual(reset.map((e) => e.by), ['conductor']);
    await ticks(3);
    await quiet();
    assert.equal(callsOf(r.root, 'retry.md').length, 2, 'exactly one second call');
    assert.deepEqual(argsOf(r.root), ['--to-pr retry.md']);
    assert.equal(callsOf(r.root, 'wt.md').length, 1, 'the worktree holds the retry of wt');
  } finally { unregister(['gf1']); }
});

test('dash launch: an old failed start with no hash starts again after a new commit; a plan with Waits for lines gets its own refusal (#395 D2)', async () => {
  const r = goRepo('gf2', 'gf2g', { old: goPlan(), lines: planText(['gf2 PR #1 merged']) });
  try {
    await seen('gf2');
    r.push('old', 'lines'); r.validate('old', 'lines');
    // (c) a failed start of an older dashboard: no hash and no waits, one hour ago; (c2) a plan with Waits for lines
    await failedIn('gf2', { old: { at: ago(3600000), mode: 'pr', state: 'failed' }, lines: { at: ago(0), mode: 'pr', state: 'failed' } });
    r.edit('old', goPlan() + '\nnew commit\n'); r.push('old');
    const old = await launchGo('gf2', 'old');
    assert.equal(old.status, 200);
    assert.equal(old.body.retry, true);
    assert.deepEqual(await launchGo('gf2', 'lines'), { status: 409, body: { error: FAILED_WAITS } }, '(c2)');
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start of old'), ['--to-pr old.md']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), ['--to-pr old.md'], 'one start');
  } finally { unregister(['gf2']); }
});

test('dash launch: the answer and the print name why a met plan waits for a run slot (#395 D3)', async () => {
  const h = path.join(tmp, 'home-dls');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const hold = path.join(tmp, 'gate-hold-dls.json');
  writeFileSync(hold, JSON.stringify(HIGH));
  const api = makeRepo('dls-api', { pipeline: false });
  setPrs('dls-api', [prRow(1, 'MERGED')]);
  const web = makeRepo('dls-web', { plans: { met: metPlan('dls-api PR #1 merged') } });
  mkdirSync(path.join(web, '.plans', '.validations'), { recursive: true });
  writeFileSync(path.join(web, '.plans', '.validations', 'met-validation-round-1.md'), '# round 1\n');
  setPrs('dls-web', []);
  register([{ name: 'dls-api', root: api }, { name: 'dls-web', root: web, group: 'dlsg' }], h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, { DASH_GATE_FRESH_MS: '60000', DASH_GATE_HOLD_FILE: hold }));
  extraServers.push(s);
  try {
    // the watcher saw the lines met, and its start found the closed gate
    await settle(async () => watchJson('dls-web', h)?.met?.met && (await plan('dls-web', 'met', p)).slotWhy, 'the met plan and the closed gate', WAIT_MS, p);
    const a = await launchGo('dls-web', 'met', p);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.match(a.body.slotWhy, /^test hold \(run slots \d+\/\d+\)$/);
    const out = execFileSync(process.execPath, [DASH, '--port', String(p), 'launch', 'dls-web', 'met'], { encoding: 'utf8' });
    assert.match(out.split('\n')[0], /; now it waits: test hold \(run slots \d+\/\d+\)$/);
    assert.deepEqual(argsOf(web), [], 'the closed gate holds the plan');
  } finally { await stop(s); }
});
