# Validation round 1: 20261212-095907-divider-aria-valuenow.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round).

## Findings

| ID | Source | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 | Steps 5 | The `.tsplit` template reads `window`; `drawFakeFiles()` in chat-pr-checklist-modules.test.mjs sets only `document`, so three tests throw. | VALID | New `widthShare(px)` in divider-value.js reads `globalThis.innerWidth` and gives 0 when missing; step 5 and step 4 use it; a drawFakeFiles assertion is added; the test file goes into Affected files and step 8. |
| F2 | Claude 2, Codex B1 | Steps 1, 4, Browser test | `.ptree` has a fixed `width:360px` (page/js/pr/review.css), so its ResizeObserver does not fire on a window resize; the `.tsplit` value goes stale. | VALID | The `resize` handler of `watchPageDividers()` also updates `.tsplit`; unit test added; the browser-test row says the value changes. |
| F3 | Claude 3 | Browser test | `.dsplit` shows only in the table diff, which runs when Monaco (cdn.jsdelivr.net, monaco.js `MONACO`) does not load. | VALID | Browser test blocks cdn.jsdelivr.net for the `.dsplit` checks. |
| F4 | Claude 4 | Tests | No unit test for the tree observer in dividers.js. | VALID | Dividers test with fake observers added (observe, value, unobserve of an old tree). |
| F5 | Claude 5 | Step 5 | The `.tsplit` start value is a placeholder. | VALID (note only) | Step 5 says it is a start value that the observer replaces. |
| F6 | Claude 8 | Step 1 | divider-value.js must do nothing at load. | VALID | Step 1 says so. |
| F7 | Codex B2 | Browser test | The old app on the fixed port 4899 is the live service; interaction there can change it. | PARTIALLY VALID | The comparison with 4899 is the template's baseline and stays, but it is read only (open views, run axe, no posts); all drags and clicks run on the new test dashboard on a free port after the project-root check. |
| F8 | Codex concern | How to verify | `grep -c` passes when one line matches. | VALID | Removed; the page-layout unit test checks each divider. |
| F9 | Codex edge | Step 4 | Repeated redraws can keep old trees observed. | VALID | Step 4 unobserves the previous tree (`shownTree`). |
| F10 | Claude edge | Browser test | Hidden panes read 0; `#lsplit` hidden at 390 px (features/checklist/cards.css). | VALID | Edge-case line added. |
| F11 | Claude 6, 7, 9 | — | Confirmations (MutationObserver works with redraws; harnesses safe; facts match). | — | No change. |

Found by one validator only: F1, F3, F4, F5, F6, F10 (Claude); F7, F8, F9 (Codex). Found by both: F2.

## Validation response

Accepted: F1, F2, F3, F4, F5, F6, F8, F9, F10. Partially accepted: F7. Rejected: none. Owner questions: none. Blocking fixes applied (F1, F2) → round 2 runs.
