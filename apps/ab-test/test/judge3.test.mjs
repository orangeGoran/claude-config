// Tests of judge3.mjs (experiment 2): the acceptance suites of the 2 writers, the base and merge runs, the triage with its
// evidence rules, the kept set, the name-guess check, the scores and the whole judge v3 chain, with fake Node claude and
// codex scripts and real node --test runs. Made-up data only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  QUOTE_MIN, TRIAGE_MINUTES, WRITER_MINUTES, checkEvidence, folderError, judge3, keptSet, nameGuesses, quoteIn, runSuites, scoreResult, suiteFiles,
  triageFailures, triageItems, triagePrompt, writeSuite, writeCost, writerFileError, writerPrompt,
} from '../judge3.mjs';
import { parseJestJson, runCodex, runHidden } from '../judge.mjs';
import { makeFixTree, snapshotOf } from '../variants.mjs';
import { API_RULES, FAKE_BOOTSTRAP, JUDGE_NEEDLE, VARIANT_HIDDEN, apiTarget, fakeSubmoduleRepo, fakeVariantSandbox, git } from './ab-helpers.mjs';

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const sha = (t) => createHash('sha256').update(t).digest('hex');

/** The base files of the judge v3 sandbox: `test/` folders for the writers and a base name for the name checks. */
const BASE_FILES = {
  'test/helper.mjs': 'export const HelperValue = 1;\n',
  'apps/ab-test/x.mjs': 'export const x = 1;\n',
  'apps/ab-test/test/h.mjs': 'export const h = 1;\n',
};

/** The first lines of a suite file that imports `names` from ../src/a.mjs (default `a`). */
const T = (body, names = 'a', from = '../src/a.mjs') => [
  "import { test } from 'node:test';", "import assert from 'node:assert/strict';", `import { ${names} } from '${from}';`, body, '',
].join('\n');

/** A writer answer with one file in `folder` (default `test`) with `suffix` (default `.test.mjs`). */
const suite = (text, folder = 'test', suffix = '.test.mjs') => ({ files: [{ folder, suffix, text, covers: ['R1', 'R2'] }], untestable: [] });

/** A writer answer with no file: every requirement is untestable. */
const EMPTY = { files: [], untestable: [{ id: 'R1', why: 'the plan gives no name' }, { id: 'R2', why: 'the plan gives no name' }] };

/** A control where the Claude writer writes no file and the Codex writer writes `answer` (the Claude triage checks it). */
const codexOnly = (answer, more = {}) => ({ claude: { acceptance: { answer: EMPTY }, ...(more.claude ?? {}) }, codex: { acceptance: { answer, ...(more.codexWriter ?? {}) }, ...(more.codex ?? {}) } });

/** A fakeVariantSandbox() with BASE_FILES in the base and the judge v2 requirement list. */
const sandbox = async (t, opts = {}) => {
  const sb = await fakeVariantSandbox(t, { ...opts, baseFiles: { ...BASE_FILES, ...(opts.baseFiles ?? {}) } });
  mkdirSync(path.join(sb.dir, 'judge', 'v2'), { recursive: true });
  writeFileSync(path.join(sb.dir, 'judge', 'v2', 'requirements.json'), JSON.stringify({ items: [
    { id: 'R1', text: 'Ana sees a button', kind: 'behaviour' }, { id: 'R2', text: 'A test checks the button', kind: 'test' },
  ] }));
  sb.ticket = readJson(path.join(sb.dir, 'ticket.json'));
  sb.planFile = path.join(sb.dir, 'runs', 'b-1', 'plan.md');
  return sb;
};

/** Makes a done fix run of `variant` on the Claude snapshot with `files` changed (no session). Gives the run name. */
const fakeFix = (sb, variant, files) => {
  const ticket = sb.ticket?.number ?? 9001;
  const snap = snapshotOf(sb.dir, 'claude', sb.run);
  const { runDir, tree, name } = makeFixTree({ dir: sb.dir, ticket, variant, snap, run: sb.run });
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(tree, p)), { recursive: true });
    writeFileSync(path.join(tree, p), text);
  }
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'fix');
  const resultCommit = git(tree, 'rev-parse', 'HEAD');
  writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify({ v: 1, ticket, side: variant.toLowerCase(), n: 1, status: 'done', resultCommit,
    stage: 'fix', engine: 'claude', variant }));
  return name;
};

const args = (sb, extra = {}) => ({ ...sb.common, ...extra, deps: { ...sb.common.deps, run: sb.run, ...(extra.deps ?? {}) } });
const writerArgs = (sb, extra = {}) => ({ ...sb.common, ticket: sb.ticket, requirements: [{ id: 'R1' }, { id: 'R2' }], planText: readFileSync(sb.planFile, 'utf8'), ...extra });
const q3 = (sb, run) => readJson(path.join(sb.dir, 'runs', run, 'metrics.json')).quality3;
const keptJson = (sb) => readJson(path.join(sb.dir, 'judge', 'v3', 'kept.json'));

/** Every file below `dir` as relative paths. */
const filesBelow = (dir, base = dir) => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesBelow(p, base) : [path.relative(base, p)];
  });
};

/** A temp folder that the test removes. */
const tmp = (t) => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-test-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
};

/** A parsed suite item (the runSuites() shape). */
const item = (file, o = {}) => ({ file, judged: true, loaded: true, passes: [], skipped: [], failures: [], line: '', ...o });
const fail = (name, line = 'Expected values to be strictly equal', o = {}) => ({ name, line, comments: [], beforeFirstTest: false, ...o });

// ---- the prompts ----

test('the prompts name no variant, no run and no provider, and the caps are 30 and 20 minutes', () => {
  assert.equal(WRITER_MINUTES, 30);
  assert.equal(TRIAGE_MINUTES, 20);
  for (const p of [writerPrompt(), triagePrompt()]) {
    for (const word of ['B ', 'C1', 'C2', 'C3', 'C4', 'runs/', 'b-1', 'Claude', 'Codex', 'claude', 'codex']) assert.ok(!p.includes(word), `${word} in a prompt`);
  }
  assert.match(writerPrompt(), /ab-v3-<engine>-<n>\.test\.mjs/);
  assert.match(writerPrompt(), /Test only the behaviour that the plan text states/);
  assert.match(writerPrompt(), /only names \(paths, exports, CLI commands, options, output texts\) that the plan text states or\s+that exist in base\//);
  assert.match(writerPrompt(), /put the requirement under untestable with\s+the reason; do not guess a name/);
  assert.match(writerPrompt(), /Do not test a wording that the plan does not quote/);
  assert.match(writerPrompt(), /Each test name is unique in its file/);
  assert.match(writerPrompt(), /Use node:test and node:assert\/strict only/);
  assert.match(triagePrompt(), /a-defect/);
  assert.match(triagePrompt(), /bad-test/);
});

// ---- isolation and the deny list ----

test('the writer folder holds only plan.md, requirements.json and base/ with no pipeline path, no PR test and no needle; it is outside the sandbox and removed', async (t) => {
  const changed = { 'test/changed.test.mjs': "import { test } from 'node:test';\ntest('Ana base version', () => {});\n" };
  const sb = await sandbox(t, { baseFiles: changed, hidden: { ...VARIANT_HIDDEN, 'test/changed.test.mjs': "import { test } from 'node:test';\ntest('Ana merge version', () => {});\n" } });
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const writers = sb.vbin.calls().filter((c) => c.kind === 'acceptance');
  assert.deepEqual(writers.map((c) => c.engine).sort(), ['claude', 'codex']);
  const mergeText = git(sb.r.repo, 'show', `${sb.ticket.merge}:test/changed.test.mjs`);
  for (const c of writers) {
    assert.deepEqual(c.files, ['base', 'plan.md', 'requirements.json']);
    assert.ok(!c.cwd.startsWith(sb.dir) && !c.cwd.startsWith(realpathSync(sb.dir)), 'the writer folder is outside the sandbox');
    assert.ok(!existsSync(c.cwd), 'the temp folder is removed');
    const keys = Object.keys(c.seen);
    assert.ok(!keys.some((k) => k.startsWith('base/.plans/') || k === 'base/CLAUDE.md' || k === 'base/.claude/settings.json' || k === 'base/test/ok.test.mjs'), keys.join(','));
    assert.ok(!keys.some((k) => k.includes('codex-home')));
    assert.ok(keys.includes('base/src/a.mjs'));
    assert.equal(c.seen['base/src/a.mjs'], 'export const a = 1;\n', 'the base version, not a result');
    assert.notEqual(c.seen['base/test/changed.test.mjs'], mergeText);
    for (const [k, text] of Object.entries(c.seen)) {
      for (const bad of [JUDGE_NEEDLE, 'runs/', 'b-1', 'c3-1']) assert.ok(!k.includes(bad) && !String(text).includes(bad), `${bad} in ${k}`);
    }
  }
  assert.ok(existsSync(path.join(sb.dir, 'judge', 'v3', 'codex', 'codex-home')), 'the Codex home is in the stage folder');
});

test('the Claude writer and triage deny the sandbox and the other worktrees, and a Codex writer that reads another worktree is a leak', async (t) => {
  const other = '/tmp/ab-other-worktree-9001';
  const sb = await sandbox(t, { control: codexOnly(suite(T("test('a is 5', () => assert.equal(a, 5));")), { codexWriter: { commands: [`cat ${other}/src/a.mjs`] } }) });
  const out = await judge3(args(sb, { variants: ['B'], deps: { otherWorktrees: () => [other] } }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const claudeCalls = sb.vbin.calls().filter((c) => c.engine === 'claude' && ['acceptance', 'triage'].includes(c.kind));
  assert.deepEqual(claudeCalls.map((c) => c.kind).sort(), ['acceptance', 'triage']);
  for (const c of claudeCalls) {
    assert.ok(c.args.includes(`Read(/${realpathSync(sb.dir)}/**)`), 'the sandbox is denied');
    assert.ok(c.args.includes(`Read(/${other}/**)`), 'the other worktree is denied');
  }
  assert.equal(readJson(path.join(sb.dir, 'judge', 'v3', 'codex', 'metrics.json')).leak.suspect, true);
  assert.equal(keptJson(sb).suites.codex.leak, true);
  assert.equal(keptJson(sb).suites.claude.leak, false);
  assert.equal(q3(sb, 'a-1').suites.codex.leak, true);
  assert.equal(q3(sb, 'b-1').suites.codex.leak, true);
  assert.ok(out.lines.some((l) => l.includes('leak suspected')));
});

test('leaks: a Codex writer that reads a run tree, a Claude writer that reads the sandbox and a Codex triage that reads the main checkout each mark their suite', async (t) => {
  const sb1 = await sandbox(t);
  sb1.vbin.set({ codex: { acceptance: { commands: [`cat ${sb1.dir}/runs/b-1/tree/x`] } } });
  assert.equal((await judge3(args(sb1, { variants: ['B'] }))).exitCode, 0);
  assert.deepEqual([keptJson(sb1).suites.claude.leak, keptJson(sb1).suites.codex.leak], [false, true]);
  assert.equal(q3(sb1, 'b-1').suites.codex.leak, true);

  const sb2 = await sandbox(t);
  sb2.vbin.set({ claude: { acceptance: { commands: [`cat ${sb2.dir}/runs/b-1/tree/x`] } } });
  assert.equal((await judge3(args(sb2, { variants: ['B'] }))).exitCode, 0);
  assert.deepEqual([keptJson(sb2).suites.claude.leak, keptJson(sb2).suites.codex.leak], [true, false]);
  assert.equal(q3(sb2, 'a-1').suites.claude.leak, true);

  const sb3 = await sandbox(t);
  sb3.vbin.set({ claude: { acceptance: { answer: suite(T("test('a is 7', () => assert.equal(a, 7));")) } }, codex: { acceptance: { answer: EMPTY },
    triage: { commands: [`cat ${sb3.r.repo}/src/a.mjs`] } } });
  assert.equal((await judge3(args(sb3, { variants: ['B'] }))).exitCode, 0);
  assert.equal(readJson(path.join(sb3.dir, 'judge', 'v3', 'claude-triage', 'metrics.json')).leak.suspect, true);
  assert.deepEqual([keptJson(sb3).suites.claude.leak, keptJson(sb3).suites.codex.leak], [true, false]);
  assert.equal(q3(sb3, 'b-1').suites.claude.leak, true);
});

// ---- the answer checks and path safety ----

test('folderError: a path out of base/, an absolute path, a ./ start, a folder not in base, a folder that is no test folder and a symlink out of base/ fail', (t) => {
  const base = tmp(t);
  const outside = tmp(t);
  mkdirSync(path.join(base, 'apps', 'ab-test', 'test'), { recursive: true });
  mkdirSync(path.join(base, 'test'), { recursive: true });
  mkdirSync(path.join(outside, 'test'), { recursive: true });
  symlinkSync(path.join(outside, 'test'), path.join(base, 'test', 'link'));
  for (const f of ['../x/test', '/tmp/test', './apps/ab-test/test', 'nope/test', 'apps/ab-test', 'test/link', 'test//x', '']) {
    assert.ok(folderError(f, base), `${f} must fail`);
  }
  assert.equal(folderError('apps/ab-test/test', base), null);
  assert.equal(folderError('test', base), null);
});

test('writeSuite fails a bad folder with no file outside the suite folder, names the files ab-v3-<engine>-<n>, and a second call reuses the done suite', async (t) => {
  const sb = await sandbox(t);
  for (const folder of ['../x/test', '/tmp/test', './apps/ab-test/test', 'apps/ab-test', 'nope/test']) {
    sb.vbin.set({ codex: { acceptance: { answer: suite(T("test('a is 2', () => assert.equal(a, 2));"), folder) } } });
    rmSync(path.join(sb.dir, 'judge', 'v3'), { recursive: true, force: true });
    const r = await writeSuite(writerArgs(sb, { engine: 'codex' }));
    assert.match(r.status, /^failed: bad answer \(folder /, folder);
    assert.deepEqual(filesBelow(path.join(sb.dir, 'judge', 'v3', 'codex', 'tests')), []);
  }
  assert.ok(!existsSync('/tmp/test/ab-v3-codex-1.test.mjs'));
  rmSync(path.join(sb.dir, 'judge', 'v3'), { recursive: true, force: true });
  const two = { files: [{ folder: 'apps/ab-test/test', suffix: '.test.mjs', text: T("test('x', () => {});", 'x', '../x.mjs'), covers: ['R1'] },
    { folder: 'test', suffix: '.test.mjs', text: T("test('a is 2', () => assert.equal(a, 2));"), covers: ['R2'] }], untestable: [] };
  sb.vbin.set({ codex: { acceptance: { answer: two } } });
  const before = sb.vbin.calls().length;
  const r = await writeSuite(writerArgs(sb, { engine: 'codex' }));
  assert.equal(r.status, 'done');
  assert.deepEqual(suiteFiles(sb.dir, 'codex'), ['apps/ab-test/test/ab-v3-codex-1.test.mjs', 'test/ab-v3-codex-2.test.mjs']);
  const m = readJson(path.join(sb.dir, 'judge', 'v3', 'codex', 'metrics.json'));
  assert.equal(m.stage, 'writer');
  assert.match(m.suiteHash, /^[0-9a-f]{64}$/);
  const again = await writeSuite(writerArgs(sb, { engine: 'codex' }));
  assert.equal(again.reused, true);
  assert.equal(sb.vbin.calls().length - before, 1, 'one writer session');
});

test('writeSuite fails an answer that misses a requirement id, and the plan text of the newest B run with a plan and the models reach the writers', async (t) => {
  const sb = await sandbox(t);
  sb.vbin.set({ codex: { acceptance: { answer: { files: [{ folder: 'test', suffix: '.test.mjs', text: 'x', covers: ['R1'] }], untestable: [] } } } });
  const r = await writeSuite(writerArgs(sb, { engine: 'codex' }));
  assert.equal(r.status, 'failed: bad answer (missing R2)');

  const sb2 = await sandbox(t);
  const b2 = path.join(sb2.dir, 'runs', 'b-2');
  mkdirSync(b2, { recursive: true });
  const m1 = readJson(path.join(sb2.dir, 'runs', 'b-1', 'metrics.json'));
  writeFileSync(path.join(b2, 'metrics.json'), JSON.stringify({ ...m1, n: 2 }));
  writeFileSync(path.join(b2, 'plan.md'), '# Ana plan of b-2\n');
  rmSync(sb2.planFile);
  const out = await judge3(args(sb2, { variants: [], model: 'claude-test-9', codexModel: 'codex-test-9' }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const writers = sb2.vbin.calls().filter((c) => c.kind === 'acceptance');
  for (const c of writers) assert.equal(c.seen['plan.md'], '# Ana plan of b-2\n');
  assert.ok(writers.find((c) => c.engine === 'claude').args.includes('claude-test-9'));
  assert.ok(writers.find((c) => c.engine === 'codex').args.includes('codex-test-9'));
});

test('judge3 with every requirement untestable in both suites gives done suites and rate null', async (t) => {
  const sb = await sandbox(t, { control: { claude: { acceptance: { answer: EMPTY } }, codex: { acceptance: { answer: EMPTY } } } });
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  assert.equal(q3(sb, 'a-1').rate, null);
  assert.equal(q3(sb, 'b-1').rate, null);
  assert.ok(out.lines.some((l) => l.startsWith('writer codex: 0 files, 0 tests, 2 untestable (R1, R2)')), out.lines.join('\n'));
});

// ---- runSuites: owned files only ----

const TAP_OK = 'TAP version 13\nok 1 - Ana passes\n1..1\n';

/** A copy folder, a suite source folder with `files`, and a fake runHidden that records the files it saw. */
const suiteSetup = (t, files) => {
  const copy = tmp(t), src = tmp(t);
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(src, p)), { recursive: true });
    writeFileSync(path.join(src, p), text);
  }
  const seen = [];
  const runHiddenFn = ({ copy: c, files: fs }) => fs.map((file) => { seen.push(existsSync(path.join(c, file))); return { file, code: 0, text: TAP_OK }; });
  return { copy, src, seen, runHiddenFn, outDir: path.join(src, '..', `${path.basename(src)}-out`) };
};

test('runSuites: a file at a suite path gives a name collision and stays; a leftover with its hash is removed; a changed leftover stays; another suite manifest is not touched', (t) => {
  const p = 'test/ab-v3-claude-1.test.mjs';
  const s = suiteSetup(t, { [p]: 'new text\n' });
  mkdirSync(path.join(s.copy, 'test'), { recursive: true });
  writeFileSync(path.join(s.copy, p), 'the copy owns this\n');
  const c1 = runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', runHiddenFn: s.runHiddenFn });
  assert.equal(c1.status, `failed: name collision ${p}`);
  assert.equal(readFileSync(path.join(s.copy, p), 'utf8'), 'the copy owns this\n');

  // a dangling symlink at the suite path is a collision too: no file is written at its target outside the copy
  const out = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-out-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  rmSync(path.join(s.copy, p));
  symlinkSync(path.join(out, 'escaped.mjs'), path.join(s.copy, p));
  const cLink = runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', runHiddenFn: s.runHiddenFn });
  assert.equal(cLink.status, `failed: name collision ${p}`);
  assert.equal(existsSync(path.join(out, 'escaped.mjs')), false);
  rmSync(path.join(s.copy, p));

  // a leftover of a stopped call, with its manifest and an unchanged hash: removed, then the suite runs and is removed again
  writeFileSync(path.join(s.copy, p), 'old suite text\n');
  writeFileSync(path.join(s.copy, '.ab-v3-installed-claude.json'), JSON.stringify([{ path: p, sha256: sha('old suite text\n') }]));
  const c2 = runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', runHiddenFn: s.runHiddenFn });
  assert.equal(c2.status, 'done');
  assert.deepEqual(s.seen, [true]);
  assert.equal(existsSync(path.join(s.copy, p)), false);
  assert.equal(existsSync(path.join(s.copy, '.ab-v3-installed-claude.json')), false);

  // a changed leftover stays, nothing runs
  writeFileSync(path.join(s.copy, p), 'Ana changed this\n');
  writeFileSync(path.join(s.copy, '.ab-v3-installed-claude.json'), JSON.stringify([{ path: p, sha256: sha('old suite text\n') }]));
  const c3 = runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', runHiddenFn: s.runHiddenFn });
  assert.equal(c3.status, `failed: leftover changed ${p}`);
  assert.equal(readFileSync(path.join(s.copy, p), 'utf8'), 'Ana changed this\n');
  assert.equal(s.seen.length, 1);

  // the codex suite does not remove the claude files
  const q = 'test/ab-v3-codex-1.test.mjs';
  const s2 = suiteSetup(t, { [q]: 'codex text\n' });
  mkdirSync(path.join(s2.copy, 'test'), { recursive: true });
  writeFileSync(path.join(s2.copy, p), 'claude leftover\n');
  writeFileSync(path.join(s2.copy, '.ab-v3-installed-claude.json'), JSON.stringify([{ path: p, sha256: sha('claude leftover\n') }]));
  const c4 = runSuites({ copy: s2.copy, engine: 'codex', files: [q], srcDir: s2.src, outDir: s2.outDir, repo: '/repo', runHiddenFn: s2.runHiddenFn });
  assert.equal(c4.status, 'done');
  assert.equal(readFileSync(path.join(s2.copy, p), 'utf8'), 'claude leftover\n');
  assert.equal(existsSync(path.join(s2.copy, q)), false);

  // a leftover whose parent folder became a symlink out of the copy: nothing outside is removed, nothing runs
  const s3 = suiteSetup(t, { [p]: 'new text\n' });
  const outDir = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-outside-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  writeFileSync(path.join(outDir, 'ab-v3-claude-1.test.mjs'), 'Ana outside\n');
  symlinkSync(outDir, path.join(s3.copy, 'test'));
  writeFileSync(path.join(s3.copy, '.ab-v3-installed-claude.json'), JSON.stringify([{ path: p, sha256: sha('Ana outside\n') }]));
  const c5 = runSuites({ copy: s3.copy, engine: 'claude', files: [p], srcDir: s3.src, outDir: s3.outDir, repo: '/repo', runHiddenFn: s3.runHiddenFn });
  assert.equal(c5.status, `failed: leftover changed ${p}`);
  assert.equal(readFileSync(path.join(outDir, 'ab-v3-claude-1.test.mjs'), 'utf8'), 'Ana outside\n');
  assert.equal(s3.seen.length, 0);
});

test('runSuites: a SKIP or TODO name goes to skipped; keptSet drops it as skipped on merge and a duplicate name; a result that skips a kept test fails it', (t) => {
  const p = 'test/ab-v3-claude-1.test.mjs';
  const s = suiteSetup(t, { [p]: 'x\n' });
  const tap = (text) => ({ copy, files }) => files.map((file) => ({ file, code: 0, text }));
  const run = (text) => runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', runHiddenFn: tap(text) }).items;
  const merge = run('TAP version 13\nok 1 - kept one\nok 2 - x # SKIP\nok 3 - dup\nnot ok 4 - dup\n  ---\n  error: \'no\'\n  ...\nok 5 - y # TODO\n1..5\n');
  assert.deepEqual(merge[0].skipped, ['x', 'y']);
  assert.deepEqual(merge[0].passes, ['kept one', 'dup']);
  const ks = keptSet({ base: [], merge, verdicts: [] });
  assert.deepEqual(ks.kept.map((k) => k.name), ['kept one']);
  assert.deepEqual(ks.dropped.map((d) => `${d.name}: ${d.reason}`).sort(), ['dup: duplicate name', 'x: skipped on merge', 'y: skipped on merge']);
  const kept = { claude: ks, codex: { kept: [], dropped: [] } };
  for (const dir of ['SKIP', 'TODO']) {
    const q = scoreResult({ kept, runs: { claude: run(`TAP version 13\nok 1 - kept one # ${dir}\n1..1\n`) }, keptId: 'k1' });
    assert.deepEqual([q.suites.claude.pass, q.suites.claude.fail], [0, 1], dir);
  }
  assert.equal(triageItems(merge).length, 0, 'a duplicate name is not triaged');
  // a file that loads with no test (`1..0`, exit 0) is loaded: no <load> triage item
  const empty = run('TAP version 13\n1..0\n');
  assert.equal(empty[0].loaded, true);
  assert.equal(triageItems(empty).length, 0);
});

test('target suites distinguish all-skipped, uncollected and load failures, and score a skipped result as a failure', (t) => {
  const p = 'src/ab-v3-claude-1.spec.ts';
  const s = suiteSetup(t, { [p]: 'test source\n' });
  const target = apiTarget({ repo: '/repo' });
  const run = (testResults) => runSuites({ copy: s.copy, engine: 'claude', files: [p], srcDir: s.src, outDir: s.outDir, repo: '/repo', target,
    runHiddenFn: ({ files, rules, target: received }) => {
      assert.deepEqual(rules, target.judge);
      assert.equal(received, target);
      return files.map((file) => ({ file, result: parseJestJson(JSON.stringify({ testResults }), file) }));
    } }).items;
  const suiteResult = (assertionResults) => [{ name: `/copy/${p}`, status: 'passed', assertionResults }];
  const assertions = (...entries) => entries.map(([status, fullName]) => ({ status, fullName, failureMessages: [] }));
  const skipped = run(suiteResult(assertions(['skipped', 'wait'], ['todo', 'later'])));
  assert.equal(skipped[0].judged, true);
  assert.deepEqual(keptSet({ base: [], merge: skipped, verdicts: [] }).dropped.map((d) => [d.name, d.reason]),
    [['wait', 'skipped on merge'], ['later', 'skipped on merge']]);
  const uncollected = run([]);
  assert.equal(uncollected[0].judged, false);
  assert.equal(keptSet({ base: [], merge: uncollected, verdicts: [] }).dropped[0].reason, 'unjudged on merge');
  const load = run([{ name: `/copy/${p}`, status: 'failed', message: 'Cannot find module example', assertionResults: [] }]);
  assert.equal(load[0].loaded, false);
  assert.equal(load[0].failures[0].name, '<load>');
  const merge = run(suiteResult(assertions(['passed', 'works'])));
  const kept = { claude: keptSet({ base: [], merge, verdicts: [] }), codex: { kept: [], dropped: [] } };
  const result = run(suiteResult(assertions(['skipped', 'works'])));
  const score = scoreResult({ kept, runs: { claude: result }, keptId: 'k1' });
  assert.deepEqual([score.suites.claude.pass, score.suites.claude.fail], [0, 1]);
});

// ---- new and regression ----

test('a test that passes on the base is regression, a test of a new value is new, and a base file that is unjudged makes its tests unknown', async (t) => {
  const sb = await sandbox(t);
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const a = q3(sb, 'a-1');
  assert.deepEqual([a.regression, a.new, a.unknown], [{ pass: 2, fail: 0 }, { pass: 2, fail: 0 }, { pass: 0, fail: 0 }]);
  assert.ok(out.lines.includes('base: claude 1 pass 1 fail, codex 1 pass 1 fail'), out.lines.join('\n'));

  const sb2 = await sandbox(t);
  const fake = (o) => (o.copy.endsWith(path.join('v3', 'base')) ? o.files.map((file) => ({ file, code: 2, text: '' })) : runHidden(o));
  const out2 = await judge3(args(sb2, { variants: ['B'], deps: { runHidden: fake } }));
  assert.equal(out2.exitCode, 0, out2.lines.join('\n'));
  assert.deepEqual(q3(sb2, 'a-1').unknown, { pass: 4, fail: 0 });
});

// ---- the triage and the evidence ----

test('checkEvidence: a-defect needs both quotes, bad-test needs its test quote and a plan quote or a name outside the plan and the base', async (t) => {
  const sb = await sandbox(t);
  const baseDir = tmp(t);
  mkdirSync(path.join(baseDir, 'test'), { recursive: true });
  writeFileSync(path.join(baseDir, 'test', 'helper.mjs'), 'export const HelperValue = 1;\n');
  const planText = '# Plan x\nAna sees the value 2.\nAna adds src/new.mjs with `planName`.\n';
  const testText = "import { runAll, planName, HelperValue } from '../src/a.mjs';\ntest('runs', () => runAll());\n";
  const ev = (it) => checkEvidence({ item: it, planText, testText, merge: sb.ticket.merge, repo: sb.r.repo, baseDir, suitePaths: ['test/ab-v3-codex-1.test.mjs'], run: sb.run }).result;
  const defect = { verdict: 'a-defect', planQuote: 'Ana sees the value 2.', file: 'src/a.mjs', codeQuote: 'export const a = 2;', testQuote: '', why: 'x' };
  assert.equal(ev(defect), 'a-defect');
  assert.equal(ev({ ...defect, file: 'code/src/a.mjs' }), 'a-defect');
  assert.equal(ev({ ...defect, codeQuote: 'export const a = 9;' }), 'unsure');
  assert.equal(ev({ ...defect, planQuote: 'Ana sees nothing.' }), 'unsure');
  assert.equal(ev({ ...defect, file: 'test/ab-v3-codex-1.test.mjs' }), 'unsure');
  assert.equal(ev({ ...defect, file: 'src/new.mjs', codeQuote: '' }), 'a-defect', 'a file that the plan names and the merge lacks');
  assert.equal(ev({ ...defect, file: 'src/other.mjs', codeQuote: '' }), 'unsure');
  const bad = { verdict: 'bad-test', planQuote: 'Ana sees the value 2.', testQuote: "test('runs', () => runAll());", file: '', codeQuote: '', why: 'x' };
  assert.equal(ev(bad), 'bad-test');
  assert.equal(ev({ ...bad, testQuote: 'Ana wrote this line nowhere' }), 'unsure');
  assert.equal(ev({ ...bad, planQuote: '', why: 'uses `runAll`' }), 'bad-test');
  const importLine = "import { runAll, planName, HelperValue } from '../src/a.mjs';";
  assert.equal(ev({ ...bad, planQuote: '', testQuote: importLine, why: 'uses `runAll`' }), 'bad-test');
  assert.equal(ev({ ...bad, planQuote: '', testQuote: importLine, why: 'uses `planName`' }), 'unsure', 'a name of the plan');
  assert.equal(ev({ ...bad, planQuote: '', testQuote: importLine, why: 'uses `HelperValue`' }), 'unsure', 'a name of the base');
  assert.equal(ev({ ...bad, planQuote: '', why: 'no name' }), 'unsure');
});

test('checkEvidence: a short part of a line is no quote; a whole line, whole lines or a part of 20 characters or more is', async (t) => {
  const sb = await sandbox(t);
  const planText = '# Plan x\nAna sees the value 2.\n  Ana adds src/new.mjs with a long sentence about the value.\n';
  const testText = "import { a } from '../src/a.mjs';\ntest('runs', () => {\n  assert.equal(a, 2);\n});\n";
  const ev = (it) => checkEvidence({ item: it, planText, testText, merge: sb.ticket.merge, repo: sb.r.repo, baseDir: tmp(t), run: sb.run }).result;
  const defect = { verdict: 'a-defect', planQuote: 'Ana sees the value 2.', file: 'src/a.mjs', codeQuote: 'export const a = 2;', testQuote: '', why: 'x' };
  assert.equal(ev({ ...defect, planQuote: 'Ana' }), 'unsure', 'a plan word');
  assert.equal(ev({ ...defect, codeQuote: 'a = 2' }), 'unsure', 'a short part of the code line');
  assert.equal(ev({ ...defect, planQuote: 'a long sentence about the value' }), 'a-defect', 'a part of 20 characters or more');
  assert.equal(ev({ ...defect, planQuote: 'Ana sees the value 2.\nAna adds src/new.mjs with a long sentence about the value.' }), 'a-defect', 'two whole lines, the second indented in the plan');
  assert.equal(ev({ ...defect, planQuote: 'Ana sees the value 2.\nAna invents a line.' }), 'unsure', 'a first line that matches and a second line that does not');
  assert.equal(ev({ ...defect, planQuote: '# Plan x\nAna adds src/new.mjs with a long sentence about the value.' }), 'unsure', 'two lines that are not next to each other');
  const bad = { verdict: 'bad-test', planQuote: 'Ana sees the value 2.', testQuote: 'assert.equal(a, 2);', file: '', codeQuote: '', why: 'x' };
  assert.equal(ev(bad), 'bad-test', 'a whole indented test line');
  assert.equal(ev({ ...bad, testQuote: '});' }), 'unsure', 'a whole line with no letter or digit');
  assert.equal(ev({ ...bad, testQuote: 'equal(a, 2)' }), 'unsure', 'a short part of a test line');
  assert.equal(ev({ ...bad, planQuote: 'Ana' }), 'unsure', 'a short part of a plan line for a bad-test');
  assert.equal(QUOTE_MIN, 20);
  assert.equal(quoteIn('x'.repeat(19), `a${'x'.repeat(19)}b`), false);
  assert.equal(quoteIn('x'.repeat(20), `a${'x'.repeat(20)}b`), true);
});

test('the triage runs on the other provider; an a-defect with a code quote keeps the test, a wrong code quote drops it, and no failure starts no triage', async (t) => {
  const failing = suite(T("test('a is 5', () => assert.equal(a, 5));"));
  const sb = await sandbox(t, { control: codexOnly(failing) });
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const triages = sb.vbin.calls().filter((c) => c.kind === 'triage');
  assert.deepEqual(triages.map((c) => c.engine), ['claude']);
  const seen = triages[0].seen;
  assert.ok(!triages[0].cwd.startsWith(sb.dir) && !triages[0].cwd.startsWith(realpathSync(sb.dir)), 'the triage folder is outside the sandbox');
  assert.deepEqual(Object.keys(seen).filter((k) => !k.startsWith('code/')).sort(), ['failures.json', 'plan.md', 'tests/test/ab-v3-codex-1.test.mjs']);
  assert.ok(!Object.keys(seen).some((k) => k.startsWith('code/.plans/')));
  for (const [k, text] of Object.entries(seen)) {
    for (const bad of [JUDGE_NEEDLE, 'runs/', 'b-1', 'c3-1']) assert.ok(!k.includes(bad) && !String(text).includes(bad), `${bad} in ${k}`);
  }
  const ks = keptJson(sb).suites.codex;
  assert.deepEqual(ks.kept.map((k) => [k.name, k.aDefect]), [['a is 5', true]]);
  assert.equal(q3(sb, 'a-1').aDefects, 1);
  assert.equal(q3(sb, 'a-1').suites.codex.fail, 1);

  const sb2 = await sandbox(t, { control: codexOnly(failing, { claude: { triage: { codeQuote: 'export const a = 9;' } } }) });
  assert.equal((await judge3(args(sb2, { variants: ['B'] }))).exitCode, 0);
  const ks2 = keptJson(sb2).suites.codex;
  assert.deepEqual(ks2.kept, []);
  assert.deepEqual(ks2.dropped.map((d) => [d.name, d.reason]), [['a is 5', 'unsure']]);

  const sb3 = await sandbox(t, { control: codexOnly(failing, { claude: { triage: { verdict: 'bad-test' } } }) });
  assert.equal((await judge3(args(sb3, { variants: ['B'] }))).exitCode, 0);
  assert.deepEqual(keptJson(sb3).suites.codex.dropped.map((d) => [d.name, d.reason]), [['a is 5', 'bad-test']]);

  const sb4 = await sandbox(t);
  assert.equal((await judge3(args(sb4, { variants: ['B'] }))).exitCode, 0);
  assert.equal(sb4.vbin.calls().filter((c) => c.kind === 'triage').length, 0);
});

test('triageFailures reuses a done triage with the same hashes and runs again when the failures change', async (t) => {
  const sb = await sandbox(t, { control: codexOnly(suite(T("test('a is 5', () => assert.equal(a, 5));"))) });
  assert.equal((await writeSuite(writerArgs(sb, { engine: 'codex' }))).status, 'done');
  const suiteHash = readJson(path.join(sb.dir, 'judge', 'v3', 'codex', 'metrics.json')).suiteHash;
  const baseDir = tmp(t);
  const call = (line) => triageFailures({ ...writerArgs(sb), suite: 'codex', suiteHash, baseDir,
    failures: [{ file: 'test/ab-v3-codex-1.test.mjs', name: 'a is 5', line, comments: [] }] });
  const first = await call('Expected 2 to be 5');
  assert.equal(first.status, 'done');
  assert.equal(first.engine, 'claude');
  assert.deepEqual(first.verdicts.map((v) => v.result), ['a-defect']);
  const m = readJson(path.join(sb.dir, 'judge', 'v3', 'codex-triage', 'metrics.json'));
  assert.deepEqual([m.stage, m.suite, m.merge, m.suiteHash], ['triage', 'codex', sb.ticket.merge, suiteHash]);
  assert.equal((await call('Expected 2 to be 5')).reused, true);
  assert.equal(sb.vbin.calls().filter((c) => c.kind === 'triage').length, 1);
  assert.equal((await call('Expected 3 to be 5')).reused, false);
  assert.equal(sb.vbin.calls().filter((c) => c.kind === 'triage').length, 2);
  assert.ok(existsSync(path.join(sb.dir, 'judge', 'v3', 'codex-triage.try-1')), 'the old triage stays as a try (its tokens stay in cost.json)');
});

test('a bad triage answer stops judge3 without writing scores and frees the lock', async (t) => {
  const failing = suite(T("test('a is 5', () => assert.equal(a, 5));"));
  const sb = await sandbox(t, { control: codexOnly(failing, { claude: { triage: { bad: true } } }) });
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 1, out.lines.join('\n'));
  assert.ok(out.lines.some((line) => line.startsWith('triage codex: failed: bad answer')), out.lines.join('\n'));
  assert.equal(q3(sb, 'a-1') ?? null, null);
  assert.equal(q3(sb, 'b-1') ?? null, null);
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3', 'kept.json')), false);
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
});

// ---- the <load> unit ----

test('a suite file that does not load on the merge is one <load> unit: a-defect gives A 1 fail, a result that loads and passes 1 pass, one failing test 1 fail; bad-test drops it', async (t) => {
  const loadSuite = suite(T("test('b is 1', () => assert.equal(b, 1));", 'b'));
  const sb = await sandbox(t, { control: codexOnly(loadSuite) });
  fakeFix(sb, 'C1', { 'src/a.mjs': 'export const a = 2;\nexport const b = 1;\n' });
  fakeFix(sb, 'C2', { 'src/a.mjs': 'export const a = 2;\nexport const b = 2;\n' });
  const out = await judge3(args(sb, { variants: ['C1', 'C2'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const failures = JSON.parse(sb.vbin.calls().find((c) => c.kind === 'triage').seen['failures.json']);
  assert.equal(failures[0].name, '<load>');
  assert.ok(failures[0].comments.some((c) => c.includes("does not provide an export named 'b'")), JSON.stringify(failures[0]));
  assert.deepEqual(keptJson(sb).suites.codex.kept.map((k) => [k.name, k.aDefect]), [['<load>', true]]);
  assert.deepEqual([q3(sb, 'a-1').suites.codex.fail, q3(sb, 'a-1').aDefects], [1, 1]);
  const c1 = readJson(path.join(sb.dir, 'runs', 'c1-1', 'metrics.json')).quality3;
  const c2 = readJson(path.join(sb.dir, 'runs', 'c2-1', 'metrics.json')).quality3;
  assert.deepEqual([c1.suites.codex.pass, c1.suites.codex.fail], [1, 0]);
  assert.deepEqual([c2.suites.codex.pass, c2.suites.codex.fail], [0, 1]);

  const sb2 = await sandbox(t, { control: codexOnly(loadSuite, { claude: { triage: { verdict: 'bad-test' } } }) });
  assert.equal((await judge3(args(sb2, { variants: ['B'] }))).exitCode, 0);
  assert.deepEqual(keptJson(sb2).suites.codex.dropped.map((d) => [d.name, d.reason]), [['<load>', 'bad-test']]);
  assert.equal(q3(sb2, 'a-1').suites.codex.kept, 0);
});

// ---- the name-guess check ----

const RUNALL = { ...VARIANT_HIDDEN, 'src/a.mjs': 'export const a = 2;\nexport const runAll = () => 1;\n', 'src/new.mjs': 'export const n = 1;\n' };

test('a kept test that imports a name of A that the plan and the base do not give leaves the kept set for every result; with the name in the plan it stays and B fails it', async (t) => {
  const guess = suite(T("test('runAll gives 1', () => assert.equal(runAll(), 1));", 'runAll'));
  const sb = await sandbox(t, { hidden: RUNALL, control: codexOnly(guess) });
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const ks = keptJson(sb).suites.codex;
  assert.deepEqual(ks.kept, []);
  assert.deepEqual(ks.dropped.map((d) => [d.name, d.reason]), [['runAll gives 1', 'name not in plan']]);
  assert.deepEqual([q3(sb, 'a-1').suites.codex.pass, q3(sb, 'b-1').suites.codex.fail], [0, 0]);

  const sb2 = await sandbox(t, { hidden: RUNALL, control: codexOnly(guess) });
  writeFileSync(sb2.planFile, `${readFileSync(sb2.planFile, 'utf8')}\nAna adds \`runAll\` to src/a.mjs.\n`);
  assert.equal((await judge3(args(sb2, { variants: ['B'] }))).exitCode, 0);
  assert.deepEqual(keptJson(sb2).suites.codex.kept.map((k) => k.name), ['runAll gives 1']);
  assert.deepEqual([q3(sb2, 'a-1').suites.codex.pass, q3(sb2, 'b-1').suites.codex.fail], [1, 1]);
});

test('a missing module inside a result copy whose repo path the plan names keeps the test', async (t) => {
  const mod = suite(T("test('n is 1', () => assert.equal(n, 1));", 'n', '../src/new.mjs'));
  const sb = await sandbox(t, { hidden: RUNALL, control: codexOnly(mod) });
  writeFileSync(sb.planFile, `${readFileSync(sb.planFile, 'utf8')}\nAna adds src/new.mjs.\n`);
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  assert.deepEqual(keptJson(sb).suites.codex.kept.map((k) => k.name), ['n is 1']);
  assert.equal(q3(sb, 'b-1').suites.codex.fail, 1);

  const guesses = nameGuesses({ kept: { codex: { kept: [{ file: 'test/f.test.mjs', name: '<load>' }] } }, planText: '# Plan\n', baseDir: tmp(t), copies: { B: ['/copy/B'] },
    runs: { B: { codex: [item('test/f.test.mjs', { loaded: false, failures: [fail('test/f.test.mjs', 'test failed', { beforeFirstTest: true,
      comments: ["Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/copy/B/src/gone.mjs' imported from /copy/B/test/f.test.mjs"] })] })] } } });
  assert.deepEqual(guesses.map((g) => g.why), ['module not in plan: src/gone.mjs']);
});

test('a missing module given as a file URL inside a result copy becomes its repo path, so a plan that names it keeps the test', (t) => {
  const runs = { B: { codex: [item('test/f.test.mjs', { loaded: false, failures: [fail('test/f.test.mjs', 'test failed', { beforeFirstTest: true,
    comments: ["Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'file:///copy/B/src/new.mjs' imported from /copy/B/test/f.test.mjs"] })] })] } };
  const kept = { codex: { kept: [{ file: 'test/f.test.mjs', name: '<load>' }] } };
  const named = nameGuesses({ kept, runs, planText: '# Plan\nAna adds src/new.mjs.\n', baseDir: tmp(t), copies: { B: ['/copy/B'] } });
  assert.deepEqual(named, []);
  const unnamed = nameGuesses({ kept, runs, planText: '# Plan\n', baseDir: tmp(t), copies: { B: ['/copy/B'] } });
  assert.deepEqual(unnamed.map((g) => g.why), ['module not in plan: src/new.mjs']);
});

test('a missing module path is known only when the base has that whole path, not a longer path that ends with it', (t) => {
  const runs = { B: { codex: [item('test/f.test.mjs', { loaded: false, failures: [fail('test/f.test.mjs', 'test failed', { beforeFirstTest: true,
    comments: ["Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/copy/B/src/new.mjs' imported from /copy/B/test/f.test.mjs"] })] })] } };
  const kept = { codex: { kept: [{ file: 'test/f.test.mjs', name: '<load>' }] } };
  const longer = tmp(t);
  mkdirSync(path.join(longer, 'other', 'src'), { recursive: true });
  writeFileSync(path.join(longer, 'other', 'src', 'new.mjs'), 'export const x = 1;\n');
  const guessed = nameGuesses({ kept, runs, planText: '# Plan\n', baseDir: longer, copies: { B: ['/copy/B'] } });
  assert.deepEqual(guessed.map((g) => g.why), ['module not in plan: src/new.mjs']);
  const exact = tmp(t);
  mkdirSync(path.join(exact, 'src'), { recursive: true });
  writeFileSync(path.join(exact, 'src', 'new.mjs'), 'export const x = 1;\n');
  assert.deepEqual(nameGuesses({ kept, runs, planText: '# Plan\n', baseDir: exact, copies: { B: ['/copy/B'] } }), []);
});

test('nameGuesses reads a name that is not a function or a constructor, and resolves a relative module against the test folder', (t) => {
  const kept = { codex: { kept: [{ file: 'test/f.test.mjs', name: 'runs' }, { file: 'test/f.test.mjs', name: 'makes' }, { file: 'test/g.test.mjs', name: '<load>' }] } };
  const runs = { B: { codex: [
    item('test/f.test.mjs', { failures: [fail('runs', 'TypeError: lib.runAll is not a function'), fail('makes', 'TypeError: Maker is not a constructor')] }),
    item('test/g.test.mjs', { loaded: false, failures: [fail('test/g.test.mjs', 'test failed', { beforeFirstTest: true,
      comments: ["Error [ERR_MODULE_NOT_FOUND]: Cannot find module './gone.mjs' imported from somewhere"] })] }),
  ] } };
  const guesses = nameGuesses({ kept, runs, planText: '# Plan\n', baseDir: tmp(t) });
  assert.deepEqual(guesses.map((g) => [g.name, g.why]), [
    ['runs', 'name not in plan: runAll'], ['makes', 'name not in plan: Maker'], ['<load>', 'module not in plan: test/gone.mjs']]);
  const named = nameGuesses({ kept, runs, planText: '# Plan\nAna adds `runAll`, `Maker` and test/gone.mjs.\n', baseDir: tmp(t) });
  assert.deepEqual(named, []);
});

// ---- the kept set and the scores ----

test('keptSet and scoreResult: rate 1 with a failed dropped test, a file that does not load fails its names, an unjudged file counts as unjudged, an unjudged merge file is dropped', () => {
  const base = [item('f.mjs', { passes: ['old'] }), item('g.mjs', { judged: false, loaded: false })];
  const merge = [item('f.mjs', { passes: ['old', 'new'], failures: [fail('bad')] }), item('g.mjs', { passes: ['g1'] }), item('h.mjs', { judged: false, loaded: false })];
  const ks = keptSet({ base, merge, verdicts: [{ file: 'f.mjs', name: 'bad', result: 'bad-test', reason: '', why: 'x' }] });
  assert.deepEqual(ks.kept.map((k) => `${k.file} ${k.name} ${k.kind}`), ['f.mjs old regression', 'f.mjs new new', 'g.mjs g1 unknown']);
  assert.deepEqual(ks.dropped.map((d) => `${d.name} ${d.reason}`), ['bad bad-test', '<file> unjudged on merge']);
  const kept = { claude: { ...ks, leak: false }, codex: { kept: [], dropped: [], leak: false } };
  const q = scoreResult({ kept, keptId: 'k1', runs: { claude: [item('f.mjs', { passes: ['old', 'new'], failures: [fail('bad')] }), item('g.mjs', { passes: ['g1'] })] } });
  assert.deepEqual([q.rate, q.dropped.fail, q.dropped.pass], [1, 1, 0]);
  assert.equal(q.keptId, 'k1');
  const notLoaded = scoreResult({ kept, keptId: 'k1', runs: { claude: [item('f.mjs', { loaded: false, failures: [fail('f.mjs', 'test failed', { beforeFirstTest: true })] }), item('g.mjs', { judged: false, loaded: false })] } });
  assert.deepEqual([notLoaded.suites.claude.fail, notLoaded.unjudged, notLoaded.rate], [2, 1, 0]);
  assert.deepEqual(notLoaded.failures.map((f) => f.name), ['old', 'new']);
  const missing = scoreResult({ kept, keptId: 'k1', runs: { claude: [item('f.mjs', { passes: ['old'] }), item('g.mjs', { passes: ['g1'] })] } });
  assert.deepEqual([missing.suites.claude.pass, missing.suites.claude.fail, missing.failures[0].line], [2, 1, 'missing']);
});

test('writeCost keeps an unmeasured stage as null and counts it per engine; the totals hold only the measured usage', (t) => {
  const dir = tmp(t);
  const put = (folder, m) => {
    mkdirSync(path.join(dir, 'judge', 'v3', folder), { recursive: true });
    writeFileSync(path.join(dir, 'judge', 'v3', folder, 'metrics.json'), JSON.stringify({ status: 'done', activeMin: 1, ...m }));
  };
  put('claude', { engine: 'claude', claude: { total: 100, cost: 0.5 }, codex: null });
  put('codex', { engine: 'codex', claude: null, codex: { total: null, unmeasured: 1, threadId: null } });
  put('claude-triage', { engine: 'codex', claude: null, codex: { total: 50, unmeasured: 0 } });
  // no engine in metrics.json: the triage of the codex suite runs on claude
  put('codex-triage', { claude: null, codex: null, status: 'failed' });
  // a total with an unmeasured Codex session counts, and the stage is unmeasured too
  put('codex.try-1', { engine: 'codex', claude: null, codex: { total: 70, unmeasured: 1 } });
  const cost = writeCost(dir);
  assert.deepEqual([cost.claude.total, cost.claude.cost, cost.claude.unmeasured], [100, 0.5, 1]);
  assert.deepEqual([cost.codex.total, cost.codex.unmeasured], [120, 2]);
  assert.deepEqual(cost.stages.find((s) => s.folder === 'codex').codex.total, null, 'no 0 for an unmeasured total');
  assert.deepEqual(readJson(path.join(dir, 'judge', 'v3', 'cost.json')), cost);
});

// ---- the flow ----

test('judge3 writes quality3 with the keptId for A, B and C1, kept.json and cost.json, and leaves no suite file in a copy', async (t) => {
  const sb = await sandbox(t);
  fakeFix(sb, 'C1', { 'src/a.mjs': 'export const a = 3;\n' });
  const lines = [];
  const out = await judge3(args(sb, { variants: ['B', 'C1'], log: (l) => lines.push(l) }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  assert.deepEqual(lines, out.lines);
  const kept = keptJson(sb);
  assert.match(kept.keptId, /^[0-9a-f]{16}$/);
  assert.equal(kept.merge, sb.ticket.merge);
  for (const run of ['a-1', 'b-1', 'c1-1']) assert.equal(q3(sb, run).keptId, kept.keptId, run);
  assert.equal(q3(sb, 'a-1').rate, 1);
  assert.deepEqual([q3(sb, 'c1-1').suites.claude.pass, q3(sb, 'c1-1').suites.claude.fail], [1, 1]);
  const cost = readJson(path.join(sb.dir, 'judge', 'v3', 'cost.json'));
  assert.deepEqual(cost.stages.map((s) => [s.folder, s.try]), [['claude', false], ['codex', false]]);
  for (const copy of ['merge', 'base']) {
    assert.deepEqual(filesBelow(path.join(sb.dir, 'judge', 'v3', copy)).filter((f) => f.includes('ab-v3-')), [], copy);
  }
  assert.ok(!existsSync(path.join(sb.dir, 'judge', 'v3', 'B-copy')));
  assert.ok(out.lines.some((l) => /^writer claude: 1 files, 2 tests, 0 untestable/.test(l)), out.lines.join('\n'));
  const lineOf = (v, run) => {
    const s = q3(sb, run).suites;
    return `${v}: claude ${s.claude.pass}/${s.claude.pass + s.claude.fail} codex ${s.codex.pass}/${s.codex.pass + s.codex.fail}`;
  };
  assert.equal(lineOf('C1', 'c1-1').startsWith('C1: claude 1/2 '), true);
  for (const [v, run] of [['A', 'a-1'], ['B', 'b-1'], ['C1', 'c1-1']]) assert.ok(out.lines.includes(lineOf(v, run)), `${lineOf(v, run)}\n${out.lines.join('\n')}`);
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);

  // a second call whose C1 copy cannot be made: exit 1, and the older C1 score with the same keptId does not stay current
  const c1Metrics = path.join(sb.dir, 'runs', 'c1-1', 'metrics.json');
  const c1Score = q3(sb, 'c1-1');
  const badClone = (cmd, a, o) => (cmd === 'git' && a.includes('clone') && String(a.at(-1)).endsWith('C1-copy')
    ? { status: 128, stdout: '', stderr: 'fatal: Ana broke the clone' } : sb.run(cmd, a, o));
  const again = await judge3(args(sb, { variants: ['B', 'C1'], deps: { run: badClone } }));
  assert.equal(again.exitCode, 1, again.lines.join('\n'));
  assert.ok(again.lines.some((l) => l.startsWith('C1: failed: ')), again.lines.join('\n'));
  assert.ok(again.lines.includes('C1: older quality3 removed (no run in this call)'), again.lines.join('\n'));
  assert.equal(q3(sb, 'c1-1'), undefined);
  assert.equal(keptJson(sb).keptId, kept.keptId, 'the same kept set');
  assert.equal(q3(sb, 'b-1').keptId, kept.keptId, 'B is scored again');

  // the same failure again: C1 has no older score now, so no removal line
  const third = await judge3(args(sb, { variants: ['B', 'C1'], deps: { run: badClone } }));
  assert.equal(third.exitCode, 1, third.lines.join('\n'));
  assert.ok(third.lines.some((l) => l.startsWith('C1: failed: ')), third.lines.join('\n'));
  assert.equal(third.lines.some((l) => l.includes('older quality3 removed')), false, third.lines.join('\n'));

  // a C1 suite run that does not end (a file at a suite path in the copy): exit 1, and the older score is removed
  writeFileSync(c1Metrics, JSON.stringify({ ...readJson(c1Metrics), quality3: c1Score }));
  const suitePath = suiteFiles(sb.dir, 'claude')[0];
  const collide = (cmd, a, o) => {
    const r = sb.run(cmd, a, o);
    const into = String(a.at(-1));
    if (cmd === 'git' && a.includes('clone') && into.endsWith('C1-copy')) {
      mkdirSync(path.dirname(path.join(into, suitePath)), { recursive: true });
      writeFileSync(path.join(into, suitePath), '// Ana left a file here\n');
    }
    return r;
  };
  const fourth = await judge3(args(sb, { variants: ['B', 'C1'], deps: { run: collide } }));
  assert.equal(fourth.exitCode, 1, fourth.lines.join('\n'));
  assert.ok(fourth.lines.includes(`C1: failed: name collision ${suitePath}`), fourth.lines.join('\n'));
  assert.ok(fourth.lines.includes('C1: older quality3 removed (no run in this call)'), fourth.lines.join('\n'));
  assert.equal(q3(sb, 'c1-1'), undefined);
  assert.equal(q3(sb, 'b-1').keptId, kept.keptId, 'B is scored again');
});

test('judge3 refuses a missing result, an unknown target, a target with no acceptance and a sandbox with no requirement list; --variants B gives the new keptId to A and B only', async (t) => {
  const sb = await sandbox(t);
  await assert.rejects(judge3(args(sb)), (e) => e.refused && /C1: no result/.test(e.message));
  // the refusals under the lock free it and make no judge/v3/, so run-b and variants still run
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3')), false);
  rmSync(sb.planFile);
  await assert.rejects(judge3(args(sb, { variants: ['B'] })), (e) => e.refused && /no B run with the status done and a plan\.md/.test(e.message));
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3')), false);
  rmSync(path.join(sb.dir, 'judge', 'v2', 'requirements.json'));
  await assert.rejects(judge3(args(sb, { variants: ['B'] })), (e) => e.refused && /run judge2 first/.test(e.message));
  const sb2 = await sandbox(t);
  writeFileSync(path.join(sb2.dir, 'ticket.json'), JSON.stringify({ ...sb2.ticket, target: 'example-target' }));
  const noTargets = tmp(t);
  writeFileSync(path.join(noTargets, 'targets.json'), JSON.stringify({ targets: {} }));
  await assert.rejects(judge3(args(sb2, { variants: ['B'], root: noTargets })), (e) => e.refused && /no target example-target/.test(e.message));
  assert.equal(existsSync(path.join(sb2.dir, '.lock')), false);
  const noAcc = await fakeVariantSandbox(t, { target: { acceptance: undefined } });
  await assert.rejects(judge3({ ...noAcc.common, variants: ['B'] }), (e) => e.refused && /api\.acceptance is missing: judge3 needs it/.test(e.message));
  assert.equal(existsSync(path.join(noAcc.dir, 'judge', 'v3')), false);
  // a target whose judge rules are all tap: no writer can place a file that the judge runs, so judge3 refuses before them
  const tapOnly = await fakeVariantSandbox(t, { target: { judge: [{ match: '\\.spec\\.ts$', suite: 'one', args: ['--test-reporter=tap'], format: 'tap' }] } });
  await assert.rejects(judge3({ ...tapOnly.common, variants: ['B'] }), (e) => e.refused && /api\.judge has no rule with the format jest-json: judge3 needs one/.test(e.message));
  assert.equal(existsSync(path.join(tapOnly.dir, 'judge', 'v3')), false);
  assert.equal(tapOnly.vbin.calls().filter((c) => ['requirements', 'acceptance'].includes(c.kind)).length, 0, 'no session starts');

  const sb3 = await sandbox(t);
  fakeFix(sb3, 'C1', { 'src/a.mjs': 'export const a = 3;\n' });
  assert.equal((await judge3(args(sb3, { variants: ['B', 'C1'] }))).exitCode, 0);
  const oldId = keptJson(sb3).keptId;
  rmSync(path.join(sb3.dir, 'judge', 'v3', 'codex'), { recursive: true });
  sb3.vbin.set({ codex: { acceptance: { answer: EMPTY } } });
  assert.equal((await judge3(args(sb3, { variants: ['B'] }))).exitCode, 0);
  const newId = keptJson(sb3).keptId;
  assert.notEqual(newId, oldId);
  assert.deepEqual(['a-1', 'b-1', 'c1-1'].map((r) => q3(sb3, r).keptId), [newId, newId, oldId]);
});

test('a quota stop in the writer stage gives exit 3 and frees the lock; a failed writer becomes .try-1 and its tokens are in cost.json with try true', async (t) => {
  const sb = await sandbox(t);
  let n = 0;
  const quota = async () => ({ go: n++ === 0, reason: 'Ana limit' });
  const out = await judge3(args(sb, { variants: ['B'], quota }));
  assert.equal(out.exitCode, 3, out.lines.join('\n'));
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  assert.ok(!existsSync(path.join(sb.dir, 'runs', 'a-1', 'metrics.json')) || !q3(sb, 'a-1'));

  const sb2 = await sandbox(t, { control: { codex: { acceptance: { bad: true } } } });
  const bad = await judge3(args(sb2, { variants: ['B'] }));
  assert.equal(bad.exitCode, 1);
  assert.ok(bad.lines.some((l) => l.startsWith('writer codex: failed: bad answer')), bad.lines.join('\n'));
  assert.equal(q3(sb2, 'a-1') ?? null, null, 'no quality3 after a failed writer');
  sb2.vbin.set({});
  const good = await judge3(args(sb2, { variants: ['B'] }));
  assert.equal(good.exitCode, 0, good.lines.join('\n'));
  assert.ok(existsSync(path.join(sb2.dir, 'judge', 'v3', 'codex.try-1')));
  const cost = readJson(path.join(sb2.dir, 'judge', 'v3', 'cost.json'));
  const tryStage = cost.stages.find((s) => s.folder === 'codex.try-1');
  assert.equal(tryStage.try, true);
  assert.ok(tryStage.codex.total > 0, JSON.stringify(tryStage));
  assert.ok(cost.codex.total >= tryStage.codex.total);
});

// ---- a target ticket ----

/** The always-pass test line config: a merge copy that keeps it (no base bootstrap) passes every file as `Ana passes`. */
const ALWAYS_PASS = `${JSON.stringify({ stack: { commands: { testScoped: 'always-pass' } } })}\n`;

/** A Jest marks suite of the fake `api` target in src/orders: 2 passing tests and 1 skipped test. */
const ORDERS_SUITE = { files: [{ folder: 'src/orders', suffix: '.spec.ts', covers: ['R1', 'R2'], text: [
  "import { listOrders } from './orders.service';", '// ab-fake passed lists the orders', '// ab-fake passed runs all orders',
  '// ab-fake skipped later work', '',
].join('\n') }], untestable: [] };

/** A fakeVariantSandbox() of the fake `api` target (PR 42) with src/orders in the base and no requirement list. */
const targetSandbox = async (t, opts = {}) => {
  const sb = await fakeVariantSandbox(t, { target: true, control: codexOnly(ORDERS_SUITE), hidden: { ...VARIANT_HIDDEN, '.claude/bootstrap.json': ALWAYS_PASS },
    baseFiles: { 'src/orders/orders.service.ts': 'export const listOrders = () => [];\n' }, ...opts });
  sb.ticket = readJson(path.join(sb.dir, 'ticket.json'));
  sb.planFile = path.join(sb.dir, 'runs', 'b-1', 'plan.md');
  return sb;
};

test('judge3 on a target ticket makes the requirement list, sets up the copies, runs the Jest suites and scores B and C3', async (t) => {
  // a tap rule of the target is not a place for an acceptance file: the writer prompt does not name it
  const tapRule = { match: '\\.tap-only\\.mjs$', suite: 'one', args: ['--test-reporter=tap'], format: 'tap' };
  const sb = await targetSandbox(t, { target: { judge: [...API_RULES, tapRule] } });
  fakeFix(sb, 'C3', { '.ab-fake-fail': 'runs all orders\n' });
  const out = await judge3(args(sb, { variants: ['B', 'C3'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const v2 = path.join(sb.dir, 'judge', 'v2');
  const v3 = path.join(sb.dir, 'judge', 'v3');
  assert.deepEqual(sb.vbin.calls().filter((c) => c.kind === 'requirements').map((c) => c.engine), ['codex']);
  assert.ok(existsSync(path.join(v2, 'requirements.json')));
  assert.ok(out.lines.some((l) => /^requirements: 2 items, /.test(l)), out.lines.join('\n'));
  for (const copy of ['base', 'merge']) assert.ok(existsSync(path.join(v3, copy, 'node_modules', '.ok')), copy);
  assert.equal(readFileSync(path.join(v3, 'merge', '.claude', 'bootstrap.json'), 'utf8'), FAKE_BOOTSTRAP, 'the merge copy runs the test line of the base');
  assert.ok(existsSync(path.join(v3, 'C3-setup', 'setup.log')));
  const ks = keptJson(sb).suites.codex;
  assert.deepEqual(ks.kept.map((k) => k.name).sort(), ['lists the orders', 'runs all orders']);
  assert.deepEqual(ks.dropped.map((d) => [d.name, d.reason]), [['later work', 'skipped on merge']]);
  assert.equal(ks.leak, false);
  const b = q3(sb, 'b-1').suites.codex;
  const c3 = q3(sb, 'c3-1').suites.codex;
  assert.deepEqual([b.pass, b.fail, c3.pass, c3.fail], [2, 0, 1, 1]);
  const writer = sb.vbin.calls().find((c) => c.kind === 'acceptance' && c.engine === 'codex');
  assert.match(writer.prompt, /Fake Jest/);
  assert.doesNotMatch(writer.prompt, /node:test/);
  assert.ok(writer.prompt.includes('\\.spec\\.ts$|^test/helpers/'), writer.prompt);
  assert.ok(!writer.prompt.includes('tap-only'), 'the prompt names only the jest-json rules');
  const claudeWriter = sb.vbin.calls().find((c) => c.kind === 'acceptance' && c.engine === 'claude');
  assert.ok(claudeWriter.args.some((a) => a.includes(`Read(/${sb.deny}/**)`)), 'the target deny path is denied');
  const cost = readJson(path.join(v3, 'cost.json'));
  assert.deepEqual(cost.stages.filter((s) => s.stage === 'requirements').map((s) => [s.folder, s.try]), [['judge/v2', false]]);

  // a second call: the list is reused, its leak marks both suites, and a result whose setup fails counts as unjudged
  const req = readJson(path.join(v2, 'requirements.json'));
  writeFileSync(path.join(v2, 'requirements.json'), JSON.stringify({ ...req, leak: { suspect: true, hits: [] } }));
  const again = await judge3(args(sb, { variants: ['B', 'C3'], env: { ...sb.env, FAKE_PNPM_FAIL_AT: '*/judge/v3/C3-copy' } }));
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.ok(again.lines.includes('requirements: leak suspected'), again.lines.join('\n'));
  assert.ok(again.lines.some((l) => l.startsWith('C3: setup failed: ')), again.lines.join('\n'));
  assert.equal(sb.vbin.calls().filter((c) => c.kind === 'requirements').length, 1, 'no new requirements session');
  assert.deepEqual([keptJson(sb).suites.codex.leak, keptJson(sb).suites.claude.leak], [true, true]);
  assert.deepEqual([q3(sb, 'c3-1').unjudged, q3(sb, 'c3-1').suites.codex.pass, q3(sb, 'c3-1').suites.codex.fail], [2, 0, 0]);
  assert.deepEqual([q3(sb, 'b-1').suites.codex.pass, q3(sb, 'b-1').suites.codex.leak], [2, true]);
  const cost2 = readJson(path.join(v3, 'cost.json'));
  assert.equal(cost2.stages.filter((s) => s.stage === 'requirements').length, 1);

  // a third call whose bootstrap checkout of the C3 copy throws: C3 is unjudged again, and no older score stays current
  const m = readJson(path.join(sb.dir, 'runs', 'c3-1', 'metrics.json'));
  writeFileSync(path.join(sb.dir, 'runs', 'c3-1', 'metrics.json'), JSON.stringify({ ...m, quality3: { ...m.quality3, unjudged: 0, rate: 1 } }));
  const badCheckout = (cmd, a, o) => (cmd === 'git' && a.includes('checkout') && a.includes('.claude/bootstrap.json') && a.some((x) => String(x).endsWith('C3-copy'))
    ? { status: 128, stdout: '', stderr: 'fatal: Ana broke the checkout' } : sb.run(cmd, a, o));
  const third = await judge3(args(sb, { variants: ['B', 'C3'], deps: { ...sb.common.deps, run: badCheckout } }));
  assert.equal(third.exitCode, 0, third.lines.join('\n'));
  assert.ok(third.lines.some((l) => l.startsWith('C3: setup failed: git -C') && l.includes('Ana broke the checkout')), third.lines.join('\n'));
  assert.deepEqual([q3(sb, 'c3-1').unjudged, q3(sb, 'c3-1').rate], [2, null]);
});

test('a quota stop of the target requirement list gives exit 3 with no judge/v3; the next call makes it and cost.json keeps the try once', async (t) => {
  const sb = await targetSandbox(t);
  let stop = true;
  const runCodexFn = async (o) => {
    const r = await runCodex(o);
    return stop && String(o.jsonLog ?? '').endsWith('requirements.codex.jsonl') ? { ...r, status: 'stopped: quota' } : r;
  };
  const first = await judge3(args(sb, { variants: ['B'], deps: { runCodex: runCodexFn } }));
  assert.equal(first.exitCode, 3, first.lines.join('\n'));
  assert.ok(first.lines.includes('requirements: stopped: quota'), first.lines.join('\n'));
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3')), false);
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  stop = false;
  const second = await judge3(args(sb, { variants: ['B'], deps: { runCodex: runCodexFn } }));
  assert.equal(second.exitCode, 0, second.lines.join('\n'));
  const reqStages = () => readJson(path.join(sb.dir, 'judge', 'v3', 'cost.json')).stages.filter((s) => s.stage === 'requirements');
  assert.deepEqual(reqStages().map((s) => [s.folder, s.try]), [['judge/v2/requirements.try-1', true], ['judge/v2', false]]);
  assert.ok(reqStages().every((s) => s.codex.total > 0), JSON.stringify(reqStages()));
  assert.equal((await judge3(args(sb, { variants: ['B'], deps: { runCodex: runCodexFn } }))).exitCode, 0);
  assert.equal(reqStages().length, 2);
});

test('a requirement-list Codex session that reads a target deny folder is a leak, and the leak marks both suites', async (t) => {
  const sb = await targetSandbox(t);
  sb.vbin.set(codexOnly(ORDERS_SUITE, { codex: { requirements: { commands: [`cat ${sb.deny}/notes.txt`] } } }));
  const out = await judge3(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const req = readJson(path.join(sb.dir, 'judge', 'v2', 'requirements.json'));
  assert.equal(req.leak?.suspect, true, JSON.stringify(req.leak));
  assert.ok(out.lines.includes('requirements: leak suspected'), out.lines.join('\n'));
  assert.deepEqual([keptJson(sb).suites.claude.leak, keptJson(sb).suites.codex.leak], [true, true]);
});

test('a failed setup of the target base or merge copy gives exit 1 with its line, and no triage and no kept set', async (t) => {
  for (const name of ['merge', 'base']) {
    const sb = await targetSandbox(t);
    const out = await judge3(args(sb, { variants: ['B'], env: { ...sb.env, FAKE_PNPM_FAIL_AT: `*/judge/v3/${name}` } }));
    assert.equal(out.exitCode, 1, out.lines.join('\n'));
    assert.ok(out.lines.some((l) => l.startsWith(`judge3 setup failed: v3/${name} `)), out.lines.join('\n'));
    assert.equal(sb.vbin.calls().filter((c) => c.kind === 'triage').length, 0);
    assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3', 'kept.json')), false);
    assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  }
});

test('a copy setup stopped by a signal gives exit 143 and frees the lock', async (t) => {
  const sb = await targetSandbox(t);
  const stoppedSetup = async () => ({ ok: false, signal: 'SIGTERM', cmd: 'pnpm install --frozen-lockfile', code: null, sec: 0 });
  const out = await judge3(args(sb, { variants: ['B'], deps: { runSetup: stoppedSetup } }));
  assert.equal(out.exitCode, 143, out.lines.join('\n'));
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v3', 'kept.json')), false);
  assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
});

test('writerFileError: a target needs one of its suffixes, a path of its test pattern and a jest-json rule; claude-config needs .test.mjs in a test/ folder', (t) => {
  const baseDir = tmp(t);
  for (const d of ['src/orders', 'test']) mkdirSync(path.join(baseDir, d), { recursive: true });
  const target = apiTarget({ repo: '/repo' });
  const err = (folder, suffix, tg = target) => writerFileError({ file: { folder, suffix }, engine: 'codex', n: 1, baseDir, target: tg });
  assert.equal(err('src/orders', '.spec.ts'), null);
  assert.equal(err('src/orders', '.test.mjs'), 'suffix .test.mjs');
  assert.equal(err('src/orders', '.spec.js'), 'suffix .spec.js');
  assert.equal(err('src', '.e2e-spec.ts'), 'folder src', 'the path does not match the test pattern');
  assert.equal(err('../x', '.spec.ts'), 'folder ../x');
  assert.equal(err('src/nope', '.spec.ts'), 'folder src/nope');
  const noJestRule = { ...target, judge: [{ ...target.judge[0], format: 'tap' }] };
  assert.equal(err('src/orders', '.spec.ts', noJestRule), 'folder src/orders');
  assert.equal(err('test', '.test.mjs', null), null);
  assert.equal(err('src/orders', '.spec.ts', null), 'suffix .spec.ts');
  assert.equal(err('src/orders', '.test.mjs', null), 'folder src/orders');
});

test('the writer base/ holds the submodule files of the ticket base', async (t) => {
  const sb = await sandbox(t);
  const r = fakeSubmoduleRepo(t);
  await writeSuite(writerArgs(sb, { engine: 'codex', repo: r.repo, ticket: { ...sb.ticket, base: r.base, submodules: [{ path: 'contracts', commit: r.first }] } }));
  const writer = sb.vbin.calls().find((c) => c.kind === 'acceptance');
  assert.equal(writer.seen['base/contracts/api.ts'], 'export const v = 1;\n');
});

test('nameGuesses reads the TypeScript and Vite forms and resolves a module with no extension against the base files', (t) => {
  const file = 'src/a.spec.ts';
  const guess = (lineOrComments, { planText = '# Plan\n', baseDir = tmp(t), load = false } = {}) => {
    const f = load ? fail(file, 'Test suite failed to run', { beforeFirstTest: true, comments: lineOrComments }) : fail('runs', lineOrComments);
    const it = item(file, load ? { loaded: false, failures: [f] } : { passes: [], failures: [f] });
    return nameGuesses({ kept: { codex: { kept: [{ file, name: 'runs' }] } }, runs: { B: { codex: [it] } }, planText, baseDir });
  };
  const ts2305 = ["src/a.spec.ts:1:10 - error TS2305: Module '\"../orders/orders.service\"' has no exported member 'runAll'."];
  assert.deepEqual(guess(ts2305, { load: true }).map((g) => g.why), ['name not in plan: runAll']);
  assert.deepEqual(guess(['', 'at the top of the file', ...ts2305], { load: true }).map((g) => g.why), ['name not in plan: runAll'], 'the third comment line');
  assert.deepEqual(guess(ts2305, { load: true, planText: '# Plan\nAna adds `runAll`.\n' }), []);
  assert.deepEqual(guess('TypeError: (0 , _orders.runAll) is not a function').map((g) => g.why), ['name not in plan: runAll']);
  assert.deepEqual(guess(["Module '\"x\"' has no exported member named 'runAll'"], { load: true }).map((g) => g.why), ['name not in plan: runAll']);
  assert.deepEqual(guess(['SyntaxError: "runAll" is not exported by "src/orders.ts"'], { load: true }).map((g) => g.why), ['name not in plan: runAll']);
  assert.deepEqual(guess(['Error: Failed to resolve import "./new" from "src/a.spec.ts"'], { load: true }).map((g) => g.why), ['module not in plan: src/new']);
  const base = tmp(t);
  mkdirSync(path.join(base, 'src'), { recursive: true });
  writeFileSync(path.join(base, 'src', 'new.ts'), 'export const n = 1;\n');
  const missing = ["Cannot find module '../src/new' from 'src/a.spec.ts'"];
  assert.deepEqual(guess(missing, { load: true }).map((g) => g.why), ['module not in plan: src/new']);
  assert.deepEqual(guess(missing, { load: true, baseDir: base }), [], 'src/new.ts is in the base');
  // a dotted module name (NestJS style) is no file extension: it also gets the endings
  writeFileSync(path.join(base, 'src', 'orders.service.ts'), 'export const s = 1;\n');
  const dotted = ["Cannot find module '../src/orders.service' from 'src/a.spec.ts'"];
  assert.deepEqual(guess(dotted, { load: true, baseDir: base }), [], 'src/orders.service.ts is in the base');
  assert.deepEqual(guess(["Cannot find module '../src/gone.service' from 'src/a.spec.ts'"], { load: true, baseDir: base }).map((g) => g.why),
    ['module not in plan: src/gone.service']);
});

test('writeCost with requirements adds the done list once and each try with try true; an unmeasured try counts as unmeasured', (t) => {
  const dir = tmp(t);
  const v2 = path.join(dir, 'judge', 'v2');
  mkdirSync(v2, { recursive: true });
  mkdirSync(path.join(dir, 'judge', 'v3'), { recursive: true });
  writeFileSync(path.join(v2, 'requirements-tries.json'), JSON.stringify([
    { status: 'stopped: quota', codex: { total: 40, unmeasured: 0 }, at: '2026-12-19T10:00:00Z', folder: 'judge/v2/requirements.try-1' },
    { status: 'failed: bad answer (empty requirement list)', codex: null, at: '2026-12-19T10:05:00Z', folder: 'judge/v2/requirements.try-2' },
  ]));
  writeFileSync(path.join(v2, 'requirements.json'), JSON.stringify({ items: [{ id: 'R1' }], codex: { total: 60, unmeasured: 0 } }));
  const cost = writeCost(dir, { requirements: true });
  assert.deepEqual(cost.stages.map((s) => [s.stage, s.folder, s.try, s.codex?.total ?? null]), [
    ['requirements', 'judge/v2/requirements.try-1', true, 40], ['requirements', 'judge/v2/requirements.try-2', true, null], ['requirements', 'judge/v2', false, 60]]);
  assert.deepEqual([cost.codex.total, cost.codex.unmeasured], [100, 1]);
  assert.deepEqual(writeCost(dir, { requirements: true }), cost, 'a second call counts nothing twice');
  assert.deepEqual(writeCost(dir).stages, [], 'a claude-config ticket has no requirements stage');
});
