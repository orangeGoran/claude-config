## Plan validation (codex): 20261215-143707-test-workers-lost-first-job.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The coordinator would log the worker’s refusal reason without validation. `done()` accepts any string in `body.refused`, and the worker port passes that body through; the planned `jobLine()` prints the reason. A worker can therefore put secrets or forged lines in the dashboard log — `apps/dashboard/features/test-workers/book.mjs:174`, `apps/dashboard/features/test-workers/worker-port.mjs:80`, `.plans/20261215-143707-test-workers-lost-first-job.md:125` — restrict logged reasons to known fixed values or redact and sanitize them, and test hostile input.
- [Correctness] The stall fallback assumes its cancellation reaches the book after the stall, but `cancelJob()` makes one request and swallows a timeout. If the dashboard remains stalled, the wrapper returns the part to the local line while the remote copy can continue; stall-aware expiry can preserve that remote job when the dashboard returns — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1290`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:187`, `.plans/20261215-143707-test-workers-lost-first-job.md:123` — specify a reliable cancellation or fencing mechanism and test a stall longer than the cancellation request timeout.
- [Tests] The proposed note test requires a single job to emit `lost` and then `done`. A lost job is terminal, and the planned second-hand timeout frees its cores; the current `done()` returns `gone` outside `run` — `.plans/20261215-143707-test-workers-lost-first-job.md:148`, `.plans/20261215-143707-test-workers-lost-first-job.md:155`, `apps/dashboard/features/test-workers/book.mjs:167` — split this into separate successful-retry and lost-job event sequences.

### Non-blocking concerns

- [Diagnosis] A 404 means the job is unknown, which can also occur after the book forgets an ended job; it does not prove a dashboard restart — `apps/dashboard/features/test-workers/book.mjs:12`, `apps/dashboard/features/test-workers/routes.mjs:194` — use a reason that describes an unknown job, or establish a restart-specific signal.
- [Verification] The reported half-open connection and the historical cause of #316 could not be verified by reading. The owner’s worker output and a subsequent real run would provide evidence — `.plans/20261215-143707-test-workers-lost-first-job.md:184`.

### Edge cases the plan should address

- A worker sends a refusal containing a newline, a token-like string, or a very long value — coordinator logs must remain bounded and safe.
- The dashboard remains stalled beyond both the wrapper’s no-answer threshold and its cancellation timeout — local fallback must not leave an unfenced remote copy running.
- A job reaches the second receipt timeout at the same time as a late beat or done — define and test the terminal outcome.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-143707-test-workers-lost-first-job.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restrict or redact and sanitize worker-supplied refusal reasons before coordinator logging, and add tests for hostile input. The worker port passes the body to done(), which accepts any refusal string, while the planned jobLine prints it (evidence: apps/dashboard/features/test-workers/worker-port.mjs:80, apps/dashboard/features/test-workers/book.mjs:174, .plans/20261215-143707-test-workers-lost-first-job.md:125).
2. Specify a reliable cancellation or fencing mechanism for local fallback after a dashboard stall, and test a stall that exceeds the cancellation request timeout. cancelJob() makes one request and swallows a timeout, while stall-aware expiry can preserve the remote job (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1290, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:187, .plans/20261215-143707-test-workers-lost-first-job.md:123).
3. Split the note test into separate successful-retry and lost-job sequences. A job that becomes lost cannot subsequently emit done (evidence: .plans/20261215-143707-test-workers-lost-first-job.md:148, .plans/20261215-143707-test-workers-lost-first-job.md:155, apps/dashboard/features/test-workers/book.mjs:167).

SHOULD FIX:
1. Describe a 404 as an unknown job, or add a restart-specific signal before calling it a dashboard restart. The book can also forget an ended job (evidence: apps/dashboard/features/test-workers/book.mjs:12, apps/dashboard/features/test-workers/routes.mjs:194).

ADD THESE EDGE CASES:
- A refusal reason containing a newline, a token-like string, or a very long value.
- A dashboard stall longer than both the no-answer threshold and the cancellation timeout.
- A late beat or done at the second receipt timeout.

Do not change anything the validation did not flag.
```