## Plan validation (codex): 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Access and correctness] The root-check result is cached for five minutes **per root**, although the check must also establish that the root belongs to a registered project with the offered origin. A successful check for project A could therefore be reused for a later offer naming project B, allowing B’s job to receive A’s files. — `.plans/20261221-130725-test-worker-snapshot-transport.md:49`, `.plans/20261221-130725-test-worker-snapshot-transport.md:162`, `apps/dashboard/features/test-workers/routes.mjs:345` — Key the authorization result by root and normalized origin, or cache only root facts and recheck the origin and current registration for each offer. Test a valid root offered with a different registered origin.

### Non-blocking concerns

- [Memory] The 128 MB estimate omits copies: `packRecords()` creates a record buffer in addition to the file buffer, and the worker’s `request()` collects chunks and concatenates them. Concurrent downloads can multiply the dashboard’s memory use. — `.plans/20261221-130725-test-worker-snapshot-transport.md:42`, `.plans/20261221-130725-test-worker-snapshot-transport.md:156`, `apps/test-worker/worker.mjs:429` — Correct the estimate and the proposed docs, or specify how the extra copies are avoided.
- [Limits] The compressed-response `rawMax` uses the file limit, while the decompressed bound uses the greater of the file and batch limits. The defaults are consistent at 128 MB and 8 MB, but a test override with a larger batch limit can reject a valid response. — `.plans/20261221-130725-test-worker-snapshot-transport.md:166` — Derive both bounds from the greater limit, with allowance for framing and compression overhead.
- [Tests] The planned small-limit tests do not explicitly assert that the production default is 128 MB or that a files request passes the 120-second timeout. — `.plans/20261221-130725-test-worker-snapshot-transport.md:156`, `.plans/20261221-130725-test-worker-snapshot-transport.md:166` — Add assertions for those defaults without creating a large fixture.

The plan and parent consistently state the owner’s 128 MB limit; the remaining 32 MB references describe the previous decision. The 129 MB default response bounds and the 120-second request timeout are consistent with that limit by inspection. Actual peak memory and transfer time were not verified; measurement during the plan’s run would establish them.

### Edge cases the plan should address

- Two registered projects have different origins, and a root validated for one is offered with the other’s origin while the cache is warm.
- Multiple workers download near-limit files at once; their concurrent buffers can increase dashboard memory use.
- A batch-limit test override exceeds the file-limit override.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — new modules and calls require implementation to verify.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — root authorization cache needs the correction above.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the cached root authorization account for the offered normalized origin and current project registration. Key the authorization result by root and origin, or cache only root facts and recheck the origin and registration on each offer. Add a test that first validates project A's root, then offers that root with a different registered project B origin while the cache is warm. (evidence: plan lines 49 and 162; apps/dashboard/features/test-workers/routes.mjs:345)

SHOULD FIX:
1. Correct the 128 MB memory estimate in Decisions and the proposed docs, or specify how the extra copies are avoided. packRecords() creates a record buffer in addition to the file buffer, and the worker request collects and concatenates response chunks. Account for concurrent downloads. (evidence: plan lines 42, 156 and 171; apps/test-worker/worker.mjs:429)
2. Derive the compressed-response rawMax from the greater of the batch and file limits, with framing and compression overhead, so valid answers also work when test limits put the batch limit above the file limit. (evidence: plan line 166)
3. Add tests that assert the production 128 MB file limit and the 120-second files-request timeout without writing a large fixture. (evidence: plan lines 156, 166, 180 and 186)

ADD THESE EDGE CASES:
- Two registered projects have different origins; a root validated for one is offered with the other's origin while the cache is warm.
- Multiple workers download near-limit files at once.
- A test override sets the batch limit above the file limit.

Do not change anything the validation did not flag.
```