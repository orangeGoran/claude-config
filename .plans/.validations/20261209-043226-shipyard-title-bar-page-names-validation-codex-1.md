## Plan validation (codex): 20261209-043226-shipyard-title-bar-page-names.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Tests] The two proposed regex literals use doubled backslashes, such as `\\(` and `\\.`. In JavaScript regex literals those do not match the intended parentheses and dots, so the title-bar test will fail against the proposed script — [.plans/20261209-043226-shipyard-title-bar-page-names.md:80](/Users/gorantubic/Workspace/claude-config/.plans/20261209-043226-shipyard-title-bar-page-names.md:80), [build.test.mjs:184](/Users/gorantubic/Workspace/claude-config/apps/plans-mac/test/build.test.mjs:184) — use single regex escapes, as in the existing test.
- [Release note] The plan specifies `audience: internal` for a visible Shipyard behavior change — [.plans/20261209-043226-shipyard-title-bar-page-names.md:85](/Users/gorantubic/Workspace/claude-config/.plans/20261209-043226-shipyard-title-bar-page-names.md:85), [changelog.d/README.md:39](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:39) — use `audience: both` and include customer-facing text.

### Non-blocking concerns

- [Verification] The `grep` check treats exit 1 as success but does not state that exit 2 is an error — [.plans/20261209-043226-shipyard-title-bar-page-names.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261209-043226-shipyard-title-bar-page-names.md:118) — explicitly distinguish a read or command error from the expected no-match result.
- [Verification] The post-merge check covers drag but omits the changed double-click zoom behavior — [.plans/20261209-043226-shipyard-title-bar-page-names.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261209-043226-shipyard-title-bar-page-names.md:124) — check double-click on both the header and Files bar.

### Edge cases the plan should address

- Opening Files changed directly, before a plan view has established the header alignment — `alignHeaderSwitch()` returns in review mode, so the retained width can be absent.
- Entering and leaving full screen — the header inset changes with the window-button state.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present with the required audience

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-043226-shipyard-title-bar-page-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct both proposed JavaScript regex literals to use single regex escapes so they match the planned script lines. The existing test shows the literal-regex pattern to follow. (evidence: .plans/20261209-043226-shipyard-title-bar-page-names.md:80, apps/plans-mac/test/build.test.mjs:184)
2. Change the changelog audience to both and add customer-facing text for the visible Shipyard behavior change. (evidence: .plans/20261209-043226-shipyard-title-bar-page-names.md:85, changelog.d/README.md:39)

SHOULD FIX:
1. State that grep exit 1 is the expected no-match result and exit 2 is an error. (evidence: .plans/20261209-043226-shipyard-title-bar-page-names.md:118)
2. Add post-merge checks that double-clicking an empty header area zooms the window and double-clicking the Files bar does not. (evidence: .plans/20261209-043226-shipyard-title-bar-page-names.md:124)

ADD THESE EDGE CASES:
- Open Files changed directly before a plan view establishes header alignment; alignHeaderSwitch() returns in review mode. (evidence: apps/dashboard/page/app.js:2580)
- Enter and leave full screen and check the header inset and window buttons. (evidence: apps/plans-mac/test/build.test.mjs:200)

Do not change anything the validation did not flag.
```