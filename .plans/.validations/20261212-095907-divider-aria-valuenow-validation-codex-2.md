## Plan validation (codex): 20261212-095907-divider-aria-valuenow.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Accessibility] The planned `aria-valuemin="0"` and `aria-valuemax="100"` describe a wider range than the controls can reach: the diff ratio is clamped to 10–90%, and pane widths have pixel and viewport clamps. This can give screen-reader users misleading range information. — `apps/dashboard/features/pr/dividers.js:8`, `apps/dashboard/features/pr/selected-lines.js:113`, `apps/dashboard/features/chat/panel.js:35` — Consider exposing the actual reachable bounds and testing them as the viewport changes.
- [Browser test] The table expects every arrow key to change the value, but a divider already at its clamp will not move. The mobile layout also hides `#lsplit`. — `apps/dashboard/features/pr/dividers.js:8`, `apps/dashboard/features/checklist/cards.css:140` — Specify starting positions away from the clamps and mark hidden controls as not applicable at that width.
- [Observer lifecycle] The proposed tree observer unobserves an old tree when a new one appears, but a redraw can remove the tree without creating a replacement, such as when no files remain. — `apps/dashboard/features/pr/monaco.js:156` — Unobserve the old tree when it disappears as well, and cover that case in the observer test.
- [Verification] The claim that a screen reader announces these values as percentages was not verified by reading the repository. — `.plans/20261212-095907-divider-aria-valuenow.md:27` — Confirm it with the target browser and screen reader, or describe it as an assumption.

### Edge cases the plan should address

- A divider starts at its minimum or maximum — an arrow in the clamped direction should leave its value unchanged.
- Files changed redraws to an error or an empty list — the old tree should no longer remain observed.
- A viewport resize changes a pane’s reachable range — its announced bounds should remain accurate if actual bounds are adopted.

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
Update the plan at .plans/20261212-095907-divider-aria-valuenow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Consider exposing and testing the actual reachable ARIA bounds, including changes on viewport resize, rather than always announcing 0–100. The diff ratio and pane widths have narrower clamps (evidence: apps/dashboard/features/pr/dividers.js:8, apps/dashboard/features/pr/selected-lines.js:113, apps/dashboard/features/chat/panel.js:35).
2. Specify browser-test starting positions away from the clamps, and mark hidden dividers as not applicable at the relevant width (evidence: apps/dashboard/features/pr/dividers.js:8, apps/dashboard/features/checklist/cards.css:140).
3. Unobserve the old file tree when it disappears without a replacement, and cover that case in the observer test (evidence: apps/dashboard/features/pr/monaco.js:156).
4. Confirm the claimed screen-reader percentage announcement with the target browser and screen reader, or identify it as an assumption (evidence: .plans/20261212-095907-divider-aria-valuenow.md:27).

ADD THESE EDGE CASES:
- An arrow key pressed toward a divider's existing clamp leaves its value unchanged.
- Files changed redraws to an error or an empty list and removes the observed tree.
- A viewport resize changes a pane's reachable range.

Do not change anything the validation did not flag.
```