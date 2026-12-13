## Plan validation (codex): 20261213-224737-launcher-drops-suite-cut.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Verification] The plan changes the template’s `run-report.selftest.mjs` but does not run that test. The full test command selects `*.test.mjs` files, so it does not cover this self-test — [plan:90](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224737-launcher-drops-suite-cut.md:90), [package.json:7](/Users/gorantubic/Workspace/claude-config/package.json:7). Add an allowed verification that runs the changed template self-test against the rendered template.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- None beyond those already specified.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224737-launcher-drops-suite-cut.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add an allowed verification that runs the changed run-report self-test against the rendered template. The full test command selects *.test.mjs files and does not run run-report.selftest.mjs. (evidence: .plans/20261213-224737-launcher-drops-suite-cut.md:90, package.json:7)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- None.

Do not change anything the validation did not flag.
```