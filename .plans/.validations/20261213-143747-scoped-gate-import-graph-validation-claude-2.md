**Validation round:** 2

## Plan validation: 20261213-143747-scoped-gate-import-graph.md

**Verdict:** NEEDS REWORK

TLDR: Most of the round-1 edits hold. One rule is still wrong: the folder-link rule lets a plain `'/'` text (as in `split('/')`, `join('/')` or `get('/')`) link every file below every parent folder of the file. `apps/scout/scout.mjs` and `apps/dashboard/test/dashboard-helpers.mjs` both hold `'/'`, so two of the real-repo asserts would fail, and the graph would link almost everything under `apps/`. Three CLI unit cases can also pass when their rule is missing, because the name key still lists the test.

### Blocking issues

- [Edge cases / Discrepancy] **A `'/'` text links whole parent folders.** The folder rule (plan:46, plan:97) has three conditions: the text holds a `/`, the raw last part (after the trailing `/` is removed) is not `.` or `..`, and the candidate folder is in the folder Map. For the text `'/'` the last part is the empty text, which passes the second condition. Step 1 joins the text to the file's folder and to each parent folder, and only the repo root and `.` are dropped. So `'/'` in `apps/scout/scout.mjs` gives the folders `apps/scout` and `apps`, which means every file below `apps/`. Evidence: `apps/scout/scout.mjs:57` `.split('/')`, `:61` `.join('/')`, `:354` `'/'`; `apps/dashboard/test/dashboard-helpers.mjs:262` `get('/')`; `apps/dashboard/server.mjs:206`, `:543`, `:656`. What breaks:
  (a) The real-repo case at plan:136 ("`dashboard-helpers.mjs` is not a direct importer of `sprint-issue.mjs`") fails, because `'/'` resolved against the parent folder `apps/dashboard` folder-links `apps/dashboard/features/sprints/sprint-issue.mjs`.
  (b) The assert at plan:138 ("the files of `apps/scout/test/` are not in the `watcher.mjs` list") fails. `apps/scout/test/scout.test.mjs:16` imports `../scout.mjs`, which then folder-links `apps/dashboard/features/watcher/watcher.mjs` through `apps`.
  (c) `server.mjs` becomes an importer of every file below `apps/`, so a change to any file there selects every test that starts the server. This is the "select all" result that plan:138 is meant to catch.
  A template literal part such as `` `/${slug}` `` (plan:96 keeps a part that ends with `/`) has the same defect.
  Fix: a folder link needs a last part that is not empty (after the trailing `/` is removed) and is not `.` or `..`. Also skip the folder link for a text that starts with `/`. Add a unit case: `src/feature/split.js` holds `x.split('/')` and is not an importer of `src/feature/orders.js` (assert on `importGraph()`).
- [Tests / verify cannot fail] **The "Folder text" CLI case cannot fail.** plan:120 says "add `src/feature/new.js` … (CLI; the text holds no `new`)". But the test text is `new URL('../src/feature/', import.meta.url)`, and that text holds `new`. `nameKey('src/feature/new.js')` is `new` (3 characters, `suite-mark.mjs:393-405`), and `testsOf()` matches it case-sensitively with `includes` (`suite-mark.mjs:438`). So without the folder rule, the graph finds no test, the name-key fallback lists `test/features.test.js`, and the case still passes. Fix: use a name that is not in the text, for example `src/feature/tax.js`, or assert on `importGraph()`.

### Non-blocking concerns

- [Tests / verify cannot fail] **The "money" case (plan:123) and the TS alias `@app/user` case (plan:124) pass without their rules.** `test/money.test.ts` holds `'../src/money.js'`, and `test/user.test.ts` holds `'@app/user'`. These texts hold the name keys `money` and `user`. Without the `.js`→`.ts` swap or the alias rule, the graph finds no test, and the name key lists the test anyway. The "string value with `//` or `/*`" sub-case (plan:124) has the same gap when it asserts through the CLI. Suggestion: assert these three on `importGraph()`, as plan:116 already does for the mechanics cases. The `cart`/`index` case can fail: its name key is `index`, and the test text does not hold `index`.
- [Over-match] **The parent-folder resolve also folder-links `..` texts.** `apps/dashboard/features/watcher/watcher-helpers.mjs:343` `path.join(path.dirname(SCRIPT), '..', '..', 'skills', 'bootstrap-project')` joins to `../../skills/bootstrap-project`. Against the parent folder `apps/dashboard`, this gives `skills/bootstrap-project`, which is a folder. So every watcher test becomes an importer of every bootstrap-project template file. In the same way, `dashboard-helpers.mjs:336` `'..', 'plans-mac'` against `apps/dashboard` gives a link to all of `apps/plans-mac`. This only runs more tests, but it weakens "the gate is precise". Suggestion: take folder links only from the file-folder and root candidates, or use the parent-folder resolve only for a text that does not start with `.`.
- [Over-match] **A comma run of array words becomes a path.** For example, `['-title', 'Scout', '-message']` (`scout.mjs:354`) or a list `['features', 'page']` becomes `features/page`, which can be a folder link. This is harmless in this repo today. Name it as a known over-match in the decision at plan:43.
- [Clarity] **The walk does not say if it continues past a test file it reaches** (plan:100). An example is test A importing test B (`test/use.test.js` imports `./shared.test.js`, selftest:1176). Say "the walk continues through test files too".
- [Clarity] **Step 4's "5 of 7 test files import the changed file → 5 files listed"** is not exact. The fixture also changes `src/app.js`, which `src/app.test.js` reaches. With 5 fillers that import `shared.js`, the result is 6 files. Write it as "4 fillers import `src/feature/shared.js`; with `src/app.test.js` (for `src/app.js`) that is 5 of 7".
- [Clarity] **A text that starts with `/`** (`'/api/state'`, `'/page/js/main.js'`) resolves against the root and the parent folders, as the plan is written now. Say whether that is wanted (`dashboard-helpers.mjs:262` `'/page/js/main.js'` then links `apps/dashboard/page/js/main.js`, which is correct).

### Checked and correct

- Replaced case at selftest:953 (`too many tests: 5 of 7`, and the "exactly half" sub-case at :960-966): the replacement drops both, and no literal `too many tests` text stays.
- Replaced case at selftest:1103: the new flow is as written. Since the mark, there are 4 changed fillers and `src/other.js`. The filler text `"filler other"` holds white space, so it is no path text. The graph finds no importer of `src/other.js`, so the name key `other` matches the 4 fillers, and the result is `SINCE(4, 5)` with 4 fillers listed.
- The NOTES.md case (selftest:890-897): `read('NOTES.md')` resolves from the root to `NOTES.md`, so it is now selected. The plan updates it.
- The `src/ab.js` case (selftest:870-877): `'../src/ab'` plus `.js` is a graph link. The plan updates it.
- Other existing scope and flaky cases still pass under the new rules. I checked selftest:814, 824, 844, 862 (billing), 880 (alpha/beta: the root resolve of `skills/alpha/SKILL.md`), 904-936 (deleted file as `extra`; deleted test), 938 (e2e importers are not unit tests, so the name key `orders` finds none), 969, 981, 1007, 1022 (26 files), 1038, 1060 (`SINCE(1, 2)`), 1082, 1127, 1235, 1296-1358. The fixture texts hold no `'/'`, and a test-name text such as `"app"` links `src/app.js`, which is the same result as today.
- New `importGraph()` cases: "Path text with commas", "Bare words", "Parent folder resolve", "Through another file", "Mixed graph and non-JS", "Fallback (other.test.js)" and "Loop" each fail when their rule is missing.
- Real-repo facts: 17 `watcher-*.test.mjs` files (20 `*.test.mjs` files in the folder). 16 of them import `watcher-helpers.mjs`, whose line 23 holds `'..', '..', 'server.mjs'`. `watcher-context-cleanup.test.mjs:6` holds `'watcher.mjs'` (a direct link). The chain is `server.mjs:43` → `features/index.mjs:25` → `features/watcher/index.mjs:1` → `./watcher.mjs`. `dashboard-page-checklist.test.mjs:29` and `apps/dashboard/test/dashboard-page-helpers.mjs:57` hold the `panel.js` URLs. `apps/dashboard/test/features.test.mjs:89` holds `'../features/'`, and `:108` holds `` `../features/${name}/` ``.
- Symbols and lines: `testsOf()` :414, `scopedTests()` :451 with the limit line at :475 (`testFiles` is used only there), the header at :32-37, `TEST_FILE_RE` :76, `nameKey()` :393, `helperTests()` :487, `flakyFiles()` :555. `wc -l` gives 740. The explicit-import check is at `test/bootstrap-project-pipeline-skill.test.mjs:333-345`. The skill-2-implement Step 3 item 3 is at :38. The Codex bullet text `with the files of the step (` is at pipeline-implement :18. No test asserts either skill sentence.
- Commands: `check-slot.mjs one` takes more than one path (`check-slot.mjs:6`). The allow rules exist in `.claude/settings.json`: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`. No deny rule matches. The Step 8 grep can pass: only the two suite-mark files in `skills/bootstrap-project` hold that text today.

### Edge cases the plan should address

- A text that is only `/`, or a template part that is only `/` — it must link no folder (see blocking issue 1).
- A text that starts with `/` (URL routes in tests) — it gives root and parent-folder candidates.
- A run of array words that joins into an existing folder path — it gives an over-match folder link.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (three CLI cases cannot fail; two real-repo asserts would fail under the folder rule as written)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-143747-scoped-gate-import-graph.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the folder-link rule (Decisions "A path text that names a folder…" and Step 1 "Resolve a text"): a folder link needs the raw last part of the text, after a trailing "/" is removed, to be non-empty and not "." or "..", and the text must not start with "/". The same applies to the template-literal part before "${". Add an importGraph() unit case: src/feature/split.js holds x.split('/') and is not an importer of src/feature/orders.js. Today "'/'" in apps/scout/scout.mjs:57,61,354 and apps/dashboard/test/dashboard-helpers.mjs:262 folder-links all of apps/ through the parent folders, so the real-repo asserts of the Tests section (dashboard-helpers not a direct importer of sprint-issue.mjs; apps/scout/test not in the watcher.mjs list) would fail. (evidence: apps/scout/scout.mjs:57, apps/dashboard/test/dashboard-helpers.mjs:262, apps/scout/test/scout.test.mjs:16)
2. In the "Folder text" unit case, use a changed file whose name key is not in the test text (for example src/feature/tax.js), or assert on importGraph(). The text new URL('../src/feature/', …) holds "new", so the name-key fallback lists the test without the folder rule and the case cannot fail. (evidence: suite-mark.mjs:393-405, :438)

SHOULD FIX:
1. Assert the "money" (.js→.ts swap) case, the "@app/user" alias case and the "string value with // or /*" sub-case on importGraph(), not through the CLI: the name keys "money" and "user" are in the test texts, so the CLI lists them without the rule. (evidence: plan Tests section, suite-mark.mjs:438)
2. Take folder links only from the file-folder and root candidates, or use the parent-folder resolve only for texts that do not start with ".": '..','..','skills','bootstrap-project' in watcher-helpers.mjs:343 now folder-links all of skills/bootstrap-project/ through the parent folder apps/dashboard. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:343, apps/dashboard/test/dashboard-helpers.mjs:336)
3. Say in Step 2 that the importer walk continues through the test files it reaches. (evidence: suite-mark.selftest.mjs:1176)
4. In Step 4, write the replacement setup exactly: 4 fillers import src/feature/shared.js; with src/app.test.js (for src/app.js) that is 5 of 7 listed. (evidence: suite-mark.selftest.mjs:953-959)
5. Name the over-match of joined array words (['features', 'page'] → features/page) in the "graph reads only JS and TS files" decision. (evidence: apps/scout/scout.mjs:354)

ADD THESE EDGE CASES:
- A text that is only "/" (split('/'), get('/')) or a template part that is only "/" links no folder.
- A text that starts with "/" (URL routes) and how it resolves.
- A run of array words that joins into an existing folder path.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
