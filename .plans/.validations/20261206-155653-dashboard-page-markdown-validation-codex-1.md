## Plan validation (codex): 20261206-155653-dashboard-page-markdown.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Harness wiring] Step 7 removes `BT` and `esc` from `prPage()` without supplying them to the remaining extracted PR functions — [dashboard.test.mjs:5728](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/dashboard.test.mjs:5728), [app.js:2765](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2765), [app.js:2855](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2855) — `prSections()` still reads `BT` and `prBodyHtml()` still reads `esc`, so their tests will fail with `ReferenceError` — keep `TEXT_SRC.BT` and `TEXT_SRC.esc` in the harness, or pass both as parameters.

### Non-blocking concerns

- [Verification] The prerequisite’s module files and route wiring do not exist in the current checkout; their final implementation cannot yet be verified — [plan:7](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:7), [plan:54](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:54) — recheck the merged prerequisite before implementation, as step 1 already requires.
- [Documentation] Copying the `BT` line unchanged also copies its obsolete claim that it is kept out of a template literal — [app.js:27](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:27), [plan:97](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:97) — update or remove that comment when moving it.

### Edge cases the plan should address

- A test assertion throws after changing either `mdState` field — reset both fields in `finally` so a later test cannot inherit the state.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-155653-dashboard-page-markdown.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep TEXT_SRC.BT and TEXT_SRC.esc in the prPage() harness, or pass BT and esc as parameters. The remaining extracted prSections() and prBodyHtml() functions still read them. (evidence: apps/dashboard/test/dashboard.test.mjs:5728, apps/dashboard/page/app.js:2765, apps/dashboard/page/app.js:2855)

SHOULD FIX:
1. Keep the prerequisite recheck in step 1 and verify the actual merged module files and route wiring before relying on them; they are not yet present in the current checkout. (evidence: .plans/20261206-155653-dashboard-page-markdown.md:7, .plans/20261206-155653-dashboard-page-markdown.md:54)
2. Update or remove the obsolete template-literal comment on BT when moving it to text.js. (evidence: apps/dashboard/page/app.js:27, .plans/20261206-155653-dashboard-page-markdown.md:97)

ADD THESE EDGE CASES:
- When an assertion throws after changing either mdState field, reset both fields in finally so later tests cannot inherit the state.

Do not change anything the validation did not flag.
```