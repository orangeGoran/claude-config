import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../watcher/watcher-helpers.mjs';

test('contracts jump: opt-in, one submodule-behind event per new tip, and one notification that opens the checklist', async () => {
  const w = subWorld('cj1');
  const web2 = w.addWeb('cj1-web2');
  const c2 = w.push();
  try {
    register([...jumpEntries('cj1'), { name: 'cj1-web2', root: web2, group: 'cj1-group' }]);
    const ev = await settle(async () => { const e = ofType(await events('cj1-web'), 'submodule-behind'); return e.length && e; }, 'submodule-behind');
    assert.equal(ev.length, 1);
    assert.deepEqual({ ...ev[0], at: undefined, project: undefined }, { at: undefined, project: undefined, type: 'submodule-behind',
      path: 'contracts', sprint: null, branch: 'main', pin: w.c1, tip: c2, upstream: 'cj1-api' });
    await settle(() => notes().some((l) => l.includes('cj1-web · submodule behind')
      && (l.includes('checklist%3Dcj1-group') || l.includes('checklist=cj1-group'))
      // the path makes the notifier group key unique, so a second watched path does not replace this one
      && l.includes('plans-?checklist=cj1-group&sub=cj1-web%2Fcontracts')), 'the notification');
    await ticks(3);
    assert.equal(ofType(await events('cj1-web'), 'submodule-behind').length, 1, 'the same tip gives no second event');
    assert.equal(ofType(await events('cj1-web2'), 'submodule-behind').length, 0, 'not watched: no event');
    assert.deepEqual(watchJson('cj1-web2').subs, {});
    const c3 = w.push();
    const ev2 = await settle(async () => { const e = ofType(await events('cj1-web'), 'submodule-behind'); return e.length === 2 && e; }, 'the second event');
    assert.equal(ev2[1].tip, c3);
    const sub = await settle(() => watchJson('cj1-web')?.subs?.contracts?.notedTip === c3 && watchJson('cj1-web').subs.contracts, 'notedTip c3');
    assert.equal(sub.behind, true);
  } finally { unregister(['cj1-api', 'cj1-web', 'cj1-web2']); }
});

test('contracts jump: the card recommends one batch after the open, non-draft PRs on the branch', async () => {
  const w = subWorld('cj2');
  setPrs('cj2-api', [prRow(41, 'OPEN', { headRefName: 'f/41' }), prRow(42, 'OPEN', { headRefName: 'f/42' }),
    prRow(44, 'OPEN', { headRefName: 'f/44', isDraft: true }), prRow(45, 'OPEN', { headRefName: 'f/45', baseRefName: 'other' })]);
  w.push();
  try {
    register(jumpEntries('cj2'));
    const c = await cardIn('cj2-group', 'batch');
    assert.deepEqual(c.recommended.map((p) => p.number), [41, 42]);
    assert.deepEqual(c.drafts.map((p) => p.number), [44]);
    assert.equal(c.behind, true);
    assert.equal(c.upstream, 'cj2-api');
    assert.equal(c.project, 'cj2-web');
    assert.equal(c.path, 'contracts');
    // one PR: "is merged"
    const one = await jumpPost({ project: 'cj2-web', path: 'contracts', prs: [41] });
    assert.equal(one.body.ok, true, JSON.stringify(one.body));
    assert.match(one.body.output, /It starts by itself when #41 is merged\./);
  } finally { unregister(['cj2-api', 'cj2-web']); }
});

test('contracts jump: Confirm writes one jump plan, refuses bad input, and blocks the next jump', async () => {
  const w = subWorld('cj3');
  setPrs('cj3-api', [prRow(41, 'OPEN', { headRefName: 'f/41' }), prRow(42, 'OPEN', { headRefName: 'f/42' }),
    prRow(44, 'OPEN', { headRefName: 'f/44', isDraft: true })]);
  w.push();
  try {
    register(jumpEntries('cj3'));
    await cardIn('cj3-group', 'batch');
    const draft = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [44] });
    assert.equal(draft.status, 200);
    assert.equal(draft.body.ok, false);
    assert.match(draft.body.output, /#44/);
    assert.deepEqual(jumpFiles(w.web), []);
    assert.deepEqual((await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41, 'x'] })).body, { error: 'bad prs' });
    assert.equal((await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41, 'x'] })).status, 400);
    const nope = await jumpPost({ project: 'cj3-web', path: 'nope', prs: [41] });
    assert.deepEqual([nope.status, nope.body], [400, { error: 'not a watched submodule' }]);
    const nobody = await jumpPost({ project: 'nobody', path: 'contracts', prs: [41] });
    assert.deepEqual([nobody.status, nobody.body], [400, { error: 'bad project' }]);
    const evil = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41] }, { Origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    assert.deepEqual(jumpFiles(w.web), []);

    const ok = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [42, 41] });
    assert.equal(ok.body.ok, true, JSON.stringify(ok.body));
    assert.match(ok.body.slug, /^\d{8}-\d{6}-contracts-jump-contracts$/);
    const text = readFileSync(path.join(w.web, '.plans', ok.body.slug + '.md'), 'utf8');
    assert.ok(text.includes('- **Contracts jump**: contracts'));
    const i41 = text.indexOf('- **Waits for**: cj3-api PR #41 merged'), i42 = text.indexOf('- **Waits for**: cj3-api PR #42 merged');
    assert.ok(i41 > 0 && i42 > i41, 'one Waits for line per PR, in number order');
    assert.match(ok.body.output, /git push origin main/);
    assert.match(ok.body.output, /It starts by itself when #41, #42 are merged\./);
    const p = await settle(async () => { const x = await plan('cj3-web', ok.body.slug); return x && x.waits && x.waits.length === 2 && x; }, 'the plan waits');
    assert.deepEqual(p.waits.map((x) => x.met), [false, false]);
    const blocked = await cardIn('cj3-group', 'blocked');
    assert.equal(blocked.blockers[0].slug, ok.body.slug);
    assert.equal(blocked.blockers[0].pushed, false);
    assert.match(blocked.blockers[0].push, /git push origin main/);
    const again = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: [41] });
    assert.equal(again.body.ok, false);
    assert.equal(jumpFiles(w.web).length, 1);
    // more than 50 PRs is a bad request
    const many = await jumpPost({ project: 'cj3-web', path: 'contracts', prs: Array.from({ length: 51 }, (_, i) => i + 1) });
    assert.deepEqual([many.status, many.body], [400, { error: 'bad prs' }]);
    // the owner pushes the plan: the card says pushed
    git(w.web, 'add', '--', '.plans/' + ok.body.slug + '.md');
    git(w.web, 'commit', '-qm', 'docs(plans): add contracts jump plan for contracts');
    git(w.web, 'push', '-q', 'origin', 'main');
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.blockers[0] && c.blockers[0].pushed === true && c; }, 'pushed ✓');

    // archived, but its PR is open: still blocked (by the open jump PR, not by the file)
    mkdirSync(path.join(w.web, '.plans', 'done'), { recursive: true });
    renameSync(path.join(w.web, '.plans', ok.body.slug + '.md'), path.join(w.web, '.plans', 'done', ok.body.slug + '.md'));
    setPrs('cj3-web', [prRow(9, 'OPEN', { headRefName: 'auto/' + ok.body.slug })]);
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.state === 'blocked' && c.blockers.some((b) => b.archived && b.pr && b.pr.number === 9) && c; },
      'blocked by the open jump PR');
    // the open PRs of this repo cannot be read: an unknown PR state blocks
    writeFileSync(path.join(ghData('cj3-web'), 'fail-list'), 'HTTP 502');
    await settle(async () => { const c = await cardOf('cj3-group'); return c && c.state === 'blocked' && c.blockers.some((b) => b.slug === null && b.error) && c; },
      'blocked by an unknown PR state');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'no auto-launch: the PRs are not merged');
  } finally {
    try { unlinkSync(path.join(ghData('cj3-web'), 'fail-list')); } catch {}
    unregister(['cj3-api', 'cj3-web']);
  }
});

test('contracts jump: with no open upstream PR the card offers "jump now", and its plan has no Waits for line', async () => {
  const w = subWorld('cj4');
  setPrs('cj4-api', []);
  // an open PR of the project that is not a jump PR does not block
  setPrs('cj4-web', [prRow(7, 'OPEN', { headRefName: 'feat/other' }), prRow(8, 'OPEN', { headRefName: 'auto/20261101-000000-other-plan' })]);
  w.push();
  const stamps = [];
  try {
    register(jumpEntries('cj4'));
    await cardIn('cj4-group', 'now');
    const r = await jumpPost({ project: 'cj4-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    const f = path.join(w.web, '.plans', r.body.slug + '.md');
    assert.doesNotMatch(readFileSync(f, 'utf8'), /Waits for/);
    assert.match(r.body.output, /Launch it by hand after the push/);
    await cardIn('cj4-group', 'blocked');
    unlinkSync(f);
    await cardIn('cj4-group', 'now');
    // Confirm never overwrites: files with the names of the next seconds exist (empty, so they block nothing)
    for (let s = 0; s < 6; s++) {
      const name = jumpSlug('contracts', planStamp(new Date(Date.now() + s * 1000))) + '.md';
      writeFileSync(path.join(w.web, '.plans', name), 'kept');
      stamps.push(path.join(w.web, '.plans', name));
    }
    const exists = await jumpPost({ project: 'cj4-web', path: 'contracts', prs: [] });
    assert.equal(exists.body.ok, false);
    assert.match(exists.body.output, /A plan with this name exists/);
    for (const s of stamps) assert.equal(readFileSync(s, 'utf8'), 'kept', 'the file is not overwritten');
  } finally {
    for (const s of stamps) try { unlinkSync(s); } catch {}
    unregister(['cj4-api', 'cj4-web']);
  }
});

test('contracts jump: dash ledger prints the card; dash jump writes the plan; dash push and dash launch take it unchanged, not edited or hand-written', async () => {
  const w = subWorld('cj9');
  setPrs('cj9-api', []);
  setPrs('cj9-web', []);
  jumpPushable(w.web);
  w.push();
  try {
    register(jumpEntries('cj9'));
    const card = await cardIn('cj9-group', 'now');
    let d = dashRun('ledger', 'cj9-group');
    assert.equal(d.code, 0, d.stderr);
    assert.ok(d.stdout.includes('contracts cj9-web contracts: now (pin ' + card.pin.slice(0, 7) + ', tip ' + card.tip.slice(0, 7) + ')'), d.stdout);
    const led = await getLedger('cj9-group');
    for (const p of led.body.projects) assert.ok('bootstrap' in p && 'upgradeRun' in p, JSON.stringify(p));
    // a path that is not watched, and a project with no bootstrap.json
    d = dashRun('jump', 'cj9-web', 'nope');
    assert.deepEqual([d.code, d.stderr.trim()], [1, 'dash: 400 not a watched submodule']);
    d = dashRun('upgrade', 'cj9-web');
    assert.deepEqual([d.code, d.stderr.trim()], [1, 'dash: nothing to upgrade']);
    d = dashRun('jump', 'cj9-web', 'contracts');
    assert.equal(d.code, 0, d.stderr);
    const [, slug] = d.stdout.match(/^wrote: (\S+)\n/) || [];
    assert.match(slug || '', /^\d{8}-\d{6}-contracts-jump-contracts$/, d.stdout);
    assert.equal(d.stdout, 'wrote: ' + slug + '\nWrote .plans/' + slug + '.md. Launch it by hand after the push.\n', 'no git push line');
    const file = path.join(w.web, '.plans', slug + '.md');
    const text = readFileSync(file, 'utf8');
    assert.equal(jumpTrust('cj9-web')[slug], createHash('sha256').update(text).digest('hex'));
    // one edited line: no validation log is a refusal for both
    writeFileSync(file, text.replace('## Goal', '## Goal\n\nEdited by hand.'));
    assert.deepEqual(await pushGo('cj9-web', [slug]), { status: 409, body: { error: 'validate the plan first: ' + slug } });
    assert.deepEqual(await launchGo('cj9-web', slug), { status: 409, body: { error: 'validate the plan first' } });
    // a hand-written plan with a Contracts jump line and no log
    writeFileSync(path.join(w.web, '.plans', 'hand.md'), '# Plan: hand\n\n- **Base**: main\n- **Contracts jump**: contracts\n\n## Goal\n\nx\n');
    assert.deepEqual(await pushGo('cj9-web', ['hand']), { status: 409, body: { error: 'validate the plan first: hand' } });
    assert.deepEqual(await launchGo('cj9-web', 'hand'), { status: 409, body: { error: 'validate the plan first' } });
    unlinkSync(path.join(w.web, '.plans', 'hand.md'));
    // the server's own text: pushed and launched with no log
    writeFileSync(file, text);
    d = dashRun('push', 'cj9-web', slug);
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /^pushed: [0-9a-f]{7} to origin\/main \(1 plan, 1 file\)\n$/);
    assert.equal(git(path.join(tmp, 'cj9-web-origin.git'), 'show', 'main:.plans/' + slug + '.md'), text.trimEnd());
    assert.equal((await launchGo('cj9-web', slug)).status, 200);
  } finally { unregister(['cj9-api', 'cj9-web']); }
});

test('contracts jump: a jump plan with PRs (Waits for lines) is pushed with dash push, and dash launch refuses it', async () => {
  const w = subWorld('cj10');
  setPrs('cj10-api', [prRow(41, 'OPEN', { headRefName: 'f/41' })]);
  setPrs('cj10-web', []);
  jumpPushable(w.web);
  w.push();
  try {
    register(jumpEntries('cj10'));
    const card = await cardIn('cj10-group', 'batch');
    const d0 = dashRun('ledger', 'cj10-group');
    assert.ok(d0.stdout.includes('contracts cj10-web contracts: batch (pin ' + card.pin.slice(0, 7) + ', tip ' + card.tip.slice(0, 7) + ', PRs #41)'), d0.stdout);
    const d = dashRun('jump', 'cj10-web', 'contracts', '--pr', '41');
    assert.equal(d.code, 0, d.stderr);
    const slug = d.stdout.split('\n')[0].slice('wrote: '.length);
    assert.match(d.stdout, /It starts by itself when #41 is merged\.\n$/);
    const p = dashRun('push', 'cj10-web', slug);
    assert.equal(p.code, 0, p.stderr);
    assert.deepEqual(await launchGo('cj10-web', slug), { status: 409, body: { error: 'the plan waits for its Waits for lines: the watcher starts it when they are met' } });
  } finally { unregister(['cj10-api', 'cj10-web']); }
});

test('contracts jump: a pin that is not behind gives no event and nothing to jump; setup errors give one submodule-error', async () => {
  subWorld('cj5');
  setPrs('cj5-api', []);
  const bad = makeRepo('cj5-bad', { script: BASE_SCRIPT });
  const nobase = makeRepo('cj5-nobase');
  try {
    register([...jumpEntries('cj5'),
      { name: 'cj5-bad', root: bad, group: 'cj5-group', watchSubmodules: ['nothere'] },
      { name: 'cj5-nobase', root: nobase, group: 'cj5-group', watchSubmodules: ['contracts'] }]);
    const c = await settle(async () => { const r = await getLedger('cj5-group');
      return r.status === 200 && r.body.contracts.find((x) => x.project === 'cj5-web' && x.state === 'up-to-date'); }, 'up-to-date');
    assert.equal(c.behind, false);
    assert.equal(c.relation, 'equal');
    const r = await jumpPost({ project: 'cj5-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /Nothing to jump/);
    await ticks(3);
    assert.equal(ofType(await events('cj5-web'), 'submodule-behind').length, 0);
    const be = ofType(await events('cj5-bad'), 'submodule-error');
    assert.deepEqual(be.map((e) => [e.path, e.reason]), [['nothere', 'submodule not initialized in the main checkout']]);
    const ne = ofType(await events('cj5-nobase'), 'submodule-error');
    assert.deepEqual(ne.map((e) => e.reason), ['no BASE_BRANCH in auto-pipeline.sh']);
    const all = (await getLedger('cj5-group')).body.contracts;
    assert.deepEqual(all.map((x) => [x.project, x.path]), [['cj5-bad', 'nothere'], ['cj5-nobase', 'contracts'], ['cj5-web', 'contracts']], 'sorted by project and path');
    assert.equal(all[0].state, 'error');
    assert.equal(all[0].error, 'submodule not initialized in the main checkout');
    // Confirm on an error card is refused, with the reason, and writes nothing
    const onErr = await jumpPost({ project: 'cj5-bad', path: 'nothere', prs: [] });
    assert.equal(onErr.body.ok, false);
    assert.match(onErr.body.output, /^Cannot jump: submodule not initialized in the main checkout$/);
    assert.deepEqual(jumpFiles(bad), []);
    // a path that is no longer watched leaves watch.json
    assert.ok('nothere' in watchJson('cj5-bad').subs);
    unregister(['cj5-bad']);
    register([{ name: 'cj5-bad', root: bad, group: 'cj5-group' }]);
    await settle(() => watchJson('cj5-bad') && !('nothere' in watchJson('cj5-bad').subs), 'the path leaves subs');
  } finally { unregister(['cj5-api', 'cj5-web', 'cj5-bad', 'cj5-nobase']); }
});

test('contracts jump: a pin on another upstream branch, pushed from another clone, gives the diverged card, not an error', async () => {
  const w = subWorld('cj7');
  setPrs('cj7-api', []);
  const clone = path.join(tmp, 'cj7-clone');
  try {
    // the upstream gets a side branch; another clone of the web repo pins it and pushes, so the main checkout's
    // submodule gets the pinned commit only through the watcher's fetches
    git(w.api, 'checkout', '-q', '-b', 'side');
    writeFileSync(path.join(w.api, 'schema.txt'), 'side');
    git(w.api, 'commit', '-qam', 'side'); git(w.api, 'push', '-q', 'origin', 'side');
    const side = git(w.api, 'rev-parse', 'HEAD');
    git(w.api, 'checkout', '-q', 'main');
    git(tmp, 'clone', '-q', path.join(tmp, 'cj7-web-origin.git'), clone);
    git(clone, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init');
    git(path.join(clone, 'contracts'), 'fetch', '-q', 'origin', 'side');
    git(path.join(clone, 'contracts'), 'checkout', '-q', side);
    git(clone, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-qam', 'pointer at side');
    git(clone, 'push', '-q', 'origin', 'main');
    register(jumpEntries('cj7'));
    const c = await cardIn('cj7-group', 'diverged');
    assert.equal(c.relation, 'ahead', 'the side commit is one ahead of main');
    assert.equal(c.pin, side);
    assert.equal(ofType(await events('cj7-web'), 'submodule-error').length, 0);
    // Confirm on a diverged card is refused and writes nothing
    const r = await jumpPost({ project: 'cj7-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /ahead of origin\/main or on another line/);
    assert.deepEqual(jumpFiles(w.web), []);
  } finally { unregister(['cj7-api', 'cj7-web']); }
});

test('contracts jump: Confirm refuses a project whose plans folder is not <root>/.plans', async () => {
  const w = subWorld('cj8');
  setPrs('cj8-api', []);
  w.push();
  const elsewhere = path.join(tmp, 'cj8-plans');
  mkdirSync(elsewhere, { recursive: true });
  try {
    register([{ name: 'cj8-api', root: w.api },
      { name: 'cj8-web', root: w.web, group: 'cj8-group', watchSubmodules: ['contracts'], plansDir: elsewhere }]);
    await cardIn('cj8-group', 'now');
    const r = await jumpPost({ project: 'cj8-web', path: 'contracts', prs: [] });
    assert.equal(r.body.ok, false);
    assert.match(r.body.output, /A jump plan must go into .*\/\.plans\/: the launcher reads only that folder on origin\/main\./);
    assert.deepEqual(readdirSync(elsewhere).filter((f) => f.includes('-contracts-jump-')), []);
    assert.deepEqual(jumpFiles(w.web), []);
  } finally { unregister(['cj8-api', 'cj8-web']); }
});

test('contracts jump: a plan below a folder named ..cache is inside the root and gets its push state', async () => {
  const w = subWorld('cj11');
  setPrs('cj11-api', []);
  w.push();
  const dotdot = path.join(w.web, '..cache');
  mkdirSync(dotdot, { recursive: true });
  writeFileSync(path.join(dotdot, '20261210-090000-contracts-jump-contracts.md'), '# Plan: jump\n\n- **Base**: main\n- **Contracts jump**: contracts\n\n## Goal\n\nx\n');
  try {
    register([{ name: 'cj11-api', root: w.api },
      { name: 'cj11-web', root: w.web, group: 'cj11-group', watchSubmodules: ['contracts'], plansDir: dotdot }]);
    const c = await cardIn('cj11-group', 'blocked');
    assert.equal(c.blockers[0].slug, '20261210-090000-contracts-jump-contracts');
    assert.equal(c.blockers[0].pushed, false);
    assert.match(c.blockers[0].push, /^git add -- '\.\.cache\/20261210-090000-contracts-jump-contracts\.md'\n/);
  } finally { unregister(['cj11-api', 'cj11-web']); }
});

test('contracts jump: an outside blocker has no push commands', async () => {
  const w = subWorld('cj12');
  setPrs('cj12-api', []); w.push();
  const folder = path.join(tmp, 'cj12-plans');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, '20261210-090000-contracts-jump-contracts.md'), '# Plan: jump\n\n- **Base**: main\n- **Contracts jump**: contracts\n');
  try {
    register([{ name: 'cj12-api', root: w.api },
      { name: 'cj12-web', root: w.web, group: 'cj12-group', watchSubmodules: ['contracts'], plansDir: folder }]);
    const c = await cardIn('cj12-group', 'blocked');
    assert.equal(c.blockers[0].pushed, null);
    assert.equal(c.blockers[0].push, '');
  } finally { unregister(['cj12-api', 'cj12-web']); }
});

test('contracts jump: push quotes a plans folder with a space', async () => {
  const w = subWorld('cj13');
  setPrs('cj13-api', []); w.push();
  const folder = path.join(w.web, 'my plans');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, '20261210-090000-contracts-jump-contracts.md'), '# Plan: jump\n\n- **Base**: main\n- **Contracts jump**: contracts\n');
  try {
    register([{ name: 'cj13-api', root: w.api },
      { name: 'cj13-web', root: w.web, group: 'cj13-group', watchSubmodules: ['contracts'], plansDir: folder }]);
    const c = await cardIn('cj13-group', 'blocked');
    assert.match(c.blockers[0].push, /^git add -- 'my plans\/20261210-090000-contracts-jump-contracts\.md'\n/);
  } finally { unregister(['cj13-api', 'cj13-web']); }
});

test('contracts jump: Settings keep the good submodule paths and name the dropped ones', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const root = makeRepo('cj6-set');
  const root2 = makeRepo('cj6-set2');
  try {
    const r = await post('/api/registry', { projects: [...registry(),
      { name: 'cj6-set', root, watchSubmodules: 'contracts, ../x, libs/api' },
      { name: 'cj6-set2', root: root2, watchSubmodules: '../y' }] });
    assert.equal(r.ok, true);
    assert.ok(r.warnings.some((w) => /^cj6-set: submodule path not kept: \.\.\/x$/.test(w)), JSON.stringify(r.warnings));
    const saved = registry();
    assert.deepEqual(saved.find((e) => e.name === 'cj6-set').watchSubmodules, ['contracts', 'libs/api']);
    assert.equal('watchSubmodules' in saved.find((e) => e.name === 'cj6-set2'), false);
  } finally { writeFileSync(regFile(), oldText); }
});

// ---- contracts on a sprint branch (conductor 3d-3b) ----
const sprintsDir = (group) => path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'sprints');
const dropSprints = (group) => rmSync(sprintsDir(group), { recursive: true, force: true });
/**
 * A contracts world with the active long sprint `demo` in `<p>-group`: `sprint/demo` on the web origin (pin c1) when
 * `web`, and on the submodule origin when `sub` (one commit ahead of c1 when `ahead`). `tip` is the sprint tip.
 */
const sprintWorld = (p, { web = true, sub = true, ahead = true } = {}) => {
  const w = subWorld(p);
  writeSprint(p + '-group', 'demo', { kind: 'long' });
  if (web) git(w.web, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
  let tip = w.c1;
  if (sub) {
    git(w.api, 'checkout', '-q', '-b', 'sprint/demo');
    if (ahead) { writeFileSync(path.join(w.api, 'schema.txt'), 'sprint'); git(w.api, 'commit', '-qam', 'sprint'); }
    git(w.api, 'push', '-q', 'origin', 'sprint/demo');
    tip = git(w.api, 'rev-parse', 'HEAD');
    git(w.api, 'checkout', '-q', 'main');
  }
  return { ...w, tip };
};
const SKEY = 'contracts@sprint/demo';
const subsOf = (name) => watchJson(name)?.subs;
const cardsOf = async (group) => { const r = await getLedger(group); return r.status === 200 && r.body.contracts; };
const cardsIn = (group, want, what) => settle(async () => { const c = await cardsOf(group); return c && want(c) && c; }, what);

test('contracts jump on a sprint: a sprint record and event, two cards, Confirm writes the sprint plan, and each card has its own blockers', async () => {
  const p = 'cj20', web = p + '-web', group = p + '-group';
  const w = sprintWorld(p);
  const c2 = w.push();
  setPrs(p + '-api', []);
  setPrs(web, []);
  try {
    register(jumpEntries(p));
    const rec = await settle(() => subsOf(web)?.[SKEY]?.relation && subsOf(web)[SKEY], 'the sprint record');
    assert.deepEqual([rec.relation, rec.sprint, rec.branch, rec.pin, rec.tip, rec.upstream, rec.error], ['behind', 'demo', 'sprint/demo', w.c1, w.tip, p + '-api', null]);
    const base = subsOf(web).contracts;
    assert.deepEqual([base.relation, base.sprint, base.branch, base.tip], ['behind', null, 'main', c2], 'the base record as before');
    const ev = await settle(async () => { const e = ofType(await events(web), 'submodule-behind'); return e.length === 2 && e; }, 'two events');
    assert.deepEqual(ev.map((e) => [e.sprint, e.branch, e.tip]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [['demo', 'sprint/demo', w.tip], [null, 'main', c2]]);
    // D9: the sprint notification has its own sub key; the base one keeps the plain key
    await settle(() => notes().some((l) => l.includes(web + ' · submodule behind') && l.includes('sub=' + web + '%2Fcontracts%40sprint%2Fdemo')), 'the sprint notification');
    assert.ok(notes().some((l) => l.includes('sub=' + web + '%2Fcontracts') && !l.includes('sub=' + web + '%2Fcontracts%40')), 'the base notification');
    // the subtitle names the sprint, so the two notifications differ on the screen
    assert.ok(notes().some((l) => l.includes('-subtitle contracts · sprint demo -message ') && l.includes('%40sprint%2Fdemo')), 'the sprint subtitle');
    assert.ok(notes().some((l) => l.includes('-subtitle contracts -message ') && !l.includes('%2Fcontracts%40')), 'the base subtitle');
    await ticks(2);
    assert.equal(ofType(await events(web), 'submodule-behind').length, 2, 'the same tips give no second event');
    assert.equal(watchJson(web).subNoted[SKEY], w.tip);

    const cards = await cardsIn(group, (c) => c.length === 2 && c[0].state === 'now' && c[1].state === 'now', 'two cards');
    assert.deepEqual(cards.map((c) => [c.path, c.sprint, c.runBase]), [['contracts', null, 'main'], ['contracts', 'demo', 'sprint/demo']]);
    // a sprint that is not an active long sprint of the group
    const other = await jumpPost({ project: web, path: 'contracts', prs: [], sprint: 'other' });
    assert.deepEqual([other.status, other.body], [400, { error: 'bad sprint' }]);
    assert.deepEqual(jumpFiles(w.web), []);

    const ok = await jumpPost({ project: web, path: 'contracts', prs: [], sprint: 'demo' });
    assert.equal(ok.body.ok, true, JSON.stringify(ok.body));
    const text = readFileSync(path.join(w.web, '.plans', ok.body.slug + '.md'), 'utf8');
    for (const l of ['- **Base**: sprint/demo', '- **Sprint**: demo', '- **Contracts jump**: contracts']) assert.ok(text.includes(l), l);
    assert.equal(jumpTrust(web)[ok.body.slug], createHash('sha256').update(text).digest('hex'));
    assert.match(ok.body.output, /git push origin main/);
    assert.match(ok.body.output, /The merge of main into sprint\/demo brings it there; then it runs there\.$/);
    const after = await cardsIn(group, (c) => c[1].state === 'blocked', 'the sprint card is blocked');
    assert.equal(after[1].blockers[0].slug, ok.body.slug);
    assert.equal(after[0].state, 'now', 'the base card is not blocked by a sprint plan');

    // its PR is merged on the sprint branch and the file is still in .plans/: it does not block
    const merged = prRow(9, 'MERGED', { headRefName: 'auto/' + ok.body.slug, baseRefName: 'sprint/demo' });
    setPrs(web, [merged]);
    await cardsIn(group, (c) => c[1].state === 'now', 'a merged sprint jump does not block');
    // the PR is not in the PR list (only the newest PRs are), but the sprint branch has the plan in .plans/done/
    setPrs(web, []);
    await cardsIn(group, (c) => c[1].state === 'blocked', 'with no PR row the sprint plan blocks');
    const clone = path.join(tmp, p + '-clone');
    git(tmp, 'clone', '-q', '-b', 'sprint/demo', path.join(tmp, web + '-origin.git'), clone);
    mkdirSync(path.join(clone, '.plans', 'done'), { recursive: true });
    writeFileSync(path.join(clone, '.plans', 'done', ok.body.slug + '.md'), text);
    git(clone, 'add', '.plans');
    git(clone, 'commit', '-qm', 'the sprint jump ran');
    git(clone, 'push', '-q', 'origin', 'sprint/demo');
    const done = await cardsIn(group, (c) => c[1].state === 'now', 'a sprint jump plan in .plans/done/ of the sprint branch does not block');
    assert.deepEqual(subsOf(web)[SKEY].doneJumps, [ok.body.slug]);
    assert.equal(subsOf(web).contracts.doneJumps, null, 'the base record reads no done plans');
    assert.equal(done[0].state, 'now');
    // a base jump plan blocks only the base card
    const baseOk = await jumpPost({ project: web, path: 'contracts', prs: [] });
    assert.equal(baseOk.body.ok, true, JSON.stringify(baseOk.body));
    const baseFile = path.join(w.web, '.plans', baseOk.body.slug + '.md');
    assert.ok(readFileSync(baseFile, 'utf8').includes('- **Base**: main'));
    const byBase = await cardsIn(group, (c) => c[0].state === 'blocked', 'the base plan blocks the base card');
    assert.deepEqual([byBase[0].blockers[0].slug, byBase[1].state], [baseOk.body.slug, 'now'], 'the sprint card is not blocked by a base plan');
    unlinkSync(baseFile);
    await cardsIn(group, (c) => c[0].state === 'now', 'the base card is free again');
    // an open jump PR blocks only the card of its own base branch
    const head = 'auto/20261212-000000-contracts-jump-contracts';
    setPrs(web, [merged, prRow(10, 'OPEN', { headRefName: head, baseRefName: 'sprint/demo' })]);
    await cardsIn(group, (c) => c[1].state === 'blocked' && c[0].state === 'now', 'the sprint jump PR blocks the sprint card');
    setPrs(web, [merged, prRow(11, 'OPEN', { headRefName: head })]);
    await cardsIn(group, (c) => c[0].state === 'blocked' && c[1].state === 'now', 'the base jump PR blocks the base card');

    // a second active long sprint: base, beta, demo
    writeSprint(group, 'beta', { kind: 'long' });
    const three = await cardsIn(group, (c) => c.length === 3, 'three cards');
    assert.deepEqual(three.map((c) => c.sprint), [null, 'beta', 'demo']);
  } finally { dropSprints(group); unregister([p + '-api', web]); }
});

test('contracts jump on a sprint: a missing, deleted or unreadable sprint branch gives its own error, and the base record keeps its own', async () => {
  const p = 'cj21', web = p + '-web';
  const w = sprintWorld(p, { sub: false });
  setPrs(p + '-api', []);
  setPrs(web, []);
  const subText = 'no origin/sprint/demo in the submodule: the backend CI makes it on the first push to sprint/demo';
  try {
    register(jumpEntries(p));
    const s1 = await settle(() => subsOf(web)?.[SKEY]?.error === subText && subsOf(web), 'no sprint branch in the submodule');
    assert.deepEqual([s1.contracts.error, s1.contracts.relation, s1[SKEY].sprint], [null, 'equal', 'demo']);
    const errs = await settle(async () => { const e = ofType(await events(web), 'submodule-error'); return e.length && e; }, 'the error event');
    assert.deepEqual(errs.map((e) => [e.path, e.sprint, e.reason]), [['contracts', 'demo', subText]]);
    // the backend CI makes the branch: the record is good
    git(w.api, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'equal', 'the sprint record is good');
    // the branch is deleted: the remote-tracking ref stays in the submodule, and the record does not trust it
    git(w.api, 'push', '-q', 'origin', ':refs/heads/sprint/demo');
    assert.equal(git(path.join(w.web, 'contracts'), 'rev-parse', 'origin/sprint/demo'), w.c1);
    const s2 = await settle(() => subsOf(web)?.[SKEY]?.error === subText && subsOf(web), 'the stale ref is not trusted');
    assert.equal(s2[SKEY].tip, null);
    // the submodule origin cannot be read for a while
    git(w.api, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'equal', 'good again');
    renameSync(w.bare, w.bare + '-moved');
    try {
      const s3 = await settle(() => { const x = subsOf(web); return x && x.contracts.error && x[SKEY].error && x; }, 'both records fail');
      assert.equal(s3.contracts.error, 'cannot fetch the submodule');
      assert.equal(s3[SKEY].error, 'cannot read the submodule origin');
      const e3 = ofType(await events(web), 'submodule-error').slice(-2).map((e) => [e.sprint, e.reason]);
      assert.deepEqual(e3.sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        [['demo', 'cannot read the submodule origin'], [null, 'cannot fetch the submodule']]);
    } finally { renameSync(w.bare + '-moved', w.bare); }
    await settle(() => { const x = subsOf(web); return x && !x.contracts.error && !x[SKEY].error; }, 'both records are good again');
    // the branch is on the submodule origin, but its fetch fails (a ref below the target ref blocks it): the D5 fetch text
    const subDir = path.join(w.web, 'contracts');
    git(subDir, 'update-ref', '-d', 'refs/remotes/origin/sprint/demo');
    git(subDir, 'update-ref', 'refs/remotes/origin/sprint/demo/block', w.c1);
    try {
      const s4 = await settle(() => subsOf(web)?.[SKEY]?.error === 'cannot fetch origin/sprint/demo' && subsOf(web), 'the sprint fetch fails');
      assert.deepEqual([s4.contracts.error, s4.contracts.relation], [null, 'equal'], 'the base record keeps its own');
      const e4 = ofType(await events(web), 'submodule-error').slice(-1).map((e) => [e.sprint, e.reason]);
      assert.deepEqual(e4, [['demo', 'cannot fetch origin/sprint/demo']]);
    } finally { git(subDir, 'update-ref', '-d', 'refs/remotes/origin/sprint/demo/block'); }
    await settle(() => { const x = subsOf(web); return x && !x[SKEY].error; }, 'the sprint record is good after the fetch works');
  } finally { dropSprints(p + '-group'); unregister([p + '-api', web]); }
});

test('contracts jump on a sprint: no sprint branch on the frontend origin names dash sprint-branch; an unreadable origin and a failed sprint fetch give their own texts', async () => {
  const p = 'cj22', web = p + '-web';
  const w = sprintWorld(p, { web: false });
  setPrs(p + '-api', []);
  setPrs(web, []);
  const origin = path.join(tmp, web + '-origin.git');
  try {
    register(jumpEntries(p));
    const s = await settle(() => subsOf(web)?.[SKEY]?.error && subsOf(web), 'the sprint record error');
    assert.equal(s[SKEY].error, 'no origin/sprint/demo on ' + web + ': run dash sprint-branch');
    assert.deepEqual([s.contracts.error, s.contracts.relation], [null, 'equal']);
    // dash sprint-branch made the branch: the record is good
    git(w.web, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind' && !subsOf(web)[SKEY].error, 'the sprint record is good');
    // the frontend origin cannot be read for a while
    renameSync(origin, origin + '-moved');
    try {
      await settle(() => subsOf(web)?.[SKEY]?.error === 'cannot read the origin of ' + web, 'the frontend origin cannot be read');
    } finally { renameSync(origin + '-moved', origin); }
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind' && !subsOf(web)[SKEY].error, 'good again');
    // the branch is on the frontend origin, but its fetch fails (a ref below the target ref blocks it)
    git(w.web, 'update-ref', '-d', 'refs/remotes/origin/sprint/demo');
    git(w.web, 'update-ref', 'refs/remotes/origin/sprint/demo/block', git(w.web, 'rev-parse', 'HEAD'));
    try {
      const s2 = await settle(() => subsOf(web)?.[SKEY]?.error === 'cannot fetch origin/sprint/demo' && subsOf(web), 'the frontend sprint fetch fails');
      assert.equal(s2.contracts.error, null, 'the base record keeps its own');
    } finally { git(w.web, 'update-ref', '-d', 'refs/remotes/origin/sprint/demo/block'); }
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind' && !subsOf(web)[SKEY].error, 'the sprint record is good after the fetch works');
  } finally { dropSprints(p + '-group'); unregister([p + '-api', web]); }
});

test('contracts jump on a sprint: a project with no group gets no sprint record, and Confirm with a sprint gives bad sprint', async () => {
  const p = 'cj25', web = p + '-web';
  const w = sprintWorld(p);
  setPrs(p + '-api', []);
  setPrs(web, []);
  try {
    register(jumpEntries(p).map(({ group, ...e }) => e));
    const s = await settle(() => subsOf(web)?.contracts?.relation && subsOf(web), 'the base record');
    await ticks(1);
    assert.deepEqual(Object.keys(subsOf(web)), ['contracts'], 'no sprint record without a group');
    assert.equal(s.contracts.sprint, null);
    const r = await jumpPost({ project: web, path: 'contracts', prs: [], sprint: 'demo' });
    assert.deepEqual([r.status, r.body], [400, { error: 'bad sprint' }]);
    assert.deepEqual(jumpFiles(w.web), []);
  } finally { dropSprints(p + '-group'); unregister([p + '-api', web]); }
});

test('contracts jump on a sprint: a Waits for fetch of origin/sprint/demo in the same tick does not leave the sprint record on a stale pin', async () => {
  const p = 'cj24', web = p + '-web', group = p + '-group';
  const w = sprintWorld(p);
  const c2 = w.push();   // only on the submodule's main: the waiting plan below never becomes met, so it never starts
  setPrs(p + '-api', []);
  setPrs(web, []);
  // no default fetch refspec: a fetch with no explicit refspec writes only FETCH_HEAD, so refs/remotes/origin/sprint/demo
  // moves only when the sprint record runs its own explicit fetch (its own sprintfetch key, not the shared fetch key)
  git(w.web, 'config', '--unset-all', 'remote.origin.fetch');
  const origin = path.join(tmp, web + '-origin.git');
  try {
    register(jumpEntries(p));
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind' && subsOf(web)[SKEY].pin === w.c1, 'the sprint record on c1');
    // a waiting plan of the group on sprint/demo: checkCondition() fetches origin sprint/demo with no refspec,
    // in each tick before the watched submodules (step 5 before step 5b)
    writeFileSync(path.join(w.web, '.plans', '20261212-000001-wait-sprint.md'), '# Plan: wait\n\n- **Base**: sprint/demo\n- **Sprint**: demo\n'
      + '- **Waits for**: submodule contracts contains ' + c2 + '\n\n## Goal\n\nWait.\n');
    await settle(() => watchJson(web)?.waits?.['20261212-000001-wait-sprint']?.[0]?.met === false, 'the plan waits');
    // a new commit on the frontend origin's sprint/demo moves the pin to the sprint tip (from another clone)
    const clone = path.join(tmp, p + '-clone');
    git(tmp, 'clone', '-q', '-b', 'sprint/demo', origin, clone);
    git(clone, 'update-index', '--cacheinfo', '160000,' + w.tip + ',contracts');
    git(clone, 'commit', '-qm', 'pin at the sprint tip');
    git(clone, 'push', '-q', 'origin', 'sprint/demo');
    const rec = await settle(() => subsOf(web)?.[SKEY]?.pin === w.tip && subsOf(web)[SKEY], 'the sprint record reads the new pin');
    assert.deepEqual([rec.relation, rec.error], ['equal', null]);
    assert.equal(git(w.web, 'rev-parse', 'refs/remotes/origin/sprint/demo'), git(clone, 'rev-parse', 'HEAD'));
    assert.equal(subsOf(web).contracts.pin, w.c1, 'the base record keeps the pin of main');
  } finally { dropSprints(group); unregister([p + '-api', web]); }
});

test('contracts jump on a sprint: pause and resume keep the noted tip; ended or removed sprints drop it', async () => {
  const p = 'cj23', web = p + '-web', group = p + '-group';
  const w = sprintWorld(p);
  setPrs(p + '-api', []);
  setPrs(web, []);
  const file = path.join(sprintsDir(group), 'demo.md');
  const behind = async () => ofType(await events(web), 'submodule-behind');
  try {
    register(jumpEntries(p));
    await settle(async () => (await behind()).length === 1, 'the sprint event');
    assert.equal((await behind())[0].sprint, 'demo');
    // paused: no record, only the base card, and the noted tip stays
    writeSprint(group, 'demo', { kind: 'long', status: 'paused' });
    const x = await settle(() => watchJson(web) && !(SKEY in watchJson(web).subs) && watchJson(web), 'no record while paused');
    assert.equal(x.subNoted[SKEY], w.tip);
    const one = await cardsIn(group, (c) => c.length === 1, 'only the base card');
    assert.equal(one[0].sprint, null);
    // Confirm on a paused sprint, or with a sprint that is not a string, is refused and writes nothing
    for (const sprint of ['demo', 5]) {
      const r = await jumpPost({ project: web, path: 'contracts', prs: [], sprint });
      assert.deepEqual([r.status, r.body], [400, { error: 'bad sprint' }], 'sprint ' + JSON.stringify(sprint));
    }
    assert.deepEqual(jumpFiles(w.web), []);
    // active again with the same tip: the record is back, no second event
    writeSprint(group, 'demo', { kind: 'long' });
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind', 'the record is back');
    await ticks(2);
    assert.equal((await behind()).length, 1, 'a resume gives no second event');
    // a file that cannot be read for one tick keeps the key
    chmodSync(file, 0o000);
    try {
      await settle(() => watchJson(web) && !(SKEY in watchJson(web).subs), 'no record while the file cannot be read');
      await ticks(1);
      assert.equal(watchJson(web).subNoted[SKEY], w.tip, 'the key stays while the file cannot be read');
    } finally { chmodSync(file, 0o644); }
    assert.equal(watchJson(web).subNoted[SKEY], w.tip);
    await settle(() => subsOf(web)?.[SKEY]?.relation === 'behind', 'the record is back after the read error');
    await ticks(1);
    assert.equal((await behind()).length, 1, 'no second event after the read error');
    // ended: the key is gone
    writeSprint(group, 'demo', { kind: 'long', status: 'ended' });
    await settle(() => watchJson(web) && !(SKEY in watchJson(web).subNoted), 'ended drops the key');
    // a new sprint of the same name notes the tip again; the file removed drops it
    writeSprint(group, 'demo', { kind: 'long' });
    await settle(() => watchJson(web)?.subNoted?.[SKEY] === w.tip, 'noted again');
    unlinkSync(file);
    await settle(() => watchJson(web) && !(SKEY in watchJson(web).subNoted), 'a removed file drops the key');
  } finally { dropSprints(group); unregister([p + '-api', web]); }
});
