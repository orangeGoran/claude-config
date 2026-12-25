import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, issueData, issueCalls, tickServer, tickRaw, metWorld, resumeWhenFree, bin, ghDir, home, port, qaPort, server, notifyLog } from '../watcher/watcher-helpers.mjs';

for (const [status, first] of [['active', 'zzz'], ['proposed', 'aaa']]) {
  test('sprints: with sprint s1 ' + status + ', the first free slot goes to ' + first, async () => {
    const tag = status === 'active' ? 'a' : 'p';
    const api = makeRepo('api41' + tag, { pipeline: false });
    setPrs('api41' + tag, [prRow(1, 'MERGED')]);
    const wait = ['api41' + tag + ' PR #1 merged'];
    const web = makeRepo('web41' + tag, { plans: {
      aaa: sprintPlanText(wait, []),
      zzz: sprintPlanText(wait, ['- **Sprint**: s1', '- **Tickets**: #41']),
    } });
    // a proposed sprint with no Kind line reads as a branch sprint: Kind base keeps the Base: main plan zzz startable
    writeSprint('sp41' + tag, 's1', { status, kind: status === 'proposed' ? 'base' : '' });
    try {
      register([{ name: 'api41' + tag, root: api }, { name: 'web41' + tag, root: web, group: 'sp41' + tag }]);
      await settle(async () => ofType(await events('web41' + tag), 'wait-met').length === 2, 'two wait-met');
      const args = await settle(() => argsOf(web).length && argsOf(web), 'the first start');
      assert.equal(args[0], '--to-pr ' + first + '.md');
      await settle(() => argsOf(web).length === 2, 'the second start, at a later tick');
    } finally { unregister(['api41' + tag, 'web41' + tag]); }
  });
}


test('sprints: a Waits for plan of a paused sprint does not start; after Resume it starts', async () => {
  const api = makeRepo('api41z', { pipeline: false });
  setPrs('api41z', [prRow(1, 'MERGED')]);
  const web = makeRepo('web41z', { plans: { zzz: sprintPlanText(['api41z PR #1 merged'], ['- **Sprint**: s1', '- **Tickets**: #41']) } });
  writeSprint('sp41z', 's1', { status: 'paused' });
  try {
    register([{ name: 'api41z', root: api }, { name: 'web41z', root: web, group: 'sp41z' }]);
    await settle(async () => ofType(await events('web41z'), 'wait-met').length === 1, 'the wait is met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the plan of the paused sprint did not start');
    // the row tells the page why it waits (slot-wait.js: "sprint s1 is paused")
    const row = await plan('web41z', 'zzz');
    assert.equal(row.sprintPaused, true);
    assert.equal(row.sprint, 's1');
    writeSprint('sp41z', 's1');
    assert.equal((await plan('web41z', 'zzz')).sprintPaused, false, 'Resume clears the flag');
    const args = await settle(() => argsOf(web).length && argsOf(web), 'the start after Resume');
    assert.equal(args[0], '--to-pr zzz.md');
  } finally { unregister(['api41z', 'web41z']); }
});

test('sprints: a Waits for plan of a proposed sprint with a branch does not start before Confirm', async () => {
  const api = makeRepo('api41u', { pipeline: false });
  setPrs('api41u', [prRow(1, 'MERGED')]);
  // the plan names the sprint and its branch: the branch sprint/s1 comes only at Confirm
  const text = '# Plan: test\n\n- **Base**: sprint/s1\n- **Sprint**: s1\n- **Tickets**: #41\n- **Waits for**: api41u PR #1 merged\n\n## Goal\n\nDo it.\n';
  const web = makeRepo('web41u', { plans: { zzz: text } });
  // a proposed sprint with no Kind line runs on its branch once confirmed
  writeSprint('sp41u', 's1', { status: 'proposed' });
  try {
    register([{ name: 'api41u', root: api }, { name: 'web41u', root: web, group: 'sp41u' }]);
    await settle(async () => ofType(await events('web41u'), 'wait-met').length === 1, 'the wait is met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the plan of the proposed sprint did not start');
    // the row tells the page why it waits (slot-wait.js: "sprint s1 waits for Confirm")
    const row = await plan('web41u', 'zzz');
    assert.equal(row.sprintUnconfirmed, true);
    assert.equal(row.sprintBaseHold, null, 'the Sprint and Base lines agree: only the Confirm hold holds it');
    writeSprint('sp41u', 's1', { kind: 'branch' });
    assert.equal((await plan('web41u', 'zzz')).sprintUnconfirmed, false, 'Confirm clears the flag');
  } finally { unregister(['api41u', 'web41u']); }
});

test('sprints: dash launch refuses a plan whose sprint is not active, and a plan with no sprint while everything else waits', async () => {
  const sp = (name) => sprintPlanText([], ['- **Sprint**: ' + name, '- **Tickets**: #41']);
  const r = goRepo('gos', 'gosg', { s9plan: sp('s9'), nosprint: goPlan(), runs: goPlan(), late: goPlan(), errplan: sp('s2'),
    ticketplan: sprintPlanText([], ['- **Tickets**: #41']) });
  try {
    await seen('gos');
    r.push('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan'); r.validate('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan');
    writeSprint('gosg', 's9', { status: 'proposed', kind: 'base' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is proposed" } });
    writeSprint('gosg', 's9', { status: 'paused' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is paused" } });
    rmSync(path.join(home, '.claude', 'pipeline-dashboard', 'groups', 'gosg', 'sprints', 's9.md'));
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is missing" } });
    writeSprint('gosg', 's2', { checkpoints: ['#99'] });
    assert.deepEqual(await launchGo('gos', 'errplan'), { status: 409, body: { error: "the plan's sprint s2 is active with errors" } });
    writeSprint('gosg', 's1');
    assert.deepEqual(await launchGo('gos', 'nosprint'), { status: 409, body: { error: 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand' } });
    for (const s of ['s9plan', 'errplan', 'nosprint']) assert.equal(existsSync(path.join(goDir('gos'), s + '.json')), false, s);
    // a plan with no Sprint line for a ticket of the active sprint is sprint work: not held
    setLoad(HIGH);
    assert.equal((await launchGo('gos', 'ticketplan')).body.queued, true);
    assert.equal((await goList('gosg')).find((g) => g.slug === 'ticketplan').held, null);
    rmSync(path.join(goDir('gos'), 'ticketplan.json'));
    setLoad(CALM);
    const d = dashRun('launch', 'gos', 'nosprint');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 sprint s1 is active and everything else waits/);
    setLoad(HIGH);   // the queued plans stay in the go list while the tests read it
    writeSprint('gosg', 's1', { ee: 'runs' });
    assert.deepEqual((await launchGo('gos', 'runs')).body.queued, true);
    // the owner sets the sprint to "everything else waits" after the launch: the go plan is held, and does not start
    writeSprint('gosg', 's1');
    const waitsWhy = 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand';
    assert.equal((await goList('gosg')).find((g) => g.slug === 'runs').held, waitsWhy);
    setLoad(CALM);
    await ticks(4);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the held go plan did not start');
    setLoad(HIGH);
    writeSprint('gosg', 's1', { deadline: sprintTime(new Date(Date.now() - 5 * 60000)) });
    assert.deepEqual((await launchGo('gos', 'late')).body.queued, true, 'after the deadline the sprint no longer blocks');
  } finally { setLoad(CALM); unregister(['gos']); }
});

// ---------- long sprints: POST /api/sprint/branch and dash sprint-branch (long sprint plan D2, D3, D7) ----------

/** POST /api/sprint/branch on the test server: gives { status, body }. */
const branchPost = async (group, name) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/sprint/branch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, name }) });
  return { status: r.status, body: await r.json() };
};
/** The sha of `ref` in the git folder `dir`, or '' when it is missing. */
const shaOf = (dir, ref) => { try { return git(dir, 'rev-parse', '--verify', '-q', ref); } catch { return ''; } };
/** Writes `.claude/bootstrap.json` of the repo `root` (a string as it is, else JSON). */
const bootstrap = (root, v) => writeFileSync(path.join(root, '.claude', 'bootstrap.json'), typeof v === 'string' ? v : JSON.stringify(v));

test('sprints: sprint-branch makes sprint/<name> from the base branch of each pipeline repo; again it says exists', async () => {
  const a = pushRepo('sba', 'sbg', {});
  const b = pushRepo('sbb', 'sbg', {});
  // sbb runs on develop: its auto-pipeline.sh names it, and its origin has a develop branch one commit ahead of main
  writeFileSync(path.join(b.root, '.claude', 'scripts', 'auto-pipeline.sh'), 'BASE_BRANCH="develop"\n' + PIPE_SCRIPT);
  const devSha = b.otherCommit('dev.txt', 'dev\n', 'develop');
  writeSprint('sbg', 'demo', { kind: 'long' });
  try {
    await seen('sba'); await seen('sbb');
    const r = await branchPost('sbg', 'demo');
    assert.deepEqual(r, { status: 200, body: { ok: true, branch: 'sprint/demo', repos: [
      { project: 'sba', base: 'main', result: 'made' }, { project: 'sbb', base: 'develop', result: 'made' }] } });
    assert.equal(shaOf(a.origin, 'refs/heads/sprint/demo'), a.originHead());
    assert.equal(shaOf(b.origin, 'refs/heads/sprint/demo'), devSha);
    assert.equal(shaOf(a.root, 'refs/remotes/origin/sprint/demo'), a.originHead());
    assert.equal(shaOf(b.root, 'refs/remotes/origin/sprint/demo'), devSha);
    // again: both exist, nothing moves
    const again = await branchPost('sbg', 'demo');
    assert.deepEqual(again.body.repos.map((x) => x.result), ['exists', 'exists']);
    assert.equal(shaOf(b.origin, 'refs/heads/sprint/demo'), devSha);
    // the CLI: one line per repo, exit 0
    const d = dashRun('sprint-branch', 'sbg', 'demo');
    assert.equal(d.code, 0, d.stderr);
    assert.deepEqual(d.stdout.trim().split('\n'), ['sba: sprint/demo exists', 'sbb: sprint/demo exists']);
  } finally { unregister(['sba', 'sbb']); }
});

test('sprints: sprint-branch keeps an existing branch, refuses a deploy branch and an unreadable bootstrap.json, and dash exits 1', async () => {
  const names = ['sbc', 'sbd', 'sbe', 'sbf', 'sbh', 'sbi'];
  const r = Object.fromEntries(names.map((n) => [n, pushRepo(n, 'sbx', {})]));
  // sbc: origin has sprint/demo at another commit already
  const old = r.sbc.otherCommit('old.txt', 'old\n', 'sprint/demo');
  bootstrap(r.sbd.root, { git: { staging: 'sprint/demo' } });
  bootstrap(r.sbe.root, '{ not json');
  bootstrap(r.sbf.root, { git: { prod: 'refs/heads/Sprint/Demo' } });
  bootstrap(r.sbh.root, { git: null });
  bootstrap(r.sbi.root, { git: { staging: '', prod: 'main' } });
  writeSprint('sbx', 'demo', { kind: 'long' });
  try {
    for (const n of names) await seen(n);
    const res = await branchPost('sbx', 'demo');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, false);
    assert.deepEqual(res.body.repos.map((x) => x.project + ' ' + (x.cause || x.result)), [
      'sbc exists',
      'sbd sprint/demo is a deploy branch of sbd',
      'sbe cannot read .claude/bootstrap.json of sbe',
      'sbf sprint/demo is a deploy branch of sbf',
      'sbh made',
      'sbi made',
    ]);
    assert.equal(shaOf(r.sbc.origin, 'refs/heads/sprint/demo'), old, 'the create-only push never moves an existing branch');
    for (const n of ['sbd', 'sbe', 'sbf']) assert.equal(shaOf(r[n].origin, 'refs/heads/sprint/demo'), '', n);
    // the CLI prints every repo line, the made and the failed ones, then exits 1
    rmSync(path.join(r.sbe.root, '.claude', 'bootstrap.json'));
    const d = dashRun('sprint-branch', 'sbx', 'demo');
    assert.equal(d.code, 1);
    assert.deepEqual(d.stdout.trim().split('\n'), ['sbc: sprint/demo exists', 'sbd: failed: sprint/demo is a deploy branch of sbd',
      'sbe: made sprint/demo from origin/main', 'sbf: failed: sprint/demo is a deploy branch of sbf', 'sbh: sprint/demo exists', 'sbi: sprint/demo exists']);
  } finally { unregister(names); }
});

test('sprints: sprint-branch says exists when another client makes the branch during the push, and fails with a fixed text for a gone origin', async () => {
  const race = pushRepo('sbr', 'sby', {});
  const gone = pushRepo('sbo', 'sby', {});
  // a pre-push hook makes sprint/demo on origin from a second clone, just before the real push reaches origin
  const other = race.otherCommit('other.txt', 'other\n', 'other');
  const clone = path.join(tmp, 'sbr-clone-1');
  race.hook('pre-push', 'unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\ngit -C "' + clone + '" push -q --no-verify origin HEAD:refs/heads/sprint/demo\nexit 0\n');
  renameSync(gone.origin, gone.origin + '-gone');
  writeSprint('sby', 'demo', { kind: 'long' });
  try {
    await seen('sbr'); await seen('sbo');
    const res = await branchPost('sby', 'demo');
    assert.deepEqual(res.body.repos.map((x) => x.project + ' ' + (x.cause || x.result)), ['sbr exists', 'sbo cannot fetch origin/main']);
    assert.equal(res.body.ok, false);
    assert.equal(shaOf(race.origin, 'refs/heads/sprint/demo'), other, 'the branch keeps the sha of the other client');
    assert.ok(!JSON.stringify(res.body).includes(tmp), 'no path in the answer');
  } finally { race.unhook('pre-push'); unregister(['sbr', 'sbo']); }
});

// ---------- engines per sprint: the Engines line of a live sprint over engines.json (docs/plans-dashboard.md, "Engine per pipeline step") ----------

test('sprints: a plan of a sprint with an Engines line gets that engine env at launch and resume; dash sprint-engines and propose-sprint --engines', async () => {
  const ENGINE_SCRIPT = PIPE_SCRIPT + `printf '%s\\n' "$*|$AUTO_PIPELINE_ENGINE_IMPLEMENT|$AUTO_PIPELINE_ENGINE_TEST|$AUTO_PIPELINE_ENGINE_CODE_REVIEW|$AUTO_PIPELINE_ENGINE_TEST_REVIEW|$AUTO_PIPELINE_ENGINE_NOTE" >> "$(dirname "$0")/engine.log"\n`;
  const root = makeRepo('engsp', { plans: {
    spplan: sprintPlanText([], ['- **Sprint**: lang', '- **Tickets**: #41']),
    plainplan: sprintPlanText([], []),
  }, script: ENGINE_SCRIPT });
  const engineLog = () => { const f = path.join(root, '.claude', 'scripts', 'engine.log'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').slice(0, -1) : []; };
  // the log line of one launcher call that names `slug` (the slugs are in each line: two calls can write in any order)
  const lineOf = (slug, from = 0) => engineLog().slice(from).find((l) => l.split('|')[0].split(' ').includes(slug + '.md') || l.split('|')[0].split(' ').includes(slug));
  const sprintFile = path.join(home, '.claude', 'pipeline-dashboard', 'groups', 'enggrp', 'sprints', 'lang.md');
  // everything else runs: the plan with no sprint is not held by the active sprint
  writeSprint('enggrp', 'lang', { ee: 'runs' });
  writeFileSync(sprintFile, readFileSync(sprintFile, 'utf8').replace('- **Everything else**: runs\n', '- **Everything else**: runs\n- **Engines**: test codex, test-review codex\n'));
  try {
    register([{ name: 'engsp', root, group: 'enggrp' }]);
    await post('/api/launch', { project: 'engsp', items: [{ slug: 'spplan', mode: 'pr' }, { slug: 'plainplan', mode: 'pr' }] });
    await settle(() => !!(lineOf('spplan') && lineOf('plainplan')), 'the two launch lines');
    assert.ok(lineOf('spplan').endsWith('|claude|codex|claude|codex|sprint lang'), lineOf('spplan'));
    assert.ok(lineOf('plainplan').endsWith('|claude|claude|claude|claude|'), lineOf('plainplan'));
    // a resume reads the plan (no worktree here: the main copy) and gets the sprint env too
    let from = engineLog().length;
    await resumeWhenFree('engsp', 'spplan');
    await until(() => !!lineOf('spplan', from), 'the resume line');
    assert.ok(lineOf('spplan', from).startsWith('--resume spplan '), lineOf('spplan', from));
    assert.ok(lineOf('spplan', from).endsWith('|claude|codex|claude|codex|sprint lang'), lineOf('spplan', from));
    // dash sprint-engines gives test back to the ⚙ setting; the next launch reads the file again
    const d = dashRun('sprint-engines', 'enggrp', 'lang', 'test global');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout.trim(), 'sprint lang: engines test-review codex');
    assert.ok(readFileSync(sprintFile, 'utf8').includes('- **Engines**: test-review codex\n'));
    // the conductor reads the engines from the dash sprint line and the dash ledger sprint line
    const sp = dashRun('sprint', 'enggrp', 'lang');
    assert.equal(sp.code, 0, sp.stderr);
    assert.ok(sp.stdout.split('\n')[0].endsWith(', engines test-review codex'), sp.stdout);
    const lg = dashRun('ledger', 'enggrp');
    assert.equal(lg.code, 0, lg.stderr);
    assert.ok(lg.stdout.split('\n').some((l) => l.startsWith('sprint lang: ') && l.includes(', engines test-review codex, ')), lg.stdout);
    from = engineLog().length;
    await post('/api/launch', { project: 'engsp', items: [{ slug: 'spplan', mode: 'pr' }] });
    await settle(() => !!lineOf('spplan', from), 'the launch line after sprint-engines');
    assert.ok(lineOf('spplan', from).endsWith('|claude|claude|claude|codex|sprint lang'), lineOf('spplan', from));
    // a bad value prints the usage and exits 2; propose-sprint --engines writes the line, a bad item exits 2
    assert.equal(dashRun('sprint-engines', 'enggrp', 'lang', 'test gpt').code, 2);
    // claude-lean is a value of code-review only
    assert.equal(dashRun('sprint-engines', 'enggrp', 'lang', 'test claude-lean').code, 2);
    const lean = dashRun('sprint-engines', 'enggrp', 'lang', 'code-review claude-lean');
    assert.equal(lean.code, 0, lean.stderr);
    assert.ok(readFileSync(sprintFile, 'utf8').includes('code-review claude-lean'));
    const p = dashRun('propose-sprint', 'enggrp', 'later', '--goal', 'Demo', '--deadline', tomorrow18(), '--ticket', '#50 Later', '--engines', 'implement codex');
    assert.equal(p.code, 0, p.stderr);
    assert.ok(readFileSync(path.join(path.dirname(sprintFile), 'later.md'), 'utf8').includes('\n- **Engines**: implement codex\n'));
    assert.equal(dashRun('propose-sprint', 'enggrp', 'later2', '--goal', 'Demo', '--deadline', tomorrow18(), '--ticket', '#51 Later', '--engines', 'implement gpt').code, 2);
    assert.equal(existsSync(path.join(path.dirname(sprintFile), 'later2.md')), false);
  } finally {
    unregister(['engsp']);
    rmSync(path.dirname(path.dirname(sprintFile)), { recursive: true, force: true });
  }
});

test('sprints: sprint-branch refuses a short sprint and a proposed long sprint with no git work', async () => {
  const a = pushRepo('sbs', 'sbz', {});
  try {
    await seen('sbs');
    writeSprint('sbz', 'quick');
    assert.deepEqual(await branchPost('sbz', 'quick'), { status: 409, body: { error: 'sprint quick runs on the base branch: only a sprint with a branch gets one' } });
    writeSprint('sbz', 'later', { status: 'proposed', kind: 'long' });
    assert.equal((await branchPost('sbz', 'later')).status, 409);
    assert.equal(shaOf(a.origin, 'refs/heads/sprint/quick') + shaOf(a.origin, 'refs/heads/sprint/later'), '');
    const d = dashRun('sprint-branch', 'sbz', 'quick');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 sprint quick runs on the base branch/);
  } finally { unregister(['sbs']); }
});

// Sprint issue (docs/plans-dashboard.md, "The sprint issue"): the watcher's sprint step creates, edits and closes one
// GitHub issue per sprint through the fake gh (features/watcher/fake-gh.mjs). Each test has its own repo and group,
// asks for ticks, and unregisters its project in a finally.
const groupDir = (group) => path.join(home, '.claude', 'pipeline-dashboard', 'groups', group);
const recFile = (group) => path.join(groupDir(group), 'sprint-issue.json');
/** Gives the record of sprint s1 of `group`, or null. */
const recOf = (group) => { try { return JSON.parse(readFileSync(recFile(group), 'utf8')).s1 || null; } catch { return null; } };
const stateOf = (group) => { try { return JSON.parse(readFileSync(path.join(groupDir(group), 'sprint-state.json'), 'utf8')); } catch { return {}; } };
const posts = (name) => issueCalls(name).filter((l) => l.startsWith('api -X POST '));
const patches = (name) => issueCalls(name).filter((l) => l.startsWith('api -X PATCH '));
/** Gives the JSON input of each good PATCH of issue n of repo `name` (the fake writes patches-<n>.log). */
const patchInputs = (name, n = 1) => {
  const f = path.join(ghDir, name, 'patches-' + n + '.log');
  return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const setIssue = (name, n, change) => {
  const f = path.join(ghDir, name, 'issue-' + n + '.json');
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), ...change }));
};
const flag = (name, file, text = 'HTTP 502: Bad Gateway') => writeFileSync(path.join(ghData(name), file), text);
const unflag = (name, file) => rmSync(path.join(ghData(name), file), { force: true });

/** Makes repo `name` (GitHub remote example/<name>) in group `<name>-g` with sprint s1, and registers it. */
const world = (name, { plans = {}, sprint = {}, before } = {}) => {
  const root = pqRepo(name, plans);
  writeSprint(name + '-g', 's1', sprint);
  if (before) before();
  register([{ name, root, group: name + '-g' }]);
  return root;
};
/** Waits until the sprint issue 1 of repo `name` exists and its record has the number. */
const created = (name) => settle(() => issueData(name, 1) && recOf(name + '-g')?.number === 1, 'the issue of ' + name);
const plan41 = { w1: sprintPlanText([], ['- **Sprint**: s1', '- **Tickets**: #41']) };

test('sprint issue: an active sprint gets its issue, the ledger shows it, and no edit follows while nothing changed', async () => {
  const name = 'si-new';
  world(name);
  try {
    await created(name);
    const iss = issueData(name, 1);
    assert.equal(iss.title, 'Sprint s1: Demo');
    assert.ok(iss.body.includes('<!-- shipyard-sprint group=si-new-g name=s1 -->'), iss.body);
    assert.ok(iss.body.trimEnd().endsWith('<!-- /shipyard-sprint -->'), iss.body);
    assert.deepEqual(posts(name), ['api -X POST repos/example/si-new/issues --jq {number, url: .html_url} --input -']);
    const r = recOf(name + '-g');
    assert.deepEqual([r.repo, r.url, r.closed, r.error], ['example/si-new', 'https://github.com/example/si-new/issues/1', false, null]);
    const led = await getLedger(name + '-g');
    const item = led.body.sprints.find((s) => s.name === 's1');
    assert.equal(item.issue.number, 1);
    assert.equal(item.issue.url, 'https://github.com/example/si-new/issues/1');
    await ticks(3);
    await quiet();
    assert.deepEqual(patches(name), []);
    assert.equal(posts(name).length, 1);
  } finally { unregister([name]); }
});

test('sprint issue: a proposed sprint gets no issue', async () => {
  const name = 'si-prop';
  world(name, { sprint: { status: 'proposed' } });
  try {
    await seen(name);
    await ticks(3);
    await quiet();
    assert.deepEqual(issueCalls(name), []);
    assert.equal(recOf(name + '-g'), null);
  } finally { unregister([name]); }
});

test('sprint issue: a lost record finds the issue again by its marker, with no second create', async () => {
  const name = 'si-lost';
  world(name);
  try {
    await created(name);
    setIssue(name, 1, { updated_at: new Date(Date.now() - 20 * 60000).toISOString() });
    rmSync(recFile(name + '-g'));
    await settle(() => recOf(name + '-g')?.number === 1, 'the record again');
    assert.equal(posts(name).length, 1);
    // writeSprint() writes no sprint-confirmed event: the search has no since and reads every page
    assert.ok(issueCalls(name).some((l) => l.startsWith('api repos/example/si-lost/issues?state=all&per_page=100&page=1 --jq ')), issueCalls(name).join('\n'));
  } finally { unregister([name]); }
});

test('sprint issue: a lost create answer finds the issue at the next tick, with no second create', async () => {
  const name = 'si-lcr';
  world(name, { before: () => flag(name, 'lost-create') });
  try {
    await settle(() => recOf(name + '-g')?.error, 'the failed create');
    assert.ok(issueData(name, 1), 'the fake made the issue');
    assert.equal(recOf(name + '-g').number, undefined);
    unflag(name, 'lost-create');
    await settle(() => recOf(name + '-g')?.number === 1, 'the record of the made issue');
    assert.equal(posts(name).length, 1);
    assert.equal(issueData(name, 2), null);
  } finally { unregister([name]); }
});

test('sprint issue: a failed recent read makes no create, and the ledger shows the error', async () => {
  const name = 'si-frec';
  world(name, { before: () => flag(name, 'fail-recent') });
  try {
    await settle(() => recOf(name + '-g')?.error, 'the search error');
    assert.equal(recOf(name + '-g').error, 'cannot prove that the sprint has no issue yet');
    assert.deepEqual(posts(name), []);
    const item = (await getLedger(name + '-g')).body.sprints.find((s) => s.name === 's1');
    assert.equal(item.issue.error, 'cannot prove that the sprint has no issue yet');
  } finally { unregister([name]); }
});

test('sprint issue: an incomplete search (10 full pages) makes no create', async () => {
  const name = 'si-full';
  world(name, { before: () => flag(name, 'pages-full', '') });
  try {
    await settle(() => recOf(name + '-g')?.error, 'the search error');
    assert.equal(issueCalls(name).filter((l) => l.includes('/issues?state=all')).length, 10);
    assert.deepEqual(posts(name), []);
    await ticks(2);
    await quiet();
    assert.equal(issueCalls(name).filter((l) => l.includes('/issues?state=all')).length, 10, 'the next search waits');
  } finally { unregister([name]); }
});

test('sprint issue: a paused sprint alone gets its issue', async () => {
  const name = 'si-pause';
  world(name, { sprint: { status: 'paused' } });
  try {
    await created(name);
  } finally { unregister([name]); }
});

test('sprint issue: no issue call while the PR list is not read', async () => {
  const name = 'si-nopr';
  world(name, { before: () => flag(name, 'fail-list') });
  try {
    await ticks(3);
    await quiet();
    assert.deepEqual(issueCalls(name), []);
    unflag(name, 'fail-list');
    await created(name);
  } finally { unregister([name]); }
});

test('sprint issue: a change edits only the block, keeps the outside text and a person\'s close', async () => {
  const name = 'si-edit';
  const root = world(name);
  try {
    await created(name);
    const before = issueCalls(name).length;
    setIssue(name, 1, { body: issueData(name, 1).body + '\nNotes by a person', state: 'closed' });
    setPrs(name, [prRow(5, 'OPEN', { headRefName: 'auto/w1' })]);
    writeFileSync(path.join(root, '.plans', 'w1.md'), plan41.w1);
    await settle(() => patches(name).length === 1, 'the edit');
    const body = issueData(name, 1).body;
    assert.ok(body.endsWith('<!-- /shipyard-sprint -->\nNotes by a person'), body);
    assert.ok(body.includes('[#5](https://example.test/pull/5)'), body);
    assert.equal('state' in patchInputs(name)[0], false, 'no state in the edit of an active sprint');
    assert.equal(issueData(name, 1).state, 'closed');
    // only the body read and the edit of issue 1, and no comment call on it (issueCalls() leaves out comment calls)
    for (const l of issueCalls(name).slice(before)) assert.match(l, /^api (-X PATCH )?repos\/example\/si-edit\/issues\/1 /);
    assert.equal(ghCalls(name).includes('issues/1/comments'), false, ghCalls(name));
  } finally { unregister([name]); }
});

test('sprint issue: an answered PO question shows in the body', async () => {
  const name = 'si-ans';
  world(name, { plans: plan41, before: () => setComments(name, 41, [poComment('s1-q1', 'w1', 41), poReply(41, '1B')]) });
  try {
    await settle(() => issueData(name, 1)?.body.includes('1B by ana-po'), 'the answer in the body');
    assert.equal(issueData(name, 1).body.includes('@ana-po'), false);
  } finally { unregister([name]); }
});

test('sprint issue: the end closes the issue with the last body, and a failed close keeps the checkpoint times', async () => {
  const name = 'si-end';
  const g = name + '-g';
  world(name, { sprint: { checkpoints: ['#41'] } });
  try {
    await created(name);
    writeFileSync(path.join(groupDir(g), 'sprint-state.json'), JSON.stringify({ s1: { reached: { 'any #41': '2026-12-12T10:00:00.000Z' }, missed: {} } }));
    flag(name, 'fail-patch');
    writeSprint(g, 's1', { status: 'ended', checkpoints: ['#41'] });
    await settle(() => recOf(g)?.error, 'the failed close');
    assert.equal(issueData(name, 1).state, 'open');
    assert.ok(stateOf(g).s1, 'the checkpoint state stays');
    unflag(name, 'fail-patch');
    await settle(() => recOf(g)?.closed === true, 'the close');
    const iss = issueData(name, 1);
    assert.deepEqual([iss.state, iss.state_reason], ['closed', 'completed']);
    assert.ok(iss.body.includes('- [x] #41 — reached'), iss.body);
    // the sync runs before the checkpoint step, so the tick that closes the issue also drops the state
    assert.equal(stateOf(g).s1, undefined, 'the checkpoint state is dropped in the tick of the close');
    const n = patches(name).length;
    await ticks(2);
    await quiet();
    assert.equal(patches(name).length, n);
  } finally { unregister([name]); }
});

test('sprint issue: a gone issue gets the error and no more calls', async () => {
  const name = 'si-gone';
  const g = name + '-g';
  world(name);
  try {
    await created(name);
    flag(name, 'gone-1', '');
    writeSprint(g, 's1', { tickets: ['#41 Language', '#42 Docs'] });
    await settle(() => recOf(g)?.gone === true, 'the gone record');
    assert.equal(recOf(g).error, 'the sprint issue is gone');
    const n = issueCalls(name).length;
    await ticks(2);
    await quiet();
    assert.equal(issueCalls(name).length, n);
    assert.equal(posts(name).length, 1);
  } finally { unregister([name]); }
});

// ---------- long sprints: the merge of the base branch into sprint/<name> (conductor 3d-3a, D2 to D9) ----------

/** The events of the group chat of `group` on the test server. */
const groupEvents = async (group) => (await (await fetch(`http://127.0.0.1:${port}/api/events?group=${group}&limit=1000`)).json()).events;
/** The path of the merge state of `group`. */
const mergeFile = (group) => path.join(home, '.claude', 'pipeline-dashboard', 'groups', group, 'sprint-merge.json');
/** The saved merge entry of repo `name` in sprint demo of `group`, or null. */
const mergeEntry = (group, name) => { try { return JSON.parse(readFileSync(mergeFile(group), 'utf8')).demo[name] || null; } catch { return null; } };
/** The notification lines that hold `text`. */
const noteLines = (text) => (existsSync(notifyLog) ? readFileSync(notifyLog, 'utf8').split('\n').filter((l) => l.includes(text)) : []);
/** The local date of today as YYYY-MM-DD. */
const today = () => sprintTime(new Date()).slice(0, 10);
/**
 * A pushRepo() of group `group` with sprint/demo made on origin from main, the FAKE_GH flag "no PR" for the sprint
 * worktree, its path `wt`, and sprintCommit(file, text): a commit on origin/sprint/demo itself, from a clone of that branch.
 */
const sprintWorld = (name, group) => {
  const r = pushRepo(name, group, {});
  git(r.root, 'push', '-q', 'origin', 'main:refs/heads/sprint/demo');
  mkdirSync(path.join(ghDir, 'sprint-demo'), { recursive: true });
  writeFileSync(path.join(ghDir, 'sprint-demo', 'no-pr'), '');
  r.wt = path.join(tmp, 'worktrees', name, 'sprint-demo');
  r.sprintHead = () => git(r.origin, 'rev-parse', 'sprint/demo');
  let n = 0;
  r.sprintCommit = (file, text) => {
    const c = path.join(tmp, name + '-sprint-' + ++n);
    git(tmp, 'clone', '-q', '-b', 'sprint/demo', r.origin, c);
    writeFileSync(path.join(c, file), text);
    git(c, 'add', '--', file); git(c, 'commit', '-qm', 'sprint ' + n); git(c, 'push', '-q', 'origin', 'sprint/demo');
    return git(c, 'rev-parse', 'HEAD');
  };
  return r;
};
/** Waits for the first merge result of repo `name` (the daily merge of the first tick after the sprint file). */
const firstMerge = (group, name) => settle(() => { const e = mergeEntry(group, name); return e && e.result && e; }, 'the first merge of ' + name);
/** Waits, with no tick, for a merge result of repo `name` with another `at` than `oldAt` (a merge that dash started). */
const nextMerge = (group, name, oldAt) => until(() => { const e = mergeEntry(group, name); return e && e.at && e.at !== oldAt && e; }, 'the next merge of ' + name);

test('sprints: the daily merge merges origin/main into sprint/demo once a day and leaves the worktree clean', async () => {
  const r = sprintWorld('smd', 'smdg');
  const mainSha = r.otherCommit('new.txt', 'new\n');
  try {
    writeSprint('smdg', 'demo', { kind: 'long' });
    const e = await firstMerge('smdg', 'smd');
    assert.equal(e.result, 'pushed');
    assert.equal(e.day, today());
    // throws when origin/sprint/demo does not have the new main commit
    git(r.origin, 'merge-base', '--is-ancestor', mainSha, 'sprint/demo');
    assert.ok(existsSync(r.wt), 'the sprint worktree exists');
    assert.equal(git(r.wt, 'status', '--porcelain', '--untracked-files=no'), '');
    assert.equal(git(r.wt, 'branch', '--show-current'), 'sprint/demo');
    assert.deepEqual((await groupEvents('smdg')).filter((x) => x.type.startsWith('sprint-merge')), []);
    // a second tick on the same day starts no merge
    const sha = r.sprintHead();
    await ticks(2);
    await quiet();
    assert.equal(r.sprintHead(), sha);
    assert.equal(mergeEntry('smdg', 'smd').at, e.at);
    // dash sprint-merge prints the last pushed result with its local time
    const shown = dashRun('sprint-merge', 'smdg', 'demo');
    assert.equal(shown.code, 0, shown.stderr);
    assert.match(shown.stdout, /^smd: last pushed at \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/m);
    await nextMerge('smdg', 'smd', e.at);
  } finally { unregister(['smd']); }
});

test('sprints: dash sprint-merge with a conflict aborts it, tells the group once, and a new conflict after a fix tells it again', async () => {
  const r = sprintWorld('smc', 'smcg');
  try {
    writeSprint('smcg', 'demo', { kind: 'long' });
    const first = await firstMerge('smcg', 'smc');
    assert.equal(first.result, 'up-to-date');
    // the same file changed on both branches
    r.sprintCommit('conflict.txt', 'sprint\n');
    r.otherCommit('conflict.txt', 'main\n');
    const sprintSha = r.sprintHead();
    const d = dashRun('sprint-merge', 'smcg', 'demo');
    assert.equal(d.code, 0, d.stderr);
    assert.equal(d.stdout.split('\n')[0], 'started: smc');
    const e = await nextMerge('smcg', 'smc', first.at);
    assert.equal(e.result, 'conflicts');
    assert.deepEqual(e.files, ['conflict.txt']);
    const conflicts = async () => (await groupEvents('smcg')).filter((x) => x.type === 'sprint-merge-conflict');
    const ev = await until(async () => { const l = await conflicts(); return l.length && l; }, 'the conflict event');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].sprint, ev[0].repo, ev[0].base, ev[0].files], ['demo', 'smc', 'main', ['conflict.txt']]);
    assert.ok(ev[0].worktree.endsWith('sprint-demo'), ev[0].worktree);
    // the notifier is a child process that writes its log after the event is saved
    await until(() => noteLines('Merge conflict in conflict.txt.').length === 1, 'the conflict notification');
    assert.equal(shaOf(r.wt, 'MERGE_HEAD'), '', 'the merge is aborted');
    assert.equal(git(r.wt, 'status', '--porcelain', '--untracked-files=no'), '');
    assert.equal(r.sprintHead(), sprintSha, 'origin/sprint/demo did not move');
    // again: the same conflict, no new event
    dashRun('sprint-merge', 'smcg', 'demo');
    const again = await nextMerge('smcg', 'smc', e.at);
    assert.equal(again.result, 'conflicts');
    await quiet();
    assert.equal((await conflicts()).length, 1);
    assert.equal(noteLines('Merge conflict in conflict.txt.').length, 1);
    const shown = dashRun('sprint-merge', 'smcg', 'demo');
    assert.match(shown.stdout, /^smc: last conflict in conflict\.txt$/m);
    await nextMerge('smcg', 'smc', again.at);
    // the owner fixes the conflict by hand in the worktree and pushes; then a new conflicting commit on main
    try { git(r.wt, 'merge', 'origin/main'); } catch {}
    writeFileSync(path.join(r.wt, 'conflict.txt'), 'fixed\n');
    git(r.wt, 'add', 'conflict.txt'); git(r.wt, 'commit', '-qm', 'fix'); git(r.wt, 'push', '-q', 'origin', 'sprint/demo');
    r.otherCommit('conflict.txt', 'main 2\n');
    const before = mergeEntry('smcg', 'smc').at;
    dashRun('sprint-merge', 'smcg', 'demo');
    assert.equal((await nextMerge('smcg', 'smc', before)).result, 'conflicts');
    await until(async () => (await conflicts()).length === 2, 'the second conflict event');
    await until(() => noteLines('Merge conflict in conflict.txt.').length === 2, 'the second conflict notification');
  } finally { unregister(['smc']); }
});

test('sprints: dash sprint-merge-session starts one Claude session in the sprint worktree, and its end is an event', async () => {
  const r = sprintWorld('sms', 'smsg');
  try {
    writeSprint('smsg', 'demo', { kind: 'long' });
    const first = await firstMerge('smsg', 'sms');
    const early = dashRun('sprint-merge-session', 'smsg', 'demo', 'sms');
    assert.equal(early.code, 1);
    assert.match(early.stderr, /has no conflict/);
    r.sprintCommit('conflict.txt', 'sprint\n');
    r.otherCommit('conflict.txt', 'main\n');
    dashRun('sprint-merge', 'smsg', 'demo');
    const e = await nextMerge('smsg', 'sms', first.at);
    assert.equal(e.result, 'conflicts');
    const d = dashRun('sprint-merge-session', 'smsg', 'demo', 'sms');
    assert.equal(d.code, 0, d.stderr);
    const slug = /^started: \/merge-parent main in sms \(chat (chat-\d{8}-\d{6})\)$/m.exec(d.stdout)?.[1];
    assert.ok(slug, d.stdout);
    const call = await until(() => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').split('\n').find((l) => l.includes('sprint/demo')), 'the start of claude');
    assert.match(call, /--permission-mode auto( |$)/);
    assert.match(call, /--disallowedTools .*Bash\(git push \*\)/);
    assert.doesNotMatch(call, /lead-guard/);
    assert.equal(JSON.parse(readFileSync(chatFileOf('sms', slug), 'utf8')).dir, r.wt);
    // one session per worktree, and no server merge under it
    const again = dashRun('sprint-merge-session', 'smsg', 'demo', 'sms');
    assert.equal(again.code, 1);
    assert.match(again.stderr, /a merge session is open/);
    assert.match(dashRun('sprint-merge', 'smsg', 'demo').stdout, /a merge session holds the worktree: sms/);
    const ends = async () => (await groupEvents('smsg')).filter((x) => x.type === 'sprint-merge-session');
    await ticks(2);
    assert.deepEqual(await ends(), [], 'it still works');
    assert.deepEqual(await post('/api/chat/stop', { project: 'sms', slug }), { ok: true });
    const ev = await settle(async () => { const l = await ends(); return l.length && l; }, 'the end event');
    assert.deepEqual([ev.length, ev[0].state, ev[0].repo, ev[0].chat], [1, 'stopped', 'sms', slug]);
  } finally { unregister(['sms']); }
});

test('sprints: a go plan of the sprint waits for the merge, the merge brings its file, then it starts', async () => {
  const r = sprintWorld('smw', 'smwg');
  const text = '# Plan: go\n\n- **Base**: sprint/demo\n- **Sprint**: demo\n- **Tickets**: #41\n\n## Decisions taken for the owner\n\n- D1 one\n- D2 two\n- D3 three\n\n## Goal\n\nDo it.\n';
  try {
    writeSprint('smwg', 'demo', { kind: 'long' });
    await firstMerge('smwg', 'smw');
    r.edit('sgo', text);
    r.push('sgo'); r.validate('sgo');
    assert.equal(dashRun('launch', 'smw', 'sgo').code, 0);
    await tick();
    const wait = 'waits for the merge of origin/main into sprint/demo';
    assert.equal((await goList('smwg')).find((g) => g.slug === 'sgo').held, wait);
    // a launch child writes args.log after the tick answers: wait before the check that nothing started
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the waiting plan did not start');
    await until(() => shaOf(r.origin, 'sprint/demo:.plans/sgo.md'), 'the plan file on origin/sprint/demo');
    assert.equal(shaOf(r.origin, 'sprint/demo:.plans/sgo.md'), shaOf(r.origin, 'main:.plans/sgo.md'), 'the same blob');
    await settle(() => argsOf(r.root).some((a) => a.includes('sgo.md')), 'the start of the plan after the merge');
  } finally { unregister(['smw']); }
});

test('sprints: a gate closed by an earlier project in the tick does not stop the merge that a waiting go plan starts', async () => {
  // project smga comes first in the registry: its go plan closes the gate in each tick before smg is checked
  const a = goRepo('smga', 'smgag', { aaa: goPlan() });
  const r = sprintWorld('smg', 'smgg');
  const text = '# Plan: go\n\n- **Base**: sprint/demo\n- **Sprint**: demo\n- **Tickets**: #41\n\n## Decisions taken for the owner\n\n- D1 one\n- D2 two\n- D3 three\n\n## Goal\n\nDo it.\n';
  try {
    writeSprint('smgg', 'demo', { kind: 'long' });
    await firstMerge('smgg', 'smg');
    a.push('aaa'); a.validate('aaa');
    r.edit('sgo', text);
    r.push('sgo'); r.validate('sgo');
    setLoad(HIGH);
    assert.equal(dashRun('launch', 'smga', 'aaa').code, 0);
    assert.equal(dashRun('launch', 'smg', 'sgo').code, 0);
    await tick();
    await until(() => shaOf(r.origin, 'sprint/demo:.plans/sgo.md'), 'the plan file on origin/sprint/demo while the gate is closed');
    assert.deepEqual([argsOf(a.root), argsOf(r.root)], [[], []], 'the closed gate starts nothing');
    setLoad(CALM);
    await settle(() => argsOf(r.root).some((x) => x.includes('sgo.md')), 'the start of the plan after the gate opens');
  } finally { unregister(['smga', 'smg']); setLoad(CALM); }
});

test('sprints: dash sprint-merge stops on an unpushed commit in the sprint worktree and keeps it', async () => {
  const r = sprintWorld('smu', 'smug');
  try {
    writeSprint('smug', 'demo', { kind: 'long' });
    const first = await firstMerge('smug', 'smu');
    git(r.wt, 'commit', '-q', '--allow-empty', '-m', 'local work');
    const local = git(r.wt, 'rev-parse', 'HEAD');
    dashRun('sprint-merge', 'smug', 'demo');
    const e = await nextMerge('smug', 'smu', first.at);
    assert.equal(e.result, 'stopped');
    const stops = await until(async () => { const l = (await groupEvents('smug')).filter((x) => x.type === 'sprint-merge-stopped'); return l.length && l; }, 'the stop event');
    assert.equal(stops.length, 1);
    assert.match(stops[0].reason, /has commits that are not on origin\/sprint\/demo: push them or drop them, then run dash sprint-merge$/);
    assert.equal(git(r.wt, 'rev-parse', 'HEAD'), local, 'nothing was reset');
    const shown = dashRun('sprint-merge', 'smug', 'demo');
    assert.match(shown.stdout, /^smu: last stopped: .*has commits that are not on origin\/sprint\/demo/m);
    await nextMerge('smug', 'smu', e.at);
  } finally { unregister(['smu']); }
});

test('sprints: a dashboard without the watcher lock refuses POST /api/sprint/merge and writes no state', async () => {
  const r = sprintWorld('sml', 'smlg');
  let other = null;
  try {
    writeSprint('smlg', 'demo', { kind: 'long' });
    await firstMerge('smlg', 'sml');
    const before = readFileSync(mergeFile('smlg'), 'utf8');
    const [p, q] = [await freePort(), await freePort()];
    other = await startServer(envFor(home, p, q));
    const res = await fetch(`http://127.0.0.1:${p}/api/sprint/merge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: 'smlg', name: 'demo' }) });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, false);
    await quiet();
    assert.equal(readFileSync(mergeFile('smlg'), 'utf8'), before);
    assert.ok(!existsSync(r.wt + '.merge-lock'));
  } finally { if (other) await stop(other); unregister(['sml']); }
});
