# Validation round 1: 20261212-142534-merged-card-narrow-window

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | An opened card at 390 px with the chat open sits left of the window edge: `right:calc(var(--chatw) + 16px)` and `--chatw` is the chat width; the fix relies on the #225 plan with no Waits for | VALID — `merged.css:2`, `chat/panel.js` ResizeObserver, `#chat { min-width:320px }` in `chat/panel.css:2` | New step 5: `@media (max-width:600px) { #mergedcard { right:16px; } }` in `merged.css`; Context, Decisions, Affected files, Tests (CSS assert), Browser test 3b updated |
| F2 | Codex | Browser test: "set the PR state through page state" is not reproducible (module-local state) | VALID | Browser test now intercepts `GET /api/state` with `page.route` and sets a made-up merged PR on one plan |
| F3 | Codex | Source asserts do not prove the repaint and click flow | VALID | New behaviour test with a fake ctx, fake `document`/`window`/`matchMedia` (pattern of the existing `globalThis.document` stubs in the same file) |
| F4 | Codex | Old app on 4899 not identified; actions not confined | VALID | Browser test: the old app is a second test dashboard with the same throwaway HOME, checked before the first click; no Clean up click on either |
| F5 | Codex + Claude | Card opened on a wide window, then resized narrow: behaviour unstated | VALID | Decision 2 now says the pick holds; browser step 4b |
| F6 | Codex | Test 600/601 px and a dragged card with chat open | VALID | Browser test widths and steps 3b, 4 |
| F7 | Claude | Overlap list misses `dashboard-page-layout.test.mjs` (#226 edits it too) | VALID | Context overlap line names it |
| F8 | Claude | The step 4 source assert can pass without step 4 (`mergedNarrow` also has `matchMedia(MERGED_NARROW)`) | VALID | Assert now cuts `initMergedCard` with a regex and checks inside the cut |
| F9 | Claude | #225 browser test expects the card at 390 px | VALID (context) | Context notes it |
| F10 | Claude | Docs name the button "🧹 Clean up worktree and branch", the card shows "🧹 Clean up" | VALID — `merged-card.js` `#mcClean` label | Step 8 fixes the name in the paragraph that the plan already edits |

Only Codex found F1–F4 and F6; only Claude found F7–F10. Both found F5.

## Validation response

Accepted: F1 (blocking), F2–F10. Rejected: none. Owner questions: none.
