## Plan validation (codex): 20261210-151941-dotdot-folder-test-cost-render.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Tests] The new `test-cost` test exercises the current-folder branch but not the repo-root branch, even though both checks change — `scripts/test-cost.mjs:241` and `test/test-cost.test.mjs:22` — consider adding a repo-root case if it can be isolated and cleaned up safely.

### Edge cases the plan should address

- A relative path equal to `..` or beginning with `..` followed by the platform separator — explicit assertions would protect the outside-path boundary as well as the newly accepted `..cache` case.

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
Update the plan at .plans/20261210-151941-dotdot-folder-test-cost-render.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Consider adding an isolated, safely cleaned-up test for the repo-root branch of shown(), as well as the planned current-folder branch test. (evidence: scripts/test-cost.mjs:241; test/test-cost.test.mjs:22)

ADD THESE EDGE CASES:
- Explicitly assert that a relative path equal to .. or beginning with .. followed by the platform separator remains outside. (evidence: scripts/test-cost.mjs:241; skills/bootstrap-project/scripts/render.mjs:1491)

Do not change anything the validation did not flag.
```