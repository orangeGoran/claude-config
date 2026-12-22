## Plan validation (codex): 20261222-145500-snapshot-submodule-runs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Snapshot-only invariant] Step 5 changes `capsFit()` but leaves `reserve()` dependent on a separate `spec.snapshot === true` flag. A book offer with `patch: true` and `snapshotOnly: true` but no `snapshot` flag can fit a snapshot-capable worker and still become a patch reservation. The plan’s book contract describes `snapshotOnly` as the added key and says the reservation is always a snapshot. — [plan:79](/Users/gorantubic/Workspace/claude-config/.plans/20261222-145500-snapshot-submodule-runs.md:79), [book.mjs:422](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:422) — Make the book reject or safely handle an inconsistent snapshot-only spec, and test that it can never reserve a patch.

### Non-blocking concerns

- [Manifest compatibility] Adding a line for every top-level submodule increases `subs`, which existing workers reject above 1 MiB. A manifest previously below that limit can cross it after the dashboard update. — [snapshot-format.mjs:18](/Users/gorantubic/Workspace/claude-config/apps/test-worker/snapshot-format.mjs:18), [snapshot-format.mjs:58](/Users/gorantubic/Workspace/claude-config/apps/test-worker/snapshot-format.mjs:58) — Address the limit while preserving compatibility with workers that have not been updated.
- [Parent plan] The parent still names this child as “written” at its active-plan path. The pipeline moves finished plans to `.plans/done/`, so the parent’s reference will become stale. — [parent plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130724-test-worker-snapshot-parent.md:28) — Update the parent’s status and path as part of completion.
- [Verification limit] The plan’s historical claim about Git’s recursive listing of staged and nested submodule files was not independently verified in this read-only review. The planned real-Git tests can establish it. — [plan:26](/Users/gorantubic/Workspace/claude-config/.plans/20261222-145500-snapshot-submodule-runs.md:26)

### Edge cases the plan should address

- A snapshot-only book spec with `snapshot` missing or false — it must not become a patch reservation.
- Submodule status text close to the existing 1 MiB limit — added hash lines must not unexpectedly make a previously valid snapshot fail.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261222-145500-snapshot-submodule-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the book reject or safely handle a snapshot-only spec whose snapshot flag is missing or false, so it can never reserve a patch. Add tests for both cases and state the required book invariant. (evidence: apps/dashboard/features/test-workers/book.mjs:422; .plans/20261222-145500-snapshot-submodule-runs.md:79)

SHOULD FIX:
1. Address compatibility with the existing 1 MiB subs limit when the new per-submodule hash lines are added, including workers that are not updated. (evidence: apps/test-worker/snapshot-format.mjs:18; apps/test-worker/snapshot-format.mjs:58)
2. Update the parent plan’s child status and path when this plan moves to .plans/done/. (evidence: .plans/20261221-130724-test-worker-snapshot-parent.md:28)

ADD THESE EDGE CASES:
- A snapshot-only book spec with snapshot missing or false must not become a patch reservation.
- Submodule status text close to 1 MiB must remain compatible with the new hash representation.

Do not change anything the validation did not flag.
```