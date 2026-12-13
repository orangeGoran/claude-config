# Plan: the scoped gate never gives up (import graph, folder tests)

- **Base**: main
- **Parent**: `.plans/20261213-123700-batched-full-suite-parent.md`
- **Tickets**: orangegoran/claude-config#277
- **Sprint**: pipeline-diet-3b
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The scoped unit tests of a pipeline run find the defects that today only a full run finds. Two changes, both in the templates of `skills/bootstrap-project/templates/`:

1. The implement step runs, after each plan step, the test files the plan names plus every unit test file in the folder of each file that the step changed.
2. `suite-mark.mjs scope full` (`scopedTests()`, `testsOf()`) picks the unit test files that reach the changed file through an import graph (imports, and path texts such as `new URL('../features/', import.meta.url)` or `path.join(dir, '..', '..', 'server.mjs')`), directly or through other files. The name-key text match stays only for a changed file that no test reaches through the graph, and for the test files the graph cannot read (not JS/TS). The limit "half or more of all test files" goes away, so `scope full` never exits 1 with `too many tests`.

This is item 1b of the parent plan (owner decision 1A of 2026-12-13, after the second measurement: "the scoped gate never gives up, before the full run goes"). Plan 2 (`.plans/20261213-134144-pipeline-drops-final-run.md`) waits for this plan.

Example (the run `po-blocking-questions` of the parent evidence):

1. Today: the run changes `poCheck()` in `apps/dashboard/features/watcher/watcher.mjs`. The implement step runs only the 4 test files the plan names. The test step runs `scope full`: the name key `watcher` is in the text of 145 to 184 of about 200 test files, so the script prints `too many tests: …` and exits 1, and the gate falls back to a full run. That full run finds the 24 failed watcher tests (`timed out waiting for the launch`).
2. After this plan: the implement step also runs the 20 unit test files of `apps/dashboard/features/watcher/` (command: `ls apps/dashboard/features/watcher/*.test.mjs`, 20 files) after the step that changed `watcher.mjs`, so the 24 failures show in the implement step.
3. The test step runs `scope full`. Each `watcher-*.test.mjs` imports `watcher-helpers.mjs`, which holds `path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server.mjs')`; `server.mjs` reaches `features/index.mjs`, which imports `features/watcher/index.mjs`, which imports `./watcher.mjs`. So the graph selects every watcher test (and every other test that starts the server), exit 0, and the scoped run finds the failure. No `too many tests` line exists any more.

## Context

- Parent plan sections: Goal (the evidence paragraph of the second measurement: 4 real defects found only by test-step full runs after the fallback), Owner decisions (1A of 2026-12-13, the second one), Plans item 1b.
- Decisions taken for this plan: 1A of 2026-12-13 (owner, parent plan): the scoped gate never gives up; implement runs the folder tests; `scope full` uses an import graph with no 50% limit.
- Open decisions this plan does not take: None.
- The 4 defects of the parent evidence and how this plan finds each:
  - `po-blocking-questions` (`watcher.mjs`): the folder rule in implement, and the graph path `watcher-helpers.mjs` → `server.mjs` → `features/index.mjs` → `features/watcher/index.mjs` → `watcher.mjs` (each link opened in this session).
  - `sprint-engines` (the signature of `renderChecklist`): `features/checklist/dashboard-page-checklist.test.mjs` reads `new URL('../../features/checklist/panel.js', import.meta.url)`, and `apps/dashboard/test/dashboard-page-helpers.mjs` reads `new URL('../features/checklist/panel.js', import.meta.url)`: path-text edges to `panel.js`.
  - `sprint-branch-merge` (test fakes): the fakes are test helper files that the tests import, so the graph selects the tests that import them.
  - `sprint-tracking-issue` (a `KNOWN_USES` pair of `apps/dashboard/test/features.test.mjs`): that test holds `new URL('../features/', import.meta.url)`, a path text that names a folder, so it reaches every file below `apps/dashboard/features/`.
- The scoped gate can now select most of the suite (for example a change to `server.mjs`). The owner accepts that ("never gives up"): the run then runs those files through "Test (one file)", not the full suite.
- `flaky full` (`flakyFiles()`) also calls `testsOf()`, so its "touched by the change" check uses the same graph. That is wanted: a test that the change reaches is not rerun alone as flaky.
- This repo's own copies (`.claude/scripts/suite-mark.mjs`, `.claude/scripts/suite-mark.selftest.mjs`, `.claude/skills/skill-2-implement/SKILL.md`, `.codex/skills/pipeline-implement/SKILL.md`) are not edited by this plan (a run cannot write `.claude/`). The owner's `/bootstrap-project --upgrade` renders them from the templates after the merge, as for the last suite-mark change (`.plans/done/20261212-234102-scope-since-green-run.md`).
- Old data: none. The script reads git and file texts when it runs; it stores nothing new. The mark files keep their shape.

## Decisions taken for the owner

- **A changed file that no test reaches through the graph keeps the name-key match.** Tests often reach a file by a path built at run time that the graph cannot read (for example `path.join(ROOT, 'skills', name)`). A pure graph would run fewer tests than today for those files. For a file that the graph reaches, the name key does not run over the JS/TS test files (the owner asked for the graph, not the name match), so `watcher.mjs` and `server.mjs` no longer select by the word `watcher` or `server`. Residual risk: a JS/TS test that reaches a graph-reached file only by a path built at run time is not selected; the implement folder rule and the branch suite runner of plan 1 cover it.
- **Test files that the graph cannot read always keep the name-key match.** A unit test file whose extension is not JS/TS (for example `tests/orders_test.py`, `orders_test.go`; `TEST_FILE_RE` does not count a `test_orders.py` name) has no outgoing graph links, so for every changed path the name-key match over those test files is added to the graph result. A Python or Go repo then selects as today, without the limit.
- **The graph reads only JS and TS files** (`.js .mjs .cjs .jsx .ts .tsx .mts .cts`) with regular expressions over the text, no parser. The repo has no npm dependencies (hard rule); a regular expression can over-match, which only runs more tests.
- **The graph code stays in `suite-mark.mjs`.** The script is copied to each repo as one file with no imports of its own; the file grows from 740 lines (command: `wc -l skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs`) to about 830. The 800-line rule of `apps/dashboard/AGENTS.md` covers only the dashboard.
- **A path text resolves against the file's folder, the repo root, and (with a `/` in it) every parent folder of the file.** This finds `path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js')` (`apps/dashboard/page/js/main.js` from a test two folders down) without knowing what `SCRIPT` is.
- **A path text that names a folder links to every file below it**, only when the text holds a `/` and does not start with `/`, its last part (before normalize) is not empty, `.` or `..`, and it resolves from the file's folder or the repo root (not from a parent folder). So `'../features/'` reaches all feature files; `'..'`, `'../'`, `'/'` (`apps/scout/scout.mjs`, `server.mjs`, `get('/')` in `apps/dashboard/test/dashboard-helpers.mjs`) and a bare word such as `'skills'` or `'templates'` (`skills/bootstrap-project/scripts/render.mjs`) link no folder. Accepted over-match: a comma run of plain words (`['features', 'page']`) can join into a folder path; it only runs more tests.
- **TS path aliases**: the `compilerOptions.paths` and `baseUrl` of the root `tsconfig.json` or `jsconfig.json` (comments outside strings and trailing commas removed) map an alias import to its file. A file that does not parse gives no aliases and no error: the name-key fallback still covers an alias-only file.
- **`helperTests()` (used by `--only tests`) keeps its name check.** It decides whether a changed test file is a helper; that is a different question and outside the scope of #277.
- **The implement folder rule uses the full unit test name rule of `suite-mark.mjs`** (`TEST_FILE_RE`: a `test` or `spec` part after `.`, `_` or `-`, or a `__tests__/` folder; `TEST_EXT_RE`, a code extension; not end to end by `E2E_PART_RE` or `pipeline.e2ePaths`, as `isUnitTestPath()` does), so implement and the scoped gate agree on what a test file is. Only the folder itself, not its subfolders.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file in `apps/dashboard/` changes.
- **No npm dependencies.** The graph uses only `node:fs`, `node:path` and regular expressions; no package.
- **Public repo: no private data.** The template texts and the test fixtures use made-up paths (`src/orders/orders.service.ts`, `test/orders.test.js`). The real-repo test reads only this public repo.
- **Global rules affect every project.** `skills/bootstrap-project/` is symlinked into `~/.claude/skills/`, but the changed files are templates: a project gets them only with its `/bootstrap-project --upgrade`. No change to the root `CLAUDE.md`. The new skill text is two sentences.
- **Never stop processes by name.** Not touched: no process is started or stopped.
- **Tests for logic changes.** The new graph logic gets cases in the template `suite-mark.selftest.mjs` (run by `test/bootstrap-project-pipeline-skill.test.mjs` in `npm test`) and a real-repo test in the root `test/` folder.
- **Docs: current state only.** The header comment of `suite-mark.mjs` and the doc comments of the changed functions describe the new rule; no history.

## Contracts

- The output of `suite-mark.mjs scope full`: exit 0 lines are unchanged (`scoped: <k> test files (<n> changed files…)`, `no test: …`, the files). Exit 1 now has only `unknown submodule: …` and `odd test file name: …`; `too many tests: <k> of <n> test files` is gone. Readers: `unit-suite.md` item 3 of the Scoped gate ("Exit 1 or 2 of `scope full`" → full run, still true), `.codex/skills/pipeline-test` template ("`scope full` exits 1 or 2" → no scoped run, still true), `skill-3-test` (reads the gate result). No reader matches the text `too many tests` (command: `grep -rn "too many tests" skills/ .claude/skills .codex` finds only the script and its self-test).
- `flaky full`: same messages; the set of "touched" files grows with the graph.

## Reference implementation

- Closest existing pattern: `testsOf()` and `scopedTests()` in `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` (the same job by name key), and `.plans/done/20261212-234102-scope-since-green-run.md` (the last change of `scope full`: templates only, the repo copies left to the owner's upgrade, cases in the template self-test).
- Files read end to end: `suite-mark.mjs` (header, `repoFiles()`, `changeOf()`, `nameKey()`, `testsOf()`, `scopedTests()`, `helperTests()`, `onlyTests()`, `flakyFiles()`, `parseArgs()`, `main()`), the scope part of `suite-mark.selftest.mjs` (fixture `scopeRepo()`, `ORDERS`, the `scope full` cases), `skill-2-implement/SKILL.md` Step 3, the Codex `pipeline-implement/SKILL.md`, `unit-suite.md` Scoped gate.
- Mirror: `testsOf()` (name key per path) → `testsOf()` (graph per path, then name key for a path the graph does not reach); the `textOf()` cache → one read of each JS/TS file in `importGraph()`.
- Deviations: a new exported function `importGraph(root, files, extra)` — the graph is built once per call of `testsOf()` and is testable alone.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: `importGraph()`, `testsOf()` uses it, the 50% limit removed from `scopedTests()`, header and doc comments.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: the graph cases; the "too many tests" case replaced; the NOTES.md and `src/ab.js` cases updated.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md` — modified: Step 3 item 3, the folder tests.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md` — modified: the scoped run bullet, the folder tests.
- `test/suite-mark-graph.test.mjs` — new: the graph on this real repo (the proof cases).
- `changelog.d/20261213-scoped-gate-import-graph.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `importGraph()` is a function of the same script, called by `testsOf()`. The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` (`render.mjs` `SUITE_MARK_RULE`) is unchanged. `npm test` already runs `test/*.test.mjs`, so the new root test file needs no registration.

## Breaking changes

- `scopedTests()` never returns `{ reason: 'too many tests: …' }`. Consumers: `main()` of the same script; the skill texts read only the exit code (see Contracts). The self-test case for that reason is replaced.
- `testsOf()` returns more test files for a file that tests reach by path text, and may return test files for a key shorter than 3 characters (graph edges have no key). Consumers: `scopedTests()`, `flakyFiles()` (both in the same script). `nameKey()` is unchanged.

## Steps

1. In `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs`, add the exported function `importGraph(root, files, extra = [])` with a doc comment in ASD-STE100. It returns a Map from a repo path to the Set of repo paths that link to it (the importers). `files` = the repo files (`repoFiles(root)`), `extra` = paths that do not exist any more but can be targets (deleted files of the change). Rules:
   - Only a file whose path matches `/\.(?:[cm]?[jt]sx?)$/` and is not `ignored()` is read (once, utf8, in a `try`/`catch`: a file that cannot be read, for example a folder symlink, has no outgoing links), and only its outgoing links count.
   - Build once, before the texts are read: the Set of target files (`files` plus `extra`) and a Map from each folder to the files below it (every parent folder of every target), so a folder check is one Map lookup, not a scan.
   - Path texts of a file: each single- or double-quoted text with no newline; a run of such texts split only by commas and spaces (`'..', '..', 'server.mjs'`) is also one text joined with `/`; a template literal with no `${` is a text; a template literal with `${` gives only its part before the first `${`, and only when that part ends with `/` (a folder). A text that starts with `node:`, holds `://` or white space, or is empty, is skipped.
   - Resolve a text: candidates = `path.posix.normalize` of the text joined to the file's folder, to the repo root, and, when the text holds a `/`, to each parent folder of the file. Remove a trailing `/` from each candidate. Drop a candidate that starts with `..`, is `.` or is empty. For each candidate: a target file → a link; else the candidate plus one of `.js .mjs .cjs .ts .tsx .jsx .mts .cts`, or plus `/index` and one of those → a link; else a candidate that ends with `.js`, `.mjs` or `.cjs` with that ending swapped to `.ts`/`.tsx`, `.mts` or `.cts` → a link; else a folder link (every file below the candidate folder, from the folder Map) only when all of these are true: the candidate came from the file's folder or the repo root (not from a parent folder); the text holds a `/` and does not start with `/`; the last part of the text before normalize (after one trailing `/` is removed) is not empty, `.` or `..`; and the candidate folder is in the folder Map. So `'/'`, `split('/')`, `get('/')` and a template head such as `` `/${slug}` `` link no folder.
   - TS aliases: read `tsconfig.json`, else `jsconfig.json`, at the root; remove `//` line comments and `/* */` block comments and trailing commas before `}` or `]`, all only outside a string (one small scan that skips over `"…"` with its `\` escapes); on a parse error or a missing file, no aliases. For each `compilerOptions.paths` key `<prefix>*` (or an exact key) and its targets (relative to `compilerOptions.baseUrl`, default `.`), a text that starts with the prefix maps to each target with the rest of the text in place of `*`, then resolves from the root as above.
   - Use only `readFileSync`, `existsSync` and `path` (no new global: `test/bootstrap-project-pipeline-skill.test.mjs` checks the explicit imports `process` and `console`).
2. In the same file, change `testsOf(root, paths, e2ePatterns)`: build `importGraph(root, files, <the paths of paths that are not repo files>)` once. For each path that is not a unit test file itself and not a deleted test file: walk the importers breadth-first from the path (a Set of seen paths, so a loop ends) and collect each unit test file reached (`testSet`); the walk also continues through a test file it reaches (a test file can be a helper that other tests import). When that list is empty, use the name-key match of today (`nameKey()` and `textOf()`) over all unit test files. When it is not empty, add the name-key match over only the unit test files whose extension is not JS/TS (the graph does not read them). Update the doc comment of `testsOf()` (graph first; name key over all test files when no test reaches the path, else only over the test files the graph cannot read).
3. In `scopedTests()`, remove the line `if (sorted.length && sorted.length * 2 >= testFiles.length) return { reason: \`too many tests: …\` };` and the `testFiles` name that only it used, and remove "too many tests" from its doc comment. In the header comment (the `scope` paragraph) of the file: replace `a changed test file itself, else the test files whose text holds the name key of the path` with `a changed test file itself, else the test files that reach the path through the import graph (imports and path texts, directly or through other files), else the test files whose text holds the name key of the path`, and remove `"too many tests: <k> of <n> test files"` from the exit 1 list.
4. In `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`: replace the case `scope full: half or more of all test files exits 1 with "too many tests"` with `scope full: a change that most tests reach exits 0 and lists them all (no limit)` (the fixture `src/feature/shared.js`; 4 fillers import it, so with `src/app.test.js` for the branch edit of `src/app.js` 5 of the 7 test files are selected → exit 0, 5 files listed, and `assert.doesNotMatch(res.stdout, /too many/)`; the old second scenario "exactly half … 4 of 8" is dropped: with no limit it has nothing left to prove). Replace the case `scope full --report: half or more of the test files since the mark still exits 1` with `scope full --report: half or more of the test files since the mark exits 0 and lists them` (the same setup → exit 0, line 1 matches `SINCE(4, 5)` (the 4 fillers and `src/other.js`), the 4 fillers listed). Write no literal `too many tests` text in the self-test, so the grep of Step 8 can pass. Update the NOTES.md part of the case `a base name that is not unique …`: `read('NOTES.md')` is now a path-text link from the root, so `test/notes.test.js` is selected (keep the `nameKey()` asserts). Update the `src/ab.js` part of the case `a file that no test names, or a key shorter than 3 …`: `import '../src/ab'` is a graph link, so `test/ab-user.test.js` is selected; keep the "no test" part for `src/feature/billing.js`. Add the cases of the Tests section. Run `node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` (background, then `check-slot.mjs wait`).
5. Add `test/suite-mark-graph.test.mjs`: it imports `testsOf` and `importGraph` from `../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` and runs them on the root of this repo (the parent folder of the test file's folder), with `e2ePatterns` = `[]`; for `importGraph()` the files are the lines of `git ls-files -z` (`execFileSync`, split on `\0`). Cases in the Tests section. Run `node .claude/scripts/check-slot.mjs one test/suite-mark-graph.test.mjs test/bootstrap-project-pipeline-skill.test.mjs` (background, then `check-slot.mjs wait`).
6. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md`, Step 3 item 3: after the first sentence (the one that ends with `"Test (full)")).`; do not change the parenthetical, plan 2 replaces it word for word), add: `The tests of this step are the test files that the plan names for it, plus each unit test file in the folder of each file that the step changed (not its subfolders): a file whose name has a `test` or `spec` part after a `.`, `_` or `-` (`orders.test.ts`, `orders_test.go`, `orders-spec.js`), or that is in a `__tests__/` folder, with a code extension, and not an end-to-end file (no `e2e` part, and no match of a pattern of `pipeline.e2ePaths` in `.claude/bootstrap.json`). Example: a step that changes `src/orders/orders.service.ts` also runs `src/orders/orders.controller.spec.ts`.`
7. In `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md`, the **The scoped run** bullet: `with the files of the step (` → `with the test files of the step (the test files the plan names for it, plus each unit test file in the folder of each file the step changed, as in Step 3 item 3 of skill-2-implement; `.
8. Run `grep -rn "too many tests" skills/bootstrap-project` — it must find nothing (grep exit 1 with no output).
9. Add the release note with `/changelog-entry` as `changelog.d/20261213-scoped-gate-import-graph.yaml` (the scoped gate picks tests by an import graph and never falls back for too many tests; implement runs the folder tests; projects get it with their bootstrap upgrade). Check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

In the template `suite-mark.selftest.mjs` (the `scopeRepo()` fixture, `scope full` through the CLI):

- **Through another file:** `test/orders.test.js` imports `./helpers.js`; `test/helpers.js` imports `'../src/feature/orders.js'`; edit `src/feature/orders.js` → `test/orders.test.js` is listed. Without the walk (only direct importers) it is not.
The graph-mechanics cases below assert on `importGraph()` directly (imported into the self-test next to `nameKey`), because the name-key fallback of the CLI would list some of their tests anyway and hide a missing link:

- **Path text with commas:** `test/server.test.js` holds `path.join(here, '..', 'lib', 'server.js')`; `importGraph()` gives `test/server.test.js` as an importer of `lib/server.js`. Without the comma-run rule it does not (the single texts `'lib'` and `'server.js'` resolve to no file, and a bare word links no folder).
- **Bare words and slashes link no folder:** `test/words.test.js` holds `'lib'`, `'src'`, `x.split('/')` and `` `/${slug}` ``; it is not an importer of `lib/server.js` or of `src/app.js`. `src/feature/sub/dots.test.js` holds only `'..'` and `'../'` (they resolve to `src/feature`); it is not an importer of `src/feature/tax.js`.
- **Folder text:** `test/features.test.js` holds `new URL('../src/feature/', import.meta.url)`; `importGraph()` gives it as an importer of `src/feature/tax.js`, and `scope full` after adding `src/feature/tax.js` lists it (the text holds no `tax`, so the name key cannot list it).
- **Parent folder resolve:** `src/app/test/page.test.js` holds `path.join(dirname(SCRIPT), 'page', 'main.js')`; `importGraph()` gives it as an importer of `src/app/page/main.js` (resolved against the parent folder `src/app`).
- **Mixed graph and non-JS test:** `src/feature/orders.js` is imported by `test/orders.test.js`, and `tests/orders_test.py` holds the word `orders` → `scope full` lists both (the name key still runs over test files the graph cannot read).
- **No extension and index:** `importGraph()` gives `test/cart.test.ts` (holds `import { cart } from '../src/cart'`) as an importer of `src/cart/index.ts`, and `test/money.test.ts` (holds `from '../src/money.js'`) as an importer of `src/money.ts`.
- **TS alias** (all on `importGraph()`, since the test texts hold the name keys): a `tsconfig.json` with a `//` comment, `"baseUrl": "."` and `"paths": { "@app/*": ["src/*"] }`; `test/user.test.ts` holding `from '@app/user'` is an importer of `src/user.ts`. An exact key `"@config": ["src/config/main.ts"]` and `from '@config'` → an importer of `src/config/main.ts`. String values that hold `//`, `/*`, `,}` or `,]` (`"description": "see http://x.test/* {a,}"`) keep the file valid, so the aliases still work. A `tsconfig.json` with bad JSON → exit 0 (no error), and the name-key fallback still lists a test whose text holds `user`.
- **Fallback:** `src/feature/report.js` that no file imports, and `test/report-text.test.js` whose text holds `report` (no path) → listed (the name key). A file that a test reaches through the graph does not use the name key: `src/feature/orders.js` is imported by `test/orders.test.js`, and `test/other.test.js` holds the word `orders` in a comment only → `test/other.test.js` is not listed.
- **Deleted file:** the existing case `a changed test file is listed itself; a deleted file finds its test; …` must still pass (the deleted path is an `extra` target).
- **Loop:** `src/a.js` imports `./b.js` and `src/b.js` imports `./a.js`; `test/a.test.js` imports `../src/a.js`; edit `src/b.js` → exit 0, listed once.
- **No limit:** see Step 4 (5 of 7 test files reach the change → exit 0; and the `--report` case since the mark → exit 0).
- **flaky:** a filler test that imports the changed file is now `touched by the change` (exit 1); a filler that does not stays `rerun alone`.

In `test/suite-mark-graph.test.mjs` (this real repo, read only; the proof cases of the parent evidence):

- `testsOf(root, ['apps/dashboard/features/watcher/watcher.mjs'], [])` lists each of the 17 files `apps/dashboard/features/watcher/watcher-*.test.mjs` (command: `ls apps/dashboard/features/watcher/watcher-*.test.mjs`).
- `apps/dashboard/features/checklist/panel.js` lists `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs`.
- `importGraph()` gives `apps/dashboard/test/features.test.mjs` as a direct importer of `apps/dashboard/features/sprints/sprint-issue.mjs` (the folder text `'../features/'`; `testsOf()` alone would also reach it through the `features/index.mjs` import, so the direct importer set is the proof).
- `importGraph()` does not give `apps/dashboard/test/dashboard-helpers.mjs` as a direct importer of `apps/dashboard/features/sprints/sprint-issue.mjs` (its single text `'..'` links no folder).
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` lists `test/suite-mark-graph.test.mjs` itself (a direct import).
- Each case also asserts that the list is not every test file (the test files of `apps/scout/test/` are not in the `watcher.mjs` list), so a graph that links everything fails.

### End-to-end tests

None: the project has no HTTP API change and no end-to-end suite ("Test (end to end)" is not available yet).

### Harness constraints

- The skill texts of Steps 6 and 7 are read by a headless `claude -p` or `codex exec` run, which the tests cannot start. The first real run after the owner's upgrade is the check (After merge).
- The real-repo test asserts file names that exist today; a later move of the watcher tests changes it.
- The implement folder rule (with `pipeline.e2ePaths`) is skill text only; no test can run it.

### AI output

None.

## Browser test

None — no screen changes; the change is a script and two skill texts.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs
node .claude/scripts/check-slot.mjs one test/suite-mark-graph.test.mjs test/bootstrap-project-pipeline-skill.test.mjs
grep -rn "too many tests" skills/bootstrap-project
node .claude/scripts/changelog-validate.mjs --base origin/main
```

The `grep` must find nothing (exit 1 with no output is the wanted result).

## After merge

- Run `/bootstrap-project --upgrade` in this repo (owner, by hand), so `.claude/scripts/suite-mark.mjs`, its self-test, `.claude/skills/skill-2-implement/SKILL.md` and `.codex/skills/pipeline-implement/SKILL.md` get the change.
- Check the first upgraded run that changes a dashboard module: its Timeline has `test step: scope full exit 0 — scoped: …` and no `too many tests`.
