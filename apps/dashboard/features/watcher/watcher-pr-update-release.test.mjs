// PR update of a project whose release sets the version (`changelog.versionBy: "release"` in .claude/bootstrap.json).
import { test } from 'node:test';
import path from 'node:path';
import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { assert, git, ticks, register, unregister, setPrs, seen, prWorld, prBranch, mergeOnOrigin, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates } from './watcher-helpers.mjs';

const ANSWERS = '.claude/bootstrap.json';
const byRelease = (versionFile) => JSON.stringify({ changelog: { versionBy: 'release', versionFile, validateCmd: 'node check.mjs' } }) + '\n';

/** Merges PR #40 (branch `a`, a release PR) while PR #41 (branch `b`) is open, and gives the first pr-update event. */
const mergeRelease = async (w, a, b) => {
  setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
  register([w.entry]);
  await seen(w.name);
  mergeOnOrigin(w, 'auto/pr-a');
  setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
  return (await waitPrUpdates(w.name, 1))[0];
};

test("PR update, release mode: an open PR with an old raise gets the base's version", async () => {
  const w = prWorld('pu-release', { files: { [ANSWERS]: byRelease('package.json') } });
  try {
    const ev = await mergeRelease(w, prBranch(w, 'auto/pr-a', { version: '1.6.0' }), prBranch(w, 'auto/pr-b', { version: '1.5.0' }));
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.6.0');
    assert.equal(pkgAt(w, 'auto/pr-b').version, '1.6.0');
    assert.equal(lockAt(w, 'auto/pr-b').packages[''].version, '1.6.0');
    assert.equal(git(w.origin, 'log', '-1', '--format=%s', 'auto/pr-b'), 'chore: merge main into auto/pr-b, version 1.6.0');
  } finally { unregister([w.name]); }
});

test('PR update, release mode: the version file comes from the answers, the root package.json stays', async () => {
  const web = 'web/package.json', webPkg = (v) => JSON.stringify({ name: 'web', version: v }, null, 2) + '\n';
  const w = prWorld('pu-release-web', { files: { [ANSWERS]: byRelease(web), [web]: webPkg('2.0.0') } });
  try {
    const ev = await mergeRelease(w, prBranch(w, 'auto/pr-a', { file: web, text: webPkg('2.2.0') }), prBranch(w, 'auto/pr-b', { file: web, text: webPkg('2.1.0') }));
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '2.2.0');
    assert.equal(JSON.parse(git(w.origin, 'show', 'auto/pr-b:' + web)).version, '2.2.0');
    assert.equal(pkgAt(w, 'auto/pr-b').version, '1.4.0');
  } finally { unregister([w.name]); }
});

test('PR update: a package-lock.json that is a symbolic link is a version stop; the file outside the worktree stays the same', async () => {
  const web = 'web/package.json', webPkg = (v) => JSON.stringify({ name: 'web', version: v }, null, 2) + '\n';
  const w = prWorld('pu-release-link', { files: { [ANSWERS]: byRelease(web), [web]: webPkg('2.0.0') } });
  try {
    const outside = w.scratch + '-outside.json', text = JSON.stringify({ packages: { web: { version: '9.9.9' } } }, null, 2) + '\n';
    writeFileSync(outside, text);
    const a = prBranch(w, 'auto/pr-a', { file: web, text: webPkg('2.2.0') });
    prBranch(w, 'auto/pr-b', { file: web, text: webPkg('2.1.0') });
    const lock = path.join(w.scratch, 'package-lock.json');
    rmSync(lock);
    symlinkSync(outside, lock);
    git(w.scratch, 'commit', '-qam', 'link the lock file');
    git(w.scratch, 'push', '-q', 'origin', 'auto/pr-b');
    const b = git(w.scratch, 'rev-parse', 'HEAD');
    const ev = await mergeRelease(w, a, b);
    assert.deepEqual([ev.result, ev.kind, ev.number], ['stopped', 'version', 41], JSON.stringify(ev));
    assert.match(ev.reason, /package-lock\.json is a symbolic link/);
    assert.equal(readFileSync(outside, 'utf8'), text);
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

const STOPS = [['a broken answers file', 'pu-release-broken', '{ broken\n', /bootstrap\.json is not a JSON object/],
  ['a release version file that is not a package.json', 'pu-release-kind', byRelease('pyproject.toml'), /the version file pyproject\.toml is not a package\.json/]];
for (const [what, name, answers, want] of STOPS) test(`PR update: ${what} on the base is one version stop, with no push`, async () => {
  const w = prWorld(name, { files: { [ANSWERS]: answers } });
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const ev = await mergeRelease(w, prBranch(w, 'auto/pr-a', { version: '1.6.0' }), b);
    assert.deepEqual([ev.result, ev.kind, ev.number], ['stopped', 'version', null]);
    assert.match(ev.reason, want);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 1);
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});
