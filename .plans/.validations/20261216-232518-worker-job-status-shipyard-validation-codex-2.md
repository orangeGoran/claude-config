## Plan validation (codex): 20261216-232518-worker-job-status-shipyard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Lifecycle] The first valid status can dereference an uninitialized `j.status`: Step 4 checks `j.status === null`, but newly offered jobs have no `status` property. The comparison then reaches `j.status.seq` — [book.mjs:423](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:423), [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:106) — the first status-bearing beat can throw instead of returning 200 — initialize the property or handle both null and undefined, and test the first receipt.
- [Data validation] `silentMs` can be fractional because `drain()` uses filesystem `mtimeMs`, and `outputAt()` preserves its fraction. Step 4 rejects non-integers — [worker.mjs:666](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:666), [job-status.mjs:184](/Users/gorantubic/Workspace/claude-config/apps/test-worker/job-status.mjs:184), [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:106) — normal output can make the displayed silence time invalid — normalize the duration to a whole number before sending it and test fractional timestamps.
- [Privacy] The path filter replaces only absolute paths, but `treeOf()` can retain an outside relative path such as `../private/x.test.mjs` — [job-status.mjs:171](/Users/gorantubic/Workspace/claude-config/apps/test-worker/job-status.mjs:171), [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:103) — a folder outside the job can leave the worker despite the stated privacy rule — reduce outside relative paths to their basename too, with a test.
- [Ordering] An invalid status or `status: null` clears the stored status, including its sequence number. A delayed older valid beat can then be accepted as new — [plan:38](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:38), [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:106) — the promised protection against late beats fails after a clear — retain a sequence watermark independently of the displayed status and specify ordering for clear and invalid payloads.

### Non-blocking concerns

- [Display] The plan permits individual numeric fields to become null but specifies display fallbacks only for a missing CPU and missing pass count — [plan:40](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:40), [plan:110](/Users/gorantubic/Workspace/claude-config/.plans/20261216-232518-worker-job-status-shipyard.md:110) — define and test how each missing value renders.

### Edge cases the plan should address

- A valid status arrives after an explicit clear or malformed status, followed by an older in-flight beat — the older beat must not restore stale data.
- A file timestamp has fractional milliseconds — the silence duration must survive validation.
- A test process uses a relative path outside the job folder — the payload must not expose its parent path.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-232518-worker-job-status-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize each job's status or handle both null and undefined before comparing its sequence; add a test for the first status-bearing receipt. (evidence: apps/dashboard/features/test-workers/book.mjs:423; .plans/20261216-232518-worker-job-status-shipyard.md:106)
2. Normalize silentMs to a whole number before sending it, and test a fractional file timestamp through the status and validation path. (evidence: apps/test-worker/worker.mjs:666; apps/test-worker/job-status.mjs:184; .plans/20261216-232518-worker-job-status-shipyard.md:106)
3. Reduce outside relative test-file paths as well as absolute paths to their basename before sending status, and add a test. (evidence: apps/test-worker/job-status.mjs:171; .plans/20261216-232518-worker-job-status-shipyard.md:103)
4. Retain an ordering watermark independently of the displayed status, and specify how explicit clears and invalid payloads interact with late beats; test the resulting ordering. (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:38; .plans/20261216-232518-worker-job-status-shipyard.md:106)

SHOULD FIX:
1. Define and test rendering for each numeric status field that validation can turn into null. (evidence: .plans/20261216-232518-worker-job-status-shipyard.md:40; .plans/20261216-232518-worker-job-status-shipyard.md:110)

ADD THESE EDGE CASES:
- An older in-flight beat arrives after a clear or malformed status.
- A file timestamp has fractional milliseconds.
- A test process uses a relative path outside the job folder.

Do not change anything the validation did not flag.
```