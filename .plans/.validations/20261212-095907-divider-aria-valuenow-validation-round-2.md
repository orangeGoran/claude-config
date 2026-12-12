# Validation round 2: 20261212-095907-divider-aria-valuenow.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (validate-plan): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-codex-2.md`)

## Regressions (check of the round-1 edits)

- Citations: `page/js/pr/review.css` `.ptree` (width 360px, max-width 60%), `features/checklist/cards.css` `#lsplit` hidden under 440 px, monaco.js `MONACO` (cdn.jsdelivr.net) opened again: correct.
- Cross-references: step 8 named chat-pr-checklist-modules.test.mjs twice after the round-1 edit; fixed before this round's snapshot (it now names only dashboard-activity-bar.test.mjs as the extra run).
- Propagation: widthShare reached Steps 1, 4, 5, Affected files, Wiring and Tests. No regression open.

## Findings

| ID | Source | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude 1 | Tests | The watchPageDividers spec set `window.innerWidth`, but `widthShare()` reads `globalThis.innerWidth`; in Node a fake `window` does not set it. | VALID | Spec sets `innerWidth` as its own global through `globals()`; the fake `window` has only `addEventListener`. |
| F2 | Claude 2 | Tests | The tree-observer test needs exact fakes (three instances of each observer, `dataset: {}`, a selector-aware `querySelectorAll`, `unobserve`). | VALID | Test spec spelled out; it is a new test, the existing one keeps its fake. |
| F3 | Claude 3, Codex 3 | Step 4, Tests | A tree removed with no replacement (error, empty list, view closed) stays observed. | VALID | Step 4 unobserves `shownTree` when `isConnected` is false; test case added. |
| F4 | Claude 4 | Step 2 | `#csplit` has `hidden` after `tabindex`. | INVALID (no change) | Either place is valid HTML; no test matches that line. |
| F5 | Claude 5 | Step 5 | The `.tsplit` start value can be off. | Already covered | Step 5 says it is a start value; no change. |
| F6 | Codex 1 | Decisions | 0–100 is wider than the reachable range. | PARTIALLY VALID | The fixed range stays (decision taken: one scale, no bound updates on resize); the decision now says the reachable range is narrower, on purpose. |
| F7 | Codex 2 | Browser test | Arrow checks at a clamp do not move; `#lsplit` hidden at 390 px. | VALID | Browser test starts away from the clamps and marks `#lsplit` not applicable at 390 px. |
| F8 | Codex 4 | Decisions | The "screen reader says 35 percent" claim was not verified. | VALID | Reworded: 0–100 is the ARIA default range; screen-reader speech is not checked. |

Found by one validator only: F1, F2, F4, F5 (Claude); F6, F7, F8 (Codex). Found by both: F3.
Raised before: 0.

## Validation response

No blocking finding this round. Accepted (non-blocking): F1, F2, F3, F7, F8. Partially accepted: F6. Rejected: F4. Already covered: F5. Owner questions: none.

## Final edits check

`diff -u` of the pre-round-2 snapshot and the plan: four hunks (Decisions value scale, Step 4 disconnected tree, Tests watchPageDividers and tree observer, Browser test edge cases). Each does what its finding asked. Citations, cross-references and propagation checked: the tree-observer test covers the new step-4 rule; no step number changed. Problems found: none. Unresolved: none.
