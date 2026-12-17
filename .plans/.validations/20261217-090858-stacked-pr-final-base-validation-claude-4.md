**Validation round:** 4

## Plan validation: 20261217-090858-stacked-pr-final-base.md

**Verdict:** APPROVE WITH CHANGES

The round-3 edits are correct and reach every section that they need to reach. There are no blocking issues. Two small text fixes remain: a broken sentence in the Old data part of Context, and the roadmap step, which is already done in the working tree.

### Blocking issues

None.

### Round-3 edits checked

- `stackHold(proj, n, head)`: step 7 declares it with `head` and calls it as `stackHold(proj, n, b.head)` in runPrAction() `merge`, after the method check and the 40-hex head check (routes.mjs:323-324) and before `ctx.buttonMerged.set` (routes.mjs:328). The compare path `compare/<merge_commit_sha>...<head>` has the same form as `behindBy` (routes.mjs:253). The scope bug of round 3 (X-B1) is fixed.
- `baseRefName: .base.ref` in STACK_HEAD_JQ (step 6) and the rule "PR base starts with `auto/` → no hold" (step 7, bullet 2) agree with each other, with the Old data sentence (plan line 36) and with the test at plan line 132.
- Report read: step 7 bullet 3 reads the report inside a try, as `runBase()` does (routes.mjs:407). With no autoRunsDir, `path.join(undefined, …)` throws inside the try and gives empty text. The `PROJ` test (routes-github.test.mjs:73 has no autoRunsDir) covers this case.
- Body fallback next to a report that has no Stacked on line: the rule is in step 7 ("else bodyStackedOn()") and the test is at plan line 131. A same-repo head is checked first, so only a person with push access can write the body. The fallback can only add a hold.
- `baseMergeText(number, compare)`: step 6 gives `ahead`/`identical` → null, null → "Cannot check …", and any other answer → "does not have that merge yet". Step 7 passes `{}` for a bad sha (no compare read) and null for a failed read or bad JSON. The unit test (plan line 128) and the route tests (plan line 130) check both paths. The two paths are kept apart in every place.
- New tests: the compare path order (plan line 129), the bad sha with no compare read (plan line 130) and the old PR on an `auto/` base (plan line 132) are all present.
- How to verify: changelog-validate is removed. Step 14 relies on `/changelog-entry`, and `.claude/skills/changelog-entry/SKILL.md:66` runs the validator, as `changelog.d/AGENTS.md:8` asks. Each of the 6 commands uses `check-slot.mjs one`, which matches the allow rule `.claude/settings.json:38` (`Bash(node .claude/scripts/check-slot.mjs *)`). All 6 files exist.
- Consistency across sections:
  - The Goal (example step 3) has the base-merge hold.
  - Breaking changes says "up to three" reads.
  - Step 11 and step 12 have the base-merge hold.
  - Step 12 has the `autoUpdatePrs` off / `/merge-parent` text.
- Breaking-change consumers still hold:
  - `apps/dashboard/test/dashboard-helpers.mjs:62-63`: the fake gh answers `api …/pulls/<n>` with `headRefName: 'auto/demo-plan'` and no repo fields.
  - `apps/dashboard/features/watcher/fake-gh.mjs:62-66`: the default answer is `headRefName: 'auto/x'` with no repo fields.
  - In both, a missing value counts as a fork, so there is no hold. The existing merge tests (`dashboard-github.test.mjs:180`, `watcher-watcher.test.mjs:173`) still pass.
  - The only existing merge case in `routes-github.test.mjs` (line 153) returns before the guard ("Unknown merge method").
- Cited texts still exist word for word:
  - `auto-pipeline.sh:27`, `:1648` and `:1748-1749`
  - `skill-5-ship/SKILL.md:139`, `:240` and `:406`
  - `phase-document-commit.md:60`, `:87` and `:96`
  - `unit-suite.md:28`
  - `go-after.mjs:49`
  - `conductor.mjs:166`
  - `docs/plans-dashboard.md:109` and `:1195`
  - `contracts.md:19-21`
  - `test/bootstrap-project-stacked-base.test.mjs:292` and `:306`
- File size: routes.mjs has 676 lines. The guard adds about 30, so the file stays under the 800-line rule.

### Non-blocking concerns

- [Docs/text] The Old data bullet (plan line 36) has a broken sentence: "In a mixed chain, an old parent PR on `auto/<grandparent>` gets merged_at when it merges into that branch; Such old PRs …". The first clause leads nowhere, and "Such" starts with a capital letter after a semicolon. A new child can never stack on such a parent anyway: `stack_pr_of()` refuses a parent PR whose base is not the final base (plan line 29). Suggestion: delete the first clause, so the bullet says only that old PRs on an `auto/` base get no hold.
- [Scope/discrepancy] Step 13 (roadmap): `docs/roadmap.md:44` already has the wanted text in the working tree ("its PR goes to the real base (#343) … plan 2 (`.plans/20261217-090858-stacked-pr-final-base.md`) is written"). This change is not committed yet. Suggestion: make step 13 "check the Stacked plans line and set plan 2 to built or in progress", so the run does not repeat the edit or conflict with it.
- [Contracts] `contracts.md:21` says "the plans dashboard does not pass it yet". Step 11 adds "the dashboard passes it for `dash launch --after`" but does not say to remove the old clause. Suggestion: say "replace 'the plans dashboard does not pass it yet' with …".
- [Docs] Step 12 does not say that the Merge button of an old stacked PR (base `auto/<x>`) still merges into the parent branch with no hold. The docs paragraph at `docs/plans-dashboard.md:109` loses its "Merge button of a PR on an `auto/` base merges into the parent branch" sentence when step 12 rewrites it. Suggestion: keep that one sentence for old PRs.

### Edge cases the plan should address

- A compare read that always fails for a merged parent (for example a 404 because the merge commit is not reachable from this repo): the hold then says "try the merge again" every time. This is rare. The owner's way out is to merge on GitHub. One clause under the step 7 Known limit is enough.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no new endpoint; the refusal, failed-read and fork cases are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (except the Old data sentence, which is plan text, not doc text)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, Old data bullet, delete the broken clause "In a mixed chain, an old parent PR on `auto/<grandparent>` gets merged_at when it merges into that branch;" and start the next sentence with "Such old PRs" as its own sentence (evidence: plan line 36; stack_pr_of() refuses such a parent, plan line 29).
2. In step 13, say that docs/roadmap.md:44 already names plan 2 and the real base; the step only sets the plan 2 status, so the run does not repeat the edit (evidence: docs/roadmap.md:44).
3. In step 11, say to replace "the plans dashboard does not pass it yet" in the --stack-on row (evidence: skills/bootstrap-project/references/contracts.md:21).
4. In step 12, keep one sentence for old stacked PRs: the Merge button of a PR whose base is an auto/ branch merges into that branch, with no hold (evidence: docs/plans-dashboard.md:109; plan step 7 bullet 2).

ADD THESE EDGE CASES:
- A compare read that always fails for a merged parent (for example a 404) keeps the "try the merge again" hold; name it under the step 7 Known limit.

Do not change anything the validation did not flag.
```

.plans/.validations/20261217-090858-stacked-pr-final-base-validation-claude-4.md
