// The warm folders of the test worker: the install step, the submodules, the restart, the setup timeout and --gh-login.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cleanHome, ghLogin, gitAuthEnv, main, REFUSED, runStep, warmFolders } from '../worker.mjs';
import { answersOf, coordinator, fixture, FAKE_INSTALL, TOKEN, WORKER } from './worker-helpers.mjs';

const fx = fixture('test-worker-warm-');
const { tmp, git } = fx;
const FILE_ENV = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.file.allow', GIT_CONFIG_VALUE_0: 'always' };
// a script that ignores nothing but ends with exit 0 on SIGTERM, and leaves a child that ignores SIGTERM
const TRAP = `(trap '' TERM; exec sleep 30) &\necho $! > "$1"\ntrap 'exit 0' TERM\nwait\n`;

let r; let sub; const shas = {}; let n = 0;

/** The files of a commit with the fake install: .gitignore, install.mjs, package.json (`pkg`) and the extra `files`. */
const installFiles = (pkg = '{"name":"acme-web"}\n', files = {}) => ({
  '.gitignore': 'node_modules/\n', 'install.mjs': FAKE_INSTALL, 'package.json': pkg, ...files,
});
/** A commit of the repo `r` with the install command `install` (default `node install.mjs`). */
const withInstall = (branch, { install = 'node install.mjs', pkg, files, ...over } = {}) =>
  r.commit(branch, { answers: answersOf({ install }), files: installFiles(pkg, files), ...over });
const job = (sha, over = {}) => fx.job(r.origin, sha, over);
/** A new install log path of the test folder. */
const logPath = (name) => path.join(tmp, `install-${name}-${++n}.log`);
/** The lines of an install log (none when it does not exist). */
const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);
const starts = (file) => lines(file).filter((l) => l.startsWith('start'));
const treeOf = (home, key = r.key) => path.join(home, 'trees', key);
const warm = (home, key = r.key) => (existsSync(treeOf(home, key)) ? readdirSync(treeOf(home, key)).filter((x) => /^\d+$/.test(x)).sort() : []);
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
/** Waits up to `ms` for `fn()` to be true. */
async function until(fn, ms = 10000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(25)) if (fn()) return true;
  return false;
}
/** Gives true while the process `pid` exists. */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

before(() => {
  r = fx.repo('acme-web');
  shas.a = withInstall('a');
  shas.sameDeps = withInstall('same-deps', { files: { 'other.txt': 'other\n' } });
  shas.newDeps = withInstall('new-deps', { pkg: '{"name":"acme-web","version":"2.0.0"}\n' });
  shas.again = withInstall('again', { install: 'node install.mjs --again', pkg: '{"name":"acme-web","version":"2.0.0"}\n' });
  shas.plain = r.commit('plain', { answers: answersOf() });
  shas.noManifest = r.commit('no-manifest', { answers: answersOf({ install: 'node install.mjs' }), files: { 'install.mjs': FAKE_INSTALL } });
  shas.failing = withInstall('failing', { files: { 'install-exit': '3' } });
  shas.trap = withInstall('trap', { install: 'sh trap.sh trap.pid', files: { 'trap.sh': TRAP } });
  shas.oldWrapper = withInstall('old-wrapper', { wrapper: false });
  // an install whose leader ignores SIGTERM and sleeps: only a SIGKILL ends it
  shas.deaf = withInstall('deaf', { install: 'sh deaf.sh', files: { 'deaf.sh': `trap '' TERM\ntouch "$DEAF_MARK"\nsleep 30\n` } });

  // the submodule repo: sub.txt "one", then "two"
  sub = path.join(tmp, 'sub.git');
  const subSeed = path.join(tmp, 'sub-seed');
  git(tmp, 'init', '-q', '--bare', sub);
  git(tmp, 'init', '-q', subSeed);
  writeFileSync(path.join(subSeed, 'sub.txt'), 'one\n');
  git(subSeed, 'add', '-A');
  git(subSeed, 'commit', '-q', '-m', 'one');
  shas.subOne = git(subSeed, 'rev-parse', 'HEAD');
  writeFileSync(path.join(subSeed, 'sub.txt'), 'two\n');
  git(subSeed, 'commit', '-q', '-am', 'two');
  shas.subTwo = git(subSeed, 'rev-parse', 'HEAD');
  git(subSeed, 'push', '-q', sub, 'HEAD:refs/heads/main');
  const modules = (url) => `[submodule "x"]\n\tpath = x\n\turl = ${url}\n`;
  shas.subA = withInstall('sub-a', { files: { '.gitmodules': modules(sub) }, gitlinks: { x: shas.subOne } });
  shas.subB = withInstall('sub-b', { files: { '.gitmodules': modules(sub) }, gitlinks: { x: shas.subTwo } });
  shas.subGone = withInstall('sub-gone', { files: { '.gitmodules': modules(path.join(tmp, 'missing.git')) }, gitlinks: { x: shas.subOne } });
});

after(() => fx.cleanup());

test('the refusal texts: install failed and submodules failed, as the wrapper reason rule takes them', () => {
  assert.equal(REFUSED.install, 'install failed');
  assert.equal(REFUSED.submodules, 'submodules failed');
  for (const t of [REFUSED.install, REFUSED.submodules]) assert.match(t, /^[a-z ]{1,40}$/);
});

test('the install runs with HUSKY=0, then stays warm until the manifest or the command changes', async () => {
  const c = await coordinator();
  try {
    const log = logPath('warm');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.a));
    assert.deepEqual(starts(log), ['start HUSKY=0 ']);
    assert.equal(c.calls.done[0].code, 0);
    assert.match(c.calls.done[0].output, /marker=yes/);
    await w.runJob(job(shas.sameDeps));
    assert.equal(starts(log).length, 1, 'the same package.json: no install');
    assert.match(c.calls.done[1].output, /marker=yes/);
    await w.runJob(job(shas.newDeps));
    assert.equal(starts(log).length, 2, 'a changed package.json installs again');
    await w.runJob(job(shas.again));
    assert.deepEqual(starts(log).at(-1), 'start HUSKY=0 --again', 'the command is in the key');
    assert.equal(starts(log).length, 3);
    assert.deepEqual(warm(home), ['1'], 'one warm folder for the four jobs');
  } finally { await c.close(); }
});

test('a job with no install step clears the key: the next install runs again', async () => {
  const c = await coordinator();
  try {
    const log = logPath('clear');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.a));
    assert.equal(starts(log).length, 1);
    await w.runJob(job(shas.plain));
    assert.equal(starts(log).length, 1);
    assert.equal(existsSync(path.join(treeOf(home), '1.install-key')), false);
    await w.runJob(job(shas.a));
    assert.equal(starts(log).length, 2);
  } finally { await c.close(); }
});

test('no manifest → no install, the part runs', async () => {
  const c = await coordinator();
  try {
    const log = logPath('nomanifest');
    const { w } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.noManifest));
    assert.deepEqual(lines(log), []);
    assert.equal(c.calls.done[0].code, 0);
  } finally { await c.close(); }
});

test('a failed install → refused install failed, no test run, no key file, the log line, and the next job installs again', async () => {
  const c = await coordinator();
  try {
    const log = logPath('fail');
    const suiteLog = path.join(tmp, `suite-fail-${++n}.log`);
    const said = [];
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log, FAKE_LOG: suiteLog }, log: (l) => said.push(l) });
    await w.runJob(job(shas.failing));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.install]);
    assert.deepEqual([c.calls.done[0].detail.step, c.calls.done[0].detail.code, c.calls.done[0].detail.timedOut], ['install', 3, false]);
    assert.equal(existsSync(suiteLog), false, 'the suite never started');
    assert.equal(existsSync(path.join(treeOf(home), '1.install-key')), false);
    const line = said.find((l) => l.startsWith('test worker: install failed for a job of '));
    assert.ok(line, said.join('\n'));
    assert.ok(existsSync(line.split(': see ')[1]), 'the setup log that the line names exists');
    await w.runJob(job(shas.failing));
    assert.equal(starts(log).length, 2);
  } finally { await c.close(); }
});

test('a worker start deletes the setup log of a refused job and keeps the log of a warm folder', async () => {
  const c = await coordinator();
  try {
    const { w, home, env } = fx.worker(c, { repos: [r.norm] });
    await w.runJob(job(shas.failing));
    await w.runJob(job(shas.a));
    const logs = path.join(home, 'logs');
    assert.deepEqual(readdirSync(logs).sort(), [`${r.key}-1-setup.log`, `${r.key}-2-setup.log`], 'the refused job keeps its log');
    writeFileSync(path.join(logs, 'notes.txt'), 'owner notes\n');
    const said = [];
    assert.deepEqual((await warmFolders(home, env, (l) => said.push(l))).free[r.key], [2]);
    assert.deepEqual(readdirSync(logs).sort(), [`${r.key}-2-setup.log`, 'notes.txt'], 'only the log with no warm folder is gone');
    assert.deepEqual(said, []);
    // a home with logs and no trees folder
    const bare = path.join(tmp, `home-logs-${++n}`);
    mkdirSync(path.join(bare, 'logs'), { recursive: true });
    writeFileSync(path.join(bare, 'logs', `${r.key}-1-setup.log`), 'old\n');
    assert.deepEqual(await warmFolders(bare, env), { free: {}, next: {} });
    assert.deepEqual(readdirSync(path.join(bare, 'logs')), []);
  } finally { await c.close(); }
});

test('runStep: a timed-out step fails also with exit 0, and the child that ignores SIGTERM is stopped by SIGKILL', async () => {
  const dir = path.join(tmp, `step-${++n}`);
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'trap.sh'), TRAP);
  const j = { stopped: false, child: null };
  const res = await runStep(j, 'sh', ['trap.sh', 'trap.pid'], dir, process.env, path.join(dir, 'step.log'), 300, { graceMs: 5000 });
  assert.equal(res.timedOut, true);
  assert.equal(res.code, 0, 'the leader ended with exit 0 on SIGTERM');
  assert.equal(j.child, null);
  const pid = Number(readFileSync(path.join(dir, 'trap.pid'), 'utf8').trim());
  assert.ok(await until(() => !alive(pid), 3000), 'the child of the group is gone');
  assert.deepEqual(await runStep({ stopped: true }, 'sh', ['-c', 'exit 0'], dir, process.env, path.join(dir, 'step.log'), 300),
    { code: 143, timedOut: false }, 'a stopped job starts nothing');
});

test('runStep: a failed step and a stopped step leave no child that ignores SIGTERM', async () => {
  const dir = path.join(tmp, `step-left-${++n}`);
  mkdirSync(dir);
  // the leader leaves a child that ignores SIGTERM, then fails with exit 3
  writeFileSync(path.join(dir, 'fail.sh'), `(trap '' TERM; exec sleep 30) &\necho $! > "$1"\nexit 3\n`);
  const failed = await runStep({ stopped: false, child: null }, 'sh', ['fail.sh', 'fail.pid'], dir, process.env, path.join(dir, 'step.log'), 10000);
  assert.deepEqual(failed, { code: 3, timedOut: false });
  const failedPid = Number(readFileSync(path.join(dir, 'fail.pid'), 'utf8').trim());
  assert.ok(await until(() => !alive(failedPid), 3000), 'the child of the failed step is gone');
  // a stop: SIGTERM to the group ends the leader (exit 0), the child ignores it
  writeFileSync(path.join(dir, 'trap.sh'), TRAP);
  const pidFile = path.join(dir, 'trap.pid');
  const j = { stopped: false, child: null };
  const run = runStep(j, 'sh', ['trap.sh', 'trap.pid'], dir, process.env, path.join(dir, 'step.log'), 10000);
  assert.ok(await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8').trim() !== ''), 'the step started');
  j.stopped = true;
  process.kill(-j.child.pid, 'SIGTERM');
  assert.equal((await run).timedOut, false);
  const stoppedPid = Number(readFileSync(pidFile, 'utf8').trim());
  assert.ok(await until(() => !alive(stoppedPid), 3000), 'the child of the stopped step is gone');
});

test('runStep: a missing tool → 127 and one cannot start line in the log', async () => {
  const dir = path.join(tmp, `step-missing-${++n}`);
  mkdirSync(dir);
  const file = path.join(dir, 'step.log');
  const res = await runStep({ stopped: false, child: null }, 'acme-missing-pm', ['install'], dir, process.env, file, 5000);
  assert.deepEqual(res, { code: 127, timedOut: false });
  assert.deepEqual(lines(file), ['test worker: cannot start acme-missing-pm: ENOENT']);
});

test('an install that times out → refused install failed and no key file', async () => {
  const c = await coordinator();
  try {
    const { w, home } = fx.worker(c, { repos: [r.norm], setupMs: 300, setupGraceMs: 500 });
    await w.runJob(job(shas.trap));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.install]);
    assert.equal(existsSync(path.join(treeOf(home), '1.install-key')), false);
    assert.deepEqual(warm(home), [], 'the folder of a failed setup is dropped');
  } finally { await c.close(); }
});

test('a stop during an install that ignores SIGTERM: SIGKILL after the grace time, the job ends long before the setup time', async () => {
  const mark = path.join(tmp, `deaf-${++n}.started`);
  const c = await coordinator({ beat: () => (existsSync(mark) ? 410 : 200) });
  try {
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { DEAF_MARK: mark }, setupGraceMs: 300 });
    const t0 = Date.now();
    await w.runJob(job(shas.deaf));
    assert.ok(Date.now() - t0 < 10000, `the job ended in ${Date.now() - t0} ms, not after the 20 min setup time`);
    assert.equal(c.calls.done.length, 0, 'a stopped job sends no done');
    assert.deepEqual(warm(home), [], 'the stopped job dropped its folder');
  } finally { await c.close(); }
});

test('two jobs of one repo at the same time: two folders, and the installs run one at a time', async () => {
  const c = await coordinator();
  try {
    const log = logPath('two');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log, FAKE_INSTALL_SLEEP: '300', FAKE_SLEEP: '300' } });
    await Promise.all([w.runJob(job(shas.a)), w.runJob(job(shas.a))]);
    assert.deepEqual(c.calls.done.map((d) => d.code), [0, 0]);
    assert.deepEqual(warm(home), ['1', '2']);
    assert.deepEqual(lines(log).map((l) => l.split(' ')[0]), ['start', 'end', 'start', 'end']);
  } finally { await c.close(); }
});

test('a stop while the job waits in the install chain: its install never starts, no done', async () => {
  let home;
  const log = logPath('chain');
  const second = job(shas.a);
  const c = await coordinator({
    beat: (i, body) => (body?.id === second.id && starts(log).length === 1 && existsSync(path.join(home, 'logs', `${r.key}-2-setup.log`)) ? 410 : 200),
  });
  try {
    const made = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log, FAKE_INSTALL_SLEEP: '2000' } });
    home = made.home;
    const first = made.w.runJob(job(shas.a));
    await until(() => starts(log).length === 1);
    await made.w.runJob(second);
    await first;
    assert.equal(starts(log).length, 1, 'one install start');
    assert.equal(c.calls.done.length, 1, 'only the first job sent done');
    assert.deepEqual(warm(home), ['1'], 'the stopped job dropped folder 2');
  } finally { await c.close(); }
});

test('two repos: each job runs in its own folder 1, with its own output file', async () => {
  const c = await coordinator();
  try {
    const other = fx.repo('acme-api');
    const otherSha = other.commit('main', { answers: answersOf() });
    const { w, home } = fx.worker(c, { repos: [r.norm, other.norm], env: { FAKE_SLEEP: '800' } });
    const a = job(shas.plain);
    const b = fx.job(other.origin, otherSha);
    const runs = Promise.all([w.runJob(a), w.runJob(b)]);
    const jobs = path.join(home, 'jobs');
    assert.ok(await until(() => existsSync(jobs) && readdirSync(jobs).length === 2), 'two output files while they run');
    assert.deepEqual(readdirSync(jobs).sort(), [`${a.id}.out`, `${b.id}.out`].sort());
    await runs;
    const out = Object.fromEntries(c.calls.done.map((d) => [d.id, d.output]));
    assert.match(out[a.id], new RegExp(`cwd=${realpathSync(path.join(treeOf(home), '1'))}\\n`));
    assert.match(out[b.id], new RegExp(`cwd=${realpathSync(path.join(treeOf(home, other.key), '1'))}\\n`));
  } finally { await c.close(); }
});

test('a restart keeps the warm folders; a busy folder is dropped and its number never comes back', async () => {
  const c = await coordinator();
  try {
    const log = logPath('restart');
    const env = { FAKE_INSTALL_LOG: log };
    const one = fx.worker(c, { repos: [r.norm], env });
    await one.w.runJob(job(shas.a));
    assert.equal(starts(log).length, 1);
    const home = one.home;
    const said = [];
    await cleanHome(home, one.env);
    const two = fx.worker(c, { repos: [r.norm], env, home, folders: await warmFolders(home, one.env, (l) => said.push(l)) });
    await two.w.runJob(job(shas.a));
    assert.equal(c.calls.done[1].root, realpathSync(path.join(treeOf(home), '1')));
    assert.equal(starts(log).length, 1, 'the warm folder keeps its install');
    assert.equal(c.calls.done[1].refused, undefined);

    // a busy mark: a job of a killed worker
    writeFileSync(path.join(treeOf(home), '1.busy'), '');
    const folders = await warmFolders(home, one.env, (l) => said.push(l));
    assert.equal(existsSync(path.join(treeOf(home), '1')), false);
    assert.equal(existsSync(path.join(treeOf(home), '1.busy')), false);
    assert.equal(folders.next[r.key], 2);
    const three = fx.worker(c, { repos: [r.norm], env, home, folders });
    await three.w.runJob(job(shas.a));
    assert.equal(c.calls.done[2].root, realpathSync(path.join(treeOf(home), '2')), 'a new number, never 1 again');
    assert.equal(starts(log).length, 2, 'the new folder installs');

    // a left install key with no folder, a name that is not a number, a plain folder, a subfolder of a warm folder
    writeFileSync(path.join(treeOf(home), '3.install-key'), 'old\n');
    mkdirSync(path.join(treeOf(home), 'x'));
    mkdirSync(path.join(treeOf(home), '7'));
    mkdirSync(path.join(treeOf(home), '2', '5'));
    const again = await warmFolders(home, one.env, (l) => said.push(l));
    assert.equal(existsSync(path.join(treeOf(home), '3.install-key')), false);
    assert.equal(existsSync(path.join(treeOf(home), 'x')), true, 'a name that is not a number is not read');
    assert.equal(existsSync(path.join(treeOf(home), '7')), false, 'a folder that is not a worktree is dropped');
    assert.deepEqual(again.free[r.key], [2]);
    assert.equal(again.next[r.key], 8);
    assert.deepEqual(said, []);
  } finally { await c.close(); }
});

test('the clean: a file the suite wrote is gone, an ignored file stays', async () => {
  const c = await coordinator();
  try {
    const { w } = fx.worker(c, { repos: [r.norm], env: { FAKE_WRITE: '1' } });
    await w.runJob(job(shas.a));
    await w.runJob(job(shas.a));
    assert.match(c.calls.done[0].output, /junk=no keep=no/);
    assert.match(c.calls.done[1].output, /junk=no keep=yes/);
  } finally { await c.close(); }
});

test('the test run gets no gh config: GIT_CONFIG_COUNT is the one of the worker env', async () => {
  const c = await coordinator();
  try {
    const gh = path.join(tmp, `gh-fake-${++n}`);
    writeFileSync(gh, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const { w } = fx.worker(c, { repos: [r.norm], env: FILE_ENV, ghPath: gh });
    await w.runJob(job(shas.a));
    assert.equal(c.calls.done[0].code, 0);
    assert.match(c.calls.done[0].output, /gcc=1\n/);
  } finally { await c.close(); }
});

test('the install gets the gh config, CHECK_SLOT_NO_REMOTE=1 and no CI or CHECK_SLOT_HELD; the test run gets no gh config', async () => {
  const c = await coordinator();
  try {
    const gh = path.join(tmp, `gh-install-${++n}`);
    writeFileSync(gh, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const envLog = logPath('env');
    const { w } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_INSTALL_ENV_LOG: envLog },
      rawEnv: { CI: '1', CHECK_SLOT_HELD: 'acme-ticket-0000' }, ghPath: gh });
    await w.runJob(job(shas.a));
    assert.equal(c.calls.done[0].code, 0);
    assert.deepEqual(lines(envLog), ['gcc=5 ci=- nr=1 held=-'], 'the worker count 1 plus the 4 gh keys');
    assert.match(c.calls.done[0].output, /noremote=1 /);
    assert.match(c.calls.done[0].output, /gcc=1\n/);
  } finally { await c.close(); }
});

test('each git call of the worker gets the gh config: clone, worktree, submodules, fetch, checkout, clean', async () => {
  const c = await coordinator();
  try {
    const gh = path.join(tmp, `gh-spy-${++n}`);
    writeFileSync(gh, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const spy = path.join(tmp, `git-spy-${++n}.log`);
    const bin = gitSpy('bin-spy', spy);
    const { w } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, PATH: [bin, process.env.PATH].join(path.delimiter) }, ghPath: gh });
    await w.runJob(job(shas.subA));
    await w.runJob(job(shas.subB));
    assert.deepEqual(c.calls.done.map((d) => d.code), [0, 0]);
    const calls = lines(spy).map((l) => l.split(' '));
    for (const k of ['clone', 'branch -r', 'worktree add', 'submodule sync', 'submodule update', 'submodule foreach', 'submodule status', 'fetch', 'checkout', 'clean']) {
      const hits = calls.filter(([, a, b]) => a === k || `${a} ${b}` === k);
      assert.ok(hits.length, `${k} ran`);
      assert.deepEqual([...new Set(hits.map(([count]) => count))], ['5'], `${k}: the worker count 1 plus the 4 gh keys`);
    }
  } finally { await c.close(); }
});

test('a moved submodule commit changes the install key: the install runs again', async () => {
  const c = await coordinator();
  try {
    const log = logPath('subkey');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.subA));
    assert.equal(starts(log).length, 1);
    await w.runJob(job(shas.subB));
    assert.match(c.calls.done[1].output, /sub=two /);
    assert.equal(starts(log).length, 2, 'subB has the same package.json and command, only the submodule commit moved');
    assert.deepEqual(warm(home), ['1']);
  } finally { await c.close(); }
});

test('a free folder whose checkout fails is dropped; the job runs in a new folder', async () => {
  const c = await coordinator();
  try {
    const log = logPath('broken');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.a));
    assert.deepEqual(warm(home), ['1']);
    // folder 1 points to a git folder that does not exist, so its checkout fails
    writeFileSync(path.join(treeOf(home), '1', '.git'), `gitdir: ${path.join(tmp, 'missing-gitdir')}\n`);
    await w.runJob(job(shas.a));
    assert.equal(c.calls.done[1].code, 0);
    assert.equal(c.calls.done[1].refused, undefined);
    assert.equal(c.calls.done[1].root, realpathSync(path.join(treeOf(home), '2')));
    assert.deepEqual(warm(home), ['2'], 'the broken folder 1 is gone');
    assert.equal(starts(log).length, 2, 'the new folder installs');
  } finally { await c.close(); }
});

test('a stopped job drops its folder; the next job makes a new folder and installs again', async () => {
  const suiteLog = path.join(tmp, `suite-stop-${++n}.log`);
  let stopOn = null;
  const c = await coordinator({ beat: (i, body) => (body?.id === stopOn && existsSync(suiteLog) ? 410 : 200) });
  try {
    const log = logPath('stop');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log, FAKE_LOG: suiteLog, FAKE_SLEEP: '20000' } });
    const j = job(shas.a);
    stopOn = j.id;
    await w.runJob(j);
    assert.equal(c.calls.done.length, 0);
    assert.deepEqual(warm(home), []);
    stopOn = null;
    const { w: w2 } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_LOG: log }, home });
    await w2.runJob(job(shas.a));
    assert.equal(c.calls.done[0].root, realpathSync(path.join(treeOf(home), '2')));
    assert.equal(starts(log).length, 2);
  } finally { await c.close(); }
});

test('a done job keeps its folder; an old wrapper refusal gives it back too', async () => {
  const c = await coordinator();
  try {
    const { w, home } = fx.worker(c, { repos: [r.norm] });
    await w.runJob(job(shas.a));
    assert.deepEqual(warm(home), ['1']);
    assert.equal(existsSync(path.join(treeOf(home), '1.busy')), false);
    assert.deepEqual(readdirSync(path.join(home, 'jobs')), []);
    await w.runJob(job(shas.oldWrapper));
    assert.equal(c.calls.done[1].refused, REFUSED.wrapper);
    await w.runJob(job(shas.a));
    assert.equal(c.calls.done[2].root, realpathSync(path.join(treeOf(home), '1')));
    assert.deepEqual(warm(home), ['1']);
  } finally { await c.close(); }
});

test('submodules: checked out, moved, removed with the commit; a missing URL → submodules failed', async () => {
  const c = await coordinator();
  try {
    const suiteLog = path.join(tmp, `suite-sub-${++n}.log`);
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_LOG: suiteLog } });
    await w.runJob(job(shas.subA));
    assert.match(c.calls.done[0].output, /sub=one /);
    await w.runJob(job(shas.subB));
    assert.match(c.calls.done[1].output, /sub=two /);
    await w.runJob(job(shas.plain));
    assert.match(c.calls.done[2].output, /sub=- /);
    assert.equal(existsSync(path.join(treeOf(home), '1', 'x')), false, 'no x folder');
    const before = lines(suiteLog).length;
    // a new home: a warm folder that has the submodule commit already needs no fetch from the URL
    const said = [];
    const fresh = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_LOG: suiteLog }, log: (l) => said.push(l) });
    await fresh.w.runJob(job(shas.subGone));
    assert.equal(c.calls.done[3].refused, REFUSED.submodules);
    assert.equal(lines(suiteLog).length, before, 'no test start');
    const line = said.find((l) => l.startsWith('test worker: submodules failed for a job of '));
    assert.ok(line, said.join('\n'));
    assert.ok(lines(line.split(': see ')[1]).length > 0, 'the setup log that the line names holds the git output');
  } finally { await c.close(); }
});

test('two jobs with a submodule at the same time both pass, and their submodule steps run one at a time', async () => {
  const c = await coordinator();
  try {
    const spy = path.join(tmp, `git-spy-slow-${++n}.log`);
    const bin = gitSpy('bin-slow', spy, { slow: true });
    const { w } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_SLEEP: '300', PATH: [bin, process.env.PATH].join(path.delimiter) } });
    await Promise.all([w.runJob(job(shas.subA)), w.runJob(job(shas.subB))]);
    assert.deepEqual(c.calls.done.map((d) => d.code), [0, 0]);
    const steps = lines(spy);
    assert.equal(steps.length, 12, 'sync, update and foreach of two folders, each a start and an end line');
    // one at a time: each start line comes right before the end line of the same step
    for (let i = 0; i < steps.length; i += 2) {
      assert.match(steps[i], /^start (sync|update|foreach)$/, steps.join('\n'));
      assert.equal(steps[i + 1], steps[i].replace('start', 'end'), steps.join('\n'));
    }
  } finally { await c.close(); }
});

/** Starts a worker whose `git submodule status` gives exit 1 while the file `flag` exists. Gives also its logs and `said`. */
function brokenStatus(c, name) {
  const flag = path.join(tmp, `status-fails-${name}-${++n}`);
  writeFileSync(flag, '');
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = binWith(`bin-${name}`, {
    gitText: `#!/bin/sh\nif [ "$1" = submodule ] && [ "$2" = status ] && [ -e '${flag}' ]; then exit 1; fi\nexec '${realGit}' "$@"\n`,
  });
  const log = logPath(name);
  const suiteLog = path.join(tmp, `suite-${name}-${++n}.log`);
  const said = [];
  const { w, home } = fx.worker(c, {
    repos: [r.norm],
    env: { ...FILE_ENV, FAKE_INSTALL_LOG: log, FAKE_LOG: suiteLog, PATH: [bin, process.env.PATH].join(path.delimiter) },
    log: (l) => said.push(l),
  });
  return { w, home, flag, log, suiteLog, said };
}

test('a submodule status that git cannot read → submodules failed: no install, no test, no key, and the folder is gone', async () => {
  const c = await coordinator();
  try {
    const { w, home, log, suiteLog, said } = brokenStatus(c, 'status');
    await w.runJob(job(shas.subA));
    assert.equal(c.calls.done[0].refused, REFUSED.submodules);
    assert.equal(c.calls.done[0].detail.code, 1, 'the refusal carries the exit code of git');
    assert.equal(starts(log).length, 0);
    assert.equal(lines(suiteLog).length, 0, 'no test start');
    assert.deepEqual(readdirSync(treeOf(home)).filter((f) => f.endsWith('.install-key')), []);
    assert.deepEqual(warm(home), []);
    const line = said.find((l) => l.startsWith('test worker: submodules failed for a job of '));
    assert.ok(line, said.join('\n'));
    assert.ok(lines(line.split(': see ')[1]).includes('git submodule status --recursive failed'));
  } finally { await c.close(); }
});

test('two jobs with other submodule commits and a failed status read: both refused; the next good read installs', async () => {
  const c = await coordinator();
  try {
    const { w, flag, log, suiteLog } = brokenStatus(c, 'status-twice');
    await w.runJob(job(shas.subA));
    await w.runJob(job(shas.subB));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.submodules, REFUSED.submodules]);
    assert.equal(starts(log).length, 0);
    assert.equal(lines(suiteLog).length, 0, 'no test start');
    rmSync(flag);
    await w.runJob(job(shas.subB));
    assert.equal(c.calls.done[2].code, 0);
    assert.match(c.calls.done[2].output, /sub=two /);
    assert.equal(starts(log).length, 1);
  } finally { await c.close(); }
});

test('a moved submodule tag does not install again', async () => {
  const c = await coordinator();
  try {
    const log = logPath('tag');
    const { w, home } = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV, FAKE_INSTALL_LOG: log } });
    await w.runJob(job(shas.subA));
    assert.equal(starts(log).length, 1);
    // a tag at the same commit changes only the (describe) part of git submodule status
    const x = path.join(treeOf(home), '1', 'x');
    const plain = git(path.join(treeOf(home), '1'), 'submodule', 'status');
    git(x, 'tag', 'v9-example');
    assert.notEqual(git(path.join(treeOf(home), '1'), 'submodule', 'status'), plain, 'the status line changed');
    await w.runJob(job(shas.subA));
    assert.equal(c.calls.done[1].code, 0);
    assert.equal(starts(log).length, 1);
  } finally { await c.close(); }
});

test('gitAuthEnv: no gh → the same env; a gh path → 4 keys after the old ones, SSH rewritten, the gh helper answers', async () => {
  const env = { ...process.env, ...fx.gitEnv, ...FILE_ENV };
  assert.equal(gitAuthEnv(env), env);
  assert.equal(gitAuthEnv(env, { ghPath: null }), env);
  const gh = path.join(tmp, `gh-cred-${++n}`);
  writeFileSync(gh, '#!/bin/sh\nif [ "$3" = get ]; then echo username=ana; echo password=sk-test-0000; fi\n', { mode: 0o755 });
  const out = gitAuthEnv(env, { ghPath: gh });
  assert.equal(out.GIT_CONFIG_COUNT, '5');
  assert.equal(out.GIT_CONFIG_KEY_0, 'protocol.file.allow');
  assert.deepEqual([1, 2, 3, 4].map((i) => [out[`GIT_CONFIG_KEY_${i}`], out[`GIT_CONFIG_VALUE_${i}`]]), [
    ['credential.https://github.com.helper', ''],
    ['credential.https://github.com.helper', `!${gh} auth git-credential`],
    ['url.https://github.com/.insteadOf', 'git@github.com:'],
    ['url.https://github.com/.insteadOf', 'ssh://git@github.com/'],
  ]);
  assert.equal(gitAuthEnv({ GIT_CONFIG_COUNT: 'x' }, { ghPath: gh }).GIT_CONFIG_COUNT, '4');
  assert.match(gitAuthEnv({}, { ghPath: '/opt/a b/gh' }).GIT_CONFIG_VALUE_1, /^!'\/opt\/a b\/gh' auth git-credential$/);
  assert.equal(gitAuthEnv({}, { ghPath: '/opt/a$b;c/gh' }).GIT_CONFIG_VALUE_1, "!'/opt/a$b;c/gh' auth git-credential", 'a shell character is quoted');
  assert.equal(gitAuthEnv({}, { ghPath: '/home/ana_example/bin/gh' }).GIT_CONFIG_VALUE_1, '!/home/ana_example/bin/gh auth git-credential');
  const url = execFileSync('git', ['ls-remote', '--get-url', 'git@github.com:example/acme-contracts.git'], { cwd: tmp, env: out, encoding: 'utf8' });
  assert.equal(url.trim(), 'https://github.com/example/acme-contracts.git');
  // the global helper answers too, so the empty value must clear it for github.com
  const globalCfg = path.join(tmp, `gitconfig-cred-${++n}`);
  writeFileSync(globalCfg, '[credential]\n\thelper = "!f() { echo username=ana; echo password=global-0000; }; f"\n');
  const fill = execFileSync('git', ['credential', 'fill'], { cwd: tmp, env: { ...out, GIT_CONFIG_GLOBAL: globalCfg },
    input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
  assert.match(fill, /password=sk-test-0000/);
  assert.doesNotMatch(fill, /global-0000/);
});

/** Makes a bin folder (name `name`) with `git` (a link to the real git, or the text `gitText`) and `gh` (`ghText`, or none). */
function binWith(name, { ghText = null, gitText = null } = {}) {
  const bin = path.join(tmp, `${name}-${++n}`);
  mkdirSync(bin);
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  if (gitText) writeFileSync(path.join(bin, 'git'), gitText, { mode: 0o755 });
  else symlinkSync(realGit, path.join(bin, 'git'));
  if (ghText) writeFileSync(path.join(bin, 'gh'), ghText, { mode: 0o755 });
  return bin;
}

/**
 * Makes a bin folder whose `git` writes one line to `spyLog` per call and then runs the real git. The line is
 * `<GIT_CONFIG_COUNT or -> <arg 1> <arg 2>`; with `slow`, only a submodule step (not status) writes lines:
 * `start <step>`, then 0.3 s later, after the real git, `end <step>`. `ghText` as binWith().
 */
function gitSpy(name, spyLog, { slow = false, ghText = null } = {}) {
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;
  const body = slow
    ? `if [ "$1" = submodule ] && [ "$2" != status ]; then\n  echo "start $2" >> ${q(spyLog)}\n  sleep 0.3\n  ${q(realGit)} "$@"\n  c=$?\n  echo "end $2" >> ${q(spyLog)}\n  exit $c\nfi\n`
    : `echo "\${GIT_CONFIG_COUNT:--} $1 $2" >> ${q(spyLog)}\n`;
  return binWith(name, { ghText, gitText: `#!/bin/sh\n${body}exec ${q(realGit)} "$@"\n` });
}

test('--gh-login: a gh that is not logged in, no gh, an old git, a path with a space → exit 2 with the line, no lock', async () => {
  const tokenFile = path.join(tmp, 'token-gh');
  writeFileSync(tokenFile, TOKEN + '\n');
  const cases = [
    [binWith('bin-nologin', { ghText: '#!/bin/sh\nexit 1\n' }), /^test worker: --gh-login needs gh logged in to github\.com$/],
    [binWith('bin-nogh'), /^test worker: --gh-login needs gh logged in to github\.com$/],
    [binWith('bin-oldgit', { ghText: '#!/bin/sh\nexit 0\n', gitText: '#!/bin/sh\necho "git version 2.30.0"\n' }), /^test worker: --gh-login needs git 2\.31 or newer$/],
    [binWith('bin with space', { ghText: '#!/bin/sh\nexit 0\n' }), /^test worker: the gh path has characters that the git helper cannot take$/],
  ];
  for (const [bin, line] of cases) {
    const said = [];
    const home = path.join(tmp, `home-gh-${++n}`);
    const code = await main(['--url', 'http://127.0.0.1:9', '--token-file', tokenFile, '--repo', r.origin, '--home', home, '--gh-login'],
      { ...process.env, PATH: bin }, { log: (l) => said.push(l) });
    assert.equal(code, 2, bin);
    assert.match(said[0], line);
    assert.equal(existsSync(home), false, 'no lock was taken');
  }
});

test('ghLogin: a gh file with no x bit and a gh folder earlier in PATH are skipped, as the shell skips them', async () => {
  const good = binWith('bin-gh-good', { ghText: '#!/bin/sh\nexit 0\n' });
  const noX = path.join(tmp, `bin-gh-nox-${++n}`);
  mkdirSync(noX);
  writeFileSync(path.join(noX, 'gh'), '#!/bin/sh\nexit 0\n', { mode: 0o644 });
  const asDir = path.join(tmp, `bin-gh-dir-${++n}`);
  mkdirSync(path.join(asDir, 'gh'), { recursive: true });
  assert.deepEqual(await ghLogin({ ...process.env, PATH: [noX, asDir, good].join(path.delimiter) }), { ghPath: path.join(good, 'gh') });
  // an underscore (a Linux user name, a macOS temp folder) is safe for the helper shell
  const under = binWith('bin_gh_under', { ghText: '#!/bin/sh\nexit 0\n' });
  assert.deepEqual(await ghLogin({ ...process.env, PATH: under }), { ghPath: path.join(under, 'gh') });
});

test('--gh-login with a logged-in gh: the worker starts, its job clones with the gh config; SIGTERM ends it', async () => {
  const first = job(shas.a, { os: 'any' });
  const c = await coordinator({ next: (i) => (i === 1 ? first : null) });
  const spy = path.join(tmp, `git-spy-main-${++n}.log`);
  const bin = gitSpy('bin-login', spy, { ghText: '#!/bin/sh\nexit 0\n' });
  const home = path.join(tmp, `home-gh-ok-${++n}`);
  // a setup log with no warm folder: the start (warmFolders) deletes it
  const oldLog = path.join(home, 'logs', `${r.key}-9-setup.log`);
  mkdirSync(path.dirname(oldLog), { recursive: true });
  writeFileSync(oldLog, 'old\n');
  const tokenFile = path.join(tmp, 'token-gh-ok');
  writeFileSync(tokenFile, TOKEN + '\n');
  // node of the fake suite after the bin folder, so the gh and git of the bin folder come first
  const env = { ...process.env, ...fx.gitEnv, PATH: [bin, path.dirname(process.execPath)].join(path.delimiter), CHECK_SLOT_DIR: path.join(tmp, `pool-gh-${n}`) };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_CONFIG_') && k !== 'GIT_CONFIG_GLOBAL' && k !== 'GIT_CONFIG_NOSYSTEM') delete env[k];
  delete env.CHECK_SLOT_HELD;
  delete env.CI;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', r.origin, '--home', home, '--gh-login', '--bench', 'off', '--page', 'off'],
    { env, stdio: 'ignore' });
  try {
    assert.ok(await until(() => c.calls.done.length >= 1, 30000), 'the job ended');
    assert.equal(c.calls.done[0].code, 0);
    const clones = lines(spy).filter((l) => l.split(' ')[1] === 'clone');
    assert.deepEqual(clones.map((l) => l.split(' ')[0]), ['4'], 'main() gives the gh path to the worker: 4 gh keys');
    assert.equal(existsSync(oldLog), false, 'main() runs warmFolders() at start');
    const ended = new Promise((res) => child.on('exit', res));
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 0);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

// --- the step lines of the setup (#344) ---

const S = String.raw`\d+\.\d s`;

test('a refusal after the install: the install step line comes before the refused line, and the summary says refused', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const { w } = fx.worker(c, { repos: [r.norm], log: (l) => all.push(l), progress: (l) => all.push(l) });
    const j = job(shas.failing);
    await w.runJob(j);
    const step = all.findIndex((l) => new RegExp(` job ${j.id} step install ${S}$`).test(l));
    const refused = all.findIndex((l) => l.endsWith(` job ${j.id} refused (${REFUSED.install})`));
    assert.ok(step >= 0 && step < refused, all.join('\n'));
    assert.match(all.at(-1), new RegExp(` job ${j.id} summary refused \\(${REFUSED.install}\\) in \\d+ s · steps fetch ${S}, checkout ${S}, install ${S}$`));
  } finally { await c.close(); }
});

test('the install step line: between checkout and test; none when the install stays warm; submodules before install', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const { w } = fx.worker(c, { repos: [r.norm], progress: (l) => all.push(l) });
    const a = job(shas.a);
    await w.runJob(a);
    const steps = (id) => all.filter((l) => l.includes(` job ${id} step `)).map((l) => l.split(' step ')[1].split(' ')[0]);
    assert.deepEqual(steps(a.id), ['fetch', 'checkout', 'install', 'test'], all.join('\n'));
    const same = job(shas.sameDeps);
    await w.runJob(same);
    assert.deepEqual(steps(same.id), ['fetch', 'checkout', 'test'], 'a warm install has no step line');

    const sub = fx.worker(c, { repos: [r.norm], env: { ...FILE_ENV }, progress: (l) => all.push(l) });
    const s = job(shas.subA);
    await sub.w.runJob(s);
    assert.deepEqual(steps(s.id), ['fetch', 'checkout', 'submodules', 'install', 'test'], all.join('\n'));
  } finally { await c.close(); }
});

test('a job that waits for the install of another job of the repo: phase wait, and the wait is in no step time', async () => {
  const c = await coordinator();
  try {
    const all = [];
    const { w } = fx.worker(c, { repos: [r.norm], env: { FAKE_INSTALL_SLEEP: '800' }, statusMs: 50, silentWarnMs: 200, progress: (l) => all.push(l) });
    const one = job(shas.a);
    const two = job(shas.a);
    await Promise.all([w.runJob(one), w.runJob(two)]);
    const at = (id, re) => all.findIndex((l) => l.includes(` job ${id} `) && re.test(l));
    // the job whose install waited: status wait lines between its checkout step and its install step
    const waited = [one.id, two.id].find((id) => {
      const checkout = at(id, / step checkout /);
      const wait = all.findIndex((l, i) => i > checkout && l.includes(` job ${id} status wait `));
      return checkout >= 0 && wait > checkout && at(id, / step install /) > wait;
    });
    assert.ok(waited, all.join('\n'));
    const time = (id, name) => Number(all.find((l) => l.includes(` job ${id} step ${name} `)).split(` step ${name} `)[1].split(' ')[0]);
    // the 800 ms install of the other job is not in the checkout time
    assert.ok(time(waited, 'checkout') < 0.5, all.join('\n'));
    // the 800 ms install writes nothing to the setup log: phase install warns after 200 ms; phase wait reads no output, so it never warns
    assert.ok(all.some((l) => / status install \d+ s · .* · WARNING: no output for \d+ s$/.test(l)), all.join('\n'));
    assert.ok(all.some((l) => l.includes(` job ${waited} status wait `) && / · last output \d+ s ago$/.test(l)), all.join('\n'));
    assert.ok(!all.some((l) => / status wait .*WARNING/.test(l)), all.join('\n'));
  } finally { await c.close(); }
});
