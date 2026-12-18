// Tests of testTmpDir() in test/test-tmp.mjs (issue #322). Each case makes its own outer throwaway folder below the
// system temp folder and passes it (or a child) as root, so no case changes process.env.TMPDIR.
//
//   node --test test/test-tmp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync, rmSync, realpathSync, existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testTmpDir } from './test-tmp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const caseDir = () => mkdtempSync(path.join(os.tmpdir(), 'test-tmp-case-'));
const rm = (...dirs) => { for (const d of dirs) if (d) rmSync(d, { recursive: true, force: true }); };
const FAKE = "#!/usr/bin/env node\nrequire('fs'); console.log('ok')\n";

test('testTmpDir gives a new real folder below a clean temp folder', () => {
  const c = caseDir();
  let a, b;
  try {
    const real = realpathSync(c);
    a = testTmpDir('tt-a-', c);
    b = testTmpDir('tt-a-', c);
    assert.ok(existsSync(a) && statSync(a).isDirectory());
    assert.equal(realpathSync(a), a);
    assert.ok(a.startsWith(real + path.sep));
    assert.ok(path.basename(a).startsWith('tt-a-'));
    assert.notEqual(a, b);
  } finally { rm(a, b, c); }
});

test('testTmpDir refuses a temp folder below a package.json', () => {
  const c = caseDir();
  try {
    writeFileSync(path.join(c, 'package.json'), '{"type":"module"}');
    const root = path.join(c, 'tmp');
    mkdirSync(root);
    assert.throws(() => testTmpDir('tt-', root), (e) =>
      e.message.includes('test folders must be outside a project') && e.message.includes(realpathSync(c)) && e.message.includes('package.json'));
    assert.deepEqual(readdirSync(root), []);
  } finally { rm(c); }
});

test('testTmpDir refuses a root that holds package.json itself', () => {
  const c = caseDir();
  try {
    writeFileSync(path.join(c, 'package.json'), '{}');
    assert.throws(() => testTmpDir('tt-', c), (e) => e.message.includes('is inside ' + realpathSync(c) + ' (it has package.json)'));
    assert.deepEqual(readdirSync(c), ['package.json']);
  } finally { rm(c); }
});

test('testTmpDir refuses a temp folder inside a git work tree, also with a .git file', () => {
  const c = caseDir();
  const c2 = caseDir();
  try {
    mkdirSync(path.join(c, '.git'));
    const root = path.join(c, 'a', 'b');
    mkdirSync(root, { recursive: true });
    assert.throws(() => testTmpDir('tt-', root), /is inside .* \(it has \.git\)/);
    assert.deepEqual(readdirSync(root), []);
    // a git worktree has a .git file, not a folder
    writeFileSync(path.join(c2, '.git'), 'gitdir: x');
    assert.throws(() => testTmpDir('tt-', c2), (e) => e.message.includes(realpathSync(c2) + ' (it has .git)'));
  } finally { rm(c, c2); }
});

test('testTmpDir with a root that does not exist throws ENOENT', () => {
  const c = caseDir();
  try {
    assert.throws(() => testTmpDir('tt-', path.join(c, 'missing')), { code: 'ENOENT' });
  } finally { rm(c); }
});

test('the #322 chain: a CommonJS fake below a type module package.json fails, and the same fake in a folder from testTmpDir runs', () => {
  const c = caseDir();
  let good;
  try {
    writeFileSync(path.join(c, 'package.json'), '{"type":"module"}');
    const x = path.join(c, 'tmp', 'x');
    mkdirSync(x, { recursive: true });
    writeFileSync(path.join(x, 'gh'), FAKE, { mode: 0o755 });
    assert.throws(() => execFileSync(path.join(x, 'gh'), [], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
      (e) => /require is not defined|ERR_UNKNOWN_FILE_EXTENSION/.test(String(e.stderr)));
    good = testTmpDir('fake-');
    writeFileSync(path.join(good, 'gh'), FAKE, { mode: 0o755 });
    assert.equal(execFileSync(path.join(good, 'gh'), [], { encoding: 'utf8' }).trim(), 'ok');
  } finally { rm(good, c); }
});

// The harnesses pass with the default temp folder either way, so only their text shows that they use the guard.
const HARNESSES = {
  'apps/dashboard/features/watcher/watcher-helpers.mjs': ['plans-watch-test-'],
  'apps/dashboard/features/conductor/conductor-helpers.mjs': ['conductor-test-'],
  'apps/dashboard/test/dashboard-helpers.mjs': ['plans-dash-test-'],
  'apps/scout/test/scout.test.mjs': ['scout-test-'],
  'test/bootstrap-collect-run.test.mjs': ['bootstrap-collect-test-'],
  'test/bootstrap-upgrade-run.test.mjs': ['bootstrap-upgrade-test-', 'bootstrap-upgrade-checks-'],
};
// two repoChecks cases of bootstrap-upgrade-run.test.mjs run no script file and keep a plain folder with this prefix
const ALSO_PLAIN = new Set(['bootstrap-upgrade-checks-']);

test('each harness that runs fake tools or script files makes its folder with testTmpDir() (issue #322)', () => {
  for (const [file, prefixes] of Object.entries(HARNESSES)) {
    const text = readFileSync(path.join(ROOT, file), 'utf8');
    for (const p of prefixes) {
      assert.ok(text.includes("testTmpDir('" + p + "')"), file + ': testTmpDir for ' + p);
      if (!ALSO_PLAIN.has(p)) assert.ok(!text.includes("os.tmpdir(), '" + p + "'"), file + ': no plain temp folder for ' + p);
    }
  }
});

test('the watcher and conductor harnesses wait for the watcher lock in before() and restartMain() (issue #322)', () => {
  const block = (text, start) => {
    const i = text.indexOf(start);
    assert.ok(i >= 0, 'finds ' + start);
    return text.slice(i, text.indexOf('\n}', i));
  };
  for (const file of ['apps/dashboard/features/watcher/watcher-helpers.mjs', 'apps/dashboard/features/conductor/conductor-helpers.mjs']) {
    const text = readFileSync(path.join(ROOT, file), 'utf8');
    for (const start of ['const restartMain = async', 'before(async () => {']) {
      const b = block(text, start);
      assert.ok(b.includes('await holdLock();'), file + ': ' + start + ' waits with holdLock()');
      assert.ok(!b.includes('await tick();'), file + ': ' + start + ' asks no single tick');
    }
  }
});

test('the watcher harness after() ends the chats only when before() set a home (issue #322)', () => {
  const text = readFileSync(path.join(ROOT, 'apps/dashboard/features/watcher/watcher-helpers.mjs'), 'utf8');
  const i = text.indexOf('after(async () => {');
  assert.ok(i >= 0, 'finds after()');
  const b = text.slice(i, text.indexOf('\n});', i));
  const guard = b.indexOf('if (home) {');
  assert.ok(guard >= 0, 'after() checks home');
  assert.ok(guard < b.indexOf('path.join(home'), 'after() reads home only inside the check');
});
