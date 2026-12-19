// Tests for the import graph of the suite-mark template (skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs),
// on this real repo, read only: the proof cases of the scoped gate.
//   node --test test/suite-mark-graph.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testsOf, importGraph } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const files = () => execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((s) => s !== '');
const testsFor = (p) => testsOf(ROOT, [p], []);
const SCOUT_TEST = 'apps/scout/test/scout.test.mjs';
const SPRINT_ISSUE = 'apps/dashboard/features/sprints/sprint-issue.mjs';

/** Asserts that the list is not every unit test file and holds no scout test. */
function notAll(list, testFiles) {
  assert.ok(list.length < testFiles.length, `${list.length} of ${testFiles.length} test files`);
  assert.ok(!list.includes(SCOUT_TEST), `${SCOUT_TEST} is listed`);
}

test('watcher.mjs lists every watcher-*.test.mjs (through watcher-helpers.mjs and server.mjs), not every test', () => {
  const dir = 'apps/dashboard/features/watcher';
  const want = readdirSync(path.join(ROOT, dir)).filter((f) => /^watcher-.*\.test\.mjs$/.test(f)).map((f) => `${dir}/${f}`);
  // the folder holds watcher tests (no fixed count: a new watcher test must not break this case)
  assert.ok(want.length > 0, `no watcher-*.test.mjs in ${dir}`);
  const { byPath, testFiles } = testsFor(`${dir}/watcher.mjs`);
  const list = byPath.get(`${dir}/watcher.mjs`);
  for (const f of want) assert.ok(list.includes(f), `${f} is not listed`);
  // the text of this test holds no "watcher": only the graph (dashboard-helpers.mjs → server.mjs → … → watcher.mjs) lists it
  const viaServer = 'apps/dashboard/test/dashboard-palette.test.mjs';
  assert.ok(!readFileSync(path.join(ROOT, viaServer), 'utf8').includes('watcher'), `${viaServer} names watcher`);
  assert.ok(list.includes(viaServer), `${viaServer} is not listed`);
  notAll(list, testFiles);
});

test('panel.js lists dashboard-page-checklist.test.mjs (a new URL path text)', () => {
  const p = 'apps/dashboard/features/checklist/panel.js';
  const { byPath, testFiles } = testsFor(p);
  const list = byPath.get(p);
  assert.ok(list.includes('apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs'), list.join('\n'));
  notAll(list, testFiles);
});

test('importGraph: the folder text "../features/" makes features.test.mjs a direct importer; a lone ".." does not', () => {
  // the folder rule is an option now (the default links no folder)
  const importers = importGraph(ROOT, files(), [], { folders: true }).get(SPRINT_ISSUE) ?? new Set();
  assert.ok(importers.has('apps/dashboard/test/features.test.mjs'), [...importers].join('\n'));
  assert.ok(!importers.has('apps/dashboard/test/dashboard-helpers.mjs'), [...importers].join('\n'));
});

test('the suite-mark template lists this test file (a direct import), not every test', () => {
  const p = 'skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';
  const { byPath, testFiles } = testsFor(p);
  const list = byPath.get(p);
  assert.ok(list.includes('test/suite-mark-graph.test.mjs'), list.join('\n'));
  notAll(list, testFiles);
});

test('apps/test-worker/worker.mjs lists fewer than 20 test files (no folder links)', () => {
  const p = 'apps/test-worker/worker.mjs';
  const { byPath } = testsFor(p);
  const list = byPath.get(p);
  assert.ok(list.length < 20, `${list.length} test files:\n${list.join('\n')}`);
});

test('AGENTS.md lists fewer than a quarter of the test files, and each test file that names it directly', () => {
  const p = 'AGENTS.md';
  const { byPath, testFiles } = testsFor(p);
  const list = byPath.get(p);
  assert.ok(list.length < testFiles.length / 4, `${list.length} of ${testFiles.length} test files`);
  const direct = [...(importGraph(ROOT, files()).get(p) ?? [])].filter((f) => testFiles.includes(f));
  for (const f of direct) assert.ok(list.includes(f), `${f} is not listed`);
});
