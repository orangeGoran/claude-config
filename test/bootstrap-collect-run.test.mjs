// Tests for skills/bootstrap-project/scripts/collect-run.mjs: the collector run that writes the
// template updates of a wave into the templates. Each full-run test clones this repo (HEAD) into
// a temp folder with a bare origin, puts a wave file of made-up projects in a temp HOME, and puts
// a fake claude and a fake gh first in PATH, so no test talks to Claude or GitHub. The refusal
// cases call checkCollect() directly against this repo's templates (read only). Of the
// test/bootstrap-project*.test.mjs files, the clone keeps only a stub test/bootstrap-project.test.mjs
// (VERIFY_STUB), so the verify step of a run takes milliseconds: the real files run once in
// npm test, not once more in each run test.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync, appendFileSync, symlinkSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testTmpDir } from './test-tmp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = path.join(ROOT, 'skills/bootstrap-project');
const SCRIPT = path.join(SKILL, 'scripts/collect-run.mjs');
const C = await import(SCRIPT);
const W = await import(path.join(SKILL, 'scripts/waves.mjs'));

const WAVE = 'feedc0de00000001', WAVE_B = 'feedc0de00000002';
const FEATURE_FILE = 'core/README.md';
const FEATURE_LINE = 'A run lock keeps two runs of one plan apart.';

// the fake claude: reads task.json, writes out/<file> and collect.json. FAKE_MODE picks a bad
// output for one test. It logs its argv, its cwd, the files of its folder and the task.
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_DIR, mode = process.env.FAKE_MODE || 'default';
const walk = (d) => fs.readdirSync(d).flatMap((n) => { const p = path.join(d, n); return fs.lstatSync(p).isDirectory() ? walk(p) : [path.relative('.', p)]; });
const names = walk('.');
const task = JSON.parse(fs.readFileSync('task.json', 'utf8'));
const ids = task.updates.flatMap((u) => u.ids);
// FAKE_FILE and FAKE_LINE: another template file and another added line
const rel = process.env.FAKE_FILE || ${JSON.stringify(FEATURE_FILE)};
let out = { features: [{ title: 'A run lock', why: 'two runs of one plan must not mix their files', ids, files: [rel] }], skipped: [], questions: ['Keep the lock timeout at 2 hours?'] };
if (mode === 'skip-all') out = { features: [], skipped: [{ ids, reason: 'the templates already have it' }], questions: [] };
else {
  let text = fs.readFileSync(path.join('templates', rel), 'utf8') + (mode === 'identical' ? '' : '\\n' + (process.env.FAKE_LINE || ${JSON.stringify(FEATURE_LINE)}) + '\\n');
  if (mode === 'break') text += '@@NO_SUCH_NAME@@\\n';
  fs.mkdirSync(path.dirname(path.join('out', rel)), { recursive: true });
  fs.writeFileSync(path.join('out', rel), text);
}
if (mode === 'edit-copy') fs.appendFileSync(path.join('templates', rel), 'edited\\n');
if (process.env.FAKE_TOUCH) fs.writeFileSync(process.env.FAKE_TOUCH, 'touched');
fs.writeFileSync('collect.json', JSON.stringify(out));
fs.appendFileSync(path.join(dir, 'claude.log'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), names, task }) + '\\n');
console.log('DONE ' + out.features.length + ' features');
`;

// the fake gh: logs each call. open.json is the open PR list of the repo; prs.json maps a branch
// to its PRs; a file fail-create-once makes one pr create fail.
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_DIR, a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'gh.log'), a.join(' ') + '\\n');
const has = (f) => fs.existsSync(path.join(dir, f));
if (a[0] === 'repo' && a[1] === 'view') { process.stdout.write('acme-co\\n'); process.exit(0); }
if (a[0] === 'api' && a[1] === '--paginate') { process.stdout.write(has('open.json') ? fs.readFileSync(path.join(dir, 'open.json')) : '[]'); process.exit(0); }
if (a[0] === 'api') {
  const m = /head=[^:]+:(.+)$/.exec(a[1]);
  const all = has('prs.json') ? JSON.parse(fs.readFileSync(path.join(dir, 'prs.json'), 'utf8')) : {};
  process.stdout.write(JSON.stringify((m && all[m[1]]) || [])); process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'create') {
  if (has('fail-create-once')) { fs.unlinkSync(path.join(dir, 'fail-create-once')); process.stderr.write('create failed'); process.exit(1); }
  fs.copyFileSync(a[a.indexOf('--body-file') + 1], path.join(dir, 'created-body.md'));
  process.stdout.write('https://github.com/acme-co/claude-config/pull/77\\n'); process.exit(0);
}
process.exit(0);
`;

const SHOP = '/Users/ana/work/nimbus-shop', WEB = '/Users/ana/work/nimbus-web';
const NAMES = { [SHOP]: ['nimbus-shop', 'Nimbus Shop', 'Nimbus Example Co', 'nimbus-co'], [WEB]: ['nimbus-web', 'Nimbus Web', 'Nimbus Example Co', 'nimbus-co'] };

/** The lines of one upgrade run of a made-up project: a run line and one update line per feature. */
function runLines(hash, { repo = SHOP, run, at, features = [{ feature: 'a run lock' }] }) {
  const base = { v: 1, run, runAt: at, at, templatesHash: hash, repo, project: path.basename(repo), renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
  return [{ ...base, kind: 'run', id: `${run}#0`, of: features.length },
    ...features.map((f, i) => ({ ...base, kind: 'update', id: `${run}#${i + 1}`, names: NAMES[repo] || [],
      path: '.claude/scripts/auto-pipeline.sh', repoPath: '.claude/scripts/auto-pipeline.sh', why: 'every project needs it',
      excerpt: `# lock of nimbus-shop in /Users/ana/work\nlock() { mkdir "$LOCK"; }`, ...f }))];
}
const writeWave = (home, hash, lines) => {
  const dir = path.join(home, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
  mkdirSync(dir, { recursive: true });
  appendFileSync(path.join(dir, `${hash}.jsonl`), lines.map((l) => JSON.stringify(l) + '\n').join(''));
};
const twoProjects = (home, hash = WAVE) => {
  writeWave(home, hash, runLines(hash, { run: 'shop1', at: '2026-11-27T10:00:00.000Z' }));
  writeWave(home, hash, runLines(hash, { repo: WEB, run: 'web1', at: '2026-11-27T11:00:00.000Z', features: [{ feature: 'A  Run lock' }] }));
};

// the stub of test/bootstrap-project.test.mjs in the clone, the only one of the
// test/bootstrap-project*.test.mjs files that the clone keeps: it fails when a template has the
// placeholder that FAKE_MODE=break writes, as the real files fail on an unknown placeholder
const VERIFY_STUB = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
test('stub: no template has the break placeholder', () => {
  const dir = 'skills/bootstrap-project/templates';
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) assert.ok(!fs.readFileSync(p, 'utf8').includes('@@NO_SUCH_NAME@@'), p);
  }
});
`;

// #407: a local-path clone of the live checkout copies the files of its object store one by one.
// That store is shared by the main checkout and every worktree, where runs and chats commit and
// fetch at the same time, so a temp object or pack file that goes away during the walk fails the
// copy ("failed to copy file"). The file therefore makes one private fixture clone with
// --no-local (git's normal transport, a consistent copy that ignores temp files) on the first
// setup() call, and each test clones that fixture, which nothing else writes to. The fixture keeps
// the full history: the run computes a merge base.
let fixture = null;
const FIXTURE_ENV = { ...process.env, GIT_CONFIG_NOSYSTEM: '1' };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete FIXTURE_ENV[k];

/** Returns the path of the private fixture clone of this repo, and makes it on the first call. */
function fixtureRepo() {
  if (fixture) return fixture.repo;
  const dir = testTmpDir('bootstrap-collect-fixture-');
  const repo = path.join(dir, 'claude-config');
  try {
    execFileSync('git', ['clone', '-q', '--no-local', ROOT, repo], { env: { ...FIXTURE_ENV, HOME: dir }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    // a failed clone leaves no fixture, so the next setup() tries the clone again
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    throw e;
  }
  fixture = { dir, repo };
  return repo;
}
after(() => { if (fixture) rmSync(fixture.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

/** Makes a throwaway claude-config clone with a bare origin, a temp HOME with a wave of two projects, and the fakes. */
function setup({ wave = true, extra = {} } = {}) {
  const source = fixtureRepo();
  const dir = testTmpDir('bootstrap-collect-test-');
  const home = path.join(dir, 'home'), bin = path.join(dir, 'bin');
  mkdirSync(home); mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  const env = { ...process.env, HOME: home, PATH: bin + ':' + process.env.PATH, FAKE_DIR: dir,
    GIT_AUTHOR_NAME: 'Ana Example', GIT_COMMITTER_NAME: 'Ana Example',
    GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1' };
  for (const k of ['FAKE_MODE', 'FAKE_TOUCH', 'FAKE_FILE', 'FAKE_LINE']) delete env[k];
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const repo = path.join(dir, 'claude-config'), origin = path.join(dir, 'origin.git');
  g(dir, 'clone', '-q', '--no-hardlinks', source, repo);
  g(repo, 'checkout', '-q', '-B', 'main');
  writeFileSync(path.join(repo, 'test/bootstrap-project.test.mjs'), VERIFY_STUB);
  // the clone keeps only the stub: the other bootstrap-project test files go (HEAD may have none yet)
  const others = readdirSync(path.join(repo, 'test')).filter((n) => /^bootstrap-project-[a-z0-9-]+\.test\.mjs$/.test(n)).map((n) => `test/${n}`);
  if (others.length) g(repo, 'rm', '-q', '--', ...others);
  // extra files (path in the clone -> text) go into the same commit, before the bare origin is made
  for (const [rel, text] of Object.entries(extra)) {
    mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    writeFileSync(path.join(repo, rel), text);
  }
  if (Object.keys(extra).length) g(repo, 'add', '--', ...Object.keys(extra));
  g(repo, 'commit', '-q', '-am', 'test: stub the bootstrap-project tests');
  g(dir, 'clone', '-q', '--bare', '--single-branch', '-b', 'main', repo, origin);
  writeFileSync(path.join(origin, 'hooks', 'pre-receive'), `#!/bin/sh\ncat >> "${path.join(dir, 'pushes.log')}"\n`, { mode: 0o755 });
  g(repo, 'remote', 'set-url', 'origin', origin);
  g(repo, 'fetch', '-q', 'origin');
  if (wave) twoProjects(home);
  // waves.mjs reads HOME at call time: this test process reads the same wave as the script
  process.env.HOME = home;
  return { dir, home, repo, origin, env, g, wtDir: path.join(dir, 'worktrees', 'claude-config') };
}
const ORIG_HOME = process.env.HOME;
const RM = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 };
const done = (t) => {
  process.env.HOME = ORIG_HOME;
  try { const d = status(t).runDir; if (d) rmSync(d, RM); } catch {}
  rmSync(t.dir, RM);
};
const go = (t, args = [], env = {}) => spawnSync(process.execPath, [SCRIPT, t.repo, ...args], { env: { ...t.env, ...env }, encoding: 'utf8' });
const runs = (t) => path.join(t.repo, '.plans/auto-runs');
const status = (t) => JSON.parse(readFileSync(path.join(runs(t), 'bootstrap-collect.json'), 'utf8'));
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
const claudeLog = (t) => read(path.join(t.dir, 'claude.log')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ghLog = (t) => read(path.join(t.dir, 'gh.log'));
const pushes = (t) => read(path.join(t.dir, 'pushes.log')).split('\n').filter(Boolean).length;
const touch = (t, f, text = '') => writeFileSync(path.join(t.dir, f), text);
const hasBranch = (t, b) => t.g(t.repo, 'branch', '--list', b) !== '';
const onOrigin = (t, b) => t.g(t.repo, 'ls-remote', '--heads', 'origin', 'refs/heads/' + b) !== '';
const collectedLines = (t, hash = WAVE) => read(path.join(t.home, '.claude/pipeline-dashboard/bootstrap-waves', `${hash}.jsonl`))
  .split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.kind === 'collected');
const slugOf = (hash, round = 1) => C.collectSlug(hash, round);
const NIMBUS = /nimbus|Nimbus Example Co/i;

test('setup() clones the private fixture, not the live checkout', () => {
  const t = setup({ wave: false });
  try {
    // the oldest HEAD reflog entry is "clone: from <source>"; setup() later points origin at the bare repo
    const first = t.g(t.repo, 'reflog', 'show', '--format=%gs', 'HEAD').split('\n').pop();
    const m = /^clone: from (.+)$/.exec(first);
    assert.ok(m, first);
    assert.equal(realpathSync(m[1]), realpathSync(fixture.repo));
    assert.notEqual(realpathSync(m[1]), realpathSync(ROOT));
  } finally { done(t); }
});

test('the happy path with --no-push commits the template and the changelog entry; a push run then opens the PR and marks the ids collected', () => {
  const t = setup();
  try {
    const slug = slugOf(WAVE), branch = `auto/${slug}`;
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const s = status(t);
    assert.equal(s.state, 'committed');
    assert.equal(s.branch, branch);
    assert.equal(s.round, 1);
    assert.equal(s.ids.length, 2);
    assert.equal(t.g(t.repo, 'rev-list', '--count', `origin/main..${branch}`), '1');
    const files = t.g(t.repo, 'show', '--name-only', '--format=', branch).split('\n').sort();
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    assert.deepEqual(files, [`changelog.d/${day}-${slug}.yaml`, `skills/bootstrap-project/templates/${FEATURE_FILE}`]);
    assert.match(t.g(t.repo, 'show', `${branch}:skills/bootstrap-project/templates/${FEATURE_FILE}`), new RegExp(FEATURE_LINE));
    assert.equal(t.g(t.repo, 'log', '-1', '--format=%s', branch), `feat(bootstrap-project): template updates from upgrade wave ${WAVE}`);
    assert.equal(t.g(t.repo, 'status', '--porcelain'), '', 'the main checkout is clean');
    assert.equal(ghLog(t), '', 'gh is not called with --no-push');
    // the PR body: one feature found in P1 and P2, no project name
    const body = read(path.join(runs(t), `${slug}-pr-body.md`));
    assert.equal(body.split('\n')[0], `<!-- bootstrap-collect ${WAVE} -->`);
    assert.match(body, /\| A run lock \| two runs of one plan must not mix their files \| `core\/README\.md` \| P1, P2 \|/);
    assert.match(body, /- \[ \] Keep the lock timeout at 2 hours\?/);
    assert.match(body, /## TLDR\n\nEvery project gets this template feature at its next upgrade:\n\n- A run lock\n\n\*\*You decide:\*\* 1 question for you below\./, 'the TLDR names the feature');
    assert.match(body, new RegExp(`auto-pipeline\\.sh --cleanup ${slug}`));
    assert.match(body, /## Verify\n\n`node --test` on every `test\/bootstrap-project\*\.test\.mjs` file passes in the worktree/, 'the Verify line names the file set');
    assert.doesNotMatch(body, NIMBUS);
    const entry = t.g(t.repo, 'show', `${branch}:changelog.d/${day}-${slug}.yaml`);
    assert.match(entry, /^kind: changed\naudience: internal\nscope: bootstrap-project\n/);
    assert.doesNotMatch(entry, NIMBUS);
    // the report maps the aliases to the projects
    const report = read(path.join(runs(t), `${slug}.md`));
    assert.match(report, /\| P1 \| `nimbus-shop` \|/);
    assert.match(report, /\| P2 \| `nimbus-web` \|/);
    // the session sees only the run folder, and task.json holds aliases and cleaned text
    const [c] = claudeLog(t);
    assert.match(path.basename(c.cwd), /^bootstrap-collect-run-/);
    assert.match(c.argv[1], /^\/bootstrap-project --collect --unattended .*\/task\.json$/);
    assert.deepEqual([...new Set(c.names.map((n) => n.split('/')[0]))].sort(), ['refs', 'task.json', 'templates']);
    assert.ok(c.names.includes('refs/collect.md') && c.names.includes('refs/lessons.md'));
    assert.equal(c.task.updates.length, 1, 'the exact duplicates are one update');
    assert.deepEqual(c.task.updates[0].projects, ['P1', 'P2']);
    assert.deepEqual(c.task.updates[0].ids, ['shop1#1', 'web1#1']);
    assert.doesNotMatch(JSON.stringify(c.task), NIMBUS);
    assert.match(c.task.updates[0].excerpt, /# lock of <project> in <home>\/work/);

    // the push run: the committed branch is published with the saved body
    const r2 = go(t);
    assert.equal(r2.status, 0, r2.stderr + r2.stdout);
    assert.equal(status(t).state, 'pr');
    assert.equal(status(t).pr.number, 77);
    assert.ok(onOrigin(t, branch));
    assert.ok(ghLog(t).includes(`pr create --draft --base main --head ${branch}`));
    assert.equal(read(path.join(t.dir, 'created-body.md')), body);
    const lines = collectedLines(t);
    assert.equal(lines.length, 1);
    assert.deepEqual(lines[0].ids, ['shop1#1', 'web1#1']);
    assert.deepEqual(lines[0].pr, { number: 77, url: 'https://github.com/acme-co/claude-config/pull/77' });
    assert.equal(lines[0].branch, branch);
    assert.deepEqual(W.pendingWaves(), []);
    // a crash after the collected line: the retry adds no second line and no branch -2
    touch(t, 'open.json', JSON.stringify([{ number: 77, html_url: 'https://github.com/acme-co/claude-config/pull/77', head: { ref: branch } }]));
    assert.equal(go(t).status, 0);
    assert.equal(collectedLines(t).length, 1);
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE, 2)}`));

    // after the merge, a later update is a new round on -2 with only that update
    rmSync(path.join(t.dir, 'open.json'));
    writeWave(t.home, WAVE, runLines(WAVE, { repo: WEB, run: 'web2', at: '2026-11-28T10:00:00.000Z', features: [{ feature: 'a cleanup step' }] }));
    const r3 = go(t, ['--no-push']);
    assert.equal(r3.status, 0, r3.stderr + r3.stdout);
    assert.equal(status(t).branch, `auto/${slugOf(WAVE, 2)}`);
    assert.deepEqual(claudeLog(t)[1].task.updates.map((u) => u.feature), ['a cleanup step']);
    const files2 = t.g(t.repo, 'show', '--name-only', '--format=', `auto/${slugOf(WAVE, 2)}`).split('\n');
    assert.ok(files2.includes(`changelog.d/${day}-${slugOf(WAVE, 2)}.yaml`), 'round 2 has its own entry name');
  } finally { done(t); }
});

test('failedTestNames reads spec and TAP output, once per name, without the summary line', () => {
  const spec = ['✔ ok one (1.2ms)', '✖ the ticket rules are only in the overlay (151.1ms)', 'ℹ fail 1', '✖ failing tests:', '', 'test at x.mjs:1:1', '✖ the ticket rules are only in the overlay (151.1ms)'].join('\n');
  assert.deepEqual(C.failedTestNames(spec), ['the ticket rules are only in the overlay']);
  assert.deepEqual(C.failedTestNames('ok 1 - fine\nnot ok 2 - a run rule is a prefix rule\n'), ['a run rule is a prefix rule']);
  assert.deepEqual(C.failedTestNames('actual: false'), []);
});

test('a failing test/bootstrap-project.test.mjs fails the run at step verify with no commit and no worktree', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    const r = go(t, ['--no-push'], { FAKE_MODE: 'break' });
    assert.equal(r.status, 1);
    const s = status(t);
    assert.equal(s.state, 'failed');
    assert.equal(s.step, 'verify');
    assert.match(s.error, /node --test test\/bootstrap-project\.test\.mjs failed: 1 failed test: stub: no template has the break placeholder/);
    assert.ok(!hasBranch(t, branch));
    assert.ok(!existsSync(path.join(t.wtDir, slugOf(WAVE))));
    assert.equal(collectedLines(t).length, 0, 'the ids stay pending');
  } finally { done(t); }
});

test('bootstrapTestFiles finds every bootstrap-project test file and nothing else', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-files-'));
  try {
    mkdirSync(path.join(dir, 'test'));
    for (const n of ['bootstrap-project.test.mjs', 'bootstrap-project-b.test.mjs', 'bootstrap-project-a.test.mjs', 'bootstrap-project-helpers.mjs',
      'bootstrap-collect-run.test.mjs', 'bootstrap-projects.test.mjs']) writeFileSync(path.join(dir, 'test', n), '');
    assert.deepEqual(C.bootstrapTestFiles(dir), ['test/bootstrap-project-a.test.mjs', 'test/bootstrap-project-b.test.mjs', 'test/bootstrap-project.test.mjs']);
  } finally { rmSync(dir, RM); }
});

test('bootstrapTestFiles throws when there is no bootstrap-project test file', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bootstrap-test-files-'));
  try {
    assert.throws(() => C.bootstrapTestFiles(dir), /no test\/bootstrap-project\*\.test\.mjs file/);
    mkdirSync(path.join(dir, 'test'));
    assert.throws(() => C.bootstrapTestFiles(dir), /no test\/bootstrap-project\*\.test\.mjs file/);
  } finally { rmSync(dir, RM); }
});

test('a failing second bootstrap-project test file fails the run at step verify', () => {
  const zz = `import { test } from 'node:test';
import assert from 'node:assert/strict';
test('stub zz: always fails', () => { assert.fail('stub zz'); });
`;
  const t = setup({ extra: { 'test/bootstrap-project-zz.test.mjs': zz } });
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 1);
    const s = status(t);
    assert.equal(s.state, 'failed');
    assert.equal(s.step, 'verify');
    assert.match(s.error, /node --test test\/bootstrap-project-zz\.test\.mjs test\/bootstrap-project\.test\.mjs failed: 1 failed test: stub zz: always fails/);
    assert.ok(!hasBranch(t, branch));
    assert.ok(!existsSync(path.join(t.wtDir, slugOf(WAVE))));
    assert.equal(collectedLines(t).length, 0, 'the ids stay pending');
  } finally { done(t); }
});

test('a base with no bootstrap-project test file fails the run at step verify', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    // origin/main loses the stub: the worktree of the run has no test/bootstrap-project*.test.mjs file
    t.g(t.repo, 'rm', '-q', '--', 'test/bootstrap-project.test.mjs');
    t.g(t.repo, 'commit', '-q', '-m', 'test: no bootstrap-project test file');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    t.g(t.repo, 'fetch', '-q', 'origin');
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 1);
    const s = status(t);
    assert.equal(s.state, 'failed');
    assert.equal(s.step, 'verify');
    assert.match(s.error, /no test\/bootstrap-project\*\.test\.mjs file in the worktree/);
    assert.ok(!hasBranch(t, branch));
    assert.ok(!existsSync(path.join(t.wtDir, slugOf(WAVE))));
    assert.equal(collectedLines(t).length, 0, 'the ids stay pending');
  } finally { done(t); }
});

test('every update skipped: state same, no commit, no branch, and a collected line with pr null and all ids', () => {
  const t = setup();
  try {
    const r = go(t, ['--no-push'], { FAKE_MODE: 'skip-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE)}`));
    const [l] = collectedLines(t);
    assert.equal(l.pr, null);
    assert.deepEqual(l.ids, ['shop1#1', 'web1#1']);
    assert.match(read(path.join(runs(t), `${slugOf(WAVE)}.md`)), /the templates already have it/);
    // nothing left: the next run has nothing to collect
    assert.equal(go(t, ['--no-push']).status, 0);
    assert.equal(status(t).state, 'same');
    assert.equal(claudeLog(t).length, 1);
  } finally { done(t); }
});

test('a feature whose out/ file equals the template changes nothing: state same, no commit, no PR', () => {
  const t = setup();
  try {
    const r = go(t, ['--no-push'], { FAKE_MODE: 'identical' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE)}`), 'no branch and no commit');
    assert.ok(!existsSync(path.join(runs(t), `${slugOf(WAVE)}-pr-body.md`)), 'no PR body');
    const [l] = collectedLines(t);
    assert.equal(l.pr, null);
    assert.deepEqual(l.ids, ['shop1#1', 'web1#1']);
  } finally { done(t); }
});

test('a session that writes into the worktree, or edits the templates/ copy, fails the run', () => {
  const t = setup();
  try {
    const wt = path.join(t.wtDir, slugOf(WAVE));
    assert.equal(go(t, ['--no-push'], { FAKE_TOUCH: path.join(wt, 'touched.txt') }).status, 1);
    assert.match(status(t).error, /changed the worktree/);
    assert.equal(go(t, ['--no-push'], { FAKE_MODE: 'edit-copy' }).status, 1);
    assert.match(status(t).error, /changed the templates\/ copy/);
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE)}`));
  } finally { done(t); }
});

test('no pending wave gives state same; a wave whose ids are all collected gives state same', () => {
  const t = setup({ wave: false });
  try {
    assert.equal(go(t, ['--no-push']).status, 0);
    assert.equal(status(t).state, 'same');
    twoProjects(t.home);
    W.appendCollected(WAVE, { round: 1, branch: `auto/${slugOf(WAVE)}`, collectId: 'c1', pr: null, ids: ['shop1#1', 'web1#1'] });
    assert.equal(go(t, ['--no-push', '--hash', WAVE]).status, 0);
    assert.equal(status(t).state, 'same');
    assert.deepEqual(claudeLog(t), []);
  } finally { done(t); }
});

test('a crash between gh pr create and the collected line: the retry appends the saved ids and starts no new round', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-collect.json'), JSON.stringify({ state: 'pr', hash: WAVE, branch, round: 1, collectId: 'c1', ids: ['shop1#1', 'web1#1'] }));
    const pr = { number: 77, html_url: 'https://github.com/acme-co/claude-config/pull/77', state: 'open', merged_at: null };
    touch(t, 'prs.json', JSON.stringify({ [branch]: [pr] }));
    touch(t, 'open.json', JSON.stringify([{ ...pr, head: { ref: branch } }]));
    const r = go(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'pr');
    assert.deepEqual(collectedLines(t).map((l) => [l.branch, l.ids]), [[branch, ['shop1#1', 'web1#1']]]);
    assert.ok(!ghLog(t).includes('pr create'));
    assert.deepEqual(claudeLog(t), []);
  } finally { done(t); }
});

test('a crash after pr create of wave A, then a start for wave B: the ids go into A, and the open PR of A stops the run', () => {
  const t = setup();
  try {
    twoProjects(t.home, WAVE_B);
    const branchA = `auto/${slugOf(WAVE)}`;
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-collect.json'), JSON.stringify({ state: 'pr', hash: WAVE, branch: branchA, round: 1, collectId: 'c1', ids: ['shop1#1', 'web1#1'] }));
    const pr = { number: 77, html_url: 'https://github.com/acme-co/claude-config/pull/77', state: 'open', merged_at: null };
    touch(t, 'prs.json', JSON.stringify({ [branchA]: [pr] }));
    touch(t, 'open.json', JSON.stringify([{ ...pr, head: { ref: branchA } }]));
    assert.equal(go(t, ['--hash', WAVE_B]).status, 0);
    assert.equal(collectedLines(t, WAVE).length, 1);
    assert.equal(collectedLines(t, WAVE_B).length, 0);
    // the next start for B: the open collector PR of A stops it
    assert.equal(go(t, ['--hash', WAVE_B]).status, 0);
    const s = status(t);
    assert.equal(s.state, 'pr');
    assert.equal(s.hash, WAVE);
    assert.equal(s.branch, branchA);
    assert.match(s.error, /collector PR #77 is open: merge or close it first/);
    // the stopped run took up no branch: the report of the run that resumed A stays as it was
    const reportA = read(path.join(runs(t), `${slugOf(WAVE)}.md`));
    assert.match(reportA, /- \*\*Result\*\*: draft PR \[#77\]/);
    assert.doesNotMatch(reportA, /merge or close it first/);
    assert.deepEqual(claudeLog(t), []);
    assert.equal(collectedLines(t, WAVE).length, 1);
  } finally { done(t); }
});

test('an open PR for the new branch: state pr with no new commit', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    touch(t, 'prs.json', JSON.stringify({ [branch]: [{ number: 78, html_url: 'https://github.com/acme-co/claude-config/pull/78', state: 'open', merged_at: null }] }));
    assert.equal(go(t).status, 0);
    assert.equal(status(t).state, 'pr');
    assert.equal(status(t).pr.number, 78);
    assert.ok(!hasBranch(t, branch));
    assert.deepEqual(claudeLog(t), []);
  } finally { done(t); }
});

test('a failed --base changelog check stops the push; a retry runs the check again and does not push', () => {
  const t = setup();
  try {
    const slug = slugOf(WAVE), branch = `auto/${slug}`, wt = path.join(t.wtDir, slug);
    assert.equal(go(t, ['--no-push']).status, 0);
    writeFileSync(path.join(wt, 'changelog.d', '20261130-bad-entry.yaml'), 'kind: nope\n');
    t.g(wt, 'add', 'changelog.d/20261130-bad-entry.yaml');
    t.g(wt, 'commit', '-q', '-m', 'a bad entry');
    const before = pushes(t);
    assert.equal(go(t).status, 1);
    assert.equal(status(t).step, 'push');
    assert.match(status(t).error, /changelog check --base origin\/main failed/);
    assert.equal(pushes(t), before);
    assert.equal(go(t).status, 1);
    assert.match(status(t).error, /changelog check --base origin\/main failed/);
    assert.equal(pushes(t), before, 'the retry does not push either');
    assert.ok(!onOrigin(t, branch));
  } finally { done(t); }
});

test('a retry after a failed pr create does not push again and opens the PR with the saved body', () => {
  const t = setup();
  try {
    const slug = slugOf(WAVE);
    touch(t, 'fail-create-once');
    assert.equal(go(t).status, 1);
    assert.equal(status(t).step, 'pr');
    assert.equal(collectedLines(t).length, 0);
    const before = pushes(t);
    const r = go(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(pushes(t), before, 'no second push');
    assert.equal(status(t).state, 'pr');
    assert.equal(read(path.join(t.dir, 'created-body.md')), read(path.join(runs(t), `${slug}-pr-body.md`)));
    assert.equal(collectedLines(t).length, 1);
  } finally { done(t); }
});

test('a held lock stops the run with exit 1 and no status write; a base that starts with "-" is refused before git runs', () => {
  const t = setup();
  try {
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-collect.lock'), '1\n');
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /already live/);
    assert.ok(!existsSync(path.join(runs(t), 'bootstrap-collect.json')));
    rmSync(path.join(runs(t), 'bootstrap-collect.lock'));
    const f = path.join(t.repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(f, 'utf8'));
    p.git.base = '--upload-pack=touch-pwned';
    writeFileSync(f, JSON.stringify(p));
    assert.equal(go(t, ['--no-push']).status, 1);
    assert.match(status(t).error, /is not a branch name/);
    assert.ok(!existsSync(path.join(t.repo, 'touch-pwned')));
  } finally { done(t); }
});

const writeStatusFile = (t, s) => { mkdirSync(runs(t), { recursive: true }); writeFileSync(path.join(runs(t), 'bootstrap-collect.json'), JSON.stringify(s)); };

test('the branch of the last run has a merged PR: the retry records its ids and starts no new round', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    writeStatusFile(t, { state: 'pr', hash: WAVE, branch, round: 1, collectId: 'c1', ids: ['shop1#1', 'web1#1'] });
    touch(t, 'prs.json', JSON.stringify({ [branch]: [{ number: 77, html_url: 'https://github.com/acme-co/claude-config/pull/77', state: 'closed', merged_at: '2026-11-29T10:00:00Z' }] }));
    const r = go(t);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(collectedLines(t).map((l) => [l.branch, l.ids, l.pr && l.pr.number]), [[branch, ['shop1#1', 'web1#1'], 77]]);
    assert.equal(status(t).state, 'same', 'nothing is left to collect');
    assert.deepEqual(claudeLog(t), []);
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE, 2)}`));
  } finally { done(t); }
});

test('the branch of the last run has no commit: it is dropped, its ids stay pending, and the run collects them', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    writeStatusFile(t, { state: 'failed', step: 'claude', hash: WAVE, branch, round: 1, collectId: 'c1', ids: ['shop1#1', 'web1#1'] });
    const r = go(t, ['--no-push'], { FAKE_MODE: 'skip-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(claudeLog(t).length, 1, 'the ids were still pending: the session got them');
    assert.deepEqual(claudeLog(t)[0].task.updates[0].ids, ['shop1#1', 'web1#1']);
    assert.equal(collectedLines(t).length, 1);
    assert.notEqual(status(t).collectId, 'c1', 'a new collector run id');
  } finally { done(t); }
});

test('a collector branch with commits that the run status does not name stops the run', () => {
  const t = setup();
  try {
    const branch = `auto/${slugOf(WAVE)}`;
    t.g(t.repo, 'checkout', '-q', '-b', branch);
    t.g(t.repo, 'commit', '-q', '--allow-empty', '-m', 'work from somewhere else');
    t.g(t.repo, 'checkout', '-q', 'main');
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 1);
    assert.match(status(t).error, /has commits but the run status does not name it/);
    assert.deepEqual(claudeLog(t), []);
    assert.equal(t.g(t.repo, 'log', '-1', '--format=%s', branch), 'work from somewhere else', 'the branch is not touched');
  } finally { done(t); }
});

test('an open collector PR from a fork does not stop the run', () => {
  const t = setup();
  try {
    touch(t, 'open.json', JSON.stringify([{ number: 90, html_url: 'https://github.com/acme-co/claude-config/pull/90',
      head: { ref: `auto/${slugOf(WAVE_B)}`, repo: { full_name: 'someone-else/claude-config' } }, base: { repo: { full_name: 'acme-co/claude-config' } } }]));
    const r = go(t, [], { FAKE_MODE: 'skip-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    assert.equal(claudeLog(t).length, 1, 'the run went on');
  } finally { done(t); }
});

test('an existing changelog entry of the slug is never overwritten', () => {
  const t = setup();
  try {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rel = `changelog.d/${day}-${slugOf(WAVE)}.yaml`;
    const text = 'kind: changed\naudience: internal\nscope: bootstrap-project\nsummary: |\n  An earlier entry.\ninternal: |\n  An earlier entry.\n';
    writeFileSync(path.join(t.repo, rel), text);
    t.g(t.repo, 'add', rel);
    t.g(t.repo, 'commit', '-q', '-m', 'an earlier entry');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    const r = go(t, ['--no-push']);
    assert.equal(r.status, 1);
    assert.match(status(t).error, /exists: the run does not overwrite a changelog entry/);
    assert.equal(readFileSync(path.join(t.repo, rel), 'utf8'), text);
    assert.ok(!hasBranch(t, `auto/${slugOf(WAVE)}`));
  } finally { done(t); }
});

test('a changed executable template keeps its file mode in the commit', () => {
  const t = setup();
  try {
    const file = 'core/dot-claude/scripts/auto-pipeline.sh';
    const r = go(t, ['--no-push'], { FAKE_FILE: file, FAKE_LINE: '# A run lock keeps two runs of one plan apart.' });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const tree = t.g(t.repo, 'ls-tree', `auto/${slugOf(WAVE)}`, '--', `skills/bootstrap-project/templates/${file}`);
    assert.match(tree, /^100755 /);
    assert.match(t.g(t.repo, 'show', `auto/${slugOf(WAVE)}:skills/bootstrap-project/templates/${file}`), /# A run lock keeps two runs of one plan apart\.$/);
  } finally { done(t); }
});

test('a closed round with ids set to [] makes the ids pending again in the next round; a feature found again after a close is pending', () => {
  const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-collect-waves-')));
  const keep = process.env.HOME;
  process.env.HOME = home;
  try {
    twoProjects(home);
    W.appendCollected(WAVE, { round: 1, branch: `auto/${slugOf(WAVE)}`, collectId: 'c1', pr: { number: 7, url: 'https://github.test/7' }, ids: ['shop1#1', 'web1#1'] });
    assert.deepEqual(W.pendingWaves(), [], 'the ids of a closed PR count as collected');
    writeWave(home, WAVE, runLines(WAVE, { repo: WEB, run: 'web2', at: '2026-11-29T10:00:00.000Z' }));
    assert.deepEqual(W.pendingWaves().map((w) => [w.hash, w.updates, w.round]), [[WAVE, 1, 2]], 'found again: pending in round 2');
    // the owner takes the ids back: the line keeps its round
    const file = W.waveFile(WAVE);
    writeFileSync(file, readFileSync(file, 'utf8').replace('"ids":["shop1#1","web1#1"]', '"ids":[]'));
    assert.deepEqual(W.pendingWaves().map((w) => [w.updates, w.round]), [[2, 2]]);
  } finally { process.env.HOME = keep; rmSync(home, RM); }
});

// --- checkCollect() and the generic check, against this repo's templates (read only)

const WAVE_OBJ = { updates: [{ names: NAMES[SHOP] }, { names: NAMES[WEB] }, { names: ['ab', 'Default', 'Personal'] }] };
const TASK = { hash: WAVE, updates: [{ ids: ['a#1', 'b#1'], projects: ['P1', 'P2'] }, { ids: ['a#2'], projects: ['P1'] }] };
const README = readFileSync(path.join(SKILL, 'templates', FEATURE_FILE), 'utf8');

/** Makes a run folder with out/ files and collect.json, and gives the error of checkCollect(), or null. */
function refused({ collect, out = { [FEATURE_FILE]: README + '\n' + FEATURE_LINE + '\n' }, prep } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-collect-check-')));
  try {
    for (const [rel, text] of Object.entries(out)) {
      mkdirSync(path.dirname(path.join(dir, 'out', rel)), { recursive: true });
      writeFileSync(path.join(dir, 'out', rel), text);
    }
    if (prep) prep(dir);
    const d = collect || { features: [{ title: 'A run lock', why: 'every project needs it', ids: ['a#1', 'b#1'], files: Object.keys(out) }], skipped: [{ ids: ['a#2'], reason: 'one project only' }], questions: [] };
    writeFileSync(path.join(dir, 'collect.json'), JSON.stringify(d));
    try { C.checkCollect(dir, TASK, WAVE_OBJ, ROOT); return null; } catch (e) { return e.message; }
  } finally { rmSync(dir, RM); }
}
const feat = (over = {}) => ({ title: 'A run lock', why: 'every project needs it', ids: ['a#1', 'b#1'], files: [FEATURE_FILE], ...over });
const skip = (over = {}) => ({ ids: ['a#2'], reason: 'one project only', ...over });

test('checkCollect passes good output and ordinary prose', () => {
  assert.equal(refused(), null);
  assert.equal(refused({ out: { [FEATURE_FILE]: README + '\nA token that stays valid, and a cache key.\nUse a personal access token.\n' } }), null);
  assert.equal(refused({ out: { [FEATURE_FILE]: README + '\nThe Default group, and Personal settings.\n' } }), null, 'Default and Personal are left out');
});

test('checkCollect refuses bad id lists and bad file lists', () => {
  assert.match(refused({ collect: { features: [feat({ ids: ['a#1'] })], skipped: [skip()], questions: [] } }), /does not name the ids b#1/);
  assert.match(refused({ collect: { features: [feat()], skipped: [skip({ ids: ['a#2', 'a#1'] })], questions: [] } }), /twice/);
  assert.match(refused({ collect: { features: [feat()], skipped: [skip({ ids: ['a#2', 'z#9'] })], questions: [] } }), /unknown id z#9/);
  assert.match(refused({ out: { [FEATURE_FILE]: README, 'core/extra.md': 'x\n' }, collect: { features: [feat()], skipped: [skip()], questions: [] } }), /no feature names: core\/extra\.md/);
  assert.match(refused({ out: {}, collect: { features: [feat()], skipped: [skip()], questions: [] } }), /not in out\/: core\/README\.md/);
  assert.match(refused({ out: {}, collect: { features: [feat({ files: ['core/../../x.md'] })], skipped: [skip()], questions: [] } }), /not under core\//);
  assert.match(refused({ out: {}, collect: { features: [feat({ files: ['docs/x.md'] })], skipped: [skip()], questions: [] } }), /not under core\//);
  assert.match(refused({ out: {}, collect: { features: [feat({ files: ['modules/no-such/x.md'] })], skipped: [skip()], questions: [] } }), /not under core\//);
  assert.match(refused({ out: {}, collect: { features: [feat()], skipped: [skip()], questions: [] }, prep: (d) => { mkdirSync(path.join(d, 'out', 'core'), { recursive: true }); symlinkSync('/etc/hosts', path.join(d, 'out', FEATURE_FILE)); } }), /is a symlink/);
});

test('checkCollect refuses project names, emails, home paths, secrets and markers in every public channel', () => {
  const add = (line) => refused({ out: { [FEATURE_FILE]: README + '\n' + line + '\n' } });
  assert.match(refused({ out: { 'core/nimbus-web.md': 'x\n' }, collect: { features: [feat({ files: ['core/nimbus-web.md'] })], skipped: [skip()], questions: [] } }), /the path out\/core\/nimbus-web\.md is not generic/);
  assert.match(add('Run the nimbus-web lint first.'), /project name "nimbus-web"/);
  assert.match(add('Made for Nimbus Example Co.'), /project name "Nimbus Example Co"/);
  assert.match(add('Mail ana@example.test.'), /an email address/);
  assert.match(add('Logs go to /Users/ana/logs.'), /a home path/);
  assert.match(add('token = sk-test-000000000000'), /a secret/);
  assert.match(add('Ask <project> first.'), /redaction marker <project>/);
  // a marker that the same template already uses as placeholder text passes in an edited line; another marker does not
  const SHIP = 'core/dot-claude/skills/skill-5-ship/SKILL.md';
  const ship = readFileSync(path.join(SKILL, 'templates', SHIP), 'utf8');
  assert.ok(ship.includes('<id>'), 'the ship template uses <id> as placeholder text');
  const shipBase = { features: [feat({ files: [SHIP] })], skipped: [skip()], questions: [] };
  assert.equal(refused({ out: { [SHIP]: ship + '\nRead the reply back: `gh api repos/<owner>/<repo>/issues/comments/<id>`.\n' }, collect: shipBase }), null);
  assert.match(refused({ out: { [SHIP]: ship + '\nAsk <redacted> first.\n' }, collect: shipBase }), /redaction marker <redacted>/);
  // a line moved from another template file counts as added
  const agents = readFileSync(path.join(SKILL, 'templates/core/AGENTS.md.tmpl'), 'utf8').split('\n')[0];
  assert.equal(add(agents), null, 'a moved generic line passes');
  assert.match(add(`${agents} (nimbus-web)`), /nimbus-web/);
  // a marker counts as placeholder text only in a file that already uses it: a line with <id> moved
  // from the skill-6-finish template into core/README.md is refused, the same edit inside skill-6-finish passes
  const finRel = 'modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md';
  const finText = readFileSync(path.join(SKILL, 'templates', finRel), 'utf8');
  const idLine = finText.split('\n').find((l) => l.includes('`comment posting: <id> <repo>#<n>`'));
  assert.ok(idLine, 'the skill-6-finish template has a line with <id>');
  assert.match(add(idLine), /redaction marker <id>/);
  const finOut = { [finRel]: finText.replace(idLine, idLine.replace('post, then write', 'post once, then write')) };
  assert.notEqual(finOut[finRel], finText, 'the edit changed the line');
  assert.equal(refused({ out: finOut, collect: { features: [feat({ files: [finRel] })], skipped: [skip()], questions: [] } }), null);
  // the removed pr-feedback module cannot come back through a template update (D8)
  const prRel = 'modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md';
  assert.match(refused({ out: { [prRel]: 'x\n' }, collect: { features: [feat({ files: [prRel] })], skipped: [skip()], questions: [] } }), /not under core\//);
  const base = { features: [feat()], skipped: [skip()], questions: [] };
  assert.match(refused({ collect: { ...base, features: [feat({ title: 'A lock from nimbus-web' })] } }), /title of feature 1/);
  assert.match(refused({ collect: { ...base, features: [feat({ why: 'nimbus-web needs it' })] } }), /why of feature 1/);
  assert.match(refused({ collect: { ...base, skipped: [skip({ reason: 'only nimbus-web' })] } }), /reason of skipped entry 1/);
  assert.match(refused({ collect: { ...base, questions: ['Ask nimbus-web?'] } }), /question 1/);
});

test('privateNames leaves out short names, the contract default and the values of the own answers', () => {
  const own = JSON.parse(readFileSync(path.join(ROOT, '.claude/bootstrap.json'), 'utf8'));
  const { names, leftOut } = C.privateNameInfo(WAVE_OBJ, own);
  assert.ok(names.includes('nimbus-shop') && names.includes('Nimbus Example Co'));
  assert.deepEqual(leftOut.map((x) => x.name).sort(), ['Default', 'Personal', 'ab']);
  assert.deepEqual(C.privateHits('a token that stays valid', names), []);
  assert.deepEqual(C.privateHits('pin @openai/codex@0.98.1 or pkg@1.2.3', names), [], 'a version pin is no email');
  assert.deepEqual(C.privateHits('mail ana@example.test', names), ['an email address']);
  assert.deepEqual(C.privateHits('NIMBUS-SHOP', names), ['the project name "nimbus-shop"']);
  assert.deepEqual(C.privateHits('nimbus-shopping', names), [], 'whole names only');
});

test('buildTask keeps "personal access token" when Personal is left out, and replaces the names and home paths', () => {
  const pending = [{ id: 'a#1', repo: SHOP, at: '1', path: 'x', repoPath: 'x', feature: 'use a personal access token, as nimbus-shop does', why: 'w', excerpt: '/home/ana/x' }];
  const task = C.buildTask(WAVE, pending, ['nimbus-shop']);
  assert.equal(task.updates[0].feature, 'use a personal access token, as <project> does');
  assert.equal(task.updates[0].excerpt, '<home>/x');
  assert.deepEqual(task.updates[0].projects, ['P1']);
  assert.equal(JSON.stringify(task).includes(SHOP), false);
});
