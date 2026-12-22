## Plan validation (codex): 20261222-145500-snapshot-submodule-runs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [OS selection] The plan permits runs with edited submodules to reach workers but does not update the Mac-only mark scan. `markedFiles()` runs `git grep --untracked` only in the top-level repository, without traversing submodules; when it finds no marks, `macOnlyOf()` returns `any` — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:93`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:127` — a marked test in an edited or nested submodule can be sent to a Linux worker, where it may fail or skip and appear green. Extend the scan to checked-out submodules, or conservatively require macOS when their marks cannot be checked, and cover both ahead and queued offers with tests.

### Non-blocking concerns

- [Diagnostics] The planned documentation says `no snapshot worker` means no recently seen, enabled, OS-compatible worker has snapshot capability — `.plans/20261222-145500-snapshot-submodule-runs.md:144` — but an ahead offer can also return null when a capable worker is busy, below This Mac in the order, or has no eligible poll — `apps/dashboard/features/test-workers/book.mjs:315`, `apps/dashboard/features/test-workers/book.mjs:542`. Describe those cases or use a more precise reason.

### Edge cases the plan should address

- A tracked or new Mac-only test in an edited nested submodule — its mark must affect `full`, `e2e`, and matching `one` offers.
- An ahead offer with a snapshot-capable worker that is busy or below This Mac — the reported reason must match the placement rules.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — OS selection needs submodule handling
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
Update the plan at .plans/20261222-145500-snapshot-submodule-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Extend Mac-only mark detection to checked-out submodules, including nested submodules, or conservatively require macOS when their marks cannot be checked. Add tests for ahead and queued offers so marked submodule tests cannot be sent to Linux. The existing top-level git grep does not traverse submodules and an empty result makes the offer OS "any" (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:93 and skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:127).

SHOULD FIX:
1. Correct the explanation of "no snapshot worker" for ahead offers, or choose a more precise reason: a capable worker can be busy, lack an eligible poll, or be below This Mac in the order (evidence: .plans/20261222-145500-snapshot-submodule-runs.md:144 and apps/dashboard/features/test-workers/book.mjs:315 and apps/dashboard/features/test-workers/book.mjs:542).

ADD THESE EDGE CASES:
- A tracked or new Mac-only test in an edited nested submodule, for full, e2e, and matching one offers.
- An ahead offer when a snapshot-capable worker is busy or below This Mac.

Do not change anything the validation did not flag.
```