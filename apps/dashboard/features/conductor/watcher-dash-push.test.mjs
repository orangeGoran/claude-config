import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../watcher/watcher-helpers.mjs';

test('dash push: one commit with the plan and its validation logs only; staged owner work stays; then dash launch; a second push is skipped', async () => {
  const r = pushRepo('gp1', 'gp1g', { alpha: goPlan(), 'alpha-beta': goPlan() });
  try {
    await seen('gp1');
    r.validate('alpha');
    r.valid('alpha-validation-claude-1.md');
    r.valid('alpha-pre-round-1.md', 'snapshot');
    r.valid('alpha-beta-validation-round-1.md');
    mkdirSync(path.join(r.root, 'src'), { recursive: true });
    writeFileSync(path.join(r.root, 'src', 'x.txt'), 'owner work');
    git(r.root, 'add', '--', 'src/x.txt');
    const before = r.originHead();
    const res = await pushGo('gp1', ['alpha']);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.deepEqual([res.body.pushed, res.body.skipped, res.body.files, res.body.base], [['alpha'], [], 3, 'main']);
    assert.equal(res.body.commit, r.originHead());
    assert.equal(git(r.origin, 'rev-parse', 'main^'), before, 'one commit on top of origin/main');
    assert.deepEqual(r.shown(), ['docs(plans): add alpha plan', '.plans/.validations/alpha-validation-claude-1.md',
      '.plans/.validations/alpha-validation-round-1.md', '.plans/alpha.md'], 'not the snapshot, not the file of alpha-beta');
    assert.equal(git(r.root, 'diff', '--cached', '--name-only'), 'src/x.txt', 'the owner work stays staged');
    assert.throws(() => git(r.origin, 'cat-file', '-e', 'main:src/x.txt'), 'the owner work is not on origin');
    assert.equal((await launchGo('gp1', 'alpha')).status, 200, 'dash launch takes the pushed plan');
    const again = await pushGo('gp1', ['alpha']);
    assert.deepEqual(again, { status: 200, body: { ok: true, commit: null, pushed: [], skipped: ['alpha'], files: 0, base: 'main' } });
    assert.equal(r.originHead(), res.body.commit, 'no new commit');
    const d = dashRun('push', 'gp1', 'alpha');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'nothing to push: all plans are on origin/main\n');
  } finally { unregister(['gp1']); }
});

test('dash push: two plans and a duplicate give one commit with each file once', async () => {
  const r = pushRepo('gp2', 'gp2g', { a: goPlan(), b: goPlan() });
  try {
    await seen('gp2');
    r.validate('a', 'b');
    const d = dashRun('push', 'gp2', 'a', 'b', 'a');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout, 'pushed: ' + r.originHead().slice(0, 7) + ' to origin/main (2 plans, 4 files)\n');
    assert.deepEqual(r.shown(), ['docs(plans): add 2 plans', '.plans/.validations/a-validation-round-1.md',
      '.plans/.validations/b-validation-round-1.md', '.plans/a.md', '.plans/b.md']);
    assert.equal(git(r.origin, 'log', '-1', '--format=%b', 'main'), 'a\nb');
  } finally { unregister(['gp2']); }
});

test('dash push: a file staged by hand, a refused commit and a failed fetch make no commit', async () => {
  const r = pushRepo('gp3', 'gp3g', { c: goPlan() });
  try {
    await seen('gp3');
    r.validate('c');
    const vf = '.plans/.validations/c-validation-round-1.md';
    // the owner staged an older version of the validation log
    writeFileSync(path.join(r.root, vf), 'older\n');
    git(r.root, 'add', '--', vf);
    writeFileSync(path.join(r.root, vf), 'newer\n');
    const before = r.originHead(), head = r.head();
    assert.deepEqual(await pushGo('gp3', ['c']), { status: 409, body: { error: vf + ' is staged by hand: push the plans by hand' } });
    assert.equal(git(r.root, 'show', ':' + vf), 'older', 'the staged text stays');
    git(r.root, 'reset', '-q', '--', vf);
    // a commit-msg hook refuses the commit and prints a made-up secret
    r.hook('commit-msg', 'echo secret-0000 >&2\nexit 1\n');
    const refused = await pushGo('gp3', ['c']);
    assert.deepEqual(refused, { status: 200, body: { ok: false, output: 'not committed: a git hook or the index refused the commit. The dashboard log has the details.' } });
    assert.equal(git(r.root, 'diff', '--cached', '--name-only'), '', 'the index is back as it was');
    assert.ok(!server.out().includes('secret-0000'), 'the server log holds no hook output');
    assert.match(server.out(), /conductor push gp3: commit failed/);
    r.unhook('commit-msg');
    // the origin cannot be fetched
    git(r.root, 'remote', 'set-url', 'origin', path.join(tmp, 'gp3-missing.git'));
    assert.deepEqual(await pushGo('gp3', ['c']), { status: 409, body: { error: 'cannot fetch origin/main: push the plans by hand' } });
    git(r.root, 'remote', 'set-url', 'origin', r.origin);
    assert.equal(r.head(), head, 'no local commit');
    assert.equal(r.originHead(), before, 'origin unchanged');
  } finally { unregister(['gp3']); }
});

test('dash push: one push at a time per repo', async () => {
  const r = pushRepo('gp4', 'gp4g', { a: goPlan(), b: goPlan() });
  const marker = path.join(tmp, 'gp4-pre-push');
  try {
    await seen('gp4');
    r.validate('a', 'b');
    const before = r.originHead();
    r.hook('pre-push', 'touch "' + marker + '"\nsleep 2\n');
    const first = pushGo('gp4', ['a']);
    await until(() => existsSync(marker), 'the first push in its pre-push hook');
    assert.deepEqual(await pushGo('gp4', ['b']), { status: 200, body: { ok: false, output: 'a push of gp4 is running: try again' } });
    const one = await first;
    assert.equal(one.body.ok, true, JSON.stringify(one.body));
    assert.equal(git(r.origin, 'rev-parse', 'main^'), before, 'one commit on origin');
    assert.deepEqual(r.shown(), ['docs(plans): add a plan', '.plans/.validations/a-validation-round-1.md', '.plans/a.md']);
  } finally { r.unhook('pre-push'); unregister(['gp4']); }
});

test('dash push and the pull after a merge: a push skips the pull, and a pull refuses the push (D8)', async () => {
  const r = pushRepo('gp9', 'gp9g', { a: goPlan(), b: goPlan() });
  const held = path.join(tmp, 'gp9-held'), release = path.join(tmp, 'gp9-release');
  // a hook that waits for the release file: it holds its git step until the test lets it go
  const hold = 'touch "' + held + '"\nwhile [ ! -f "' + release + '" ]; do sleep 0.1; done\nrm -f "' + held + '"\n';
  try {
    await seen('gp9');
    r.validate('a', 'b');
    // a push holds the root: the pull after a merge makes no git call
    r.hook('pre-push', hold);
    const first = pushGo('gp9', ['a']);
    await until(() => existsSync(held), 'the push in its pre-push hook');
    setPrs('gp9', [prRow(901, 'MERGED')], 'updated.json');
    const ev1 = await settle(async () => ofType(await events('gp9'), 'pr-merged').find((e) => e.number === 901), 'the first merge');
    assert.match(ev1.pull, /^Not pulled: a plan push runs in .*gp9\. Pull by hand\.$/);
    writeFileSync(release, '');
    assert.equal((await first).body.ok, true);
    r.unhook('pre-push');
    rmSync(release, { force: true });
    // a pull holds the root: a push answers "try again" and changes nothing
    r.otherCommit('docs/other.md', 'other\n');
    r.hook('post-merge', hold);
    setPrs('gp9', [prRow(901, 'MERGED'), prRow(902, 'MERGED')], 'updated.json');
    // the tick's pull holds in the hook: the test acts during the tick, then lets it go
    const t = tick();
    await until(() => existsSync(held), 'the pull in its post-merge hook');
    const before = r.originHead();
    assert.deepEqual(await pushGo('gp9', ['b']), { status: 200, body: { ok: false, output: 'a pull runs in gp9: try again' } });
    assert.equal(r.originHead(), before, 'no push during the pull');
    writeFileSync(release, '');
    await t;
    const ev2 = await settle(async () => ofType(await events('gp9'), 'pr-merged').find((e) => e.number === 902), 'the second merge');
    assert.match(ev2.pull, /^Pulled main in /);
    assert.equal((await pushGo('gp9', ['b'])).body.ok, true, 'the push runs after the pull');
  } finally { writeFileSync(release, ''); r.unhook('pre-push'); r.unhook('post-merge'); unregister(['gp9']); }
});

test('dash push: the fast-forward comes first, the plan guards read the files after it, and another upstream is never used', async () => {
  const r = pushRepo('gp5', 'gp5g', { q: goPlan(), w: goPlan(), m: goPlan() });
  try {
    await seen('gp5');
    r.validate('q', 'w', 'm');
    r.push('q');
    // (1) origin gets owner questions in plan q from another clone; local q is validated and unchanged
    r.otherCommit('.plans/q.md', goPlan(['D1 one'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'));
    const after = r.originHead();
    assert.deepEqual(await pushGo('gp5', ['q']), { status: 409, body: { error: 'the plan has questions for the owner: q' } });
    assert.equal(r.head(), after, 'local main moved to origin/main, with no commit of its own');
    // (2) behind again: the push moves local main first, then pushes on top
    const other = r.otherCommit('notes.txt', 'from the other clone');
    const res = await pushGo('gp5', ['w']);
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.equal(git(r.origin, 'rev-parse', 'main^'), other, 'both commits are on origin');
    // (3) local main tracks another remote branch: the push still moves it to origin/main by name
    const onOther = r.otherCommit('other.txt', 'other branch', 'other');
    git(r.root, 'fetch', '-q', 'origin');
    git(r.root, 'branch', '-q', '-u', 'origin/other');
    const mainNew = r.otherCommit('main2.txt', 'main again');
    const res2 = await pushGo('gp5', ['m']);
    assert.equal(res2.body.ok, true, JSON.stringify(res2.body));
    git(r.root, 'merge-base', '--is-ancestor', mainNew, 'HEAD');
    assert.throws(() => git(r.root, 'merge-base', '--is-ancestor', onOther, 'HEAD'), 'the commit of origin/other is not in local main');
  } finally { unregister(['gp5']); }
});

test('dash ledger: projects[] carries the bootstrap state, and a broken bootstrap.json prints the upgrade line "error (by hand)"', async () => {
  const r = pushRepo('gp11', 'gp11g', {});
  const ok = pushRepo('gp11b', 'gp11g', {});
  try {
    await seen('gp11');
    writeFileSync(path.join(r.root, '.claude', 'bootstrap.json'), 'not json');
    const p = await until(async () => { const x = (await getLedger('gp11g')).body.projects.find((y) => y.name === 'gp11'); return x && x.bootstrap === 'error' && x; }, 'the error state');
    assert.equal(p.upgradeRun, null);
    const other = (await getLedger('gp11g')).body.projects.find((y) => y.name === 'gp11b');
    assert.deepEqual([other.bootstrap, other.upgradeRun], ['missing', null], 'a project never set up');
    const d = dashRun('ledger', 'gp11g');
    assert.equal(d.code, 0, d.stderr);
    assert.ok(d.stdout.includes('\nupgrade gp11: error (by hand)\n'), d.stdout);
    assert.ok(!d.stdout.includes('upgrade gp11b'), 'missing prints no line');
  } finally { unregister(['gp11', 'gp11b']); }
});

test('dash push: a plan with Waits for lines is pushed, never launched', async () => {
  const r = pushRepo('gp6', 'gp6g', { waits: planText(['gp6 PR #1 merged']) });
  try {
    await seen('gp6');
    r.validate('waits');
    const d = dashRun('push', 'gp6', 'waits');
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 2 files\)\n$/);
    assert.deepEqual(await launchGo('gp6', 'waits'), { status: 409, body: { error: 'the plan waits for its Waits for lines: the watcher starts it when they are met' } });
  } finally { unregister(['gp6']); }
});

test('dash push: the refusals change nothing on origin', async () => {
  const r = pushRepo('gp7', 'gp7g', { ok: goPlan(), asks: goPlan(['D1 x'], '## Questions for the owner\n\n- Q1 drop the table?\n\n'), novalid: goPlan() });
  const gen = makeRepo('gp7gen', { plans: { a: goPlan() }, pipeline: false });
  const solo = makeRepo('gp7solo', { plans: { a: goPlan() } });
  register([{ name: 'gp7gen', root: gen, group: 'gp7g' }, { name: 'gp7solo', root: solo }]);
  try {
    await seen('gp7');
    r.validate('ok', 'asks');
    const before = r.originHead();
    const want = [
      ['nobody', ['ok'], 400, 'bad project'],
      ['gp7solo', ['a'], 400, 'bad project'],
      ['gp7gen', ['a'], 400, 'not a pipeline project'],
      ['gp7', [], 400, 'bad slugs'],
      ['gp7', Array.from({ length: 11 }, (_, i) => 'p' + i), 400, 'bad slugs'],
      ['gp7', ['../../x'], 400, 'bad slugs'],
      ['gp7', ['..'], 400, 'bad slugs'],
      ['gp7', 'ok', 400, 'bad slugs'],
      ['gp7', ['nope'], 404, 'plan not found: nope'],
      ['gp7', ['ok', 'asks'], 409, 'the plan has questions for the owner: asks'],
      ['gp7', ['novalid'], 409, 'validate the plan first: novalid'],
    ];
    for (const [project, slugs, status, error] of want)
      assert.deepEqual(await pushGo(project, slugs), { status, body: { error } }, project + ' ' + JSON.stringify(slugs));
    // the checkout on another branch
    git(r.root, 'checkout', '-q', '-b', 'feature');
    assert.deepEqual(await pushGo('gp7', ['ok']), { status: 409, body: { error: r.root + ' is on feature, not main: push the plans by hand' } });
    git(r.root, 'checkout', '-q', 'main');
    // local main one commit ahead of origin
    git(r.root, 'commit', '-q', '--allow-empty', '-m', 'local only');
    assert.deepEqual(await pushGo('gp7', ['ok']), { status: 409, body: { error: 'local main differs from origin/main: push the plans by hand' } });
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    assert.equal(r.originHead(), before, 'origin unchanged');
    // a cross-site request, and a second dashboard on the same HOME
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/conductor/push`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ project: 'gp7', slugs: ['ok'] }) })).status, 403);
    const p2 = await freePort(), q2 = await freePort();
    const second = await startServer(envFor(home, p2, q2));
    extraServers.push(second);
    try {
      assert.deepEqual(await pushGo('gp7', ['ok'], { p: p2 }), { status: 200, body: { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' } });
    } finally { await stop(second); }
    assert.equal(r.originHead(), before, 'origin unchanged');
    const d = dashRun('push', 'gp7', 'novalid');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 validate the plan first: novalid/);
  } finally { unregister(['gp7', 'gp7gen', 'gp7solo']); }
});

test('dash push: a parent plan needs no validation log; dash launch refuses it', async () => {
  const PARENT = '# Plan: Big — parent plan\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n\n- One: not written yet\n';
  const r = pushRepo('gp12', 'gp12g', { kid: goPlan(), 'big-parent': PARENT,
    body: goPlan(['D1 one'], '## Notes\n\n> **Master plan.** quoted\n\n'),
    asks: PARENT + '\n## Questions for the owner\n\n- Q1 drop the table?\n' });
  const REFUSED = { status: 409, body: { error: 'a parent plan is never launched: launch its child plans' } };
  try {
    await seen('gp12');
    r.validate('kid');
    // (a) a parent plan with no validation log goes with a validated child in one commit
    const res = await pushGo('gp12', ['kid', 'big-parent']);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.deepEqual(res.body.pushed, ['kid', 'big-parent']);
    assert.deepEqual(r.shown(), ['docs(plans): add 2 plans', '.plans/.validations/kid-validation-round-1.md', '.plans/big-parent.md', '.plans/kid.md']);
    // (b) dash launch refuses a parent plan, with and without a validation log, and writes no go record
    assert.deepEqual(await launchGo('gp12', 'big-parent'), REFUSED);
    assert.ok(!existsSync(path.join(goDir('gp12'), 'big-parent.json')), 'no go record');
    // (c) a lead edits the parent plan: it is pushed alone as a new commit, still with no validation log
    writeFileSync(path.join(r.root, '.plans', 'big-parent.md'), PARENT + '- Two: not written yet\n');
    const edit = await pushGo('gp12', ['big-parent']);
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.deepEqual(edit.body.pushed, ['big-parent'], JSON.stringify(edit.body));
    // the plan is on origin already, so the commit says update, not add
    assert.deepEqual(r.shown(), ['docs(plans): update big-parent plan', '.plans/big-parent.md']);
    assert.equal(git(r.origin, 'rev-parse', 'main:.plans/big-parent.md'), git(r.root, 'hash-object', '--', '.plans/big-parent.md'));
    // (c1) a new parent plan and an edit of a pushed one in one push: add and update
    writeFileSync(path.join(r.root, '.plans', 'next-parent.md'), PARENT);
    writeFileSync(path.join(r.root, '.plans', 'big-parent.md'), PARENT + '- Two: not written yet\n- Three: not written yet\n');
    const mixed = await pushGo('gp12', ['next-parent', 'big-parent']);
    assert.deepEqual(mixed.body.pushed, ['next-parent', 'big-parent'], JSON.stringify(mixed.body));
    assert.deepEqual(r.shown(), ['docs(plans): add and update 2 plans', '.plans/big-parent.md', '.plans/next-parent.md']);
    assert.equal(git(r.origin, 'log', '-1', '--format=%b', 'main'), 'next-parent\nbig-parent', 'one line per slug');
    // (c2) a go record of the parent plan from before #75, unchanged since: the go list says why it never starts
    mkdirSync(goDir('gp12'), { recursive: true });
    writeFileSync(path.join(goDir('gp12'), 'big-parent.json'), JSON.stringify({ at: new Date().toISOString(),
      blob: git(r.root, 'hash-object', '--', '.plans/big-parent.md'), decisions: [] }));
    assert.deepEqual((await goList('gp12g')).map((g) => [g.slug, g.held]), [['big-parent', 'a parent plan: launch its child plans']]);
    // the watcher holds that go record too: the plan never starts
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the go record of a parent plan starts nothing (#75)');
    unlinkSync(path.join(goDir('gp12'), 'big-parent.json'));
    // (b2) a validation log does not make a parent plan launchable
    r.validate('big-parent');
    assert.deepEqual(await launchGo('gp12', 'big-parent'), REFUSED, 'a log changes nothing');
    assert.ok(!existsSync(path.join(goDir('gp12'), 'big-parent.json')), 'no go record');
    // (d) a marker below the first ## heading does not make a parent plan
    assert.deepEqual(await pushGo('gp12', ['body']), { status: 409, body: { error: 'validate the plan first: body' } });
    // (e) the questions guard still refuses a parent plan
    assert.deepEqual(await pushGo('gp12', ['asks']), { status: 409, body: { error: 'the plan has questions for the owner: asks' } });
    // the parent check of dash launch comes before its questions guard: always the one parent message
    assert.deepEqual(await launchGo('gp12', 'asks'), REFUSED, 'a parent plan with questions');
    // (f) the dash CLI prints the refusal
    const d = dashRun('launch', 'gp12', 'big-parent');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 a parent plan is never launched/);
  } finally { unregister(['gp12']); }
});

test('dash push: a refused push keeps the local commit and gives no hook output; a file changed by a hook is not pushed', async () => {
  const r = pushRepo('gp8', 'gp8g', { a: goPlan(), b: goPlan(), c: goPlan(), d: goPlan() });
  try {
    await seen('gp8');
    r.validate('a', 'b', 'c', 'd');
    const before = r.originHead();
    // the origin refuses, and its hook prints a made-up token
    r.hook('pre-receive', 'echo token=sk-test-0000 >&2\nexit 1\n', path.join(r.origin, 'hooks'));
    const res = await pushGo('gp8', ['a']);
    const sha = r.head();
    assert.deepEqual(res, { status: 200, body: { ok: false, output: 'not pushed: the remote refused it. The commit ' + sha + ' stays on local main. The dashboard log has the details.' } });
    assert.equal(git(r.root, 'rev-parse', 'HEAD^'), before, 'local main is one commit ahead');
    assert.equal(r.originHead(), before);
    assert.match(server.out(), /conductor push gp8: push failed \(the remote refused it\)/);
    assert.ok(!server.out().includes('sk-test-0000'), 'the server log holds no hook output');
    assert.deepEqual(await pushGo('gp8', ['b']), { status: 409, body: { error: 'local main differs from origin/main: push the plans by hand' } });
    r.unhook('pre-receive', path.join(r.origin, 'hooks'));
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // a pre-commit hook adds a line to the plan after its guard: the commit is not pushed
    r.hook('pre-commit', 'echo "added by a hook" >> .plans/b.md\ngit add .plans/b.md\n');
    const changed = await pushGo('gp8', ['b']);
    assert.deepEqual(changed, { status: 200, body: { ok: false, output: 'a file changed during the push: not pushed. The commit ' + r.head() + ' stays on local main.' } });
    assert.equal(r.originHead(), before, 'origin unchanged');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // a pre-commit hook adds a file outside the selected list (also one below .plans/): the commit is not pushed
    r.hook('pre-commit', 'echo extra > .plans/extra.txt\ngit add .plans/extra.txt\n');
    const other = await pushGo('gp8', ['c']);
    assert.deepEqual(other, { status: 200, body: { ok: false, output: 'the commit ' + r.head() + ' holds other files: not pushed' } });
    assert.equal(r.originHead(), before, 'origin unchanged');
    r.unhook('pre-commit');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // origin/main moves after the fetch and before the push (another clone pushes from the pre-commit hook): "origin/main moved"
    const clone = path.join(tmp, 'gp8-mover');
    git(tmp, 'clone', '-q', r.origin, clone);
    writeFileSync(path.join(clone, 'moved.txt'), 'moved');
    git(clone, 'add', '--', 'moved.txt'); git(clone, 'commit', '-qm', 'moved');
    r.hook('pre-commit', 'env -u GIT_DIR -u GIT_INDEX_FILE -u GIT_WORK_TREE git -C "' + clone + '" push -q origin main\n');
    const moved = await pushGo('gp8', ['d']);
    assert.deepEqual(moved, { status: 200, body: { ok: false, output: 'not pushed: origin/main moved. The commit ' + r.head() + ' stays on local main. The dashboard log has the details.' } });
    assert.equal(r.originHead(), git(clone, 'rev-parse', 'HEAD'), 'origin has only the other commit');
    r.unhook('pre-commit');
    git(r.root, 'reset', '-q', '--hard', 'origin/main');
    // the push fails, but origin has the commit (the pre-push hook pushes it, then exits 1): the fetch after it says success
    writeFileSync(path.join(r.root, '.plans', 'e.md'), goPlan());
    r.validate('e');
    r.hook('pre-push', 'read lr ls rr rs\nenv -u GIT_DIR -u GIT_INDEX_FILE -u GIT_WORK_TREE git push --no-verify -q origin "$ls:refs/heads/main"\nexit 1\n');
    const landed = await pushGo('gp8', ['e']);
    assert.equal(landed.body.ok, true, JSON.stringify(landed.body));
    assert.equal(landed.body.commit, r.originHead(), 'origin has the commit of the answer');
  } finally { r.unhook('pre-commit'); r.unhook('pre-push'); unregister(['gp8']); }
});

// ---------- long sprints: the Sprint and Base lines must agree (long sprint plan D4, D5) ----------

/** A validated-plan text with the header lines `lines` (no Base line unless `lines` has one). */
const headPlan = (lines) => '# Plan: go\n\n' + lines.join('\n') + '\n\n## Decisions taken for the owner\n\n- D1 one\n\n## Goal\n\nDo it.\n';
const LONG_WHY = 'the plan is in the long sprint demo: its Base line must be sprint/demo';
const BASE_WHY = 'Base sprint/demo needs a Sprint line that names demo, a long sprint that is proposed, active or paused';

test('dash push: a long sprint plan with Base sprint/demo lands on origin/main; a plan whose Sprint and Base lines do not agree is refused', async () => {
  const PARENT = '# Plan: Big — parent plan\n\n- **Sprint**: demo\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n\n- One: not written yet\n';
  const r = pushRepo('gp20', 'gp20g', {
    good: headPlan(['- **Sprint**: demo', '- **Base**: sprint/demo', '- **Tickets**: #41']),
    onmain: headPlan(['- **Sprint**: demo', '- **Base**: main', '- **Tickets**: #41']),
    nosprint: headPlan(['- **Base**: sprint/demo']),
    quickplan: headPlan(['- **Sprint**: quick', '- **Base**: main', '- **Tickets**: #42']),
    early: headPlan(['- **Sprint**: later', '- **Base**: main', '- **Tickets**: #43']),
    'big-parent': PARENT,
  });
  try {
    await seen('gp20');
    r.validate('good', 'onmain', 'nosprint', 'quickplan', 'early');
    writeSprint('gp20g', 'demo', { kind: 'long' });
    writeSprint('gp20g', 'quick', { tickets: ['#42 Other'] });
    writeSprint('gp20g', 'later', { tickets: ['#43 Later'] });
    // the sprint branch made from main, as dash sprint-branch does
    git(r.root, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
    const branchSha = git(r.origin, 'rev-parse', 'sprint/demo');
    // D4: the refusals change nothing on origin
    const before = r.originHead();
    assert.deepEqual(await pushGo('gp20', ['onmain']), { status: 409, body: { error: LONG_WHY + ': onmain' } });
    assert.deepEqual(await pushGo('gp20', ['nosprint']), { status: 409, body: { error: BASE_WHY + ': nosprint' } });
    assert.equal(r.originHead(), before, 'origin/main unchanged');
    // D5: the plan of the long sprint is pushed to the base branch; the sprint branch does not move
    const res = await pushGo('gp20', ['good']);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true, JSON.stringify(res.body));
    assert.notEqual(r.originHead(), before);
    assert.ok(r.shown().includes('.plans/good.md'));
    assert.equal(git(r.origin, 'rev-parse', 'sprint/demo'), branchSha);
    // a short sprint plan on main, and a parent plan of the long sprint with no Base line: pushed as before
    assert.equal((await pushGo('gp20', ['quickplan'])).body.ok, true);
    assert.equal((await pushGo('gp20', ['big-parent'])).body.ok, true);
    // a plan pushed while its sprint was short; the owner then makes the sprint long: dash launch refuses it
    assert.equal((await pushGo('gp20', ['early'])).body.ok, true);
    writeSprint('gp20g', 'later', { tickets: ['#43 Later'], kind: 'long' });
    assert.deepEqual(await launchGo('gp20', 'early'), { status: 409, body: { error: 'the plan is in the long sprint later: its Base line must be sprint/later' } });
    assert.equal(existsSync(path.join(goDir('gp20'), 'early.json')), false);
  } finally { unregister(['gp20']); }
});

test('watcher: a Waits for plan of a long sprint with Base main does not start; the same plan of a short sprint does', async () => {
  const api = makeRepo('gp21api', { pipeline: false });
  setPrs('gp21api', [prRow(1, 'MERGED')]);
  const wait = ['gp21api PR #1 merged'];
  // sprintPlanText() writes Base: main
  const web = makeRepo('gp21web', { plans: { longplan: sprintPlanText(wait, ['- **Sprint**: demo', '- **Tickets**: #41']) } });
  const web2 = makeRepo('gp21web2', { plans: { shortplan: sprintPlanText(wait, ['- **Sprint**: quick', '- **Tickets**: #42']) } });
  writeSprint('gp21g', 'demo', { kind: 'long' });
  writeSprint('gp21g', 'quick', { tickets: ['#42 Other'] });
  try {
    register([{ name: 'gp21api', root: api }, { name: 'gp21web', root: web, group: 'gp21g' }, { name: 'gp21web2', root: web2, group: 'gp21g' }]);
    // the control: the short sprint plan starts
    const args = await settle(() => argsOf(web2).length && argsOf(web2), 'the short sprint plan starts');
    assert.equal(args[0], '--to-pr shortplan.md');
    await settle(async () => ofType(await events('gp21web'), 'wait-met').length === 1, 'the wait of the long sprint plan is met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the long sprint plan with Base main did not start');
    // the row tells the page why (slot-wait.js)
    assert.equal((await plan('gp21web', 'longplan')).sprintBaseHold, LONG_WHY);
    assert.equal((await plan('gp21web2', 'shortplan')).sprintBaseHold, null);
    // the owner fixes the Base line: the Base hold goes. The repo has no origin/sprint/demo with the plan file, so the
    // merge hold of sprint-merge.mjs takes its place (D9: a failed fetch keeps the hold); watcher-sprints.test.mjs
    // proves the start after the file lands on origin/sprint/demo
    const fixed = path.join(web, '.plans', 'longplan.md');
    writeFileSync(fixed, readFileSync(fixed, 'utf8').replace('- **Base**: main', '- **Base**: sprint/demo'));
    const merged = await settle(async () => { const r = await plan('gp21web', 'longplan'); return r.sprintMergeWait && r; }, 'the merge hold of the long sprint plan');
    assert.equal(merged.sprintBaseHold, null);
    assert.equal(merged.sprintMergeWait, 'waits for the merge of origin/main into sprint/demo');
    await ticks(2);
    assert.deepEqual(argsOf(web), [], 'the long sprint plan waits for the merge');
  } finally { unregister(['gp21api', 'gp21web', 'gp21web2']); }
});
