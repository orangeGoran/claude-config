#!/usr/bin/env node
// suite-mark.selftest.mjs — tests of suite-mark.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/suite-mark.selftest.mjs
//
// Every fixture is made up (project acme-web, author Ana Example <ana@example.test>). Each test
// makes a new temp git repo with a main branch, a work branch and the report
// .plans/auto-runs/20261201-090000-demo.md.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync, symlinkSync, unlinkSync, renameSync, realpathSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { entryOf, versionlessText, markPath, pendingPath, coveredPaths, e2ePathsOf, unitPathsOf, unitTestFilesOf, generatedSubmodulesOf, nameKey, isUnitTestPath, normalizeFailed, importGraph, testsOf, testSupportFiles, flakyFiles } from './suite-mark.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'suite-mark.mjs');
const REPORT = '.plans/auto-runs/20261201-090000-demo.md';
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const PKG = JSON.stringify({ name: 'acme-web', version: '1.0.0' }, null, 2) + '\n';

const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Makes a temp repo: main with the base files and extra, then the branch work with one edit. */
function repo(extra = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-test-'));
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  git(dir, 'init', '-q', '-b', 'main');
  const files = { 'src/app.js': 'export const app = 1;\n', 'src/app.test.js': 'test("app", () => {});\n', 'src/other.js': 'export const other = 1;\n',
    'package.json': PKG, '.gitignore': '*.log\n', ...extra };
  for (const [f, text] of Object.entries(files)) put(f, text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  put('src/app.js', 'export const app = 2;\n');
  put(REPORT, '# Auto-pipeline run: demo\n');
  return { dir, put, file: (f) => path.join(dir, f), mark: () => markPath(path.join(dir, REPORT), 'full') };
}

const run = (r, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.dir, encoding: 'utf8' });
const start = (r, ...extra) => run(r, 'start', 'full', '--report', REPORT, '--base', 'main', ...extra);
const record = (r) => run(r, 'record', 'full', '--report', REPORT);
const check = (r, suite = 'full') => run(r, 'check', suite, '--report', REPORT);
const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });

/** start + record, both must pass. */
function green(r, ...extra) {
  const s = start(r, ...extra);
  assert.equal(s.status, 0, s.stderr);
  const rec = record(r);
  assert.equal(rec.status, 0, rec.stdout + rec.stderr);
}

function expect(res, code, re) {
  assert.equal(res.status, code, `exit ${res.status}\n${res.stdout}${res.stderr}`);
  if (re) assert.match(res.stdout + res.stderr, re);
}

test('start, record, then check with no change: exit 0, unchanged since, and the mark name', () => {
  const r = repo();
  try {
    green(r);
    expect(check(r), 0, /^unchanged since \d\d:\d\d \(\d{4}-\d\d-\d\dT[\d:.]+Z, 1 files\)$/m);
    assert.ok(existsSync(r.file('.plans/auto-runs/20261201-090000-demo-suite-full.json')));
  } finally { cleanup(r); }
});

test('an edit after record: exit 1 and the path', () => {
  const r = repo();
  try {
    green(r);
    r.put('src/app.js', 'export const app = 3;\n');
    expect(check(r), 1, /^changed: src\/app\.js$/m);
  } finally { cleanup(r); }
});

test('a counted file that changed during the run: record exits 2 and leaves no mark and no pending mark', () => {
  const r = repo();
  try {
    expect(start(r), 0);
    r.put('src/app.test.js', 'test("app changed", () => {});\n');
    expect(record(r), 2, /not recorded: the suite changed src\/app\.test\.js/);
    assert.ok(!existsSync(r.mark()));
    assert.ok(!existsSync(r.mark().replace(/\.json$/, '.pending.json')));
    expect(start(r), 0);
    r.put('report.html', '<p>made-up report</p>\n');
    expect(record(r), 2, /report\.html/);
    assert.ok(!existsSync(r.mark()));
  } finally { cleanup(r); }
});

test('record with no pending mark exits 2; a pending mark is used once', () => {
  const r = repo();
  try {
    expect(record(r), 2, /no pending mark/);
    expect(start(r), 0);
    expect(record(r), 0);
    expect(record(r), 2, /no pending mark/);
    assert.ok(!existsSync(r.mark()), 'a failed record leaves no mark');
  } finally { cleanup(r); }
});

test('a pending mark has no recordedAt and record accepts it; a mark without recordedAt fails check', () => {
  const r = repo();
  try {
    expect(start(r), 0);
    const pending = JSON.parse(readFileSync(r.mark().replace(/\.json$/, '.pending.json'), 'utf8'));
    assert.equal(pending.recordedAt, undefined);
    expect(record(r), 0);
    const m = JSON.parse(readFileSync(r.mark(), 'utf8'));
    delete m.recordedAt;
    writeFileSync(r.mark(), JSON.stringify(m));
    expect(check(r), 2, /no mark: .*recordedAt/);
  } finally { cleanup(r); }
});

test('an untracked nested git repository is 160000:unregistered and always counts as changed', () => {
  const r = repo();
  try {
    green(r);
    const tool = r.file('vendor/tool');
    mkdirSync(tool, { recursive: true });
    git(tool, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(tool, 'tool.js'), 'export const tool = 1;\n');
    git(tool, 'add', '-A');
    git(tool, 'commit', '-q', '-m', 'tool');
    const base = git(r.dir, 'rev-parse', 'main').trim();
    assert.equal(entryOf(r.dir, 'vendor/tool/', null, base), '160000:unregistered');
    expect(check(r), 1, /vendor\/tool/);
    expect(check(r), 1, /vendor\/tool/);
  } finally { cleanup(r); }
});

test('a bad suite name exits 2 with the usage', () => {
  const r = repo();
  try {
    for (const s of ['full-e2e', 'Full!']) expect(run(r, 'check', s, '--report', REPORT), 2, /usage:/);
    expect(run(r, 'start', 'full', '--report', REPORT), 2, /usage:/);
    expect(run(r, 'check', 'full'), 2, /usage:/);
    // a bad start call (no --base) leaves no mark of its suite
    green(r);
    assert.ok(existsSync(r.mark()));
    expect(run(r, 'start', 'full', '--report', REPORT), 2, /usage:/);
    assert.ok(!existsSync(r.mark()));
    expect(check(r), 2, /no mark/);
  } finally { cleanup(r); }
});

test('a new untracked file counts; a file that .gitignore names does not', () => {
  const r = repo();
  try {
    green(r);
    r.put('debug.log', 'made-up log\n');
    expect(check(r), 0);
    r.put('src/new.js', 'export const n = 1;\n');
    expect(check(r), 1, /^changed: src\/new\.js$/m);
  } finally { cleanup(r); }
});

test('a deleted recorded file counts', () => {
  const r = repo();
  try {
    green(r);
    unlinkSync(r.file('src/app.js'));
    expect(check(r), 1, /src\/app\.js/);
  } finally { cleanup(r); }
});

test('the commit of the recorded work keeps the mark: exit 0', () => {
  const r = repo();
  try {
    green(r);
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    expect(check(r), 0, /unchanged since/);
  } finally { cleanup(r); }
});

test('edits under .plans/ and changelog.d/ do not count', () => {
  const r = repo();
  try {
    green(r);
    r.put('.plans/done/20261201-090000-demo.md', '# Plan\n');
    r.put('changelog.d/20261201-demo.yaml', 'summary: made up\n');
    expect(check(r), 0);
  } finally { cleanup(r); }
});

test('the version file: a version-only raise does not count, a dependency does; also for Cargo.toml', () => {
  const r = repo();
  try {
    green(r, '--version-file', 'package.json');
    r.put('package.json', PKG.replace('1.0.0', '1.1.0'));
    expect(check(r), 0);
    r.put('package.json', JSON.stringify({ name: 'acme-web', version: '1.1.0', dependencies: { lodash: '1.0.0' } }, null, 2) + '\n');
    expect(check(r), 1, /package\.json/);
  } finally { cleanup(r); }
  const cargo = '[package]\nname = "acme-web"\nversion = "1.0.0"\n';
  const c = repo({ 'Cargo.toml': cargo });
  try {
    green(c, '--version-file', 'Cargo.toml');
    c.put('Cargo.toml', cargo.replace('1.0.0', '1.0.1'));
    expect(check(c), 0);
  } finally { cleanup(c); }
});

test('a merge that brings a base commit: exit 1 and the new path', () => {
  const r = repo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    green(r);
    git(r.dir, 'checkout', '-q', 'main');
    r.put('src/lib.js', 'export const lib = 1;\n');
    git(r.dir, 'add', 'src/lib.js');
    git(r.dir, 'commit', '-q', '-m', 'lib');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    expect(check(r), 1, /^changed: src\/lib\.js$/m);
  } finally { cleanup(r); }
});

test('an unchanged file edited and put back: exit 0', () => {
  const r = repo();
  try {
    green(r);
    const old = readFileSync(r.file('src/other.js'), 'utf8');
    r.put('src/other.js', 'export const other = 2;\n');
    expect(check(r), 1, /src\/other\.js/);
    r.put('src/other.js', old);
    expect(check(r), 0);
  } finally { cleanup(r); }
});

test('a rename lists both paths', () => {
  const r = repo();
  try {
    green(r);
    renameSync(r.file('src/app.js'), r.file('src/main.js'));
    expect(check(r), 1, /^changed: src\/app\.js, src\/main\.js$/m);
  } finally { cleanup(r); }
  // a committed rename of a file the mark does not hold: git rename detection must not hide the old path
  const c = repo();
  try {
    green(c);
    git(c.dir, 'mv', 'src/other.js', 'src/moved.js');
    git(c.dir, 'commit', '-q', '-m', 'move');
    expect(check(c), 1, /^changed: src\/moved\.js, src\/other\.js$/m);
  } finally { cleanup(c); }
});

test('check and record take no --base or --version-file; more than 20 changed paths end with "… and <n> more"', () => {
  const r = repo();
  try {
    expect(run(r, 'check', 'full', '--report', REPORT, '--base', 'main'), 2, /usage:/);
    expect(run(r, 'record', 'full', '--report', REPORT, '--version-file', 'package.json'), 2, /usage:/);
    green(r);
    for (let i = 0; i < 21; i++) r.put(`src/many/f${String(i).padStart(2, '0')}.js`, `export const f = ${i};\n`);
    const res = check(r);
    expect(res, 1, /, … and 1 more$/m);
    assert.ok(res.stdout.includes('src/many/f19.js') && !res.stdout.includes('src/many/f20.js'), res.stdout);
  } finally { cleanup(r); }
});

test('chmod +x counts (mode 100755)', () => {
  const r = repo();
  try {
    green(r);
    chmodSync(r.file('src/app.js'), 0o755);
    expect(check(r), 1, /src\/app\.js/);
  } finally { cleanup(r); }
});

test('a symlink pointed at another file counts', () => {
  const r = repo();
  try {
    symlinkSync('app.js', r.file('src/link.js'));
    green(r);
    assert.match(JSON.parse(readFileSync(r.mark(), 'utf8')).files['src/link.js'], /^120000:[0-9a-f]{40}$/);
    unlinkSync(r.file('src/link.js'));
    symlinkSync('app.test.js', r.file('src/link.js'));
    expect(check(r), 1, /src\/link\.js/);
  } finally { cleanup(r); }
});

test('names with a space and with a newline are kept and listed', () => {
  const r = repo();
  try {
    const nl = 'src/new\nline.js';
    r.put('src/a b.js', 'export const ab = 1;\n');
    r.put(nl, 'export const nl = 1;\n');
    green(r);
    expect(check(r), 0);
    r.put('src/a b.js', 'export const ab = 2;\n');
    r.put(nl, 'export const nl = 2;\n');
    const res = check(r);
    expect(res, 1);
    assert.ok(res.stdout.includes('src/a b.js'), res.stdout);
    assert.ok(res.stdout.includes(JSON.stringify(nl)), res.stdout);
  } finally { cleanup(r); }
});

test('no mark, v 2, another suite or bad JSON: exit 2', () => {
  const r = repo();
  try {
    expect(check(r), 2, /no mark: .*missing/);
    green(r);
    const good = readFileSync(r.mark(), 'utf8');
    writeFileSync(r.mark(), JSON.stringify({ ...JSON.parse(good), v: 2 }));
    expect(check(r), 2, /no mark:/);
    writeFileSync(r.mark(), JSON.stringify({ ...JSON.parse(good), suite: 'e2e' }));
    expect(check(r), 2, /no mark:/);
    writeFileSync(r.mark(), '{ not json');
    expect(check(r), 2, /bad JSON/);
  } finally { cleanup(r); }
});

test('a failed start never leaves an old mark', () => {
  const r = repo();
  try {
    green(r);
    assert.ok(existsSync(r.mark()));
    expect(run(r, 'start', 'full', '--report', REPORT, '--base', 'no-such-branch'), 2);
    assert.ok(!existsSync(r.mark()));
    expect(check(r), 2);
  } finally { cleanup(r); }
});

test('a mark with a bad base or bad files: exit 2', () => {
  const r = repo();
  try {
    green(r);
    const good = JSON.parse(readFileSync(r.mark(), 'utf8'));
    for (const bad of [{ base: 'x' }, { files: [] }, { files: { 'src/app.js': 3 } }, { versionFile: 7 }]) {
      writeFileSync(r.mark(), JSON.stringify({ ...good, ...bad }));
      expect(check(r), 2, /no mark:/);
    }
  } finally { cleanup(r); }
});

test('package.json: a new format, spaces around the key with a raise, or a nested version all count', () => {
  const r = repo();
  try {
    green(r, '--version-file', 'package.json');
    r.put('package.json', JSON.stringify({ name: 'acme-web', version: '1.0.0' }, null, 4) + '\n');
    expect(check(r), 1, /package\.json/);
    r.put('package.json', PKG.replace('"version": "1.0.0"', '"version" :  "1.2.0"'));
    expect(check(r), 1, /package\.json/);
  } finally { cleanup(r); }
  const nested = JSON.stringify({ name: 'acme-web', version: '1.0.0', engines: { version: '18.0.0' } }, null, 2) + '\n';
  const n = repo({ 'package.json': nested });
  try {
    green(n, '--version-file', 'package.json');
    n.put('package.json', nested.replace('18.0.0', '20.0.0'));
    expect(check(n), 1, /package\.json/);
    // a nested key with the same value before the top-level one is never the one masked
    const tricky = Buffer.from('{ "config": { "version": "1.0.0" }, "version": "1.0.0" }');
    assert.deepEqual(versionlessText('package.json', tricky), tricky);
    assert.equal(versionlessText('package.json', Buffer.from('{ "version": "1.0.0" }')).toString(), '{ "version": "<version>" }');
  } finally { cleanup(n); }
});

test('Cargo.toml: only the package version is masked, also with a trailing comment', () => {
  const cargo = '[package]\nname = "acme-web"\nversion = "1.0.0" # the release\n\n[dependencies.serde]\nversion = "2.0.0"\n';
  const r = repo({ 'Cargo.toml': cargo });
  try {
    green(r, '--version-file', 'Cargo.toml');
    r.put('Cargo.toml', cargo.replace('"1.0.0"', '"1.1.0"'));
    expect(check(r), 0);
    r.put('Cargo.toml', cargo.replace('"2.0.0"', '"2.1.0"'));
    expect(check(r), 1, /Cargo\.toml/);
    assert.equal(versionlessText('Cargo.toml', Buffer.from(cargo)).toString(), cargo.replace('"1.0.0"', '"<version>"'));
  } finally { cleanup(r); }
});

test('a submodule of the base commit that is not initialized: never recorded, and check counts it', () => {
  const lib = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-sub-'));
  const r = repo();
  try {
    git(lib, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(lib, 'lib.js'), 'export const lib = 1;\n');
    git(lib, 'add', '-A');
    git(lib, 'commit', '-q', '-m', 'lib');
    // the submodule goes into main, so the work branch does not change it
    git(r.dir, 'checkout', '-q', 'main');
    git(r.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub');
    git(r.dir, 'commit', '-q', '-m', 'sub');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    // initialized and clean: recorded, unchanged
    green(r);
    expect(check(r), 0);
    // not initialized after the record: changed
    git(r.dir, 'submodule', 'deinit', '-q', '-f', 'sub');
    expect(check(r), 1, /^changed: sub$/m);
    // not initialized at the start: never recorded
    expect(start(r), 0);
    expect(record(r), 2, /not recorded: the suite changed sub/);
  } finally {
    cleanup(r);
    rmSync(lib, { recursive: true, force: true });
  }
});

test('a submodule: clean is 160000:<sha>; an edit, an untracked file or no init counts', () => {
  const lib = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-sub-'));
  const r = repo();
  try {
    git(lib, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(lib, 'lib.js'), 'export const lib = 1;\n');
    git(lib, 'add', '-A');
    git(lib, 'commit', '-q', '-m', 'lib');
    git(r.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub');
    green(r);
    const recorded = JSON.parse(readFileSync(r.mark(), 'utf8')).files.sub;
    assert.match(recorded, /^160000:[0-9a-f]{40}$/);
    expect(check(r), 0);
    // through a folder link, the submodule still counts as initialized (realpathSync on both sides)
    const link = `${r.dir}-link`;
    symlinkSync(r.dir, link);
    try {
      assert.equal(entryOf(link, 'sub', null, git(r.dir, 'rev-parse', 'main').trim()), recorded);
    } finally { unlinkSync(link); }
    const sub = r.file('sub');
    writeFileSync(path.join(sub, 'lib.js'), 'export const lib = 2;\n');
    expect(check(r), 1, /^changed: sub$/m);
    git(sub, 'checkout', '-q', '--', 'lib.js');
    expect(check(r), 0);
    writeFileSync(path.join(sub, 'new.js'), 'export const n = 1;\n');
    expect(check(r), 1, /^changed: sub$/m);
    rmSync(path.join(sub, 'new.js'));
    git(r.dir, 'submodule', 'deinit', '-q', '-f', 'sub');
    const base = git(r.dir, 'rev-parse', 'main').trim();
    assert.equal(entryOf(r.dir, 'sub', null, base), '160000:uninitialized');
    expect(check(r), 1, /^changed: sub$/m);
  } finally {
    cleanup(r);
    rmSync(lib, { recursive: true, force: true });
  }
});

test('a generated submodule (pipeline.generatedSubmodules) counts by its commit: its uncommitted files do not count', () => {
  const lib = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-sub-'));
  const r = repo({ 'src/contracts.js': 'export const contracts = 1;\n', 'src/contracts.test.js': 'test("contracts", () => {});\n' });
  try {
    git(lib, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(lib, 'openapi.json'), '{"v":1}\n');
    git(lib, 'add', '-A');
    git(lib, 'commit', '-q', '-m', 'contracts');
    // the submodule and the answers file go into main, so the work branch changes neither
    git(r.dir, 'stash', '-q', '-u');
    git(r.dir, 'checkout', '-q', 'main');
    git(r.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'contracts');
    git(r.dir, 'commit', '-q', '-m', 'add contracts');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', 'main');
    git(r.dir, 'stash', 'pop', '-q');
    const sub = r.file('contracts');
    const commit = '160000:' + git(sub, 'rev-parse', 'HEAD').trim();
    const base = git(r.dir, 'rev-parse', 'main').trim();
    // an OpenAPI export rewrites a file in the submodule
    writeFileSync(path.join(sub, 'openapi.json'), '{"v":2}\n');
    // not listed: dirty, and scope full needs the full suite
    assert.equal(entryOf(r.dir, 'contracts', null, base), '160000:dirty');
    expect(run(r, 'scope', 'full', '--base', 'main'), 1, /^unknown submodule: contracts$/m);
    // listed (also with a trailing slash): the commit, so scope full picks only the test of src/app.js
    r.put('.claude/bootstrap.json', JSON.stringify({ pipeline: { generatedSubmodules: ['contracts/'] } }) + '\n');
    git(r.dir, 'add', '.claude/bootstrap.json');
    git(r.dir, 'commit', '-q', '-m', 'answers');
    assert.deepEqual(generatedSubmodulesOf(r.dir), ['contracts']);
    assert.equal(entryOf(r.dir, 'contracts', null, base), commit);
    const res = run(r, 'scope', 'full', '--base', 'main');
    expect(res, 0, /^scoped: 1 test files/m);
    assert.match(res.stdout, /^src\/app\.test\.js$/m);
    assert.doesNotMatch(res.stdout, /contracts/);
    // a full run that writes the export again is recorded, and check stays green
    green(r);
    writeFileSync(path.join(sub, 'openapi.json'), '{"v":3}\n');
    writeFileSync(path.join(sub, 'new.json'), '{}\n');
    expect(check(r), 0);
    // a moved pointer still counts
    git(sub, 'add', '-A');
    git(sub, 'commit', '-q', '-m', 'v3');
    expect(check(r), 1, /^changed: contracts$/m);
  } finally {
    cleanup(r);
    rmSync(lib, { recursive: true, force: true });
  }
});

test('generatedSubmodulesOf: [] for a missing file or field; throws on a list that is not texts', () => {
  const r = repo();
  try {
    assert.deepEqual(generatedSubmodulesOf(r.dir), []);
    r.put('.claude/bootstrap.json', JSON.stringify({ pipeline: {} }));
    assert.deepEqual(generatedSubmodulesOf(r.dir), []);
    r.put('.claude/bootstrap.json', JSON.stringify({ pipeline: { generatedSubmodules: 'contracts' } }));
    assert.throws(() => generatedSubmodulesOf(r.dir), /pipeline\.generatedSubmodules is not a list of texts/);
  } finally {
    cleanup(r);
  }
});

// covers e2e: the base commit holds the answers file (an untracked one would count as a changed path)
const ANSWERS = '.claude/bootstrap.json';
const answers = (e2ePaths) => JSON.stringify({ pipeline: { e2ePaths } }, null, 2) + '\n';
const E2E_PATHS = ['\\.controller\\.js$', '^src/migrations/'];
const e2eRepo = (text = answers(E2E_PATHS), extra = {}) => repo({ ...(text === null ? {} : { [ANSWERS]: text }), 'src/orders.controller.js': 'export const orders = 1;\n', ...extra });
const e2eMark = (r) => markPath(path.join(r.dir, REPORT), 'e2e');
const covers = (r, ...extra) => run(r, 'covers', 'e2e', '--report', REPORT, ...extra);

/** start e2e + record e2e, both must pass. */
function greenE2e(r) {
  const s = run(r, 'start', 'e2e', '--report', REPORT, '--base', 'main');
  assert.equal(s.status, 0, s.stderr);
  const rec = run(r, 'record', 'e2e', '--report', REPORT);
  assert.equal(rec.status, 0, rec.stdout + rec.stderr);
}

test('covers e2e: a changed file that no pattern matches exits 0; check e2e still exits 1', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    r.put('src/app.service.js', 'export const service = 1;\n');
    expect(check(r, 'e2e'), 1, /^changed: src\/app\.service\.js$/m);
    expect(covers(r), 0, /^not covered: 1 changed files, none matches an end-to-end path$/m);
  } finally { cleanup(r); }
});

test('covers e2e: an edited controller or a new untracked migration exits 1 and lists the path', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    r.put('src/orders.controller.js', 'export const orders = 2;\n');
    expect(covers(r), 1, /^covered: src\/orders\.controller\.js$/m);
  } finally { cleanup(r); }
  const m = e2eRepo();
  try {
    greenE2e(m);
    m.put('src/migrations/0002-notes.js', 'export const up = 1;\n');
    expect(covers(m), 1, /^covered: src\/migrations\/0002-notes\.js$/m);
  } finally { cleanup(m); }
});

test('covers e2e: a merge that brings a base commit with a covered path exits 1', () => {
  const r = e2eRepo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    greenE2e(r);
    git(r.dir, 'checkout', '-q', 'main');
    r.put('src/orders.controller.js', 'export const orders = 3;\n');
    git(r.dir, 'add', 'src/orders.controller.js');
    git(r.dir, 'commit', '-q', '-m', 'orders');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    expect(covers(r), 1, /^covered: src\/orders\.controller\.js$/m);
  } finally { cleanup(r); }
});

test('covers e2e: no change since the mark, or edits only under .plans/ and changelog.d/, exit 0', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    expect(covers(r), 0, /^not covered: 0 changed files, none matches an end-to-end path$/m);
    r.put('.plans/done/20261201-090000-demo.md', '# Plan\n');
    r.put('changelog.d/20261201-demo.yaml', 'summary: made up\n');
    r.put('.plans/src/migrations/x.controller.js', 'export const x = 1;\n');
    expect(covers(r), 0, /^not covered: 0 changed files/m);
  } finally { cleanup(r); }
});

test('covers e2e: an empty list, no pipeline key or no answers file exits 2 with "no end-to-end paths"', () => {
  for (const text of [answers([]), JSON.stringify({ stack: {} }), null]) {
    const r = e2eRepo(text);
    try {
      greenE2e(r);
      r.put('src/app.service.js', 'export const service = 1;\n');
      expect(covers(r), 2, /no end-to-end paths: pipeline\.e2ePaths in \.claude\/bootstrap\.json is empty/);
      assert.ok(existsSync(e2eMark(r)));
    } finally { cleanup(r); }
  }
});

test('covers e2e: bad JSON or a bad pattern exits 2 and deletes no mark', () => {
  for (const text of ['{ not json', answers(['('])]) {
    const r = e2eRepo(text);
    try {
      greenE2e(r);
      const before = readFileSync(e2eMark(r), 'utf8');
      expect(covers(r), 2, /suite-mark covers: .*(bad JSON|not a valid regular expression)/);
      assert.equal(readFileSync(e2eMark(r), 'utf8'), before);
    } finally { cleanup(r); }
  }
});

test('e2ePathsOf: [] for a missing file or field; throws on a list that is not texts', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-answers-'));
  try {
    assert.deepEqual(e2ePathsOf(dir), []);
    mkdirSync(path.join(dir, '.claude'));
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: {} }));
    assert.deepEqual(e2ePathsOf(dir), []);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { e2ePaths: '^src/' } }));
    assert.throws(() => e2ePathsOf(dir), /not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { e2ePaths: [1] } }));
    assert.throws(() => e2ePathsOf(dir), /not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), answers(['^src/', '\\.dto\\.ts$']));
    assert.deepEqual(e2ePathsOf(dir).map(String), ['/^src\\//', '/\\.dto\\.ts$/']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('covers e2e: the list is read when it runs, never cached', () => {
  const r = e2eRepo(answers(['\\.controller\\.js$']));
  try {
    greenE2e(r);
    r.put('src/app.service.js', 'export const service = 1;\n');
    expect(covers(r), 0, /^not covered: 1 changed files/m);
    r.put(ANSWERS, answers(['\\.service\\.js$']));
    expect(covers(r), 1, /^covered: src\/app\.service\.js$/m);
  } finally { cleanup(r); }
});

test('covers e2e: no e2e mark or a bad mark exits 2 and deletes no file', () => {
  const r = e2eRepo();
  try {
    expect(covers(r), 2, /no mark: .*missing/);
    greenE2e(r);
    const bad = JSON.stringify({ ...JSON.parse(readFileSync(e2eMark(r), 'utf8')), v: 2 });
    writeFileSync(e2eMark(r), bad);
    expect(covers(r), 2, /no mark:/);
    assert.equal(readFileSync(e2eMark(r), 'utf8'), bad);
    assert.ok(existsSync(r.file(REPORT)));
  } finally { cleanup(r); }
});

test('covers: e2e takes no --base or --version-file; full needs --report and --base; any other suite is a usage error', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    expect(run(r, 'covers', 'unit', '--report', REPORT), 2, /usage:/);
    expect(covers(r, '--base', 'x'), 2, /usage:/);
    expect(covers(r, '--version-file', 'package.json'), 2, /usage:/);
    assert.ok(existsSync(e2eMark(r)), 'a bad covers call deletes no mark');
  } finally { cleanup(r); }
});

test('covers e2e: an unregistered nested repository counts as covered (its content is not known)', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    const tool = r.file('vendor/tool');
    mkdirSync(tool, { recursive: true });
    git(tool, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(tool, 'tool.js'), 'export const tool = 1;\n');
    git(tool, 'add', '-A');
    git(tool, 'commit', '-q', '-m', 'tool');
    expect(covers(r), 1, /^covered: vendor\/tool\/$/m);
  } finally { cleanup(r); }
});

test('coveredPaths keeps the matching paths in their order', () => {
  assert.deepEqual(coveredPaths(['a.controller.js', 'b.js'], [/\.controller\.js$/]), ['a.controller.js']);
  assert.deepEqual(coveredPaths(['z.controller.js', 'b.js', 'src/migrations/1.js'], [/\.controller\.js$/, /^src\/migrations\//]), ['z.controller.js', 'src/migrations/1.js']);
  assert.deepEqual(coveredPaths(['a.js'], []), []);
});

// covers full: the base commit holds the answers file with pipeline.unitPaths; the work branch
// starts with no change (src/app.js is put back to its base text)
const UNIT_PATHS = ['^src/', '^package\\.json$'];
const unitAnswers = (unitPaths) => JSON.stringify({ pipeline: { unitPaths } }, null, 2) + '\n';
function unitRepo(unitPaths = UNIT_PATHS, text = unitAnswers(unitPaths)) {
  const r = repo(text === null ? {} : { [ANSWERS]: text });
  r.put('src/app.js', 'export const app = 1;\n');
  return r;
}
const coversFull = (r, ...extra) => run(r, 'covers', 'full', '--report', REPORT, '--base', 'main', ...extra);
const NOT_COVERED_UNIT = (n) => new RegExp(`^not covered: ${n} changed files, none matches a unit-suite path$`, 'm');
const filesOf = (r) => [r.mark(), pendingPath(path.join(r.dir, REPORT), 'full')].map((f) => (existsSync(f) ? readFileSync(f, 'utf8') : null));

test('covers full, no mark: a change outside the paths exits 0; one inside, or a new untracked file inside, exits 1', () => {
  const r = unitRepo();
  try {
    r.put('scripts/tool.js', 'export const tool = 1;\n');
    expect(coversFull(r), 0, NOT_COVERED_UNIT(1));
    r.put('src/app.js', 'export const app = 2;\n');
    expect(coversFull(r), 1, /^covered: src\/app\.js$/m);
  } finally { cleanup(r); }
  const u = unitRepo();
  try {
    u.put('src/new.js', 'export const fresh = 1;\n');
    expect(coversFull(u), 1, /^covered: src\/new\.js$/m);
  } finally { cleanup(u); }
});

test('covers full, no mark: a version-only raise does not count with --version-file, and counts without it', () => {
  const r = unitRepo();
  try {
    r.put('package.json', PKG.replace('1.0.0', '1.0.1'));
    expect(coversFull(r, '--version-file', 'package.json'), 0, NOT_COVERED_UNIT(0));
    expect(coversFull(r), 1, /^covered: package\.json$/m);
  } finally { cleanup(r); }
});

test('covers full: edits under .plans/ and changelog.d/ exit 0, unless a pattern names them (also with a mark)', () => {
  const r = unitRepo();
  try {
    r.put('.plans/done/20261201-090000-demo.md', '# Plan\n');
    r.put('changelog.d/20261201-demo.yaml', 'summary: made up\n');
    expect(coversFull(r), 0, NOT_COVERED_UNIT(0));
  } finally { cleanup(r); }
  const paths = ['^src/', '^changelog\\.d/'];
  const n = unitRepo(paths);
  try {
    n.put('changelog.d/x.yaml', 'summary: made up\n');
    expect(coversFull(n), 1, /^covered: changelog\.d\/x\.yaml$/m);
  } finally { cleanup(n); }
  const m = unitRepo(paths);
  try {
    green(m);
    m.put('changelog.d/x.yaml', 'summary: made up\n');
    expect(coversFull(m), 1, /^covered: changelog\.d\/x\.yaml$/m);
  } finally { cleanup(m); }
});

test('covers full: an unregistered nested repository counts as covered, with and without a mark', () => {
  const nested = (r) => {
    const tool = r.file('vendor/tool');
    mkdirSync(tool, { recursive: true });
    git(tool, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(tool, 'tool.js'), 'export const tool = 1;\n');
    git(tool, 'add', '-A');
    git(tool, 'commit', '-q', '-m', 'tool');
  };
  const r = unitRepo();
  try {
    nested(r);
    expect(coversFull(r), 1, /^covered: vendor\/tool\/$/m);
  } finally { cleanup(r); }
  const m = unitRepo();
  try {
    green(m);
    nested(m);
    expect(coversFull(m), 1, /^covered: vendor\/tool\/$/m);
  } finally { cleanup(m); }
});

test('covers full, with a mark: only the files changed since the green run count', () => {
  const r = unitRepo();
  try {
    r.put('src/app.js', 'export const app = 2;\n');
    green(r);
    r.put('scripts/tool.js', 'export const tool = 1;\n');
    expect(check(r), 1, /^changed: scripts\/tool\.js$/m);
    expect(coversFull(r), 0, NOT_COVERED_UNIT(1));
    r.put('src/other.js', 'export const other = 2;\n');
    expect(coversFull(r), 1, /^covered: src\/other\.js$/m);
    // two covered paths: sorted, each once
    r.put('src/a.js', 'export const a = 1;\n');
    expect(coversFull(r), 1, /^covered: src\/a\.js, src\/other\.js$/m);
  } finally { cleanup(r); }
});

test('covers full: a bad mark or a bad base exits 2, with or without a mark', () => {
  const r = unitRepo();
  try {
    r.put('scripts/tool.js', 'export const tool = 1;\n');
    expect(run(r, 'covers', 'full', '--report', REPORT, '--base', 'no-such-ref'), 2, /suite-mark covers:/);
    green(r);
    expect(run(r, 'covers', 'full', '--report', REPORT, '--base', 'no-such-ref'), 2, /suite-mark covers:/);
    const bad = JSON.stringify({ ...JSON.parse(readFileSync(r.mark(), 'utf8')), v: 2 });
    writeFileSync(r.mark(), bad);
    expect(coversFull(r), 2, /no mark:/);
    assert.equal(readFileSync(r.mark(), 'utf8'), bad, 'the bad mark is still there');
  } finally { cleanup(r); }
});

test('covers full: an empty list, no pipeline key, no answers file or only e2ePaths exits 2 with "no unit-suite paths"', () => {
  for (const text of [unitAnswers([]), JSON.stringify({ stack: {} }), null, answers(E2E_PATHS)]) {
    const r = unitRepo(UNIT_PATHS, text);
    try {
      r.put('scripts/tool.js', 'export const tool = 1;\n');
      expect(coversFull(r), 2, /no unit-suite paths: pipeline\.unitPaths in \.claude\/bootstrap\.json is empty/);
    } finally { cleanup(r); }
  }
});

test('covers e2e: an answers file with only unitPaths still exits 2 with "no end-to-end paths"', () => {
  const r = unitRepo();
  try {
    greenE2e(r);
    expect(covers(r), 2, /no end-to-end paths/);
  } finally { cleanup(r); }
});

test('covers full: bad JSON or a bad pattern exits 2', () => {
  for (const text of ['{ not json', unitAnswers(['('])]) {
    const r = unitRepo(UNIT_PATHS, text);
    try {
      expect(coversFull(r), 2, /suite-mark covers: .*(bad JSON|not a valid regular expression)/);
    } finally { cleanup(r); }
  }
});

test('covers full: no --base or no --report is a usage error', () => {
  const r = unitRepo();
  try {
    expect(run(r, 'covers', 'full', '--report', REPORT), 2, /usage:/);
    expect(run(r, 'covers', 'full', '--base', 'main'), 2, /usage:/);
    expect(run(r, 'covers', 'full', '--report', REPORT, '--base', 'main', '--file', 'x.test.js'), 2, /usage:/);
  } finally { cleanup(r); }
});

test('covers full only reads: the mark and the pending mark are as they were before', () => {
  const r = unitRepo();
  try {
    r.put('src/app.js', 'export const app = 2;\n');
    coversFull(r);
    assert.deepEqual(filesOf(r), [null, null], 'no mark is written');
    // each call really runs (no usage exit): a usage error would read no file at all
    const calls = (code) => {
      for (const [base, extra, want] of [['main', [], code], ['no-such-ref', [], 2], ['main', ['--version-file', 'package.json'], code]]) {
        assert.equal(run(r, 'covers', 'full', '--report', REPORT, '--base', base, ...extra).status, want, `--base ${base} ${extra.join(' ')}`);
      }
    };
    green(r);
    const mark = filesOf(r);
    assert.notEqual(mark[0], null);
    // with the mark: nothing changed since the green run (exit 0)
    calls(0);
    assert.deepEqual(filesOf(r), mark, 'the mark is kept');
    // start deletes the mark and leaves the pending mark of a running suite
    assert.equal(start(r).status, 0);
    const pending = filesOf(r);
    assert.notEqual(pending[1], null);
    // no mark: src/app.js differs from the merge base (exit 1)
    calls(1);
    assert.deepEqual(filesOf(r), pending, 'the pending mark is kept');
  } finally { cleanup(r); }
});

test('unitPathsOf: [] for a missing file or field; throws on a list that is not texts; e2ePathsOf keeps its messages', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-answers-'));
  try {
    assert.deepEqual(unitPathsOf(dir), []);
    mkdirSync(path.join(dir, '.claude'));
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: {} }));
    assert.deepEqual(unitPathsOf(dir), []);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { unitPaths: '^src/' } }));
    assert.throws(() => unitPathsOf(dir), /pipeline\.unitPaths is not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { unitPaths: [1] } }));
    assert.throws(() => unitPathsOf(dir), /pipeline\.unitPaths is not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { e2ePaths: '^e2e/' } }));
    assert.throws(() => e2ePathsOf(dir), /pipeline\.e2ePaths is not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), unitAnswers(['^src/', '^package\\.json$']));
    assert.deepEqual(unitPathsOf(dir).map(String), ['/^src\\//', '/^package\\.json$/']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// scope full and flaky full: the base fixture edits src/app.js (named by src/app.test.js) on the
// branch, and holds six filler tests that name no key of any case (7 base test files in all)
const filler = (i) => `test/filler${i}.test.js`;
const FILLER_TEXT = 'test("filler", () => {});\n';
const FILLERS = Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [filler(i), FILLER_TEXT]));
const scopeRepo = (extra = {}) => repo({ ...FILLERS, ...extra });
const ORDERS = { 'src/feature/orders.js': 'export const orders = 1;\n', 'test/orders.test.js': "import '../src/feature/orders';\n" };
const scope = (r, ...extra) => run(r, 'scope', 'full', '--base', 'main', ...extra);
const flaky = (r, ...files) => run(r, 'flaky', 'full', '--base', 'main', ...files.flatMap((f) => ['--file', f]));
const outLines = (res) => res.stdout.split('\n').filter((l) => l !== '');
const editOrders = (r) => r.put('src/feature/orders.js', 'export const orders = 2;\n');

test('scope full: an uncommitted edit lists the base test and the test that names the file (no extension in the key)', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 2 test files (2 changed files)', 'no test: none', 'src/app.test.js', 'test/orders.test.js']);
  } finally { cleanup(r); }
});

test('scope full: a new untracked test and a file committed on the branch count', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    r.put('test/orders-more.test.js', "test('orders more', () => {});\n");
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/orders-more.test.js'), res.stdout);
  } finally { cleanup(r); }
  const c = scopeRepo({ 'test/report.test.js': "import '../src/feature/report';\n" });
  try {
    c.put('src/feature/report.js', 'export const report = 1;\n');
    git(c.dir, 'add', 'src/feature/report.js');
    git(c.dir, 'commit', '-q', '-m', 'report');
    const res = scope(c);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/report.test.js'), res.stdout);
  } finally { cleanup(c); }
});

test('scope full: the files that a merge of the base brought are not in the change', () => {
  const r = scopeRepo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    git(r.dir, 'checkout', '-q', 'main');
    r.put('src/other.js', 'export const other = 2;\n');
    r.put('test/other.test.js', "import '../src/other';\n");
    git(r.dir, 'add', 'src/other.js', 'test/other.test.js');
    git(r.dir, 'commit', '-q', '-m', 'other');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (1 changed files)', 'no test: none', 'src/app.test.js']);
  } finally { cleanup(r); }
});

test('scope full: a file that no test names, or a key shorter than 3, is "no test" and exits 0', () => {
  const r = scopeRepo({ 'src/feature/billing.js': 'export const billing = 1;\n' });
  try {
    r.put('src/feature/billing.js', 'export const billing = 2;\n');
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (2 changed files)', 'no test: src/feature/billing.js', 'src/app.test.js']);
  } finally { cleanup(r); }
  // a key shorter than 3 finds no test by name, but the import is a graph link
  const s = scopeRepo({ 'src/ab.js': 'export const ab = 1;\n', 'test/ab-user.test.js': "import '../src/ab';\n" });
  try {
    s.put('src/ab.js', 'export const ab = 2;\n');
    const res = scope(s);
    expect(res, 0);
    assert.equal(outLines(res)[1], 'no test: none');
    assert.ok(outLines(res).includes('test/ab-user.test.js'), res.stdout);
  } finally { cleanup(s); }
});

test('scope full: a base name that is not unique takes the folder key; a root file with such a name has no key', () => {
  const r = scopeRepo({ 'skills/alpha/SKILL.md': '# alpha\n', 'skills/beta/SKILL.md': '# beta\n',
    'test/alpha.test.js': "read('skills/alpha/SKILL.md');\n", 'test/beta.test.js': "read('skills/beta/SKILL.md');\n" });
  try {
    r.put('skills/alpha/SKILL.md', '# alpha 2\n');
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/alpha.test.js'), res.stdout);
    assert.ok(!res.stdout.includes('test/beta.test.js'), res.stdout);
  } finally { cleanup(r); }
  // the root NOTES.md has no name key, but read('NOTES.md') is a path text from the root (a graph link)
  const n = scopeRepo({ 'NOTES.md': 'root notes\n', 'docs/NOTES.md': 'doc notes\n', 'test/notes.test.js': "read('NOTES.md');\n" });
  try {
    n.put('NOTES.md', 'root notes 2\n');
    const res = scope(n);
    expect(res, 0);
    assert.equal(outLines(res)[1], 'no test: none');
    assert.ok(outLines(res).includes('test/notes.test.js'), res.stdout);
  } finally { cleanup(n); }
  assert.equal(nameKey('src/cases/case.service.ts', new Map([['case.service.ts', 1]])), 'case.service');
  assert.equal(nameKey('skills/skill-5-ship/SKILL.md', new Map([['SKILL.md', 2]])), 'skill-5-ship');
  assert.equal(nameKey('NOTES.md', new Map([['NOTES.md', 2]])), null);
  assert.equal(nameKey('src/ab.js', new Map([['ab.js', 1]])), null);
});

test('scope full: a changed test file is listed itself; a deleted file finds its test; a deleted test needs none', () => {
  const r = scopeRepo({ 'test/orders.test.js': 'test("orders", () => {});\n' });
  try {
    r.put('test/orders.test.js', 'test("orders 2", () => {});\n');
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/orders.test.js'), res.stdout);
  } finally { cleanup(r); }
  const d = scopeRepo({ 'src/feature/legacy.js': 'export const legacy = 1;\n', 'test/legacy.test.js': "import '../src/feature/legacy';\n" });
  try {
    unlinkSync(d.file('src/feature/legacy.js'));
    const res = scope(d);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/legacy.test.js'), res.stdout);
  } finally { cleanup(d); }
  // a deleted file with a short key (no name key): only the graph target of the deleted path finds the test
  const k = scopeRepo({ 'src/q.js': 'export const q = 1;\n', 'test/short.test.js': "import '../src/q';\n" });
  try {
    unlinkSync(k.file('src/q.js'));
    const res = scope(k);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/short.test.js'), res.stdout);
  } finally { cleanup(k); }
  const o = scopeRepo({ 'test/old.test.js': 'test("old", () => {});\n' });
  try {
    o.put('src/app.js', 'export const app = 1;\n');
    unlinkSync(o.file('test/old.test.js'));
    const res = scope(o);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 0 test files (1 changed files)', 'no test: none']);
  } finally { cleanup(o); }
  // another test that names the deleted test file is not selected by it
  const n = scopeRepo({ 'test/old.test.js': 'test("old", () => {});\n', 'test/suite-list.test.js': "// runs old.test and more\n" });
  try {
    n.put('src/app.js', 'export const app = 1;\n');
    unlinkSync(n.file('test/old.test.js'));
    const res = scope(n);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 0 test files (1 changed files)', 'no test: none']);
  } finally { cleanup(n); }
  // a deleted test helper that another test still imports scopes that test (it now fails to load)
  const h = scopeRepo({ 'src/__tests__/setup.js': 'export const user = "Ana Example";\n', 'src/__tests__/app.test.js': "import './setup.js';\n" });
  try {
    h.put('src/app.js', 'export const app = 1;\n');
    unlinkSync(h.file('src/__tests__/setup.js'));
    const res = scope(h);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (1 changed files)', 'no test: none', 'src/__tests__/app.test.js']);
  } finally { cleanup(h); }
});

test('scope full: end-to-end files (name part e2e, pipeline.e2ePaths) are never scoped unit tests', () => {
  const imp = "import '../src/feature/orders';\n";
  const r = scopeRepo({ 'src/feature/orders.js': 'export const orders = 1;\n', 'test/orders.e2e-spec.js': imp, 'e2e/orders.test.js': imp,
    'it/orders.test.js': imp, [ANSWERS]: answers(['^it/']) });
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    for (const f of ['test/orders.e2e-spec.js', 'e2e/orders.test.js', 'it/orders.test.js']) assert.ok(!res.stdout.includes(f), `${f}\n${res.stdout}`);
    assert.equal(outLines(res)[1], 'no test: src/feature/orders.js');
  } finally { cleanup(r); }
  assert.equal(isUnitTestPath('src/app.test.js', []), true);
  assert.equal(isUnitTestPath('test/app.e2e-spec.ts', []), false);
});

test('scope full: a change that most tests reach exits 0 and lists them all (no limit)', () => {
  const imp = "import '../src/feature/shared.js';\n";
  const r = scopeRepo({ 'src/feature/shared.js': 'export const shared = 1;\n', [filler(1)]: imp, [filler(2)]: imp, [filler(3)]: imp, [filler(4)]: imp });
  try {
    r.put('src/feature/shared.js', 'export const shared = 2;\n');
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 5 test files (2 changed files)', 'no test: none', 'src/app.test.js', filler(1), filler(2), filler(3), filler(4)]);
    assert.doesNotMatch(res.stdout, /too many/);
  } finally { cleanup(r); }
});

// the import graph of a temp repo: the importers of one path
const importersOf = (r, p, opts) => importGraph(r.dir, git(r.dir, 'ls-files', '-z').split('\0').filter((s) => s !== ''), [], opts).get(p) ?? new Set();
const FOLDERS = { folders: true };

test('scope full: a test that reaches the file through another file is listed (the walk)', () => {
  const r = scopeRepo({ 'src/feature/orders.js': 'export const orders = 1;\n', 'test/orders.test.js': "import './helpers.js';\n",
    'test/helpers.js': "import '../src/feature/orders.js';\n" });
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/orders.test.js'), res.stdout);
    // the test does not import the file itself
    assert.ok(!importersOf(r, 'src/feature/orders.js').has('test/orders.test.js'));
  } finally { cleanup(r); }
});

test('importGraph: a comma run of texts is one path; bare words, "/", "..", "../" and a template head "/" link no folder', () => {
  const r = scopeRepo({ 'lib/server.js': 'export const server = 1;\n', 'src/feature/tax.js': 'export const tax = 1;\n',
    'test/server.test.js': "const here = 1;\nstart(path.join(here, '..', 'lib', 'server.js'));\n",
    'test/words.test.js': "use('lib');\nuse('src');\nconst parts = x.split('/');\nconst u = `/${slug}`;\n",
    'src/feature/sub/dots.test.js': "use('..');\nuse('../');\n" });
  try {
    assert.ok(importersOf(r, 'lib/server.js', FOLDERS).has('test/server.test.js'));
    assert.ok(!importersOf(r, 'lib/server.js', FOLDERS).has('test/words.test.js'));
    assert.ok(!importersOf(r, 'src/app.js', FOLDERS).has('test/words.test.js'));
    assert.ok(!importersOf(r, 'src/feature/tax.js', FOLDERS).has('src/feature/sub/dots.test.js'));
  } finally { cleanup(r); }
});

test('scope full: a text that names a folder links nothing by default; with folders true it reaches every file below it', () => {
  const text = "const dir = new URL('../src/feature/', import.meta.url);\n";
  const r = scopeRepo({ 'src/feature/tax.js': 'export const tax = 1;\n', 'test/features.test.js': text });
  try {
    assert.ok(importersOf(r, 'src/feature/tax.js', FOLDERS).has('test/features.test.js'));
    assert.ok(!importersOf(r, 'src/feature/tax.js').has('test/features.test.js'));
  } finally { cleanup(r); }
  // an index file in the folder (that does not import tax.js) does not hide the other files
  const i = scopeRepo({ 'src/feature/index.js': 'export {};\n', 'src/feature/tax.js': 'export const tax = 1;\n', 'test/features.test.js': text });
  try {
    assert.ok(importersOf(i, 'src/feature/tax.js', FOLDERS).has('test/features.test.js'));
    assert.ok(importersOf(i, 'src/feature/index.js', FOLDERS).has('test/features.test.js'));
  } finally { cleanup(i); }
  const a = scopeRepo({ 'src/feature/orders.js': 'export const orders = 1;\n', 'test/features.test.js': text });
  try {
    a.put('src/feature/tax.js', 'export const tax = 1;\n');
    const res = scope(a);
    expect(res, 0);
    assert.ok(!outLines(res).includes('test/features.test.js'), res.stdout);
  } finally { cleanup(a); }
});

test('importGraph: an escaped backtick does not end a template literal, so the next import is still read', () => {
  const r = scopeRepo({ 'src/feature/tax.js': 'export const tax = 1;\n',
    'test/md.test.js': "const md = `run \\`npm test\\` first`;\nimport '../src/feature/tax.js';\nconst t = `done`;\n" });
  try {
    assert.ok(importersOf(r, 'src/feature/tax.js').has('test/md.test.js'));
  } finally { cleanup(r); }
});

test('importGraph: a quote or a backtick in a comment does not hide the next import', () => {
  const r = scopeRepo({ 'src/feature/tax.js': 'export const tax = 1;\n', 'src/feature/fee.js': 'export const fee = 1;\n',
    'test/comment.test.js': "/* don't */ import '../src/feature/tax.js';\n// the ` key\nimport '../src/feature/fee.js';\nconst t = `done`;\n// see '../src/app.js'\n" });
  try {
    assert.ok(importersOf(r, 'src/feature/tax.js').has('test/comment.test.js'));
    assert.ok(importersOf(r, 'src/feature/fee.js').has('test/comment.test.js'));
    // a path in a comment is no link
    assert.ok(!importersOf(r, 'src/app.js').has('test/comment.test.js'));
  } finally { cleanup(r); }
});

test('importGraph: a quote or a backtick in a regex literal does not hide the next import; a division is no regex', () => {
  const r = scopeRepo({ 'src/feature/tax.js': 'export const tax = 1;\n', 'src/feature/fee.js': 'export const fee = 1;\n',
    'test/regex.test.js': "const quote = /'/; import '../src/feature/tax.js';\nconst tick = x.match(/[`]/);\nimport '../src/feature/fee.js';\nconst t = `done`;\nconst half = (a) / 2; const p = '../src/app.js'; const q = b / 2;\n" });
  try {
    assert.ok(importersOf(r, 'src/feature/tax.js').has('test/regex.test.js'));
    assert.ok(importersOf(r, 'src/feature/fee.js').has('test/regex.test.js'));
    assert.ok(importersOf(r, 'src/app.js').has('test/regex.test.js'));
  } finally { cleanup(r); }
});

test('importGraph: a path text resolves against a parent folder of the file', () => {
  const r = scopeRepo({ 'src/app/page/main.js': 'export const main = 1;\n',
    'src/app/test/page.test.js': "const file = path.join(dirname(SCRIPT), 'page', 'main.js');\n" });
  try {
    assert.ok(importersOf(r, 'src/app/page/main.js').has('src/app/test/page.test.js'));
  } finally { cleanup(r); }
});

test('scope full: a test the graph reaches and a non-JS test with the name key are both listed', () => {
  const r = scopeRepo({ ...ORDERS, 'tests/orders_test.py': 'def test_orders():\n    assert True\n' });
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/orders.test.js'), res.stdout);
    assert.ok(outLines(res).includes('tests/orders_test.py'), res.stdout);
  } finally { cleanup(r); }
});

test('importGraph: an import with no extension finds the file or its index; a .js name finds the .ts file', () => {
  const r = scopeRepo({ 'src/cart/index.ts': 'export const cart = 1;\n', 'test/cart.test.ts': "import { cart } from '../src/cart';\n",
    'src/money.ts': 'export const money = 1;\n', 'test/money.test.ts': "import { money } from '../src/money.js';\n" });
  try {
    assert.ok(importersOf(r, 'src/cart/index.ts').has('test/cart.test.ts'));
    assert.ok(importersOf(r, 'src/money.ts').has('test/money.test.ts'));
  } finally { cleanup(r); }
});

test('importGraph: the aliases of tsconfig.json (with comments, trailing commas and strings that look like them)', () => {
  const tsconfig = [
    '{',
    '  // the aliases of the app',
    '  "description": "see http://x.test/* {a,}",',
    '  "compilerOptions": {',
    '    "baseUrl": ".", /* the root */',
    '    "paths": { "@app/*": ["src/*"], "@config": ["src/config/main.ts"], },',
    '  },',
    '}',
    '',
  ].join('\n');
  const files = { 'src/user.ts': 'export const user = 1;\n', 'src/config/main.ts': 'export const config = 1;\n',
    'test/user.test.ts': "import { user } from '@app/user';\n", 'test/config.test.ts': "import config from '@config';\n" };
  const r = scopeRepo({ ...files, 'tsconfig.json': tsconfig });
  try {
    assert.ok(importersOf(r, 'src/user.ts').has('test/user.test.ts'));
    assert.ok(importersOf(r, 'src/config/main.ts').has('test/config.test.ts'));
  } finally { cleanup(r); }
  // a byte order mark at the start of the file still gives the aliases
  const m = scopeRepo({ ...files, 'tsconfig.json': String.fromCharCode(0xfeff) + tsconfig });
  try {
    assert.ok(importersOf(m, 'src/user.ts').has('test/user.test.ts'));
  } finally { cleanup(m); }
  // bad JSON: no aliases and no error; the name key still lists the test
  const b = scopeRepo({ ...files, 'tsconfig.json': '{ "compilerOptions": \n' });
  try {
    assert.ok(!importersOf(b, 'src/user.ts').has('test/user.test.ts'));
    b.put('src/user.ts', 'export const user = 2;\n');
    const res = scope(b);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/user.test.ts'), res.stdout);
  } finally { cleanup(b); }
});

test('importGraph: tsconfig.json extends a relative config (no .json, a list, a loop); paths resolve from the file that sets them', () => {
  const files = { 'src/user.ts': 'export const user = 1;\n', 'config/lib/money.ts': 'export const money = 1;\n',
    'test/user.test.ts': "import { user } from '@app/user';\n", 'test/money.test.ts': "import { money } from '@lib/money';\n" };
  // the base sets paths with no baseUrl: they resolve from the folder of the base (config/)
  const base = '{ "extends": "../tsconfig.json", "compilerOptions": { "paths": { "@lib/*": ["lib/*"] } } }\n';
  const r = scopeRepo({ ...files, 'config/tsconfig.base.json': base, 'tsconfig.json': '{ "extends": "./config/tsconfig.base" }\n' });
  try {
    assert.ok(importersOf(r, 'config/lib/money.ts').has('test/money.test.ts'));
  } finally { cleanup(r); }
  // a baseUrl in the base resolves from the base's folder; the root's own paths win over the base's
  const withUrl = '{ "compilerOptions": { "baseUrl": "..", "paths": { "@lib/*": ["config/lib/*"] } } }\n';
  const own = '{ "extends": ["some-package/tsconfig", "./config/tsconfig.base.json"], "compilerOptions": { "paths": { "@app/*": ["src/*"] } } }\n';
  const o = scopeRepo({ ...files, 'config/tsconfig.base.json': withUrl, 'tsconfig.json': own });
  try {
    assert.ok(importersOf(o, 'src/user.ts').has('test/user.test.ts'));
    assert.ok(!importersOf(o, 'config/lib/money.ts').has('test/money.test.ts'));
  } finally { cleanup(o); }
  const k = scopeRepo({ ...files, 'config/tsconfig.base.json': withUrl, 'tsconfig.json': '{ "extends": ["./config/tsconfig.base.json"] }\n' });
  try {
    assert.ok(importersOf(k, 'config/lib/money.ts').has('test/money.test.ts'));
  } finally { cleanup(k); }
  // the root's own baseUrl wins over the base's: "@lib/*" -> "lib/*" from config/, not from the root
  const url = scopeRepo({ ...files, 'lib/money.ts': 'export const money = 2;\n',
    'config/tsconfig.base.json': '{ "compilerOptions": { "baseUrl": "..", "paths": { "@lib/*": ["lib/*"] } } }\n',
    'tsconfig.json': '{ "extends": "./config/tsconfig.base.json", "compilerOptions": { "baseUrl": "config" } }\n' });
  try {
    assert.ok(importersOf(url, 'config/lib/money.ts').has('test/money.test.ts'));
    assert.ok(!importersOf(url, 'lib/money.ts').has('test/money.test.ts'));
  } finally { cleanup(url); }
  // a later entry of the list wins; a package name is skipped also when a folder of that name exists
  const list = scopeRepo({ ...files, 'lib/money.ts': 'export const money = 2;\n',
    'a.json': '{ "compilerOptions": { "paths": { "@lib/*": ["lib/*"] } } }\n',
    'b.json': '{ "compilerOptions": { "paths": { "@lib/*": ["config/lib/*"] } } }\n',
    'some-package/tsconfig.json': '{ "compilerOptions": { "paths": { "@app/*": ["src/*"] } } }\n',
    'tsconfig.json': '{ "extends": ["./a.json", "./b.json", "some-package/tsconfig"] }\n' });
  try {
    assert.ok(importersOf(list, 'config/lib/money.ts').has('test/money.test.ts'));
    assert.ok(!importersOf(list, 'lib/money.ts').has('test/money.test.ts'));
    assert.ok(!importersOf(list, 'src/user.ts').has('test/user.test.ts'));
  } finally { cleanup(list); }
  // a base that does not parse is skipped: the root's own paths still link
  const bad = scopeRepo({ ...files, 'bad.json': '{ "compilerOptions": \n',
    'tsconfig.json': '{ "extends": "./bad.json", "compilerOptions": { "paths": { "@app/*": ["src/*"] } } }\n' });
  try {
    assert.ok(importersOf(bad, 'src/user.ts').has('test/user.test.ts'));
  } finally { cleanup(bad); }
});

test('scope full: the name key runs only for a file that no test reaches through the graph', () => {
  const r = scopeRepo({ 'src/feature/report.js': 'export const report = 1;\n', 'test/report-text.test.js': 'test("the report text", () => {});\n' });
  try {
    r.put('src/feature/report.js', 'export const report = 2;\n');
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/report-text.test.js'), res.stdout);
  } finally { cleanup(r); }
  const o = scopeRepo({ ...ORDERS, 'test/other.test.js': '// orders are checked elsewhere\ntest("other", () => {});\n' });
  try {
    editOrders(o);
    const res = scope(o);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/orders.test.js'), res.stdout);
    assert.ok(!outLines(res).includes('test/other.test.js'), res.stdout);
  } finally { cleanup(o); }
});

test('scope full: the walk goes on through a test file that another test imports', () => {
  const r = scopeRepo({ 'src/q.js': 'export const q = 1;\n', 'test/shared.test.js': "import '../src/q.js';\n",
    'test/a.test.js': "import './shared.test.js';\n" });
  try {
    r.put('src/q.js', 'export const q = 2;\n');
    const res = scope(r);
    expect(res, 0);
    assert.ok(outLines(res).includes('test/shared.test.js'), res.stdout);
    assert.ok(outLines(res).includes('test/a.test.js'), res.stdout);
  } finally { cleanup(r); }
});

test('scope full: a changed test-shaped helper lists itself and the tests that import it', () => {
  const r = scopeRepo({ 'src/__tests__/setup.js': 'export const setup = 1;\n',
    'src/__tests__/cart.js': "import './setup.js';\ntest('cart', () => {});\n",
    'src/__tests__/deep.js': "import './cart.js';\ntest('deep', () => {});\n",
    'test/unrelated.test.js': 'test("unrelated", () => {});\n' });
  try {
    r.put('src/__tests__/setup.js', 'export const setup = 2;\n');
    const res = scope(r);
    expect(res, 0);
    const out = outLines(res);
    assert.ok(out.includes('src/__tests__/setup.js'), res.stdout);
    assert.ok(out.includes('src/__tests__/cart.js'), res.stdout);
    assert.ok(out.includes('src/__tests__/deep.js'), res.stdout);
    assert.ok(!out.includes('test/unrelated.test.js'), res.stdout);
  } finally { cleanup(r); }
});

test('scope full: an import loop ends, and the test is listed once', () => {
  const r = scopeRepo({ 'src/a.js': "import './b.js';\n", 'src/b.js': "import './a.js';\n", 'test/a.test.js': "import '../src/a.js';\n" });
  try {
    r.put('src/b.js', "import './a.js';\nexport const b = 2;\n");
    const res = scope(r);
    expect(res, 0);
    assert.equal(outLines(res).filter((l) => l === 'test/a.test.js').length, 1, res.stdout);
  } finally { cleanup(r); }
});

test('scope full: plans, changelog entries, snapshots and fixtures are not test files', () => {
  const r = scopeRepo({ 'src/feature/orders.js': 'export const orders = 1;\n', '.plans/done/x-orders-test.md': 'orders\n',
    'changelog.d/x-orders-test.yaml': 'summary: orders\n', 'src/__snapshots__/orders.spec.js.snap': 'orders\n',
    'src/__tests__/fixtures/orders.json': '{ "orders": 1 }\n' });
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (2 changed files)', 'no test: src/feature/orders.js', 'src/app.test.js']);
  } finally { cleanup(r); }
});

test('scope full: a version-only raise of the version file is not in the change', () => {
  const r = scopeRepo({ 'test/package.test.js': "read('package.json');\n" });
  try {
    r.put('package.json', PKG.replace('1.0.0', '1.1.0'));
    const res = scope(r, '--version-file', 'package.json');
    expect(res, 0);
    assert.ok(!res.stdout.includes('test/package.test.js'), res.stdout);
    // without the version file, the raise counts
    assert.ok(outLines(scope(r)).includes('test/package.test.js'));
  } finally { cleanup(r); }
});

test('scope full: an unregistered nested repository exits 1 with "unknown submodule"', () => {
  const r = scopeRepo();
  try {
    const tool = r.file('vendor/tool');
    mkdirSync(tool, { recursive: true });
    git(tool, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(tool, 'tool.js'), 'export const tool = 1;\n');
    git(tool, 'add', '-A');
    git(tool, 'commit', '-q', '-m', 'tool');
    expect(scope(r), 1, /^unknown submodule: vendor\/tool\/$/m);
    expect(flaky(r, filler(1)), 1, /^unknown submodule: vendor\/tool\/$/m);
  } finally { cleanup(r); }
});

test('scope full: only edits under .plans/ and changelog.d/ give 0 test files and 0 changed files', () => {
  const r = scopeRepo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    r.put('src/app.js', 'export const app = 1;\n');
    git(r.dir, 'commit', '-q', '-am', 'revert work');
    r.put('.plans/x.md', '# Plan app\n');
    r.put('changelog.d/x.yaml', 'summary: app\n');
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 0 test files (0 changed files)', 'no test: none']);
  } finally { cleanup(r); }
});

test('scope full: every test file is printed (no "… and <n> more")', () => {
  const extra = { ...ORDERS };
  for (let i = 7; i <= 60; i++) extra[filler(i)] = FILLER_TEXT;
  for (let i = 1; i <= 24; i++) extra[`test/orders-${String(i).padStart(2, '0')}.test.js`] = "import '../src/feature/orders';\n";
  const r = scopeRepo(extra);
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    const out = outLines(res);
    assert.equal(out[0], 'scoped: 26 test files (2 changed files)');
    assert.equal(out.length - 2, 26);
    assert.ok(!res.stdout.includes('more'), res.stdout);
  } finally { cleanup(r); }
});

test('scope full: usage errors exit 2, and scope writes and deletes no mark', () => {
  const r = scopeRepo();
  try {
    expect(run(r, 'scope', 'e2e', '--base', 'main'), 2, /usage:/);
    expect(run(r, 'scope', 'full'), 2, /usage:/);
    expect(scope(r, '--only', 'tests'), 2, /usage:/);
    expect(scope(r, '--report', REPORT, '--only', 'all'), 2, /usage:/);
    expect(scope(r, '--file', filler(1)), 2, /usage:/);
    expect(run(r, 'scope', 'full', '--base', 'no-such-branch'), 2, /suite-mark scope:/);
    green(r);
    const before = readFileSync(r.mark(), 'utf8');
    expect(scope(r), 0);
    expect(scope(r, '--report', REPORT), 0);
    expect(scope(r, '--report', REPORT, '--only', 'tests'), 0);
    assert.equal(readFileSync(r.mark(), 'utf8'), before);
    assert.ok(!existsSync(r.mark().replace(/\.json$/, '.pending.json')));
  } finally { cleanup(r); }
});

const SINCE = (k, n) => new RegExp(`^scoped: ${k} test files \\(${n} changed files since the green run at \\d\\d:\\d\\d\\)$`);
const onlyTestsScope = (r, ...extra) => scope(r, '--report', REPORT, '--only', 'tests', ...extra);

test('scope full --report, with a mark: only the files changed since the green run count', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    green(r);
    r.put('src/other.js', 'export const other = 2;\n');
    r.put('test/other.test.js', "import '../src/other';\n");
    const res = scope(r, '--report', REPORT);
    expect(res, 0);
    const out = outLines(res);
    assert.match(out[0], SINCE(1, 2));
    // the time is the recordedAt of the mark, in local time
    const at = new Date(JSON.parse(readFileSync(r.mark(), 'utf8')).recordedAt);
    const two = (x) => String(x).padStart(2, '0');
    assert.ok(out[0].endsWith(`at ${two(at.getHours())}:${two(at.getMinutes())})`), out[0]);
    assert.deepEqual(out.slice(1), ['no test: none', 'test/other.test.js']);
    // without --report: the change against the merge base
    const all = outLines(scope(r));
    assert.ok(all.includes('src/app.test.js') && all.includes('test/orders.test.js') && all.includes('test/other.test.js'), all.join('\n'));
  } finally { cleanup(r); }
});

test('scope full --report, no mark file: the merge base as today', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    const res = scope(r, '--report', REPORT);
    expect(res, 0);
    assert.equal(res.stdout, scope(r).stdout);
    assert.ok(!res.stdout.includes('since'), res.stdout);
  } finally { cleanup(r); }
});

test('scope full --report: a bad mark exits 2 and deletes no file', () => {
  const r = scopeRepo();
  try {
    writeFileSync(r.mark(), '{}');
    expect(scope(r, '--report', REPORT), 2, /no mark:/);
    expect(onlyTestsScope(r), 2, /no mark:/);
    assert.equal(readFileSync(r.mark(), 'utf8'), '{}');
  } finally { cleanup(r); }
});

test('scope full --report: half or more of the test files since the mark exits 0 and lists them', () => {
  const r = scopeRepo();
  try {
    green(r);
    for (const i of [1, 2, 3, 4]) r.put(filler(i), 'test("filler other", () => {});\n');
    r.put('src/other.js', 'export const other = 2;\n');
    const res = scope(r, '--report', REPORT);
    expect(res, 0);
    const out = outLines(res);
    assert.match(out[0], SINCE(4, 5));
    assert.deepEqual(out.slice(2), [filler(1), filler(2), filler(3), filler(4)]);
  } finally { cleanup(r); }
});

test('scope full --report: an unregistered nested repository since the mark exits 1 with "unknown submodule"', () => {
  const r = scopeRepo();
  try {
    green(r);
    const tool = r.file('vendor/tool');
    mkdirSync(tool, { recursive: true });
    git(tool, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(tool, 'tool.js'), 'export const tool = 1;\n');
    git(tool, 'add', '-A');
    git(tool, 'commit', '-q', '-m', 'tool');
    expect(scope(r, '--report', REPORT), 1, /^unknown submodule: vendor\/tool\/$/m);
  } finally { cleanup(r); }
});

test('scope full --only tests: only test files changed since the green run', () => {
  const r = scopeRepo();
  try {
    green(r);
    r.put(filler(1), 'test("filler 2", () => {});\n');
    unlinkSync(r.file(filler(2)));
    const res = onlyTestsScope(r);
    expect(res, 0);
    const out = outLines(res);
    assert.match(out[0], SINCE(1, 2));
    assert.deepEqual(out.slice(1), ['no test: none', filler(1)]);
  } finally { cleanup(r); }
});

test('scope full --only tests: a code file or an e2e file since the green run exits 1', () => {
  const r = scopeRepo();
  try {
    green(r);
    r.put(filler(1), 'test("filler 2", () => {});\n');
    r.put('src/other.js', 'export const other = 2;\n');
    expect(onlyTestsScope(r), 1, /^not only test files: src\/other\.js$/m);
  } finally { cleanup(r); }
  const a = scopeRepo();
  try {
    green(a);
    a.put('test/login.e2e.test.js', 'test("login", () => {});\n');
    expect(onlyTestsScope(a), 1, /^not only test files: test\/login\.e2e\.test\.js$/m);
  } finally { cleanup(a); }
  const d = scopeRepo({ 'test/login.e2e.test.js': 'test("login", () => {});\n' });
  try {
    green(d);
    unlinkSync(d.file('test/login.e2e.test.js'));
    expect(onlyTestsScope(d), 1, /^not only test files: test\/login\.e2e\.test\.js$/m);
  } finally { cleanup(d); }
  const p = scopeRepo({ 'spec/flows/checkout.test.js': 'test("checkout", () => {});\n', [ANSWERS]: answers(['^spec/flows/']) });
  try {
    green(p);
    unlinkSync(p.file('spec/flows/checkout.test.js'));
    expect(onlyTestsScope(p), 1, /^not only test files: spec\/flows\/checkout\.test\.js$/m);
  } finally { cleanup(p); }
});

test('scope full --only tests: a test helper that another test file loads exits 1', () => {
  const h = scopeRepo({ 'src/__tests__/setup.js': 'export const user = "Ana Example";\n', 'src/__tests__/app.test.js': "import './setup.js';\n" });
  try {
    green(h);
    h.put('src/__tests__/setup.js', 'export const user = "Ben Example";\n');
    expect(onlyTestsScope(h), 1, /^not only test files: src\/__tests__\/setup\.js$/m);
  } finally { cleanup(h); }
  const s = scopeRepo({ 'test/shared.test.js': 'export const id = 1;\n', 'test/use.test.js': "import './shared.test.js';\n" });
  try {
    green(s);
    unlinkSync(s.file('test/shared.test.js'));
    expect(onlyTestsScope(s), 1, /^not only test files: test\/shared\.test\.js$/m);
  } finally { cleanup(s); }
  // a name shorter than 3 characters counts as a helper, also when no test file names it
  const k = scopeRepo({ 'src/__tests__/db.js': 'export const rows = 1;\n' });
  try {
    green(k);
    k.put('src/__tests__/db.js', 'export const rows = 2;\n');
    expect(onlyTestsScope(k), 1, /^not only test files: src\/__tests__\/db\.js$/m);
  } finally { cleanup(k); }
});

test('scope full --only tests: a version-only raise of the version file is not in the change', () => {
  const r = scopeRepo();
  try {
    green(r, '--version-file', 'package.json');
    r.put('package.json', PKG.replace('1.0.0', '1.1.0'));
    r.put(filler(1), 'test("filler 2", () => {});\n');
    const res = onlyTestsScope(r, '--version-file', 'package.json');
    expect(res, 0);
    assert.deepEqual(outLines(res).slice(1), ['no test: none', filler(1)]);
  } finally { cleanup(r); }
  // the mark mode reads the version file of the mark, not --version-file
  const n = scopeRepo();
  try {
    green(n);
    n.put('package.json', PKG.replace('1.0.0', '1.1.0'));
    n.put(filler(1), 'test("filler 2", () => {});\n');
    expect(onlyTestsScope(n, '--version-file', 'package.json'), 1, /^not only test files: package\.json$/m);
  } finally { cleanup(n); }
});

test('scope full --only tests: a .plans/ or changelog.d/ path that pipeline.unitPaths names counts', () => {
  const paths = ['^src/', '^changelog\\.d/'];
  const r = scopeRepo({ [ANSWERS]: unitAnswers(paths) });
  try {
    green(r);
    r.put('changelog.d/x.yaml', 'summary: made up\n');
    r.put(filler(1), 'test("filler 2", () => {});\n');
    expect(onlyTestsScope(r), 1, /^not only test files: changelog\.d\/x\.yaml$/m);
  } finally { cleanup(r); }
  const c = scopeRepo({ [ANSWERS]: unitAnswers(paths) });
  try {
    green(c);
    c.put('changelog.d/x.yaml', 'summary: made up\n');
    expect(onlyTestsScope(c), 1, /^not only test files: changelog\.d\/x\.yaml$/m);
  } finally { cleanup(c); }
  const n = scopeRepo();
  try {
    green(n);
    n.put('changelog.d/x.yaml', 'summary: made up\n');
    n.put(filler(1), 'test("filler 2", () => {});\n');
    expect(onlyTestsScope(n), 0);
  } finally { cleanup(n); }
});

test('scope full --report: a merge of the base after the green run counts the merged files', () => {
  const r = scopeRepo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    green(r);
    git(r.dir, 'checkout', '-q', 'main');
    r.put('src/other.js', 'export const other = 2;\n');
    r.put('test/other.test.js', "import '../src/other';\n");
    git(r.dir, 'add', 'src/other.js', 'test/other.test.js');
    git(r.dir, 'commit', '-q', '-m', 'other');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    assert.ok(outLines(scope(r, '--report', REPORT)).includes('test/other.test.js'));
    assert.ok(!outLines(scope(r)).includes('test/other.test.js'));
  } finally { cleanup(r); }
});

test('scope full --report: a bad --base exits 2 also with a mark', () => {
  const r = scopeRepo();
  try {
    green(r);
    expect(run(r, 'scope', 'full', '--base', 'no-such-branch', '--report', REPORT), 2, /suite-mark scope:/);
    expect(run(r, 'scope', 'full', '--base', 'no-such-branch', '--report', REPORT, '--only', 'tests'), 2, /suite-mark scope:/);
  } finally { cleanup(r); }
});

test('--only is a usage error outside scope', () => {
  const r = scopeRepo();
  try {
    const only = ['--only', 'tests'];
    expect(run(r, 'check', 'full', '--report', REPORT, ...only), 2, /usage:/);
    expect(run(r, 'record', 'full', '--report', REPORT, ...only), 2, /usage:/);
    expect(run(r, 'start', 'full', '--report', REPORT, '--base', 'main', ...only), 2, /usage:/);
    expect(run(r, 'covers', 'full', '--report', REPORT, '--base', 'main', ...only), 2, /usage:/);
    expect(run(r, 'covers', 'e2e', '--report', REPORT, ...only), 2, /usage:/);
    expect(run(r, 'flaky', 'full', '--base', 'main', '--file', filler(1), ...only), 2, /usage:/);
  } finally { cleanup(r); }
});

test('scope full --only tests: no mark file exits 1 with "no green run"', () => {
  const r = scopeRepo();
  try {
    expect(onlyTestsScope(r), 1, /^no green run: /m);
  } finally { cleanup(r); }
});

test('scope full --only tests: edits under .plans/ and changelog.d/ only', () => {
  const r = scopeRepo();
  try {
    green(r);
    r.put('.plans/x.md', '# Plan app\n');
    r.put('changelog.d/x.yaml', 'summary: app\n');
    const res = onlyTestsScope(r);
    expect(res, 0);
    const out = outLines(res);
    assert.match(out[0], SINCE(0, 0));
    assert.deepEqual(out.slice(1), ['no test: none']);
  } finally { cleanup(r); }
});

test('flaky full: an untouched test file may run again alone', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    const res = flaky(r, filler(1));
    expect(res, 0);
    assert.deepEqual(outLines(res), ['rerun alone: 1 test files', 'test/filler1.test.js']);
  } finally { cleanup(r); }
});

test('flaky full: a scoped test, a changed test or one touched file among others exits 1', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    expect(flaky(r, 'test/orders.test.js'), 1, /^touched by the change: test\/orders\.test\.js$/m);
    expect(flaky(r, 'src/app.test.js'), 1, /^touched by the change: src\/app\.test\.js$/m);
    r.put(filler(2), 'test("filler 2", () => {});\n');
    expect(flaky(r, filler(2)), 1, /^touched by the change: test\/filler2\.test\.js$/m);
    expect(flaky(r, filler(1), 'test/orders.test.js'), 1, /^touched by the change: test\/orders\.test\.js$/m);
  } finally { cleanup(r); }
});

test('flaky full: a file that is not a test file, or does not exist, exits 1 first', () => {
  const r = scopeRepo(ORDERS);
  try {
    editOrders(r);
    expect(flaky(r, 'src/feature/orders.js'), 1, /^not a test file: src\/feature\/orders\.js$/m);
    expect(flaky(r, 'test/missing.test.js', 'test/orders.test.js'), 1, /^not a test file: test\/missing\.test\.js$/m);
  } finally { cleanup(r); }
});

test('flaky full: a file:/// URL, an absolute path and the end of one test path are normalized', () => {
  const r = scopeRepo({ ...ORDERS, 'lib/filler.test.js': FILLER_TEXT, 'test/filler.test.js': FILLER_TEXT });
  try {
    editOrders(r);
    const abs = path.join(realpathSync(r.dir), 'test', 'filler1.test.js');
    for (const name of [pathToFileURL(abs).href, abs, 'filler1.test.js', './test/filler1.test.js']) {
      const res = flaky(r, name);
      expect(res, 0);
      assert.deepEqual(outLines(res), ['rerun alone: 1 test files', 'test/filler1.test.js'], name);
    }
    expect(flaky(r, 'filler.test.js'), 1, /^not a test file: filler\.test\.js$/m);
  } finally { cleanup(r); }
});

test('normalizeFailed: a folder whose name starts with ".." is below the root; a path outside the root is not', () => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'suite-mark-norm-')));
  try {
    const testFiles = ['..cache/a.test.js'];
    assert.equal(normalizeFailed(root, path.join(root, '..cache', 'a.test.js'), testFiles), '..cache/a.test.js');
    assert.equal(normalizeFailed(root, path.join(path.dirname(root), 'a.test.js'), testFiles), null);
    assert.equal(normalizeFailed(root, path.dirname(root), testFiles), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('flaky full: a changed file with no test adds no touched test', () => {
  const r = scopeRepo({ ...ORDERS, 'NOTES.md': 'notes\n' });
  try {
    editOrders(r);
    r.put('NOTES.md', 'notes 2\n');
    expect(flaky(r, filler(1)), 0, /^rerun alone: 1 test files$/m);
  } finally { cleanup(r); }
});

test('flaky full: a test that imports the changed file is touched; one that does not may run alone', () => {
  // the filler reaches orders.js only through a helper, so its text holds no name key: only the graph touches it
  const r = scopeRepo({ ...ORDERS, [filler(1)]: "import './h.js';\n", 'test/h.js': "import '../src/feature/orders.js';\n" });
  try {
    editOrders(r);
    expect(flaky(r, filler(1)), 1, /^touched by the change: test\/filler1\.test\.js$/m);
    expect(flaky(r, filler(2)), 0, /^rerun alone: 1 test files$/m);
  } finally { cleanup(r); }
});

test('flakyFiles: scoped false counts only the change as touched; the default also counts its scoped tests', () => {
  const r = scopeRepo({ ...ORDERS, [filler(1)]: "import './h.js';\n", 'test/h.js': "import '../src/feature/orders.js';\n" });
  try {
    editOrders(r);
    r.put('test/orders.test.js', "import '../src/feature/orders';\n// edited\n");
    const root = realpathSync(r.dir);
    assert.deepEqual(flakyFiles(root, 'main', null, [filler(1)]), { reason: 'touched by the change: test/filler1.test.js' });
    assert.deepEqual(flakyFiles(root, 'main', null, [filler(1)], { scoped: false }), { rerun: ['test/filler1.test.js'] });
    // a test file of the change is touched in both
    assert.deepEqual(flakyFiles(root, 'main', null, ['test/orders.test.js']), { reason: 'touched by the change: test/orders.test.js' });
    assert.deepEqual(flakyFiles(root, 'main', null, ['test/orders.test.js'], { scoped: false }), { reason: 'touched by the change: test/orders.test.js' });
  } finally { cleanup(r); }
});

test('flaky full: a test that imports a deleted test helper is touched; another test may run alone', () => {
  const r = scopeRepo({ 'src/__tests__/setup.js': 'export const user = "Ana Example";\n', 'src/__tests__/app.test.js': "import './setup.js';\n" });
  try {
    unlinkSync(r.file('src/__tests__/setup.js'));
    expect(flaky(r, 'src/__tests__/app.test.js'), 1, /^touched by the change: src\/__tests__\/app\.test\.js$/m);
    expect(flaky(r, filler(1)), 0, /^rerun alone: 1 test files$/m);
  } finally { cleanup(r); }
});

test('flaky full: no --file, another suite or --report is a usage error', () => {
  const r = scopeRepo();
  try {
    expect(run(r, 'flaky', 'full', '--base', 'main'), 2, /usage:/);
    expect(run(r, 'flaky', 'e2e', '--base', 'main', '--file', filler(1)), 2, /usage:/);
    expect(run(r, 'flaky', 'full', '--base', 'main', '--file', filler(1), '--report', REPORT), 2, /usage:/);
    expect(run(r, 'check', 'full', '--report', REPORT, '--file', filler(1)), 2, /usage:/);
  } finally { cleanup(r); }
});

test('reuse: a merge of the base that brought only .plans/ keeps the green mark; one that brought code does not', () => {
  const r = repo();
  try {
    git(r.dir, 'add', 'src/app.js');
    git(r.dir, 'commit', '-q', '-m', 'work');
    green(r);
    git(r.dir, 'checkout', '-q', 'main');
    r.put('.plans/x.md', '# Plan\n');
    git(r.dir, 'add', '.plans/x.md');
    git(r.dir, 'commit', '-q', '-m', 'plan');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    expect(check(r), 0, /unchanged since/);
    git(r.dir, 'checkout', '-q', 'main');
    r.put('src/other.js', 'export const other = 2;\n');
    git(r.dir, 'add', 'src/other.js');
    git(r.dir, 'commit', '-q', '-m', 'other');
    git(r.dir, 'checkout', '-q', 'work');
    git(r.dir, 'merge', '-q', '--no-edit', 'main');
    expect(check(r), 1, /^changed: src\/other\.js$/m);
  } finally { cleanup(r); }
});

// pipeline.unitTestFiles: three test files import src/feature/orders; only the .spec.js file under
// src/ is in the list (the runner finds only it). Each case puts src/app.js back to its base text.
const UNIT_FILES = {
  'src/feature/orders.js': 'export const orders = 1;\n',
  'src/feature/orders.spec.js': "import './orders';\n",
  'test/live/orders.live-spec.js': "import '../../src/feature/orders';\n",
  'scripts/orders.test.mjs': "import '../src/feature/orders';\n",
};
const unitFilesAnswers = (unitTestFiles) => JSON.stringify({ pipeline: { unitTestFiles } }, null, 2) + '\n';
const SPEC_ONLY = unitFilesAnswers(['^src/.*\\.spec\\.js$']);
const listRepo = (text = SPEC_ONLY, extra = {}) => {
  const r = scopeRepo({ ...UNIT_FILES, ...(text === null ? {} : { [ANSWERS]: text }), ...extra });
  r.put('src/app.js', 'export const app = 1;\n');
  return r;
};

test('scope full: with pipeline.unitTestFiles, only the files the runner finds are scoped', () => {
  const r = listRepo();
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (1 changed files)', 'no test: none', 'src/feature/orders.spec.js']);
  } finally { cleanup(r); }
});

test('scope full: with no pipeline.unitTestFiles, or an empty list, every test file by its name is scoped', () => {
  for (const text of [null, unitFilesAnswers([])]) {
    const r = listRepo(text);
    try {
      editOrders(r);
      const res = scope(r);
      expect(res, 0);
      assert.deepEqual(outLines(res), ['scoped: 3 test files (1 changed files)', 'no test: none',
        'scripts/orders.test.mjs', 'src/feature/orders.spec.js', 'test/live/orders.live-spec.js']);
    } finally { cleanup(r); }
  }
});

test('scope full: a changed test-shaped file outside pipeline.unitTestFiles is not listed as a test itself', () => {
  const r = listRepo();
  try {
    r.put('test/live/orders.live-spec.js', "import '../../src/feature/orders';\n// two\n");
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 0 test files (1 changed files)', 'no test: test/live/orders.live-spec.js']);
  } finally { cleanup(r); }
});

test('scope full: a deleted helper outside pipeline.unitTestFiles still scopes the listed test that imports it', () => {
  const r = listRepo(SPEC_ONLY, { 'test/live/helper.live-spec.js': 'export const user = "Ana Example";\n',
    'src/feature/orders.spec.js': "import './orders';\nimport '../../test/live/helper.live-spec.js';\n" });
  try {
    unlinkSync(r.file('test/live/helper.live-spec.js'));
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (1 changed files)', 'no test: none', 'src/feature/orders.spec.js']);
  } finally { cleanup(r); }
});

test('scope full: a deleted test-shaped file outside pipeline.unitTestFiles keeps the name-key rule of any other path', () => {
  // the comment names the helper but is no import: only the name key reaches it
  const r = listRepo(SPEC_ONLY, { 'test/live/helper.live-spec.js': 'export const user = "Ana Example";\n',
    'src/feature/notes.spec.js': '// reads the helper.live-spec fixtures\n' });
  try {
    unlinkSync(r.file('test/live/helper.live-spec.js'));
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 1 test files (1 changed files)', 'no test: none', 'src/feature/notes.spec.js']);
  } finally { cleanup(r); }
});

test('scope full: a deleted test-shaped file outside pipeline.unitTestFiles that no test reaches goes on the no test line', () => {
  const r = listRepo(SPEC_ONLY, { 'test/live/old.live-spec.js': 'export const user = "Ana Example";\n' });
  try {
    unlinkSync(r.file('test/live/old.live-spec.js'));
    const res = scope(r);
    expect(res, 0);
    assert.deepEqual(outLines(res), ['scoped: 0 test files (1 changed files)', 'no test: test/live/old.live-spec.js']);
  } finally { cleanup(r); }
});

test('scope full: a file in pipeline.unitTestFiles that is also end to end stays out', () => {
  const r = listRepo(unitFilesAnswers(['^src/']), { 'src/feature/orders.e2e-spec.js': "import './orders';\n" });
  try {
    editOrders(r);
    const res = scope(r);
    expect(res, 0);
    assert.ok(!res.stdout.includes('src/feature/orders.e2e-spec.js'), res.stdout);
    assert.ok(outLines(res).includes('src/feature/orders.spec.js'), res.stdout);
  } finally { cleanup(r); }
});

test('scope full --only tests: a changed file outside pipeline.unitTestFiles exits 1; a listed test exits 0', () => {
  const r = listRepo();
  try {
    green(r);
    r.put('test/live/orders.live-spec.js', "import '../../src/feature/orders';\n// two\n");
    expect(onlyTestsScope(r), 1, /^not only test files: test\/live\/orders\.live-spec\.js$/m);
  } finally { cleanup(r); }
  const c = listRepo();
  try {
    green(c);
    c.put('src/feature/orders.spec.js', "import './orders';\n// two\n");
    const res = onlyTestsScope(c);
    expect(res, 0);
    assert.deepEqual(outLines(res).slice(1), ['no test: none', 'src/feature/orders.spec.js']);
  } finally { cleanup(c); }
});

test('scope full --only tests: a listed test that only a test outside pipeline.unitTestFiles names is not a helper', () => {
  const r = listRepo(SPEC_ONLY, { 'test/live/orders.live-spec.js': "import '../../src/feature/orders';\n// shares data with orders.spec\n" });
  try {
    green(r);
    r.put('src/feature/orders.spec.js', "import './orders';\n// two\n");
    expect(onlyTestsScope(r), 0);
  } finally { cleanup(r); }
});

test('flaky full: a test-shaped file outside pipeline.unitTestFiles is "not a test file"', () => {
  const r = listRepo();
  try {
    expect(flaky(r, 'test/live/orders.live-spec.js'), 1, /^not a test file: test\/live\/orders\.live-spec\.js$/m);
    const res = flaky(r, 'src/feature/orders.spec.js');
    expect(res, 0);
    assert.deepEqual(outLines(res), ['rerun alone: 1 test files', 'src/feature/orders.spec.js']);
  } finally { cleanup(r); }
});

test('unitTestFilesOf: [] for a missing file or field; throws on a list that is not texts and on a bad pattern', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'suite-mark-answers-'));
  try {
    assert.deepEqual(unitTestFilesOf(dir), []);
    mkdirSync(path.join(dir, '.claude'));
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: {} }));
    assert.deepEqual(unitTestFilesOf(dir), []);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { unitTestFiles: null } }));
    assert.deepEqual(unitTestFilesOf(dir), []);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { unitTestFiles: '^src/' } }));
    assert.throws(() => unitTestFilesOf(dir), /pipeline\.unitTestFiles is not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), JSON.stringify({ pipeline: { unitTestFiles: [1] } }));
    assert.throws(() => unitTestFilesOf(dir), /pipeline\.unitTestFiles is not a list of texts/);
    writeFileSync(path.join(dir, ANSWERS), unitFilesAnswers(['(']));
    assert.throws(() => unitTestFilesOf(dir), /pipeline\.unitTestFiles: "\(" is not a valid regular expression/);
    writeFileSync(path.join(dir, ANSWERS), unitFilesAnswers(['^src/.*\\.spec\\.ts$']));
    assert.deepEqual(unitTestFilesOf(dir).map(String), ['/^src\\/.*\\.spec\\.ts$/']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// the graph options of importGraph() and testsOf(): a repo where each option changes one list
const OPTS_FILES = {
  'src/a.mjs': 'export const a = 1;\n',
  'src/b.mjs': 'export const b = 1;\n',
  'lib/registry.mjs': "import '../src/a.mjs';\nimport '../src/b.mjs';\n",
  'tools/roots.mjs': "export const roots = ['src/'];\n",
  'test/a.test.mjs': "import '../src/a.mjs';\n",
  'test/helper.test.mjs': "import '../src/a.mjs';\n",
  'test/b.test.mjs': "import './helper.test.mjs';\n",
  'test/reg.test.mjs': "import '../lib/registry.mjs';\n",
  'test/roots.test.mjs': "import '../tools/roots.mjs';\n",
  'util/gamma.mjs': 'export const g = 1;\n',
  'test/key.test.mjs': "const name = 'gamma';\n",
};
const testsWith = (r, p, opts) => testsOf(r.dir, [p], [], [], opts).byPath.get(p);
// the old rule: folder links, and path-text links at every step of the walk
const OLD_RULE = { folders: true, textLinks: 'all' };

test('testsOf: the old rule gives the lists of the full graph', () => {
  const r = repo(OPTS_FILES);
  try {
    assert.deepEqual(testsWith(r, 'src/a.mjs', OLD_RULE),
      ['test/a.test.mjs', 'test/b.test.mjs', 'test/helper.test.mjs', 'test/reg.test.mjs', 'test/roots.test.mjs']);
    assert.deepEqual(testsWith(r, 'src/b.mjs', OLD_RULE), ['test/reg.test.mjs', 'test/roots.test.mjs']);
    // an empty opts object is the same as no opts
    assert.deepEqual(testsWith(r, 'src/b.mjs', {}), testsOf(r.dir, ['src/b.mjs'], []).byPath.get('src/b.mjs'));
  } finally { cleanup(r); }
});

test('testsOf: folders false drops the tests that reach the path only through a folder text (the old rule has them)', () => {
  const r = repo(OPTS_FILES);
  try {
    assert.deepEqual(testsWith(r, 'src/b.mjs', { folders: false }), ['test/reg.test.mjs']);
    assert.ok(testsWith(r, 'src/b.mjs', OLD_RULE).includes('test/roots.test.mjs'));
  } finally { cleanup(r); }
});

test('testsOf: testWalk false lists a reached test file but does not walk on through it (the old rule does)', () => {
  const r = repo(OPTS_FILES);
  try {
    const off = testsWith(r, 'src/a.mjs', { testWalk: false });
    assert.ok(off.includes('test/a.test.mjs') && off.includes('test/helper.test.mjs'), off.join(' '));
    assert.ok(!off.includes('test/b.test.mjs'), off.join(' '));
    assert.ok(testsWith(r, 'src/a.mjs', OLD_RULE).includes('test/b.test.mjs'));
  } finally { cleanup(r); }
});

test('testsOf: cut stops the walk at the given paths, but a cut path is still walked from itself', () => {
  const r = repo(OPTS_FILES);
  try {
    // the old rule: the folder text of tools/roots.mjs is the other way to src/b.mjs
    assert.deepEqual(testsWith(r, 'src/b.mjs', { ...OLD_RULE, cut: ['lib/registry.mjs'] }), ['test/roots.test.mjs']);
    assert.deepEqual(testsWith(r, 'lib/registry.mjs', { cut: ['lib/registry.mjs'] }), ['test/reg.test.mjs']);
  } finally { cleanup(r); }
});

test('testsOf: nameKey false selects no test file by the name key', () => {
  const r = repo(OPTS_FILES);
  try {
    assert.deepEqual(testsWith(r, 'util/gamma.mjs'), ['test/key.test.mjs']);
    assert.deepEqual(testsWith(r, 'util/gamma.mjs', { nameKey: false }), []);
  } finally { cleanup(r); }
});

test('importGraph: folders false in the fourth argument removes the folder links only', () => {
  const r = repo(OPTS_FILES);
  try {
    const files = git(r.dir, 'ls-files', '-z').split('\0').filter((s) => s !== '');
    assert.ok(importGraph(r.dir, files, [], { folders: true }).get('src/a.mjs').has('tools/roots.mjs'));
    const off = importGraph(r.dir, files, [], { folders: false }).get('src/a.mjs');
    assert.ok(!off.has('tools/roots.mjs'));
    assert.ok(off.has('lib/registry.mjs') && off.has('test/a.test.mjs'));
  } finally { cleanup(r); }
});

// the new rule (textLinks 'ends', no folder links): a repo where each rule changes one list
const ENDS_FILES = {
  'src/core.mjs': 'export const core = 1;\n',
  'src/use.mjs': "import './core.mjs';\n",
  // a spawned script: only the text of the path, no import
  'tools/runner.mjs': "export const script = 'src/use.mjs';\n",
  'app/registry.mjs': "import '../src/use.mjs';\n",
  'app/server.mjs': "import './registry.mjs';\n",
  // a test support file that starts the server by its path text
  'test/helpers.mjs': "import path from 'node:path';\nexport const server = path.join(dir, '..', 'app', 'server.mjs');\n",
  'test/use.test.mjs': "import '../src/use.mjs';\n",
  'test/server.test.mjs': "import './helpers.mjs';\n",
  'test/runner.test.mjs': "import '../tools/runner.mjs';\n",
  'tools/roots.mjs': "export const roots = ['src/'];\n",
  'test/roots.test.mjs': "import '../tools/roots.mjs';\n",
  'conf/settings.json': '{}\n',
  'tools/reader.mjs': "export const file = 'conf/settings.json';\n",
  'test/reader.test.mjs': "import '../tools/reader.mjs';\n",
  'test/settings.test.mjs': "export const file = 'conf/settings.json';\n",
  // so no file of tools/ is a test support file: each one has an importer that is not a test
  'app/main.mjs': "import '../tools/runner.mjs';\nimport '../tools/reader.mjs';\nimport '../tools/roots.mjs';\n",
  'lib/a.mjs': "import './b.mjs';\n",
  'lib/b.mjs': "import './a.mjs';\n",
  // a comma run after import( is no import
  'x.mjs': 'export const x = 1;\n',
  'tools/lazy.mjs': "export const load = () => import('..', 'x.mjs');\n",
};
const repoFilesOf = (r) => git(r.dir, 'ls-files', '-z').split('\0').filter((s) => s !== '');

test('testsOf, default: an import chain and a support file text link reach; a middle text link and a folder text do not', () => {
  const r = repo(ENDS_FILES);
  try {
    const list = testsWith(r, 'src/core.mjs');
    // core <- use <- use.test (imports)
    assert.ok(list.includes('test/use.test.mjs'), list.join(' '));
    // core <- use <- registry <- server <- helpers (a text in a support file) <- server.test
    assert.ok(list.includes('test/server.test.mjs'), list.join(' '));
    // the text of tools/runner.mjs is in the middle of the walk
    assert.ok(!list.includes('test/runner.test.mjs'), list.join(' '));
    // the folder text 'src/' links nothing
    assert.ok(!list.includes('test/roots.test.mjs'), list.join(' '));
  } finally { cleanup(r); }
});

test('testsOf, default: a text link at the first step of a walk from a JS path counts', () => {
  const r = repo(ENDS_FILES);
  try {
    assert.ok(testsWith(r, 'src/use.mjs').includes('test/runner.test.mjs'));
  } finally { cleanup(r); }
});

test('testsOf, default: a path the graph cannot read gets no first-step text link; a test file text still counts', () => {
  const r = repo(ENDS_FILES);
  try {
    assert.deepEqual(testsWith(r, 'conf/settings.json'), ['test/settings.test.mjs']);
  } finally { cleanup(r); }
});

test('testsOf: the old rule (folders true, textLinks all) gives the old lists', () => {
  const r = repo(ENDS_FILES);
  try {
    const core = testsWith(r, 'src/core.mjs', OLD_RULE);
    assert.ok(core.includes('test/runner.test.mjs') && core.includes('test/roots.test.mjs'), core.join(' '));
    assert.ok(core.includes('test/use.test.mjs') && core.includes('test/server.test.mjs'), core.join(' '));
    assert.deepEqual(testsWith(r, 'conf/settings.json', OLD_RULE), ['test/reader.test.mjs', 'test/settings.test.mjs']);
  } finally { cleanup(r); }
});

test('importGraph: importsOnly keeps the import links only; a comma run after import( is no import', () => {
  const r = repo(ENDS_FILES);
  try {
    const files = repoFilesOf(r);
    const imports = importGraph(r.dir, files, [], { importsOnly: true });
    assert.ok(imports.get('src/use.mjs').has('app/registry.mjs'));
    assert.ok(!imports.get('src/use.mjs').has('tools/runner.mjs'));
    assert.ok(importGraph(r.dir, files).get('src/use.mjs').has('tools/runner.mjs'));
    assert.ok(!(imports.get('x.mjs') ?? new Set()).has('tools/lazy.mjs'));
    assert.ok(importGraph(r.dir, files).get('x.mjs').has('tools/lazy.mjs'));
  } finally { cleanup(r); }
});

test('importGraph: importsOnly reads import( with block comments before the text (a bundler magic comment, also a long one) and from with many spaces as an import', () => {
  const magic = `/* webpackChunkName: "page", webpackPrefetch: true, ${'a long magic comment '.repeat(5)}*/`;
  const r = repo({
    'src/page.mjs': 'export const P = 1;\n',
    'src/router.mjs': `export const load = () => import(${magic} './page.mjs');\n`,
    'src/other.mjs': "export const o = () => run(/* no import */ './page.mjs');\n",
    // a comment longer than 512 characters, and more than 64 spaces between from and the text
    'src/huge.mjs': `export const h = () => import(/* ${'x'.repeat(600)} */ /* two */\n  './page.mjs');\n`,
    'src/wide.mjs': `export { P } from${' '.repeat(80)}\n'./page.mjs';\n`,
  });
  try {
    const importers = importGraph(r.dir, repoFilesOf(r), [], { importsOnly: true }).get('src/page.mjs') ?? new Set();
    for (const p of ['src/router.mjs', 'src/huge.mjs', 'src/wide.mjs']) assert.ok(importers.has(p), `${p}: ${[...importers].join(' ')}`);
    assert.ok(!importers.has('src/other.mjs'), [...importers].join(' '));
  } finally { cleanup(r); }
});

test('testSupportFiles: a file that only tests import is support; no test importer, another importer or a cycle is not', () => {
  const r = repo(ENDS_FILES);
  try {
    const files = repoFilesOf(r);
    const testSet = new Set(files.filter((p) => isUnitTestPath(p, [])));
    const support = testSupportFiles(importGraph(r.dir, files, [], { importsOnly: true }), testSet);
    assert.ok(support.has('test/helpers.mjs'));
    for (const p of ['app/server.mjs', 'tools/runner.mjs', 'lib/a.mjs', 'lib/b.mjs']) assert.ok(!support.has(p), p);
  } finally { cleanup(r); }
});

test('testsOf, default: cut and testWalk work with the new rule', () => {
  const r = repo(ENDS_FILES);
  try {
    assert.ok(!testsWith(r, 'src/core.mjs', { cut: ['app/registry.mjs'] }).includes('test/server.test.mjs'));
    assert.ok(testsWith(r, 'src/core.mjs', { testWalk: false }).includes('test/use.test.mjs'));
  } finally { cleanup(r); }
});

test('isUnitTestPath: the third argument (pipeline.unitTestFiles) narrows the test files', () => {
  assert.equal(isUnitTestPath('src/a.spec.ts', [], [/^src\//]), true);
  assert.equal(isUnitTestPath('test/live/a.live-spec.ts', [], [/^src\//]), false);
  assert.equal(isUnitTestPath('src/a.ts', [], [/^src\//]), false);
  assert.equal(isUnitTestPath('test/live/a.live-spec.ts', []), true);
});
