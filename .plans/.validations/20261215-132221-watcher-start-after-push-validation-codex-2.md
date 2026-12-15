## Plan validation (codex): 20261215-132221-watcher-start-after-push.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race condition] A met plan can start from an older origin copy while `dash launch` is trying to push its newer local copy, or after the push fails and `dash launch` returns 409. The proposed watcher hold checks only whether the path exists, and the met-plan path writes no go record or other hold. The watcher can therefore start independently of the conductor request. — `.plans/20261215-132221-watcher-start-after-push.md:101`, `.plans/20261215-132221-watcher-start-after-push.md:104`, `apps/dashboard/features/watcher/watcher.mjs:320`, `apps/dashboard/features/conductor/routes.mjs:671` — The 409 does not prevent the old version from running, which defeats the stated reason for that response. Add coordination that holds the watcher through the push and, when the push fails with a different origin version, continues to prevent that version from starting until the mismatch is resolved. Test the watcher tick during the push and after the failed push.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A watcher tick overlaps `dash launch` while the origin copy differs from the local plan — the watcher must not start the old copy during the push.
- The push fails with an older origin copy present, and a later watcher tick runs before the owner pushes — the 409 must remain effective as a start hold.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-132221-watcher-start-after-push.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Coordinate met-plan dash launch with the watcher so a plan cannot start from an older origin copy during the push or after a failed push returns 409. Specify a hold that remains effective until the mismatch is resolved, and add tests for a watcher tick during the push and a later tick after the failed push. The proposed push check tests path existence only, while met plans get no go record; the watcher can start independently of the conductor request (evidence: .plans/20261215-132221-watcher-start-after-push.md:101, .plans/20261215-132221-watcher-start-after-push.md:104, apps/dashboard/features/watcher/watcher.mjs:320, apps/dashboard/features/conductor/routes.mjs:671).

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A watcher tick overlaps dash launch while origin has an older version of the plan.
- The push fails with an older origin copy present, and another watcher tick runs before the owner pushes.

Do not change anything the validation did not flag.
```