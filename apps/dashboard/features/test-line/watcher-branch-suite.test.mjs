// End-to-end tests of the branch suites: a test server with its own HOME (tickServer of watcher-helpers.mjs) runs the
// full suite of a made-up pipeline project whose origin is a local bare repo, on an asked watcher tick and on POST
// /api/suite/run. The suite is a made-up runner (test/run.mjs) that the flag file test/mode.txt makes pass or fail.
import { test } from 'node:test';
import { assert, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, path, git, tmp, until, tick, quiet, unregister,
  makeRepo, tickServer, envFor, freePort, BASE_SCRIPT } from '../watcher/watcher-helpers.mjs';
import { suiteTreeName } from './branch-suite-core.mjs';
import { BENCH_V } from '../../../test-worker/bench.mjs';

const CHECK_SLOT = new URL('../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs', import.meta.url);
const SUITE_ENV = { DASH_BRANCH_SUITE: '1', DASH_SUITE_MS: '0', DASH_SUITE_LOOK_MS: '0' };
const RUN = `import { readFileSync } from 'node:fs';
const mode = readFileSync(new URL('./mode.txt', import.meta.url), 'utf8').trim();
if (mode === 'pass') { console.log('ℹ tests 1\\nℹ pass 1\\nℹ fail 0\\nℹ skipped 0'); process.exit(0); }
console.log('✖ a fails\\ntest at test/a.test.mjs:3:1\\nℹ tests 1\\nℹ pass 0\\nℹ fail 1\\nℹ skipped 0');
process.exit(1);
`;

/**
 * Makes the pipeline project `name` with a bare origin: the check-slot copy, the bootstrap answers, the test runner and
 * the flag file `mode` are committed and pushed to origin main. With `noTest`, the bootstrap answers have no test
 * command (a started run ends `skipped` at once). Gives { root, bare, entry }.
 */
const suiteWorld = (name, mode = 'pass', { noTest = false } = {}) => {
  const root = makeRepo(name, { script: BASE_SCRIPT });
  const bare = path.join(tmp, name + '-origin.git');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', bare);
  writeFileSync(path.join(root, '.claude', 'scripts', 'check-slot.mjs'), readFileSync(CHECK_SLOT, 'utf8'));
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify({ stack: { commands: noTest ? {} : {
    test: 'node test/run.mjs', testScoped: 'node test/run.mjs <file>' } } }));
  mkdirSync(path.join(root, 'test'), { recursive: true });
  writeFileSync(path.join(root, 'test', 'run.mjs'), RUN);
  writeFileSync(path.join(root, 'test', 'a.test.mjs'), '// a made-up test file of the branch suite test\n');
  writeFileSync(path.join(root, 'test', 'mode.txt'), mode + '\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'first');
  git(root, 'push', '-q', 'origin', 'main');
  return { root, bare, entry: { name, root } };
};
const suiteOf = async (p, headers = {}) => fetch(`http://127.0.0.1:${p}/api/suite`, { headers });
const branchOf = async (p, project, branch = 'main') =>
  (await (await suiteOf(p)).json()).branches.find((b) => b.project === project && b.branch === branch);
const runPost = (p, body, headers = {}) => fetch(`http://127.0.0.1:${p}/api/suite/run`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const treeOf = (name, branch = 'main') => path.join(tmp, 'worktrees', name, suiteTreeName(branch));

test('branch suites: a tick runs the due base branch green, a red push runs red, and ▶ Run now with its refusals', async () => {
  const name = 'bs-acme-web';
  const w = suiteWorld(name);
  const { h, p } = await tickServer('bs-on', [w.entry], SUITE_ENV);
  try {
    // one asked tick: main is due (never run), the suite runs green at the tip of origin
    await tick(p);
    const green = await until(async () => { const b = await branchOf(p, name); return b?.result === 'green' && !b.running && b; },
      'the green result of main');
    assert.equal(green.tip, git(w.bare, 'rev-parse', 'main'));
    assert.deepEqual(green.counts, { tests: 1, pass: 1, fail: 0, skipped: 0 });
    assert.ok(existsSync(treeOf(name)), 'the suite worktree exists');

    // a pushed commit that makes the test fail: one tick runs it red, with the file and its line
    writeFileSync(path.join(w.root, 'test', 'mode.txt'), 'fail\n');
    git(w.root, 'commit', '-qam', 'fail');
    git(w.root, 'push', '-q', 'origin', 'main');
    await tick(p);
    const red = await until(async () => { const b = await branchOf(p, name); return b?.result === 'red' && !b.running && b; },
      'the red result of main');
    assert.equal(red.tip, git(w.bare, 'rev-parse', 'main'));
    assert.deepEqual(red.failed, [{ file: 'test/a.test.mjs', line: 3 }]);
    assert.deepEqual(red.flaky, []);

    // ▶ Run now: the refusals, then a run of main
    const bad = await runPost(p, { project: name });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { ok: false, error: 'project and branch are needed' });
    const noProject = await runPost(p, { project: 'bs-nobody', branch: 'main' });
    assert.equal(noProject.status, 404);
    const noBranch = await runPost(p, { project: name, branch: 'sprint/lang-demo' });
    assert.equal(noBranch.status, 404);
    assert.deepEqual(await noBranch.json(), { ok: false, error: 'not a suite branch of ' + name });
    const started = await runPost(p, { project: name, branch: 'main' });
    assert.equal(started.status, 202);
    assert.deepEqual(await started.json(), { ok: true, started: true });
    await until(async () => { const b = await branchOf(p, name); return !b.running && b.endedAt > red.endedAt; }, 'the result of ▶ Run now');
    assert.equal((await branchOf(p, name)).result, 'red');

    // a cross-site request is refused on both routes
    assert.equal((await runPost(p, { project: name, branch: 'main' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await suiteOf(p, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  } finally {
    await until(async () => !(await branchOf(p, name))?.running, 'no job runs');
    unregister([name], h);
  }
});

test('branch suites: a busy test line starts no suite; a polling Mac worker starts the suite of the test-workers project only', async () => {
  const web = 'bs-acme-web2', api = 'bs-acme-api';
  const wWeb = suiteWorld(web, 'pass', { noTest: true }), wApi = suiteWorld(api, 'pass', { noTest: true });
  const h = path.join(tmp, 'bs-spill-home');
  const central = path.join(h, '.claude', 'pipeline-dashboard');
  mkdirSync(central, { recursive: true });
  const wport = await freePort();
  const token = '0123456789abcdef'.repeat(4);
  writeFileSync(path.join(central, 'workers.json'), JSON.stringify({ bind: '127.0.0.1', port: wport, token }));
  // A fresh speed score: the test dashboard never starts the real speed workload.
  writeFileSync(path.join(central, 'test-speed.json'), JSON.stringify({ v: BENCH_V, ms: 35000, runs: [35000, 35000, 35000], at: Date.now() }));
  const pool = path.join(tmp, 'bs-spill-pool');
  mkdirSync(pool, { recursive: true });
  const ticket = path.join(pool, 'ticket-000000000001.lock');
  const { p } = await tickServer('bs-spill', [wWeb.entry, { ...wApi.entry, testWorkers: true }], { ...SUITE_ENV, CHECK_SLOT_DIR: pool });
  const poll = new AbortController();
  try {
    // a waiting full suite of this test process makes the line busy (written inside the try: the finally removes it)
    writeFileSync(ticket, JSON.stringify({ pid: process.pid, need: 1, part: 1, parts: 1, state: 'wait', cores: 1, suite: 'full',
      root: '/x', at: Date.now() }));
    // no worker: the busy line starts nothing
    await tick(p);
    await quiet();
    for (const name of [web, api]) {
      const b = await branchOf(p, name);
      assert.ok(!b?.running && b?.result == null, name + ': ' + JSON.stringify(b));
    }
    // a fake Mac worker polls (held open): it is free
    const workers = async () => (await (await fetch(`http://127.0.0.1:${p}/api/workers`)).json());
    await until(async () => (await workers()).port != null, 'the worker port');
    fetch(`http://127.0.0.1:${wport}/worker/next?name=mini-test&budget=6&os=darwin`,
      { headers: { Authorization: 'Bearer ' + token }, signal: poll.signal }).catch(() => {});
    await until(async () => (await workers()).workers.some((w) => w.name === 'mini-test' && w.polling), 'the polling worker');
    await tick(p);
    await until(async () => (await branchOf(p, api))?.result === 'skipped', 'the skipped result of the test-workers project');
    const other = await branchOf(p, web);
    assert.ok(!other?.running && other?.result == null, 'the other project waits for the line: ' + JSON.stringify(other));
  } finally {
    poll.abort();
    rmSync(ticket, { force: true });
    await until(async () => !(await branchOf(p, api))?.running, 'no job runs');
    unregister([web, api], h);
  }
});

test('envFor: a test server has DASH_BRANCH_SUITE 0 unless the extra env sets it', () => {
  assert.equal(envFor(path.join(tmp, 'bs-env'), 1, 2).DASH_BRANCH_SUITE, '0');
  assert.equal(envFor(path.join(tmp, 'bs-env'), 1, 2, { DASH_BRANCH_SUITE: '1' }).DASH_BRANCH_SUITE, '1');
});

test('branch suites: a server with DASH_BRANCH_SUITE 0 runs no suite on a tick', async () => {
  const name = 'bs-demo-api';
  const w = suiteWorld(name);
  const { h, p } = await tickServer('bs-off', [w.entry], {});
  try {
    await tick(p);
    await quiet();
    const rows = (await (await suiteOf(p)).json()).branches.filter((b) => b.project === name);
    assert.ok(rows.every((b) => !b.running && b.result == null), JSON.stringify(rows));
    assert.equal(existsSync(path.join(tmp, 'worktrees', name)), false, 'no suite worktree');
  } finally { unregister([name], h); }
});
