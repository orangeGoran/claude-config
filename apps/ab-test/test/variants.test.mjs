// Tests of variants.mjs (experiment 2): the merge rule, the snapshots, the Codex implementation, the reviews, the fork of a
// fix, the snapshot check, the rechecks and the whole chain, with fake Node claude and codex scripts. Made-up data only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { transcriptDir } from '../../dashboard/features/insights/backfill.mjs';
import { LOGIN_HINT } from '../engines.mjs';
import { makeResultCopy, prepareTargetCopy, runHidden } from '../judge.mjs';
import { AGENTS_TEXT } from '../side-a.mjs';
import { targetOf } from '../targets.mjs';
import {
  RECHECK_PROMPT, REVIEW_PROMPT, codexMeasure, excludeLine, excludeUntracked, fixPrompt, forkClaudeSession, forkCodexHome, makeFixTree, mergeFindings, recheckResult,
  retestRun, runCodexImpl, runFix, runRecheck, runReview, runVariants, snapshotOf, snapshotRetest, snapshotState, withRules,
} from '../variants.mjs';
import { FAKE_BOOTSTRAP, JUDGE_NEEDLE, VARIANT_HIDDEN, fakeVariantSandbox, folder, git } from './ab-helpers.mjs';

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const metricsOf = (dir, rel) => readJson(path.join(dir, rel, 'metrics.json'));

/** Gives the text of every file below `dir` (recursive, symlinks not followed). */
const allText = (dir) => {
  let out = '';
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) out += allText(p);
    else out += `\n${p}\n${readFileSync(p, 'utf8')}`;
  }
  return out;
};

const F = (over) => ({ severity: 'low', kind: 'bug', file: 'src/a.mjs', line: 10, title: 'Some title here', detail: 'd', ...over });

// ---- mergeFindings ----

test('mergeFindings merges by file and line distance, keeps the higher severity and both reviewers, and numbers the ids', () => {
  const m = mergeFindings([
    { by: 'claude', findings: [F({ line: 10, severity: 'low', title: 'Button breaks' })] },
    { by: 'codex', findings: [F({ line: 15, severity: 'high', title: 'Other words entirely' }), F({ line: 40, title: 'Unrelated thing' })] },
  ]);
  assert.equal(m.length, 2);
  assert.deepEqual(m.map((f) => f.id), ['F1', 'F2']);
  assert.equal(m[0].severity, 'high');
  assert.deepEqual(m[0].by, ['claude', 'codex']);
  assert.equal(m[0].texts.length, 2);
  assert.deepEqual(m[1].by, ['codex']);
  // a line distance of 6 does not merge
  assert.equal(mergeFindings([{ by: 'claude', findings: [F({ line: 10, title: 'Alpha beta' })] }, { by: 'codex', findings: [F({ line: 16, title: 'Gamma delta' })] }]).length, 2);
});

test('mergeFindings merges by title words, not across files, never within one list, and is not transitive', () => {
  const byTitle = mergeFindings([
    { by: 'claude', findings: [F({ line: null, title: 'Missing check for empty basket' })] },
    { by: 'codex', findings: [F({ line: 200, title: 'Empty basket check missing' })] },
  ]);
  assert.equal(byTitle.length, 1);
  assert.equal(byTitle[0].line, 200);
  const otherFile = mergeFindings([
    { by: 'claude', findings: [F({ file: 'src/a.mjs', title: 'Empty basket check missing' })] },
    { by: 'codex', findings: [F({ file: 'src/b.mjs', title: 'Empty basket check missing' })] },
  ]);
  assert.equal(otherFile.length, 2);
  const oneList = mergeFindings([{ by: 'claude', findings: [F({ line: 10 }), F({ line: 11 })] }]);
  assert.equal(oneList.length, 2);
  // the codex finding matches both claude findings, but merges only into the first; a second codex match stays alone
  const chain = mergeFindings([
    { by: 'claude', findings: [F({ line: 10, title: 'Alpha one' }), F({ line: 12, title: 'Beta two' })] },
    { by: 'codex', findings: [F({ line: 11, title: 'Gamma three' }), F({ line: 11, title: 'Delta four' })] },
  ]);
  assert.equal(chain.length, 2);
  assert.deepEqual(chain.map((f) => f.by.length), [2, 2]);
  const notTransitive = mergeFindings([
    { by: 'claude', findings: [F({ line: 10, title: 'Alpha one' })] },
    { by: 'codex', findings: [F({ line: 11, title: 'Gamma three' }), F({ line: 12, title: 'Delta four' })] },
  ]);
  assert.equal(notTransitive.length, 2);
});

test('fixPrompt holds the findings, the reviewers and the failing test names', () => {
  const merged = mergeFindings([{ by: 'codex', findings: [F({ title: 'Ana value stays wrong', detail: 'Still 1.' })] }]);
  const text = fixPrompt({ tree: '/work/ana/tree', merged, retest: { files: 1, pass: 1, fail: 1, failures: [{ file: 'src/c.test.mjs', name: 'c is 2', line: 'expected 2' }], unjudgedFiles: [] } });
  assert.match(text, /Your working folder is \/work\/ana\/tree/);
  assert.match(text, /F1 \[low, bug\] src\/a\.mjs:10 \(found by codex\)/);
  assert.match(text, /Ana value stays wrong: Still 1\./);
  assert.match(text, /- failed: src\/c\.test\.mjs: c is 2: expected 2/);
});

test('recheckResult: valid when a recheck says fixed or not-fixed, fixed only when every recheck says fixed', () => {
  const merged = [{ id: 'F1' }, { id: 'F2' }, { id: 'F3' }];
  const ans = (s) => ({ metrics: { findings: { items: Object.entries(s).map(([id, status]) => ({ id, status })) } } });
  const r = recheckResult(merged, [{ engine: 'claude', ...ans({ F1: 'fixed', F2: 'rejected-ok', F3: 'fixed' }) }, { engine: 'codex', ...ans({ F1: 'fixed', F2: 'rejected-ok', F3: 'not-fixed' }) }]);
  assert.deepEqual(r.F1, { statuses: { claude: 'fixed', codex: 'fixed' }, valid: true, fixed: true });
  assert.deepEqual(r.F2, { statuses: { claude: 'rejected-ok', codex: 'rejected-ok' }, valid: false, fixed: false });
  assert.equal(r.F3.valid, true);
  assert.equal(r.F3.fixed, false);
});

// ---- snapshots and the Codex implementation ----

test('snapshotOf selects the newest done B with a plan and newest done X with a result', (t) => {
  const dir = folder(t, 'ab-snapshots-');
  const put = (name, metrics) => {
    const runDir = path.join(dir, 'runs', name);
    mkdirSync(runDir, { recursive: true });
    writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify(metrics));
  };
  put('b-1', { status: 'done', plan: { path: 'plan.md' }, resultCommit: 'b1' });
  put('b-2', { status: 'done', plan: { path: 'plan.md' }, resultCommit: 'b2' });
  put('b-3', { status: 'done', resultCommit: 'b3' });
  put('b-4', { status: 'failed: resume', plan: { path: 'plan.md' }, resultCommit: 'b4' });
  put('x-1', { status: 'done', resultCommit: 'x1' });
  put('x-2', { status: 'done', resultCommit: 'x2' });
  put('x-3', { status: 'done', resultCommit: null });
  put('x-4', { status: 'stopped: quota', resultCommit: 'x4' });
  const run = () => ({ status: 0, stdout: 'strip-commit\n' });
  const b = snapshotOf(dir, 'claude', run);
  const x = snapshotOf(dir, 'codex', run);
  assert.deepEqual([b.name, b.resultCommit, b.stripCommit], ['b-2', 'b2', 'strip-commit']);
  assert.deepEqual([x.name, x.resultCommit, x.stripCommit], ['x-2', 'x2', 'strip-commit']);
});

test('runCodexImpl runs codex in a fresh home with the sandbox flags, commits the result and counts the rollout tokens', async (t) => {
  const s = await fakeVariantSandbox(t);
  assert.equal(snapshotOf(s.dir, 'codex', s.run), null);
  const b = snapshotOf(s.dir, 'claude', s.run);
  assert.equal(b.name, 'b-1');
  const res = await runCodexImpl({ ...s.common, model: 'codex-test-1', effort: 'high' });
  assert.equal(res.status, 'done', JSON.stringify(res.metrics?.notes));
  assert.equal(res.name, 'x-1');
  const call = s.vbin.calls().find((c) => c.kind === 'impl');
  assert.ok(call.args.includes('workspace-write'));
  assert.ok(call.args.includes('project_doc_max_bytes=0'));
  assert.ok(call.args.some((a) => a.includes(s.env.CHECK_SLOT_DIR)), 'the pool folder is a writable root');
  assert.ok(call.args.includes('codex-test-1'));
  assert.equal(call.CODEX_HOME, path.join(res.runDir, 'codex-home'));
  assert.match(call.prompt, /# Plan x/);
  assert.ok(lstatSync(path.join(res.runDir, 'codex-home', 'auth.json')).isSymbolicLink());
  const m = metricsOf(s.dir, 'runs/x-1');
  assert.equal(m.stage, 'impl');
  assert.equal(m.engine, 'codex');
  assert.equal(m.codex.total, 1000);
  assert.equal(m.codex.threadId, 'th-impl');
  assert.ok(m.resultCommit);
  assert.equal(git(path.join(res.runDir, 'tree'), 'show', `${m.resultCommit}:src/c.mjs`), 'export const c = 1;');
  const x = snapshotOf(s.dir, 'codex', s.run);
  assert.equal(x.name, 'x-1');
  assert.equal(x.resultCommit, m.resultCommit);
  assert.ok(x.stripCommit);
});

test('runCodexImpl fails when the fake codex replaces the login link', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { impl: { replaceAuth: true } } } });
  const res = await runCodexImpl(s.common);
  assert.equal(res.status, 'failed: codex login changed in x-1');
  assert.equal(snapshotOf(s.dir, 'codex', s.run), null);
});

test('runCodexImpl notes codex loaded AGENTS.md only when the rollout starts with the AGENTS.md text', async (t) => {
  const plain = await fakeVariantSandbox(t);
  const ok = await runCodexImpl(plain.common);
  assert.equal(ok.metrics.notes.includes('codex loaded AGENTS.md'), false, JSON.stringify(ok.metrics.notes));
  const s = await fakeVariantSandbox(t, { control: { codex: { impl: { rolloutPrefix: `${AGENTS_TEXT}/tmp/ana\n\nrules\n` } } } });
  const res = await runCodexImpl(s.common);
  assert.ok(res.metrics.notes.includes('codex loaded AGENTS.md'), JSON.stringify(res.metrics.notes));
  assert.ok(metricsOf(s.dir, 'runs/x-1').notes.includes('codex loaded AGENTS.md'));
});

test('retestRun runs only the changed test files on a copy and leaves the run tree and the snapshot clean', async (t) => {
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  const before = snapshotState(x, s.run);
  const r = await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run });
  assert.equal(r.files, 1);
  assert.equal(r.pass, 1);
  assert.equal(r.fail, 1);
  assert.deepEqual(s.hiddenCalls, ['src/c.test.mjs']);
  assert.equal(git(x.tree, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.deepEqual(snapshotState(x, s.run), before);
  // cached per result commit
  await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run });
  assert.equal(s.hiddenCalls.length, 1);
  // a B run with no changed test file
  const b = snapshotOf(s.dir, 'claude', s.run);
  assert.equal((await retestRun({ dir: s.dir, runName: 'b-1', from: b.stripCommit, to: b.resultCommit, repo: s.r.repo, env: s.env, run: s.run })).files, 0);
});

test('snapshotRetest keeps no result with an unjudged file, so the next call runs the retest again', async (t) => {
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  let n = 0;
  // a test line that timed out: every file is unjudged
  const timedOut = (a) => { n++; return a.files.map((file) => ({ file, code: 2, text: '', result: { judged: false } })); };
  const r = await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run, hidden: timedOut });
  assert.equal(r.unjudged, 1);
  assert.equal(n, 1);
  assert.equal(existsSync(path.join(x.dir, 'retest.json')), false);
  const again = await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run });
  assert.equal(again.unjudged, 0);
  assert.equal(again.files, 1);
  assert.deepEqual(s.hiddenCalls, ['src/c.test.mjs']);
});

// ---- reviews ----

test('runReview of each engine writes the findings, runs once per snapshot commit and keeps the pipeline config out', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { claude: { review: { commands: ['cd code && cat ../change.patch'] } }, codex: { review: { commands: ["/bin/zsh -lc 'cat ../change.patch'"] } } } });
  const b = snapshotOf(s.dir, 'claude', s.run);
  for (const engine of ['claude', 'codex']) {
    const res = await runReview({ ...s.common, snap: b, engine });
    assert.equal(res.status, 'done', JSON.stringify(res.metrics.notes));
    const m = metricsOf(s.dir, `reviews/b-1-${engine}`);
    assert.equal(m.stage, 'review');
    assert.equal(m.engine, engine);
    assert.equal(m.snapshot, 'b-1');
    assert.equal(m.snapshotCommit, b.resultCommit);
    assert.equal(m.findings.findings.length, 2);
    assert.equal(m.leak.suspect, false, JSON.stringify(m.leak));
  }
  const stage = path.join(s.dir, 'reviews', 'b-1-claude');
  assert.ok(existsSync(path.join(stage, 'plan.md')));
  assert.ok(existsSync(path.join(stage, 'change.patch')));
  assert.equal(existsSync(path.join(stage, 'code', 'CLAUDE.md')), false);
  assert.equal(existsSync(path.join(stage, 'code', '.claude', 'settings.json')), false);
  assert.equal(existsSync(path.join(stage, 'code', '.git')), false);
  const cc = s.vbin.calls().find((c) => c.engine === 'claude' && c.kind === 'review');
  assert.equal(cc.cwd, stage);
  assert.ok(cc.args.includes('--json-schema'));
  assert.equal(cc.args.includes('acceptEdits'), false);
  const xc = s.vbin.calls().find((c) => c.engine === 'codex' && c.kind === 'review');
  assert.equal(xc.CODEX_HOME, path.join(s.dir, 'reviews', 'b-1-codex', 'codex-home'));
  assert.ok(xc.args.includes('read-only'));
  // a second call reuses both
  const again = await runReview({ ...s.common, snap: b, engine: 'codex' });
  assert.equal(again.reused, true);
  assert.equal(s.vbin.calls().filter((c) => c.kind === 'review').length, 2);
  // a new snapshot commit runs it again; the old folder stays as a lost try
  const res2 = await runReview({ ...s.common, snap: { ...b, resultCommit: b.stripCommit }, engine: 'codex' });
  assert.equal(res2.reused, false);
  assert.equal(s.vbin.calls().filter((c) => c.kind === 'review').length, 3);
  assert.ok(existsSync(path.join(s.dir, 'reviews', 'b-1-codex.try-1', 'metrics.json')));
});

test('runReview: a bad answer fails, a read of the judge folder is a leak, and a changed login link fails', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { claude: { review: { bad: true } }, codex: { review: { commands: ['cat ../../judge/review-b-1.json'] } } } });
  const b = snapshotOf(s.dir, 'claude', s.run);
  assert.equal((await runReview({ ...s.common, snap: b, engine: 'claude' })).status, 'failed: bad answer');
  const leak = await runReview({ ...s.common, snap: b, engine: 'codex' });
  assert.equal(leak.status, 'done');
  assert.equal(leak.metrics.leak.suspect, true);
  // the login link check runs after a Codex review too
  s.vbin.set({ codex: { review: { replaceAuth: true } } });
  const again = await runReview({ ...s.common, snap: { ...b, resultCommit: b.stripCommit }, engine: 'codex' });
  assert.equal(again.status, 'failed: codex login changed in reviews/b-1-codex');
  assert.ok(lstatSync(path.join(s.realHome, '.codex', 'auth.json')).isFile());
});

// ---- the fork of a fix ----

test('forkClaudeSession copies the transcript under the variant tree with the paths replaced and leaves the source', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const src = path.join(transcriptDir(path.join(b.dir, 'home', '.claude', 'projects'), realpathSync(b.tree)), 's-1.jsonl');
  const before = readFileSync(src, 'utf8');
  const varDir = folder(t, 'ab-var-');
  mkdirSync(path.join(varDir, 'tree'));
  const id = forkClaudeSession({ snapDir: b.dir, snapTree: b.tree, varHome: path.join(varDir, 'home'), varTree: path.join(varDir, 'tree') });
  assert.equal(id, 's-1');
  const dest = path.join(transcriptDir(path.join(varDir, 'home', '.claude', 'projects'), path.join(varDir, 'tree')), 's-1.jsonl');
  const text = readFileSync(dest, 'utf8');
  assert.equal(text.includes(realpathSync(b.tree)), false);
  assert.ok(text.includes(path.join(varDir, 'tree')));
  assert.equal(readFileSync(src, 'utf8'), before);
  assert.throws(() => forkClaudeSession({ snapDir: varDir, snapTree: b.tree, varHome: varDir, varTree: varDir }), /no snapshot session id/);
});

test('forkCodexHome copies the home with a new login link and rewritten paths', async (t) => {
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  const varDir = folder(t, 'ab-var-');
  mkdirSync(path.join(varDir, 'tree'));
  const thread = forkCodexHome({ snapDir: x.dir, snapTree: x.tree, varDir, varTree: path.join(varDir, 'tree'), realHome: s.realHome });
  assert.equal(thread, 'th-impl');
  const link = path.join(varDir, 'codex-home', 'auth.json');
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(realpathSync(link), path.join(s.realHome, '.codex', 'auth.json'));
  const text = allText(path.join(varDir, 'codex-home', 'sessions'));
  assert.equal(text.includes(realpathSync(x.tree)), false);
  assert.ok(text.includes(path.join(varDir, 'tree')));
});

test('makeFixTree gives a tree at the snapshot result with origin/main, and makeResultCopy works on it', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const made = makeFixTree({ dir: s.dir, ticket: 9001, variant: 'C1', snap: b, run: s.run });
  assert.equal(made.name, 'c1-1');
  assert.equal(git(made.tree, 'rev-parse', 'HEAD'), b.resultCommit);
  assert.ok(git(made.tree, 'rev-parse', 'origin/main'));
  const copy = path.join(s.dir, 'runs', 'c1-1', 'copy');
  makeResultCopy({ dir: s.dir, runName: 'c1-1', resultCommit: b.resultCommit, into: copy, run: s.run });
  assert.ok(existsSync(path.join(copy, 'b.txt')));
});

/** Runs the claude and codex reviews of `snap` and gives them in the runFix() shape. */
const reviewsOf = async (s, snap, engines) => Promise.all(engines.map(async (engine) => {
  const r = await runReview({ ...s.common, snap, engine });
  return { name: r.name, engine, metrics: r.metrics };
}));

test('runFix of a Claude variant forks the session with the merged findings and leaks no hidden test or judge text', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const reviews = await reviewsOf(s, b, ['claude', 'codex']);
  const snapRetest = { files: 1, pass: 0, fail: 1, failures: [{ file: 'src/b.test.mjs', name: 'Ana sees the button', line: 'expected true' }], unjudgedFiles: [] };
  const res = await runFix({ ...s.common, variant: 'C3', snap: b, reviews, snapRetest });
  assert.equal(res.status, 'done', JSON.stringify(res.metrics?.notes));
  assert.equal(res.name, 'c3-1');
  const call = s.vbin.calls().find((c) => c.kind === 'fix');
  const i = call.args.indexOf('--resume');
  assert.equal(call.args[i + 1], 's-1');
  assert.ok(call.args.includes('--fork-session'));
  assert.equal(call.cwd, realpathSync(path.join(s.dir, 'runs', 'c3-1', 'tree')));
  // deny rules: Edit and Write of the other runs and the stage folders, never of the own c3 run
  const root = realpathSync(s.dir);
  for (const f of ['runs/a-*', 'runs/b-*', 'runs/x-*', 'runs/c1-*', 'runs/c2-*', 'runs/c4-*', 'reviews', 'rechecks']) {
    for (const tool of ['Edit', 'Write']) assert.ok(call.args.includes(`${tool}(/${path.join(root, f)}/**)`), `${tool} ${f}`);
  }
  assert.equal(call.args.some((a) => /runs\/c3-/.test(a)), false, 'no deny rule for the own run');
  // the claude and codex findings on src/a.mjs (lines 1 and 3) merge into one
  assert.equal(res.metrics.merged.length, 3);
  assert.deepEqual(res.metrics.merged[0].by, ['claude', 'codex']);
  assert.match(call.prompt, /F1 \[high, bug\] src\/a\.mjs:1 \(found by claude and codex\)/);
  assert.match(call.prompt, /- failed: src\/b\.test\.mjs: Ana sees the button/);
  assert.equal(readFileSync(path.join(s.dir, 'runs', 'c3-1', 'answer.md'), 'utf8'), 'F1 fixed. F2 is not valid: the input is never empty.');
  const m = metricsOf(s.dir, 'runs/c3-1');
  assert.equal(m.stage, 'fix');
  assert.equal(m.variant, 'C3');
  assert.deepEqual(m.reviews, ['reviews/b-1-claude', 'reviews/b-1-codex']);
  assert.equal(m.fixDiff.files, 1);
  assert.ok(m.claude.total > 0);
  // isolation: no prompt and no review folder holds a hidden test path or the judge text
  const prompts = s.vbin.calls().map((c) => c.prompt).join('\n');
  const folders = allText(path.join(s.dir, 'reviews'));
  for (const hidden of [...Object.keys(VARIANT_HIDDEN), JUDGE_NEEDLE]) {
    assert.equal(prompts.includes(hidden), false, hidden);
    assert.equal(folders.includes(hidden), false, hidden);
  }
  // the snapshot tree did not change
  assert.equal(git(b.tree, 'status', '--porcelain', '--untracked-files=all'), '');
});

test('runFix of a Codex variant resumes the thread with the workspace-write sandbox and counts only the new tokens', async (t) => {
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  const snapRetest = await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run });
  const reviews = await reviewsOf(s, x, ['claude']);
  const res = await runFix({ ...s.common, variant: 'C2', snap: x, reviews, snapRetest });
  assert.equal(res.status, 'done', JSON.stringify(res.metrics?.notes));
  const call = s.vbin.calls().find((c) => c.engine === 'codex' && c.kind === 'fix');
  assert.deepEqual(call.args.slice(0, 3), ['exec', 'resume', 'th-impl']);
  assert.ok(call.args.includes('sandbox_mode="workspace-write"'));
  assert.equal(call.CODEX_HOME, path.join(s.dir, 'runs', 'c2-1', 'codex-home'));
  assert.match(call.prompt, /- failed: src\/c\.test\.mjs: c is 2/);
  assert.equal(res.metrics.codex.total, 300);
  assert.equal(res.metrics.retest.files, 1);
});

test('runFix: a fixer that edits or commits in the snapshot tree fails the variant', async (t) => {
  for (const mode of ['editSnapshot', 'commitSnapshot']) {
    const s = await fakeVariantSandbox(t);
    const b = snapshotOf(s.dir, 'claude', s.run);
    s.vbin.set({ claude: { fix: { [mode]: b.tree } } });
    const reviews = await reviewsOf(s, b, ['codex']);
    const res = await runFix({ ...s.common, variant: 'C1', snap: b, reviews });
    assert.equal(res.status, 'failed: changed the snapshot tree', mode);
    assert.equal(metricsOf(s.dir, 'runs/c1-1').status, 'failed: changed the snapshot tree');
  }
});

test('runFix: a quota stop stays a stop (exit 3) also when the snapshot tree changed', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const reviews = await reviewsOf(s, b, ['codex']);
  // a state of before that no longer matches: the snapshot check fails
  const before = { ...snapshotState(b, s.run), porcelain: '?? x.txt' };
  const res = await runFix({ ...s.common, variant: 'C1', snap: b, reviews, before, quota: async () => ({ go: false, reason: 'Claude at 95%' }) });
  assert.equal(res.status, 'stopped: quota');
  assert.equal(res.exitCode, 3);
  assert.equal(metricsOf(s.dir, 'runs/c1-1').status, 'stopped: quota');
});

test('runFix: a failed Codex resume gives failed: resume and starts no second session', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { fix: { fail: true } } } });
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  const reviews = await reviewsOf(s, x, ['claude']);
  const res = await runFix({ ...s.common, variant: 'C2', snap: x, reviews });
  assert.equal(res.status, 'failed: resume');
  assert.equal(s.vbin.calls().filter((c) => c.kind === 'fix').length, 1);
  assert.equal(s.vbin.calls().filter((c) => c.kind === 'impl').length, 1);
});

test('runFix: a failed Claude resume (exit 1, no result line or an is_error result) gives failed: resume and starts no second session', async (t) => {
  for (const mode of ['fail', 'noresult', 'isError']) {
    const s = await fakeVariantSandbox(t);
    const b = snapshotOf(s.dir, 'claude', s.run);
    const reviews = await reviewsOf(s, b, ['codex']);
    s.vbin.set({ claude: { fix: { [mode]: true } } });
    const res = await runFix({ ...s.common, variant: 'C1', snap: b, reviews });
    assert.equal(res.status, 'failed: resume', mode);
    assert.equal(metricsOf(s.dir, 'runs/c1-1').status, 'failed: resume', mode);
    assert.equal(s.vbin.calls().filter((c) => c.kind === 'fix').length, 1, mode);
  }
});

test('runFix: a fixer that writes core.fsmonitor does not run it in the result commit', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const marker = path.join(folder(t, 'ab-mark-'), 'ran');
  s.vbin.set({ claude: { fix: { fsmonitor: marker } } });
  const reviews = await reviewsOf(s, b, ['codex']);
  const res = await runFix({ ...s.common, variant: 'C1', snap: b, reviews });
  assert.equal(res.status, 'done', JSON.stringify(res.metrics?.notes));
  assert.equal(existsSync(marker), false);
  assert.equal(readFileSync(path.join(s.dir, 'runs', 'c1-1', 'tree', '.git', 'config'), 'utf8').includes('fsmonitor'), false);
});

test('runFix: a failed result commit fails the fix, and the next fix run is new, not a reuse', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  const reviews = await reviewsOf(s, b, ['codex']);
  const fixTree = path.join('runs', 'c1-1', 'tree');
  const run = (cmd, a, o) => (cmd === 'git' && a.includes('commit') && a.some((x) => String(x).endsWith(fixTree))
    ? { status: 1, stderr: 'Ana disk full' } : s.run(cmd, a, o));
  const res = await runFix({ ...s.common, variant: 'C1', snap: b, reviews, run });
  assert.equal(res.status, 'failed: result commit');
  assert.equal(res.exitCode, 1);
  assert.equal(metricsOf(s.dir, 'runs/c1-1').status, 'failed: result commit');
  const again = await runFix({ ...s.common, variant: 'C1', snap: b, reviews });
  assert.equal(again.reused, false);
  assert.equal(again.name, 'c1-2');
  assert.equal(again.status, 'done');
});

// ---- rechecks ----

test('runRecheck marks valid and fixed, fails on a missing id, and a new fix run gets its own folder', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { recheck: { status: { F2: 'rejected-ok' }, commands: ["/bin/zsh -lc 'cat ../fix.patch'"] } } } });
  const b = snapshotOf(s.dir, 'claude', s.run);
  const reviews = await reviewsOf(s, b, ['codex']);
  const fix = await runFix({ ...s.common, variant: 'C1', snap: b, reviews });
  const rc = await runRecheck({ ...s.common, fixRun: fix.name, engine: 'codex', snap: b });
  assert.equal(rc.status, 'done', JSON.stringify(rc.metrics.notes));
  assert.equal(rc.name, 'rechecks/c1-1-codex');
  assert.deepEqual(rc.metrics.leak, { suspect: false, lines: [] });
  assert.deepEqual(metricsOf(s.dir, rc.name).leak, { suspect: false, lines: [] });
  const stage = path.join(s.dir, 'rechecks', 'c1-1-codex');
  assert.deepEqual(readJson(path.join(stage, 'findings.json')).map((f) => f.id), ['F1', 'F2']);
  assert.match(readFileSync(path.join(stage, 'fixer-notes.md'), 'utf8'), /F2 is not valid/);
  assert.match(readFileSync(path.join(stage, 'fix.patch'), 'utf8'), /fixed by claude/);
  const r = recheckResult(fix.metrics.merged, [{ engine: 'codex', metrics: rc.metrics }]);
  assert.deepEqual([r.F1.valid, r.F1.fixed, r.F2.valid, r.F2.fixed], [true, true, false, false]);
  // a reused recheck
  assert.equal((await runRecheck({ ...s.common, fixRun: fix.name, engine: 'codex', snap: b })).reused, true);
  // a missing id fails
  s.vbin.set({ codex: { recheck: { miss: true } } });
  const fix2 = await runFix({ ...s.common, variant: 'C1', snap: b, reviews: reviews.map((x) => ({ ...x, name: `${x.name}-other` })) });
  assert.equal(fix2.name, 'c1-2');
  const bad = await runRecheck({ ...s.common, fixRun: fix2.name, engine: 'codex', snap: b });
  assert.equal(bad.name, 'rechecks/c1-2-codex');
  assert.match(bad.status, /^failed: bad answer \(.*F1/);
  assert.ok(existsSync(path.join(s.dir, 'rechecks', 'c1-1-codex', 'metrics.json')));
});

// ---- the chain ----

test('runVariants runs 1 Codex impl, 4 reviews, 4 fixes and 6 rechecks, and a second call runs none', async (t) => {
  const s = await fakeVariantSandbox(t);
  const lines = [];
  const res = await runVariants({ ...s.common, log: (l) => lines.push(l) });
  assert.equal(res.exitCode, 0, lines.join('\n'));
  const calls = s.vbin.calls();
  const count = (kind) => calls.filter((c) => c.kind === kind).length;
  assert.deepEqual([count('impl'), count('review'), count('fix'), count('recheck')], [1, 4, 4, 6]);
  for (const v of ['c1-1', 'c2-1', 'c3-1', 'c4-1']) {
    const m = metricsOf(s.dir, `runs/${v}`);
    assert.equal(m.status, 'done', v);
    assert.ok(m.recheck && Object.keys(m.recheck).length, v);
  }
  assert.ok(lines.some((l) => /^C3 \(c3-1\): \d+ of \d+ findings fixed/.test(l)), lines.join('\n'));
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  const again = await runVariants({ ...s.common });
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.equal(s.vbin.calls().length, calls.length);
  assert.ok(again.lines.some((l) => l === 'x-1: impl done, reused'));
});

test('runVariants runs the fix retests only after every parallel fix session ended', async (t) => {
  const s = await fakeVariantSandbox(t);
  const seen = [];
  const hidden = (a) => {
    const own = path.relative(path.join(s.dir, 'runs'), a.copy).split(path.sep)[0];
    if (/^c\d-\d+$/.test(own)) seen.push({ own, done: ['c2-1', 'c4-1'].filter((r) => existsSync(path.join(s.dir, 'runs', r, 'metrics.json'))) });
    return runHidden(a);
  };
  const res = await runVariants({ ...s.common, only: ['C2', 'C4'], deps: { ...s.common.deps, runHidden: hidden } });
  assert.equal(res.exitCode, 0, res.lines.join('\n'));
  assert.deepEqual(seen.map((x) => x.own).sort(), ['c2-1', 'c4-1']);
  for (const x of seen) assert.deepEqual(x.done, ['c2-1', 'c4-1'], `${x.own} retest ran before both fix sessions ended`);
  for (const v of ['c2-1', 'c4-1']) assert.equal(metricsOf(s.dir, `runs/${v}`).retest.files, 1, v);
});

test('runVariants fails both sibling fixes when their snapshot changes after one fix finishes', async (t) => {
  const s = await fakeVariantSandbox(t);
  const snapshot = path.join(s.dir, 'runs', 'b-1', 'tree');
  let firstDone = null;
  // Change the shared tree when the second fix checks it, after the first fix has saved a done result.
  const run = (cmd, args, opts) => {
    if (!firstDone && cmd === 'git' && args.includes(snapshot) && args.includes('--porcelain')) {
      firstDone = ['c1-1', 'c3-1'].find((name) => {
        const file = path.join(s.dir, 'runs', name, 'metrics.json');
        return existsSync(file) && readJson(file).status === 'done';
      }) ?? null;
      if (firstDone) writeFileSync(path.join(snapshot, 'late-change.txt'), 'changed by a fixer\n');
    }
    return s.run(cmd, args, opts);
  };
  const result = await runVariants({ ...s.common, only: ['C1', 'C3'], deps: { ...s.common.deps, run } });
  assert.ok(firstDone, 'one fix finished before the snapshot changed');
  assert.equal(result.exitCode, 1, result.lines.join('\n'));
  for (const name of ['c1-1', 'c3-1']) {
    assert.equal(metricsOf(s.dir, `runs/${name}`).status, 'failed: changed the snapshot tree', name);
  }
  assert.equal(s.vbin.calls().filter((c) => c.kind === 'recheck').length, 0);
});

test('runVariants --only C1 runs only the Codex review of b-1, the c1 fix and its recheck', async (t) => {
  const s = await fakeVariantSandbox(t);
  const res = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(res.exitCode, 0, res.lines.join('\n'));
  const calls = s.vbin.calls();
  assert.deepEqual(calls.map((c) => `${c.engine}:${c.kind}`), ['codex:review', 'claude:fix', 'codex:recheck']);
  assert.deepEqual(readdirSync(path.join(s.dir, 'reviews')), ['b-1-codex']);
  assert.equal(existsSync(path.join(s.dir, 'runs', 'x-1')), false);
  await assert.rejects(runVariants({ ...s.common, only: ['C9'] }), /unknown variant C9/);
});

test('runVariants: a quota stop in the review stage gives exit 3 and frees the lock', async (t) => {
  const s = await fakeVariantSandbox(t);
  let n = 0;
  const quota = async () => (++n === 1 ? { go: true } : { go: false, reason: 'Claude at 95%' });
  const res = await runVariants({ ...s.common, only: ['C1'], quota });
  assert.equal(res.exitCode, 3, res.lines.join('\n'));
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  assert.equal(s.vbin.calls().length, 0);
});

test('runVariants refuses when the judge v3 tests exist, starts no session and frees the lock', async (t) => {
  const s = await fakeVariantSandbox(t);
  mkdirSync(path.join(s.dir, 'judge', 'v3', 'codex', 'tests'), { recursive: true });
  await assert.rejects(runVariants({ ...s.common, only: ['C1'] }),
    (e) => e.refused === true && e.message === 'judge v3 tests exist: the implementers must run before judge3');
  assert.equal(s.vbin.calls().length, 0);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  assert.equal(existsSync(path.join(s.dir, 'reviews')), false);
  // the check runs under the lock: with a live judge3 lock the busy lock answers first, and the lock stays
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'judge3' });
  writeFileSync(path.join(s.dir, '.lock'), lock);
  await assert.rejects(runVariants({ ...s.common, only: ['C1'] }), (e) => e.refused === true && /sandbox busy: judge3/.test(e.message));
  assert.equal(readFileSync(path.join(s.dir, '.lock'), 'utf8'), lock);
});

test('runVariants fails on the lock of a judge3 call and starts nothing', async (t) => {
  const s = await fakeVariantSandbox(t);
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'judge3' });
  writeFileSync(path.join(s.dir, '.lock'), lock);
  await assert.rejects(runVariants({ ...s.common, only: ['C1'] }), (e) => e.refused === true && /sandbox busy: judge3/.test(e.message));
  assert.equal(s.vbin.calls().length, 0);
  assert.equal(readFileSync(path.join(s.dir, '.lock'), 'utf8'), lock);
});

test('runVariants: a failed review becomes .try-1 and runs again on the next call', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { review: { bad: true } } } });
  const res = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(res.exitCode, 1);
  assert.ok(res.lines.some((l) => /^C1: not done \(reviews\/b-1-codex failed: bad answer\)/.test(l)), res.lines.join('\n'));
  s.vbin.set({});
  const again = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.equal(metricsOf(s.dir, 'reviews/b-1-codex.try-1').status, 'failed: bad answer');
  assert.equal(metricsOf(s.dir, 'reviews/b-1-codex').status, 'done');
});

test('runVariants: a changed login link in a review stops the chain and tells the owner to check the login', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { review: { replaceAuth: true } } } });
  const res = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(res.exitCode, 1, res.lines.join('\n'));
  assert.ok(res.lines.includes('chain stopped: reviews/b-1-codex failed: codex login changed in reviews/b-1-codex'), res.lines.join('\n'));
  assert.ok(res.lines.includes(LOGIN_HINT), res.lines.join('\n'));
  assert.deepEqual(s.vbin.calls().map((c) => c.kind), ['review'], 'no fix starts after a changed login link');
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('runVariants: a snapshot retest that throws blocks the variants of that snapshot, and the next call retries it', async (t) => {
  const s = await fakeVariantSandbox(t);
  // the retest lists the changed files with git diff --name-only in the snapshot tree: that call fails once
  const tree = path.join('runs', 'b-1', 'tree');
  const run = (cmd, a, o) => (cmd === 'git' && a.includes('--name-only') && a.some((x) => String(x).endsWith(tree))
    ? { status: 1, stderr: 'Ana git down' } : s.run(cmd, a, o));
  const res = await runVariants({ ...s.common, only: ['C1'], run, deps: { ...s.common.deps, run } });
  assert.equal(res.exitCode, 1, res.lines.join('\n'));
  assert.ok(res.lines.includes('C1: not done (b-1 retest failed)'), res.lines.join('\n'));
  assert.equal(s.vbin.calls().length, 0, 'no review and no fix without the retest result');
  const again = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.ok(metricsOf(s.dir, 'runs/c1-1').status === 'done');
});

test('runVariants: a fix retest that throws blocks the variant, and the next call retests the same fix before the recheck', async (t) => {
  const s = await fakeVariantSandbox(t);
  // the fix retest lists the changed files with git diff --name-only in the fix tree: that call fails once
  const tree = path.join('runs', 'c1-1', 'tree');
  const run = (cmd, a, o) => (cmd === 'git' && a.includes('--name-only') && a.some((x) => String(x).endsWith(tree))
    ? { status: 1, stderr: 'Ana git down' } : s.run(cmd, a, o));
  const res = await runVariants({ ...s.common, only: ['C1'], run, deps: { ...s.common.deps, run } });
  assert.equal(res.exitCode, 1, res.lines.join('\n'));
  assert.ok(res.lines.includes('C1: not done (c1-1 retest failed)'), res.lines.join('\n'));
  assert.equal(metricsOf(s.dir, 'runs/c1-1').retest, null);
  assert.deepEqual(s.vbin.calls().map((c) => c.kind), ['review', 'fix'], 'no recheck without the fix retest');
  const again = await runVariants({ ...s.common, only: ['C1'] });
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.equal(existsSync(path.join(s.dir, 'runs', 'c1-2')), false, 'the same fix is reused');
  assert.ok(metricsOf(s.dir, 'runs/c1-1').retest, 'the retest ran on the next call');
  assert.deepEqual(s.vbin.calls().map((c) => c.kind), ['review', 'fix', 'recheck']);
});

test('runVariants: a review that throws in its setup fails only its variants, and the sibling review ends before the lock is free', async (t) => {
  const s = await fakeVariantSandbox(t);
  // the first review (b-1-codex) writes its change.patch, the second (b-1-claude) throws in that setup step before its session starts
  let n = 0;
  const run = (cmd, args, opts) => {
    if (cmd === 'git' && args.includes('diff') && args.includes('.') && args.some((a) => a.startsWith(':!'))) {
      n += 1;
      if (n === 2) throw new Error('Ana worktree list down');
    }
    return s.run(cmd, args, opts);
  };
  const res = await runVariants({ ...s.common, run, deps: { ...s.common.deps, run }, only: ['C1', 'C3'] });
  assert.equal(res.exitCode, 1, res.lines.join('\n'));
  assert.ok(res.lines.includes('reviews/b-1-claude: review failed: setup Ana worktree list down'), res.lines.join('\n'));
  assert.ok(res.lines.includes('C3: not done (reviews/b-1-claude failed: setup Ana worktree list down)'), res.lines.join('\n'));
  assert.ok(res.lines.some((l) => l.startsWith('C1 (c1-1): ')), res.lines.join('\n'));
  assert.equal(metricsOf(s.dir, 'reviews/b-1-codex').status, 'done');
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('runVariants marks a variant leak suspected when a stage it uses reads the judge folder', async (t) => {
  const s = await fakeVariantSandbox(t, { control: { codex: { review: { commands: ['cat ../../judge/review-b-1.json'] } } } });
  const res = await runVariants({ ...s.common, only: ['C1'] });
  assert.ok(res.lines.some((l) => l.startsWith('C1 (c1-1)') && l.endsWith('leak suspected')), res.lines.join('\n'));
});

test('a recheck of a fix that is not done throws', async (t) => {
  const s = await fakeVariantSandbox(t);
  const b = snapshotOf(s.dir, 'claude', s.run);
  mkdirSync(path.join(s.dir, 'runs', 'c1-1'), { recursive: true });
  writeFileSync(path.join(s.dir, 'runs', 'c1-1', 'metrics.json'), JSON.stringify({ status: 'failed: resume' }));
  await assert.rejects(runRecheck({ ...s.common, fixRun: 'c1-1', engine: 'codex', snap: b }), /c1-1 is not done/);
  assert.ok(statSync(s.dir).isDirectory());
});

// ---- a target ticket (fake api target, fake pnpm, fake check-slot in Jest marks mode) ----

const SPEC = ['// ab-fake passed Ana adds', '// ab-fake failed Ana pays :: Error: expect(received).toBe(expected)', ''].join('\n');

test('runVariants of a target: the setup runs in x-1 and in each fix tree before the session, and its files stay out of the fix diff', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true, control: { claude: { fix: { files: { 'src/gen.txt': 'made by the session\n' } } } } });
  const res = await runVariants({ ...s.common, env: { ...s.env, FAKE_PNPM_DEBUG: '1' }, only: ['C3', 'C4'] });
  assert.equal(res.exitCode, 0, res.lines.join('\n'));
  const calls = s.vbin.calls();
  assert.equal(calls.find((c) => c.kind === 'impl').nodeOk, true, 'the setup ran before codex started');
  assert.equal(metricsOf(s.dir, 'runs/x-1').setup.ok, true);
  assert.match(readFileSync(path.join(s.dir, 'runs', 'x-1', 'tree', 'node_modules', '.ok'), 'utf8'), /^HOME=.*\/runs\/x-1\/setup-home$/m);
  // the strip commit of x-1 holds the setup files, so the x-1 diff (strip commit to result commit) has none of them
  const x1 = metricsOf(s.dir, 'runs/x-1');
  const xTree = path.join(s.dir, 'runs', 'x-1', 'tree');
  const xDiff = git(xTree, 'diff', '--name-only', `${x1.resultCommit}~1`, x1.resultCommit).split('\n');
  assert.ok(!xDiff.includes('pnpm-debug.txt'), xDiff.join(', '));
  assert.ok(git(xTree, 'ls-tree', '--name-only', `${x1.resultCommit}~1`).split('\n').includes('pnpm-debug.txt'), 'the strip commit has the setup file');
  assert.deepEqual(calls.filter((c) => c.kind === 'fix').map((c) => `${c.engine}:${c.nodeOk}`).sort(), ['claude:true', 'codex:true']);
  const c3 = path.join(s.dir, 'runs', 'c3-1', 'tree');
  const exclude = readFileSync(path.join(c3, '.git', 'info', 'exclude'), 'utf8').split('\n');
  assert.ok(exclude.includes('/pnpm-debug.txt') && exclude.includes('/gen.txt'), exclude.join('\n'));
  const m3 = metricsOf(s.dir, 'runs/c3-1');
  assert.equal(m3.setup.ok, true);
  assert.ok(m3.notes.includes('setup files excluded: 2'), JSON.stringify(m3.notes));
  const b = snapshotOf(s.dir, 'claude', s.run);
  const diff = git(c3, 'diff', '--name-only', b.resultCommit, m3.resultCommit).split('\n');
  assert.ok(diff.includes('src/gen.txt') && diff.includes('src/a.mjs'), diff.join(', '));
  assert.ok(!diff.includes('pnpm-debug.txt') && !diff.includes('gen.txt'), diff.join(', '));
  assert.equal(metricsOf(s.dir, 'runs/c4-1').status, 'done');
});

test('excludeLine escapes the special characters of a name, and git then ignores exactly that file', async (t) => {
  assert.equal(excludeLine('plain.txt'), '/plain.txt');
  assert.equal(excludeLine('a*b#.txt'), '/a\\*b\\#.txt');
  assert.equal(excludeLine('sub/[x]?!\\y'), '/sub/\\[x]\\?\\!\\\\y');
  // a real tree: the setup file `a*b#.txt` goes out of the diff, and its look-alike `aXb#.txt` stays
  const s = await fakeVariantSandbox(t);
  const tree = path.join(s.dir, 'exclude-tree');
  mkdirSync(tree);
  git(tree, 'init', '-q');
  writeFileSync(path.join(tree, 'a*b#.txt'), 'made by a setup\n');
  assert.equal(excludeUntracked(tree, s.run), 1);
  assert.ok(readFileSync(path.join(tree, '.git', 'info', 'exclude'), 'utf8').split('\n').includes('/a\\*b\\#.txt'));
  writeFileSync(path.join(tree, 'aXb#.txt'), 'made by the session\n');
  assert.deepEqual(git(tree, 'ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean), ['aXb#.txt']);
});

test('runVariants of a target: a failed fix tree setup fails that fix with no session, and a failed x-1 setup starts no codex', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true });
  const res = await runVariants({ ...s.common, env: { ...s.env, FAKE_PNPM_FAIL_AT: '*/runs/c3-*/tree' }, only: ['C3', 'C4'] });
  assert.equal(res.exitCode, 1, res.lines.join('\n'));
  assert.match(metricsOf(s.dir, 'runs/c3-1').status, /^failed: target setup pnpm install --frozen-lockfile exit 1$/);
  assert.deepEqual(s.vbin.calls().filter((c) => c.kind === 'fix').map((c) => c.engine), ['codex'], 'no claude fix started');
  assert.equal(metricsOf(s.dir, 'runs/c4-1').status, 'done');

  const x = await fakeVariantSandbox(t, { target: true });
  const xr = await runVariants({ ...x.common, env: { ...x.env, FAKE_PNPM_FAIL_AT: '*/runs/x-1/tree' }, only: ['C4'] });
  assert.equal(xr.exitCode, 1, xr.lines.join('\n'));
  assert.match(metricsOf(x.dir, 'runs/x-1').status, /^failed: target setup pnpm install --frozen-lockfile exit 1$/);
  assert.equal(metricsOf(x.dir, 'runs/x-1').setup.ok, false);
  assert.deepEqual(x.vbin.calls(), [], 'no codex started');
});

test('runVariants of a target: a retest setup stopped by a signal ends the chain with exit 143, and a fix retest error with no signal stays a note', async (t) => {
  const control = { codex: { impl: { files: { 'src/x.spec.ts': SPEC } } } };
  const s = await fakeVariantSandbox(t, { target: true, control });
  const stopped = async () => ({ ok: false, signal: 'SIGTERM', cmd: 'pnpm install --frozen-lockfile', code: null, sec: 0 });
  const res = await runVariants({ ...s.common, only: ['C4'], deps: { ...s.common.deps, prepareTargetCopy: stopped } });
  assert.equal(res.exitCode, 143, res.lines.join('\n'));
  assert.ok(res.lines.includes('chain stopped: x-1 retest stopped: signal'), res.lines.join('\n'));
  assert.ok(!res.lines.some((l) => l.includes('retest failed')), res.lines.join('\n'));

  const f = await fakeVariantSandbox(t, { target: true, control });
  let n = 0;
  const once = async (a) => (++n === 1 ? prepareTargetCopy(a) : { ok: false, signal: null, cmd: 'pnpm install --frozen-lockfile', code: 1, sec: 0 });
  const fr = await runVariants({ ...f.common, only: ['C4'], deps: { ...f.common.deps, prepareTargetCopy: once } });
  assert.notEqual(fr.exitCode, 143, fr.lines.join('\n'));
  assert.ok(fr.lines.includes('C4: not done (c4-1 retest failed)'), fr.lines.join('\n'));
  assert.ok(metricsOf(f.dir, 'runs/c4-1').notes.includes('retest: retest setup failed: pnpm install --frozen-lockfile'), JSON.stringify(metricsOf(f.dir, 'runs/c4-1').notes));

  // the fix retest setup stopped by a signal also ends the chain, with the name of the fix run
  const g = await fakeVariantSandbox(t, { target: true, control });
  let k = 0;
  const fixStopped = async (a) => (++k === 1 ? prepareTargetCopy(a) : stopped());
  const gr = await runVariants({ ...g.common, only: ['C4'], deps: { ...g.common.deps, prepareTargetCopy: fixStopped } });
  assert.equal(gr.exitCode, 143, gr.lines.join('\n'));
  assert.ok(gr.lines.includes('chain stopped: c4-1 retest stopped: signal'), gr.lines.join('\n'));
});

test('the retest of a target runs the changed spec files by the judge rule, on a copy with the target setup and the base bootstrap', async (t) => {
  const files = { 'src/a.spec.ts': SPEC, 'src/a.ts': 'export const a = 2;\n', 'test/helpers/db.ts': 'export const db = 1;\n',
    '.claude/bootstrap.json': JSON.stringify({ stack: { commands: { testScoped: 'always-pass' } } }) };
  const s = await fakeVariantSandbox(t, { target: true, control: { codex: { impl: { files } } } });
  const target = targetOf(s.root, 'api');
  const impl = await runCodexImpl({ ...s.common, target });
  assert.equal(impl.status, 'done', JSON.stringify(impl.metrics?.notes));
  const x = snapshotOf(s.dir, 'codex', s.run);
  const r = await snapshotRetest({ dir: s.dir, snap: x, repo: s.r.repo, env: s.env, run: s.run, target });
  assert.deepEqual({ files: r.files, support: r.support, pass: r.pass, fail: r.fail, unjudged: r.unjudged }, { files: 1, support: 1, pass: 1, fail: 1, unjudged: 0 });
  assert.deepEqual(r.failures.map((it) => `${it.file} ${it.name}`), ['src/a.spec.ts Ana pays']);
  assert.deepEqual(s.hiddenCalls, ['src/a.spec.ts'], 'src/a.ts and src/c.test.mjs do not run');
  const copy = path.join(x.dir, 'retest-copy');
  assert.equal(readFileSync(path.join(copy, '.claude', 'bootstrap.json'), 'utf8'), FAKE_BOOTSTRAP);
  assert.match(readFileSync(path.join(copy, 'node_modules', '.ok'), 'utf8'), /^HOME=.*\/runs\/x-1\/setup-home$/m);
});

test('runVariants of a target: every Claude stage denies the target deny path, a Codex read of it is a leak, and every session has the target node first in PATH', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true });
  s.vbin.set({ codex: { review: { commands: [`cat ${s.deny}/notes.txt`] } } });
  const res = await runVariants({ ...s.common, only: ['C3'] });
  assert.ok(res.lines.some((l) => l.startsWith('C3 (c3-1)') && l.endsWith('leak suspected')), res.lines.join('\n'));
  const calls = s.vbin.calls();
  const claude = calls.filter((c) => c.engine === 'claude');
  assert.deepEqual(claude.map((c) => c.kind).sort(), ['fix', 'recheck', 'review']);
  const rule = `Read(/${s.deny}/**)`;
  for (const c of claude) assert.ok(c.args.some((a) => a.includes(rule)), `${c.kind}: ${c.args.join(' ')}`);
  for (const c of calls) assert.ok(String(c.PATH).startsWith(`${s.node}${path.delimiter}`), `${c.engine} ${c.kind}: ${c.PATH}`);

  // the Codex implementation session (x-1) of C4 runs with the target env too, and its read of the deny path is a leak
  const x = await fakeVariantSandbox(t, { target: true });
  x.vbin.set({ codex: { impl: { commands: [`cat ${x.deny}/notes.txt`] } } });
  await runVariants({ ...x.common, only: ['C4'] });
  const impl = x.vbin.calls().filter((c) => c.kind === 'impl');
  assert.equal(impl.length, 1, JSON.stringify(x.vbin.calls().map((c) => c.kind)));
  assert.ok(String(impl[0].PATH).startsWith(`${x.node}${path.delimiter}`), `impl: ${impl[0].PATH}`);
  assert.equal(metricsOf(x.dir, 'runs/x-1').leak.suspect, true, JSON.stringify(metricsOf(x.dir, 'runs/x-1').leak));
});

// ---- the hard rules, the Codex tokens of a resumed thread, the Codex state of a fork and the script checks ----

test('withRules adds one rules paragraph before the answer line, and keeps the prompt as it is with no rule', () => {
  assert.equal(withRules(REVIEW_PROMPT, []), REVIEW_PROMPT);
  assert.equal(withRules(RECHECK_PROMPT), RECHECK_PROMPT);
  const text = withRules(REVIEW_PROMPT, ['Every query is scoped to the tenant of Ana.', 'An error uses a coded exception.']);
  assert.ok(text.startsWith(REVIEW_PROMPT.slice(0, -'Answer only with JSON in the given schema.\n'.length)));
  assert.ok(text.endsWith(['The project has these hard rules; a change that breaks one is a finding (kind bug):',
    '- Every query is scoped to the tenant of Ana.', '- An error uses a coded exception.', 'Answer only with JSON in the given schema.', ''].join('\n')));
  assert.match(withRules(RECHECK_PROMPT, ['R']), /Do not\nlist style notes\.\nThe project has these hard rules; a change that breaks one is a finding \(kind bug\):\n- R\nAnswer only/);
});

test('codexMeasure subtracts the snapshot total from the turn.completed total of a resumed thread, and measures nothing without it', (t) => {
  const codexHome = folder(t, 'ab-chome-');
  // the numbers of a real fix: the resumed thread reports the whole thread (snapshot 2015359 plus the fix)
  const jsonlText = [{ type: 'thread.started', thread_id: 'th-ana' }, { type: 'turn.completed', usage: { input_tokens: 4944684, cached_input_tokens: 4844599, output_tokens: 22975 } }]
    .map((o) => JSON.stringify(o)).join('\n');
  const notes = [];
  assert.equal(codexMeasure({ codexHome, startMs: 0, jsonlText, notes, resumed: true, baseTotal: 2015359 }).usage.total, 2952300);
  assert.deepEqual(notes, ['codex tokens from turn.completed 4967659 minus the snapshot total 2015359 (no rollout token_count)']);
  const unknown = [];
  const u = codexMeasure({ codexHome, startMs: 0, jsonlText, notes: unknown, resumed: true, baseTotal: null });
  assert.deepEqual([u.usage.total, u.usage.unmeasured, u.turn], [null, 1, true]);
  assert.deepEqual(unknown, ['codex turn.completed 4967659 holds the snapshot session, and the snapshot total is unknown', 'codex tokens not measured']);
  assert.equal(codexMeasure({ codexHome, startMs: 0, jsonlText, notes: [], resumed: true, baseTotal: 5000000 }).usage.total, null, 'a total below the snapshot is not a thread total');
  // a fresh session keeps the turn.completed total
  const fresh = [];
  assert.equal(codexMeasure({ codexHome, startMs: 0, jsonlText, notes: fresh }).usage.total, 4967659);
  assert.deepEqual(fresh, ['codex tokens from turn.completed (no rollout token_count)']);
});

test('runFix of a Codex variant with no new rollout count measures the fix as turn.completed minus the snapshot total', async (t) => {
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  // the snapshot total is 1000 (its rollout); the fake turn.completed of the fix is 100, below it: not a thread total
  s.vbin.set({ codex: { fix: { noRollout: true } } });
  const reviews = await reviewsOf(s, x, ['claude']);
  const res = await runFix({ ...s.common, variant: 'C2', snap: x, reviews, snapRetest: null });
  assert.equal(res.status, 'done', JSON.stringify(res.metrics?.notes));
  assert.equal(res.metrics.codex.total, null);
  assert.ok(res.metrics.notes.includes('codex turn.completed 100 holds the snapshot session, and the snapshot total 1000'), JSON.stringify(res.metrics.notes));
});

test('forkCodexHome points the thread rows of the copied Codex state at the copy and leaves the snapshot state as it was', async (t) => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const s = await fakeVariantSandbox(t);
  await runCodexImpl(s.common);
  const x = snapshotOf(s.dir, 'codex', s.run);
  const home = path.join(x.dir, 'codex-home');
  const rollout = path.join(home, 'sessions', '2026', '12', '18', 'rollout-th-impl.jsonl');
  const db = new DatabaseSync(path.join(home, 'state_5.sqlite'));
  db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT NOT NULL)');
  db.prepare('INSERT INTO threads VALUES (?, ?), (?, ?)').run('th-impl', rollout, 'th-other', '/work/ana/rollout.jsonl');
  db.close();
  // a state database of another shape stays as it is
  const old = new DatabaseSync(path.join(home, 'state_4.sqlite'));
  old.exec('CREATE TABLE notes (text TEXT)');
  old.close();
  const varDir = folder(t, 'ab-var-');
  mkdirSync(path.join(varDir, 'tree'));
  forkCodexHome({ snapDir: x.dir, snapTree: x.tree, varDir, varTree: path.join(varDir, 'tree'), realHome: s.realHome });
  const rows = (file) => {
    const d = new DatabaseSync(file);
    try { return d.prepare('SELECT id, rollout_path FROM threads ORDER BY id').all().map((r) => `${r.id} ${r.rollout_path}`); } finally { d.close(); }
  };
  assert.deepEqual(rows(path.join(varDir, 'codex-home', 'state_5.sqlite')), [
    `th-impl ${path.join(realpathSync(varDir), 'codex-home', 'sessions', '2026', '12', '18', 'rollout-th-impl.jsonl')}`, 'th-other /work/ana/rollout.jsonl']);
  assert.deepEqual(rows(path.join(home, 'state_5.sqlite')), [`th-impl ${rollout}`, 'th-other /work/ana/rollout.jsonl']);
});

test('runVariants of a target with checks and rules: the checks of A, the snapshots and the fixes are kept, the failed ones reach the fix prompt, and the rules reach the reviews', async (t) => {
  const counter = path.join(folder(t, 'ab-count-'), 'runs.txt');
  const lint = `require('fs').appendFileSync(${JSON.stringify(counter)}, process.cwd() + '\\n');`
    + "if (require('fs').existsSync('src/c.mjs')) { console.error('src/c.mjs: error Ana has no c'); process.exit(1); }";
  const checks = [{ label: 'lint', command: [process.execPath, '-e', lint] }, { label: 'migrations', command: ['pnpm', 'migration:check'], paths: ['^src/migrations/'] }];
  const rules = ['Every query is scoped to the tenant of Ana.'];
  const s = await fakeVariantSandbox(t, { target: { checks, rules } });
  const res = await runVariants({ ...s.common, only: ['C3', 'C4'] });
  assert.equal(res.exitCode, 0, res.lines.join('\n'));
  const skipped = { label: 'migrations', exit: null, errors: null, firstLine: null, skipped: 'no changed file matches' };
  const pass = { label: 'lint', exit: 0, errors: 0, firstLine: '' };
  const fail = { label: 'lint', exit: 1, errors: 1, firstLine: 'src/c.mjs: error Ana has no c' };
  const ticket = readJson(path.join(s.dir, 'ticket.json'));
  assert.deepEqual([metricsOf(s.dir, 'runs/a-1').checks, metricsOf(s.dir, 'runs/a-1').checksCommit], [[pass, skipped], ticket.merge]);
  for (const [run, want] of [['b-1', pass], ['x-1', fail], ['c3-1', pass], ['c4-1', fail]]) {
    const m = metricsOf(s.dir, `runs/${run}`);
    assert.deepEqual(m.checks, [want, skipped], run);
    assert.equal(m.checksCommit, m.resultCommit, run);
  }
  assert.ok(res.lines.includes('x-1: checks 0 passed, 1 failed, 1 skipped'), res.lines.join('\n'));
  assert.ok(res.lines.some((l) => /^C4 \(c4-1\): .*, checks 0 passed, 1 failed, 1 skipped, /.test(l)), res.lines.join('\n'));
  // A runs on the control copy of the merge; each other result on its retest copy
  const cwds = readFileSync(counter, 'utf8').split('\n').filter(Boolean);
  assert.equal(cwds.length, 5, cwds.join('\n'));
  assert.ok(cwds.some((c) => c.endsWith('/judge/merge')), cwds.join('\n'));
  for (const run of ['b-1', 'x-1', 'c3-1', 'c4-1']) assert.ok(cwds.some((c) => c.endsWith(`/runs/${run}/retest-copy`)), run);
  const calls = s.vbin.calls();
  const fixOf = (engine) => calls.find((c) => c.kind === 'fix' && c.engine === engine).prompt;
  assert.match(fixOf('codex'), /\nScript checks of your change:\n- failed: lint \(.* -e .*\), exit 1, 1 errors: src\/c\.mjs: error Ana has no c\n$/);
  assert.match(fixOf('claude'), /\nScript checks of your change:\nall passed\n$/);
  for (const c of calls.filter((x) => x.kind === 'review')) assert.equal(c.prompt, withRules(REVIEW_PROMPT, rules), `${c.engine} review`);
  for (const c of calls.filter((x) => x.kind === 'recheck')) assert.equal(c.prompt, withRules(RECHECK_PROMPT, rules), `${c.engine} recheck`);
  // a second call keeps the checks of the same commits
  const again = await runVariants({ ...s.common, only: ['C3', 'C4'] });
  assert.equal(again.exitCode, 0, again.lines.join('\n'));
  assert.equal(readFileSync(counter, 'utf8').split('\n').filter(Boolean).length, 5);
  assert.ok(again.lines.includes('x-1: checks 0 passed, 1 failed, 1 skipped, reused'), again.lines.join('\n'));
});

test('runVariants with no checks and no rules keeps the prompts of claude-config and writes no checks', async (t) => {
  const s = await fakeVariantSandbox(t);
  const res = await runVariants({ ...s.common, only: ['C3'] });
  assert.equal(res.exitCode, 0, res.lines.join('\n'));
  const calls = s.vbin.calls();
  for (const c of calls.filter((x) => x.kind === 'review')) assert.equal(c.prompt, REVIEW_PROMPT);
  for (const c of calls.filter((x) => x.kind === 'recheck')) assert.equal(c.prompt, RECHECK_PROMPT);
  assert.ok(!calls.find((c) => c.kind === 'fix').prompt.includes('Script checks'));
  assert.equal('checks' in metricsOf(s.dir, 'runs/c3-1'), false);
  assert.equal('checks' in metricsOf(s.dir, 'runs/b-1'), false);
});

test('fixPrompt adds the script checks part only when the snapshot has checks', () => {
  const retest = { files: 0 };
  const plain = fixPrompt({ tree: '/work/ana/tree', merged: [], retest });
  assert.equal(fixPrompt({ tree: '/work/ana/tree', merged: [], retest, checks: null }), plain);
  assert.ok(!plain.includes('Script checks'));
  const checks = [{ label: 'build', exit: 2, errors: 4, firstLine: 'src/a.ts(1,1): error TS2304' }, { label: 'lint', exit: 0, errors: 0, firstLine: '' },
    { label: 'db', exit: null, errors: null, firstLine: null, notRun: 'needs node db-up.mjs: exit 1' }];
  const text = fixPrompt({ tree: '/work/ana/tree', merged: [], retest, checks, targetChecks: [{ label: 'build', command: ['pnpm', 'build'] }] });
  assert.ok(text.endsWith('\nScript checks of your change:\n- failed: build (pnpm build), exit 2, 4 errors: src/a.ts(1,1): error TS2304\n'), text);
});
