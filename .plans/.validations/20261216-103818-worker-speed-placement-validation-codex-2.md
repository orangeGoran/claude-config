## Plan validation (codex): 20261216-103818-worker-speed-placement.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Timing] Step 4 adds the stall gap to `j.firstAt` for every held job, but a reserved job has not been handed and has no `firstAt`. Adding to `undefined` produces `NaN`; the later `??=` in `hand()` will not replace it, so the recorded run time and subsequent slow-worker wait can become invalid — `.plans/20261216-103818-worker-speed-placement.md:99`, `.plans/20261216-103818-worker-speed-placement.md:100`, `apps/dashboard/features/test-workers/book.mjs:200`, `apps/dashboard/features/test-workers/book.mjs:254` — Adjust `firstAt` only when it is already set, and test a stall during reservation followed by a hand and completion.

### Non-blocking concerns

- [Dependency] The score implementation and its wiring do not exist in this checkout yet; their final signatures cannot be verified against code until plan 1 merges — `.plans/20261216-103818-worker-speed-placement.md:7`, `.plans/20261216-100659-worker-speed-score.md:139` — Recheck the merged implementation before applying the wiring step.
- [Documentation] The existing route comment says a 202 means no worker is free, while the new rule permits 202 when a slower worker is free — `apps/dashboard/features/test-workers/routes.mjs:186` — Update that comment with the changed behavior.

### Edge cases the plan should address

- A dashboard stall while a job is reserved but has never been handed — the first-hand timestamp must remain unset until the hand.
- A dashboard stall while a previously handed job is waiting for its next poll — its existing first-hand timestamp must still move by the stall gap.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-103818-worker-speed-placement.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the stall rule to add the gap to j.firstAt only when that timestamp is already set. A reserved job has not been handed, so adding to undefined produces NaN and the later ??= will not initialize it. Add a test that stalls during reservation, then hands and completes the job and verifies the recorded time and subsequent wait. (evidence: .plans/20261216-103818-worker-speed-placement.md:99, .plans/20261216-103818-worker-speed-placement.md:100, apps/dashboard/features/test-workers/book.mjs:200, apps/dashboard/features/test-workers/book.mjs:254)

SHOULD FIX:
1. Recheck the score implementation and its wiring against the merged plan 1 code before applying the wiring step; those future signatures cannot yet be verified in this checkout. (evidence: .plans/20261216-103818-worker-speed-placement.md:7, .plans/20261216-100659-worker-speed-score.md:139)
2. Update the offer response comment in routes.mjs to say that 202 can also occur while a slower worker is free. (evidence: apps/dashboard/features/test-workers/routes.mjs:186, .plans/20261216-103818-worker-speed-placement.md:53)

ADD THESE EDGE CASES:
- A stall while a job is reserved but has never been handed: firstAt stays unset until the hand.
- A stall while a previously handed job waits for another poll: its existing firstAt moves by the stall gap.

Do not change anything the validation did not flag.
```