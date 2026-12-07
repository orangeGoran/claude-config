## Plan validation (codex): 20261207-104545-test-cost-failing-test-names.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] `--fail-log` can overwrite a test file or another existing file: the plan accepts any path in an existing folder and writes it with `writeFileSync` — `.plans/20261207-104545-test-cost-failing-test-names.md:71`, `.plans/20261207-104545-test-cost-failing-test-names.md:72`; the existing argument parser also accepts test files by path — `scripts/test-cost.mjs:115`. A user can lose source or other data after a long run. Define safe creation behavior that prevents unintended replacement, including an output path that aliases an input file, and test it.
- [Error handling] The plan sets exit code 2 on a log write error, but the existing `main()` subsequently assigns 0 or 1 from the rows — `.plans/20261207-104545-test-cost-failing-test-names.md:72`, `scripts/test-cost.mjs:221`. A literal insertion after `stopLoad()` can hide the write failure. Specify that exit code 2 takes precedence and test a write failure.
- [Failure reporting] The plan writes `no failing tests` whenever it parsed no failure blocks, even when a file failed without usable TAP names — `.plans/20261207-104545-test-cost-failing-test-names.md:72`; `rowOf()` already represents missing counts, spawn errors and signals as failed rows — `scripts/test-cost.mjs:62`. The log can falsely report success. Distinguish a clean run from failed files whose failure details are unavailable, and test that case.

### Non-blocking concerns

- [Documentation] The command’s options also appear in `.claude/bootstrap.json:152`; the plan updates only `AGENTS.md` — `.plans/20261207-104545-test-cost-failing-test-names.md:76`. Check whether the bootstrap command description should be kept in sync.
- [Verification] The precise TAP output shape, including nested failures and crash diagnostics, was not verified by a live run because this review is read-only. The planned real-script tests can establish it — `.plans/20261207-104545-test-cost-failing-test-names.md:88`.

### Edge cases the plan should address

- A failing file has incomplete or truncated TAP output — preserve an honest indication that details are unavailable.
- The log destination exists, is a directory, is unwritable, or aliases a test input — avoid data loss and report the error with exit code 2.
- A signal arrives while the log is being prepared — retain the specified signal exit behavior.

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
Update the plan at .plans/20261207-104545-test-cost-failing-test-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define safe --fail-log creation behavior that prevents unintended replacement of existing files, including a destination that aliases a test input, and add tests. The planned write can overwrite an accepted input or other file (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:71, .plans/20261207-104545-test-cost-failing-test-names.md:72, scripts/test-cost.mjs:115).
2. Specify that a log write error takes precedence over the final row-based exit code, and test exit code 2 on a write failure (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:72, scripts/test-cost.mjs:221).
3. Distinguish a clean run from a failed file with no usable failure details in the log, and add a test for unavailable or incomplete TAP details (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:72, scripts/test-cost.mjs:62).

SHOULD FIX:
1. Check whether the command options in .claude/bootstrap.json should be updated along with the AGENTS.md command row (evidence: .claude/bootstrap.json:152, .plans/20261207-104545-test-cost-failing-test-names.md:76).
2. Use the planned real-script tests to verify the actual nested and crash TAP output shape (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:88).

ADD THESE EDGE CASES:
- A failing file has incomplete or truncated TAP output.
- The log destination exists, is a directory, is unwritable, or aliases a test input.
- A signal arrives while the log is being prepared.

Do not change anything the validation did not flag.
```