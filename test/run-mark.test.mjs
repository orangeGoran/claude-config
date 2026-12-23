// The run marks of the test helpers are unique on the computer. A run mark is `skill-auto-pipeline <slug>.md` in the command
// line of a process; the dashboard's live check (pipelineLive()) reads the processes of the whole computer, so two test runs
// with the same slug see each other's helper as a live run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAIN_SLUG } from './bootstrap-project-helpers.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXED_MARK = /skill-auto-pipeline [A-Za-z0-9._-]+\.md['"`]/;

/**
 * Gives the numbers of the lines of `text` that have `spawn(` and a run mark with a fixed slug. It does not find a fixed slug
 * in a constant, a `spawn(` over more than one line, or another call such as `execFile(`: the rule in
 * apps/dashboard/AGENTS.md covers those.
 */
const fixedMarks = (text) => text.split('\n').flatMap((l, i) => (l.includes('spawn(') && FIXED_MARK.test(l) ? [i + 1] : []));

/** Gives the names of the folders in `dir` (a path from the repo root), as paths from the repo root. */
const foldersIn = (dir) => readdirSync(path.join(ROOT, dir), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));

/** Gives the test files and test helper files (paths from the repo root) of `test/`, `apps/<app>/test/` and the feature folders. */
const testFiles = () => ['test', ...foldersIn('apps').map((d) => path.join(d, 'test')), ...foldersIn('apps/dashboard/features')]
  .filter((d) => existsSync(path.join(ROOT, d)))
  .flatMap((d) => readdirSync(path.join(ROOT, d)).filter((f) => /(\.test|-helpers)\.mjs$/.test(f)).map((f) => path.join(d, f)));

test('no test starts a process with a fixed slug in its run mark', () => {
  // the made-up lines are built from parts, so this file does not find itself
  const call = 'spawn' + '(process.execPath, [';
  const bad = call + "'skill-auto-pipeline " + "demo.md'], {});";
  assert.deepEqual(fixedMarks('const a = 1;\n' + bad), [2], 'the search finds a fixed slug');
  assert.deepEqual(fixedMarks(call + "'skill-auto-pipeline ' + SLUG + '.md'], {});"), [], 'a slug from a constant passes');

  const files = testFiles();
  for (const f of ['test/run-mark.test.mjs', 'apps/ab-test/test/checks.test.mjs', 'apps/dashboard/features/watcher/watcher-stack.test.mjs']) {
    assert.ok(files.includes(f), 'the search reads ' + f);
  }
  const found = files.flatMap((f) => fixedMarks(readFileSync(path.join(ROOT, f), 'utf8')).map((n) => f + ':' + n));
  assert.deepEqual(found, [], 'a fixed slug in a run mark: put process.pid in the slug (apps/dashboard/AGENTS.md): ' + found.join(', '));
});

test('the slug of the chain tests ends with the process id', () => {
  assert.ok(CHAIN_SLUG.endsWith('-p' + process.pid), CHAIN_SLUG);
});
