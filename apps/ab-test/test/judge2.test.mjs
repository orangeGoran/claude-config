// Tests of judge2.mjs (experiment 2): the requirement list, the split of the hidden tests into new and existing tests, the
// blind judge folder, the judge and confirm answers, and the whole judge v2 chain, with fake Node claude and codex scripts.
// Made-up data only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LOGIN_HINT } from '../engines.mjs';
import { LEFT_OVER, controlIdOf, extractTree, judge2, judgeFolder, keptJudgment, makeRequirements, resultRuns, splitHidden } from '../judge2.mjs';
import { makeFixTree, snapshotOf } from '../variants.mjs';
import { runCodex } from '../judge.mjs';
import { VARIANT_HIDDEN, fakeSubmoduleRepo, fakeVariantSandbox, folder, git } from './ab-helpers.mjs';

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** The hidden files of a merge with one test that fails on every result (also on the merge commit). */
const HIDDEN2 = {
  ...VARIANT_HIDDEN,
  'test/both.test.mjs': "import { test } from 'node:test';\ntest('Ana fails everywhere', () => { throw new Error('Ana broke it'); });\n",
};

/** Gives every file below `dir` as `{ rel, text }` (relative paths). */
const filesBelow = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? filesBelow(p, base) : [{ rel: path.relative(base, p), text: readFileSync(p, 'utf8') }];
});

/** Makes a done fix run of `variant` on the Claude snapshot with `files` changed (no session). Gives the run name. */
const fakeFix = (sb, variant, files) => {
  const snap = snapshotOf(sb.dir, 'claude', sb.run);
  const { runDir, tree, name } = makeFixTree({ dir: sb.dir, ticket: 9001, variant, snap, run: sb.run });
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(tree, p)), { recursive: true });
    writeFileSync(path.join(tree, p), text);
  }
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'fix');
  const resultCommit = git(tree, 'rev-parse', 'HEAD');
  writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify({ v: 1, ticket: 9001, side: variant.toLowerCase(), n: 1, status: 'done', resultCommit,
    stage: 'fix', engine: 'claude', variant }));
  return name;
};

const args = (sb, extra = {}) => ({ ...sb.common, deps: { ...sb.common.deps, run: sb.run }, ...extra });

// ---- makeRequirements ----

test('makeRequirements runs Codex once in a folder that holds only plan.md, and a second call reuses the list', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const first = await makeRequirements(sb.common);
  assert.equal(first.status, 'done');
  assert.equal(first.reused, false);
  assert.deepEqual(first.items.map((i) => i.id), ['R1', 'R2']);
  const second = await makeRequirements(sb.common);
  assert.equal(second.reused, true);
  const calls = sb.vbin.calls().filter((c) => c.kind === 'requirements');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].files, ['plan.md']);
  assert.ok(!calls[0].cwd.startsWith(sb.dir), 'the prompt folder is outside the sandbox');
  assert.ok(!existsSync(calls[0].cwd), 'the temp folder is removed');
  assert.deepEqual(readJson(path.join(sb.dir, 'judge', 'v2', 'requirements.json')).items.map((i) => i.id), ['R1', 'R2']);
});

test('makeRequirements fails on an empty list and writes no file', async (t) => {
  const sb = await fakeVariantSandbox(t, { control: { codex: { requirements: { empty: true } } } });
  const r = await makeRequirements(sb.common);
  assert.equal(r.status, 'failed: bad answer (empty requirement list)');
  assert.equal(r.exitCode, 1);
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v2', 'requirements.json')), false);
});

test('makeRequirements with others writes leak.suspect when the Codex session reads a deny path, and no leak without that read', async (t) => {
  const deny = folder(t, 'ab-deny-');
  const sb = await fakeVariantSandbox(t, { control: { codex: { requirements: { commands: [`cat ${deny}/notes.txt`] } } } });
  const r = await makeRequirements({ ...sb.common, others: [deny] });
  assert.equal(r.status, 'done');
  assert.ok(r.usage, 'the result holds the Codex usage');
  const req = readJson(path.join(sb.dir, 'judge', 'v2', 'requirements.json'));
  assert.equal(req.leak.suspect, true, JSON.stringify(req.leak));
  assert.deepEqual(req.codex, r.usage);
  const clean = await fakeVariantSandbox(t);
  await makeRequirements({ ...clean.common, others: [deny] });
  assert.equal(readJson(path.join(clean.dir, 'judge', 'v2', 'requirements.json')).leak.suspect, false);
});

test('makeRequirements keeps a try that stops on quota: its files move to requirements.try-1 and requirements-tries.json gets one item', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const v2 = path.join(sb.dir, 'judge', 'v2');
  const stopped = async (o) => ({ ...(await runCodex(o)), status: 'stopped: quota' });
  const r = await makeRequirements({ ...sb.common, runCodexFn: stopped });
  assert.equal(r.status, 'stopped: quota');
  assert.equal(r.exitCode, 3);
  assert.ok(r.usage, 'a stopped try gives its usage');
  assert.equal(existsSync(path.join(v2, 'requirements.json')), false);
  const tries = readJson(path.join(v2, 'requirements-tries.json'));
  assert.equal(tries.length, 1);
  assert.equal(tries[0].status, 'stopped: quota');
  assert.deepEqual(tries[0].codex, r.usage);
  assert.equal(tries[0].folder, 'judge/v2/requirements.try-1');
  assert.ok(!Number.isNaN(Date.parse(tries[0].at)));
  for (const name of ['requirements.answer.json', 'requirements.codex.jsonl', 'codex-home']) {
    assert.ok(existsSync(path.join(v2, 'requirements.try-1', name)), `${name} moved`);
    assert.equal(existsSync(path.join(v2, name)), false, `no ${name} left in judge/v2`);
  }
  // the next try makes the list and leaves the kept try and its item as they are
  const next = await makeRequirements(sb.common);
  assert.equal(next.status, 'done');
  assert.equal(readJson(path.join(v2, 'requirements-tries.json')).length, 1);
  assert.ok(existsSync(path.join(v2, 'requirements.try-1', 'codex-home')));
  assert.ok(existsSync(path.join(v2, 'codex-home')));
});

test('makeRequirements keeps the evidence that an ended process left in judge/v2 as a try before the new try starts', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const v2 = path.join(sb.dir, 'judge', 'v2');
  // a call whose process ended during the session: its Codex home, log and answer stay in judge/v2, with no tries item
  mkdirSync(path.join(v2, 'codex-home'), { recursive: true });
  writeFileSync(path.join(v2, 'codex-home', 'rollout.jsonl'), '{"type":"left"}\n');
  writeFileSync(path.join(v2, 'requirements.codex.jsonl'), '{"type":"left"}\n');
  writeFileSync(path.join(v2, 'requirements.answer.json'), '{"items":[]}\n');
  const r = await makeRequirements(sb.common);
  assert.equal(r.status, 'done');
  const tries = readJson(path.join(v2, 'requirements-tries.json'));
  assert.equal(tries.length, 1);
  assert.equal(tries[0].status, LEFT_OVER);
  assert.equal(tries[0].codex, null);
  assert.equal(tries[0].folder, 'judge/v2/requirements.try-1');
  assert.equal(readFileSync(path.join(v2, 'requirements.try-1', 'codex-home', 'rollout.jsonl'), 'utf8'), '{"type":"left"}\n');
  assert.equal(readFileSync(path.join(v2, 'requirements.try-1', 'requirements.codex.jsonl'), 'utf8'), '{"type":"left"}\n');
  assert.ok(existsSync(path.join(v2, 'requirements.try-1', 'requirements.answer.json')));
  // a sandbox with no left files gets no tries item
  const clean = await fakeVariantSandbox(t);
  await makeRequirements(clean.common);
  assert.equal(existsSync(path.join(clean.dir, 'judge', 'v2', 'requirements-tries.json')), false);
});

test('makeRequirements after a done try and a judge codex-home: a remade list adds no left-over try', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const v2 = path.join(sb.dir, 'judge', 'v2');
  assert.equal((await makeRequirements(sb.common)).status, 'done');
  assert.equal(existsSync(path.join(v2, 'requirements.answer.json')), false, 'a done try renames its answer');
  assert.ok(JSON.parse(readFileSync(path.join(v2, 'requirements.answer.done.json'), 'utf8')).items.length, 'a done try keeps its answer');
  assert.equal(existsSync(path.join(v2, 'requirements.codex.jsonl')), false, 'a done try renames its log');
  // a judge session of judgeDiff leaves its own codex-home; the owner deletes requirements.json to make the list again
  mkdirSync(path.join(v2, 'codex-home'), { recursive: true });
  rmSync(path.join(v2, 'requirements.json'));
  const again = await makeRequirements(sb.common);
  assert.equal(again.status, 'done');
  assert.equal(again.reused, false);
  assert.equal(existsSync(path.join(v2, 'requirements-tries.json')), false);
  assert.equal(existsSync(path.join(v2, 'requirements.try-1')), false);
});

// ---- splitHidden ----

test('splitHidden: a name not in the base file and a file not in the base are new, a name in the base file is existing', () => {
  const run = (cmd, a) => {
    const spec = a[a.length - 1];
    if (spec === 'base1:test/old.test.mjs') return { status: 0, stdout: "test('Ana keeps working', () => {});\n" };
    return { status: 128, stdout: '', stderr: 'fatal: path does not exist' };
  };
  const hidden = { names: [
    { file: 'test/old.test.mjs', name: 'Ana keeps working', ok: true },
    { file: 'test/old.test.mjs', name: 'Ana gets a new button', ok: false },
    { file: 'test/new.test.mjs', name: 'Ana keeps working', ok: true },
  ] };
  assert.deepEqual(splitHidden({ hidden, base: 'base1', repo: '/repo', run }), { new: { pass: 1, fail: 1 }, existing: { pass: 1, fail: 0 } });
});

// ---- judgeFolder ----

test('judgeFolder of A leaves out the pipeline paths, and the folder of B holds no hidden test file and no run name', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const reqs = [{ id: 'R1', text: 'Ana sees a button', kind: 'behaviour' }];
  const a = judgeFolder({ requirements: reqs, planText: '# Plan x\n', resultRepo: sb.r.repo, from: sb.r.base, commit: sb.r.merge, run: sb.run });
  t.after(() => rmSync(a, { recursive: true, force: true }));
  const aFiles = filesBelow(a).map((f) => f.rel);
  assert.ok(aFiles.includes('code/src/a.mjs'));
  assert.ok(aFiles.includes('code/test/ok.test.mjs'), 'A keeps its own tests');
  for (const bad of ['.plans/', 'changelog.d/', '.claude/settings.json', 'CLAUDE.md', '.codex/', '.claude/skills/']) {
    assert.ok(!aFiles.some((f) => f.includes(bad)), `no ${bad} in A's folder`);
  }
  const patch = readFileSync(path.join(a, 'change.patch'), 'utf8');
  assert.match(patch, /src\/a\.mjs/);
  assert.doesNotMatch(patch, /\.plans|changelog\.d|CLAUDE\.md/);

  const snap = snapshotOf(sb.dir, 'claude', sb.run);
  const b = judgeFolder({ requirements: reqs, planText: '# Plan x\n', resultRepo: snap.tree, from: snap.stripCommit, commit: snap.resultCommit, run: sb.run });
  t.after(() => rmSync(b, { recursive: true, force: true }));
  const bFiles = filesBelow(b);
  assert.ok(!bFiles.some((f) => f.rel === 'code/test/ok.test.mjs'), 'no hidden test file');
  assert.ok(!existsSync(path.join(b, 'code', '.git')));
  for (const f of bFiles) {
    for (const name of ['b-1', 'ab/9001', 'runs/']) {
      assert.ok(!f.rel.includes(name) && !f.text.includes(name), `${f.rel} holds no ${name}`);
    }
  }
  assert.ok(!path.basename(b).includes('b-1'));
});

// ---- resultRuns and extractTree ----

test('resultRuns gives b-1 and the done fix runs, and null for a variant whose only fix run failed', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const c1 = fakeFix(sb, 'C1', { 'src/a.mjs': 'export const a = 3;\n' });
  const c3 = fakeFix(sb, 'C3', { 'src/a.mjs': 'export const a = 4;\n' });
  const failed = path.join(sb.dir, 'runs', c3, 'metrics.json');
  writeFileSync(failed, JSON.stringify({ ...readJson(failed), status: 'failed: tests' }));
  const runs = resultRuns(sb.dir);
  assert.deepEqual(Object.keys(runs).sort(), ['B', 'C1', 'C2', 'C3', 'C4']);
  assert.equal(runs.B.runName, 'b-1');
  assert.equal(runs.B.runDir, path.join(sb.dir, 'runs', 'b-1'));
  assert.equal(runs.B.resultCommit, readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).resultCommit);
  assert.equal(runs.C1.runName, c1);
  assert.equal(runs.C1.resultCommit, readJson(path.join(sb.dir, 'runs', c1, 'metrics.json')).resultCommit);
  assert.equal(runs.C2, null);
  assert.equal(runs.C3, null, 'a failed fix run is no result');
  assert.equal(runs.C4, null);
});

test('extractTree of a fake commit leaves out .plans, changelog.d, .claude/settings.json and CLAUDE.md and keeps src', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const into = path.join(sb.root, 'extract');
  t.after(() => rmSync(into, { recursive: true, force: true }));
  assert.equal(extractTree({ repo: sb.r.repo, commit: sb.r.merge, into, run: sb.run }), into);
  const files = filesBelow(into).map((f) => f.rel);
  assert.ok(files.includes('src/a.mjs'));
  assert.equal(readFileSync(path.join(into, 'src', 'a.mjs'), 'utf8'), 'export const a = 2;\n');
  for (const bad of ['.plans/', 'changelog.d/', '.claude/settings.json', 'CLAUDE.md']) {
    assert.ok(!files.some((f) => f.includes(bad)), `no ${bad} in the extract`);
  }
  assert.equal(existsSync(`${into}.tar`), false);
  assert.equal(existsSync(path.join(into, '.git')), false);
});

test('extractTree of a result commit with .codex and .claude/skills as symlinks to a canary folder deletes nothing outside and unpacks no stripped path', (t) => {
  const root = folder(t), canary = folder(t, 'ab-canary-');
  mkdirSync(path.join(canary, 'skills'));
  writeFileSync(path.join(canary, 'auth.json'), '{"key":"sk-test-0000"}\n');
  writeFileSync(path.join(canary, 'skills', 'SKILL.md'), 'Ana skill\n');
  const repo = path.join(root, 'repo');
  mkdirSync(path.join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(repo, 'src', 'a.mjs'), 'export const a = 1;\n');
  mkdirSync(path.join(repo, '.claude'));
  mkdirSync(path.join(repo, 'docs'));
  writeFileSync(path.join(repo, 'docs', 'CLAUDE.md'), 'Ana rules\n');
  symlinkSync(canary, path.join(repo, '.codex'));
  symlinkSync(path.join(canary, 'skills'), path.join(repo, '.claude', 'skills'));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'side result with links');
  const into = path.join(root, 'r1');
  assert.equal(extractTree({ repo, commit: 'HEAD', into }), into);
  assert.equal(readFileSync(path.join(canary, 'auth.json'), 'utf8'), '{"key":"sk-test-0000"}\n', 'the canary file stays');
  assert.equal(readFileSync(path.join(canary, 'skills', 'SKILL.md'), 'utf8'), 'Ana skill\n', 'the canary skill stays');
  assert.equal(readFileSync(path.join(into, 'src', 'a.mjs'), 'utf8'), 'export const a = 1;\n');
  const present = (p) => { try { lstatSync(path.join(into, p)); return true; } catch { return false; } };
  for (const p of ['.codex', '.claude/skills', 'docs/CLAUDE.md']) assert.equal(present(p), false, `${p} is not unpacked`);
  assert.equal(existsSync(`${into}.tar`), false);
});

test('extractTree removes each symlink of the commit that leads out of its folder and keeps a link inside it', (t) => {
  const root = folder(t), outside = folder(t, 'ab-canary-');
  writeFileSync(path.join(outside, 'notes.md'), 'Ana notes\n');
  const repo = path.join(root, 'repo');
  mkdirSync(path.join(repo, 'docs', 'sub'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(repo, 'docs', 'a.md'), 'An open check stays open.\n');
  symlinkSync(path.join(outside, 'notes.md'), path.join(repo, 'docs', 'abs.md'));
  symlinkSync('../../r2/docs/a.md', path.join(repo, 'docs', 'r2.md'));
  symlinkSync(outside, path.join(repo, 'docs', 'outdir'));
  symlinkSync('a.md', path.join(repo, 'docs', 'inside.md'));
  symlinkSync('..', path.join(repo, 'docs', 'sub', 'up'));
  symlinkSync('sub/up/../..', path.join(repo, 'docs', 'chain'));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'result with links');
  const r2 = path.join(root, 'r2', 'docs');
  mkdirSync(r2, { recursive: true });
  writeFileSync(path.join(r2, 'a.md'), 'Ana r2\n');
  const into = path.join(root, 'r1');
  extractTree({ repo, commit: 'HEAD', into });
  const present = (p) => { try { lstatSync(path.join(into, p)); return true; } catch { return false; } };
  for (const p of ['docs/abs.md', 'docs/r2.md', 'docs/outdir', 'docs/chain']) assert.equal(present(p), false, `${p} is removed`);
  assert.equal(readFileSync(path.join(into, 'docs', 'inside.md'), 'utf8'), 'An open check stays open.\n', 'a link inside stays');
  assert.equal(present('docs/sub/up'), true, 'a link to a folder inside stays');
  assert.equal(readFileSync(path.join(outside, 'notes.md'), 'utf8'), 'Ana notes\n', 'the target outside stays');
  assert.equal(readFileSync(path.join(r2, 'a.md'), 'utf8'), 'Ana r2\n');
});

test('extractTree writes each submodule as plain files below its path and leaves no .gitmodules', (t) => {
  const r = fakeSubmoduleRepo(t);
  const into = path.join(folder(t, 'ab-extract-'), 'code');
  extractTree({ repo: r.repo, commit: r.merge, into, submodules: [{ path: 'contracts', commit: r.first }] });
  assert.equal(readFileSync(path.join(into, 'contracts', 'api.ts'), 'utf8'), 'export const v = 1;\n');
  assert.equal(existsSync(path.join(into, '.gitmodules')), false);
  assert.equal(existsSync(`${into}-sub.tar`), false);
  // with no submodules the tree is as before: the gitmodules file of the commit stays and the folder holds no files
  const plain = path.join(folder(t, 'ab-extract-'), 'code');
  extractTree({ repo: r.repo, commit: r.merge, into: plain });
  assert.ok(existsSync(path.join(plain, '.gitmodules')));
  assert.equal(existsSync(path.join(plain, 'contracts', 'api.ts')), false);
});

test('extractTree leaves out the agent config and the blind excludes of a submodule too', (t) => {
  const subFiles = { 'CLAUDE.md': '# rules\n', 'AGENTS.md': '# rules\n', '.claude/settings.json': '{}\n', 'lib/b.ts': 'export const b = 1;\n' };
  const r = fakeSubmoduleRepo(t, { subFiles });
  const into = path.join(folder(t, 'ab-extract-'), 'code');
  extractTree({ repo: r.repo, commit: r.merge, into, submodules: [{ path: 'contracts', commit: r.first }], excludes: ['contracts', 'contracts/AGENTS.md'] });
  const files = filesBelow(into).map((f) => f.rel);
  assert.ok(files.includes('contracts/api.ts'));
  assert.ok(files.includes('contracts/lib/b.ts'));
  for (const bad of ['contracts/CLAUDE.md', 'contracts/AGENTS.md', 'contracts/.claude/settings.json']) assert.ok(!files.includes(bad), `no ${bad} in the extract`);
});

test('extractTree removes a symlink of a submodule that leads out of its folder and unpacks no stripped path of it', (t) => {
  const r = fakeSubmoduleRepo(t);
  const canary = folder(t, 'ab-canary-');
  writeFileSync(path.join(canary, 'auth.json'), '{"key":"sk-test-0000"}\n');
  symlinkSync(canary, path.join(r.src, 'out'));
  mkdirSync(path.join(r.src, '.claude'));
  symlinkSync(canary, path.join(r.src, '.claude', 'skills'));
  git(r.src, 'add', '-A');
  git(r.src, 'commit', '-q', '-m', 'contracts with links');
  const linked = git(r.src, 'rev-parse', 'HEAD');
  git(path.join(r.repo, 'contracts'), '-c', 'protocol.file.allow=always', 'fetch', '-q', r.src, 'main');
  const into = path.join(folder(t, 'ab-extract-'), 'code');
  extractTree({ repo: r.repo, commit: r.merge, into, submodules: [{ path: 'contracts', commit: linked }] });
  const present = (p) => { try { lstatSync(path.join(into, p)); return true; } catch { return false; } };
  assert.equal(readFileSync(path.join(into, 'contracts', 'api.ts'), 'utf8'), 'export const v = 1;\n');
  for (const p of ['contracts/out', 'contracts/.claude/skills']) assert.equal(present(p), false, `${p} is not in the extract`);
  assert.equal(readFileSync(path.join(canary, 'auth.json'), 'utf8'), '{"key":"sk-test-0000"}\n', 'the canary file stays');
});

test('judge2 refuses a target ticket and names judge3 as the maker of its requirement list', async (t) => {
  const sb = await fakeVariantSandbox(t, { target: true });
  await assert.rejects(judge2(args(sb)), (e) => e.refused === true && e.message === 'judge2 does not judge target tickets: judge3 makes their requirement list');
  assert.equal(sb.vbin.calls().length, 0);
});

// ---- judge2 ----

test('judge2 writes quality2 for A, B and C1, excludes a failure of the merge copy, follows the merge version and skips C2', async (t) => {
  const sb = await fakeVariantSandbox(t, { hidden: HIDDEN2 });
  // C1 changed the hidden test: its own version fails, the merge version passes
  const c1 = fakeFix(sb, 'C1', { 'test/ok.test.mjs': "import { test } from 'node:test';\ntest('Ana says hello', () => { throw new Error('C1 version'); });\n" });
  const out = await judge2(args(sb, { variants: ['A', 'B', 'C1', 'C2'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  assert.equal(out.lines[0], 'requirements: 2 items');
  assert.ok(out.lines.includes('C2: no result'));
  assert.equal(existsSync(path.join(sb.dir, 'runs', 'a-1', 'tree')), false, 'A has no run tree');

  const qa = readJson(path.join(sb.dir, 'runs', 'a-1', 'metrics.json')).quality2;
  const qb = readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2;
  const qc = readJson(path.join(sb.dir, 'runs', c1, 'metrics.json')).quality2;
  for (const q of [qa, qb, qc]) {
    const { listId, ...counts } = q.requirements;
    assert.deepEqual(counts, { met: 2, partial: 0, missing: 0, total: 2, coverage: 1 });
    // every result names the same requirement list
    assert.match(listId, /^[0-9a-f]{16}$/);
    assert.equal(listId, qa.requirements.listId);
    // the high defect is confirmed with a quote of the result; the low difference never counts
    assert.deepEqual({ ...q.confirmed, test: 0 }, { high: 1, medium: 0, low: 0, test: 0 });
    assert.equal(q.findings.length, 2);
    assert.equal(q.findings.find((f) => f.kind === 'difference').confirmed, false);
    assert.equal(q.hidden.unjudged, 0);
    assert.deepEqual(q.hidden.existing, { pass: 0, fail: 0 });
  }
  // the failure of test/both.test.mjs also fails on the merge copy: excluded for the variants, a plain failure for A
  assert.equal(qb.hidden.excluded, 1);
  assert.equal(qc.hidden.excluded, 1);
  assert.equal(qb.hidden.new.fail, 0);
  assert.equal(qc.hidden.new.fail, 0, 'C1 is judged by the merge version of test/ok.test.mjs');
  assert.ok(qc.hidden.new.pass >= 1);
  assert.equal(qa.hidden.new.fail, 1);
  assert.equal(qa.confirmed.test, 1);
  assert.equal(qb.confirmed.test, 0);

  const judgeCalls = sb.vbin.calls().filter((c) => c.kind === 'judge2');
  assert.equal(judgeCalls.length, 3);
  for (const c of judgeCalls) {
    assert.deepEqual(c.files, ['change.patch', 'code', 'plan.md', 'requirements.json']);
    assert.doesNotMatch(c.prompt, /b-1|c1-1|C1|ab\//);
  }
  const confirmCalls = sb.vbin.calls().filter((c) => c.kind === 'confirm');
  assert.equal(confirmCalls.length, 3);
  assert.ok(confirmCalls.every((c) => c.files.includes('defects.json') && !c.cwd.startsWith(sb.dir)));
  const rec = readJson(path.join(sb.dir, 'judge', 'v2', 'B.json'));
  assert.equal(rec.answer.requirements.length, 2);
  assert.equal(rec.confirm.defects[0].confirmed, true);
  assert.equal(existsSync(path.join(sb.dir, 'judge', 'v2', 'B-copy')), false, 'the result copy is removed');
});

test('judge2 uses a failing merge test even when the variant changed it to pass', async (t) => {
  const hidden = { ...VARIANT_HIDDEN, 'test/ok.test.mjs': "import { test } from 'node:test';\ntest('Ana says hello', () => { throw new Error('merge version'); });\n" };
  const sb = await fakeVariantSandbox(t, { hidden });
  const c1 = fakeFix(sb, 'C1', { 'test/ok.test.mjs': "import { test } from 'node:test';\ntest('Ana says hello', () => {});\n" });
  const out = await judge2(args(sb, { variants: ['C1'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const q = readJson(path.join(sb.dir, 'runs', c1, 'metrics.json')).quality2;
  assert.equal(q.hidden.excluded, 1);
  assert.deepEqual(q.hidden.new, { pass: 1, fail: 0 });
});

test('judge2 counts a defect only with a confirmed quote that is in the result commit', async (t) => {
  const sb = await fakeVariantSandbox(t, { control: { claude: { confirm: { badQuote: true } } } });
  let out = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  assert.equal(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2.confirmed.high, 0);
  sb.vbin.set({ claude: { confirm: { reject: true } } });
  out = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(out.lines[0], 'requirements: 2 items, reused');
  assert.equal(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2.confirmed.high, 0);
  sb.vbin.set({ codex: { judge2: { findings: [{ severity: 'medium', kind: 'difference', title: 'Ana sees other words', file: 'src/a.mjs', requirement: 'R1' }] } } });
  out = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2.confirmed.medium, 0);
  assert.equal(sb.vbin.calls().filter((c) => c.kind === 'confirm').length, 2, 'no confirm session without a defect');
});

test('judge2 fails only the variant whose fix tree is gone and judges the next variant', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const c1 = fakeFix(sb, 'C1', { 'src/a.mjs': 'export const a = 2;\n' });
  rmSync(path.join(sb.dir, 'runs', c1, 'tree'), { recursive: true, force: true });
  const out = await judge2(args(sb, { variants: ['C1', 'B'] }));
  assert.equal(out.exitCode, 1, out.lines.join('\n'));
  assert.ok(out.lines.some((l) => l.startsWith('C1: failed: ')), out.lines.join('\n'));
  assert.ok(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2, 'B is still judged');
});

test('judge2 fails a variant whose judge answer misses a requirement id', async (t) => {
  const sb = await fakeVariantSandbox(t, { control: { codex: { judge2: { miss: true } } } });
  const out = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 1);
  assert.ok(out.lines.includes('B: judge failed: bad answer (missing R1)'), out.lines.join('\n'));
  assert.equal(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2, undefined);
});

test('judge2 counts a partial requirement as half: 1 met and 1 partial of 2 give coverage 0.75', async (t) => {
  const sb = await fakeVariantSandbox(t, { control: { codex: { judge2: { status: { R2: 'partial' } } } } });
  const out = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const { listId, ...counts } = readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2.requirements;
  assert.match(listId, /^[0-9a-f]{16}$/);
  assert.deepEqual(counts, { met: 1, partial: 1, missing: 0, total: 2, coverage: 0.75 });
});

test('judge2: a failed new judgment removes the old quality2 of the result', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const ok = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(ok.exitCode, 0, ok.lines.join('\n'));
  assert.ok(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2);
  sb.vbin.set({ codex: { judge2: { miss: true } } });
  const bad = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(bad.exitCode, 1, bad.lines.join('\n'));
  assert.equal(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2, undefined);
});

test('judge2: a changed login link in a judge session ends the call and tells the owner to check the login', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const first = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(first.exitCode, 0, first.lines.join('\n'));
  sb.vbin.set({ codex: { judge2: { replaceAuth: true } } });
  const out = await judge2(args(sb, { variants: ['B', 'A'] }));
  assert.equal(out.exitCode, 1, out.lines.join('\n'));
  assert.ok(out.lines.includes('B: judge failed: codex login changed in judge/v2'), out.lines.join('\n'));
  assert.ok(out.lines.includes(LOGIN_HINT), out.lines.join('\n'));
  assert.ok(!out.lines.some((l) => l.startsWith('A: ')), 'A is not judged after a changed login link');
});

test('judge2 makes a passing and a failing variant file unjudged when the control run is unjudged', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const okTap = 'TAP version 13\nok 1 - Ana passes\n1..1\n# pass 1\n# fail 0\n';
  const failTap = "TAP version 13\nnot ok 1 - Ana fails\n  ---\n  error: 'Ana broke it'\n  ...\n1..1\n# pass 0\n# fail 1\n";
  const runHidden = ({ files, outDir }) => files.map((file, i) => (outDir.endsWith('merge-tap')
    ? { file, code: 2, text: '' }
    : { file, code: i === 0 ? 0 : 1, text: i === 0 ? okTap : failTap }));
  const out = await judge2({ ...args(sb), variants: ['B'], deps: { ...sb.common.deps, run: sb.run, runHidden } });
  assert.equal(out.exitCode, 0, out.lines.join('\n'));
  const q = readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2;
  assert.equal(q.hidden.unjudged, 2);
  assert.deepEqual(q.hidden.new, { pass: 0, fail: 0 });
  assert.match(out.lines.find((l) => l.startsWith('B:')), /unjudged 2/);
});

// ---- keep a judged variant ----

test('keptJudgment is true only for a done record of the same result commit, control id, list id and no unjudged file', (t) => {
  const dir = folder(t);
  const v2 = path.join(dir, 'v2');
  mkdirSync(v2);
  const metricsFile = path.join(dir, 'metrics.json');
  const res = { commit: 'c0ffee1', metricsFile };
  const good = { variant: 'B', resultCommit: 'c0ffee1', controlId: 'aaaa000011112222', status: 'done' };
  const setRec = (rec) => (rec ? writeFileSync(path.join(v2, 'B.json'), JSON.stringify(rec)) : rmSync(path.join(v2, 'B.json'), { force: true }));
  const setQ = (listId, unjudged) => writeFileSync(metricsFile, JSON.stringify({ quality2: { requirements: { listId }, hidden: { unjudged } } }));
  const kept = () => keptJudgment({ v2, variant: 'B', res, listId: 'list0000aaaa1111', controlId: 'aaaa000011112222' });
  setRec(good); setQ('list0000aaaa1111', 0);
  assert.equal(kept(), true);
  setRec({ ...good, resultCommit: 'beef002' });
  assert.equal(kept(), false, 'another result commit');
  setRec({ ...good, controlId: 'bbbb000011112222' });
  assert.equal(kept(), false, 'another control id');
  const { controlId, ...noControl } = good;
  void controlId;
  setRec(noControl);
  assert.equal(kept(), false, 'a record with no control id');
  setRec({ ...good, status: 'failed: bad answer (missing R1)' });
  assert.equal(kept(), false, 'a failed record');
  setRec(null);
  assert.equal(kept(), false, 'no record');
  setRec(good); setQ('list9999aaaa1111', 0);
  assert.equal(kept(), false, 'another list id');
  setQ('list0000aaaa1111', 1);
  assert.equal(kept(), false, 'an unjudged file');
  // the judge models and effort must be the same as the record's
  const by = { codexModel: 'codex-test-1', effort: 'high', model: null };
  setRec({ ...good, judgeBy: by }); setQ('list0000aaaa1111', 0);
  const keptBy = (judgeBy) => keptJudgment({ v2, variant: 'B', res, listId: 'list0000aaaa1111', controlId: 'aaaa000011112222', judgeBy });
  assert.equal(keptBy(by), true);
  assert.equal(keptBy({ ...by, codexModel: 'codex-test-2' }), false, 'another judge model');
  assert.equal(keptBy({ ...by, effort: 'low' }), false, 'another effort');
  assert.equal(kept(), false, 'a record with judgeBy against a call with none');
});

test('controlIdOf does not change with the item order and changes with a pass count', () => {
  const a = { file: 'test/a.test.mjs', result: { judged: true, pass: 2, fail: 0, failures: [], passes: [] } };
  const b = { file: 'test/b.test.mjs', result: { judged: true, pass: 1, fail: 1, failures: [], passes: [] } };
  assert.match(controlIdOf([a, b]), /^[0-9a-f]{16}$/);
  assert.equal(controlIdOf([a, b]), controlIdOf([b, a]));
  assert.notEqual(controlIdOf([a, b]), controlIdOf([{ ...a, result: { ...a.result, pass: 3 } }, b]));
  // the same counts with another failed test name: applyControl() matches by name, so the id changes
  const bx = { ...b, result: { ...b.result, failures: [{ name: 'Ana fails', line: '', comments: [] }] } };
  const by = { ...b, result: { ...b.result, failures: [{ name: 'Ana fails again', line: '', comments: [] }] } };
  assert.notEqual(controlIdOf([a, bx]), controlIdOf([a, by]));
  // a load failure (before the first test) changes the id too
  const bl = { ...b, result: { ...b.result, failures: [{ name: 'Ana fails', line: '', comments: [], beforeFirstTest: true }] } };
  assert.notEqual(controlIdOf([a, bx]), controlIdOf([a, bl]));
  // the same counts with another passed test name: A's new and existing split uses the passed names
  const ap = { ...a, result: { ...a.result, passes: ['Ana logs in', 'Ana logs out'] } };
  const aq = { ...a, result: { ...a.result, passes: ['Ana logs in', 'Ana signs up'] } };
  assert.notEqual(controlIdOf([ap, b]), controlIdOf([aq, b]));
  assert.equal(controlIdOf([ap, b]), controlIdOf([{ ...ap, result: { ...ap.result, passes: ['Ana logs out', 'Ana logs in'] } }, b]));
  // the same failure name with another failure text: classify() reads it (shape or behaviour)
  const bt = { ...b, result: { ...b.result, failures: [{ name: 'Ana fails', line: 'Cannot find module', comments: [] }] } };
  assert.notEqual(controlIdOf([a, bx]), controlIdOf([a, bt]));
});

test('judge2 with keep skips a judged variant and keeps its record; with no keep it judges it again', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const first = await judge2(args(sb, { variants: ['B'], keep: true }));
  assert.equal(first.exitCode, 0, first.lines.join('\n'));
  const recFile = path.join(sb.dir, 'judge', 'v2', 'B.json');
  const recText = readFileSync(recFile, 'utf8');
  assert.match(JSON.parse(recText).controlId, /^[0-9a-f]{16}$/);
  const q = readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2;
  const count = (kind) => sb.vbin.calls().filter((c) => c.kind === kind).length;
  const judged = count('judge2'), confirmed = count('confirm');

  const kept = await judge2(args(sb, { variants: ['B'], keep: true }));
  assert.equal(kept.exitCode, 0, kept.lines.join('\n'));
  assert.ok(kept.lines.includes('B: kept (judged before)'), kept.lines.join('\n'));
  assert.equal(count('judge2'), judged);
  assert.equal(count('confirm'), confirmed);
  assert.equal(readFileSync(recFile, 'utf8'), recText);
  assert.deepEqual(readJson(path.join(sb.dir, 'runs', 'b-1', 'metrics.json')).quality2, q);

  // another judge effort: the old judgment is not kept
  const otherEffort = await judge2(args(sb, { variants: ['B'], keep: true, effort: 'effort-test-2' }));
  assert.equal(otherEffort.exitCode, 0, otherEffort.lines.join('\n'));
  assert.ok(!otherEffort.lines.includes('B: kept (judged before)'), otherEffort.lines.join('\n'));
  assert.equal(count('judge2'), judged + 1);
  assert.equal(JSON.parse(readFileSync(recFile, 'utf8')).judgeBy.effort, 'effort-test-2');

  const again = await judge2(args(sb, { variants: ['B'] }));
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.ok(!again.lines.includes('B: kept (judged before)'));
  assert.equal(count('judge2'), judged + 2);
});

test('judge2 with keep judges again when the control run changed or has an unjudged file', async (t) => {
  const sb = await fakeVariantSandbox(t);
  const okTap = 'TAP version 13\nok 1 - Ana passes\n1..1\n# pass 1\n# fail 0\n';
  const twoTap = 'TAP version 13\nok 1 - Ana passes\nok 2 - Ana passes again\n1..2\n# pass 2\n# fail 0\n';
  let control = okTap, controlCode = 0;
  const runHidden = ({ files, outDir }) => files.map((file) => (outDir.endsWith('merge-tap')
    ? { file, code: controlCode, text: control }
    : { file, code: 0, text: okTap }));
  const call = () => judge2({ ...args(sb), variants: ['B'], keep: true, deps: { ...sb.common.deps, run: sb.run, runHidden } });
  const judges = () => sb.vbin.calls().filter((c) => c.kind === 'judge2').length;

  assert.equal((await call()).exitCode, 0);
  assert.equal(judges(), 1);
  const same = await call();
  assert.ok(same.lines.includes('B: kept (judged before)'), same.lines.join('\n'));
  assert.equal(judges(), 1);

  control = twoTap;
  const changed = await call();
  assert.ok(!changed.lines.includes('B: kept (judged before)'), changed.lines.join('\n'));
  assert.equal(judges(), 2, 'another control id judges again');

  control = ''; controlCode = 2;
  const unjudged = await call();
  assert.ok(!unjudged.lines.includes('B: kept (judged before)'), unjudged.lines.join('\n'));
  assert.equal(judges(), 3, 'an unjudged control file judges again');
  // the same unjudged control output again: the control id is the same, and the variant is still judged again
  const sameUnjudged = await call();
  assert.ok(!sameUnjudged.lines.includes('B: kept (judged before)'), sameUnjudged.lines.join('\n'));
  assert.equal(judges(), 4, 'an unjudged control file is never kept');
});
