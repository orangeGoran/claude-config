## Plan validation (codex): 20261212-142534-merged-card-narrow-window.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan treats the chat-width reset as independent, but the card needs it when opened on a narrow window with chat visible. The current card position subtracts `--chatw` from the right edge, and the chat panel sets that value to the chat width. This plan changes neither position nor `--chatw`; the proposed reset is in a separate plan that has no `Waits for` condition here. — `apps/dashboard/page/js/pr/merged.css:2`, `apps/dashboard/features/chat/panel.js:7`, `.plans/20261212-142534-merged-card-narrow-window.md:16` — The **Merged card** button can show the card partly or wholly outside the viewport, contrary to the browser-test requirement. Make the narrow card positioning self-contained or declare and enforce the dependency, then test with chat open.

### Non-blocking concerns

- [Test setup] The fallback says to set the PR state through page state, but the plan does not explain how the browser script reaches that state. `state`, `plans`, and the other collections are module-local. — `.plans/20261212-142534-merged-card-narrow-window.md:105`, `apps/dashboard/page/js/main.js:79` — Specify a reproducible fixture or response interception that supplies a merged PR before the page reads it.
- [Tests] The proposed source assertions prove that text is present, but not that the change listener repaints the selected card or that the click and resize sequence works. — `.plans/20261212-142534-merged-card-narrow-window.md:87`, `apps/dashboard/features/pr/merged-card.js:52` — Add a behavioral test with a small DOM and `matchMedia` stub, or explicitly cover these transitions in the browser test.
- [Verification] The browser comparison names the dashboard on port 4899 without requiring a check that it contains the same made-up fixture before interaction. — `.plans/20261212-142534-merged-card-narrow-window.md:105` — State how the old app and fixture will be identified and keep actions confined to the test dashboard.

### Edge cases the plan should address

- Open the card while wide, then resize to 600 px or less. The proposed click handler records an open pick at every width, so the card stays visible after the resize; clarify whether that matches the intended resize rule.
- Test 600 px and 601 px, and test a previously dragged card position, with chat open.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-142534-merged-card-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the opened merged card fit within a narrow viewport when chat is visible, either independently of the chat-stack plan or by declaring and enforcing that plan as a dependency. Add a test with chat open. The existing card subtracts --chatw from its right offset, and the chat panel sets --chatw to the chat width. (evidence: apps/dashboard/page/js/pr/merged.css:2, apps/dashboard/features/chat/panel.js:7, .plans/20261212-142534-merged-card-narrow-window.md:16)

SHOULD FIX:
1. Specify a reproducible merged-PR fixture or response interception for the browser test; do not rely on an unspecified way to modify module-local page state. (evidence: .plans/20261212-142534-merged-card-narrow-window.md:105, apps/dashboard/page/js/main.js:79)
2. Add a behavioral test of the listener and click transitions, or explicitly cover them in the browser test. Source assertions alone do not prove the selected card repaints. (evidence: .plans/20261212-142534-merged-card-narrow-window.md:87, apps/dashboard/features/pr/merged-card.js:52)
3. Specify how the old dashboard and its made-up fixture are identified before comparison, and confine actions to the test dashboard. (evidence: .plans/20261212-142534-merged-card-narrow-window.md:105)

ADD THESE EDGE CASES:
- Open the card while wide, then resize to 600 px or less; define whether the open pick persists.
- Test 600 px and 601 px, plus a previously dragged card position, with chat open.

Do not change anything the validation did not flag.
```