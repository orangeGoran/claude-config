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
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync, symlinkSync, unlinkSync, renameSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { entryOf, versionlessText, markPath, coveredPaths, e2ePathsOf } from './suite-mark.mjs';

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

test('covers takes only the suite e2e and no --base or --version-file', () => {
  const r = e2eRepo();
  try {
    greenE2e(r);
    expect(run(r, 'covers', 'full', '--report', REPORT), 2, /usage:/);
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
