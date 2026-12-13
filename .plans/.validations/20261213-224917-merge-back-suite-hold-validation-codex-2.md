## Plan validation (codex): 20261213-224917-merge-back-suite-hold.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] Step 3 matches a running or queued job by branch without explicitly matching the project. Different repositories in a sprint use the same branch name, so one repository’s merge-back can mark or alter another repository’s job and wait for the wrong suite — `.plans/20261213-224917-merge-back-suite-hold.md:141`; the existing runner matches both project and branch at `apps/dashboard/features/test-line/branch-suite.mjs:544` — require both fields to match and test two projects with the same sprint branch.
- [Correctness] The plan permits the branch tip to change between the suite verdict and the PR POST, yet says the hold proves the tip at opening — `.plans/20261213-224917-merge-back-suite-hold.md:42`, `apps/dashboard/features/sprints/merge-back.mjs:196` — a green result for the old SHA can open a PR whose head has never passed. Re-read the remote tip immediately before opening, hold and schedule the new tip when it changed, and describe the remaining post-open limitation accurately.
- [Error handling] A merge-back job can return before the proposed event points when its project disappears or its initial state write fails — `apps/dashboard/features/test-line/branch-suite.mjs:388`, `apps/dashboard/features/test-line/branch-suite.mjs:393`; step 5 covers only the final write and busy-root branch at `.plans/20261213-224917-merge-back-suite-hold.md:143` — the caller receives a held response but no completion event. Specify a stopped notification or another explicit recovery path for these exits, including failed final writes, and test them.
- [Owner decision] The plan identifies who may force as an open owner question but implements option A before that decision — `.plans/20261213-224917-merge-back-suite-hold.md:49` and `.plans/20261213-224917-merge-back-suite-hold.md:151` — the repository rules say not to guess an owner decision. Keep the dependent force access behavior pending the owner’s answer, while allowing independent work to proceed.
- [Project rules] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main` to print `PASS`, but the plan omits it from verification — `changelog.d/AGENTS.md:8`, `.plans/20261213-224917-merge-back-suite-hold.md:202` — add the required check to the plan.

### Non-blocking concerns

- [Wiring] Step 11 says the walk retains `it.p`, but `walk()` returns result objects, not its internal items — `apps/dashboard/features/sprints/merge-back.mjs:102` and `.plans/20261213-224917-merge-back-suite-hold.md:149` — specify how the project object is recovered without exposing it in the API response.
- [Recovery] The plan says busy, lock and leftover holds end at the next group `sprint-suite` event, but an unrelated job or another dashboard is not guaranteed to emit one — `.plans/20261213-224917-merge-back-suite-hold.md:41` — document an explicit retry path when no event arrives.

### Edge cases the plan should address

- A queued job moves into `startQueued()` and awaits a tip read while merge-back marks it: preserve the requested SHA and event marker across that transition.
- A suite result is saved while a merge-back request is deciding whether to mark the running job: ensure the request cannot miss both the saved result and the completion event.
- A branch is pushed or deleted after the suite verdict and before PR creation: hold safely and report the current state.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224917-merge-back-suite-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Match both project and branch when marking or updating running and queued suite jobs, and add a test with two projects using the same sprint branch. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:141; apps/dashboard/features/test-line/branch-suite.mjs:544)
2. Re-read the remote branch tip immediately before PR creation; if it changed, hold and arrange a suite for the new tip. Describe the remaining post-open limitation accurately and test a push or deletion before the POST. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:42; apps/dashboard/features/sprints/merge-back.mjs:196)
3. Specify and test a stopped notification or explicit recovery path when the project disappears, the initial state write fails, or the final state write fails. A held request must not silently lose its completion signal. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:388; apps/dashboard/features/test-line/branch-suite.mjs:393; .plans/20261213-224917-merge-back-suite-hold.md:143)
4. Keep the force access behavior that depends on the open “Who may force” decision pending the owner’s answer; continue independent work. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:49; .plans/20261213-224917-merge-back-suite-hold.md:151)
5. Add the required changelog validation command to verification: node .claude/scripts/changelog-validate.mjs --base origin/main. (evidence: changelog.d/AGENTS.md:8; .plans/20261213-224917-merge-back-suite-hold.md:202)

SHOULD FIX:
1. Specify how the forced-event writer recovers the project object without exposing the walk’s internal item in the API response. (evidence: apps/dashboard/features/sprints/merge-back.mjs:102; .plans/20261213-224917-merge-back-suite-hold.md:149)
2. Document an explicit retry path for busy, lock and leftover holds when no group suite event arrives. (evidence: .plans/20261213-224917-merge-back-suite-hold.md:41)

ADD THESE EDGE CASES:
- A queued job enters startQueued() and awaits a tip read while merge-back marks it; preserve the requested SHA and event marker.
- A result is saved while merge-back decides whether to mark the running job; do not miss both the saved result and completion event.
- The branch is pushed or deleted between the suite verdict and PR creation.

Do not change anything the validation did not flag.
```