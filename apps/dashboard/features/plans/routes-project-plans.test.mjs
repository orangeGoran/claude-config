import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectPlansRoutes } from './project-plans.mjs';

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
test('finishDone tells if the finish step of a to PR run ended', () => {
  mkdirSync(proj.autoRunsDir, { recursive: true });
  const head = '## Status: PR OPEN — https://example.test/pull/7\n- **Mode**: pr\n\n## Timeline\n\n';
  writeFileSync(path.join(proj.autoRunsDir, 'fin.md'), head + '- 2026-12-12 10:00:00 — finish part 4: done (pushed abc1234, 0 needs you)\n');
  assert.equal(api.pipelineRunInfo(proj, 'fin').finishDone, true);
  writeFileSync(path.join(proj.autoRunsDir, 'part3.md'), head + '- 2026-12-12 10:00:00 — finish part 3: done\n');
  assert.equal(api.pipelineRunInfo(proj, 'part3').finishDone, false);
  // the text outside a list line does not count
  writeFileSync(path.join(proj.autoRunsDir, 'prose.md'), head + 'The finish part 4: done line comes later.\n');
  assert.equal(api.pipelineRunInfo(proj, 'prose').finishDone, false);
  // a list line outside the Timeline (no time stamp) does not count
  writeFileSync(path.join(proj.autoRunsDir, 'diag.md'), head + '\n## Diagnosis\n\n- the run wrote no finish part 4: done line\n');
  assert.equal(api.pipelineRunInfo(proj, 'diag').finishDone, false);
  assert.equal(api.pipelineRunInfo(proj, 'none'), null);
});
test('a settled run report is parsed once until its mtime changes; a report changed just now is read on each call', () => {
  mkdirSync(proj.autoRunsDir, { recursive: true });
  const file = path.join(proj.autoRunsDir, 'kept.md'), old = new Date(Date.now() - 60000);
  const statusNow = () => api.pipelineRunInfo(proj, 'kept').status;
  writeFileSync(file, '## Status: TESTED\n');
  utimesSync(file, old, old);
  assert.equal(statusNow(), 'TESTED');
  // the same size, mtime and inode: the kept parse holds (the proof that the file is not read again)
  writeFileSync(file, '## Status: FAILED\n');
  utimesSync(file, old, old);
  assert.equal(statusNow(), 'TESTED');
  const older = new Date(Date.now() - 120000);
  utimesSync(file, older, older);
  assert.equal(statusNow(), 'FAILED');
  // not settled: a text of the same length with the same new mtime shows at once
  const now = new Date();
  for (const word of ['TESTED', 'FAILED']) {
    writeFileSync(file, '## Status: ' + word + '\n');
    utimesSync(file, now, now);
    assert.equal(statusNow(), word);
  }
  rmSync(file);
  assert.equal(api.pipelineRunInfo(proj, 'kept'), null);
});
test('a change to a run does not reach the next call, and a kept report has its hidden fields', () => {
  mkdirSync(proj.autoRunsDir, { recursive: true });
  const file = path.join(proj.autoRunsDir, 'own.md'), old = new Date(Date.now() - 60000);
  writeFileSync(file, '## Status: TESTED\n- **Outcome**: running\n- **Mode**: verify\n- **Link**: Review | https://example.test/review\n');
  utimesSync(file, old, old);
  const first = api.pipelineRunInfo(proj, 'own'), before = JSON.stringify(first);
  first.status = 'BLOCKED';
  first.blocked = { kind: 'lost' };
  first.links[0].label = 'changed';
  first.links.push({});
  first.phase.name = 'changed';
  first.opened.push('changed');
  const second = api.pipelineRunInfo(proj, 'own');
  assert.equal(JSON.stringify(second), before);
  assert.equal(second.reportOutcome, 'running');
  assert.match(second.content, /^## Status: TESTED/);
  assert.ok('denial' in second);
  for (const k of ['content', 'denial', 'reportOutcome']) assert.equal(Object.keys(second).includes(k), false, k);
});
test('emptyReportAt gives the newest mtime of the reports with no text, or null', () => {
  const eproj = { ...proj, validDir: path.join(dir, 'valid-empty') };
  assert.equal(api.emptyReportAt(eproj, 'one'), null);
  mkdirSync(eproj.validDir);
  const at = (name, text, ms) => {
    writeFileSync(path.join(eproj.validDir, name), text);
    utimesSync(path.join(eproj.validDir, name), new Date(ms), new Date(ms));
  };
  at('one-validation-claude-1.md', 'ok', 1766700000000);
  api.indexPass++;
  assert.equal(api.emptyReportAt(eproj, 'one'), null);
  at('one-validation-codex-1.md', ' \n', 1766700020000);
  at('one-validation-claude-2.md', '', 1766700010000);
  at('two-validation-claude-1.md', '', 1766700030000);
  api.indexPass++;
  assert.equal(api.emptyReportAt(eproj, 'one'), 1766700020000);
});
test('validation rounds count nonempty reports once per round', () => {
  assert.equal(api.validationRounds(proj, 'one'), 0);
  mkdirSync(proj.validDir, { recursive: true });
  writeFileSync(path.join(proj.validDir, 'one-validation-claude-1.md'), 'ok');
  writeFileSync(path.join(proj.validDir, 'one-validation-codex-1.md'), 'ok');
  writeFileSync(path.join(proj.validDir, 'one-validation-2.md'), '  ');
  assert.equal(api.validationRounds(proj, 'one'), 1);
});
