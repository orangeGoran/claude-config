import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectPlansRoutes } from '../routes/project-plans.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'plans-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const api = projectPlansRoutes({ loadJson: (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } } });
const proj = { name: 'example', root: dir, plansDir: path.join(dir, 'plans'), doneDir: path.join(dir, 'done'),
  validDir: path.join(dir, 'valid'), autoRunsDir: path.join(dir, 'runs'), metaFile: path.join(dir, 'state/meta.json'),
  summaryFile: path.join(dir, 'state/summaries.json'), summaryStyleFile: path.join(dir, 'state/styles.json') };

test('plan headings, branches and absent values', () => {
  assert.deepEqual(api.routes, []);
  const text = '# Plan: Ana Example\n- **Branch**: `fix/example`\n- **Base**: main\n';
  assert.equal(api.planTitle(text), 'Ana Example');
  assert.equal(api.planBranch(text), 'fix/example');
  assert.equal(api.planBase(text), 'main');
  assert.equal(api.planBase('- **Base**: -bad'), null);
  assert.equal(api.planTitle(''), null);
  assert.equal(api.ownBranch(proj, 'one', { one: 'auto/one' }), null);
  assert.equal(api.ownBranch(proj, 'one', { one: 'fix/one' }), 'fix/one');
});
test('metadata and summaries round trip and missing files default', () => {
  assert.deepEqual(api.loadMeta(proj), {});
  api.saveMeta(proj, { one: { hold: true } });
  api.saveSummaries(proj, { one: 'Ana Example' });
  assert.deepEqual(api.loadMeta(proj), { one: { hold: true } });
  assert.deepEqual(api.loadSummaries(proj), { one: 'Ana Example' });
  assert.deepEqual(api.loadSummaryStyles(proj), {});
  assert.deepEqual(api.planFiles(proj), []);
});
test('report parsing, outcomes and pipeline phase', () => {
  const report = '## Status: TESTED\n- **Outcome**: running\n- **Mode**: verify\n- **Link**: Review | https://example.test/review\n';
  assert.deepEqual(api.parseReport(report), { status: 'TESTED', outcome: 'running', mode: 'verify', lane: null, links: [{ label: 'Review', url: 'https://example.test/review' }] });
  assert.equal(api.outcomeOf('FAILED: error'), 'failed');
  assert.equal(api.outcomeOf('FINISHED'), 'needs-you');
  assert.equal(api.outcomeOf('RUNNING'), 'running');
  assert.equal(api.pipelineRunInfo(proj, 'missing'), null);
  mkdirSync(proj.autoRunsDir, { recursive: true });
  writeFileSync(path.join(proj.autoRunsDir, 'one.md'), report);
  assert.deepEqual(api.pipelineRunInfo(proj, 'one').phase, { name: 'Verify', n: 3, of: 3 });
});
test('validation rounds count nonempty reports once per round', () => {
  assert.equal(api.validationRounds(proj, 'one'), 0);
  mkdirSync(proj.validDir, { recursive: true });
  writeFileSync(path.join(proj.validDir, 'one-validation-claude-1.md'), 'ok');
  writeFileSync(path.join(proj.validDir, 'one-validation-codex-1.md'), 'ok');
  writeFileSync(path.join(proj.validDir, 'one-validation-2.md'), '  ');
  assert.equal(api.validationRounds(proj, 'one'), 1);
});
