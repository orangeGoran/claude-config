## Plan validation (codex): 20261212-013252-ordered-merge-back.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan implements D5 and chooses option A’s hold wording while Q1 explicitly leaves option C, which removes D5, open — [.plans/20261212-013252-ordered-merge-back.md:38](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:38), [.plans/20261212-013252-ordered-merge-back.md:47](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:47) — the implementation takes a decision that belongs to the owner — keep D5 and dependent steps conditional until Q1 is answered, while proceeding with independent work.
- [Integration shape] D5 checks the pin and `.gitmodules` on the sprint branch, but the PR merges a computed result tree; changes made on the base branch can make that tree retain a different pin or branch configuration — [.plans/20261212-013252-ordered-merge-back.md:38](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:38), [.plans/20261212-013252-ordered-merge-back.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:118) — the gate can approve a frontend merge whose resulting pin is outside the contracts base line — if D5 is retained, read and validate both values from the actual merge result tree, with a test where base and sprint differ.
- [Duplicate or missing work] The walk returns `merged` before D6 checks open PRs targeting the sprint branch — [.plans/20261212-013252-ordered-merge-back.md:39](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:39), [.plans/20261212-013252-ordered-merge-back.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:118) — an open PR can subsequently land after the walk has advanced to another repo or declared completion — check for open sprint-targeted PRs before accepting a repo as merged or nothing to merge, and test that sequence.
- [Merge semantics] D9 promises a second merge-back after new sprint commits, but the project uses squash merges and the plan does not account for the original sprint commits remaining outside the base branch’s ancestry — [.plans/20261212-013252-ordered-merge-back.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:42), [.plans/20261212-013252-ordered-merge-back.md:168](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:168) — a later merge can replay already-squashed changes, conflict, or produce an incorrect result — specify and test a safe repeat-merge strategy after a squash merge, including changes to files already merged.
- [PR state] D9 treats REST `.head.sha` as the immutable head at merge, but `PR_JQ` only reads the PR’s head SHA and does not establish that it is a merge-time snapshot — [apps/dashboard/routes/gh-lists.mjs:31](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:31), [.plans/20261212-013252-ordered-merge-back.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:42) — the coverage check is not proven to distinguish commits added after the merge — identify a reliable, verifiable merge-time source or persist the required state, and fail closed when it cannot be established.

### Non-blocking concerns

- [Verification] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main`, but the plan’s verification list omits it — [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8), [.plans/20261212-013252-ordered-merge-back.md:180](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:180) — add the allowed validation command.
- [Dependency] The principal reference implementation and several symbols depend on 3d-2, which the plan identifies as unmerged — [.plans/20261212-013252-ordered-merge-back.md:25](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013252-ordered-merge-back.md:25) — their final signatures and wiring are not verified; recheck them against the merged dependency before implementation.

### Edge cases the plan should address

- A sprint-targeted PR remains open after an earlier merge-back PR merged — it must prevent the walk from declaring that repo complete.
- The base branch changes a watched submodule pin or its `.gitmodules` configuration after the sprint diverges — the gate must inspect the values that the merge actually produces.
- New sprint work modifies a file already included in a squash-merged merge-back PR — a repeat merge must preserve both the earlier result and the new work.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-013252-ordered-merge-back.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep D5 and its dependent implementation conditional until the owner answers Q1, because option C removes the gate; continue independent work without choosing option A in advance. (evidence: .plans/20261212-013252-ordered-merge-back.md:38 and :47)
2. If D5 is retained, check the submodule pin and branch configuration in the actual merge result tree, and add a test where the base and sprint versions differ. (evidence: .plans/20261212-013252-ordered-merge-back.md:38 and :118)
3. Check for open PRs targeting the sprint branch before returning merged or nothing to merge, and test an open sprint-targeted PR after an earlier merge-back. (evidence: .plans/20261212-013252-ordered-merge-back.md:39 and :118)
4. Specify and test a safe repeat merge-back after a squash merge, including new sprint changes to files already merged. (evidence: .plans/20261212-013252-ordered-merge-back.md:42 and :168)
5. Establish a reliable merge-time head source or persist the required state for D9, and fail closed when coverage cannot be established; do not assume REST .head.sha is an immutable merge-time snapshot. (evidence: apps/dashboard/routes/gh-lists.mjs:31 and .plans/20261212-013252-ordered-merge-back.md:42)

SHOULD FIX:
1. Add node .claude/scripts/changelog-validate.mjs --base origin/main to verification. (evidence: changelog.d/AGENTS.md:8 and .plans/20261212-013252-ordered-merge-back.md:180)
2. Recheck the reference implementation, signatures and wiring against 3d-2 after it merges. (evidence: .plans/20261212-013252-ordered-merge-back.md:25)

ADD THESE EDGE CASES:
- An open PR still targets the sprint branch after an earlier merge-back PR merged.
- The base branch changes a watched submodule pin or .gitmodules after the sprint diverges.
- New sprint work changes a file already included in a squash-merged merge-back PR.

Do not change anything the validation did not flag.
```