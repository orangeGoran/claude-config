**Validation round:** 5

## Plan validation: 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

TLDR: Almost every reference in the plan still matches current main: the exports, the render.mjs functions, the checklist sections and rows, the test helpers, the roadmap "Test line" line, changelog-validate.mjs and the allow rules. One fact moved and changes the plan's content. The Batched full suite work (commit 89a982ad, "the pipeline drops its Final run and batches the full suite") removed every caller of `suite-mark.mjs covers full`. So `pipeline.unitPaths` no longer makes any run skip. The plan's unitPaths effect text, its Example step 8 and the parent plan's "empty is a cost" reason are now wrong. Smaller drift: `needOf()` now keeps a reserve (2 cores per part, not 3) and render.mjs has 1727 lines.

### Blocking issues

- [Discrepancies / roadmap] The `pipeline.unitPaths` gap promises an effect that no longer exists. Plan lines 20, 26 and 124 (effect "the Final run of the unit suite always runs"; Example step 8 "The Final run of the unit suite can skip"). Current state:
  - `skills/bootstrap-project/references/contracts.md:284` says "no pipeline step calls `covers full` now: a pipeline run never runs "Test (full)" (the plans dashboard runs it as a batch)", and also says `scope full --only tests` has no pipeline caller.
  - `skills/bootstrap-project/references/checklist.md:84` ends with "a pipeline run does not use it now (the full suite runs as a batch)".
  - `docs/roadmap.md:42` (Batched full suite): the full unit suite runs as a batch on the branch tip, not at the end of each pipeline run.
  - `.plans/20261213-123700-batched-full-suite-parent.md:30`: plan 2 drops the Final run, and it is built (commit 89a982ad).
  - A grep for `unitPaths` and `covers full` outside suite-mark.mjs, its selftest, contracts.md, checklist.md and render.mjs finds nothing in `apps/`, `.claude/` or `skills/`. The dashboard's branch suite (`apps/dashboard/features/test-line/branch-suite*.mjs`) imports only `TEST_FILE_RE` and `normalizeFailed`.

  Why it breaks: the code would put a false effect string into `--gaps` and into the 💡 report row. The upgrade would also save and "prove" (with the step 5 Markdown scan) a value that no run reads, against `docs/roadmap.md`. The parent's reason for the four fields, "the rows where an empty value costs time on every run" (parent line 27), no longer holds for unitPaths.

  Fix: the lead (not the validator) picks one option, writes it into the parent plan with the reason, and the plan follows:
  - (a) Drop `pipeline.unitPaths` from `SUGGEST_FIELDS`. This removes step 5, the unitPaths tests and the unitPaths items of steps 12 and 13, and changes the Example to 3 gaps.
  - (b) Keep it with a true effect, for example "no pipeline step reads it now; `suite-mark.mjs covers full` exits 2 without it". Also drop "The Final run of the unit suite can skip" from Example step 8.

  This is not an owner decision (1A–5A do not cover the field list; it is a lead-chat "safe choice"), so no owner question is necessary.

### Non-blocking concerns

- [Discrepancies] Example step 8 uses old `needOf()` numbers. The plan says "each part needs 3 cores (budget 10, `needOf()`): 3 parts start at once and the fourth starts when a part ends". Current `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:290-304` computes `suiteBudgetOf(10)` = 8 and `needOf({shards: 4})` = max(2, ceil(8/4)) = 2, so all 4 parts start at once. The same step says "In the next pipeline run", but Test (full) now runs as the dashboard's batch / branch suite. Suggestion: fix both.
- [Discrepancies] The shards effect "the unit suite is one ticket that waits for the whole core budget" (plan line 18, and parent line 13) is now the suite budget: the core budget minus a reserve of up to 2 (`check-slot.mjs:285-292`, commit 77fd6dc6). Suggestion: "… waits for the suite budget (the core budget minus the reserve for single-file runs)".
- [Estimates vs measurements] "`render.mjs` has 1721 lines (`wc -l`)" (plan line 67). `wc -l` now gives 1727. The argument (over 800 lines, `BIG_LINES = 800` in `.claude/scripts/big-file-guard.mjs:36`) still holds. Update the number.
- [Docs] `contracts.md:296` lists the modes that render with parts off ("`--upgrade`, `--status`, `--rehash` and `--set`"). Step 10 makes `--gaps`, `--take`, `--decline` and `--line-free` lenient too, but step 11 does not update this paragraph. Add it to step 11.
- [Reference implementation] Step 5 copies `TEST_EXT_RE` by hand. The template `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:84` exports the same expression. Its CLI is guarded (`:1034`), and `apps/dashboard/features/test-line/branch-suite.mjs:12` already imports `TEST_FILE_RE` from it. Importing it (as suggest.mjs already does with the template check-slot.mjs) avoids a second copy. This applies only if the unitPaths gap stays.
- [Test data] The commit in the CLI setup uses `-c user.name=Ana -c user.email=ana@example.test`. `test/bootstrap-project-helpers.mjs:190` already exports `GIT_ID` (`Ana Example`, `ana@example.test`). Use it (follow the existing pattern).
- [Scope note, no change asked] A new "find yourself" row exists since the plan was written: `pipeline.unitTestFiles` (checklist.md:85, contracts.md:285, commit e5277b94). The parent's field list does not name it. This is fine as scope. The fixture answers keep the example's `unitTestFiles: ["^src/.*\\.(test|spec)\\.ts$"]` (bootstrap.example.json:198), which is valid, so the tests are not affected.
- [Performance] `--json` (also the `--upgrade --json` call of `upgrade-run.mjs:832`) now runs `findGaps()`. When the unitPaths gap stays, that reads every tracked code file up to 1 MB each on every call. A large monorepo makes each upgrade-run render slower. The try block keeps it safe but not fast. Consider a cap on the total bytes or the file count, with "counts as one that names it" past the cap.

### Edge cases the plan should address

- Test workers take waiting parts (commits 3d571f2d, dc0f00a6). When `<pool>/remote.json` is live (`check-slot.mjs:898`, `:1283`), a part that waits locally can run on another computer. On a machine where the 4 parts do not all fit in the suite budget, the parts run can then use another machine's speed. `--line-free` reads only the local line and load, so the time compare is not "this machine, free". The plan should say what the proof does here. For example, it runs the parts with `CHECK_SLOT_NO_REMOTE=1`; note that such an env prefix needs its own allow rule or an owner approval in the chat. Or it marks the speed "not judged: parts ran on a test worker" when the run output says "sent to".
- The test count of a parts run where a part ran on a test worker: confirm the runner output of a remote part reaches the local output, so the count compare (step 13 (c) 2) can read it. Not verified in this review.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Exports `lineTickets`, `liveOldSlots`, `poolDirOf`, `DEFAULT_STALE_MS` and `needOf` are at check-slot.mjs:646, 629, 177, 165 and 299. `machineCores` is at test-line.mjs:18. render.mjs has `checkParams` :133, `getPath`/`setPath` :363-372, `OWNER_VALUES` :392, `ownerValues` :428, `partsOff` :437, `unusedParts` :481, `setValues` :1512, `main` :1597, `lenient` :1629 and `firstPlanTs` :1667. suite-mark.mjs has `unitPathsOf` :365, `TEST_FILE_RE`/`TEST_EXT_RE` :82/84 and exit 2 :976. The test helpers `bootstrapRepo()` :25 and `node()` :14 exist. The checklist has the section "Upgrade report" :138 (items 1–9, decision = 6, reply = 9, example reply :200), "The summary (one message, after the questions)" :108 and the rows :81/:84. The roadmap "Test line" line is :49. `changelog-validate.mjs --base` prints PASS/FAIL. Exceptions: the line count (1727) and the needOf example.
- [x] Reference implementation mirrored, deviations justified.
- [x] Breaking changes for changed symbols listed (consumer search done). `--json` readers: upgrade-run.mjs:832-835 (`files`, `pending`). `--status`: settings/routes.mjs:104. `checkParams` callers: register.mjs, verify.mjs.
- [x] Wiring & registration matches the code.
- [ ] Scope stays inside the goal; no open decision is taken silently. The unitPaths gap no longer fits the parent's "empty is a cost" rule (blocking item).
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no HTTP API; CLI success and refusal cases are listed).
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected (`test/*.test.mjs` is in the `npm test` glob, package.json:10).
- [ ] Docs: current state only respected. The planned effect text and Example step 8 describe a Final run that no longer exists.
- [x] Contracts respected (no shared contract source).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `Bash(node .claude/scripts/check-slot.mjs *)` is at settings.json:38 and in RUN_EXTRA_ALLOW. `Bash(grep *)` is at :25. `Bash(node .claude/scripts/changelog-validate.mjs*)` is at :49. No deny rule matches. Every test run goes through check-slot.mjs.

### Parent plan (context only)

`.plans/20261213-002653-bootstrap-suggest-values-parent.md` needs a change because of what moved:
- Line 13: "the full unit suite is one test-line ticket that waits for the whole core budget" should say the suite budget. "the Final run of the unit suite never skips" is stale: the Final run is gone.
- Line 27, "Which rows": the reason "an empty value costs time on every run" no longer holds for `pipeline.unitPaths`. Record option (a) or (b) of the blocking item here.

```
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. The Final run of the unit suite no longer exists, and no pipeline step calls `suite-mark.mjs covers full` now, so `pipeline.unitPaths` makes no run skip. Choose one option, write it with the reason into the parent plan (.plans/20261213-002653-bootstrap-suggest-values-parent.md, the Goal paragraph and the "Which rows" decision), and make the plan follow it. (a) Remove `pipeline.unitPaths` from SUGGEST_FIELDS: drop step 5, the unitPaths gap of step 6, the unitPaths tests, the unitPaths sentence of step 12 and the unitPaths parts of step 13, and make the Example show 3 gaps. (b) Keep it with a true effect, for example "no pipeline step reads it now; suite-mark.mjs covers full exits 2 without it". In both cases, remove "the Final run of the unit suite always runs" (Example step 2, step 6) and "The Final run of the unit suite can skip" (Example step 8). (evidence: skills/bootstrap-project/references/contracts.md:284; skills/bootstrap-project/references/checklist.md:84; docs/roadmap.md:42; .plans/20261213-123700-batched-full-suite-parent.md:30)

SHOULD FIX:
1. Fix Example step 8. With budget 10, the suite budget is 8 and each of 4 parts needs 2 cores, so all 4 parts start at once. Say "the next batch run of the full suite", not "the next pipeline run". (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:290-304)
2. Change the shards effect text from "waits for the whole core budget" to "waits for the suite budget (the core budget minus the reserve for single-file runs)". (evidence: check-slot.mjs:285-292)
3. Update the render.mjs line count in the Deviations to 1727 (wc -l). (evidence: skills/bootstrap-project/scripts/render.mjs)
4. In step 11, also update the contracts.md paragraph that lists the modes that render with parts off, so that it names --gaps, --take, --decline and --line-free. (evidence: skills/bootstrap-project/references/contracts.md:296)
5. If the unitPaths gap stays, import TEST_EXT_RE from ../templates/core/dot-claude/scripts/suite-mark.mjs instead of copying it. (evidence: templates suite-mark.mjs:84 and :1034; apps/dashboard/features/test-line/branch-suite.mjs:12)
6. Use GIT_ID of test/bootstrap-project-helpers.mjs for the base commit of the CLI setup. (evidence: test/bootstrap-project-helpers.mjs:190)
7. If the unitPaths gap stays, cap the total bytes or the file count of the code-file scan, because --json (also upgrade-run.mjs) runs findGaps() on every call. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:832)

ADD THESE EDGE CASES:
- Test workers: with a live <pool>/remote.json, a waiting part can run on another computer, so the parts time is not a measure of this machine. Run the timed parts with CHECK_SLOT_NO_REMOTE=1 (it needs an allow rule or an owner approval), or report "speed not judged: a part ran on a test worker" when the output says "sent to". (evidence: check-slot.mjs:898, :1283)
- Count compare with a remote part: confirm that the test count of a part that ran on a test worker reaches the local output, or treat a count that cannot be read as a failed proof (step 13 (c)).

Do not change anything the validation did not flag.
```

.plans/.validations/20261213-002653-bootstrap-suggest-values-validation-claude-5.md
