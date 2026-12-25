// End-to-end tests of skills/pr/release-start.mjs on throwaway git repos: a bare origin with a `develop` branch, a
// checkout, a demo `changelog:release` command and a fake `gh` that writes its calls to a file. No network, no real gh.
//   node --test test/pr-release-start-script.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { testTmpDir } from './test-tmp.mjs';

const SCRIPT = fileURLToPath(new URL('../skills/pr/release-start.mjs', import.meta.url));
const AUTHOR = { GIT_AUTHOR_NAME: 'Test Setup', GIT_AUTHOR_EMAIL: 'setup@example.test', GIT_COMMITTER_NAME: 'Test Setup', GIT_COMMITTER_EMAIL: 'setup@example.test' };
const TITLE = 'chore(release): set the version to 1.5.0';
const BRANCH = 'release/version-1.5.0';
const prUrl = (n) => 'https://github.example.test/demo/demo/pull/' + n;

const pkg = (version = '1.4.0', extra = {}) =>
  JSON.stringify({ name: 'demo', version, description: 'demo', scripts: { 'changelog:release': 'node release.cjs' }, ...extra }, null, 2) + '\n';

/** The demo command. DEMO_VERSION is the calculated version; DEMO_MODE makes it break one rule of the contract. */
const RELEASE = `
const fs = require('node:fs'), cp = require('node:child_process');
const mode = process.env.DEMO_MODE || '', want = process.env.DEMO_VERSION || '1.4.0', check = process.argv.includes('--check');
fs.appendFileSync(process.env.DEMO_LOG, (check ? 'check' : 'write') + '\\n');
const text = fs.readFileSync('package.json', 'utf8'), old = JSON.parse(text).version;
if (process.env.DEMO_PRINT) console.log(process.env.DEMO_PRINT);
if (mode === 'sub') console.log('submodule: ' + fs.readFileSync('contracts/openapi.yml', 'utf8'));
if (check) {
  if (mode === 'moves' && old === '1.4.0') { // another person pushes to develop once, during the first check
    const env = { ...process.env, DEMO_PROTECT: '' };
    const git = (...a) => cp.execFileSync('git', ['-c', 'user.name=Ben Example', '-c', 'user.email=ben@example.test', ...a], { encoding: 'utf8', env }).trim();
    git('push', '--quiet', 'origin', git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'moved') + ':refs/heads/develop');
  }
  if (mode === 'exit2') { console.log('cannot read the releases'); process.exit(2); }
  console.log('version ' + old + ', calculated ' + want);
  if (mode === 'recheck-fails') process.exit(1);
  if (mode === 'recheck-writes' && old === want) fs.writeFileSync('a.txt', 'changed\\n');
  if (mode === 'recheck-writes-package' && old === want) fs.writeFileSync('package.json', text.replace('"description": "demo"', '"description": "changed"'));
  process.exit(old === want ? 0 : 1);
}
if (mode === 'slow') {
  const stay = cp.spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(process.env.DEMO_PID, String(process.pid)); setInterval(() => {}, 1000)"], { stdio: 'inherit' });
  setInterval(() => {}, 1000);
} else {
  if (mode === 'write-fails') { console.log('changelog.d/a.yaml is not valid'); process.exit(1); }
  if (mode === 'no-change') process.exit(0);
  let next = text.replace('"version": "' + old + '"', '"version": "' + want + '"');
  if (mode === 'other-field') next = next.replace('"description": "demo"', '"description": "changed"');
  if (mode === 'bad-version') next = next.replace('"' + want + '"', '"next"');
  if (mode === 'format') next = JSON.stringify(JSON.parse(next)) + '\\n';
  if (mode === 'other-file') fs.writeFileSync('a.txt', 'changed\\n');
  fs.writeFileSync('package.json', next);
}
`;

/** The fake gh: it logs each call, then answers from gh-state.json (`list`, `view`, `fail`). */
const GH = `#!/usr/bin/env node
const fs = require('node:fs'), cp = require('node:child_process');
const args = process.argv.slice(2), state = JSON.parse(fs.readFileSync(process.env.DEMO_GH_STATE, 'utf8'));
const git = (...a) => cp.execFileSync('git', a, { encoding: 'utf8' }).trim();
fs.appendFileSync(process.env.DEMO_GH_LOG, JSON.stringify({ args, cwd: process.cwd(), top: git('rev-parse', '--show-toplevel'),
  shallow: git('rev-parse', '--is-shallow-repository'), repo: process.env.GH_REPO ?? null }) + '\\n');
const step = args[1];
if (state.fail === step) { console.error('HTTP 502: Bad Gateway'); process.exit(1); }
if (step === 'list') console.log(JSON.stringify(state.list));
if (step === 'view') {
  const pr = state.list.find((p) => String(p.number) === args[2]);
  const headRefOid = git('ls-remote', 'origin', 'refs/heads/' + pr.headRefName).split('\\t')[0];
  console.log(JSON.stringify({ state: 'OPEN', headRefOid, ...state.view }));
}
if (step === 'create') console.log('${prUrl(8)}');
`;

/** Makes origin with `branch` (package.json at 1.4.0), and Ana's checkout of it after a fetch. */
function setup({ branch = 'develop', files = {}, relative = false } = {}) {
  const dir = testTmpDir('pr-release-test-');
  const at = (...p) => path.join(dir, ...p);
  const bin = at('bin'), tmp = at('tmp'), origin = at('origin.git'), work = at('work');
  mkdirSync(bin);
  mkdirSync(tmp);
  const exe = (name, text) => { writeFileSync(path.join(bin, name), text); chmodSync(path.join(bin, name), 0o755); };
  exe('gh', GH);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH: bin + ':' + process.env.PATH, TMPDIR: tmp,
    // the test submodules are local folders: git refuses the file protocol for submodules by default
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.file.allow', GIT_CONFIG_VALUE_0: 'always',
    NPM_CONFIG_UPDATE_NOTIFIER: 'false', DEMO_LOG: at('demo.log'), DEMO_PID: at('stay.pid'), DEMO_GH_LOG: at('gh.log'), DEMO_GH_STATE: at('gh-state.json') };
  for (const k of ['GH_REPO', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'DEMO_MODE', 'DEMO_VERSION', 'DEMO_PRINT']) delete env[k];
  const sh = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env: { ...env, ...AUTHOR }, encoding: 'utf8' });
    assert.equal(r.status, 0, 'git ' + args.join(' ') + ': ' + r.stderr);
    return r.stdout.trimEnd();
  };
  const gh = (state) => writeFileSync(at('gh-state.json'), JSON.stringify({ list: [], view: {}, fail: '', ...state }));
  gh({});
  const put = (cwd, f, text) => { mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); writeFileSync(path.join(cwd, f), text); };

  sh(dir, 'init', '--quiet', '--bare', '-b', branch, origin);
  // a protected branch: with DEMO_PROTECT, origin refuses each push to the release base
  put(origin, 'hooks/update', `#!/bin/sh\nif [ "$DEMO_PROTECT" = 1 ] && [ "$1" = refs/heads/${branch} ]; then echo 'protected branch' >&2; exit 1; fi\n`);
  chmodSync(path.join(origin, 'hooks/update'), 0o755);
  sh(dir, 'init', '--quiet', '-b', branch, work);
  sh(work, 'remote', 'add', 'origin', relative ? '../origin.git' : pathToFileURL(origin).href);
  sh(work, 'config', 'user.name', 'Ana Example');
  sh(work, 'config', 'user.email', 'ana@example.test');
  for (const [f, text] of Object.entries({ 'package.json': pkg(), 'release.cjs': RELEASE, 'a.txt': 'one\n', ...files })) if (text !== null) put(work, f, text);
  sh(work, 'add', '-A');
  sh(work, 'commit', '--quiet', '-m', 'init');
  sh(work, 'push', '--quiet', '-u', 'origin', branch);

  /** Commits files on a branch of origin through a second clone, as another person would. Returns the commit. */
  const onOrigin = (name, changes, { from = branch, msg = 'change' } = {}) => {
    const other = at('other');
    rmSync(other, { recursive: true, force: true });
    sh(dir, 'clone', '--quiet', '-b', from, origin, other);
    if (name !== from) sh(other, 'checkout', '--quiet', '-b', name);
    for (const [f, text] of Object.entries(changes)) put(other, f, text);
    sh(other, 'add', '-A');
    sh(other, 'commit', '--quiet', '-m', msg);
    sh(other, 'push', '--quiet', 'origin', name);
    return sh(other, 'rev-parse', 'HEAD');
  };
  const checkoutState = () => [sh(work, 'status', '--porcelain'), sh(work, 'branch', '--show-current'), sh(work, 'for-each-ref'), sh(work, 'rev-parse', 'HEAD')].join('\n');
  const refs = () => sh(origin, 'for-each-ref', '--format=%(refname) %(objectname)');
  const clonesLeft = () => readdirSync(tmp).filter((f) => f.startsWith('pr-release-start-'));
  /** Runs the script. Each run must leave the checkout as it was, and no clone. */
  const run = (source = branch, extra = {}, ...args) => {
    const before = checkoutState();
    const r = spawnSync(process.execPath, [SCRIPT, source, ...args], { cwd: work, env: { ...env, ...extra }, encoding: 'utf8' });
    assert.equal(checkoutState(), before, 'the checkout did not change');
    assert.deepEqual(clonesLeft(), [], 'no clone is left');
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const lines = (f) => (existsSync(at(f)) ? readFileSync(at(f), 'utf8').trimEnd().split('\n') : []);
  return {
    dir, at, work, origin, env, sh, gh, exe, put, onOrigin, run, refs, clonesLeft,
    /** The owner said yes to the version, on an origin that takes the push. */
    set: (extra = {}, version = '1.5.0') => run(branch, { DEMO_VERSION: '1.5.0', ...extra }, '--set-version', version),
    /** The same yes, on an origin that refuses a push to the release base: the script goes on with a version PR. */
    raise: (extra = {}) => run(branch, { DEMO_VERSION: '1.5.0', DEMO_PROTECT: '1', ...extra }, '--set-version', extra.DEMO_VERSION ?? '1.5.0'),
    fetch: () => sh(work, 'fetch', '--quiet', 'origin'),
    tip: (name) => sh(origin, 'rev-parse', 'refs/heads/' + name),
    ghCalls: () => lines('gh.log').map((l) => JSON.parse(l)),
    ghSteps: () => lines('gh.log').map((l) => JSON.parse(l).args[1]),
    demoCalls: () => lines('demo.log'),
    done: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }),
  };
}

/** Runs `fn` with a new setup and removes it at the end. */
const withRepo = (name, opts, fn) => test(name, async () => {
  const t = setup(opts);
  try { await fn(t); } finally { t.done(); }
});
const openPr = (over = {}) => ({ number: 7, url: prUrl(7), title: TITLE, headRefName: BRANCH, isCrossRepository: false, files: [{ path: 'package.json' }], ...over });
const argOf = (call, name) => call.args[call.args.indexOf(name) + 1];
const parentsOf = (t, id) => t.sh(t.origin, 'rev-list', '--parents', '-n1', id).split(' ').slice(1);
/** The diff that GitHub shows for a PR: from the merge base to the tip. */
const prDiff = (t, branch, base = 'develop') => t.sh(t.origin, 'diff', '-U0', `${base}...${branch}`).split('\n').filter((l) => /^(\+|-|diff)/.test(l));
const VERSION_DIFF = ['diff --git a/package.json b/package.json', '--- a/package.json', '+++ b/package.json', '-  "version": "1.4.0",', '+  "version": "1.5.0",'];
/** A stop that changed nothing on origin and opened or edited no PR. */
function assertStop(t, r, reason, before) {
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, reason);
  assert.match(r.out, /RESULT: stopped\s*$/);
  assert.equal(t.refs(), before, 'no push');
  assert.ok(!t.ghSteps().some((s) => s === 'create' || s === 'edit'), 'no PR is opened or edited');
}

// --- not active, and the first stops ---

for (const [name, text] of [['no package.json', null], ['a package.json with no changelog:release', '{ "name": "demo", "scripts": { "test": "true" } }\n']]) {
  withRepo(`${name}: not-active and no clone, also for a source that is not on origin`, { files: { 'package.json': text } }, (t) => {
    t.sh(t.work, 'branch', 'feature/local');
    for (const source of ['develop', 'origin/develop', 'feature/local']) {
      const trace = t.at('trace');
      rmSync(trace, { force: true });
      const r = t.run(source, { GIT_TRACE: trace });
      assert.equal(r.code, 0, r.out);
      assert.equal(r.out, 'RESULT: not-active\n');
      assert.match(readFileSync(trace, 'utf8'), /ls-remote/);
      assert.doesNotMatch(readFileSync(trace, 'utf8'), /git clone/);
    }
  });
}

withRepo('an active source that is not on origin: stop, push it first', {}, (t) => {
  t.sh(t.work, 'branch', 'feature/local');
  assertStop(t, t.run('feature/local'), /feature\/local is not on origin: push it first/, t.refs());
});

withRepo('a package.json that is a JSON list, and one that does not parse: stop', {}, (t) => {
  for (const text of ['[1]\n', '{ "name": \n']) {
    t.onOrigin('develop', { 'package.json': text });
    t.fetch();
    assertStop(t, t.run(), /is not a JSON object/, t.refs());
  }
});

withRepo('an origin that cannot be reached: stop, also with no changelog:release', { files: { 'package.json': '{}\n' } }, (t) => {
  t.sh(t.work, 'remote', 'set-url', 'origin', pathToFileURL(t.at('gone.git')).href);
  assertStop(t, t.run(), /git ls-remote origin refs\/heads\/develop failed/, t.refs());
});

withRepo('origin moved after the fetch: stop', {}, (t) => {
  t.onOrigin('develop', { 'a.txt': 'two\n' });
  assertStop(t, t.raise(), /origin\/develop moved since the fetch/, t.refs());
});

withRepo('origin moved after the fetch, and only the new commit has changelog:release: stop, not not-active', { files: { 'package.json': '{}\n' } }, (t) => {
  t.onOrigin('develop', { 'package.json': pkg() });
  assertStop(t, t.raise(), /origin\/develop moved since the fetch/, t.refs());
});

// --- the check ---

withRepo('the version is right: ready with the commit and the base, no push and no gh call', {}, (t) => {
  const before = t.refs();
  const r = t.run();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^base: develop$/m);
  assert.match(r.out, /version 1\.4\.0, calculated 1\.4\.0/, 'the output of the command is shown');
  assert.ok(r.out.endsWith(`commit: ${t.tip('develop')}\nRESULT: ready\n`), r.out);
  assert.equal(t.refs(), before);
  assert.deepEqual(t.ghCalls(), []);
  assert.deepEqual(t.demoCalls(), ['check']);
});

withRepo('release/hotfix: a wrong version stops, a right version is ready', {}, (t) => {
  t.onOrigin('release/hotfix', { 'a.txt': 'fix\n' });
  t.fetch();
  const before = t.refs();
  assertStop(t, t.run('release/hotfix', { DEMO_VERSION: '1.4.1' }), /Prepare the release from develop first/, before);
  assert.deepEqual(t.demoCalls(), ['check'], 'the command wrote nothing');
  const r = t.run('release/hotfix');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /RESULT: ready/);
});

for (const [mode, reason] of [
  ['exit2', /cannot read the releases[\s\S]*--check gave exit code 2/],
  ['write-fails', /changelog:release failed \(exit code 1\):\n[\s\S]*changelog\.d\/a\.yaml is not valid/],
  ['other-file', /must change only package\.json[\s\S]*a\.txt/],
  ['other-field', /changed more of package\.json/],
  ['format', /changed more of package\.json/],
  ['no-change', /must change only package\.json[\s\S]*\(none\)/],
  ['bad-version', /wrote a version that is not x\.y\.z: next/],
  ['recheck-fails', /--check still fails after the new version 1\.5\.0 \(exit code 1\)/],
  ['recheck-writes', /must change only package\.json[\s\S]*a\.txt/],
  ['recheck-writes-package', /changed more of package\.json than the value of its version/],
]) {
  withRepo(`a command that breaks the contract (${mode}): stop, no push`, {}, (t) => {
    assertStop(t, t.raise({ DEMO_MODE: mode }), reason, t.refs());
  });
}

withRepo('develop moves on origin during the run: no ready for a right version, no push for a wrong one', {}, (t) => {
  for (const version of ['1.4.0', '1.5.0']) {
    const r = t.run('develop', { DEMO_MODE: 'moves', DEMO_VERSION: version });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /origin\/develop moved during the run/);
    assert.doesNotMatch(r.out, /RESULT: ready/);
    assert.doesNotMatch(t.refs(), /release\/version-/);
    assert.ok(!t.ghSteps().includes('create'));
    t.fetch();
  }
});

// --- a wrong version: the question, then the direct push ---

withRepo('a wrong version with no yes: version-wrong with both versions, no push and no gh call', {}, (t) => {
  const before = t.refs();
  const r = t.run('develop', { DEMO_VERSION: '1.5.0' });
  assert.equal(r.code, 3, r.out);
  assert.ok(r.out.endsWith('version: 1.4.0 -> 1.5.0\nRESULT: version-wrong\n'), r.out);
  assert.equal(t.refs(), before);
  assert.deepEqual(t.ghCalls(), []);
});

withRepo('a confirmed version: one commit of only package.json on develop, ready with that commit, no PR; then a check is ready', {}, (t) => {
  const old = t.tip('develop');
  const r = t.set();
  assert.equal(r.code, 0, r.out);
  const now = t.tip('develop');
  assert.ok(r.out.endsWith(`commit: ${now}\nRESULT: ready\n`), r.out);
  assert.deepEqual(parentsOf(t, now), [old]);
  assert.deepEqual(prDiff(t, 'develop', old), VERSION_DIFF);
  assert.equal(t.sh(t.origin, 'log', '-1', '--format=%an <%ae> | %B', 'develop').trim(), `Ana Example <ana@example.test> | ${TITLE}`);
  assert.doesNotMatch(t.refs(), /release\/version-/);
  assert.deepEqual(t.ghCalls(), []);
  t.fetch();
  assert.match(t.run('develop', { DEMO_VERSION: '1.5.0' }).out, /RESULT: ready/);
});

withRepo('the right version is not the confirmed one any more: stop, no push', {}, (t) => {
  assertStop(t, t.set({ DEMO_VERSION: '1.6.0' }), /confirmed version is 1\.5\.0, but the right version is now 1\.6\.0/, t.refs());
});

withRepo('--set-version with a bad value, with no value, and an unknown option: usage, no push', {}, (t) => {
  for (const args of [['--set-version', 'next'], ['--set-version'], ['--force', '1.5.0']])
    assertStop(t, t.run('develop', { DEMO_VERSION: '1.5.0' }, ...args), /usage: node release-start\.mjs/, t.refs());
});

withRepo('develop moves on origin during a confirmed run: stop, no push', {}, (t) => {
  const r = t.set({ DEMO_MODE: 'moves' });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /origin\/develop moved during the run/);
  assert.equal(t.sh(t.origin, 'log', '-1', '--format=%s', 'develop'), 'moved');
  assert.deepEqual(t.ghCalls(), []);
});

/** Puts a `git` in front of the real one that runs `script` at the push to develop. */
function atPush(t, script) {
  const real = spawnSync('sh', ['-c', 'command -v git'], { env: t.env, encoding: 'utf8' }).stdout.trim();
  t.exe('git', `#!/bin/sh\ncase "$*" in push*:refs/heads/develop) ${script.replaceAll('GIT', `"${real}"`)};; esac\nexec "${real}" "$@"\n`);
}

withRepo('another push wins right before the push: stop, that commit stays, no version PR', {}, (t) => {
  const other = t.onOrigin('feat/other', { 'a.txt': 'two\n' });
  atPush(t, `GIT --git-dir="${t.origin}" update-ref refs/heads/develop ${other}`);
  const r = t.set();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /origin\/develop moved during the run/);
  assert.equal(t.tip('develop'), other);
  assert.deepEqual(t.ghCalls(), []);
});

withRepo('the push arrives but its answer is lost: ready, no version PR', {}, (t) => {
  atPush(t, 'GIT "$@"; exit 1');
  const r = t.set();
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.endsWith(`commit: ${t.tip('develop')}\nRESULT: ready\n`), r.out);
  assert.deepEqual(t.ghCalls(), []);
});

// --- origin refuses the direct push: a new version PR ---

withRepo('a wrong version on develop: a new branch with one commit of only package.json, and a PR to develop', {}, (t) => {
  const develop = t.tip('develop');
  // the identity of the checkout wins over the GIT_* values of the shell
  const r = t.raise({ GH_REPO: 'other/repo', ...AUTHOR });
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /origin refused the push to develop:[\s\S]*protected branch/);
  assert.ok(r.out.endsWith(`Version PR: ${prUrl(8)}\nRESULT: version-pr\n`), r.out);
  assert.equal(t.tip('develop'), develop, 'develop does not move');
  assert.deepEqual(parentsOf(t, BRANCH), [develop]);
  assert.deepEqual(prDiff(t, BRANCH), VERSION_DIFF);
  assert.equal(t.sh(t.origin, 'log', '-1', '--format=%an <%ae> | %cn | %B', BRANCH).trim(), `Ana Example <ana@example.test> | Ana Example | ${TITLE}`);
  assert.deepEqual(t.ghSteps(), ['list', 'create']);
  const [list, create] = t.ghCalls();
  assert.deepEqual([argOf(list, '--base'), argOf(list, '--state'), argOf(list, '--limit')], ['develop', 'open', '1000']);
  assert.deepEqual([argOf(create, '--base'), argOf(create, '--head'), argOf(create, '--title')], ['develop', BRANCH, TITLE]);
  assert.match(argOf(create, '--body'), /from 1\.4\.0 to 1\.5\.0[\s\S]*Merge this PR[\s\S]*`\/pr develop staging` again/);
  for (const c of t.ghCalls()) {
    assert.equal(c.repo, null, 'GH_REPO does not reach gh');
    assert.equal(c.cwd, c.top);
    assert.match(c.cwd, /\/tmp\/pr-release-start-[^/]+$/, 'gh runs in the clone');
    assert.equal(c.shallow, 'true');
  }
});

withRepo('gh pr create fails: the reason names the pushed branch; the next run opens the PR with no push', {}, (t) => {
  t.gh({ fail: 'create' });
  const r = t.raise();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /gh pr create failed, but the branch release\/version-1\.5\.0 is on origin[\s\S]*502/);
  const before = t.refs();
  t.gh({});
  const again = t.raise();
  assert.equal(again.code, 2, again.out);
  assert.equal(t.refs(), before, 'no push');
  assert.deepEqual(t.ghSteps(), ['list', 'create', 'list', 'create']);
});

withRepo('the branch is on origin with other files: stop', {}, (t) => {
  t.onOrigin(BRANCH, { 'package.json': pkg('1.5.0'), 'a.txt': 'more\n' });
  assertStop(t, t.raise(), /release\/version-1\.5\.0 is on origin with other content/, t.refs());
});

withRepo('the branch is on origin with the same files on another parent: stop', {}, (t) => {
  t.onOrigin(BRANCH, { 'a.txt': 'more\n' });
  t.onOrigin(BRANCH, { 'a.txt': 'one\n', 'package.json': pkg('1.5.0') }, { from: BRANCH });
  assertStop(t, t.raise(), /is on origin with other content/, t.refs());
});

withRepo('a PR from a fork and a PR of another branch are ignored', {}, (t) => {
  t.gh({ list: [openPr({ isCrossRepository: true }), openPr({ number: 6, headRefName: 'feat/version' })] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.deepEqual(t.ghSteps(), ['list', 'create']);
});

withRepo('a list of 1000 PRs, and two version PRs: stop', {}, (t) => {
  t.gh({ list: Array.from({ length: 1000 }, (_, i) => openPr({ number: i + 1, headRefName: 'feat/' + i })) });
  assertStop(t, t.raise(), /1000 or more open PRs/, t.refs());
  t.gh({ list: [openPr(), openPr({ number: 9, url: prUrl(9), headRefName: 'release/version-1.4.1' })] });
  const r = t.raise();
  assertStop(t, r, /more than one version PR is open/, t.refs());
  assert.ok(r.out.includes(prUrl(7)) && r.out.includes(prUrl(9)), r.out);
});

// --- an open version PR ---

withRepo('a second run with the PR open: no commit, no second PR, no edit, the link', {}, (t) => {
  t.raise();
  const before = t.refs();
  t.gh({ list: [openPr()] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.ok(r.out.endsWith(`Version PR: ${prUrl(7)}\nRESULT: version-pr\n`), r.out);
  assert.equal(t.refs(), before);
  assert.deepEqual(t.ghSteps().slice(2), ['list', 'view']);
});

withRepo('an old title with the right version (an earlier edit failed): only the text is repaired', {}, (t) => {
  t.raise();
  const before = t.refs();
  t.gh({ list: [openPr({ title: 'chore(release): set the version to 1.4.1' })] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.equal(t.refs(), before, 'no commit');
  const edit = t.ghCalls().at(-1);
  assert.deepEqual([edit.args[1], edit.args[2], argOf(edit, '--title')], ['edit', '7', TITLE]);
  assert.match(argOf(edit, '--body'), /to 1\.5\.0/);
});

withRepo('the PR changes one more file: stop with the link', {}, (t) => {
  t.raise();
  t.gh({ list: [openPr({ files: [{ path: 'package.json' }, { path: 'a.txt' }] })] });
  const before = t.refs();
  const r = t.raise();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /changes more than package\.json/);
  assert.ok(r.out.includes(prUrl(7)));
  assert.equal(t.refs(), before);
});

for (const [name, text] of [
  ['the right version and another changed line', pkg('1.5.0', { description: 'edited' })],
  ['one changed line that is not the version', pkg('1.4.0', { description: 'edited' })],
]) {
  withRepo(`the PR has ${name}: a commit of two parents makes the diff exact again`, {}, (t) => {
    const old = t.onOrigin(BRANCH, { 'package.json': text });
    t.gh({ list: [openPr()] });
    const r = t.raise();
    assert.equal(r.code, 2, r.out);
    assert.deepEqual(parentsOf(t, BRANCH), [old, t.tip('develop')]);
    assert.deepEqual(prDiff(t, BRANCH), VERSION_DIFF);
  });
}

withRepo('a PR with an old version, behind develop: the same branch gets a commit of two parents and the new title', {}, (t) => {
  const oldBranch = 'release/version-1.4.1';
  const old = t.onOrigin(oldBranch, { 'package.json': pkg('1.4.1') });
  t.onOrigin('develop', { 'a.txt': 'a new feature\n' });
  t.fetch();
  t.gh({ list: [openPr({ headRefName: oldBranch, title: 'chore(release): set the version to 1.4.1' })] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.deepEqual(parentsOf(t, oldBranch), [old, t.tip('develop')], 'the old tip is an ancestor: a normal push');
  assert.deepEqual(prDiff(t, oldBranch), VERSION_DIFF);
  assert.deepEqual(t.ghSteps(), ['list', 'view', 'edit']);
  assert.equal(argOf(t.ghCalls().at(-1), '--title'), TITLE);
  assert.ok(t.ghCalls().every((c) => c.shallow === 'true'), 'the clone is shallow');
  assert.doesNotMatch(t.refs(), /version-1\.5\.0/, 'no second branch');
});

withRepo('develop changed package.json after the PR: a commit of two parents, and the merge has no conflict', {}, (t) => {
  t.raise();
  const old = t.tip(BRANCH);
  // the line next to the version: a merge of the old PR would conflict
  t.onOrigin('develop', { 'package.json': pkg('1.4.0', { description: 'new text' }) });
  t.fetch();
  t.gh({ list: [openPr()] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.deepEqual(parentsOf(t, BRANCH), [old, t.tip('develop')]);
  assert.deepEqual(prDiff(t, BRANCH), VERSION_DIFF);
  const m = t.at('merge');
  t.sh(t.dir, 'clone', '--quiet', '-b', 'develop', t.origin, m);
  t.sh(m, 'merge', '--quiet', '--no-ff', '-m', 'merge', 'origin/' + BRANCH);
  assert.equal(readFileSync(path.join(m, 'package.json'), 'utf8'), pkg('1.5.0', { description: 'new text' }));
});

withRepo('develop changed the version line after the PR, and the new version stays: a commit of two parents, no conflict, then no commit', {}, (t) => {
  t.raise();
  const old = t.tip(BRANCH);
  t.onOrigin('develop', { 'package.json': pkg('1.4.1') });
  t.fetch();
  t.gh({ list: [openPr()] });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.deepEqual(parentsOf(t, BRANCH), [old, t.tip('develop')]);
  const m = t.at('merge');
  t.sh(t.dir, 'clone', '--quiet', '-b', 'develop', t.origin, m);
  t.sh(m, 'merge', '--quiet', '--no-ff', '-m', 'merge', 'origin/' + BRANCH);
  assert.equal(readFileSync(path.join(m, 'package.json'), 'utf8'), pkg('1.5.0'));
  // the next run, also after develop moved with no change of package.json, adds no commit
  t.onOrigin('develop', { 'a.txt': 'a new feature\n' });
  t.fetch();
  const before = t.refs();
  assert.equal(t.raise().code, 2);
  assert.equal(t.refs(), before);
});

for (const [name, view] of [['is closed', { state: 'CLOSED' }], ['gets a new commit', { headRefOid: '0'.repeat(40) }]]) {
  withRepo(`the PR ${name} between the list and the push: stop, no push, with and without a new commit`, {}, (t) => {
    t.onOrigin(BRANCH, { 'package.json': pkg('1.5.0') });
    t.gh({ list: [openPr()], view });
    assertStop(t, t.raise(), /was closed or changed during the run/, t.refs());
    assertStop(t, t.raise({ DEMO_VERSION: '1.6.0' }), /was closed or changed during the run/, t.refs());
  });
}

// --- secrets, signals, origins, package managers ---

withRepo('secrets in the output of the command are hidden, in the output and in the PR', {}, (t) => {
  const print = ['https://ana:s3cretA@host.test/x', 'https://s3cretB@host.test/x', 'ssh://ana:s3cretC@host.test/x', 'https://host.test/x?sig=s3cretD',
    'Authorization: Bearer s3cretE', 'NPM_TOKEN=s3cretF', 'https://ana:p@s3cretG@host.test/x'].join('\n');
  const r = t.raise({ DEMO_PRINT: print });
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /\[redacted\]/);
  const stopped = t.run('develop', { DEMO_PRINT: print, DEMO_VERSION: '1.6.0', DEMO_MODE: 'write-fails' });
  assert.match(stopped.out, /STOP: changelog:release failed[\s\S]*\[redacted\]/);
  for (const text of [r.out, stopped.out, JSON.stringify(t.ghCalls())]) assert.doesNotMatch(text, /s3cret/);
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) withRepo(`${signal} during a slow command: its children end, also one that ignores SIGTERM; no push, no clone`, {}, async (t) => {
  const before = t.refs();
  const c = spawn(process.execPath, [SCRIPT, 'develop'], { cwd: t.work, env: { ...t.env, DEMO_VERSION: '1.5.0', DEMO_MODE: 'slow' } });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  const closed = new Promise((resolve) => { c.on('close', resolve); });
  const pidFile = t.at('stay.pid');
  for (let i = 0; i < 1200 && !(existsSync(pidFile) && readFileSync(pidFile, 'utf8')); i++) await new Promise((r) => { setTimeout(r, 50); });
  const pid = +readFileSync(pidFile, 'utf8');
  assert.ok(pid > 0, out);
  c.kill(signal);
  assert.equal(await closed, 1, out);
  assert.ok(out.endsWith(`STOP: stopped by ${signal}\nRESULT: stopped\n`), out);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the child that ignores SIGTERM ended');
  assert.deepEqual(t.clonesLeft(), []);
  assert.equal(t.refs(), before);
  assert.deepEqual(t.ghCalls(), []);
});

withRepo('origin as a relative path', { relative: true }, (t) => {
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.deepEqual(prDiff(t, BRANCH), VERSION_DIFF);
});

withRepo('no develop on origin, but team/develop: the PR goes to the default branch', { branch: 'main' }, (t) => {
  t.onOrigin('team/develop', { 'a.txt': 'team\n' });
  const r = t.raise();
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /^base: main$/m);
  assert.equal(argOf(t.ghCalls().at(-1), '--base'), 'main');
});

/** A fake package manager: it logs its arguments, fails an install on request, and runs the demo command. */
const manager = (name) => `#!/usr/bin/env node
const args = process.argv.slice(2);
require('node:fs').appendFileSync(process.env.DEMO_PM_LOG, '${name} ' + args.join(' ') + '\\n');
if (args[0] !== 'run') { if (process.env.DEMO_INSTALL_FAILS) { console.error('lockfile is out of date'); process.exit(1); } process.exit(0); }
process.exit(require('node:child_process').spawnSync('node', ['release.cjs',...args.slice(2)], { stdio: 'inherit' }).status);
`;
for (const [name, lock, install, check] of [
  ['pnpm', 'pnpm-lock.yaml', 'pnpm install --frozen-lockfile --ignore-scripts', 'pnpm run changelog:release --check'],
  ['npm', 'package-lock.json', 'npm ci --ignore-scripts', 'npm run changelog:release -- --check'],
]) {
  withRepo(`${name}: the install runs no lifecycle scripts, and --check arrives`, { files: { [lock]: '{}\n' } }, (t) => {
    t.exe(name, manager(name));
    const env = { DEMO_PM_LOG: t.at('pm.log') };
    const r = t.run('develop', env);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(readFileSync(t.at('pm.log'), 'utf8').trim().split('\n'), [install, check]);
    assert.deepEqual(t.demoCalls(), ['check']);
    assertStop(t, t.raise({ ...env, DEMO_INSTALL_FAILS: '1' }), /failed:\nlockfile is out of date/, t.refs());
  });
}

withRepo('a yarn.lock: stop', { files: { 'yarn.lock': '\n' } }, (t) => {
  assertStop(t, t.raise(), /yarn\.lock: only pnpm and npm are supported/, t.refs());
  assert.deepEqual(t.demoCalls(), []);
});

withRepo('a submodule: the command can read its files', {}, (t) => {
  const sub = t.at('sub');
  t.sh(t.dir, 'init', '--quiet', '-b', 'main', sub);
  t.put(sub, 'openapi.yml', 'v: 1\n');
  t.sh(sub, 'add', '-A');
  t.sh(sub, 'commit', '--quiet', '-m', 'sub init');
  t.sh(t.work, 'submodule', 'add', '--quiet', pathToFileURL(sub).href, 'contracts');
  t.sh(t.work, 'commit', '--quiet', '-m', 'add contracts');
  t.sh(t.work, 'push', '--quiet', 'origin', 'develop');
  const r = t.raise({ DEMO_MODE: 'sub' });
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /submodule: v: 1/);
  assert.deepEqual(prDiff(t, BRANCH), VERSION_DIFF);
});

withRepo('the checkout is on another branch with an edited file: it stays as it is after each result', {}, (t) => {
  t.sh(t.work, 'checkout', '--quiet', '-b', 'feature/login');
  t.put(t.work, 'a.txt', 'my edit\n');
  // run() compares the status, the branch, the refs and HEAD before and after
  assert.match(t.run().out, /RESULT: ready/);
  assert.match(t.raise().out, /RESULT: version-pr/);
  assert.match(t.raise({ DEMO_MODE: 'format' }).out, /RESULT: stopped/);
  assert.equal(readFileSync(path.join(t.work, 'a.txt'), 'utf8'), 'my edit\n');
});
