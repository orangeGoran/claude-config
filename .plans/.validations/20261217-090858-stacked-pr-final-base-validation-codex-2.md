## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Merge safety] The guard permits the child as soon as the parent reports a merged timestamp, but the base update runs later through the watcher and can fail or stop. A child merged in that interval can still contain the parent’s pre-merge code; in particular, it can overwrite changes made to the parent after the child started. The plan’s example assumes the update has completed before the child merge, but does not enforce that condition — [.plans/20261217-090858-stacked-pr-final-base.md:19](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:19), [.plans/20261217-090858-stacked-pr-final-base.md:103](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:103), [watcher-pr-update.mjs:284](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-pr-update.mjs:284) — Hold the child merge until a fresh check proves that its head includes the relevant final-base update, including when the update is pending, failed, or stopped; add tests for those cases.

### Non-blocking concerns

- [Verification] The plan adds a changelog entry but its verification commands omit the validation required by the changelog rules — [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8), [.plans/20261217-090858-stacked-pr-final-base.md:117](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:117) — Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.

### Edge cases the plan should address

- The parent has merged but the watcher has not yet updated the child, or its update stopped on a conflict — the merge guard must continue to hold.
- The parent receives a fix after the child starts and is then squash-merged — verify that the child cannot merge until it contains the resulting base update.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the child merge on hold after the parent merges until a fresh check proves the child's head includes the relevant final-base update. Cover pending, failed and stopped updates, including conflicts, with tests. The current guard permits the merge on merged_at alone, while the watcher processes the update later and can fail or stop (evidence: .plans/20261217-090858-stacked-pr-final-base.md:103; apps/dashboard/features/watcher/watcher-pr-update.mjs:284).

SHOULD FIX:
1. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification for the new changelog entry (evidence: changelog.d/AGENTS.md:8; .plans/20261217-090858-stacked-pr-final-base.md:117).

ADD THESE EDGE CASES:
- The parent has merged, but the child update is pending, failed, or stopped on a conflict.
- The parent receives a fix after the child starts and is squash-merged; the child must contain the resulting base update before it can merge.

Do not change anything the validation did not flag.
```