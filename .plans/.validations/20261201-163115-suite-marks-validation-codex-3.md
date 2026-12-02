## Plan validation (codex): 20261201-163115-suite-marks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The mark records only the tree *after* a suite passes. A suite can modify a counted source or test file while it runs, so the resulting mark can describe content the suite never tested. A later gate could then skip the suite and treat that content as green. The plan explicitly allows suite-written files but does not distinguish outputs from test inputs — `.plans/20261201-163115-suite-marks.md:102`, `.plans/20261201-163115-suite-marks.md:104`, `.plans/20261201-163115-suite-marks.md:112` — compare counted inputs before and after the suite, and refuse to record a reusable mark when they changed; cover this at every recording gate.
- [Correctness] The JSON version normalization replaces the entire `"version"` key-and-value match with a fixed string. It therefore hides changes to whitespace around the colon, despite the requirement that every byte other than the version value counts. A changed counted file can be reported unchanged — `.plans/20261201-163115-suite-marks.md:94`, `.plans/20261201-163115-suite-marks.md:95` — replace only the value bytes and add a test that changes whitespace around the version key or colon.

### Non-blocking concerns

- [Verification] The plan’s harness constraints defer validation of actual model-driven suite reuse until the first upgraded project run. The rendered-text tests cannot establish that the model follows the instructions — `.plans/20261201-163115-suite-marks.md:171` — retain this as an explicit open item in the run report.

### Edge cases the plan should address

- A full test command changes a counted input during execution — a post-run hash alone cannot establish that the resulting content passed.
- A JSON version line changes only its spacing — that change must count even when the version value is ignored.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

The new script and its calls cannot be compiled or run during this read-only plan review; their behavior remains to be verified during implementation.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Compare counted test inputs before and after each full suite, and refuse to record a reusable mark if they changed during the run. Apply this to every recording gate and add tests for a suite that changes a counted source or test file while it runs. The current post-run mark can describe content the suite did not test (evidence: .plans/20261201-163115-suite-marks.md:102, .plans/20261201-163115-suite-marks.md:104, .plans/20261201-163115-suite-marks.md:112).
2. Change JSON version normalization to replace only the version value bytes, preserving whitespace around the key and colon, and add a test for a spacing-only change there. The proposed replacement masks that counted change (evidence: .plans/20261201-163115-suite-marks.md:94, .plans/20261201-163115-suite-marks.md:95).

SHOULD FIX:
1. Make the first upgraded project's real pipeline run an explicit open item in the run report, since rendered-text tests cannot prove model-driven reuse (evidence: .plans/20261201-163115-suite-marks.md:171).

ADD THESE EDGE CASES:
- A full test command changes a counted source or test file during execution.
- A JSON version line changes only its spacing around the key or colon.

Do not change anything the validation did not flag.
```