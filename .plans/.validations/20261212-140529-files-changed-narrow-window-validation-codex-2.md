## Plan validation (codex): 20261212-140529-files-changed-narrow-window.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Layout] The proposed review-bar rules do not constrain a long project chip. The chip cannot shrink and its text cannot wrap, so the first `auto` grid column can exceed the window and still overlap or push out the title — `apps/dashboard/page/js/pr/review.css:72`, `apps/dashboard/page/js/pr/review.css:81`, `apps/dashboard/features/plans/plan-tree.css:97` — add a narrow-width constraint and ellipsis or wrapping for the chip and its container, and retain the long-name browser check.
- [Scroll preservation] Keeping the same view key preserves a pixel scroll offset, not the same reading position. Switching between one and two columns changes wrapping and can change the height above the current line, so restoring that offset can move the reader far from the original content — `apps/dashboard/features/pr/monaco.js:94`, `apps/dashboard/features/pr/monaco.js:264` — preserve a content position across the mode change for both Monaco and the table fallback, and test it with long wrapped lines.
- [Input handling] The resize listener redraws the entire view immediately, including the search input. Restoring a caret does not preserve an active input-method composition, which the dashboard rules require paints to defer — `apps/dashboard/features/pr/monaco.js:279`, `apps/dashboard/AGENTS.md:15` — defer the resize redraw during composition and apply the latest width after `compositionend`; add a test.
- [Browser test safety] The browser-test setup specifies a free port and throwaway HOME but omits the required ownership check before clicking or writing. A test must confirm that every project root returned by its dashboard belongs to its test folder — `apps/dashboard/AGENTS.md:28`, `.plans/20261212-140529-files-changed-narrow-window.md:124` — add that check and abort if it fails.

### Non-blocking concerns

- [Listener lifecycle] The plan registers a listener for each new context but never invokes the remover. Since `initMonaco()` replaces the module-wide context, old listeners can redraw through the new context in a shared module instance — `apps/dashboard/features/pr/monaco.js:1`, `.plans/20261212-140529-files-changed-narrow-window.md:83` — remove the previous listener when the context changes and test replacement.

### Edge cases the plan should address

- Cross the breakpoint while composing text in the file search; preserve the composition and apply the final layout afterward.
- Cross the breakpoint while reading a long, heavily wrapped line; restore the same content in Monaco and the table fallback.
- Use a project name wider than the viewport and a short window; keep the chip, title, actions and diff usable.
- Replace the Monaco context and fire the old listener; it must not redraw the new context.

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
Update the plan at .plans/20261212-140529-files-changed-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Constrain the review-bar project chip and its container at narrow widths so a long name truncates or wraps without pushing out the title. Keep the long-name browser check. (evidence: apps/dashboard/page/js/pr/review.css:72, apps/dashboard/page/js/pr/review.css:81, apps/dashboard/features/plans/plan-tree.css:97)
2. Preserve a content position across the one-column/two-column redraw in both Monaco and the table fallback, rather than relying on the same pixel scroll offset. Add a test with long wrapped lines. (evidence: apps/dashboard/features/pr/monaco.js:94, apps/dashboard/features/pr/monaco.js:264)
3. Defer resize redraws while the file search is in an input-method composition, then apply the latest width after compositionend. Add a test. (evidence: apps/dashboard/features/pr/monaco.js:279, apps/dashboard/AGENTS.md:15)
4. Require the browser test to verify that every project root returned by its test dashboard belongs to its own test folder before it clicks or writes, and abort if the check fails. (evidence: apps/dashboard/AGENTS.md:28, .plans/20261212-140529-files-changed-narrow-window.md:124)

SHOULD FIX:
1. Remove the previous width listener when the Monaco context changes and test that the old listener cannot redraw the new context. (evidence: apps/dashboard/features/pr/monaco.js:1, .plans/20261212-140529-files-changed-narrow-window.md:83)

ADD THESE EDGE CASES:
- Cross the breakpoint during file-search input-method composition.
- Cross the breakpoint while reading a long, heavily wrapped line in Monaco and in the table fallback.
- Use a project name wider than the viewport and a short window.
- Replace the Monaco context and fire the old listener.

Do not change anything the validation did not flag.
```