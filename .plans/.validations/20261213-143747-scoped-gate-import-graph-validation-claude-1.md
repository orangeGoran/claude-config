**Validation round:** 1

## Plan validation: 20261213-143747-scoped-gate-import-graph.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / edge case] The `..` rule as written in Step 1 does not do what the "Decisions taken for the owner" bullet says. — plan line 44 says "unless its last part is `.` or `..` … a plain `'..'` reaches nothing". Plan line 94 checks "the last part of the candidate is not `.` or `..`" after `path.posix.normalize`. A normalized candidate never ends with `..` unless it starts with `..`, and that kind is already dropped. So the check never fires. Real hits: `apps/dashboard/test/dashboard-helpers.mjs:43` has a bare `'..'` text, which becomes `apps/dashboard`, a folder link to every file under `apps/dashboard/`. `apps/dashboard/features/watcher/watcher-helpers.mjs:23` has a bare `'..'`, which becomes `apps/dashboard/features`. `apps/scout/test/scout.test.mjs:18` has `'..'`, which becomes `apps/scout`. — Why it breaks: every test that imports `dashboard-helpers.mjs` gets picked for any change below `apps/dashboard/` (also CSS and docs), so for dashboard work the scoped gate is close to a full run, against the plan's own decision. The unit case at plan line 114 puts the `'..'` test in `test/`, one level down, where `normalize('test/..')` is `.` and is dropped anyway, so that case passes and cannot catch the defect. — Fix: in Step 1, check the last part of the raw text (before normalize; for a comma run, the joined text): no folder link when that last part is `.`, `..` or empty after you remove a trailing `/`. In the Tests section, put the `'..'` case two levels down (for example `src/app/test/dots.test.js` holds only `'..'`; add `src/app/new.js` → not listed).

- [Breaking change / verify] The self-test has a second "too many tests" case that the plan does not list, and Step 8 then fails. — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1103-1111` (`scope full --report: half or more of the test files since the mark still exits 1`, which expects `/^too many tests: 4 of 7 test files$/`). Step 4 (plan line 99) replaces only the case at `:953`, and Affected files (plan line 74) names only that case. — Why it breaks: after Step 3 that case gets exit 0, so the Step 4 run and the first How to verify command fail. Also `grep -rn "too many tests" skills/bootstrap-project` (Step 8, plan line 103; How to verify) still matches `:1109`. The new case of Step 4 asserts "no `too many tests` in the output", so its own assert text, for example `!res.stdout.includes('too many tests')`, makes the Step 8 grep match too. — Fix: in Step 4 and Affected files, also replace the case at `:1103` (for example "scope full --report: most test files since the mark exit 0 (no limit)"). Write the new "no limit" assert without the literal text, for example `assert.doesNotMatch(res.stdout, /too many/)` (plus `exit 0`), or change Step 8 to a grep that skips the self-test and names it.

### Non-blocking concerns

- [Spec precision] A folder text with a trailing `/` cannot match the folder rule as written. — `path.posix.normalize('apps/dashboard/test/../features/')` is `apps/dashboard/features/`, with the slash kept. Step 1 then tests "some file starts with `<candidate>/`", which is `…features//`. Proof text: `apps/dashboard/test/features.test.mjs:89` `new URL('../features/', import.meta.url)`. The real-repo case for `sprint-issue.mjs` still passes, because `features.test.mjs:7` imports `../features/index.mjs`, so that case does not prove the folder rule. Only the fixture case at plan line 114 catches the slip. — Suggestion: say "remove a trailing `/` from the candidate before the folder test".

- [Test can't fail] The "Path text with commas" fixture (plan line 113) passes without the comma-run rule. — `path.join(here, '..', 'src', 'server.js')` in `test/server.test.js` has the single text `'src'`, which resolves against the repo root to the folder `src/`, a link to every file in `src/`, so `src/server.js` is reached anyway. — Suggestion: use a folder name that is not a root folder and that a single part cannot resolve, for example `path.join(here, '..', 'lib', 'core', 'server.js')` with `lib/core/server.js` and no root `core/`, or assert that a test with only `'src'` (no run) is not listed when the folder rule is off.

- [Over-match] A bare word that equals a root folder name links to that whole folder. — For example `skills/bootstrap-project/scripts/render.mjs` texts such as `'skills'` and `'templates'`, and `apps/dashboard/test/dashboard-helpers.mjs:336` `'..', 'plans-mac'`, which becomes `apps/plans-mac/`. `watcher-helpers.mjs:19` imports `render.mjs`, so a template edit can pick all watcher tests. The owner accepts over-match, but the run time goes up a lot. — Suggestion: resolve a text with no `/` as a folder only against the file's own folder, not against the root. Or write in the plan that this over-match is accepted.

- [Claim] Plan line 42 says "an over-match only runs more tests; it never runs fewer". With the name key only as a fallback, a path that the graph reaches (often through a broad folder link) drops the name-key tests of today. A test that reads the file only through a path built at run time, which the graph cannot read, is then not run. — Suggestion: state this trade-off in Decisions, or add one real-repo assert that a page file (for example `apps/dashboard/features/plans/plan-detail.js`) still lists a test that today's name key lists (for example `apps/dashboard/test/detail-sig.test.mjs`).

- [Skill text vs TEST_FILE_RE] The Step 6 sentence (plan line 101) defines a test file as "a `.test.` or `.spec.` part, or `__tests__/`". `TEST_FILE_RE` (`suite-mark.mjs:76`) also accepts `_test.` and `-test.`, `-spec.` (Go `foo_test.go`), and the plan's own decision (line 47) says the rule is `TEST_FILE_RE`. — Suggestion: write "a `.test.`, `.spec.`, `_test.`, `-test.` or `-spec.` part (or similar)", or quote the rule of `suite-mark.mjs`.

- [Reference] Plan line 31 names `test/dashboard-page-helpers.mjs`. The file is `apps/dashboard/test/dashboard-page-helpers.mjs` (`:57` reads `new URL('../features/checklist/panel.js', import.meta.url)`). The other proof links are correct: `watcher-helpers.mjs:23` → `server.mjs:43` → `features/index.mjs:25` → `features/watcher/index.mjs:1` → `watcher.mjs`; `dashboard-page-checklist.test.mjs:29` → `../../features/checklist/panel.js`; 20 test files in `features/watcher/`, 17 of them `watcher-*.test.mjs`. `watcher-context-cleanup.test.mjs` does not import `watcher-helpers.mjs`, but its text `'watcher.mjs'` (`:6`) resolves against its own folder, so it is reached directly.

- [File size] The template `suite-mark.mjs` has 740 lines (`wc -l`). With `importGraph()` it goes over 800, so the big-file read rule of `skill-2-implement` (line 50) applies to it in later runs. — Suggestion: name this in the plan, or keep `importGraph()` compact.

- [Robustness] `importGraph()` reads every JS/TS file of `repoFiles()`. A file that is deleted between `git ls-files` and the read (a test that writes a temporary file inside the repo while the real-repo test runs), or a tracked symlink to a folder, throws `ENOENT` or `EISDIR`, and `scope full` exits 2. — Suggestion: wrap each read in try/catch (a file that cannot be read has no outgoing links).

- [Performance] "When some file starts with `<candidate>/`" is a linear scan per candidate per text (about 450 JS files, thousands of texts, 3 or more candidates each). — Suggestion: build a Set of every folder prefix of `files` and `extra` once.

- [Tests] The "Deleted file" case (plan line 119) already exists at `suite-mark.selftest.mjs:912-918`. Say "keep" in place of "add", or make the new case different (for example a deleted file reached through a helper).

- [Scope] TS aliases (tsconfig `paths`) go beyond the proof cases of this repo. They help template users and are small, so they are acceptable, but they are the most likely place for a hidden parse defect. The plan has a bad-JSON case; also add an exact key with no `*` (Step 1 names it, the Tests do not).

### Edge cases the plan should address

- A bare `'..'` or `'../..'` in a helper two or more levels down (see Blocking 1). It decides whether the gate is scoped or close to full for every dashboard change.
- A folder text with a trailing `/` (normalize keeps it).
- A file that disappears or is a folder symlink between the file listing and the read.
- A changed file that is not JS (CSS, Markdown) and is reached only by a bare file name in a list (`features/index.mjs:28` `css: ['sidebar.css', …]`): no graph edge, so the name key decides. Say that this is intended.
- An exact `paths` key with no `*` in tsconfig.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one wrong folder: `test/dashboard-page-helpers.mjs`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): no outside consumers of `testsOf`/`scopedTests`, but the self-test case at `:1103` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only; `.claude/` copies left to the owner's upgrade)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: rules exist (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches; tests go through `check-slot.mjs`), but the grep step fails as planned (Blocking 2)

```
Update the plan at .plans/20261213-143747-scoped-gate-import-graph.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1, test the last part of the raw path text (before path.posix.normalize; for a comma run, the joined text) for the folder rule: no folder link when that last part is ".", ".." or empty after a trailing "/" is removed. The current "last part of the candidate" check never fires after normalize, so a bare '..' in apps/dashboard/test/dashboard-helpers.mjs:43 links to all of apps/dashboard/, against the Decisions bullet. In the Tests section, move the "'..' only" case two folders down (for example src/app/test/dots.test.js holds only '..'; add src/app/new.js → not listed), so that the case can fail. (evidence: plan lines 44 and 94; apps/dashboard/test/dashboard-helpers.mjs:43; apps/dashboard/features/watcher/watcher-helpers.mjs:23)
2. In Step 4 and in Affected files, also replace the self-test case "scope full --report: half or more of the test files since the mark still exits 1" (suite-mark.selftest.mjs:1103-1111), for example with "most test files since the mark exit 0 (no limit)". Write the new "no limit" asserts without the literal text "too many tests" (for example assert.doesNotMatch(res.stdout, /too many/)), so that the grep of Step 8 and How to verify finds nothing. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1109)

SHOULD FIX:
1. In Step 1, remove a trailing "/" from a candidate before the folder test ("some file starts with <candidate>/"), because normalize keeps it ('../features/' → 'apps/dashboard/features/'). (evidence: apps/dashboard/test/features.test.mjs:89)
2. Change the "Path text with commas" fixture so that it fails without the comma-run rule: the single text 'src' resolves against the root to the folder src/. Use a nested path that no single part resolves (for example lib/core/server.js with no root core/). (evidence: plan line 113)
3. Decide on, and write down, the over-match of a bare word that equals a root folder name ('skills', 'src', 'test'): either resolve a text with no "/" as a folder only against the file's own folder, or say in Decisions that this is accepted. (evidence: skills/bootstrap-project/scripts/render.mjs is imported by apps/dashboard/features/watcher/watcher-helpers.mjs:19)
4. Correct the claim "it never runs fewer" (plan line 42): with the name key only as a fallback, a file that the graph reaches drops today's name-key tests. State the trade-off, or add a real-repo assert that a page file (apps/dashboard/features/plans/plan-detail.js) still lists a test that today's name key lists (for example apps/dashboard/test/detail-sig.test.mjs).
5. In the Step 6 sentence, name the full test name rule of TEST_FILE_RE (also "_test.", "-test.", "-spec."), as the Decisions bullet says. (evidence: suite-mark.mjs:76)
6. Correct the path test/dashboard-page-helpers.mjs to apps/dashboard/test/dashboard-page-helpers.mjs in Context. (evidence: apps/dashboard/test/dashboard-page-helpers.mjs:57)
7. In Step 1, give each file read a try/catch (a file that cannot be read has no links), and build a Set of the folder prefixes once in place of a scan per candidate.
8. Say in Affected files that the template suite-mark.mjs (740 lines today) goes over 800 lines, or keep importGraph() small.
9. In the Tests section, mark the "Deleted file" case as an existing case to keep (suite-mark.selftest.mjs:912-918), and add a TS alias case with an exact key (no "*").

ADD THESE EDGE CASES:
- A bare '..' or '../..' in a helper two or more folders down: no folder link.
- A folder text with a trailing "/".
- A file that disappears between git ls-files and the read, or a tracked symlink to a folder.
- A non-JS changed file (CSS, Markdown) that is named only by a bare file name in a list (features/index.mjs css: [...]): the name key decides; say this is intended.

Do not change anything the validation did not flag.
```
