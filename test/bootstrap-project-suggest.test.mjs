// Tests for skills/bootstrap-project: the empty "find yourself" values (suggest.mjs) and the render.mjs modes
// --gaps, --take, --decline and --line-free. Made-up repos (acme-api) under os.tmpdir(); no service, no network.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLE, SKILL, node, bootstrapRepo, render, GIT_ID } from './bootstrap-project-helpers.mjs';

const suggest = await import(path.join(SKILL, 'scripts/suggest.mjs'));
const { findGaps, lineFree, waitFree, REASONS, SHARD_DEFAULT } = suggest;

const ANSWERS = '.claude/bootstrap.json';
// the temp folders of the CLI tests, removed at the end
const TMP = [];
const tmpDir = (prefix) => { const d = mkdtempSync(path.join(os.tmpdir(), prefix)); TMP.push(d); return d; };
after(() => { for (const d of TMP) rmSync(d, { recursive: true, force: true }); });
const JEST_TEST = 'pnpm exec jest --maxWorkers=<workers> --shard=<shard>/<shards>';
const JEST_SCOPED = 'pnpm exec jest --maxWorkers=<workers> <file>';

// the example answers without the values the suggestions fill
const baseAnswers = (edit = () => {}) => {
  const p = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  delete p.pipeline.unitPaths;
  delete p.pipeline.e2ePaths;
  delete p.pipeline.shards;
  p.stack.commands.test = 'pnpm test';
  p.stack.commands.testScoped = 'pnpm exec jest <file>';
  p.stack.commands.testE2e = '';
  edit(p);
  return p;
};

// a made-up repo folder with these files ({ path: text }); package.json takes an object
function fakeRepo(files) {
  const repo = mkdtempSync(path.join(os.tmpdir(), 'suggest-test-'));
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    writeFileSync(path.join(repo, f), typeof text === 'string' ? text : JSON.stringify(text));
  }
  return repo;
}
const jestFiles = (scripts = { test: 'jest' }, extra = {}) => ({
  'package.json': { name: 'acme-api', scripts },
  'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  'src/a1.test.ts': '', 'src/a2.test.ts': '', 'src/a3.test.ts': '',
  ...extra,
});
const gapsOf = (files, edit) => {
  const repo = fakeRepo(files);
  try { return findGaps(baseAnswers(edit), repo); } finally { rmSync(repo, { recursive: true, force: true }); }
};
const gap = (gaps, key) => gaps.find((g) => g.key === key);
// the gap of stack.commands.test for one package script body (no lockfile unless given)
const testGapFor = (body, extra = {}, cmd = 'npm test') => gap(gapsOf({ 'package.json': { name: 'acme-api', scripts: { test: body } }, 'package-lock.json': '{}', ...extra },
  (p) => { p.stack.commands.test = cmd; }), 'stack.commands.test');

// ---------------------------------------------------------------------------
// findGaps()
// ---------------------------------------------------------------------------

test('findGaps: a Jest repo gets the test command, 4 unit shards that need it, and the scoped command', () => {
  const gaps = gapsOf(jestFiles());
  assert.deepEqual(gaps.map((g) => g.key), ['stack.commands.test', 'pipeline.shards.full', 'stack.commands.testScoped']);
  assert.deepEqual(gap(gaps, 'stack.commands.test'), { key: 'stack.commands.test', now: 'pnpm test', effect: 'no <workers> mark: the runner picks its own workers', suggested: JEST_TEST, reason: null, needs: [] });
  assert.deepEqual(gap(gaps, 'pipeline.shards.full'), { key: 'pipeline.shards.full', now: null, effect: 'the unit suite is one ticket that waits for the whole suite budget', suggested: SHARD_DEFAULT, reason: null, needs: ['stack.commands.test'] });
  assert.equal(SHARD_DEFAULT, 4);
  assert.equal(gap(gaps, 'stack.commands.testScoped').suggested, JEST_SCOPED);
  assert.equal(gap(gaps, 'pipeline.unitPaths'), undefined);
});

test('findGaps: a managed <workers> mark with no <shard> still gets the shard flag; a set shard value ends both gaps', () => {
  const gaps = gapsOf(jestFiles(), (p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; });
  const t = gap(gaps, 'stack.commands.test');
  assert.equal(t.suggested, JEST_TEST);
  assert.equal(t.effect, 'no <shard> mark: the suite cannot run in parts');
  assert.deepEqual(gap(gaps, 'pipeline.shards.full').needs, ['stack.commands.test']);
  const one = gapsOf(jestFiles(), (p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; p.pipeline.shards = { full: 1 }; });
  assert.equal(gap(one, 'stack.commands.test'), undefined);
  assert.equal(gap(one, 'pipeline.shards.full'), undefined);
});

test('findGaps: a declined test command leaves the shards gap with no suggestion and a reason that names it', () => {
  const gaps = gapsOf(jestFiles(), (p) => { p.pipeline.suggestDeclined = ['stack.commands.test']; });
  assert.equal(gap(gaps, 'stack.commands.test'), undefined);
  const s = gap(gaps, 'pipeline.shards.full');
  assert.equal(s.suggested, null);
  assert.match(s.reason, /stack\.commands\.test, which is declined/);
});

test('findGaps: marks are not shell characters, and extra arguments stay', () => {
  const gaps = gapsOf(jestFiles(), (p) => { p.stack.commands.test = 'pnpm test -- --ci'; p.stack.commands.testScoped = 'pnpm test -- <file>'; });
  assert.equal(gap(gaps, 'stack.commands.test').suggested, 'pnpm exec jest --maxWorkers=<workers> --shard=<shard>/<shards> --ci');
  assert.equal(gap(gaps, 'stack.commands.testScoped').suggested, JEST_SCOPED);
  const managed = gapsOf(jestFiles(), (p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; });
  assert.notEqual(gap(managed, 'stack.commands.test').reason, REASONS.shell);
});

test('findGaps: a declined shard value keeps the shard flag out of the test command', () => {
  const managed = gapsOf(jestFiles(), (p) => { p.stack.commands.test = 'pnpm exec jest --maxWorkers=<workers>'; p.pipeline.suggestDeclined = ['pipeline.shards.full']; });
  assert.equal(gap(managed, 'stack.commands.test'), undefined);
  assert.equal(gap(managed, 'pipeline.shards.full'), undefined);
  const plain = gapsOf(jestFiles(), (p) => { p.pipeline.suggestDeclined = ['pipeline.shards.full']; });
  assert.equal(gap(plain, 'stack.commands.test').suggested, 'pnpm exec jest --maxWorkers=<workers>');
});

test('findGaps: a node script with --test, a node option that limits, and npm options before -- get a reason', () => {
  assert.equal(testGapFor('node scripts/run-tests.mjs --test').reason, REASONS.wrapper);
  assert.equal(testGapFor('node --test-concurrency=1 --test test/').reason, REASONS.limits);
  assert.equal(testGapFor('jest', {}, 'npm run test --workspace=api').reason, REASONS.npmOptions);
  assert.equal(testGapFor('jest', {}, 'npm test --silent -- --ci').reason, REASONS.npmOptions);
  assert.equal(testGapFor('jest', {}, 'npm test -- --ci').suggested, 'npm exec -- jest --maxWorkers=<workers> --shard=<shard>/<shards> --ci');
  assert.equal(testGapFor('node --experimental-vm-modules --test test/').suggested, 'node --experimental-vm-modules --test --test-concurrency=<workers> --test-shard=<shard>/<shards> test/');
  // a mark before --test is kept, with no second flag
  assert.equal(testGapFor('node --test-concurrency=<workers> --test test/').suggested, 'node --test-concurrency=<workers> --test --test-shard=<shard>/<shards> test/');
  // --filter of jest (a filter module) is not the "each package" filter of a package manager
  assert.equal(testGapFor('jest --filter=./filter.js').suggested, 'npm exec -- jest --maxWorkers=<workers> --shard=<shard>/<shards> --filter=./filter.js');
});

test('findGaps: Vitest with a package-lock and node --test with no lockfile', () => {
  const v = testGapFor('vitest run --coverage');
  assert.equal(v.suggested, 'npm exec -- vitest run --maxWorkers=<workers> --shard=<shard>/<shards> --coverage');
  const n = gap(gapsOf({ 'package.json': { name: 'acme-api', scripts: { test: 'node --test --test-timeout=600000 test/*.test.mjs' } } },
    (p) => { p.stack.commands.test = 'npm test'; }), 'stack.commands.test');
  assert.equal(n.suggested, 'node --test --test-concurrency=<workers> --test-shard=<shard>/<shards> --test-timeout=600000 test/*.test.mjs');
});

test('findGaps: each command that is not one direct runner call gets its reason and no suggestion', () => {
  const cases = [
    ['pnpm -r --if-present test', {}, REASONS.each],
    ['node scripts/run.mjs vitest run', {}, REASONS.wrapper],
    ['tsx a.ts && playwright test', {}, REASONS.several],
    ['jest --runInBand', {}, REASONS.limits],
    ['jest', { 'jest.config.js': 'module.exports = { maxWorkers: 2 };\n' }, REASONS.limits],
    ['playwright test', { 'playwright.config.ts': 'export default { workers: 1 };\n' }, REASONS.limits],
    ['jest --config jest.ci.js', { 'jest.ci.js': 'module.exports = { maxWorkers: 1 };\n' }, REASONS.limits],
    ['pytest', {}, REASONS.noRule],
    ['bun test', {}, REASONS.noRule],
    ["jest --testNamePattern='a b'", {}, REASONS.shell],
    ["jest --testNamePattern='a|b'", {}, REASONS.shell],
    ['jest > out.txt', {}, REASONS.shell],
    ['npx jest', {}, REASONS.wrapper],
    ['cross-env CI=1 jest', {}, REASONS.wrapper],
  ];
  for (const [body, extra, reason] of cases) {
    const g = testGapFor(body, extra);
    assert.equal(g.suggested, null, body);
    assert.equal(g.reason, reason, body);
  }
  assert.match(REASONS.noRule, /no rule for this runner/);
  // a pre<name> step
  const pre = gap(gapsOf({ 'package.json': { scripts: { test: 'jest', pretest: 'tsc' } }, 'package-lock.json': '{}' }, (p) => { p.stack.commands.test = 'npm test'; }), 'stack.commands.test');
  assert.equal(pre.reason, REASONS.prePost);
  // no reason for a command with a reason in the shards gap: it is not listed
  assert.equal(gap(gapsOf({ 'package.json': { scripts: { test: 'pytest' } }, 'package-lock.json': '{}' }, (p) => { p.stack.commands.test = 'npm test'; }), 'pipeline.shards.full'), undefined);
});

test('findGaps: the exec prefix comes from the lockfile, else from the command; else no suggestion', () => {
  const kept = gap(gapsOf({ 'package.json': { scripts: {} } }, (p) => { p.stack.commands.test = 'pnpm exec jest'; }), 'stack.commands.test');
  assert.equal(kept.suggested, 'pnpm exec jest --maxWorkers=<workers> --shard=<shard>/<shards>');
  const none = gap(gapsOf({ 'package.json': { scripts: { test: 'jest' } } }, (p) => { p.stack.commands.test = 'npm test'; }), 'stack.commands.test');
  assert.equal(none.suggested, null);
  assert.equal(none.reason, REASONS.noLockfile);
  assert.match(none.reason, /package manager is not known/);
});

test('findGaps: an invalid package.json gives its reason on every command gap and does not throw', () => {
  const gaps = gapsOf({ 'package.json': '{ not json', 'pnpm-lock.yaml': '' });
  assert.ok(gaps.length >= 2);
  for (const g of gaps.filter((x) => x.key.startsWith('stack.commands.'))) {
    assert.equal(g.suggested, null);
    assert.equal(g.reason, 'package.json cannot be read');
  }
});

test('findGaps: full marks, a declined key, an unknown declined text and an empty testE2e give no gap', () => {
  const full = gapsOf(jestFiles(), (p) => { p.stack.commands.test = JEST_TEST; p.stack.commands.testScoped = JEST_SCOPED; });
  assert.deepEqual(full.map((g) => g.key), ['pipeline.shards.full']);
  assert.deepEqual(full[0].needs, []);
  const declined = gapsOf(jestFiles(), (p) => { p.pipeline.suggestDeclined = ['stack.commands.testScoped', 'pipeline.unknownField']; });
  assert.equal(gap(declined, 'stack.commands.testScoped'), undefined);
  assert.ok(gap(declined, 'stack.commands.test'));
  const keys = gapsOf(jestFiles()).map((g) => g.key);
  for (const k of ['stack.commands.testE2e', 'pipeline.shards.e2e', 'pipeline.e2ePaths']) assert.ok(!keys.includes(k), k);
});

test('findGaps: a Playwright testE2e gets the workers flag; its shards and paths are hints with no value', () => {
  const gaps = gapsOf(jestFiles(), (p) => { p.stack.commands.testE2e = 'pnpm exec playwright test'; });
  assert.equal(gap(gaps, 'stack.commands.testE2e').suggested, 'pnpm exec playwright test --workers=<workers>');
  const e2e = gap(gaps, 'pipeline.shards.e2e');
  assert.equal(e2e.suggested, null);
  assert.match(e2e.reason, /shares no state/);
  const paths = gap(gaps, 'pipeline.e2ePaths');
  assert.equal(paths.suggested, null);
  assert.match(paths.reason, /checklist row/);
});

// ---------------------------------------------------------------------------
// the test line: lineFree() and waitFree()
// ---------------------------------------------------------------------------

test('lineFree: tickets, the load and the test workers decide; ticketsOnly skips only the load', () => {
  assert.equal(lineFree({ tickets: 0, load1: 1, cores: 14 }).free, true);
  const t = lineFree({ tickets: 2, load1: 1, cores: 14 });
  assert.equal(t.free, false);
  assert.match(t.why, /2 tickets/);
  const l = lineFree({ tickets: 0, load1: 4, cores: 14 });
  assert.equal(l.free, false);
  assert.match(l.why, /load 4\.0 on 14 cores/);
  assert.equal(lineFree({ tickets: 0, load1: 4, cores: 14 }, { ticketsOnly: true }).free, true);
  for (const ticketsOnly of [false, true]) {
    const r = lineFree({ tickets: 0, load1: 1, cores: 14, remote: true }, { ticketsOnly });
    assert.equal(r.free, false);
    assert.match(r.why, /test workers are on/);
  }
});

test('waitFree: polls until free, or stops after waitS seconds, with no real wait', async () => {
  const run = async (waitS) => {
    let t = 1_000_000;
    let reads = 0;
    const read = () => { reads++; return lineFree({ tickets: reads <= 2 ? 1 : 0, load1: 0, cores: 8 }); };
    const r = await waitFree({}, { waitS, pollS: 30, now: () => t, sleep: async (s) => { t += s * 1000; }, read });
    return { r, reads, t };
  };
  const a = await run(900);
  assert.equal(a.r.free, true);
  assert.equal(a.reads, 3);
  assert.equal(a.r.waitedS, 60);
  assert.equal(a.r.at, a.t);
  const b = await run(30);
  assert.equal(b.r.free, false);
  assert.equal(b.reads, 2);
  // the last sleep stops at waitS: 45 s gives one 30 s poll and one 15 s poll (the third read is free)
  const c = await run(45);
  assert.equal(c.reads, 3);
  assert.equal(c.r.waitedS, 45);
});

test('checkParams: pipeline.suggestDeclined is a list of texts', () => {
  const ok = baseAnswers((p) => { p.pipeline.suggestDeclined = ['stack.commands.testScoped']; });
  assert.deepEqual(render.checkParams(ok), []);
  for (const bad of ['x', [1]]) {
    const p = baseAnswers((q) => { q.pipeline.suggestDeclined = bad; });
    assert.ok(render.checkParams(p).some((e) => e.includes('pipeline.suggestDeclined')), JSON.stringify(bad));
  }
});

// ---------------------------------------------------------------------------
// the CLI modes on an applied Jest repo
// ---------------------------------------------------------------------------

const git = (repo, args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
const porcelain = (repo) => git(repo, ['status', '--porcelain', '--untracked-files=all']);
const readAnswers = (repo) => JSON.parse(readFileSync(path.join(repo, ANSWERS), 'utf8'));
const run = (repo, ...args) => node('render.mjs', ['.', ...args], repo);
const jsonOf = (r) => { assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
// the Jest files over the helper's package.json
const writeJest = (repo) => {
  for (const [f, text] of Object.entries(jestFiles())) {
    mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    writeFileSync(path.join(repo, f), typeof text === 'string' ? text : JSON.stringify(text));
  }
};
const toBase = (p) => {
  delete p.pipeline.unitPaths;
  delete p.pipeline.e2ePaths;
  delete p.pipeline.shards;
  p.stack.commands.test = 'pnpm test';
  p.stack.commands.testScoped = 'pnpm exec jest <file>';
  return p;
};

// set up once, then each test works on its own copy
const applied = (() => {
  const r = bootstrapRepo(toBase);
  writeJest(r.repo);
  const a = node('render.mjs', ['.', '--upgrade', '--stage', r.stage, '--apply', 'all'], r.repo);
  assert.equal(a.status, 0, a.stderr);
  git(r.repo, ['add', '-A']);
  git(r.repo, [...GIT_ID, 'commit', '-q', '-m', 'base']);
  TMP.push(r.dir);
  return r;
})();
const copyRepo = () => {
  const dir = tmpDir('suggest-cli-');
  const repo = path.join(dir, 'acme-api');
  cpSync(applied.repo, repo, { recursive: true });
  return repo;
};

test('--gaps: lists the 3 gaps and writes nothing; it also runs with a missing owner value', () => {
  const repo = copyRepo();
  const before = readFileSync(path.join(repo, ANSWERS), 'utf8');
  const gaps = jsonOf(run(repo, '--gaps'));
  assert.deepEqual(gaps.map((g) => g.key), ['stack.commands.test', 'pipeline.shards.full', 'stack.commands.testScoped']);
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), before);
  assert.equal(porcelain(repo), '');
  const p = readAnswers(repo);
  p.changelog.noEntry = 'body';
  delete p.changelog.validateCmd;
  writeFileSync(path.join(repo, ANSWERS), JSON.stringify(p, null, 2) + '\n');
  assert.equal(jsonOf(run(repo, '--gaps')).length, 3);
});

test('--take: writes the two commands into bootstrap.json only, then the shard value; the gaps are gone', () => {
  const repo = copyRepo();
  const hash = readAnswers(repo).renderHash;
  assert.ok(hash);
  const out = jsonOf(run(repo, '--take', 'stack.commands.test,stack.commands.testScoped'));
  assert.deepEqual(out, {
    take: { 'stack.commands.test': JEST_TEST, 'stack.commands.testScoped': JEST_SCOPED },
    before: { 'stack.commands.test': 'pnpm test', 'stack.commands.testScoped': 'pnpm exec jest <file>' },
  });
  const a = readAnswers(repo);
  assert.equal(a.stack.commands.test, JEST_TEST);
  assert.equal(a.stack.commands.testScoped, JEST_SCOPED);
  assert.equal(a.renderHash, hash);
  assert.equal(porcelain(repo).trim(), `M ${ANSWERS}`);
  const s = jsonOf(run(repo, '--take', 'pipeline.shards.full'));
  assert.deepEqual(s, { take: { 'pipeline.shards.full': 4 }, before: { 'pipeline.shards.full': null } });
  assert.equal(readAnswers(repo).pipeline.shards.full, 4);
  const keys = jsonOf(run(repo, '--gaps')).map((g) => g.key);
  for (const k of ['stack.commands.test', 'pipeline.shards.full', 'stack.commands.testScoped']) assert.ok(!keys.includes(k), k);
});

test('--take refuses with no write: a missing needed key, a gap with no suggestion, a key that is not a gap', () => {
  const repo = copyRepo();
  const before = readFileSync(path.join(repo, ANSWERS), 'utf8');
  const r = run(repo, '--take', 'pipeline.shards.full');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /needs stack\.commands\.test/);
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), before);
  for (const k of ['stack.commands.lint', 'pipeline.unitPaths']) {
    const x = run(repo, '--take', k);
    assert.equal(x.status, 1, k);
    assert.match(x.stderr, /not a gap/, k);
  }
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), before);
  // a hint gap: no suggestion
  const p = readAnswers(repo);
  p.stack.commands.testE2e = 'pnpm exec playwright test';
  const text = JSON.stringify(p, null, 2) + '\n';
  writeFileSync(path.join(repo, ANSWERS), text);
  const e = run(repo, '--take', 'pipeline.shards.e2e');
  assert.equal(e.status, 1);
  assert.match(e.stderr, /no suggestion/);
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), text);
  // a second take of a key that was taken
  jsonOf(run(repo, '--take', 'stack.commands.testScoped'));
  const taken = readFileSync(path.join(repo, ANSWERS), 'utf8');
  const again = run(repo, '--take', 'stack.commands.testScoped');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /not a gap: stack\.commands\.testScoped \(already set or declined\)/);
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), taken);
});

test('--decline: adds the key once, ends its gap, and refuses keys outside the suggest fields', () => {
  const repo = copyRepo();
  assert.deepEqual(jsonOf(run(repo, '--decline', 'stack.commands.testScoped')), { decline: ['stack.commands.testScoped'] });
  assert.deepEqual(readAnswers(repo).pipeline.suggestDeclined, ['stack.commands.testScoped']);
  jsonOf(run(repo, '--decline', 'stack.commands.testScoped'));
  assert.deepEqual(readAnswers(repo).pipeline.suggestDeclined, ['stack.commands.testScoped']);
  assert.ok(!jsonOf(run(repo, '--gaps')).some((g) => g.key === 'stack.commands.testScoped'));
  for (const k of ['stack.commands.lint', 'pipeline.unitPaths']) assert.equal(run(repo, '--decline', k).status, 1, k);
});

test('--take and --decline refuse a symlinked answers file without changing its target', () => {
  const repo = copyRepo();
  const file = path.join(repo, ANSWERS);
  const target = path.join(path.dirname(repo), 'answers.json');
  const before = readFileSync(file, 'utf8');
  writeFileSync(target, before);
  rmSync(file);
  symlinkSync(target, file);
  for (const mode of ['--take', '--decline']) {
    const result = run(repo, mode, 'stack.commands.testScoped');
    assert.equal(result.status, 1, mode);
    assert.match(result.stderr, /symlink/, mode);
    assert.equal(readFileSync(target, 'utf8'), before, mode);
  }
});

test('one mode per call: mixed modes and --wait without --line-free stop with no write', () => {
  const repo = copyRepo();
  const before = readFileSync(path.join(repo, ANSWERS), 'utf8');
  for (const args of [['--take', 'stack.commands.test', '--set', 'changelog.validateCmd=x'], ['--gaps', '--apply', 'all'], ['--line-free', '--json']]) {
    const r = run(repo, ...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /one mode per call/, args.join(' '));
  }
  assert.equal(run(repo, '--wait', '5').status, 1);
  // a key list split at a space: the second key would be lost
  const split = run(repo, '--take', 'stack.commands.test,', 'stack.commands.testScoped');
  assert.equal(split.status, 1);
  assert.match(split.stderr, /unexpected argument "stack\.commands\.testScoped"/);
  assert.equal(readFileSync(path.join(repo, ANSWERS), 'utf8'), before);
  assert.equal(porcelain(repo), '');
});

test('--line-free --tickets-only: an empty pool folder is free, and the JSON has every field', () => {
  const repo = copyRepo();
  const pool = tmpDir('suggest-pool-');
  const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), '.', '--line-free', '--tickets-only'],
    { cwd: repo, encoding: 'utf8', env: { ...process.env, CHECK_SLOT_DIR: pool } });
  const j = jsonOf(r);
  assert.equal(j.tickets, 0);
  assert.equal(j.remote, false);
  assert.equal(j.free, true);
  for (const k of ['load1', 'cores', 'why', 'waitedS', 'at']) assert.ok(Object.hasOwn(j, k), k);
});

test('--json has gaps; --status has none', () => {
  const repo = copyRepo();
  // an own stage folder: the default one in os.tmpdir() is shared with other runs
  const j = jsonOf(run(repo, '--upgrade', '--json', '--stage', path.join(path.dirname(repo), 'stage')));
  assert.ok(Array.isArray(j.gaps) && j.gaps.length === 3);
  const s = jsonOf(run(repo, '--status'));
  assert.equal(s.gaps, undefined);
});

test('a fresh setup: --gaps and --take before the first apply write only bootstrap.json', () => {
  const dir = tmpDir('suggest-new-');
  const repo = path.join(dir, 'acme-api');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  git(repo, ['init', '-q', '-b', 'main']);
  writeJest(repo);
  writeFileSync(path.join(repo, ANSWERS), JSON.stringify(baseAnswers(), null, 2) + '\n');
  git(repo, ['add', '-A']);
  // the answers check of a new setup (it records firstPlanTs)
  const check = run(repo, '--stage', path.join(dir, 'stage'));
  assert.equal(check.status, 0, check.stderr);
  assert.equal(readAnswers(repo).renderHash, undefined);
  // the paths only: the status letters of bootstrap.json change with the write
  const paths = (repo) => porcelain(repo).split('\n').filter(Boolean).map((l) => l.slice(3)).sort();
  const list = paths(repo);
  assert.ok(!list.includes('AGENTS.md'));
  assert.equal(jsonOf(run(repo, '--gaps')).length, 3);
  jsonOf(run(repo, '--take', 'stack.commands.test,stack.commands.testScoped'));
  const a = readAnswers(repo);
  assert.equal(a.stack.commands.test, JEST_TEST);
  assert.equal(a.stack.commands.testScoped, JEST_SCOPED);
  assert.deepEqual(paths(repo), list);
});
