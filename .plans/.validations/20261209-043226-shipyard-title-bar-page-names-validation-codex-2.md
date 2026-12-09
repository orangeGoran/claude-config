## Plan validation (codex): 20261209-043226-shipyard-title-bar-page-names.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Verification] The manual check expects a double-click on the header to zoom the window, but Shipyard follows the macOS title-bar double-click setting, which can instead minimize the window or do nothing — [main.swift:594](/Users/gorantubic/Workspace/claude-config/apps/plans-mac/src/main.swift:594) — Make the expected result conditional on that setting.
- [Tests] The proposed revert check says restoring `.rbar` padding will fail with the new `headerScript does not read .rbar` message, but the preceding padding assertion will fail first — [build.test.mjs:186](/Users/gorantubic/Workspace/claude-config/apps/plans-mac/test/build.test.mjs:186) — Correct the expected failure or arrange the checks so the stated message is observable.

### Edge cases the plan should address

- The macOS title-bar double-click setting is **Minimize** or **None** — the manual check should expect the configured action rather than always expecting zoom.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-043226-shipyard-title-bar-page-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make the manual double-click expectation follow the macOS title-bar setting, which can zoom, minimize or do nothing. (evidence: apps/plans-mac/src/main.swift:594)
2. Correct the stated revert-check failure message, or arrange the assertions so the stated message is observable: the padding assertion precedes the proposed gone-selector loop. (evidence: apps/plans-mac/test/build.test.mjs:186)

ADD THESE EDGE CASES:
- The macOS title-bar double-click setting is Minimize or None; expect the configured action.

Do not change anything the validation did not flag.
```