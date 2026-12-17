## Plan validation (codex): 20261217-125906-this-mac-in-worker-order.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate execution] The plan sends a part to the local line after a confirm timeout and a best-effort cancellation. A confirm can reach the coordinator and hand the job to a worker even when its answer is lost; `cancelJob()` does not report whether cancellation succeeded. The worker and this Mac can then run the same part concurrently — `.plans/20261217-125906-this-mac-in-worker-order.md:113`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:368`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:397` — Define a safe outcome for an uncertain confirm and cancellation before starting the local copy, and test a confirm accepted by the coordinator whose response and subsequent cancellation are lost.
- [Error handling] The plan saves the new order even when rewriting `remote.json` fails. If the file retains `ahead: true` when switching to Fastest first, or lacks it after enabling My order, wrappers use stale placement settings and do not follow the saved order — `.plans/20261217-125906-this-mac-in-worker-order.md:110`, `apps/dashboard/features/test-workers/routes.mjs:364` — Define a recoverable, observable failure policy that keeps the saved order, book and wrapper configuration consistent, and test both directions of a failed rewrite.

### Non-blocking concerns

- [Verification] The claim about the current open `from-pipeline` issues was not verified: the review permits repository reads only. A fresh authorized issue-list check would establish their current state — `.plans/20261217-125906-this-mac-in-worker-order.md:29`.

### Edge cases the plan should address

- A confirm succeeds but its response and the cancellation request are lost — the wrapper must not start a duplicate local part.
- A `remote.json` rewrite fails while enabling or disabling ahead offers — the saved mode and actual placement must not silently diverge.
- The process receives a signal after one or more ahead jobs are confirmed but before all offers finish — confirmed jobs need a defined cleanup owner.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a safe outcome for an uncertain confirm and failed or uncertain cancellation before starting a local copy. Add a test where the coordinator accepts the confirm, its response is lost, and cancellation also fails; prove that the local and remote copies cannot run concurrently. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:113; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:368; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:397)
2. Define a recoverable, observable policy for a failed remote.json rewrite that keeps the saved order, the book and wrapper configuration consistent. Test failures when both enabling and disabling ahead offers. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:110; apps/dashboard/features/test-workers/routes.mjs:364)

SHOULD FIX:
1. Recheck the open from-pipeline issues through an authorized issue-list request before relying on the plan's claim about them. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:29)

ADD THESE EDGE CASES:
- A confirm succeeds but its response and the cancellation request are lost.
- A remote.json rewrite fails while enabling or disabling ahead offers.
- A signal arrives after one or more ahead jobs are confirmed but before all offers finish; define who cleans up those jobs.

Do not change anything the validation did not flag.
```