import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../watcher/watcher-helpers.mjs';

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
    writeSprint('sp41' + tag, 's1', { status });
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

test('sprints: dash launch refuses a plan whose sprint is not active, and a plan with no sprint while everything else waits', async () => {
  const sp = (name) => sprintPlanText([], ['- **Sprint**: ' + name, '- **Tickets**: #41']);
  const r = goRepo('gos', 'gosg', { s9plan: sp('s9'), nosprint: goPlan(), runs: goPlan(), late: goPlan(), errplan: sp('s2'),
    ticketplan: sprintPlanText([], ['- **Tickets**: #41']) });
  try {
    await seen('gos');
    r.push('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan'); r.validate('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan');
    writeSprint('gosg', 's9', { status: 'proposed' });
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
    await post('/api/resume', { project: 'engsp', slug: 'spplan' });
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
    assert.deepEqual(await branchPost('sbz', 'quick'), { status: 409, body: { error: 'sprint quick is short: only a long sprint gets a branch' } });
    writeSprint('sbz', 'later', { status: 'proposed', kind: 'long' });
    assert.equal((await branchPost('sbz', 'later')).status, 409);
    assert.equal(shaOf(a.origin, 'refs/heads/sprint/quick') + shaOf(a.origin, 'refs/heads/sprint/later'), '');
    const d = dashRun('sprint-branch', 'sbz', 'quick');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 sprint quick is short/);
  } finally { unregister(['sbs']); }
});
