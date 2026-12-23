import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync, mkdirSync, readFileSync, symlinkSync, renameSync, chmodSync }  from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import process from 'node:process';
import { statusEntries, gitIn, leftOut, treeLines, whichCase } from './ship.mjs';

// The tests read git status: no global or system git config (a global ignore file hides .env files) may change them.
for (const k of Object.keys(process.env)) if (k.startsWith('GIT_CONFIG_')) delete process.env[k];
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: '/dev/null' });

test('status keeps unusual paths as separate entries', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ship-test-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    writeFileSync(path.join(root, 'a b'), 'a');
    writeFileSync(path.join(root, 'a\nb'), 'b');
    const entries = statusEntries(root);
    assert.deepEqual(new Set(entries.map((e) => e.path)), new Set(['a b', 'a\nb']));
    assert.ok(entries.every((e) => e.xy === '??'));
    assert.match(treeLines(entries, entries.map(() => ({ index: '-', work: 'hash' }))), /"a\\nb"/);
    assert.equal(gitIn(['hash-object', '--stdin'], 'a', root).toString().trim(), '2e65efe2a145dda7ee51d1741299f848e5bf752e');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('left out paths exclude secrets and other plans', () => {
  for (const p of ['.env.local', 'src/.env.test', '.claude/settings.local.json', '.plans/other.md']) assert.ok(leftOut(p, 'plan.md'));
  for (const p of ['.env', '.env.example.local', '.env.example/x', 'src/.env.production']) assert.ok(leftOut(p, 'plan.md'), p);
  for (const p of ['.env.example', 'api/.env.sample', '.env.template', '.env.dist']) assert.equal(leftOut(p, 'plan.md'), null, p);
  for (const p of ['src/file', '.plans/plan.md', '.plans/done/plan.md']) assert.equal(leftOut(p, 'plan.md'), null);
});

test('case follows commit and timeline facts', () => {
  const done = '- 10:00:00 — decision sheet: done (ok; tree: abc)';
  const gate = '- 10:01:00 — decision sheet: gate failed (x)';
  assert.equal(whichCase({ planCommit: 'abc', timeline: `## Timeline\n${done}`,  mark: 'abc' }), 'ship');
  assert.equal(whichCase({ planCommit: 'abc', timeline: '', mark: 'abc' }), 'after-commit');
  assert.equal(whichCase({ timeline: `## Timeline\n${done}`,  mark: 'abc' }), 'commit');
  assert.equal(whichCase({ timeline: `## Timeline\n${done}`,  mark: 'def' }), 'before-commit');
  assert.equal(whichCase({ timeline: `## Timeline\n${done}\n${gate}`, mark: 'def' }), 'after-gate');
  assert.equal(whichCase({ timeline: `## Timeline\n${gate}\n${done}`, mark: 'def' }), 'before-commit');
});

test('case marks a temp repo and commit records the checked changes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ship-repo-'));
  const root = path.join(dir, 'acme-web');
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
  const run = (cwd, command, args) => execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const git = (...args) => run(root, 'git', args);
  const script = path.join(import.meta.dirname || path.dirname(new URL(import.meta.url).pathname), 'ship.mjs');
  const slug = '20261208-090000-login-version', report = `.plans/auto-runs/${slug}.md`;
  try {
    run(dir, 'git', ['init', '--bare', '-q', 'origin.git']);
    run(dir, 'git', ['clone', '-q', 'origin.git', 'acme-web']);
    git('checkout', '-q', '-b', 'main');
    git('config', 'core.hooksPath', '/dev/null');
    writeFileSync(path.join(root, '.gitignore'), '.plans/auto-runs/\n');
    writeFileSync(path.join(root, 'file.txt'), 'first\n');
    git('add', 'file.txt', '.gitignore'); git('commit', '-qm', 'initial'); git('push', '-q', 'origin', 'main');
    git('checkout', '-qb', `auto/${slug}`);
    execFileSync('mkdir', ['-p', path.join(root, '.plans/auto-runs')]);
    writeFileSync(path.join(root, report), '## Timeline\n');
    writeFileSync(path.join(root, 'file.txt'), 'second\n');
    const result = run(root, process.execPath, [script, 'case', '--report', report, '--base', 'main']);
    const mark = /^mark: (\w+)/m.exec(result)[1];
    assert.match(result, /case: before-commit/);
    assert.match(run(root, process.execPath, [script, 'commit', '--report', report, '--plan', `${slug}.md`, '--mark', mark, '--message', 'feat: update file']), /committed:/);
    assert.equal(git('show', 'HEAD:file.txt'), 'second\n');
    assert.match(run(root, process.execPath, [script, 'merge', '--report', report, '--base', 'main']), /merge: up to date/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('call rules reject repeated bases and unsafe arguments', async () => {
  const { parseArgs } = await import('./ship.mjs');
  const report = '.plans/auto-runs/20261208-090000-login-version.md';
  assert.throws(() => parseArgs(['case', '--report', report, '--base', 'main', '--base', 'other']), /repeated/);
  assert.throws(() => parseArgs(['case', '--report', report, '--base', '-x']), /ref/);
  for (const message of ["feat: Ana's change", 'feat: $change']) {
    assert.throws(() => parseArgs(['commit', '--report', report, '--plan', 'plan.md', '--mark', 'abc', '--message', message]), /bad value/);
  }
  for (const plan of ['done/x.md', 'x.txt']) {
    assert.throws(() => parseArgs(['commit', '--report', report, '--plan', plan, '--mark', 'abc', '--message', 'feat: change']), /file name/);
  }
  assert.throws(() => parseArgs(['commit', '--report', report, '--mark', 'abc', '--message', 'feat: change']), /plan.*missing/);
});

/** Runs a case with its own origin, clone, report and fake gh. */
function repoTest(name, fn) {
  test(name, () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ship-cases-'));
    const root = path.join(dir, 'acme-web');
    const bin = path.join(dir, 'bin');
    const slug = '20261208-090000-login-version';
    const report = `.plans/auto-runs/${slug}.md`;
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
    const run = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const git = (...args) => run(root, 'git', args).trim();
    const file = (p, text) => { mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); writeFileSync(path.join(root, p), text); };
    const gh = (body) => { writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n${body}\n`, { mode: 0o755 }); };
    const ship = (cmd, extra = []) => run(root, process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname), 'ship.mjs'), cmd, '--report', report, '--base', 'main', ...extra]);
    const invoke = (cmd, extra = [], extraEnv = {}, ownReport = false) => spawnSync(process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname), 'ship.mjs'), cmd, ...(ownReport ? [] : ['--report', report]), ...extra], { cwd: root, env: { ...env, ...extraEnv }, encoding: 'utf8' });
    const commit = (m, plan = `${slug}.md`) => invoke('commit', ['--plan', plan, '--mark', m, '--message', 'feat: update login']);
    const mark = () => /^mark: (\w+)/m.exec(ship('case'))[1];
    try {
      mkdirSync(bin);
      run(dir, 'git', ['init', '--bare', '-q', 'origin.git']);
      run(dir, 'git', ['clone', '-q', 'origin.git', 'acme-web']);
      git('checkout', '-qb', 'main');
      git('config', 'core.hooksPath', '/dev/null');
      file('.gitignore', '.plans/auto-runs/\n');
      file('src/login.ts', 'login\n'); file('src/login.test.ts', 'test\n'); file('src/old.ts', 'old\n');
      file(`.plans/${slug}.md`, '# Plan\n');
      git('add', '.'); git('commit', '-qm', 'initial'); git('push', '-q', 'origin', 'main');
      git('checkout', '-qb', `auto/${slug}`);
      file(report, '## Status: RUNNING\n\n## Timeline\n');
      gh('echo "no pull requests found" >&2; exit 1');
      fn({ dir, root, slug, report, git, file, gh, ship, mark, run, invoke, commit });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

repoTest('preflight reports clean branch and open PR', ({ git, file, gh, ship, slug }) => {
  file('src/login.ts', 'changed\n'); git('add', 'src/login.ts'); git('commit', '-qm', 'feat: login');
  gh(`echo '{"number":42,"state":"OPEN","url":"https://github.com/acme/acme-web/pull/42"}'`);
  const out = ship('preflight', ['--plan', `${slug}.md`]);
  for (const line of [`branch: auto/${slug}`, 'merge in progress: no', 'status: clean', 'commits: 1', 'plan done: no', 'pr: 42 OPEN https://github.com/acme/acme-web/pull/42']) assert.ok(out.includes(`${line}\n`), line);
});
repoTest('preflight reports done plan and committed changelog', ({ git, file, ship, slug }) => {
  file(`.plans/done/${slug}.md`, '# Done\n'); file('changelog.d/x.yaml', 'note\n'); git('add', '.'); git('commit', '-qm', 'feat: done');
  const out = ship('preflight', ['--plan', `${slug}.md`]);
  assert.match(out, /^plan done: yes$/m); assert.match(out, /^changelog entry: changelog.d\/x.yaml$/m);
});
repoTest('preflight reports no pull request', ({ ship, slug }) => assert.match(ship('preflight', ['--plan', `${slug}.md`]), /^pr: none$/m));
repoTest('preflight reports unknown gh errors', ({ gh, ship, slug }) => { gh('echo "service unavailable" >&2; exit 1'); assert.match(ship('preflight', ['--plan', `${slug}.md`]), /^pr: unknown \(service unavailable\)$/m); });
repoTest('case writes each edited new and deleted path and hashes the tree', ({ root, file, ship, git, slug }) => {
  file('src/login.ts', 'edit\n'); file('src/new/a.ts', 'new\n'); rmSync(path.join(root, 'src/old.ts'));
  const out = ship('case'); const tree = readFileSync(path.join(root, `.plans/auto-runs/${slug}-tree.txt`), 'utf8');
  assert.equal(tree.trimEnd().split('\n').length, 3); assert.match(tree, /"src\/login.ts"/); assert.match(tree, /"src\/new\/a.ts"/); assert.match(tree, /"src\/old.ts" .* deleted/);
  assert.equal(/^mark: (\w+)/m.exec(out)[1], git('hash-object', `.plans/auto-runs/${slug}-tree.txt`));
});
repoTest('case changes mark after one character in an untracked file', ({ file, mark }) => { file('src/new/a.ts', 'a'); const first = mark(); file('src/new/a.ts', 'ab'); assert.notEqual(mark(), first); });
repoTest('case keeps the same mark for the same tree', ({ file, mark }) => { file('src/login.ts', 'edit'); assert.equal(mark(), mark()); });
repoTest('case records paths with spaces and line ends separately', ({ root, slug, file, ship }) => {
  file('src/a b.ts', 'a'); file('src/a\nb.ts', 'b'); ship('case');
  const tree = readFileSync(path.join(root, `.plans/auto-runs/${slug}-tree.txt`), 'utf8');
  assert.equal(tree.trimEnd().split('\n').length, 2); assert.match(tree, /"src\/a b.ts"/); assert.match(tree, /"src\/a\\nb.ts"/);
});
repoTest('case records staged and working hashes and changes after staging', ({ root, slug, file, git, mark }) => {
  file('src/login.ts', 'staged'); git('add', 'src/login.ts'); const index = git('rev-parse', ':src/login.ts'); file('src/login.ts', 'working'); const work = git('hash-object', 'src/login.ts'); const before = mark();
  const tree = readFileSync(path.join(root, `.plans/auto-runs/${slug}-tree.txt`), 'utf8'); assert.ok(tree.includes(index)); assert.ok(tree.includes(work)); git('add', 'src/login.ts'); assert.notEqual(mark(), before);
});
repoTest('case hashes symlink text and changes when its target changes', ({ root, file, git, mark, slug }) => {
  file('src/target', 'target contents'); symlinkSync('target', path.join(root, 'src/link')); const before = mark();
  const tree = readFileSync(path.join(root, `.plans/auto-runs/${slug}-tree.txt`), 'utf8');
  const linkHash = execFileSync('git', ['hash-object', '--stdin'], { cwd: root, input: 'target', encoding: 'utf8' }).trim();
  assert.match(tree, new RegExp(`"src/link" - ${linkHash}`)); assert.notEqual(linkHash, git('hash-object', 'src/target')); unlinkSync(path.join(root, 'src/link')); symlinkSync('other', path.join(root, 'src/link')); assert.notEqual(mark(), before);
});
repoTest('case changes mark when a submodule HEAD moves', ({ dir, root, git, file, run, mark }) => {
  const sub = path.join(dir, 'sub'); run(dir, 'git', ['init', '-q', '-b', 'main', sub]);
  writeFileSync(path.join(sub, 'file'), 'one'); run(sub, 'git', ['add', 'file']); run(sub, 'git', ['commit', '-qm', 'one']);
  git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'src/sub'); git('commit', '-qam', 'add submodule');
  const checkout = path.join(root, 'src/sub'); writeFileSync(path.join(checkout, 'file'), 'two'); run(checkout, 'git', ['commit', '-qam', 'two']); const first = mark();
  writeFileSync(path.join(checkout, 'file'), 'three'); run(checkout, 'git', ['commit', '-qam', 'three']); assert.notEqual(mark(), first);
});
repoTest('case printed mark equals the written tree hash', ({ file, mark, git, slug }) => { file('src/login.ts', 'changed'); assert.equal(mark(), git('hash-object', `.plans/auto-runs/${slug}-tree.txt`)); });

repoTest('case selects ship after a commit and done entry', ({ file, git, report, ship }) => {
  file('src/login.ts', 'changed'); git('add', 'src/login.ts'); git('commit', '-qm', 'feat: login');
  file(report, '## Timeline\n- 10:00:00 — decision sheet: done (ok; tree: x)\n');
  assert.match(ship('case'), /^case: ship$/m);
});
repoTest('case selects after-commit without a done entry', ({ file, git, ship }) => {
  file('src/login.ts', 'changed'); git('add', 'src/login.ts'); git('commit', '-qm', 'feat: login');
  assert.match(ship('case'), /^case: after-commit$/m);
});
repoTest('case selects commit when the done mark matches', ({ file, report, mark, ship }) => {
  file('src/login.ts', 'changed'); const current = mark();
  file(report, `## Timeline\n- 10:00:00 — decision sheet: done (ok; tree: ${current})\n`);
  assert.match(ship('case'), /^case: commit$/m);
});
repoTest('case selects before-commit when the done mark differs', ({ file, report, ship }) => {
  file(report, '## Timeline\n- 10:00:00 — decision sheet: done (ok; tree: old)\n');
  assert.match(ship('case'), /^case: before-commit$/m);
});
repoTest('case selects after-gate when no done follows the failed gate', ({ file, report, ship }) => {
  file(report, '## Timeline\n- 10:00:00 — decision sheet: gate failed (x)\n');
  assert.match(ship('case'), /^case: after-gate$/m);
});
repoTest('case selects before-commit after a failed gate and stale done', ({ file, report, ship }) => {
  file(report, '## Timeline\n- 10:00:00 — decision sheet: gate failed (x)\n- 10:01:00 — decision sheet: done (ok; tree: old)\n');
  assert.match(ship('case'), /^case: before-commit$/m);
});
repoTest('case ignores a base merge as a plan commit', ({ git, file, ship, slug }) => {
  git('checkout', '-q', 'main'); file('base.txt', 'base'); git('add', 'base.txt'); git('commit', '-qm', 'base change'); git('push', '-q', 'origin', 'main');
  git('checkout', '-q', `auto/${slug}`); git('merge', '--no-ff', '-qm', 'merge base', 'origin/main');
  assert.match(ship('case'), /^plan commit: none$/m);
});
repoTest('case compares against origin when local main is behind', ({ git, file, ship, slug }) => {
  git('checkout', '-q', 'main'); const first = git('rev-parse', 'HEAD');
  file('base.txt', 'one'); git('add', 'base.txt'); git('commit', '-qm', 'base one');
  file('base.txt', 'two'); git('commit', '-qam', 'base two'); git('push', '-q', 'origin', 'main');
  git('checkout', '-q', `auto/${slug}`); git('reset', '--hard', '-q', 'origin/main'); git('branch', '-f', 'main', first);
  const out = ship('case'); assert.match(out, /^plan commit: none$/m); assert.match(out, /^case: before-commit$/m);
});
repoTest('case lists secret settings and other plan as left out', ({ file, ship }) => {
  file('.env.local', 'fake'); file('.claude/settings.local.json', '{}'); file('.plans/other-plan.md', '# Other');
  const lines = ship('case').split('\n').filter((line) => line.startsWith('left out: '));
  assert.deepEqual(new Set(lines), new Set(['left out: .env.local (never ships)', 'left out: .claude/settings.local.json (never ships)', 'left out: .plans/other-plan.md (another plan)']));
});
repoTest('case does not leave out the plan move', ({ root, file, ship, slug }) => {
  rmSync(path.join(root, `.plans/${slug}.md`)); file(`.plans/done/${slug}.md`, '# Plan\n');
  const out = ship('case'); assert.match(out, new RegExp(`^status: .* \\.plans/${slug}\\.md$`, 'm')); assert.match(out, new RegExp(`^status: .* \\.plans/done/${slug}\\.md$`, 'm'));
  assert.doesNotMatch(out, /^left out:/m);
});

repoTest('commit records edits and plan move while excluding env', ({ root, file, git, slug, report, mark, commit }) => {
  file('src/login.ts', 'updated'); file('.env.local', 'fake');
  renameSync(path.join(root, `.plans/${slug}.md`), path.join(root, `.plans/done-${slug}.md`));
  file(`.plans/done/${slug}.md`, '# Plan\n'); rmSync(path.join(root, `.plans/done-${slug}.md`));
  const before = git('rev-parse', 'HEAD'); const result = commit(mark());
  assert.equal(result.status, 0, result.stderr); assert.notEqual(git('rev-parse', 'HEAD'), before);
  assert.equal(git('log', '-1', '--format=%s'), 'feat: update login');
  const names = git('diff-tree', '--no-commit-id', '--name-only', '-r', '--no-renames', 'HEAD');
  for (const p of ['src/login.ts', `.plans/${slug}.md`, `.plans/done/${slug}.md`]) assert.ok(names.includes(p));
  assert.ok(!names.includes('.env.local')); const sha = git('rev-parse', '--short', 'HEAD');
  assert.match(readFileSync(path.join(root, report), 'utf8'), new RegExp(`commit: ${sha} feat: update login \\(3 files\\)`));
});
repoTest('commit records a tracked deletion', ({ root, git, mark, commit }) => {
  rmSync(path.join(root, 'src/old.ts')); assert.equal(commit(mark()).status, 0);
  assert.match(git('diff-tree', '--no-commit-id', '--name-status', '-r', 'HEAD'), /^D\s+src\/old.ts$/m);
});
repoTest('commit records a staged git mv of the plan', ({ root, git, slug, mark, commit }) => {
  mkdirSync(path.join(root, '.plans/done')); git('mv', `.plans/${slug}.md`, `.plans/done/${slug}.md`);
  assert.equal(commit(mark()).status, 0); const names = git('diff-tree', '--no-commit-id', '--name-status', '--no-renames', '-r', 'HEAD');
  assert.match(names, new RegExp(`D\\s+\\.plans/${slug}\\.md`)); assert.match(names, new RegExp(`A\\s+\\.plans/done/${slug}\\.md`));
});
repoTest('commit records an unstaged plan rename', ({ root, git, slug, mark, commit }) => {
  mkdirSync(path.join(root, '.plans/done')); renameSync(path.join(root, `.plans/${slug}.md`), path.join(root, `.plans/done/${slug}.md`));
  assert.equal(commit(mark()).status, 0); const names = git('diff-tree', '--no-commit-id', '--name-status', '--no-renames', '-r', 'HEAD');
  assert.match(names, new RegExp(`D\\s+\\.plans/${slug}\\.md`)); assert.match(names, new RegExp(`A\\s+\\.plans/done/${slug}\\.md`));
});
repoTest('commit records a changed symlink target', ({ root, git, mark, commit }) => {
  symlinkSync('old', path.join(root, 'src/link')); git('add', 'src/link'); git('commit', '-qm', 'add link');
  unlinkSync(path.join(root, 'src/link')); symlinkSync('new', path.join(root, 'src/link'));
  assert.equal(commit(mark()).status, 0); assert.equal(git('show', 'HEAD:src/link'), 'new');
});
repoTest('commit records a moved submodule HEAD', ({ dir, root, git, run, mark, commit }) => {
  const sub = path.join(dir, 'sub'); run(dir, 'git', ['init', '-q', '-b', 'main', sub]);
  writeFileSync(path.join(sub, 'file'), 'one'); run(sub, 'git', ['add', 'file']); run(sub, 'git', ['commit', '-qm', 'one']);
  git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'src/sub'); git('commit', '-qam', 'add submodule');
  const checkout = path.join(root, 'src/sub'); writeFileSync(path.join(checkout, 'file'), 'two'); run(checkout, 'git', ['commit', '-qam', 'two']);
  const expected = run(checkout, 'git', ['rev-parse', 'HEAD']).trim(); assert.equal(commit(mark()).status, 0);
  assert.equal(git('rev-parse', 'HEAD:src/sub'), expected);
});
repoTest('commit refuses an edit after case without staging', ({ file, git, mark, commit }) => {
  file('src/login.ts', 'one'); const m = mark(), head = git('rev-parse', 'HEAD'); file('src/login.ts', 'two'); const r = commit(m);
  assert.equal(r.status, 1); assert.match(r.stdout, /tree changed/); assert.equal(git('rev-parse', 'HEAD'), head); assert.equal(git('diff', '--cached', '--name-only'), '');
});
repoTest('commit preserves earlier staged content after a later edit', ({ file, git, mark, commit }) => {
  file('src/login.ts', 'staged'); git('add', 'src/login.ts'); const m = mark(); file('src/login.ts', 'later'); const r = commit(m);
  assert.equal(r.status, 1); assert.match(r.stdout, /tree changed/); assert.equal(git('show', ':src/login.ts'), 'staged');
});
repoTest('commit refuses a hand git add after case', ({ file, git, mark, commit }) => {
  file('src/login.ts', 'edit'); const m = mark(); git('add', 'src/login.ts'); const r = commit(m);
  assert.equal(r.status, 1); assert.match(r.stdout, /tree changed/);
});
repoTest('commit refuses a staged env file and preserves the index', ({ file, git, mark, commit }) => {
  file('.env.local', 'fake'); git('add', '.env.local'); const m = mark(), head = git('rev-parse', 'HEAD'), index = git('write-tree'); const r = commit(m);
  assert.equal(r.status, 1); assert.match(r.stdout, /staged before: \.env\.local/); assert.equal(git('rev-parse', 'HEAD'), head); assert.equal(git('write-tree'), index);
});
for (const branch of ['main', 'auto/other']) repoTest(`commit refuses branch ${branch}`, ({ file, git, mark, commit }) => {
  file('src/login.ts', 'edit'); const m = mark(), head = git('rev-parse', 'HEAD');
  if (branch === 'main') git('checkout', '-q', 'main'); else git('checkout', '-qb', branch);
  const r = commit(m); assert.equal(r.status, 1); assert.equal(git('rev-parse', 'HEAD'), head);
});
repoTest('commit refuses when only excluded paths changed', ({ file, mark, commit }) => {
  file('.env.local', 'fake'); const r = commit(mark()); assert.equal(r.status, 1); assert.match(r.stdout, /nothing to commit/);
});
for (const plan of ['done/x.md', 'x.txt']) repoTest(`commit rejects plan ${plan}`, ({ mark, commit }) => {
  const r = commit(mark(), plan); assert.equal(r.status, 2);
});
repoTest('commit reports a failing pre-commit hook', ({ dir, file, git, mark, commit }) => {
  const hooks = path.join(dir, 'hooks'); mkdirSync(hooks); writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  git('config', 'core.hooksPath', hooks); file('src/login.ts', 'edit'); const head = git('rev-parse', 'HEAD'); const before = git('diff', '--cached', '--name-only'); const r = commit(mark());
  assert.equal(git('diff', '--cached', '--name-only'), before); assert.equal(r.status, 2); assert.match(r.stderr, /failed before the commit:/); assert.equal(git('rev-parse', 'HEAD'), head);
});
repoTest('commit reports a failed Timeline write after committing', ({ root, report, file, git, mark, commit, ship }) => {
  file('src/login.ts', 'edit'); const m = mark(); const folder = path.dirname(path.join(root, report)); chmodSync(folder, 0o555);
  let r; try { r = commit(m); } finally { chmodSync(folder, 0o755); }
  assert.equal(r.status, 2); const sha = git('rev-parse', '--short', 'HEAD'); assert.match(r.stderr, new RegExp(`committed ${sha}; timeline not written:`));
  assert.match(ship('case'), new RegExp(`^plan commit: ${sha} feat: update login$`, 'm'));
});

/** Adds a branch commit and returns a function that advances the base. */
function mergeSetup({ git, file, slug }) {
  file('src/login.ts', 'branch first\ncommon\nbranch last\n');
  git('add', 'src/login.ts'); git('commit', '-qm', 'feat: branch');
  return (p, content) => {
    git('checkout', '-q', 'main'); file(p, content); git('add', p); git('commit', '-qm', 'base change');
    git('push', '-q', 'origin', 'main'); git('checkout', '-q', `auto/${slug}`);
  };
}
const mergeCall = (invoke, env) => invoke('merge', ['--base', 'main'], env);
repoTest('merge reports up to date and records timeline', (c) => {
  mergeSetup(c); const r = mergeCall(c.invoke);
  assert.equal(r.status, 0); assert.match(r.stdout, /^merge: up to date$/m); assert.match(r.stdout, /^merge commit: none$/m);
  assert.match(readFileSync(path.join(c.root, c.report), 'utf8'), /ship: merge origin\/main → up to date/);
});
repoTest('merge brings a separate base file cleanly', (c) => {
  mergeSetup(c)('base.txt', 'base\n'); const r = mergeCall(c.invoke), sha = c.git('rev-parse', '--short', 'HEAD');
  assert.equal(r.status, 0); assert.ok(r.stdout.includes(`merge: clean ${sha} (1 commits from origin/main)`));
  assert.ok(r.stdout.includes(`merge commit: ${sha}`)); assert.match(r.stdout, /^both changed: none$/m);
  assert.ok(readFileSync(path.join(c.root, c.report), 'utf8').includes(`ship: merge origin/main → clean ${sha} (1 commits)`));
});
repoTest('merge lists a file changed on both sides', (c) => {
  mergeSetup(c)('src/login.ts', 'login\nbase addition\n'); const r = mergeCall(c.invoke);
  assert.equal(r.status, 0); assert.match(r.stdout, /^both changed: src\/login.ts$/m);
});
repoTest('merge reports conflicts and leaves MERGE_HEAD', (c) => {
  mergeSetup(c)('src/login.ts', 'base conflict\n'); const r = mergeCall(c.invoke);
  assert.equal(r.status, 0); assert.match(r.stdout, /^merge: conflicts$/m); assert.match(r.stdout, /^conflicts: src\/login.ts$/m);
  assert.match(r.stdout, /^mb: [a-f0-9]+$/m); assert.ok(c.git('rev-parse', '--verify', 'MERGE_HEAD'));
  assert.match(readFileSync(path.join(c.root, c.report), 'utf8'), /ship: merge origin\/main → conflicts/);
  const pre = c.invoke('preflight', ['--base', 'main', '--plan', `${c.slug}.md`]); assert.match(pre.stdout, /merge in progress: [a-f0-9]+/); assert.match(pre.stdout, /conflicts: src\/login.ts/);
});
repoTest('merge in progress does not fetch or add a timeline line', (c) => {
  mergeSetup(c)('src/login.ts', 'base conflict\n'); mergeCall(c.invoke);
  const before = c.git('rev-parse', 'origin/main'), report = readFileSync(path.join(c.root, c.report), 'utf8');
  const other = path.join(c.dir, 'other'); c.run(c.dir, 'git', ['clone', '-q', '-b', 'main', path.join(c.dir, 'origin.git'), other]);
  writeFileSync(path.join(other, 'new.txt'), 'new'); c.run(other, 'git', ['add', 'new.txt']); c.run(other, 'git', ['commit', '-qm', 'another']); c.run(other, 'git', ['push', '-q', 'origin', 'main']);
  const r = mergeCall(c.invoke); assert.equal(r.status, 0); assert.match(r.stdout, /^merge: in progress$/m);
  assert.equal(c.git('rev-parse', 'origin/main'), before); assert.equal(readFileSync(path.join(c.root, c.report), 'utf8'), report);
});
for (const locale of [false, true]) repoTest(`merge refuses a dirty overlapping file${locale ? ' under German locale' : ''}`, (c) => {
  mergeSetup(c)('src/login.ts', 'base conflict\n'); c.file('src/login.ts', 'uncommitted\n');
  const r = mergeCall(c.invoke, locale ? { LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' } : {});
  assert.equal(r.status, 1); assert.match(r.stdout, /^merge: refused$/m); assert.match(r.stdout, /^refused: src\/login.ts$/m);
  assert.match(readFileSync(path.join(c.root, c.report), 'utf8'), /ship: merge origin\/main → refused/);
  assert.notEqual(spawnSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: c.root }).status, 0);
});
repoTest('merge retry reports the earlier base merge after a fix', (c) => {
  mergeSetup(c)('base.txt', 'base'); assert.equal(mergeCall(c.invoke).status, 0); const sha = c.git('rev-parse', '--short', 'HEAD');
  c.file('fix.txt', 'fix'); c.git('add', 'fix.txt'); c.git('commit', '-qm', 'fix: follow up'); const r = mergeCall(c.invoke);
  assert.equal(r.status, 0); assert.match(r.stdout, /^merge: up to date$/m); assert.ok(r.stdout.includes(`merge commit: ${sha}`));
});
repoTest('merge ignores a merge of another branch', (c) => {
  mergeSetup(c); c.git('checkout', '-qb', 'auto/x'); c.file('other.txt', 'other'); c.git('add', 'other.txt'); c.git('commit', '-qm', 'other');
  c.git('checkout', '-q', `auto/${c.slug}`); c.git('merge', '--no-ff', '-qm', 'merge other', 'auto/x');
  const r = mergeCall(c.invoke); assert.equal(r.status, 0); assert.match(r.stdout, /^merge commit: none$/m);
});
repoTest('merge refuses when the branch has no own commit', (c) => {
  const head = c.git('rev-parse', 'HEAD'), r = mergeCall(c.invoke); assert.equal(r.status, 1); assert.match(r.stdout, /nothing to ship/); assert.equal(c.git('rev-parse', 'HEAD'), head);
});
repoTest('merge reports a failed fetch without merging', (c) => {
  mergeSetup(c); const head = c.git('rev-parse', 'HEAD'); c.git('remote', 'set-url', 'origin', path.join(c.dir, 'missing'));
  const r = mergeCall(c.invoke); assert.equal(r.status, 2); assert.match(r.stderr, /fetch failed/); assert.equal(c.git('rev-parse', 'HEAD'), head);
});
repoTest('call rejects a report outside the run folder', (c) => {
  c.file('outside.md', '## Timeline\n'); const r = c.invoke('case', ['--report', 'outside.md', '--base', 'main'], {}, true);
  assert.equal(r.status, 2);
});
repoTest('call rejects a base starting with a dash', (c) => { const r = c.invoke('case', ['--base', '-x']); assert.equal(r.status, 2); assert.match(r.stderr, /--base is a ref/); });
repoTest('call rejects a repeated base', (c) => { const r = c.invoke('case', ['--base', 'other', '--base', 'main']); assert.equal(r.status, 2); });
for (const message of ["feat: Ana's change", 'feat: $change']) repoTest(`call rejects unsafe message ${message}`, (c) => {
  const r = c.invoke('commit', ['--plan', `${c.slug}.md`, '--mark', 'abc', '--message', message]); assert.equal(r.status, 2);
});
repoTest('case refuses a symlink tree file without changing its target', (c) => {
  c.file('target.txt', 'original'); symlinkSync(path.join(c.root, 'target.txt'), path.join(c.root, `.plans/auto-runs/${c.slug}-tree.txt`));
  const r = c.invoke('case', ['--base', 'main']); assert.equal(r.status, 2); assert.equal(readFileSync(path.join(c.root, 'target.txt'), 'utf8'), 'original');
});
repoTest('commit without plan prints usage', (c) => {
  const r = c.invoke('commit', ['--mark', 'abc', '--message', 'feat: login']); assert.equal(r.status, 2); assert.match(r.stderr, /usage:/);
});

repoTest('commit skips added then deleted entries', ({ root, file, git, mark, commit }) => {
  file('new.txt', 'new'); git('add', 'new.txt'); rmSync(path.join(root, 'new.txt')); file('src/login.ts', 'edit');
  const r = commit(mark()); assert.equal(r.status, 0, r.stderr); assert.equal(git('show', 'HEAD:src/login.ts'), 'edit');
});
repoTest('commit skips a dirty submodule with unchanged HEAD', ({ dir, root, git, file, run, mark, commit }) => {
  const sub = path.join(dir, 'sub'); run(dir, 'git', ['init', '-q', '-b', 'main', sub]);
  writeFileSync(path.join(sub, 'file'), 'one'); run(sub, 'git', ['add', 'file']); run(sub, 'git', ['commit', '-qm', 'one']);
  git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'src/sub'); git('commit', '-qam', 'sub');
  writeFileSync(path.join(root, 'src/sub/file'), 'dirty'); file('src/login.ts', 'edit'); assert.equal(commit(mark()).status, 0);
});
repoTest('commit treats pathspec characters literally', ({ file, git, mark, commit }) => {
  file('app/i/page.tsx', 'two'); file('.plans/[id].md', 'one'); file('.plans/i.md', 'two'); git('add', '--', 'app', '.plans'); git('commit', '-qm', 'pages');
  file('app/[id]/page.tsx', 'changed'); file('.plans/[id].md', 'changed'); file('.plans/i.md', 'left out');
  const r = commit(mark(), '[id].md'); assert.equal(r.status, 0, r.stderr);
  assert.equal(git('diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'), '.plans/[id].md\napp/[id]/page.tsx');
});
repoTest('case ignores decision lines outside Timeline and without prefix', ({ file, report, ship }) => {
  file(report, '## Timeline\ndecision sheet: gate failed (x)\n## Diagnosis\n- 10:00:00 — decision sheet: gate failed (x)\n');
  assert.match(ship('case'), /^case: before-commit$/m);
});
repoTest('commit refuses a mode change after case', ({ root, file, mark, commit }) => {
  file('src/login.ts', 'edit'); const m = mark(); chmodSync(path.join(root, 'src/login.ts'), 0o755);
  const r = commit(m); assert.equal(r.status, 1); assert.match(r.stdout, /tree changed/);
});
repoTest('case and commit handle an unborn nested repository', ({ root, run, file, mark, commit, slug }) => {
  run(root, 'git', ['init', '-q', 'nested']); file('src/login.ts', 'edit'); const m = mark();
  assert.match(readFileSync(path.join(root, `.plans/auto-runs/${slug}-tree.txt`), 'utf8'), /dir:unknown/);
  const r = commit(m); assert.equal(r.status, 0, r.stderr);
});
for (const name of ['main', 'auto/other']) repoTest(`merge refuses ${name} without fetch`, (c) => {
  mergeSetup(c); if (name === 'main') c.git('checkout', '-q', 'main'); else c.git('checkout', '-qb', name);
  c.git('remote', 'set-url', 'origin', path.join(c.dir, 'missing')); const head = c.git('rev-parse', 'HEAD');
  const r = mergeCall(c.invoke); assert.equal(r.status, 1); assert.equal(c.git('rev-parse', 'HEAD'), head); assert.doesNotMatch(r.stderr, /fetch failed/);
});
repoTest('merge rejects base when it is not last', (c) => {
  const r = c.invoke('merge', ['--base', 'main', '--report', c.report], {}, true); assert.equal(r.status, 2);
});
repoTest('preflight excludes a modified base changelog entry', (c) => {
  c.git('checkout', '-q', 'main'); c.file('changelog.d/old.yaml', 'old'); c.git('add', 'changelog.d/old.yaml'); c.git('commit', '-qm', 'base'); c.git('push', '-q', 'origin', 'main');
  c.git('checkout', '-q', `auto/${c.slug}`); c.git('reset', '--hard', '-q', 'origin/main'); c.file('changelog.d/old.yaml', 'changed'); c.git('commit', '-qam', 'change');
  assert.match(c.invoke('preflight', ['--base', 'main', '--plan', `${c.slug}.md`]).stdout, /^changelog entry: none$/m);
});
test('switchedReport writes only the first Base line of the parent branch', async () => {
  const { switchedReport } = await import('./ship.mjs');
  const rest = '- **Final base**: `main`\n- **Stacked on**: #400\n\n## Timeline\n';
  assert.equal(switchedReport('# Run\n- **Base**: `auto/st-a`\n' + rest, 'auto/st-a', 'main'), '# Run\n- **Base**: `main`\n' + rest);
  assert.equal(switchedReport('- **Base**: auto/st-a\n' + rest, 'auto/st-a', 'main'), '- **Base**: `main`\n' + rest);
  const crlf = '- **Base**: `auto/st-a`\r\n- **Final base**: `main`\r\n- **Stacked on**: #400\r\n';
  assert.equal(switchedReport(crlf, 'auto/st-a', 'main'), '- **Base**: `main`\r\n- **Final base**: `main`\r\n- **Stacked on**: #400\r\n');
  assert.equal(switchedReport('- **Base**: `auto/other`\n' + rest, 'auto/st-a', 'main'), null);
  assert.equal(switchedReport(rest, 'auto/st-a', 'main'), null);
});

test('base needs --report and takes no --base', async () => {
  const { parseArgs } = await import('./ship.mjs');
  const report = '.plans/auto-runs/20261208-090000-login-version.md';
  assert.deepEqual(parseArgs(['base', '--report', report]), { cmd: 'base', opts: { report } });
  assert.throws(() => parseArgs(['base']), /report is missing/);
  assert.throws(() => parseArgs(['base', '--report', report, '--base', 'main']), /unknown or repeated option/);
});

const PARENT = 'auto/20261217-a';
const stackedReport = (base = `\`${PARENT}\``, final = '- **Final base**: `main`\n') => `# Run\n\n- **Base**: ${base}\n${final}- **Stacked on**: #400\n\n## Status: RUNNING\n\n## Timeline\n`;
const merged = (head = PARENT, base = 'main') => JSON.stringify({ state: 'MERGED', mergedAt: '2026-12-17T10:05:00Z', headRefName: head, baseRefName: base });
/** Sets a fake gh that writes a mark file and prints a JSON answer; returns the mark file. */
const ghAnswer = (c, json, exit = 0) => { const m = path.join(c.dir, 'gh-called'); c.gh(`touch "${m}"\necho '${json}'\nexit ${exit}`); return m; };
const called = (m) => { try { readFileSync(m); return true; } catch { return false; } };
const reportText = (c) => readFileSync(path.join(c.root, c.report), 'utf8');
/** Commits the plan move to .plans/done/ on the run branch (the plan commit). */
const planCommit = (c) => { c.file(`.plans/done/${c.slug}.md`, '# Plan\n'); c.git('add', '.plans/done'); c.git('commit', '-qm', 'feat: plan'); };

repoTest('base: a plain report', (c) => {
  const m = ghAnswer(c, merged());
  c.file(c.report, '- **Base**: `main`\n\n## Timeline\n'); const r = c.invoke('base');
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, 'stack: none\nbase: main\n'); assert.equal(called(m), false);
});
repoTest('base: the parent branch is on origin', (c) => {
  c.git('push', '-q', 'origin', `HEAD:refs/heads/${PARENT}`); const m = ghAnswer(c, merged());
  c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, `stack: kept\nbase: ${PARENT}\n`); assert.equal(reportText(c), stackedReport()); assert.equal(called(m), false);
});
repoTest('base: the parent merged and its branch is gone', (c) => {
  planCommit(c);
  const other = path.join(c.dir, 'other'); c.run(c.dir, 'git', ['clone', '-q', '-b', 'main', path.join(c.dir, 'origin.git'), other]);
  writeFileSync(path.join(other, 'parent.txt'), 'squash'); c.run(other, 'git', ['add', 'parent.txt']); c.run(other, 'git', ['commit', '-qm', 'parent squash']); c.run(other, 'git', ['push', '-q', 'origin', 'main']);
  const newMain = c.run(other, 'git', ['rev-parse', 'HEAD']).trim();
  assert.notEqual(c.git('rev-parse', 'origin/main'), newMain);
  ghAnswer(c, merged()); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, 'stack: switched\nbase: main\n');
  const text = reportText(c);
  assert.match(text, /^- \*\*Base\*\*: `main`$/m); assert.match(text, /^- \*\*Final base\*\*: `main`$/m); assert.match(text, /^- \*\*Stacked on\*\*: #400$/m);
  assert.match(text, /^- \d\d:\d\d:\d\d — ship: base auto\/20261217-a is gone, PR #400 merged: base is now main$/m);
  assert.equal(c.git('rev-parse', 'origin/main'), newMain);
  const m = ghAnswer(c, merged()); rmSync(m, { force: true }); const again = c.invoke('base');
  assert.equal(again.status, 0); assert.equal(again.stdout, 'stack: none\nbase: main\n'); assert.equal(called(m), false); assert.equal(reportText(c), text);
});
for (const [name, json, want] of [
  ['closed with no merge', JSON.stringify({ state: 'CLOSED', mergedAt: null, headRefName: PARENT, baseRefName: 'main' }), 'stack: PR #400 was closed with no merge, and this run holds its code: run the plan again from main.'],
  ['still open', JSON.stringify({ state: 'OPEN', mergedAt: null, headRefName: PARENT, baseRefName: 'main' }), `stack: ${PARENT} is gone, but PR #400 is still open: push the branch again or run the plan again from main.`],
  ['another head', merged('auto/other'), `stack: PR #400 is not the merged PR of ${PARENT} into main: run the plan again from main.`],
  ['another base', merged(PARENT, 'other'), `stack: PR #400 is not the merged PR of ${PARENT} into main: run the plan again from main.`],
]) repoTest(`base: refused when the parent PR is ${name}`, (c) => {
  planCommit(c); ghAnswer(c, json); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 1); assert.equal(r.stdout, `${want}\n`); assert.equal(reportText(c), stackedReport());
});
repoTest('base: refused when the parent merged before the plan commit', (c) => {
  ghAnswer(c, merged()); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 1); assert.equal(r.stdout, 'stack: PR #400 merged before the plan commit: run the plan again from main.\n'); assert.equal(reportText(c), stackedReport());
});
repoTest('base: refused with a Final base and no Base line', (c) => {
  const text = '- **Final base**: `main`\n- **Stacked on**: #400\n\n## Timeline\n'; c.file(c.report, text); const r = c.invoke('base');
  assert.equal(r.status, 1); assert.equal(r.stdout, 'stack: the report has a Final base but no Base line\n'); assert.equal(reportText(c), text);
});
repoTest('base: a failed gh call is an error with no gh text', (c) => {
  planCommit(c); c.gh('echo "token ghp_0000 secret" >&2; exit 1'); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 2); assert.match(r.stderr, /gh pr view failed/); assert.doesNotMatch(r.stderr, /ghp_0000/); assert.equal(reportText(c), stackedReport());
});
repoTest('base: an unknown PR state is an error', (c) => {
  planCommit(c); ghAnswer(c, '{"state":"DRAFT"}'); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 2); assert.match(r.stderr, /gh gave no PR state/); assert.equal(reportText(c), stackedReport());
});
repoTest('base: a missing origin is an error with no gh call', (c) => {
  const m = ghAnswer(c, merged()); c.git('remote', 'set-url', 'origin', path.join(c.dir, 'missing')); c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 2); assert.match(r.stderr, /ls-remote failed/); assert.equal(called(m), false); assert.equal(reportText(c), stackedReport());
});
repoTest('base: a bad stacked pair needs no network', (c) => {
  const m = ghAnswer(c, merged()); c.git('remote', 'set-url', 'origin', path.join(c.dir, 'missing'));
  for (const [base, final] of [[`\`${PARENT}\``, '- **Final base**: `-x`\n'], [`\`${PARENT}\``, '- **Final base**: `staging..x`\n'], [`\`auto/${c.slug}\``, undefined], ['`auto/x.lock`', undefined]]) {
    const text = stackedReport(base, final); c.file(c.report, text); const r = c.invoke('base');
    assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, `stack: none\nbase: ${base.replace(/`/g, '')}\n`); assert.equal(reportText(c), text);
  }
  assert.equal(called(m), false);
});
repoTest('base: a Stacked on value that is no PR number needs no network', (c) => {
  const m = ghAnswer(c, merged()); c.git('remote', 'set-url', 'origin', path.join(c.dir, 'missing'));
  for (const on of ['400', '#abc', '#12345678', '']) {
    const text = stackedReport().replace('- **Stacked on**: #400\n', `- **Stacked on**: ${on}\n`); c.file(c.report, text); const r = c.invoke('base');
    assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, `stack: none\nbase: ${PARENT}\n`, on); assert.equal(reportText(c), text);
  }
  assert.equal(called(m), false);
});
repoTest('base: a Base that changed during the network calls is not written', (c) => {
  planCommit(c); const file = path.join(c.root, c.report), moved = stackedReport('`main`');
  // the fake gh answers "merged" and, like a resume in another process, writes another Base meanwhile
  writeFileSync(path.join(c.dir, 'moved.md'), moved);
  c.gh(`cp "${path.join(c.dir, 'moved.md')}" "${file}"\necho '${merged()}'`);
  c.file(c.report, stackedReport()); const r = c.invoke('base');
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, 'stack: none\nbase: main\n'); assert.equal(reportText(c), moved);
});
repoTest('base: a failed write leaves the report and a retry writes one line', (c) => {
  planCommit(c); ghAnswer(c, merged()); c.file(c.report, stackedReport());
  const folder = path.dirname(path.join(c.root, c.report)); chmodSync(folder, 0o555);
  let r; try { r = c.invoke('base'); } finally { chmodSync(folder, 0o755); }
  assert.equal(r.status, 2); assert.equal(reportText(c), stackedReport());
  const again = c.invoke('base'); assert.equal(again.status, 0, again.stderr); assert.equal(again.stdout, 'stack: switched\nbase: main\n');
  assert.equal(reportText(c).split('\n').filter((l) => l.includes('ship: base auto/20261217-a is gone')).length, 1);
});

repoTest('commit restores staged content after a clean filter changes it', ({ dir, file, git, mark, commit }) => {
  const filter = path.join(dir, 'filter.sh'), count = path.join(dir, 'count');
  writeFileSync(filter, `#!/bin/sh\nn=0\n[ ! -f "${count}" ] || n=$(cat "${count}")\nn=$((n+1))\necho "$n" > "${count}"\ncase "$(ps -o command= -p $PPID)" in *"git add"*) if [ -f "${count}.armed" ]; then echo changed; else cat; fi ;; *) cat ;; esac\n`, { mode: 0o755 });
  git('config', 'filter.changing.clean', filter); file('.gitattributes', 'src/login.ts filter=changing\n'); git('add', '.gitattributes'); git('commit', '-qm', 'filter');
  file('src/login.ts', 'staged'); git('add', 'src/login.ts'); file('src/login.ts', 'working'); const m = mark(); writeFileSync(`${count}.armed`, 'yes');
  const r = commit(m); assert.equal(r.status, 1); assert.match(r.stdout, /tree changed/); assert.equal(git('show', ':src/login.ts'), 'staged');
});
