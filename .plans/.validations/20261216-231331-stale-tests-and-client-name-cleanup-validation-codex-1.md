## Plan validation (codex): 20261216-231331-stale-tests-and-client-name-cleanup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Test coverage] The new example-file guard permits an empty `projects` array, so it could pass after the example entries are accidentally removed. The current example has two entries (`scripts/pipeline-projects.example.json:2` and `:10`). Assert that the array is nonempty before checking its entries.
- [Verification] The recorded failure counts and reproduction in the plan were not independently verified because this review is limited to reading. Running the listed test-line commands before and after the changes would verify them (`.plans/20261216-231331-stale-tests-and-client-name-cleanup.md:12` and `:19`).

### Edge cases the plan should address

- An empty `projects` array — per-entry assertions otherwise pass without checking any example.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261216-231331-stale-tests-and-client-name-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Require the example-file guard test to assert that the projects array is nonempty before checking each entry. (evidence: scripts/pipeline-projects.example.json:2 and :10; .plans/20261216-231331-stale-tests-and-client-name-cleanup.md:109)
2. Treat the recorded failure counts and reproduction as unverified until the plan run executes the relevant test-line commands. (evidence: .plans/20261216-231331-stale-tests-and-client-name-cleanup.md:12 and :19)

ADD THESE EDGE CASES:
- An empty projects array must fail the example-file guard.

Do not change anything the validation did not flag.
```