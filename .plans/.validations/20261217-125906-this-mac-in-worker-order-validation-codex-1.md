## Plan validation (codex): 20261217-125906-this-mac-in-worker-order.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The ahead path checks the repository only once, then confirms reservations without repeating the existing tree check. The current `takeReserved()` checks the SHA, origin and dirty state after reservation because the tree can change while an offer is in flight — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1409` — a worker could test an old commit or changes that differ from the local run. Recheck before each confirmation, cancel on a mismatch, stop further offers and test a change during the offer.
- [Duplicate execution] The plan sends remote parts before the line join but does not change the existing pool-error fallback. If joining the remaining parts throws, that fallback runs **all** parts locally, including parts already confirmed remotely — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1195` — a test part can run twice and its remote result is lost. Define cleanup and result handling for confirmed jobs on join failure, and test that case.
- [Cleanup] An ahead offer whose response times out may still have reserved a worker, but the plan ends the walk without cancelling or tracking that uncertain ID. The existing spill path records `p.unsure` for this case and cancels it when the part leaves the waiting state — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1539` — the abandoned reservation can hold worker capacity until expiry. Track and cancel uncertain ahead offers, including on signals and errors, and test a lost response.
- [Queue fairness] The new ahead branch calls `bestFor()` directly for its new job. The existing `offer()` calls `match()` over queued jobs in insertion order so older fitting jobs take cores first — `apps/dashboard/features/test-workers/book.mjs:422` — an ahead offer can take capacity from an older queued part. Preserve the existing queue priority before selecting a worker for the ahead offer, and test an older fitting queued job.
- [Headless verification] The browser test requires a `curl` poll with a token, but the available run rule permits only `curl -s -o /dev/null -w ...`; the plan does not give a permitted command or another permitted fixture for the authenticated poll — `.claude/scripts/auto-pipeline.sh:82` — the browser test can stop at an approval prompt. Specify a headless-permitted test fixture or command and its allow rule, without exposing the token.

### Non-blocking concerns

- [Verification] The claim about open pipeline issues was not verified: the review permits repository reads only — `.plans/20261217-125906-this-mac-in-worker-order.md:29`. A current read-only issue-list check would establish it.
- [Compatibility] The plan says ahead offers answer only 200 or 204, but the existing idempotency path can return an expired result, which the route maps to 410 — `apps/dashboard/features/test-workers/book.mjs:414`. Document and test the repeat-ID and expired-ID answers.

### Edge cases the plan should address

- A signal or setup error after one part is confirmed but before the remaining parts join the line — every confirmed job needs an owner and cleanup.
- A lost offer response after the coordinator reserves capacity — the wrapper must release the uncertain reservation.
- A repository change between the initial check and a later reservation — the worker must not receive stale input.
- A pool failure after a remote part starts — the local fallback must not execute that part again.
- An older queued job competing with a new ahead offer — the new path must preserve queue order.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Recheck the repository SHA, origin and dirty state after each ahead reservation and before confirmation; cancel and stop further offers on a mismatch, and test a repository change during the offer. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1409)
2. Define cleanup and result handling when the local line join fails after one or more parts were confirmed remotely. Do not run those parts again in the existing no-line fallback; add a test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1195)
3. Track and cancel an ahead offer whose response is lost, including on signals and errors, and add a lost-response test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1539)
4. Preserve priority for older fitting queued jobs before an ahead offer reserves a worker, and add a competing-queue test. (evidence: apps/dashboard/features/test-workers/book.mjs:422)
5. Specify a headless-permitted fixture or command for the browser test's authenticated worker poll and its allow rule, without exposing the token. (evidence: .claude/scripts/auto-pipeline.sh:82)

SHOULD FIX:
1. Verify the open pipeline issue claim with a current read-only issue-list check. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:29)
2. Document and test the repeat-ID and expired-ID answers for ahead offers, including the existing 410 response. (evidence: apps/dashboard/features/test-workers/book.mjs:414)

ADD THESE EDGE CASES:
- A signal or setup error after a remote confirmation and before the remaining line join.
- A lost offer response after the coordinator reserves a worker.
- A repository change between the initial check and a later reservation.
- A pool failure after a remote part starts.
- An older queued job competing with an ahead offer.

Do not change anything the validation did not flag.
```