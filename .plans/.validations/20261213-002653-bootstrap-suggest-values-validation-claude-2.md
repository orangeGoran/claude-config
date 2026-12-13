**Validation round:** 2

## Plan validation: 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

The round-1 fixes landed. I checked F1, F2, F3, F5, F6, F9, F11, F12, F13, F15, F16 and F17 against the code, and they are correct. Two new problems give wrong work, and each has a local fix: (1) on a fresh setup, `--take` writes repo files before Step 2. (2) The rollback of step 13c can overwrite files that the owner merged by hand. The other findings are should-fix items or nits.

### Blocking issues

- [Edge case / wrong flow] On a fresh setup (step 13a), `--take` writes repo files before the Step 2 render. In adopt mode it also lists the existing files as `mergeByHand`. Evidence: `render.mjs:1548`, where `setValues()` (and so `writeValues()`) writes every file that does not exist yet (`if (cur === null) { res.written.push(p); writes.push(after); ...}`). A file that exists and differs from both renders goes to `mergeByHand` (`render.mjs:1556`). `renderHash` is set only by `--apply` (`render.mjs:1694`), so before the first apply `outdated` is always true (`render.mjs:1566`, `1584`). Why it breaks: in new mode, `--take stack.commands.test` writes `AGENTS.md` (and every other file that the command changes) before the owner sees the Step 2 file list. In adopt mode, the repo's own `AGENTS.md` and skills come back as `mergeByHand`, and step 13b then tells the skill to merge them by hand. That merge is the job of Step 2's feature-by-feature compare. The fresh-setup test (End-to-end tests, "A fresh setup flow") takes only `pipeline.unitPaths`, which no template renders (grep: only `suite-mark.mjs` reads it), so the test cannot see the problem. The order of step 13a also conflicts with `SKILL.md:37`: the "find yourself" summary comes before the `render.mjs <repo>` check, but 13a adds the gaps to the summary after the check. Fix: when `answers.renderHash` is missing (the setup was never applied), `--take` writes only the answers file and prints empty `written`, `mergeByHand` and `config` lists, because the Step 2 render makes the files. Say in 13a exactly where in Step 1 the `--gaps` rows go: run the check, then `--gaps`, then the summary with the gaps, then `--take` after the OK. Then the normal Step 2 render follows. Add a test: a fresh repo with no `--apply`, then `--take stack.commands.test,...`, gives exit 0, `bootstrap.json` changed, and no `AGENTS.md` in the repo.

- [Edge case / data loss] The rollback of step 13c runs `render.mjs <repo> --upgrade --apply <the paths that --take wrote>`. That is correct for the `written` paths. But the step runs "after every `mergeByHand` path is merged", and for those paths the rollback has no correct path. When an implementer also puts the hand-merged paths into `--apply`, the plain template render overwrites the project text that the merge kept. `--apply <list>` writes the whole render (`render.mjs:1681-1689`). Step 13b also says "a different value → put the old values back" with no method at all. Fix: (a) In 13b, run `--gaps` again just before `--take` and compare those suggestions with the table. A difference stops before any write, so that case needs no rollback. (b) In 13c, name the rollback per kind: the `written` paths get `--apply` after the old values are back in `bootstrap.json`. Each hand-merged `mergeByHand` path gets the merged lines removed by hand (the `after` → `before` diff of the stage folders). Never put a `mergeByHand` path into `--apply`.

### Non-blocking concerns (should fix)

- [Steps / order] Step 13c says the proof starts "after every `mergeByHand` path is merged" and then says "run … once before `--take`". The "before" run must happen in 13b, between the apply and `--take`. Evidence: plan Steps 13b and 13c; the Goal example step 4 has the correct order. Suggestion: move the "before" run into 13b as its own sentence: "apply → before run → --take → merges → after run".

- [Edge case / suggestion] Arguments after the script name are lost. Step 3 resolves `<pm> test` and `<pm> run <name>` to the script body. Step 4 then builds `<exec> <words> <flags> <rest>` from the body only, so a command such as `pnpm test -- --ci` or `npm run test:unit -- --runInBand` loses `--ci`, or loses a worker limit. Evidence: plan Steps 3 and 4. Step 4 also does not say whether `testScoped` = `pnpm test -- <file>` is resolved (Step 3) or refused. Suggestion: append the extra arguments of the command (after an optional `--`) to `rest`, and check them for limit flags too. Write the `testScoped` rule for both forms, and add one test case for each.

- [Edge case / reason text] A command of a runner that is not in `RUNNERS` (`pytest -n 4`, `cargo test`, `swift test`, `go test ./...`) gets the reason "the script calls another script or its own wrapper". That text is wrong for these runners. `checklist.md:81` names `pytest -n <workers>`. `bun test` also matches the `<pm> test` pattern and would resolve to a package script, but bun has its own runner. Suggestion: add the reason "no known runner (jest, vitest, node --test, playwright test)" for a bare command that is not a package script. Resolve package scripts only for `npm`, `pnpm` and `yarn`.

- [Edge case / worker limit] A config file named by a flag is not read. The worker limit search reads only the root default config files. `jest --config jest.unit.config.ts`, `vitest --config vitest.unit.ts` and `vitest.workspace.*` can hold `maxWorkers`, and the suggestion would then override the project's own limit (a CLI flag wins). Evidence: plan Step 1 (config files per runner) and `checklist.md:81` ("leave it out when the project limits its workers itself"). Suggestion: also read the file that `--config` or `-c` names in the body, and add one test.

- [Unit paths / checklist rule] The suggested lockfile pattern can make every run covered. `checklist.md:84` says that a lockfile changed by the version bump (for example `package-lock.json`) "makes every run covered, which is safe but never skips". `suite-mark.mjs` masks the version only in `changelog.versionFile` (`suite-mark.mjs:166-206`), not in the lockfile. So the Vitest case (`package-lock.json`) gets a `unitPaths` suggestion that never skips when the project raises its version in the lockfile. Suggestion: when `changelog.versionFile` is set and the lockfile is `package-lock.json`, add a note to the gap ("package-lock.json changes with each version raise: the Final run never skips") so that the owner sees it in the 💡 row. Keep the pattern itself (conservative).

- [Tests / fixture] The CLI fixture keeps values that block the expected gaps. The CLI cases use `bootstrapRepo()` "plus the Jest files". `bootstrapRepo()` writes the example answers, which have `unitPaths`, `e2ePaths` and `shards: { full: 1, e2e: 1 }` (`bootstrap.example.json:172-198`), and a `package.json` with `"test": "node --test"` (`test/bootstrap-project-helpers.mjs:30`). With those values, `--gaps` cannot list "the 4 gaps", and the shards gap does not exist. Suggestion: say that the CLI fixture calls `bootstrapRepo((p) => { delete p.pipeline.unitPaths; delete p.pipeline.e2ePaths; delete p.pipeline.shards; p.stack.commands.testScoped = 'pnpm exec jest <file>'; return p; })`, then writes the Jest `package.json`, `pnpm-lock.yaml` and the test files, and runs `git add -A`.

- [Template / lane check] Affected files has backticked symbols. The `suggest.mjs` item puts symbols in backticks (`SUGGEST_FIELDS`, `RUNNERS`, `SHARD_DEFAULT`, `SHARD_MIN_FILES`, `repoFacts()`, `findGaps()`). `.claude/skills/skill-1-plan/SKILL.md:180` says: "only the path in backticks: the lane check counts each backtick span with no space as a path". Suggestion: remove those backticks.

- [Consistency] Two lists do not match the code or the steps. (1) The unit test count regex `\.(test|spec)\.[cm]?[jt]sx?$` differs from the repo's own notion of a test file, `TEST_FILE_RE = /(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$/` in `suite-mark.mjs:69` (used by `scope full`). Files under `__tests__/` and `foo_test.ts` files are not counted. Suggestion: mirror `TEST_FILE_RE` and `TEST_EXT_RE`, or say why not. (2) The Goal example's `unitPaths` list leaves out `^\.claude/` and `^\.gitignore$`, which Step 5 includes (a bootstrapped repo tracks both). Suggestion: correct the example or add those exclusions to Step 5.

### Nits

- Step 12c names "item 9", but after the new 💡 item (inserted after item 6, `checklist.md:152`) the reply line becomes item 10. Step 12 also does not add a 💡 table to the example block (`checklist.md:161-199`). Add one short example table so the format is clear.
- Step 13b runs `--take` and then `--decline`. Say this order explicitly: a `--decline pipeline.shards.full` before the `--take` changes the computed `stack.commands.test` suggestion (no `--shard`), so the printed `take` value differs from the table.
- `node --test --test-concurrency` and `--test-shard` need Node 20.10+ and 20.5+. AGENTS.md lists Node 18+ as the stack minimum. The proof run catches an old Node, but the report row could name the Node version.
- `findGaps()` must skip a non-string `stack.commands.*` value. `checkParams()` lets it pass (`render.mjs:197`) and `--json` now calls `findGaps()` in `upgrade-run.mjs:832`, so a throw there breaks the unattended upgrade. Add this to the "never throws" rule and to the tests.

### Edge cases the plan should address

- A fresh setup with no `--apply` yet: `--take` must not write repo files (see blocking 1).
- A rollback after a hand merge: the `mergeByHand` paths must not be re-applied (see blocking 2).
- Arguments after the package script name (`pnpm test -- --ci`, `npm run test:unit -- --runInBand`).
- A runner that is not in the table (`pytest`, `cargo test`, `bun test`): the reason text.
- A config file named by `--config` that holds a worker limit.
- A non-string command value in the answers (`findGaps()` must not throw in `--json`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `OWNER_VALUES`, `ownerValues()`, `partsOff()`, `setValues()`, `checkParams()` shard and path rules, `main()` lenient and `firstPlanTs`, `needOf()`, `shardCount()`, `NO_WORKERS`, `unitPathsOf()`, `bootstrapStatus`, the `upgrade-run.mjs:832-835` reads, `BIG_LINES = 800`, the `npm test` glob, and the roadmap "Test line" entry.
- [x] Reference implementation mirrored, deviations justified.
- [x] Breaking changes for changed symbols listed (consumer search done: `--json` consumers in `test/` and `upgrade-run.mjs`; `--status` in the dashboard settings and watcher).
- [x] Wiring & registration matches the code (`suggest.mjs` is reached by the dashboard only through `render.mjs`).
- [x] Scope stays inside the goal; no open decision is taken silently.
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope. No HTTP API. The CLI cases cover success and refusals, but the fixture is under-specified and there is no fresh-setup file-write case.
- [x] Restart after dashboard changes respected (Open items).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected (no shared contract source).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json`. No direct test runner call.

```
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make --take on a never-applied setup (no renderHash in the answers) write only the answers file and print empty written, mergeByHand and config lists, so the Step 2 render makes the files. Rewrite step 13a as: render check, then --gaps, then the Step 1 summary with the gaps, then --take after the OK, then Step 2. Add a CLI test: a fresh repo with no --apply, --take stack.commands.test,... gives exit 0, bootstrap.json changed, no AGENTS.md written. (evidence: skills/bootstrap-project/scripts/render.mjs:1548, :1556, :1566, :1694; skills/bootstrap-project/SKILL.md:37)
2. In 13b, run --gaps again just before --take and stop with no write when a suggestion differs from the table. In 13c, define the rollback per kind: put the old values back in bootstrap.json, then --upgrade --apply only the paths in written; remove the hand-merged lines of each mergeByHand path by hand (the after-to-before stage diff); never pass a mergeByHand path to --apply. (evidence: render.mjs:1681-1689; plan Steps 13b and 13c)

SHOULD FIX:
1. Move the "before" proof run into 13b, between the apply and --take; 13c keeps only the "after" run and the pass rule. (evidence: plan Step 13c vs Goal example step 4)
2. In steps 3 and 4, keep the arguments after the package script name (after an optional --) in rest, and check them for limit flags; say how testScoped = "pnpm test -- <file>" is handled; add tests. (evidence: plan Steps 3-4)
3. Resolve package scripts only for npm, pnpm and yarn; give a bare command of an unknown runner (pytest, cargo test, bun test) the reason "no known runner (jest, vitest, node --test, playwright test)". (evidence: references/checklist.md:81)
4. In the worker-limit search, also read the config file that --config or -c names in the body; add one test. (evidence: references/checklist.md:81)
5. When changelog.versionFile is set and the lockfile is package-lock.json, add a note to the unitPaths gap that the Final run never skips; keep the pattern. (evidence: references/checklist.md:84; .claude/scripts/suite-mark.mjs:166-206)
6. Specify the CLI fixture: bootstrapRepo(edit) deletes pipeline.unitPaths, e2ePaths and shards and sets testScoped, then writes the Jest package.json, pnpm-lock.yaml and the test files, and runs git add -A. (evidence: references/bootstrap.example.json:172-198; test/bootstrap-project-helpers.mjs:30)
7. Remove the backticks around the symbol names in the Affected files item of suggest.mjs. (evidence: .claude/skills/skill-1-plan/SKILL.md:180)
8. Mirror TEST_FILE_RE and TEST_EXT_RE of suite-mark.mjs for the unit test file count, or say why not; make the Goal example's unitPaths list match Step 5 (^\.claude/, ^\.gitignore$). (evidence: .claude/scripts/suite-mark.mjs:69, :343)

NITS:
1. Step 12c: the reply line becomes item 10 after the new 💡 item; add a short 💡 table to the example block. (evidence: references/checklist.md:152-199)
2. Step 13b: say explicitly that --take runs before --decline.
3. Name the Node 20.10+ need of --test-concurrency in the node --test suggestion or its report row.
4. findGaps() skips a non-string stack.commands value and never throws, because --json now calls it in upgrade-run.mjs:832; add a test. (evidence: render.mjs:197)

ADD THESE EDGE CASES:
- Fresh setup with no --apply: --take writes no repo file.
- Rollback after a hand merge: no mergeByHand path is re-applied.
- Arguments after the package script name (pnpm test -- --ci).
- An unknown runner (pytest, cargo test, bun test): the reason text.
- A --config file that holds a worker limit.
- A non-string command value in the answers: findGaps() does not throw.

Do not change anything the validation did not flag.
```
