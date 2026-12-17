## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The existing watcher rewrites new stacked-run reports after the parent merges, even though the PR already targets the final base. Its report scan treats such PRs as already moved and calls `movedReport()`; the contract says that rewrite changes `Base` and removes `Stacked on` — [watcher-stack.mjs:183](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-stack.mjs:183), [contracts.md:18](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:18). This contradicts the plan’s promise to preserve the run base and can remove a source used by the merge guard. Update the watcher and its tests to distinguish new final-base PRs from old PRs that actually need the move behavior.

### Non-blocking concerns

- [Documentation] The planned contract edits add readers but leave the existing statements that the watcher rewrites `Base` and removes `Stacked on` after a move. Revise those rows to describe both old and new PR behavior after fixing the watcher — [contracts.md:18](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:18).

### Edge cases the plan should address

- A parent merges while its child run is still live, then the child opens directly on the final base — the watcher’s delayed report scan must preserve the new run’s base and parent metadata.
- An older PR that was opened against its parent branch and subsequently moved to the final base — the existing report-repair behavior still needs coverage.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the existing watcher behavior and tests so a new stacked PR opened directly on its final base keeps its run report's Base and Stacked on lines after the parent merges. Preserve the move and report-repair behavior for older PRs that were opened against the parent branch. The current report scan treats a PR already on the final base as moved and rewrites its report. (evidence: apps/dashboard/features/watcher/watcher-stack.mjs:183; skills/bootstrap-project/references/contracts.md:18)

SHOULD FIX:
1. Update the Base and Stacked on contract rows to describe the retained metadata for new final-base PRs and the legacy rewrite for old PRs. (evidence: skills/bootstrap-project/references/contracts.md:18)

ADD THESE EDGE CASES:
- The parent merges while the child run is live, and the child later opens directly on the final base.
- An older PR opened against its parent branch is moved to the final base and still needs report repair.

Do not change anything the validation did not flag.
```