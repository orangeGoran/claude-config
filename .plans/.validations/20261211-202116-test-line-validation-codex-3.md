## Plan validation (codex): 20261211-202116-test-line.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests for logic changes] The new queue logic is tested in the template’s `check-slot.selftest.mjs`, but the planned full test command runs the existing `.claude/scripts/check-slot.mjs`, and `npm test` does not include that template self-test — `.plans/20261211-202116-test-line.md:47`, `.plans/20261211-202116-test-line.md:188`, `package.json:9` — the required logic tests would not run with `npm test` — add a test under `test/` that runs or imports the template self-test through the normal suite, while keeping the direct verification command.

### Non-blocking concerns

- [Argument handling] Classifying every existing repo path as a test path can mistake an option value for a test path; a missing test path is classified as an option — `.plans/20261211-202116-test-line.md:34` — specify how option values, missing paths and path-like options are handled, and add cases for them.
- [Verification scope] The full-suite verification uses the current repo copy, while the plan defers upgrading that copy — `.plans/20261211-202116-test-line.md:128`, `.plans/20261211-202116-test-line.md:191` — clarify that this command verifies the repository suite, while the template self-test verifies the new runner.

### Edge cases the plan should address

- An option value that names an existing file, and a requested test file that does not exist — the path/option split can change the arguments passed to the test runner.
- A waiting ticket whose PID has been reused — the immediate dead-owner cleanup should not preserve a ticket for an unrelated process.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a test under test/ that runs or imports the template check-slot self-test through npm test, so the new queue logic receives the required normal-suite coverage. Keep the direct self-test command too. (evidence: .plans/20261211-202116-test-line.md:47, .plans/20261211-202116-test-line.md:188, package.json:9)

SHOULD FIX:
1. Specify how the one-suite argument split handles option values that name existing repo paths, missing test paths and path-like options, and add tests for those cases. (evidence: .plans/20261211-202116-test-line.md:34)
2. Clarify that the full-suite verification runs the current repo copy, while the template self-test verifies the new runner before the deferred upgrade. (evidence: .plans/20261211-202116-test-line.md:128, .plans/20261211-202116-test-line.md:191)

ADD THESE EDGE CASES:
- An option value that names an existing file and a requested test file that does not exist.
- A waiting ticket whose PID has been reused by an unrelated process.

Do not change anything the validation did not flag.
```