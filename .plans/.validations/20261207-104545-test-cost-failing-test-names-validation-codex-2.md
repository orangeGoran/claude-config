## Plan validation (codex): 20261207-104545-test-cost-failing-test-names.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Parser] The TODO check treats any `# TODO` preceded by a backslash as escaped. A test name ending in a literal backslash is encoded with two backslashes, so its following TODO directive is unescaped but will be missed. The plan would list that TODO as a failure — [.plans/20261207-104545-test-cost-failing-test-names.md:71](/Users/gorantubic/Workspace/claude-config/.plans/20261207-104545-test-cost-failing-test-names.md:71) — detect directives by the parity of preceding backslashes and test both escaped `#` and a TODO after an encoded literal backslash.
- [Arguments] The `--fail-log` validation requires only that the parent path exists, not that it is a directory. An existing regular file can therefore pass the specified check as the parent, letting the tests run before the eventual write fails, contrary to the bad-argument behavior — [.plans/20261207-104545-test-cost-failing-test-names.md:75](/Users/gorantubic/Workspace/claude-config/.plans/20261207-104545-test-cost-failing-test-names.md:75) — require an existing directory and test a regular-file parent.

### Non-blocking concerns

- [Privacy] The plan says output never holds a home-folder path, but the optional log deliberately includes raw YAML failure text, which can contain stack paths and other test output — [.plans/20261207-104545-test-cost-failing-test-names.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261207-104545-test-cost-failing-test-names.md:26), [.plans/20261207-104545-test-cost-failing-test-names.md:77](/Users/gorantubic/Workspace/claude-config/.plans/20261207-104545-test-cost-failing-test-names.md:77) — limit the path claim to the formatted name and location, and document that the full log can contain raw paths.
- [Verification] The Node v24 TAP formatting claims could not be independently verified by this read-only review; the skill excludes live tests — [.plans/20261207-104545-test-cost-failing-test-names.md:14](/Users/gorantubic/Workspace/claude-config/.plans/20261207-104545-test-cost-failing-test-names.md:14) — verify them in the plan run with representative real TAP output.

### Edge cases the plan should address

- A literal backslash immediately before a TODO directive — distinguish an escaped backslash from an escaped directive.
- A log path whose parent exists but is a regular file — reject it before any test runs.
- A raw failure stack containing an absolute path — make the full log’s behavior clear.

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
1. Detect TAP directives by the parity of preceding backslashes, so a TODO following an encoded literal backslash is excluded. Add tests for that case and for an escaped # in a name. (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:71)
2. Require the --fail-log parent to be an existing directory, and test that a regular-file parent is rejected before any test runs. (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:75)

SHOULD FIX:
1. Limit the no-home-path claim to formatted names and locations, and document that the full failure log can contain raw stack paths. (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:26, .plans/20261207-104545-test-cost-failing-test-names.md:77)
2. Verify the stated Node v24 TAP formatting with representative real output during the plan run; the read-only validation could not independently verify it. (evidence: .plans/20261207-104545-test-cost-failing-test-names.md:14)

ADD THESE EDGE CASES:
- A literal backslash immediately before a TODO directive.
- A log path whose parent exists but is a regular file.
- A raw failure stack containing an absolute path.

Do not change anything the validation did not flag.
```