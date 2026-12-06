## Plan validation (codex): 20261205-220702-smart-re-runs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Retry and idempotency] A ship attempt that completes the merge but stops before its checks pass will see “Already up to date” on retry. The plan selects refresh and scoped tests only after a merge that brought commits, so the retry can skip checks that never completed — `.plans/20261205-220702-smart-re-runs.md:120`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:29`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:76` — Persist or reconstruct the merged commit and the required checks across retries; test a stop after the merge and before each required check passes.

- [Integration shape] Step 8 assumes `HEAD^1` and `HEAD^2` still name the merge parents when Step 3 starts. Step 2 can remove duplicate code from an auto-merged file, and the checks can then create a follow-up commit; on a later retry `HEAD` can be that single-parent commit — `.plans/20261205-220702-smart-re-runs.md:123`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:84`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:141` — Identify and retain the actual merge commit and its parents independently of `HEAD`, including after a resumed conflict or follow-up commit.

### Non-blocking concerns

- [Verification] The planned post-merge observation accepts any `covers` exit code. An exit 2 caused by a configuration or integration error would therefore satisfy the Timeline check without demonstrating the intended skip — `.plans/20261205-220702-smart-re-runs.md:164` — Require evidence of a known uncovered change producing exit 0 and a known covered change producing exit 1, or record those scenarios as separate follow-up checks.

### Edge cases the plan should address

- A ship retry after the merge completed but before refresh, scoped tests, or the full suite completed — required evidence must survive the retry.
- A follow-up commit after the merge — the scoped-test file list must still use the correct merge parents.
- A covered and an uncovered change in an upgraded project — confirm that the actual pipeline takes both intended branches.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-220702-smart-re-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve or reconstruct the merge and its required checks across a ship retry. Ensure a retry after the merge cannot skip refresh or scoped tests that did not pass, and add tests for stops before each required check completes. (Evidence: .plans/20261205-220702-smart-re-runs.md:120; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:29, :76.)
2. Identify the actual merge commit and its parents independently of HEAD when calculating files changed on both sides. Cover a resumed conflict and a follow-up commit after the merge. (Evidence: .plans/20261205-220702-smart-re-runs.md:123; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:84, :141.)

SHOULD FIX:
1. Strengthen the post-merge observation to demonstrate both an uncovered change yielding covers exit 0 and a covered change yielding exit 1; an arbitrary exit 2 does not demonstrate the feature. (Evidence: .plans/20261205-220702-smart-re-runs.md:164.)

ADD THESE EDGE CASES:
- Retry after the merge completed but before refresh, scoped tests, or the full suite passed.
- A follow-up commit after the merge, with scoped tests still based on the actual merge parents.
- Covered and uncovered changes in an upgraded project, exercising both pipeline branches.

Do not change anything the validation did not flag.
```