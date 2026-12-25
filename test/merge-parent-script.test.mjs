// End-to-end tests of skills/merge-parent/merge-parent.mjs on throwaway git repos: a bare origin, a clone on a
// branch, and a fake `gh` on PATH (no PR, or an OPEN / MERGED PR with a base). No network, no real gh.
//   node --test test/merge-parent-script.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, chmodSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../skills/merge-parent/merge-parent.mjs', import.meta.url));
const ENV = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example',
  GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  // the test submodules are local folders: git refuses the file protocol for submodules by default
  GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.file.allow', GIT_CONFIG_VALUE_0: 'always' };

/**
 * Makes origin (bare), a `main` with package.json 1.4.0, and a clone. `pr`: null (no PR) or `{ state, base }`.
 * `answers`: the text of `.claude/bootstrap.json`. `release` makes a repo whose release sets the version: the answers
 * name `release.file`, there is no changelog-validate.mjs, and `changelog.d/AGENTS.md` names `node check.mjs` with the
 * code `release.check` (no such line with `release.doc: false`).
 */
function setup({ pr = null, versionFile = "'package.json'", labels = [], answers = null, release = null } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'merge-parent-'));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  const ghText = pr
    ? `#!/bin/sh\ncase "$*" in *"--jq .state"*) echo ${pr.state};; *) echo '{"number":7,"baseRefName":"${pr.base}","labels":${JSON.stringify(labels.map((name) => ({ name })))},"state":"${pr.state}"}';; esac\n`
    : '#!/bin/sh\necho \'no pull requests found for branch "x"\' >&2\nexit 1\n';
  writeFileSync(path.join(bin, 'gh'), ghText);
  chmodSync(path.join(bin, 'gh'), 0o755);
  const env = { ...process.env, ...ENV, PATH: bin + ':' + process.env.PATH };
  const sh = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, 'git ' + args.join(' ') + ': ' + r.stderr);
    return r.stdout.trim();
  };
  const origin = path.join(dir, 'origin.git'), work = path.join(dir, 'work');
  sh(dir, 'init', '--quiet', '--bare', '-b', 'main', origin);
  sh(dir, 'clone', '--quiet', origin, work);
  const put = (f, t) => { mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); writeFileSync(path.join(work, f), t); };
  put('package.json', '{\n  "name": "demo",\n  "version": "1.4.0"\n}\n');
  if (release) {
    const { file = 'package.json', check = "console.log('PASS');\n", doc = true, files = {} } = release;
    put('.claude/bootstrap.json', JSON.stringify({ changelog: { versionBy: 'release', versionFile: file, validateCmd: 'node check.mjs' } }) + '\n');
    put('changelog.d/AGENTS.md', doc ? '- Check: `node check.mjs` must print PASS.\n' : '# Changelog\n');
    put('check.mjs', check);
    for (const [f, t] of Object.entries(files)) put(f, t);
  } else put('.claude/scripts/changelog-validate.mjs', `const VERSION_FILE = ${versionFile};\nconsole.log('Changelog check: PASS');\n`);
  if (answers !== null) put('.claude/bootstrap.json', answers);
  put('a.txt', 'one\ntwo\nthree\n');
  sh(work, 'add', '-A');
  sh(work, 'commit', '--quiet', '-m', 'init');
  sh(work, 'push', '--quiet', '-u', 'origin', 'main');
  sh(work, 'checkout', '--quiet', '-b', 'auto/demo');
  const runIn = (cwd, ...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const runScript = (...args) => runIn(work, ...args);
  /** Commits a change on main through a second clone and pushes it, as another merged PR would. */
  const onMain = (f, t, msg = 'main change') => {
    const other = path.join(dir, 'other');
    rmSync(other, { recursive: true, force: true });
    sh(dir, 'clone', '--quiet', '-b', 'main', origin, other);
    writeFileSync(path.join(other, f), t);
    sh(other, 'commit', '--quiet', '-am', msg);
    sh(other, 'push', '--quiet', 'origin', 'main');
  };
  return { dir, work, put, sh, runScript, runIn, onMain, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const pkg = (v) => `{\n  "name": "demo",\n  "version": "${v}"\n}\n`;

test('a clean merge with a version step is committed and pushed with the next version', () => {
  const t = setup({ pr: { state: 'OPEN', base: 'main' } });
  try {
    t.put('package.json', pkg('1.5.0'));
    t.put('b.txt', 'branch file\n');
    t.sh(t.work, 'add', '-A');
    t.sh(t.work, 'commit', '--quiet', '-m', 'feat: branch');
    t.onMain('package.json', pkg('1.5.0'));
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /RESULT: pushed/);
    assert.match(r.out, /version: 1\.5\.0 -> 1\.6\.0/);
    assert.equal(JSON.parse(readFileSync(path.join(t.work, 'package.json'), 'utf8')).version, '1.6.0');
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD'), t.sh(t.work, 'rev-parse', 'origin/auto/demo'), 'the merge is on origin');
    assert.equal(t.sh(t.work, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').length, 3, 'a merge commit');
  } finally { t.done(); }
});

test('a real conflict leaves the merge open (exit 2); --finish with a message commits and pushes', () => {
  const t = setup({ pr: { state: 'OPEN', base: 'main' } });
  try {
    t.put('a.txt', 'one\nbranch\nthree\n');
    t.sh(t.work, 'commit', '--quiet', '-am', 'branch edit');
    t.sh(t.work, 'push', '--quiet', '-u', 'origin', 'auto/demo');
    t.onMain('a.txt', 'one\nmain\nthree\n');
    const r = t.runScript();
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /Update: main → auto\/demo \(PR #7, OPEN\)/, 'the parent comes from the PR base');
    assert.match(r.out, /Conflicts \(1\)[\s\S]*a\.txt/);
    const early = t.runScript('--finish', '-m', 'x');
    assert.equal(early.code, 1);
    assert.match(early.out, /conflict markers are left in: a\.txt/);
    t.put('a.txt', 'one\nmain\nbranch\nthree\n');
    const f = t.runScript('--finish', '-m', 'chore: merge main, keep both lines');
    assert.equal(f.code, 0, f.out);
    assert.equal(t.sh(t.work, 'log', '-1', '--format=%s'), 'chore: merge main, keep both lines');
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD'), t.sh(t.work, 'rev-parse', 'origin/auto/demo'));
  } finally { t.done(); }
});

test('a merged PR stops the push; the merge commit stays local', () => {
  const t = setup({ pr: { state: 'MERGED', base: 'main' } });
  try {
    t.put('b.txt', 'x\n');
    t.sh(t.work, 'add', '-A');
    t.sh(t.work, 'commit', '--quiet', '-m', 'b');
    t.onMain('a.txt', 'changed\n');
    const r = t.runScript();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /PR #7 is MERGED: no push/);
    assert.equal(spawnSync('git', ['ls-remote', '--heads', 'origin', 'auto/demo'], { cwd: t.work, encoding: 'utf8' }).stdout, '');
  } finally { t.done(); }
});

test('uncommitted changes stop before any fetch or merge', () => {
  const t = setup();
  try {
    t.put('a.txt', 'dirty\n');
    const r = t.runScript('main');
    assert.equal(r.code, 1);
    assert.match(r.out, /uncommitted changes/);
    assert.equal(spawnSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: t.work }).status, 1);
  } finally { t.done(); }
});

test('edited files inside a submodule do not stop the merge; a moved submodule pointer does', () => {
  const t = setup();
  try {
    // A submodule repo with one file, added to the branch (like `contracts/`).
    const sub = path.join(t.dir, 'sub');
    t.sh(t.dir, 'init', '--quiet', '-b', 'main', sub);
    writeFileSync(path.join(sub, 'openapi.yml'), 'v: 1\n');
    t.sh(sub, 'add', '-A');
    t.sh(sub, 'commit', '--quiet', '-m', 'sub init');
    t.sh(t.work, '-c', 'protocol.file.allow=always', 'submodule', 'add', '--quiet', sub, 'contracts');
    t.put('package.json', pkg('1.5.0'));
    t.sh(t.work, 'add', 'package.json');
    t.sh(t.work, 'commit', '--quiet', '-m', 'add contracts');
    t.onMain('package.json', pkg('1.5.0'));
    // Generated output edits a file inside the submodule; the pointer stays.
    writeFileSync(path.join(t.work, 'contracts', 'openapi.yml'), 'v: 2\n');
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /submodule has edited files/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(readFileSync(path.join(t.work, 'contracts', 'openapi.yml'), 'utf8'), 'v: 2\n', 'the edit stays');
    // A moved pointer (a new commit inside the submodule) still stops.
    t.sh(path.join(t.work, 'contracts'), 'commit', '--quiet', '-am', 'move pointer');
    const r2 = t.runScript('main');
    assert.equal(r2.code, 1);
    assert.match(r2.out, /uncommitted changes/);
  } finally { t.done(); }
});

/**
 * Makes a branch with the submodule `contracts` at c1 (pushed), then a second clone moves the pointer of the remote
 * branch to c2 (as the Contracts Sync CI does), and main gets an unrelated change. With `pushSub: false`, c2 never
 * reaches the submodule's origin, so `git submodule update` cannot check it out. Gives c1 and c2.
 */
function pointerAhead(t, { pushSub = true } = {}) {
  const sub = path.join(t.dir, 'sub');
  t.sh(t.dir, 'init', '--quiet', '-b', 'main', sub);
  writeFileSync(path.join(sub, 'openapi.yml'), 'v: 1\n');
  t.sh(sub, 'add', '-A');
  t.sh(sub, 'commit', '--quiet', '-m', 'sub init');
  const c1 = t.sh(sub, 'rev-parse', 'HEAD');
  t.sh(t.work, 'submodule', 'add', '--quiet', sub, 'contracts');
  t.sh(t.work, 'commit', '--quiet', '-m', 'add contracts');
  t.sh(t.work, 'push', '--quiet', '-u', 'origin', 'auto/demo');
  const ci = path.join(t.dir, 'ci');
  t.sh(t.dir, 'clone', '--quiet', '--recurse-submodules', '-b', 'auto/demo', path.join(t.dir, 'origin.git'), ci);
  writeFileSync(path.join(ci, 'contracts', 'openapi.yml'), 'v: 2\n');
  t.sh(path.join(ci, 'contracts'), 'commit', '--quiet', '-am', 'sync');
  const c2 = t.sh(path.join(ci, 'contracts'), 'rev-parse', 'HEAD');
  if (pushSub) t.sh(path.join(ci, 'contracts'), 'push', '--quiet', 'origin', 'HEAD:refs/heads/sync');
  t.sh(ci, 'commit', '--quiet', '-am', 'chore: sync contracts');
  t.sh(ci, 'push', '--quiet', 'origin', 'auto/demo');
  t.onMain('a.txt', 'changed on main\n');
  return { c1, c2 };
}

test('a branch whose pointer is ahead of the submodule checkout keeps its pointer after the merge', () => {
  const t = setup();
  try {
    const { c2 } = pointerAhead(t);
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Fast-forwarded/);
    assert.match(r.out, /Submodules moved to the commit of the branch: contracts/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD:contracts'), c2, 'the merge keeps the branch pointer');
    assert.equal(t.sh(t.work, 'rev-parse', 'origin/auto/demo:contracts'), c2, 'the pushed merge keeps it');
    assert.equal(t.sh(path.join(t.work, 'contracts'), 'rev-parse', 'HEAD'), c2, 'the checkout follows the pointer');
  } finally { t.done(); }
});

test('a submodule checkout that cannot move: the merge still keeps the branch pointer (git add skips the submodule)', () => {
  const t = setup();
  try {
    const { c1, c2 } = pointerAhead(t, { pushSub: false });
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /cannot check out the branch commit in contracts/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD:contracts'), c2, 'the merge keeps the branch pointer');
    assert.equal(t.sh(path.join(t.work, 'contracts'), 'rev-parse', 'HEAD'), c1, 'the checkout stays old');
  } finally { t.done(); }
});

test('a conflicted submodule pointer is listed as a conflict (no EISDIR crash); --finish commits the resolved pointer', () => {
  const t = setup();
  try {
    const sub = path.join(t.dir, 'sub');
    t.sh(t.dir, 'init', '--quiet', '-b', 'main', sub);
    writeFileSync(path.join(sub, 'openapi.yml'), 'v: 1\n');
    t.sh(sub, 'add', '-A');
    t.sh(sub, 'commit', '--quiet', '-m', 'sub init');
    // two commits of the submodule that do not contain each other: git cannot merge the pointers by itself
    const side = (name) => {
      t.sh(sub, 'checkout', '--quiet', '-b', name, 'main');
      writeFileSync(path.join(sub, name + '.yml'), 'v: 2\n');
      t.sh(sub, 'add', '-A');
      t.sh(sub, 'commit', '--quiet', '-m', name);
      return t.sh(sub, 'rev-parse', 'HEAD');
    };
    const ours = side('ours'), theirs = side('theirs');
    const pin = (sha, msg) => {
      t.sh(path.join(t.work, 'contracts'), 'fetch', '--quiet', 'origin');
      t.sh(path.join(t.work, 'contracts'), 'checkout', '--quiet', sha);
      t.sh(t.work, 'commit', '--quiet', '-am', msg);
    };
    t.sh(t.work, 'checkout', '--quiet', 'main');
    t.sh(t.work, 'submodule', 'add', '--quiet', sub, 'contracts');
    t.sh(path.join(t.work, 'contracts'), 'checkout', '--quiet', 'main');
    t.sh(t.work, 'add', '-A');
    t.sh(t.work, 'commit', '--quiet', '-m', 'add contracts');
    t.sh(t.work, 'checkout', '--quiet', '-B', 'sprint/demo');
    pin(ours, 'pin ours');
    t.sh(t.work, 'push', '--quiet', '-u', 'origin', 'sprint/demo');
    t.sh(t.work, 'checkout', '--quiet', 'main');
    pin(theirs, 'pin theirs');
    t.sh(t.work, 'push', '--quiet', 'origin', 'main');
    t.sh(t.work, 'checkout', '--quiet', 'sprint/demo');
    t.sh(t.work, 'submodule', 'update', '--quiet');
    const r = t.runScript('main');
    assert.doesNotMatch(r.out, /EISDIR/);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /Conflicts \(1\)[\s\S]*contracts/);
    assert.match(r.out, /RESULT: conflicts/);
    t.sh(path.join(t.work, 'contracts'), 'checkout', '--quiet', theirs);
    const f = t.runScript('--finish', '-m', 'chore: merge main, take its contracts');
    assert.equal(f.code, 0, f.out);
    assert.equal(t.sh(t.work, 'rev-parse', 'origin/sprint/demo:contracts'), theirs);
  } finally { t.done(); }
});

test('already up to date: nothing to merge, the unpushed branch commits are pushed', () => {
  const t = setup();
  try {
    t.put('b.txt', 'x\n');
    t.sh(t.work, 'add', '-A');
    t.sh(t.work, 'commit', '--quiet', '-m', 'b');
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Already up to date with main/);
    assert.match(r.out, /RESULT: pushed/);
  } finally { t.done(); }
});

test('a version-only conflict is solved by the version rule, with no agent', () => {
  const t = setup({ pr: { state: 'OPEN', base: 'main' } });
  try {
    t.put('package.json', pkg('1.4.1'));
    t.sh(t.work, 'commit', '--quiet', '-am', 'fix: branch');
    t.onMain('package.json', pkg('1.5.0'));
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Only the version lines conflicted/);
    assert.equal(JSON.parse(readFileSync(path.join(t.work, 'package.json'), 'utf8')).version, '1.5.1');
  } finally { t.done(); }
});

test('a changelog x line that is not a version or missing-entry line stops the push', () => {
  const t = setup({ pr: { state: 'OPEN', base: 'main' } });
  try {
    t.put('.claude/scripts/changelog-validate.mjs', "const VERSION_FILE = 'package.json';\nconsole.log('Changelog check: FAIL\\n  x changelog.d/a.yaml does not parse');\n");
    t.sh(t.work, 'commit', '--quiet', '-am', 'broken entry');
    t.onMain('a.txt', 'changed\n');
    const r = t.runScript('main');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /x changelog\.d\/a\.yaml does not parse/);
    assert.match(r.out, /blocks the push/);
    assert.equal(spawnSync('git', ['ls-remote', '--heads', 'origin', 'auto/demo'], { cwd: t.work, encoding: 'utf8' }).stdout, '');
  } finally { t.done(); }
});

test('a new worktree with a submodule that is not checked out: the script checks it out, then the changelog check runs', () => {
  const t = setup({ pr: { state: 'OPEN', base: 'main' } });
  try {
    const sub = path.join(t.dir, 'sub');
    t.sh(t.dir, 'init', '--quiet', '-b', 'main', sub);
    writeFileSync(path.join(sub, 'cli.txt'), 'contracts cli\n');
    t.sh(sub, 'add', '-A');
    t.sh(sub, 'commit', '--quiet', '-m', 'sub init');
    t.sh(t.work, 'submodule', 'add', '--quiet', sub, 'contracts');
    // the changelog check reads a file inside the submodule, as `pnpm changelog:validate` loads contracts/changelog/
    t.put('.claude/scripts/changelog-validate.mjs', "import { readFileSync } from 'node:fs';\nconst VERSION_FILE = 'package.json';\n"
      + "readFileSync('contracts/cli.txt');\nconsole.log('Changelog check: PASS');\n");
    t.sh(t.work, 'add', '-A');
    t.sh(t.work, 'commit', '--quiet', '-m', 'add contracts');
    // a second worktree of the branch: git leaves its submodule folder empty
    t.sh(t.work, 'checkout', '--quiet', 'main');
    const wt = path.join(t.dir, 'wt');
    t.sh(t.work, 'worktree', 'add', '--quiet', wt, 'auto/demo');
    assert.match(t.sh(wt, 'submodule', 'status'), /^-/, 'the submodule is not checked out');
    const r = t.runIn(wt, 'main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Submodules not checked out: contracts/);
    assert.match(r.out, /changelog check \(.*\): PASS/);
    assert.match(r.out, /RESULT: pushed/);
    assert.doesNotMatch(t.sh(wt, 'submodule', 'status'), /^-/, 'the submodule is checked out');
  } finally { t.done(); }
});

test('a sprint branch with no PR and no changelog entry: no changelog check, no version step, the merge is pushed', () => {
  const t = setup();
  try {
    // the changelog check of the repo fails on a sprint branch: no own entry, the version equals the parent's
    t.put('.claude/scripts/changelog-validate.mjs', "const VERSION_FILE = 'package.json';\n"
      + "console.log('Changelog check: FAIL\\n  x the branch adds no file under changelog.d/\\n  x version 1.5.0 is not greater than 1.5.0');\n");
    t.sh(t.work, 'commit', '--quiet', '-am', 'chore: failing gate');
    t.sh(t.work, 'push', '--quiet', 'origin', 'auto/demo:main');
    t.sh(t.work, 'checkout', '--quiet', '-b', 'sprint/demo-2');
    t.sh(t.work, 'push', '--quiet', '-u', 'origin', 'sprint/demo-2');
    t.onMain('package.json', pkg('1.5.0'), 'chore: release 1.5.0');
    t.onMain('a.txt', 'changed on main\n');
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /changelog check: skipped \(sprint branch\)/);
    assert.doesNotMatch(r.out, /is not greater than/, 'the changelog check did not run');
    assert.match(r.out, /version: kept 1\.5\.0 .*no version step: sprint branch/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(JSON.parse(readFileSync(path.join(t.work, 'package.json'), 'utf8')).version, '1.5.0', 'the parent\'s version, no step');
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD'), t.sh(t.work, 'rev-parse', 'origin/sprint/demo-2'), 'the merge is on origin');
    assert.equal(t.sh(t.work, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').length, 3, 'a merge commit');
  } finally { t.done(); }
});

test('a branch with no PR: no changelog check, no version step', () => {
  const t = setup();
  try {
    t.put('.claude/scripts/changelog-validate.mjs', "const VERSION_FILE = 'package.json';\nconsole.log('Changelog check: FAIL\\n  x other');\n");
    t.put('package.json', pkg('1.5.0'));
    t.sh(t.work, 'commit', '--quiet', '-am', 'feat: branch');
    t.onMain('package.json', pkg('1.5.0'));
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /changelog check: skipped \(no PR\)/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(JSON.parse(readFileSync(path.join(t.work, 'package.json'), 'utf8')).version, '1.5.0');
  } finally { t.done(); }
});

const OPEN = { state: 'OPEN', base: 'main' };
const versionOf = (t, file = 'package.json') => JSON.parse(readFileSync(path.join(t.work, file), 'utf8')).version;
/** The commit of `branch` on origin, or '' when nothing was pushed. */
const onOrigin = (t, branch = 'auto/demo') => t.sh(t.work, 'ls-remote', '--heads', 'origin', branch).split('\t')[0];
/** Commits the version `v` on the current branch, and another version on main. */
const bothMove = (t, mine, theirs, file = 'package.json') => {
  t.put(file, pkg(mine));
  t.sh(t.work, 'commit', '--quiet', '-am', 'feat: branch');
  t.onMain(file, pkg(theirs), 'chore: release ' + theirs);
};
const commitFile = (t) => {
  t.put('b.txt', 'x\n');
  t.sh(t.work, 'add', '-A');
  t.sh(t.work, 'commit', '--quiet', '-m', 'b');
};

test('release mode: both sides moved the version, so the parent\'s version is written and pushed', () => {
  const t = setup({ pr: OPEN, release: {} });
  try {
    bothMove(t, '1.5.0', '1.6.0');
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Only the version lines conflicted/);
    assert.match(r.out, /version: 1\.5\.0 -> 1\.6\.0 \(the parent's version: the release sets it;/);
    assert.match(r.out, /node check\.mjs\): PASS/);
    assert.match(r.out, /RESULT: pushed/);
    assert.equal(versionOf(t), '1.6.0');
    assert.equal(onOrigin(t), t.sh(t.work, 'rev-parse', 'HEAD'));
  } finally { t.done(); }
});

test('a package-lock.json that is a symbolic link stops the version write; the file outside the repo stays the same', () => {
  const t = setup({ pr: OPEN, release: {} });
  try {
    const outside = path.join(t.dir, 'outside.json'), text = JSON.stringify({ version: '9.9.9', packages: { '': { version: '9.9.9' } } }, null, 2) + '\n';
    writeFileSync(outside, text);
    symlinkSync(outside, path.join(t.work, 'package-lock.json'));
    t.sh(t.work, 'add', 'package-lock.json');
    bothMove(t, '1.5.0', '1.6.0');
    const r = t.runScript('main');
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /package-lock\.json is a symbolic link/);
    assert.equal(readFileSync(outside, 'utf8'), text);
    assert.equal(onOrigin(t), '');
  } finally { t.done(); }
});

test('release mode: --finish after a real conflict sets the parent\'s version', () => {
  const t = setup({ pr: OPEN, release: {} });
  try {
    t.put('a.txt', 'one\nbranch\nthree\n');
    bothMove(t, '1.5.0', '1.6.0');
    t.onMain('a.txt', 'one\nmain\nthree\n');
    const r = t.runScript('main');
    assert.equal(r.code, 2, r.out);
    t.put('a.txt', 'one\nmain\nbranch\nthree\n');
    t.put('package.json', pkg('1.5.0'));
    const f = t.runScript('--finish', '-m', 'chore: merge main, keep both lines');
    assert.equal(f.code, 0, f.out);
    assert.equal(versionOf(t), '1.6.0');
    assert.equal(onOrigin(t), t.sh(t.work, 'rev-parse', 'HEAD'));
  } finally { t.done(); }
});

test('a sprint branch with a higher version: the parent wins in the release mode, the branch keeps it in the default mode', () => {
  for (const [release, want] of [[{}, '1.5.0'], [null, '1.9.0']]) {
    const t = setup({ release });
    try {
      t.sh(t.work, 'checkout', '--quiet', '-b', 'sprint/demo');
      bothMove(t, '1.9.0', '1.5.0');
      const r = t.runScript('main');
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /RESULT: pushed/);
      assert.equal(versionOf(t), want);
    } finally { t.done(); }
  }
});

test('release mode: a release branch that alone moved the version keeps it', () => {
  const t = setup({ release: {} });
  try {
    t.sh(t.work, 'checkout', '--quiet', '-b', 'release/1.6.0');
    t.put('package.json', pkg('1.6.0'));
    t.sh(t.work, 'commit', '--quiet', '-am', 'chore: release 1.6.0');
    t.onMain('a.txt', 'changed\n');
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /version: kept 1\.6\.0/);
    assert.equal(versionOf(t), '1.6.0');
  } finally { t.done(); }
});

test('release mode: the version file of the answers changes, the root package.json does not', () => {
  const web = 'apps/web/package.json';
  const t = setup({ pr: OPEN, release: { file: web, files: { [web]: pkg('2.0.0') } } });
  try {
    bothMove(t, '2.1.0', '2.2.0', web);
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.equal(versionOf(t, web), '2.2.0');
    assert.equal(versionOf(t), '1.4.0');
  } finally { t.done(); }
});

test('release mode: a version line of the check stops the push, also in a second run; other words stop it too', () => {
  for (const [line, want] of [['the version is still 1.6.0', /the changelog check refuses the version: no push/],
    ['a pull request must leave the number alone', /blocks the push/]]) {
    const t = setup({ pr: OPEN, release: { check: `console.log('FAIL\\n  x ${line}');\nprocess.exit(1);\n` } });
    try {
      bothMove(t, '1.5.0', '1.6.0');
      const r = t.runScript('main');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, want);
      const again = t.runScript('main');
      assert.match(again.out, /Already up to date with main/, 'the merge is committed and not pushed');
      assert.equal(again.code, 1, again.out);
      assert.match(again.out, want);
      assert.equal(onOrigin(t), '');
    } finally { t.done(); }
  }
});

test('release mode: an old changelog-validate.mjs that is still in the repo does not run', () => {
  const old = "console.log('Changelog check: FAIL\\n  x the old script ran');\n";
  const t = setup({ pr: OPEN, release: { files: { '.claude/scripts/changelog-validate.mjs': old } } });
  try {
    commitFile(t);
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /node check\.mjs\): PASS/);
    assert.doesNotMatch(r.out, /the old script ran/);
  } finally { t.done(); }
});

test('release mode: no changelog command, or PASS with exit code 1, stops the push', () => {
  for (const [release, want] of [[{ doc: false }, /no changelog command: no push/],
    [{ check: "console.log('PASS');\nprocess.exit(1);\n" }, /printed PASS but ended with exit code 1: no push/]]) {
    const t = setup({ pr: OPEN, release });
    try {
      commitFile(t);
      const r = t.runScript('main');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, want);
      assert.equal(onOrigin(t), '');
    } finally { t.done(); }
  }
});

test('a damaged answers file on the parent stops the run and pushes nothing, also with nothing to merge', () => {
  for (const [answers, want] of [['{ broken', /is not a JSON object/], ['{"changelog":null}', /changelog in .* is not an object/]]) {
    for (const incoming of [false, true]) {
      const t = setup({ answers });
      try {
        t.sh(t.work, 'checkout', '--quiet', '-b', 'sprint/demo');
        commitFile(t);
        if (incoming) t.onMain('a.txt', 'changed\n');
        const head = t.sh(t.work, 'rev-parse', 'HEAD');
        const r = t.runScript('main');
        assert.equal(r.code, 1, r.out);
        assert.match(r.out, want);
        assert.equal(onOrigin(t, 'sprint/demo'), '');
        assert.equal(t.sh(t.work, 'rev-parse', 'HEAD'), head, 'no merge commit');
      } finally { t.done(); }
    }
  }
});

test('release mode: a version file that is not a package.json stops the merge and pushes nothing', () => {
  const t = setup({ pr: OPEN, release: { file: 'pyproject.toml', files: { 'pyproject.toml': 'version = "1.4.0"\n' } } });
  try {
    commitFile(t);
    t.onMain('a.txt', 'changed\n');
    const head = t.sh(t.work, 'rev-parse', 'HEAD');
    const r = t.runScript('main');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /the version file pyproject\.toml is not a package\.json/);
    assert.equal(onOrigin(t), '');
    assert.equal(t.sh(t.work, 'rev-parse', 'HEAD'), head, 'no merge commit');
  } finally { t.done(); }
});

test('a failed read of an answers file that exists stops the run and pushes nothing', () => {
  // a fake git that fails the read of the answers file (and, in the second case, the list too); else the real git runs
  for (const failed of ['"show origin/main:.claude/bootstrap.json"', '"show origin/main:.claude/bootstrap.json"|"ls-tree "*']) {
    const t = setup({ release: {} });
    try {
      commitFile(t);
      const fake = path.join(t.dir, 'bin', 'git');
      writeFileSync(fake, `#!/bin/sh\ncase "$1 $2" in ${failed}) exit 128;; esac\nPATH="\${PATH#*:}"\nexport PATH\nexec git "$@"\n`);
      chmodSync(fake, 0o755);
      const r = t.runScript('main');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /cannot read \.claude\/bootstrap\.json at origin\/main/);
      assert.equal(onOrigin(t), '');
    } finally { t.done(); }
  }
});

test('default mode: a version file that is not a package.json does not stop a run with nothing to merge', () => {
  const t = setup({ pr: OPEN, versionFile: "'pyproject.toml'" });
  try {
    commitFile(t);
    const r = t.runScript('main');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /RESULT: pushed/);
  } finally { t.done(); }
});

test('a project changelog command (no changelog-validate.mjs) gets CHANGELOG_BASE_REF=origin/<parent> and CHANGELOG_SKIP', () => {
  for (const labels of [[], ['no-changelog']]) {
    const t = setup({ pr: { state: 'OPEN', base: 'sprint/demo-2' }, labels });
    try {
      // a sprint parent: the project command fails when it compares with another branch than the PR base
      t.sh(t.work, 'checkout', '--quiet', '-b', 'sprint/demo-2', 'main');
      t.sh(t.work, 'push', '--quiet', '-u', 'origin', 'sprint/demo-2');
      t.sh(t.work, 'checkout', '--quiet', 'auto/demo');
      t.sh(t.work, 'rm', '--quiet', '.claude/scripts/changelog-validate.mjs');
      t.put('changelog.d/AGENTS.md', '- Check: `node check.mjs` must print PASS.\n');
      t.put('check.mjs', "const b = process.env.CHANGELOG_BASE_REF, s = process.env.CHANGELOG_SKIP ?? 'unset';\n"
        + "console.log('base=' + b + ' skip=' + s);\n"
        + "console.log(b === 'origin/sprint/demo-2' ? 'PASS' : 'FAIL\\n  x compared with ' + b);\n");
      t.sh(t.work, 'add', '-A');
      t.sh(t.work, 'commit', '--quiet', '-m', 'project command');
      const r = t.runScript();
      assert.equal(r.code, 0, r.out);
      const skip = labels.length ? ' CHANGELOG_SKIP=true' : '';
      assert.ok(r.out.includes(`changelog check (CHANGELOG_BASE_REF=origin/sprint/demo-2${skip} node check.mjs): PASS`), r.out);
      assert.match(r.out, /RESULT: (pushed|up-to-date)/);
    } finally { t.done(); }
  }
});
