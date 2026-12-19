## Plan validation (codex): 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Provenance] The proposed refresh treats a triage with matching merge and suite hash as the triage that produced the kept set. The existing reuse check also requires `failuresHash`; a later triage with a different failure set can replace the prior stage while a previous `kept.json` remains in place. A clean replacement could therefore clear a real leak from the prior triage. The plan’s checks cannot prove the identity of that triage. — [judge3.mjs](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge3.mjs:436), [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:100) — Record and verify sufficient triage provenance for new results, and preserve existing flags when older data cannot prove it. Add a test with the same merge and suite hash but a different failure set.
- [Data safety] When a needed triage is unproven, the plan preserves the flag in `kept.json` but still directs the refresh to copy that flag into every matching `quality3`. Those flags can differ: `judge3()` writes `kept.json` before updating each result, so an interrupted call can leave a matching `keptId` with an older `quality3` leak flag. Copying a false kept flag would erase an unproven true result flag. — [judge3.mjs](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge3.mjs:838), [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:100) — Preserve each result’s existing flag for an unproven suite, and test an interrupted or partially updated result.

### Non-blocking concerns

- [Verification] The ticket #290 log contents and the expected post-merge rescan outcome were not verified in this read-only review. The owner’s planned post-merge rescan and inspection of any remaining leak lines will verify the real case. — [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:147)

### Edge cases the plan should address

- A later triage has the same merge and suite hash but a different failure set, and the previous kept result still exists.
- A matching `quality3` retains a true leak flag after an interrupted judge run while `kept.json` has false and the needed triage cannot be proven.
- A refresh is interrupted after some result files are written; a subsequent rescan should safely complete the remaining updates.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Record and verify enough provenance to identify the triage that produced the kept set. Do not clear an existing leak when older data cannot prove that identity. Add a test where the merge and suite hash match but the triage failure set differs. (evidence: apps/ab-test/judge3.mjs:436 and .plans/20261219-162943-ab-judge3-leak-start-folders.md:100)
2. When a suite’s needed triage is unproven, preserve each matching quality3 result’s own leak flag; do not overwrite it with the kept.json flag. Test a partially updated judge run where kept.json is false and an existing matching quality3 flag is true. (evidence: apps/ab-test/judge3.mjs:838 and .plans/20261219-162943-ab-judge3-leak-start-folders.md:100)

SHOULD FIX:
1. Keep the owner’s post-merge rescan and inspection as the real verification of ticket #290; the validation did not inspect its logs or execute the rescan. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:147)

ADD THESE EDGE CASES:
- A later triage has the same merge and suite hash but a different failure set, while the previous kept result remains.
- An interrupted judge run leaves matching keptId values but different kept.json and quality3 leak flags.
- A refresh stops after writing some result files, then a later rescan completes the remaining updates safely.

Do not change anything the validation did not flag.
```