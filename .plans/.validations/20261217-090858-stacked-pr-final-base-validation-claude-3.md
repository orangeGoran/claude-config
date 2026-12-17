**Validation round:** 3

## Plan validation: 20261217-090858-stacked-pr-final-base.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-2 base-merge hold is correct for the new flow. GitHub's compare `<merge_commit_sha>...<head>` gives `ahead` or `identical` only when the merge commit is an ancestor of the head, so "head contains the merge commit" holds. The existing merge tests keep passing, because both fake gh files give no repo fields, which counts as a fork. Every How to verify command exists and has an allow rule. The remaining points are not blocking: the Old data sentence describes a case that the launcher already prevents and misses the case that really sticks; a failed compare read gives a misleading text; contracts step 11 and the Goal do not name the base-merge hold; two test cases are missing.

### Blocking issues

None.

### Non-blocking concerns

- [Old data / edge case] The mixed-chain sentence (plan line 36) describes a case that cannot start: a new child needs a parent PR whose base is the final base. `stack_pr_of()` refuses any other base (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:271-272`), and `afterVerdict()` does the same. So no new child has a parent on `auto/<grandparent>`. The case that really sticks is an OLD child: B, on `auto/A` with `- **Stacked on**: #A`, after A merged into `main` with its branch kept. The guard then compares A's merge commit on `main` with B's head. The PR update merges only the PR base (`apps/dashboard/features/watcher/watcher-pr-update.mjs:73,139`), and B's base is `auto/A`, so the update never adds that commit. `/merge-parent` merges the PR base `auto/A` (`docs/plans-dashboard.md:855`), which also does not have it. B is refused for good in the dashboard, and the refusal text tells the owner to do something that does not help. Suggestion: add `base: .base.ref` to `STACK_HEAD_JQ`. When the PR's base starts with `auto/` (an old stacked PR), skip the compare and keep only the open/closed hold. Then rewrite the Old data sentence to match. Without that, the sentence should at least say this case honestly: "merge on GitHub, or move the PR to the base by hand".
- [Edge case / text] A compare read that fails (plan line 130) gives `PR #<m> merged, but this PR does not have that merge yet: wait for the PR update, or click /merge-parent.` A temporary GitHub error after a finished PR update then sends the owner to wait for an update that already ran. The head and parent reads give "try the merge again" when they fail (plan lines 106, 103). Suggestion: when the compare read fails or gives bad JSON, return `Cannot read the compare of PR #<n> with #<m>: try the merge again.`, and give the "does not have that merge yet" text only for a parsed status other than `ahead` or `identical`.
- [Contracts / propagation] Step 11 (plan line 115) gives the new `- **Stacked on**:` reader as "the Merge button refuses while the parent PR is not merged". It leaves out the base-merge hold of step 6/7. The Goal (line 10) and Breaking changes line 87 name it only partly ("one more gh api read"; a stacked PR makes up to 3: head, parent, compare). Suggestion: add "and after that until its head has the parent's merge commit" to step 11's row and to the Goal sentence. Change "one more gh api read" to "one more read (three for a stacked PR)".
- [Tests] No test case covers the step-7 branch "a merge_commit_sha that is not 40 hex characters → baseMergeText(m, null)", and no case checks that the compare call uses `compare/<merge_commit_sha>...<b.head>` in that order. Swapping the two sides would turn `ahead` into `behind` and still pass the status-only cases. Suggestion: in the ahead case of `routes-github.test.mjs`, check the exact args of the compare call, and add a case where merge_commit_sha is null (expect a refusal and no `pr merge`).
- [Implementation hint] `PROJ` of `apps/dashboard/features/pr/routes-github.test.mjs:73` has no `autoRunsDir`, and `path.join(undefined, …)` throws. Step 7 should read the report inside a try (as `runBase()` does at `apps/dashboard/features/pr/routes.mjs:406-407`). Otherwise a project object with no `autoRunsDir` crashes the merge and does not fall back to the PR body. Say "a missing autoRunsDir counts as no report".
- [Docs, minor] Step 12 tells the owner to click `/merge-parent` when the update stopped. Consider adding that a project with `autoUpdatePrs: false` (`docs/plans-dashboard.md:1031`) never gets the update, so there `/merge-parent` is the only path. The refusal text already offers it, so this is a doc point only.

### Checks done on the round-2 edits (no finding)

- GitHub compare semantics: `GET repos/{o}/{r}/compare/BASE...HEAD` gives `status` ∈ {`ahead`, `behind`, `identical`, `diverged`} for HEAD relative to BASE. `ahead` means behind_by = 0 and ahead_by > 0, so BASE (the merge commit) is an ancestor of HEAD. `identical` means the same commit. So "ahead or identical ⇔ head contains the merge commit" is right. A squash merge gives a merge_commit_sha that is the squash commit on the base. A merge commit or a rebase gives the commit the base moved to. In each case the PR update's `git merge origin/<base>` makes it an ancestor. The existing code uses the same endpoint form (`apps/dashboard/features/pr/routes.mjs:253`). Not verified live: this comes from the GitHub REST docs. No GitHub call was made.
- The PR update merges the PR's own base into each open same-repo `auto/` PR on it (`apps/dashboard/features/watcher/watcher-pr-update.mjs:59-80,139,284-299`). With D15 a child is on the final base, so after the parent merges, the update gives the child the merge commit and the hold lifts. Confirmed.
- `dashboard-github.test.mjs` merge test (lines 164-205): the fake gh of `apps/dashboard/test/dashboard-helpers.mjs:61-63` answers any `api repos/{owner}/{repo}/pulls/<n>` with `{ body, baseRefName, headRefName: 'auto/demo-plan' }`, with no headRepo or baseRepo. Under step 7 that counts as a fork, so there is no hold, the `pr merge` line stays as asserted (line 182), and the test passes unchanged.
- `watcher-watcher.test.mjs:167-188`: `setPrs()` writes `pr-<n>.json` as `{ merged_at, baseRefName, headRefName }` (`apps/dashboard/features/watcher/watcher-helpers.mjs:159-160`), and `fake-gh.mjs:62-66` gives it for the head read. It has no repo fields, so there is no hold. The `fail-merge` case still reaches `pr merge` and fails as asserted. It passes unchanged.
- `routes-github.test.mjs:147-154`: the bad-method case returns before the guard (the guard comes after the method and head checks, `routes.mjs:323-324`). It is unchanged.
- How to verify: all 6 test files exist, or are created by the plan (`stack-hold.test.mjs`). `.claude/scripts/changelog-validate.mjs` exists and takes `--base` (lines 206-212). Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`.claude/settings.json:49`). No deny rule matches (lines 55-70). No test runner runs outside the test line.
- `test/bootstrap-project-stacked-base.test.mjs:292-306` holds the old texts that step 10 replaces. The `!line.includes('gh ')` checks (lines 297, 304) stay true: the step-1 and step-3 sentences sit on other lines (`SKILL.md:406`, `phase-document-commit.md:87`), not on the Stacked on lines (`SKILL.md:240`, `phase-document-commit.md:60`).
- Propagation of the round-2 edits: `baseMergeText()` and `STACK_COMPARE_JQ` are in Affected files (line 70), Wiring (line 83), step 6, step 7, Tests (lines 128-130) and docs step 12. The one gap is contracts step 11 (above).
- The quoted texts exist as stated: `auto-pipeline.sh:27`, `:1648` and `:1748-1749` (a two-line comment, which step 5 quotes as one sentence; the replacement is clear), `conductor.mjs:166`, `go-after.mjs:49`, the `contracts.md:19-21` rows, the `docs/roadmap.md:44` Stacked plans line, and `docs/plans-dashboard.md:1195`.
- `routes.mjs` is 676 lines; the guard adds a small function, which stays under the 800-line rule.

### Edge cases the plan should address

- An old stacked PR on `auto/<parent>` whose parent merged with its branch kept. The compare hold never lifts, and `/merge-parent` does not help (see above).
- A compare read that fails for a short time after a PR update that already ran. The refusal text should not say "wait for the PR update".
- A parent merged with a merge_commit_sha that is null or bad. The plan already refuses this; add a test.
- A project with `autoUpdatePrs: false`. The PR update never runs, so only `/merge-parent` lifts the hold.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the merge action cases cover hold, no hold, read failure and fork)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (step 11 wording incomplete, non-blocking)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Rewrite the Old data sentence on mixed chains. A new child cannot have a parent PR on auto/<grandparent>, because stack_pr_of() refuses a parent PR that does not go to the final base. The case that sticks is an old child PR on auto/<parent> whose parent merged with its branch kept: the PR update and /merge-parent merge only auto/<parent>, so the compare hold never lifts. Add `base: .base.ref` to STACK_HEAD_JQ, and skip the compare (keep only the open/closed hold) when the PR base starts with auto/. Or say that such a PR is merged on GitHub or moved by hand. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:271-272; apps/dashboard/features/watcher/watcher-pr-update.mjs:73,139)
2. When the compare read fails or gives bad JSON, refuse with a read-failure text such as "Cannot read the compare of PR #<n> with #<m>: try the merge again.". Keep the "does not have that merge yet" text only for a parsed status other than ahead or identical. Update the step 7 bullet and the Tests line on the failed compare. (evidence: plan lines 103, 106, 109, 130)
3. In step 11, add the base-merge hold to the Stacked on reader ("and after that until its head has the parent's merge commit"). Add the same to the Goal sentence. In Breaking changes, change "one more gh api read" to "one more read; three for a stacked PR (head, parent, compare)". (evidence: plan lines 10, 87, 115)
4. Add tests in routes-github.test.mjs: check the exact args of the compare call (`compare/<merge_commit_sha>...<b.head>`, in that order); and a parent merged with merge_commit_sha null → refused, no `pr merge` call. (evidence: plan lines 109, 129-130)
5. In step 7, say that the report read sits inside a try and that a missing proj.autoRunsDir counts as no report (then the PR body fallback). (evidence: apps/dashboard/features/pr/routes.mjs:406-407; apps/dashboard/features/pr/routes-github.test.mjs:73)

ADD THESE EDGE CASES:
- An old stacked PR on auto/<parent> whose parent merged with its branch kept: the compare hold never lifts.
- A compare read that fails for a short time after the PR update already ran.
- A parent merge_commit_sha that is null or bad (test it).
- A project with autoUpdatePrs: false: only /merge-parent lifts the hold (docs step 12).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261217-090858-stacked-pr-final-base-validation-claude-3.md
