#!/usr/bin/env node
// lane-check.selftest.mjs — tests of lane-check.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/lane-check.selftest.mjs
//
// Every fixture is made up (project acme-api, author Ana Example <ana@example.test>). Each test
// makes a new temp git repo with a base commit on main and a work branch.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, symlinkSync, unlinkSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { globToRegExp, ownerQuestionCount, fastLaneOf, diffChange, checkPaths, planPaths, notSized } from './lane-check.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lane-check.mjs');
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null',
  '-c', 'protocol.file.allow=always'];
const PKG = JSON.stringify({ name: 'acme-api', version: '1.0.0' }, null, 2) + '\n';
const ANSWERS = {
  pipeline: { fastLane: { riskyPaths: ['(^|/)auth/', '\\.controller\\.'] } },
  changelog: { versionFile: 'package.json' },
  stack: { lockfiles: ['pnpm-lock.yaml'] },
  rules: { contracts: { source: 'contracts' }, protectedPaths: ['src/generated/**'] },
};
const PLAN = '.plans/20261210-090000-demo.md';

const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const numbered = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n') + '\n';

/**
 * Makes a temp repo: main with the base files (answers in .claude/bootstrap.json, package.json,
 * src/a.ts, scripts/tool.js) plus extra, then the branch work. answers null = no answers file;
 * a text is written as it is.
 */
function repo({ answers = ANSWERS, extra = {}, drop = [] } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lane-check-test-'));
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  git(dir, 'init', '-q', '-b', 'main');
  const files = { 'package.json': PKG, 'src/a.ts': 'export const a = 1;\n', 'scripts/tool.js': numbered(10), ...extra };
  if (answers !== null) files['.claude/bootstrap.json'] = typeof answers === 'string' ? answers : JSON.stringify(answers, null, 2);
  for (const f of drop) delete files[f];
  for (const [f, text] of Object.entries(files)) put(f, text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  return { dir, put, file: (f) => path.join(dir, f), git: (...a) => git(dir, ...a) };
}

const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });

/** Runs the CLI in the repo, and checks that it changed nothing in the work tree. */
function run(r, ...args) {
  const before = git(r.dir, 'status', '--porcelain', '--untracked-files=all');
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.dir, encoding: 'utf8' });
  assert.equal(git(r.dir, 'status', '--porcelain', '--untracked-files=all'), before, 'lane-check changed the work tree');
  return res;
}

function expect(res, code, out) {
  assert.equal(res.status, code, `exit ${res.status}\n${res.stdout}${res.stderr}`);
  if (typeof out === 'string') assert.equal(res.stdout.trim(), out);
  else if (out) assert.match(res.stdout + res.stderr, out);
}

/** Writes a plan with the Affected files items (one line each) and extra sections, and runs plan mode. */
function plan(r, items, more = '') {
  const affected = items === null ? '' : `## Affected files\n\n${items.join('\n')}\n\n`;
  r.put(PLAN, `# Plan: demo\n\n- **Base**: main\n\n## Goal\n\nA fix.\n\n${affected}## Steps\n\n1. Do it.\n\n${more}`);
  return run(r, 'plan', PLAN);
}

const item = (p, text = 'modified') => `- \`${p}\` — ${text}`;

// --- plan mode -----------------------------------------------------------------------

test('plan: code files, the release note, the version raise and the plan do not block → fast', () => {
  const r = repo();
  try {
    // 4 code files = the limit 4: only because the release note, the version raise and the plan do not count
    expect(plan(r, [item('src/a.ts'), item('src/a.spec.ts', 'new'), item('src/b.ts'), item('src/c.ts'), item('changelog.d/x.yaml', 'new'),
      item('package.json', 'modified: the version raise'), item('.plans/p.md')]), 0, 'fast');
  } finally { cleanup(r); }
});

test('plan: stack.lockfiles adds a lockfile name and stack.manifests sets the manifests (R2)', () => {
  const r = repo({ answers: { ...ANSWERS, stack: { lockfiles: ['deps/acme.lock'], manifests: ['pyproject.toml'] } } });
  try {
    expect(plan(r, [item('src/a.ts'), item('deps/acme.lock')]), 1, 'full (R2 dependency: deps/acme.lock)');
    expect(plan(r, [item('src/a.ts'), item('pyproject.toml', 'modified: add the dependency httpx')]), 1, 'full (R2 dependency: pyproject.toml)');
    expect(plan(r, [item('src/a.ts'), item('yarn.lock')]), 1, 'full (R2 dependency: yarn.lock)');
  } finally { cleanup(r); }
});

test('plan: a version-file item that names a dependency, or no text, fails R2', () => {
  const r = repo();
  try {
    expect(plan(r, [item('src/a.ts'), item('package.json', 'modified: add the dependency zod and raise the version')]), 1, 'full (R2 dependency: package.json)');
    expect(plan(r, [item('src/a.ts'), '- `package.json`']), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(r); }
});

test('plan: each marker counts; a folder entry is one path and can be risky', () => {
  const r = repo();
  try {
    expect(plan(r, ['+ `src/b.ts`', '1. `src/c.ts`', '2) `src/d.ts`', '- `src/e.ts`', '* `src/f.ts`']), 1, 'full (R1 size: 5 files, limit 4)');
    expect(plan(r, [item('src/auth/', 'modified: the guard')]), 1, 'full (R6 risky path: src/auth/)');
  } finally { cleanup(r); }
});

test('plan: every path span of an item counts; a VERSION version file whose item says only "modified" counts', () => {
  const r = repo();
  try {
    expect(plan(r, ['- `src/a.ts` and `src/auth/jwt.ts` — modified']), 1, 'full (R6 risky path: src/auth/jwt.ts)');
  } finally { cleanup(r); }
  const v = repo({ answers: { ...ANSWERS, pipeline: { fastLane: { riskyPaths: ['^nothing/'], maxFiles: 1 } }, changelog: { versionFile: 'VERSION' } } });
  try {
    expect(plan(v, [item('src/a.ts'), item('VERSION')]), 1, 'full (R1 size: 2 files, limit 1)');
    expect(plan(v, [item('src/a.ts'), item('VERSION', 'modified: the version raise')]), 0, 'fast');
  } finally { cleanup(v); }
});

test('plan: a bullet inside a fence of Affected files does not count', () => {
  const r = repo();
  try {
    expect(plan(r, [item('src/a.ts'), '```', '- `src/auth/x.ts`', '```']), 0, 'fast');
  } finally { cleanup(r); }
});

test('plan: a submodule in Affected files fails R2', () => {
  const r = repo();
  try {
    r.git('update-index', '--add', '--cacheinfo', `160000,${r.git('rev-parse', 'HEAD').trim()},vendor/lib`);
    expect(plan(r, [item('vendor/lib', 'modified: the new commit')]), 1, 'full (R2 dependency: submodule vendor/lib)');
  } finally { cleanup(r); }
});

test('plan: five code files fail R1; maxFiles 5 makes them fast', () => {
  const five = ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/e.ts'].map((p) => item(p));
  const r = repo();
  try { expect(plan(r, five), 1, 'full (R1 size: 5 files, limit 4)'); } finally { cleanup(r); }
  const m = repo({ answers: { ...ANSWERS, pipeline: { fastLane: { riskyPaths: ['(^|/)auth/'], maxFiles: 5 } } } });
  try { expect(plan(m, five), 0, 'fast'); } finally { cleanup(m); }
});

test('plan: test files and Markdown files do not count in R1; a risky Markdown file still fails R6', () => {
  const r = repo();
  try {
    const code = ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'].map((p) => item(p));
    const free = ['src/a.spec.ts', 'src/__tests__/b.test.tsx', 'test/c.test.mjs', 'docs/guide.md', 'README.md', 'src/AGENTS.md'].map((p) => item(p));
    expect(plan(r, [...code, ...free]), 0, 'fast');
    expect(plan(r, [...code, item('src/e.ts'), ...free]), 1, 'full (R1 size: 5 files, limit 4)');
    expect(plan(r, Array.from({ length: 12 }, (_, i) => item(`docs/page-${i}.md`))), 0, 'fast');
    expect(plan(r, [item('docs/auth/login.md')]), 1, 'full (R6 risky path: docs/auth/login.md)');
  } finally { cleanup(r); }
});

test('notSized: test and Markdown paths of the common stacks; look-alikes count', () => {
  for (const p of ['src/a.spec.ts', 'src/a.test.tsx', 'x.selftest.mjs', 'apps/web/__tests__/a.ts', 'test/a.mjs', 'tests/a.py', 'e2e/login.ts',
    'pkg/a_test.go', 'tests/test_a.py', 'src/app.e2e-spec.ts', 'README.md', 'docs/a.mdx', 'AGENTS.md']) assert.equal(notSized(p), true, p);
  for (const p of ['src/a.ts', 'apps/test-worker/worker.mjs', 'src/latest.ts', 'src/contest/a.ts', 'src/testing.ts', 'src/md.ts']) assert.equal(notSized(p), false, p);
});

test('plan: no Affected files section, or an item without a path, fails R1', () => {
  const r = repo();
  try {
    expect(plan(r, null), 1, 'full (R1 size: no Affected files section)');
    expect(plan(r, [item('src/a.ts'), '- the tests']), 1, 'full (R1 size: Affected files item without a path: "the tests")');
  } finally { cleanup(r); }
});

test('plan: lockfiles and other manifests fail R2', () => {
  const r = repo();
  try {
    expect(plan(r, [item('pnpm-lock.yaml')]), 1, 'full (R2 dependency: pnpm-lock.yaml)');
    expect(plan(r, [item('apps/web/yarn.lock')]), 1, 'full (R2 dependency: apps/web/yarn.lock)');
    expect(plan(r, [item('apps/web/package.json', 'modified: the version raise')]), 1, 'full (R2 dependency: apps/web/package.json)');
  } finally { cleanup(r); }
});

test('plan: the contract source and a protected glob fail R3; look-alike paths do not', () => {
  const r = repo();
  try {
    expect(plan(r, [item('contracts/order.ts')]), 1, 'full (R3 contract: contracts/order.ts)');
    expect(plan(r, [item('contracts-old/x.ts')]), 0, 'fast');
    expect(plan(r, [item('src/generated/api/types.ts')]), 1, 'full (R3 contract: src/generated/api/types.ts)');
    expect(plan(r, [item('src/generatedX.ts')]), 0, 'fast');
  } finally { cleanup(r); }
});

test('plan and diff: a protected folder glob with no "/**" also covers the files below it (R3)', () => {
  const r = repo({ answers: { ...ANSWERS, rules: { protectedPaths: ['src/generated'] } }, extra: { 'src/generated/x.ts': 'export const x = 1;\n' } });
  try {
    expect(plan(r, [item('src/generated/api.ts')]), 1, 'full (R3 contract: src/generated/api.ts)');
    expect(plan(r, [item('src/generatedX.ts')]), 0, 'fast');
    // a plan folder above a tracked file below the protected folder
    expect(plan(r, [item('src/', 'modified: the pool')]), 1, 'full (R3 contract: src/)');
    const cfg = fastLaneOf(r.dir);
    assert.equal(checkPaths(['src/generated/deep/api.ts'], cfg, { lines: 1 }), 'R3 contract: src/generated/deep/api.ts');
    assert.equal(checkPaths(['lib/src/generated/api.ts'], cfg, { lines: 1 }), null);
  } finally { cleanup(r); }
});

test('plan: a migration folder or a migration hint fails R4', () => {
  const r = repo();
  try {
    expect(plan(r, [item('db/migrations/0001-x.sql', 'new')]), 1, 'full (R4 migration: db/migrations/0001-x.sql)');
    expect(plan(r, [item('src/a.ts')], '## How to verify\n\nrun migration:generate\n'), 1, 'full (R4 migration: the plan names "migration:generate")');
    // a folder entry with no trailing "/" is still a migration folder
    expect(plan(r, [item('db/migrations', 'new: a migration')]), 1, 'full (R4 migration: db/migrations)');
  } finally { cleanup(r); }
});

test('plan: a folder above the contract source, a protected file, a migrations folder or a risky file fails R3, R4 or R6', () => {
  const r = repo({
    answers: { ...ANSWERS, rules: { contracts: { source: 'api/contracts' }, protectedPaths: ['src/generated/**'] } },
    extra: { 'src/db/migrations/0001-init.sql': 'create table t (id int);\n', 'src/db/pool.ts': 'export const pool = 1;\n',
      'src/generated/api/types.ts': 'export type T = 1;\n', 'server/auth/jwt.ts': 'export const jwt = 1;\n' },
  });
  try {
    // the contract source is below the folder (it does not need to exist yet)
    expect(plan(r, [item('api/', 'new: the order endpoint')]), 1, 'full (R3 contract: api/)');
    expect(plan(r, [item('api', 'new: the order endpoint')]), 1, 'full (R3 contract: api)');
    // a tracked protected file below the folder (R3 comes before R4)
    expect(plan(r, [item('src/', 'modified: the pool')]), 1, 'full (R3 contract: src/)');
    // a tracked migrations folder below the folder, with and with no trailing "/"
    expect(plan(r, [item('src/db/', 'modified: the pool')]), 1, 'full (R4 migration: src/db/)');
    expect(plan(r, [item('src/db', 'modified: the pool')]), 1, 'full (R4 migration: src/db)');
    // a tracked risky file below the folder
    expect(plan(r, [item('server/', 'modified: the setup')]), 1, 'full (R6 risky path: server/)');
    // a file has nothing below it; a new folder and a look-alike folder have no tracked file below them
    expect(plan(r, [item('src/db/pool.ts'), item('src/dbx/', 'new'), item('scripts/'), item('serv/', 'new')]), 0, 'fast');
  } finally { cleanup(r); }
});

test('plan: the lane line of an earlier run does not fail R4 again', () => {
  const r = repo();
  try {
    r.put(PLAN, '# Plan: demo\n\n- **Base**: main\n- **Lane**: full (R4 migration: the plan names "migration:generate")\n\n## Affected files\n\n- `src/a.ts` — modified\n');
    expect(run(r, 'plan', PLAN), 0, 'fast');
  } finally { cleanup(r); }
});

test('plan: an empty layout.migrationHints keeps the default hint', () => {
  const r = repo({ answers: { ...ANSWERS, layout: { migrationHints: [] } } });
  try {
    expect(plan(r, [item('src/a.ts')], '## How to verify\n\nrun migration:generate\n'), 1, 'full (R4 migration: the plan names "migration:generate")');
  } finally { cleanup(r); }
});

test('plan: a version-file item that says "conversion" or "versioning" is not a version raise; a risky folder with no "/" fails R6', () => {
  const r = repo();
  try {
    expect(plan(r, [item('src/a.ts'), item('package.json', 'modified: the unit conversion settings')]), 1, 'full (R2 dependency: package.json)');
    expect(plan(r, [item('src/a.ts'), item('package.json', 'modified: versioning configuration')]), 1, 'full (R2 dependency: package.json)');
    expect(plan(r, [item('src/a.ts'), item('package.json', 'modified: the Version raise')]), 0, 'fast');
    expect(plan(r, [item('src/auth', 'modified: the guard')]), 1, 'full (R6 risky path: src/auth)');
  } finally { cleanup(r); }
});

test('plan: an open owner question fails R5; None does not', () => {
  const r = repo();
  try {
    expect(plan(r, [item('src/a.ts')], '## Questions for the owner\n\n- Who may see notes? A or B\n'), 1, 'full (R5 owner question: 1 open)');
    expect(plan(r, [item('src/a.ts')], '## Questions for the owner\n\n- None\n'), 0, 'fast');
    expect(plan(r, [item('src/a.ts')], '## questions for the owner:\n\n1. Which role? A or B\n+ Which page? A or B\n'), 1, 'full (R5 owner question: 2 open)');
  } finally { cleanup(r); }
});

test('plan: risky paths fail R6; the first failing rule wins', () => {
  const r = repo();
  try {
    expect(plan(r, [item('src/auth/jwt.ts')]), 1, 'full (R6 risky path: src/auth/jwt.ts)');
    expect(plan(r, [item('src/cases/case.controller.ts')]), 1, 'full (R6 risky path: src/cases/case.controller.ts)');
    expect(plan(r, ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/auth/x.ts'].map((p) => item(p))), 1, 'full (R1 size: 5 files, limit 4)');
  } finally { cleanup(r); }
});

test('plan: no pipeline.fastLane, or no answers file → full (off), exit 1', () => {
  const r = repo({ answers: { changelog: { versionFile: 'package.json' } } });
  try { expect(plan(r, [item('src/a.ts')]), 1, 'full (off: pipeline.fastLane is not set)'); } finally { cleanup(r); }
  const n = repo({ answers: null });
  try { expect(plan(n, [item('src/a.ts')]), 1, 'full (off: pipeline.fastLane is not set)'); } finally { cleanup(n); }
});

test('bad answers, a missing plan file and bad usage → exit 2', () => {
  for (const answers of ['{ not json', { pipeline: { fastLane: { riskyPaths: [] } } }, { pipeline: { fastLane: { riskyPaths: ['('] } } }]) {
    const r = repo({ answers });
    try {
      const res = plan(r, [item('src/a.ts')]);
      expect(res, 2, /^lane-check: /m);
    } finally { cleanup(r); }
  }
  const r = repo();
  try {
    expect(run(r, 'plan', '.plans/missing.md'), 2, /^lane-check: no plan file/m);
    expect(run(r, 'plan'), 2, /^usage:/m);
    expect(run(r, 'diff'), 2, /^usage:/m);
    expect(run(r, 'diff', 'main'), 2, /^usage:/m);
    expect(run(r, 'check', 'x'), 2, /^usage:/m);
  } finally { cleanup(r); }
});

// --- diff mode -----------------------------------------------------------------------

const diff = (r) => run(r, 'diff', '--base', 'main');
const raise = (r, version = '1.0.1') => r.put('package.json', PKG.replace('1.0.0', version));

test('diff: a 2-line edit, a release note and a version-only raise → fast', () => {
  const r = repo();
  try {
    r.put('scripts/tool.js', numbered(10).replace('line 3', 'line three'));
    r.put('changelog.d/x.yaml', 'kind: fix\n');
    raise(r);
    expect(diff(r), 0, 'fast');
    r.put('package.json', JSON.stringify({ name: 'acme-api', version: '1.0.1', dependencies: { zod: '^3.0.0' } }, null, 2) + '\n');
    expect(diff(r), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(r); }
});

test('diff: a changed nested "version" key is not a version-only raise', () => {
  const base = JSON.stringify({ name: 'acme-api', version: '1.0.0', deps: { a: { version: '2.0.0' } } }, null, 2) + '\n';
  const r = repo({ extra: { 'package.json': base } });
  try {
    r.put('package.json', base.replace('1.0.0', '1.0.1').replace('2.0.0', '2.0.1'));
    expect(diff(r), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(r); }
});

test('diff: changed lines over maxLines fail R1 (untracked, committed, uncommitted, a rename)', () => {
  const r = repo({ extra: { 'scripts/a.js': numbered(200), 'scripts/b.js': numbered(200), 'scripts/big.js': numbered(200) } });
  try {
    r.put('scripts/new.js', numbered(200));
    expect(diff(r), 1, 'full (R1 size: 200 changed lines, limit 150)');
    unlinkSync(r.file('scripts/new.js'));
    r.put('scripts/a.js', numbered(200).replace(/line (\d+)\n/g, (m, n) => (Number(n) <= 80 ? `edited ${n}\n` : m)));
    r.git('commit', '-q', '-am', 'edit a');
    expect(diff(r), 1, 'full (R1 size: 160 changed lines, limit 150)');
    r.git('reset', '-q', '--hard', 'main');
    r.put('scripts/b.js', numbered(200).replace(/line (\d+)\n/g, (m, n) => (Number(n) <= 80 ? `edited ${n}\n` : m)));
    expect(diff(r), 1, 'full (R1 size: 160 changed lines, limit 150)');
    r.git('checkout', '-q', '--', 'scripts/b.js');
    r.git('mv', 'scripts/big.js', 'scripts/huge.js');
    expect(diff(r), 1, 'full (R1 size: 400 changed lines, limit 150)');
  } finally { cleanup(r); }
  const m = repo({ answers: { ...ANSWERS, pipeline: { fastLane: { riskyPaths: ['(^|/)auth/'], maxLines: 300 } } } });
  try {
    m.put('scripts/new.js', numbered(200));
    expect(diff(m), 0, 'fast');
  } finally { cleanup(m); }
  const edge = repo();
  try {
    edge.put('scripts/new.js', numbered(150));
    expect(diff(edge), 0, 'fast');
    edge.put('scripts/new.js', numbered(151));
    expect(diff(edge), 1, 'full (R1 size: 151 changed lines, limit 150)');
  } finally { cleanup(edge); }
});

test('diff: test and Markdown lines do not count in R1', () => {
  const r = repo();
  try {
    r.put('src/a.spec.ts', numbered(400));
    r.put('docs/guide.md', numbered(400));
    r.put('scripts/tool.js', numbered(10).replace('line 3', 'line three'));
    assert.equal(diffChange(r.dir, 'main', 'package.json').lines, 2);
    expect(diff(r), 0, 'fast');
    r.put('scripts/new.js', numbered(151));
    expect(diff(r), 1, 'full (R1 size: 153 changed lines, limit 150)');
  } finally { cleanup(r); }
});

test('diffChange: exact line counts (edits, no final newline, binary, symlink, empty file)', () => {
  const r = repo({ extra: { 'f.txt': 'a\nb\nc\n' } });
  try {
    const cfg = fastLaneOf(r.dir);
    r.put('f.txt', 'a\nX\n');
    r.put('n.txt', '1\n2\n3\n4\n5');
    assert.equal(diffChange(r.dir, 'main', cfg.versionFile).lines, 8);
    writeFileSync(r.file('bin.dat'), Buffer.from([1, 0, 2, 0, 3]));
    r.git('add', 'bin.dat');
    r.git('commit', '-q', '-m', 'binary');
    assert.equal(diffChange(r.dir, 'main', cfg.versionFile).lines, 9);
    writeFileSync(r.file('u.dat'), Buffer.from([0, 1, 2]));
    symlinkSync('f.txt', r.file('link'));
    assert.equal(diffChange(r.dir, 'main', cfg.versionFile).lines, 11);
    writeFileSync(r.file('empty.txt'), '');
    const d = diffChange(r.dir, 'main', cfg.versionFile);
    assert.equal(d.lines, 11);
    assert.deepEqual(d.paths, ['bin.dat', 'empty.txt', 'f.txt', 'link', 'n.txt', 'u.dat']);
  } finally { cleanup(r); }
});

test('diff: committed changes count (a committed auth edit plus an uncommitted edit → R6)', () => {
  const r = repo({ extra: { 'src/auth/jwt.ts': 'export const jwt = 1;\n' } });
  try {
    r.put('src/auth/jwt.ts', 'export const jwt = 2;\n');
    r.git('commit', '-q', '-am', 'auth');
    r.put('src/a.ts', 'export const a = 2;\n');
    expect(diff(r), 1, 'full (R6 risky path: src/auth/jwt.ts)');
  } finally { cleanup(r); }
});

test('diff: a deleted, a new or a mode-changed version file counts (R2), never exit 2', () => {
  const del = repo();
  try {
    del.git('rm', '-q', 'package.json');
    expect(diff(del), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(del); }
  const add = repo({ drop: ['package.json'] });
  try {
    raise(add);
    expect(diff(add), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(add); }
  const mode = repo();
  try {
    raise(mode);
    chmodSync(mode.file('package.json'), 0o755);
    expect(diff(mode), 1, 'full (R2 dependency: package.json)');
  } finally { cleanup(mode); }
});

/** Makes an embedded repo with one commit in the folder dir. */
function innerRepo(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(dir, 'lib.js'), 'export const lib = 1;\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'lib');
}

test('diff: a changed submodule with ignore = all and a dirty one with ignore = dirty fail R2', () => {
  const r = repo({ extra: { '.gitmodules': '[submodule "vendor/lib"]\n\tpath = vendor/lib\n\turl = ./lib\n\tignore = all\n' } });
  try {
    innerRepo(r.file('vendor/lib'));
    r.git('add', 'vendor/lib');
    r.git('commit', '-q', '-m', 'add the submodule');
    r.git('branch', '-f', 'main');
    writeFileSync(r.file('vendor/lib/lib.js'), 'export const lib = 2;\n');
    git(r.file('vendor/lib'), 'commit', '-q', '-am', 'lib 2');
    expect(diff(r), 1, 'full (R2 dependency: submodule vendor/lib)');
  } finally { cleanup(r); }
  const d = repo({ extra: { '.gitmodules': '[submodule "vendor/lib"]\n\tpath = vendor/lib\n\turl = ./lib\n\tignore = dirty\n' } });
  try {
    innerRepo(d.file('vendor/lib'));
    d.git('add', 'vendor/lib');
    d.git('commit', '-q', '-m', 'add the submodule');
    d.git('branch', '-f', 'main');
    writeFileSync(d.file('vendor/lib/lib.js'), 'export const lib = 3;\n');
    expect(diff(d), 1, 'full (R2 dependency: submodule vendor/lib)');
  } finally { cleanup(d); }
});

test('diff: a submodule with no ignore setting fails R2 when its commit changed or when it is dirty', () => {
  const gm = '[submodule "vendor/lib"]\n\tpath = vendor/lib\n\turl = ./lib\n';
  const setup = (r) => {
    innerRepo(r.file('vendor/lib'));
    r.git('add', 'vendor/lib');
    r.git('commit', '-q', '-m', 'add the submodule');
    r.git('branch', '-f', 'main');
  };
  const c = repo({ extra: { '.gitmodules': gm } });
  try {
    setup(c);
    expect(diff(c), 0, 'fast');
    writeFileSync(c.file('vendor/lib/lib.js'), 'export const lib = 2;\n');
    git(c.file('vendor/lib'), 'commit', '-q', '-am', 'lib 2');
    expect(diff(c), 1, 'full (R2 dependency: submodule vendor/lib)');
  } finally { cleanup(c); }
  const d = repo({ extra: { '.gitmodules': gm } });
  try {
    setup(d);
    writeFileSync(d.file('vendor/lib/lib.js'), 'export const lib = 3;\n');
    expect(diff(d), 1, 'full (R2 dependency: submodule vendor/lib)');
  } finally { cleanup(d); }
});

test('diff: an untracked embedded repo fails R2 (exit 1) and counts 0 lines; an uninitialized unchanged submodule does not count', () => {
  const r = repo();
  try {
    innerRepo(r.file('vendor/emb'));
    r.put('src/a.ts', 'export const a = 2;\n');
    expect(diff(r), 1, 'full (R2 dependency: submodule vendor/emb)');
    const d = diffChange(r.dir, 'main', 'package.json');
    assert.equal(d.lines, 2);
    assert.deepEqual(d.submodules, ['vendor/emb']);
  } finally { cleanup(r); }
  const u = repo();
  try {
    u.git('update-index', '--add', '--cacheinfo', `160000,${u.git('rev-parse', 'HEAD').trim()},vendor/lib`);
    u.git('commit', '-q', '-m', 'gitlink');
    u.git('branch', '-f', 'main');
    // a submodule that is not initialized has an empty folder (a missing folder is a deletion)
    mkdirSync(u.file('vendor/lib'), { recursive: true });
    u.put('src/a.ts', 'export const a = 2;\n');
    expect(diff(u), 0, 'fast');
  } finally { cleanup(u); }
});

test('diff: a bad base → exit 2', () => {
  const r = repo();
  try { expect(run(r,'diff', '--base', 'no-such-ref'), 2, /^lane-check: /m); } finally { cleanup(r); }
});

// --- unit functions ------------------------------------------------------------------

test('globToRegExp: the gitignore form of the path rules', () => {
  const m = (g, p) => globToRegExp(g).test(p);
  assert.ok(m('src/generated/**', 'src/generated/a/b.ts'));
  assert.ok(!m('src/generated/**', 'src/generatedX.ts'));
  assert.ok(m('*.env', 'a.env') && m('*.env', 'x/a.env'));
  assert.ok(m('/src/*.ts', 'src/a.ts') && !m('/src/*.ts', 'x/src/a.ts'));
  assert.ok(m('gen/', 'gen/a/b.ts') && m('gen/', 'x/gen/a.ts'));
  assert.ok(m('/secret', 'secret') && !m('/secret', 'nested/secret'));
  assert.ok(m('src/?.ts', 'src/a.ts') && !m('src/?.ts', 'src/ab.ts'));
  assert.equal(globToRegExp('//etc/x'), null);
  assert.equal(globToRegExp('~/x'), null);
});

test('ownerQuestionCount, planPaths and fastLaneOf', () => {
  assert.equal(ownerQuestionCount('## Questions for the owner\n\n- A?\n- B?\n- N/A\n\n## Steps\n\n- not a question\n'), 2);
  assert.equal(ownerQuestionCount('# Plan\n\nno section\n'), 0);
  assert.deepEqual(planPaths('## Affected files\n\n- `./src/a.ts` — new: `x y`\n'), { found: true, items: [{ path: 'src/a.ts', text: '— new:' }] });
  const at = (answers) => {
    const r = repo({ answers });
    return { r, cfg: () => fastLaneOf(r.dir) };
  };
  const n = at({ pipeline: { fastLane: null } });
  try { assert.deepEqual(n.cfg(), { off: true }); } finally { cleanup(n.r); }
  const big = at({ pipeline: { fastLane: { riskyPaths: ['^a/'], maxFiles: 51 } } });
  try { assert.throws(big.cfg, /pipeline\.fastLane\.maxFiles/); } finally { cleanup(big.r); }
  const unknown = at({ pipeline: { fastLane: { riskyPaths: ['^a/'], extra: 1 } } });
  try { assert.throws(unknown.cfg, /pipeline\.fastLane\.extra is unknown/); } finally { cleanup(unknown.r); }
  const zero = at({ pipeline: { fastLane: { riskyPaths: ['^a/'], maxLines: 0 } } });
  try { assert.throws(zero.cfg, /pipeline\.fastLane\.maxLines must be a whole number from 1 to 5000/); } finally { cleanup(zero.r); }
  const nul = at({ pipeline: { fastLane: { riskyPaths: ['^a/'], maxFiles: null, maxLines: null } } });
  try {
    const c = nul.cfg();
    assert.equal(c.maxFiles, 4);
    assert.equal(c.maxLines, 150);
  } finally { cleanup(nul.r); }
  const cs = at({ ...ANSWERS, rules: { contracts: { source: './contracts/' } } });
  try { assert.equal(checkPaths(['contracts/order.ts'], cs.cfg()), 'R3 contract: contracts/order.ts'); } finally { cleanup(cs.r); }
});
