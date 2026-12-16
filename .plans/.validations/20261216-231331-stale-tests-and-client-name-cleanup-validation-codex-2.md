## Plan validation (codex): 20261216-231331-stale-tests-and-client-name-cleanup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests] The proposed default-ignore regression case inherits `GIT_CONFIG_*` from the machine. An inherited `core.excludesFile` can override the default XDG ignore file, so case B may pass even if the `core.excludesFile=/dev/null` part of the fix is removed — [plan:95](/Users/gorantubic/Workspace/claude-config/.plans/20261216-231331-stale-tests-and-client-name-cleanup.md:95), [ship.selftest.mjs:13](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:13) — This leaves the claimed regression unproven on machines with those settings. Clear inherited `GIT_CONFIG_*` keys in the test’s child environment before setting up each case, and isolate case B from global and system config.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A worker already has `GIT_CONFIG_COUNT` and `core.excludesFile` set — the default-ignore case must still exercise the XDG ignore file.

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
1. In Step 5, clear inherited GIT_CONFIG_* keys from the child environment before configuring each regression case. Isolate case B from global and system config so that its XDG ignore file is the effective default ignore file, and retain the check that removing the core.excludesFile override makes that case fail. (Evidence: .plans/20261216-231331-stale-tests-and-client-name-cleanup.md:95; skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:13.)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A worker already has GIT_CONFIG_COUNT and core.excludesFile set; the default-ignore case must still exercise the XDG ignore file.

Do not change anything the validation did not flag.
```